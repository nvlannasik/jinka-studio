import { type Command, EncodeError, encodeMove, MAX_FEED_MM, type Machine, type Point } from '@jinka/core';
import type { MachineLink } from './link';

const CHUNK_BYTES = 64;
const NO_RESPONSE_MS = 8000;
const CLOSE_MS = 2000;
/** The blade is assumed 30% slower than its nominal speed, for acceleration at corners. */
export const SLOWDOWN = 1.3;

export interface Pacing {
  enabled: boolean;
  /** mm/s; the machine does not report progress, so its position is estimated from this. */
  speed: number;
  /** Bytes sent ahead of the estimated blade position. */
  maxAhead: number;
}
export interface SessionState {
  connected: boolean;
  busy: boolean;
  moving: boolean;
  /** Counted, not measured: [across, along] mm from the machine origin. */
  head: Point;
  /** Start of the cut, mm from the machine origin. */
  origin: Point;
}
export type SessionEvent =
  | { type: 'state'; state: SessionState }
  | { type: 'progress'; ratio: number }
  | { type: 'stalled' }
  | { type: 'failed'; action: 'send' | 'jog'; reason: string };
export type SendResult = 'sent' | 'stopped' | 'failed' | 'refused';

const IDLE: SessionState = { connected: false, busy: false, moving: false, head: [0, 0], origin: [0, 0] };
const encoder = new TextEncoder();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class MachineSession {
  state: SessionState = IDLE;
  private link: MachineLink | null = null;
  private initSent = false;
  private cancelled = false;
  private halt = () => {};
  private target: Point = [0, 0];

  constructor(private readonly emit: (event: SessionEvent) => void) {}

  attach(link: MachineLink) {
    this.link = link;
    this.initSent = false;
    this.set({ ...IDLE, connected: true });
  }

  /** The position is unknown after a connection ends, so it always starts again from zero. */
  async disconnect() {
    const link = this.link;
    this.unplugged();
    try {
      await Promise.race([link?.close(), sleep(CLOSE_MS)]);
    } catch {
      // The connection is gone either way.
    }
  }

  unplugged() {
    this.link = null;
    this.initSent = false;
    this.stop();
    this.set({ connected: false, head: [0, 0], origin: [0, 0] });
  }

  /** Only stops sending. Data already in the machine is still cut. */
  stop() {
    this.cancelled = true;
    this.halt();
  }

  setOrigin(to: Point = this.state.head) {
    this.set({ origin: to });
  }

  /** Starts the next cut further along the material. Nothing moves until then. */
  advanceOrigin(mm: number) {
    const [across, along] = this.state.origin;
    this.set({ origin: [across, along + mm] });
  }

  /** Call after the Origin button on the machine was pressed. */
  resync() {
    this.initSent = false;
    this.set({ head: [0, 0], origin: [0, 0] });
  }

  async send(commands: Command[], pacing: Pacing): Promise<SendResult> {
    const link = this.link;
    if (!link || this.state.busy || this.state.moving || !commands.length) return 'refused';
    const speed = Math.max(5, pacing.speed);
    const maxAhead = Math.max(2 * CHUNK_BYTES, pacing.maxAhead);
    const queue = this.initSent ? commands.filter((c) => !c.init) : commands;
    this.initSent = true;
    this.cancelled = false;
    const halted = new Promise<never>((_, reject) => {
      this.halt = () => reject(new Error('stopped'));
    });
    halted.catch(() => {});
    this.set({ busy: true });

    let result: SendResult = 'sent';
    let stall: ReturnType<typeof setTimeout> | undefined;
    try {
      const total = queue.reduce((n, c) => n + c.text.length, 0);
      let sent = 0;
      let ahead = 0;
      let bladeDone = performance.now();
      const inMachine: { until: number; bytes: number }[] = [];

      for (let i = 0; i < queue.length; ) {
        let text = '';
        let mm = 0;
        for (
          let next = queue[i];
          next && (!text || text.length + next.text.length <= CHUNK_BYTES);
          next = queue[++i]
        ) {
          text += next.text;
          mm += next.mm;
        }
        while (pacing.enabled && !this.cancelled) {
          const now = performance.now();
          while (inMachine[0] && inMachine[0].until <= now) ahead -= inMachine.shift()!.bytes;
          if (!inMachine[0] || ahead + text.length <= maxAhead) break;
          await sleep(Math.min(100, Math.max(5, inMachine[0].until - now)));
        }
        if (this.cancelled) break;

        stall = setTimeout(() => this.emit({ type: 'stalled' }), NO_RESPONSE_MS);
        await Promise.race([link.write(encoder.encode(text)), halted]);
        clearTimeout(stall);

        bladeDone = Math.max(bladeDone, performance.now()) + (mm / speed) * 1000 * SLOWDOWN;
        inMachine.push({ until: bladeDone, bytes: text.length });
        ahead += text.length;
        sent += text.length;
        this.emit({ type: 'progress', ratio: sent / total });
      }
    } catch (e) {
      if (!this.cancelled) {
        result = 'failed';
        this.emit({ type: 'failed', action: 'send', reason: reasonOf(e) });
      }
    }
    clearTimeout(stall);
    if (this.cancelled) result = 'stopped';
    if (result === 'sent') this.set({ head: this.state.origin });
    else await this.closeAfterError(link);
    this.set({ busy: false });
    return result;
  }

  /** Moves the raised blade. Calls during a move only change where it ends up. */
  async jog(to: Point, machine: Machine) {
    const link = this.link;
    if (!link || this.state.busy) return;
    this.target = [
      Math.min(machine.areaWidth, Math.max(0, to[0])),
      Math.min(MAX_FEED_MM, Math.max(0, to[1])),
    ];
    if (this.state.moving) {
      this.set({ head: this.target });
      return;
    }
    let reached = this.state.head;
    this.set({ moving: true, head: this.target });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      for (let sent: Point | null = null; sent !== this.target; ) {
        const target: Point = this.target;
        const text = encodeMove(target, machine)
          .filter((c) => !(c.init && this.initSent))
          .map((c) => c.text)
          .join('');
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), NO_RESPONSE_MS);
        });
        await Promise.race([link.write(encoder.encode(text)), timeout]);
        clearTimeout(timer);
        this.initSent = true;
        sent = reached = target;
      }
    } catch (e) {
      clearTimeout(timer);
      this.emit({ type: 'failed', action: 'jog', reason: reasonOf(e) });
      // A refused command never reached the machine, so the position is still known.
      if (e instanceof EncodeError) this.set({ head: reached });
      else await this.closeAfterError(link);
    }
    this.set({ moving: false });
  }

  private async closeAfterError(link: MachineLink) {
    if (this.link === link) await this.disconnect();
  }

  private set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    this.emit({ type: 'state', state: this.state });
  }
}
