import { expect, test } from 'vitest';
import { openSerialPort } from '../src';

function port(accept: () => Promise<void>) {
  const log = { sent: '', opened: {} as object, signals: 0, closed: false };
  const writable = new WritableStream<Uint8Array>({
    async write(chunk) {
      await accept();
      log.sent += new TextDecoder().decode(chunk);
    },
  });
  const fake = {
    writable,
    async open(options: object) {
      log.opened = options;
    },
    async setSignals() {
      log.signals++;
    },
    async close() {
      if (writable.locked) throw new Error('locked');
      log.closed = true;
    },
  };
  return { fake: fake as unknown as SerialPort, log };
}
const bytes = new TextEncoder().encode('IN;');

test('writes to the port and releases it on close', async () => {
  const { fake, log } = port(async () => {});
  const link = await openSerialPort(fake, { baudRate: 9600, flowControl: 'hardware' });
  await link.write(bytes);
  await link.close();
  expect(log).toMatchObject({
    sent: 'IN;',
    signals: 0,
    closed: true,
    opened: { baudRate: 9600, flowControl: 'hardware' },
  });
});

test('raises DTR and RTS when there is no flow control', async () => {
  const { fake, log } = port(async () => {});
  await openSerialPort(fake, { baudRate: 9600, flowControl: 'none' });
  expect(log.signals).toBe(1);
});

test('close ends a write the machine never accepts', async () => {
  let release = () => {};
  const { fake, log } = port(() => new Promise((resolve) => (release = resolve)));
  const link = await openSerialPort(fake, { baudRate: 9600, flowControl: 'hardware' });
  const writing = link.write(bytes).catch(() => 'ended');
  await new Promise((r) => setTimeout(r, 5));
  const closing = link.close();
  release();
  await closing;
  await writing;
  expect(log.closed).toBe(true);
});
