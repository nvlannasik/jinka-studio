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
    expect(events).toContainEqual({ type: 'progress', ratio: 1, left: null, isSent: true });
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

  const lift: Command = { text: 'PU;', mm: 0 };
  test('stop lifts the blade after what was sent, then closes', async () => {
    const { link, session } = setup();
    const many = commands(...Array.from({ length: 200 }, (_, i) => `PD${1000 + i},1000;`));
    link.accept = async () => {
      if (link.chunks.length === 2) session.stop();
    };
    expect(await session.send(many, pacing, lift)).toBe('stopped');
    expect(link.received).toMatch(/^(PD\d+,1000;)+PU;$/);
    expect(link.chunks.length).toBeLessThanOrEqual(4);
    expect(link.closed).toBe(true);
  });

  test('stop does not wait long for a machine that takes no data', async () => {
    vi.useFakeTimers();
    const { link, session } = setup();
    link.accept = () => new Promise(() => {});
    const sending = session.send(commands('PU1,1;'), pacing, lift);
    session.stop();
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect(await sending).toBe('stopped');
    expect(link.received).toBe('');
    expect(link.closed).toBe(true);
  });

  test('nothing is sent to a machine that was unplugged', async () => {
    const { link, session } = setup();
    link.accept = async () => session.unplugged();
    expect(await session.send(commands('PU1,1;', 'PU2,2;'), pacing, lift)).toBe('stopped');
    expect(link.received).not.toContain('PU;');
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

  test('long lines are held back by time, so a stop is not followed by minutes of cutting', async () => {
    const { link, session } = setup();
    // 500 mm each: 6.5 s at 100 mm/s with 30% slack.
    const many = commands(...Array.from({ length: 20 }, (_, i) => `PD${i}${'0'.repeat(40)},1;`));
    for (const c of many) c.mm = 500;
    const sending = session.send(many, { speed: 100, maxAhead: 1024, enabled: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(link.chunks.length).toBe(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(link.chunks.length).toBe(1);
    await vi.advanceTimersByTimeAsync(700);
    expect(link.chunks.length).toBe(2);
    session.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await sending).toBe('stopped');
  });

  test('tells how far the blade is and how long it takes, until it is done', async () => {
    const { session, events } = setup();
    // 10 mm each, so 1.3 s in all.
    const sending = session.send(commands(...Array.from({ length: 10 }, () => 'PD10,10;')), {
      speed: 100,
      maxAhead: 1024,
      enabled: true,
    });
    let isDone = false;
    sending.then(() => (isDone = true));
    await vi.advanceTimersByTimeAsync(650);
    const last = events.filter((e) => e.type === 'progress').at(-1)!;
    expect(last.isSent).toBe(true);
    expect(last.ratio).toBeGreaterThan(0.3);
    expect(last.ratio).toBeLessThan(0.55);
    expect(last.left).toBeCloseTo((1 - last.ratio) * 1.3);
    expect([isDone, session.state.busy]).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(700);
    expect(await sending).toBe('sent');
    expect(events.filter((e) => e.type === 'progress').at(-1)).toMatchObject({ ratio: 1, left: 0 });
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
