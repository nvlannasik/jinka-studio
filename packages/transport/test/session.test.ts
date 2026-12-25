import { buildJob, type Command, type Machine } from '@jinka/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type MachineLink, MachineSession, type SessionEvent } from '../src';

const machine: Machine = {
  unitX: 40,
  unitY: 40,
  feedAxis: 'x',
  language: 'hpgl',
  init: 'IN;',
  areaWidth: 630,
};
const pacing = { speed: 100, maxAhead: 1024, enabled: false };

/** A machine that records what it gets. `accept` can hold or refuse data. */
function fakeLink() {
  const link = {
    name: 'tiruan',
    received: '',
    chunks: [] as string[],
    closed: false,
    accept: async () => {},
    async write(data: Uint8Array) {
      await link.accept();
      const text = new TextDecoder().decode(data);
      link.chunks.push(text);
      link.received += text;
    },
    async close() {
      link.closed = true;
    },
  };
  return link satisfies MachineLink;
}
const setup = () => {
  const link = fakeLink();
  const events: SessionEvent[] = [];
  const session = new MachineSession((e) => events.push(e));
  session.attach(link);
  return { link, events, session };
};
const commands = (...texts: string[]): Command[] => texts.map((text) => ({ text, mm: 10 }));
const init: Command = { text: 'IN;', mm: 0, init: true };

describe('sending a job', () => {
  test('sends everything in order, in chunks of at most 64 bytes', async () => {
    const { link, session, events } = setup();
    const design = [
      {
        closed: true,
        pts: [
          [0, 0],
          [50, 0],
          [50, 50],
          [0, 50],
        ] as [number, number][],
      },
    ];
    const item = { paths: design, width: 50, height: 50, rotate: 0 as const, across: 0, along: 0 };
    const job = buildJob([item], {
      mirror: false,
      copies: 3,
      gap: 3,
      margin: 5,
      offset: 0.25,
      overcut: 1,
      origin: [0, 0],
      machine,
    });
    expect(await session.send(job.commands, pacing)).toBe('sent');
    expect(link.received).toBe(job.commands.map((c) => c.text).join(''));
    expect(Math.max(...link.chunks.map((c) => c.length))).toBeLessThanOrEqual(64);
    expect(events).toContainEqual({ type: 'progress', ratio: 1 });
  });

  test('sends IN only once per connection', async () => {
    const { link, session } = setup();
    await session.send([init, ...commands('PU1,1;')], pacing);
    await session.send([init, ...commands('PU2,2;')], pacing);
    expect(link.received).toBe('IN;PU1,1;PU2,2;');
  });

  test('leaves the head at the start of the cut', async () => {
    const { session } = setup();
    await session.jog([30, 40], machine);
    session.setOrigin();
    await session.send(commands('PU1,1;'), pacing);
    expect(session.state).toMatchObject({ origin: [30, 40], head: [30, 40], busy: false });
  });

  test('moves the start of the cut past what was cut', async () => {
    const { link, session } = setup();
    await session.jog([30, 40], machine);
    session.setOrigin();
    const before = link.received;
    session.advanceOrigin(62.5);
    expect(session.state).toMatchObject({ origin: [30, 102.5], head: [30, 40] });
    expect(link.received).toBe(before);
    session.setOrigin([5, 6]);
    expect(session.state).toMatchObject({ origin: [5, 6], head: [30, 40] });
  });

  test('refuses a second job while one is running', async () => {
    const { link, session } = setup();
    let release = () => {};
    link.accept = () => new Promise((resolve) => (release = resolve));
    const first = session.send(commands('PU1,1;'), pacing);
    expect(await session.send(commands('PU9,9;'), pacing)).toBe('refused');
    release();
    await first;
    expect(link.received).toBe('PU1,1;');
  });

  test('refuses an empty job and a missing machine', async () => {
    expect(await setup().session.send([], pacing)).toBe('refused');
    expect(await new MachineSession(() => {}).send(commands('PU1,1;'), pacing)).toBe('refused');
  });
});

describe('when something goes wrong', () => {
  test('stop closes the connection, even if the machine has stopped reading', async () => {
    const { link, session } = setup();
    await session.jog([10, 10], machine);
    link.accept = () => new Promise(() => {});
    const sending = session.send(commands('PU1,1;'), pacing);
    session.stop();
    expect(await sending).toBe('stopped');
    expect(link.closed).toBe(true);
    expect(session.state).toMatchObject({ connected: false, busy: false, head: [0, 0], origin: [0, 0] });
  });

  test('nothing more is sent after stop', async () => {
    const { link, session } = setup();
    const many = commands(...Array.from({ length: 200 }, (_, i) => `PD${1000 + i},1000;`));
    link.accept = async () => {
      if (link.chunks.length === 2) session.stop();
    };
    expect(await session.send(many, pacing)).toBe('stopped');
    const count = link.chunks.length;
    await new Promise((r) => setTimeout(r, 20));
    expect(link.chunks.length).toBe(count);
    expect(count).toBeLessThanOrEqual(3);
  });

  test('a write error reports the reason and closes the connection', async () => {
    const { link, session, events } = setup();
    link.accept = () => Promise.reject(new Error('stall'));
    expect(await session.send(commands('PU1,1;'), pacing)).toBe('failed');
    expect(events).toContainEqual({ type: 'failed', action: 'send', reason: 'stall' });
    expect(link.closed).toBe(true);
    expect(session.state.connected).toBe(false);
  });

  test('IN is sent again after reconnecting', async () => {
    const { session } = setup();
    await session.send([init, ...commands('PU1,1;')], pacing);
    await session.disconnect();
    const next = fakeLink();
    session.attach(next);
    await session.send([init, ...commands('PU2,2;')], pacing);
    expect(next.received).toBe('IN;PU2,2;');
  });

  test('unplugging during a job ends it', async () => {
    const { link, session } = setup();
    link.accept = () => new Promise(() => {});
    const sending = session.send(commands('PU1,1;'), pacing);
    session.unplugged();
    expect(await sending).toBe('stopped');
    expect(session.state).toMatchObject({ connected: false, busy: false });
  });
});

describe('jogging', () => {
  test('moves with the blade up and tracks the position', async () => {
    const { link, session } = setup();
    await session.jog([10, 20], machine);
    expect(link.received).toBe('IN;PU800,400;');
    expect(session.state.head).toEqual([10, 20]);
  });

  test('is limited to the cutting area', async () => {
    const { session } = setup();
    await session.jog([-5, 9999], machine);
    expect(session.state.head).toEqual([0, 5000]);
    await session.jog([999, 0], machine);
    expect(session.state.head).toEqual([630, 0]);
  });

  test('clicks during a move only change the target', async () => {
    const { link, session } = setup();
    let release = () => {};
    link.accept = () => new Promise((resolve) => (release = resolve));
    const first = session.jog([10, 0], machine);
    session.jog([20, 0], machine);
    session.jog([30, 0], machine);
    link.accept = async () => {};
    release();
    await first;
    expect(link.received).toBe('IN;PU0,400;PU0,1200;');
  });

  test('gives up and closes when the machine does not respond', async () => {
    vi.useFakeTimers();
    const { link, session, events } = setup();
    link.accept = () => new Promise(() => {});
    const moving = session.jog([10, 0], machine);
    await vi.advanceTimersByTimeAsync(8000);
    await moving;
    vi.useRealTimers();
    expect(events).toContainEqual({ type: 'failed', action: 'jog', reason: 'timeout' });
    expect(link.closed).toBe(true);
  });

  test('resync makes the current position the machine origin', async () => {
    const { session } = setup();
    await session.jog([10, 20], machine);
    session.setOrigin();
    session.resync();
    expect(session.state).toMatchObject({ head: [0, 0], origin: [0, 0], connected: true });
  });
});

describe('pacing', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('holds data back so the machine buffer never gets more than the limit', async () => {
    const { link, session } = setup();
    // 8 bytes and 10 mm each: at 100 mm/s with 30% slack every command takes 0.13 s.
    const many = commands(...Array.from({ length: 100 }, () => 'PD10,10;'));
    const sending = session.send(many, { speed: 100, maxAhead: 128, enabled: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(link.received.length).toBe(128);
    await vi.advanceTimersByTimeAsync(5000);
    expect(link.received.length).toBeGreaterThan(300);
    expect(link.received.length).toBeLessThanOrEqual(128 + (5000 / 130) * 8);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await sending).toBe('sent');
    expect(link.received.length).toBe(800);
  });

  test('warns when the machine takes no data for 8 seconds', async () => {
    const { link, session, events } = setup();
    link.accept = () => new Promise(() => {});
    session.send(commands('PU1,1;'), pacing);
    await vi.advanceTimersByTimeAsync(7999);
    expect(events).not.toContainEqual({ type: 'stalled' });
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toContainEqual({ type: 'stalled' });
  });
});
