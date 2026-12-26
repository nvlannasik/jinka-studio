import { expect, test } from 'vitest';
import { openUsbDevice } from '../src';

const alternate = (interfaceClass: number, type: 'bulk' | 'interrupt', endpointNumber: number) => ({
  alternateSetting: 0,
  interfaceClass,
  interfaceSubclass: 1,
  interfaceProtocol: 2,
  endpoints: [{ type, direction: 'out', endpointNumber }],
});
function device(interfaces: ReturnType<typeof alternate>[], result = { status: 'ok', maxBytes: 64 }) {
  const log = {
    claimed: [] as number[],
    requests: [] as number[],
    sent: '',
    endpoints: new Set<number>(),
    closed: false,
  };
  const usb = {
    productName: 'STM32 USB DEVICE',
    configurations: [{ configurationValue: 1 }],
    configuration: null as unknown,
    async open() {},
    async close() {
      log.closed = true;
    },
    async selectConfiguration() {
      usb.configuration = {
        interfaces: interfaces.map((a, interfaceNumber) => ({ interfaceNumber, alternates: [a] })),
      };
    },
    async claimInterface(n: number) {
      log.claimed.push(n);
    },
    async clearHalt() {},
    async controlTransferOut(setup: { request: number }) {
      log.requests.push(setup.request);
    },
    async transferOut(endpoint: number, data: Uint8Array) {
      const bytesWritten = Math.min(data.length, result.maxBytes);
      log.endpoints.add(endpoint);
      if (result.status === 'ok') log.sent += new TextDecoder().decode(data.slice(0, bytesWritten));
      return { status: result.status, bytesWritten };
    },
  };
  return { usb: usb as unknown as USBDevice, log };
}
const options = { baudRate: 9600, serialSignal: false };

test('prefers the printer interface', async () => {
  const { usb, log } = device([alternate(255, 'bulk', 1), alternate(7, 'bulk', 2)]);
  const link = await openUsbDevice(usb, options);
  await link.write(new TextEncoder().encode('IN;'));
  expect(log.claimed).toEqual([1]);
  expect([...log.endpoints]).toEqual([2]);
  expect(log.sent).toBe('IN;');
  expect(link.details).toContain('#1 class 7/1/2 [bulk out 2]');
});

test('resends what a short transfer left behind', async () => {
  const { usb, log } = device([alternate(7, 'bulk', 2)], { status: 'ok', maxBytes: 5 });
  const link = await openUsbDevice(usb, options);
  await link.write(new TextEncoder().encode('PU100,200;PD1,1;'));
  expect(log.sent).toBe('PU100,200;PD1,1;');
});

test('a rejected transfer is an error', async () => {
  const { usb } = device([alternate(7, 'bulk', 2)], { status: 'stall', maxBytes: 64 });
  const link = await openUsbDevice(usb, options);
  await expect(link.write(new Uint8Array([1]))).rejects.toThrow('stall');
});

test('sends the serial signal only when asked or for a CDC interface', async () => {
  const printer = device([alternate(7, 'bulk', 2)]);
  await openUsbDevice(printer.usb, options);
  expect(printer.log.requests).toEqual([]);
  const forced = device([alternate(7, 'bulk', 2)]);
  await openUsbDevice(forced.usb, { ...options, serialSignal: true });
  expect(forced.log.requests).toEqual([0x20, 0x22]);
  const cdc = device([alternate(2, 'interrupt', 1), alternate(10, 'bulk', 3)]);
  await openUsbDevice(cdc.usb, options);
  expect(cdc.log.requests).toEqual([0x20, 0x22]);
  expect(cdc.log.claimed).toEqual([1, 0]);
});

test('closes the device and names the interfaces when none is usable', async () => {
  const { usb, log } = device([alternate(3, 'interrupt', 1)]);
  await expect(openUsbDevice(usb, options)).rejects.toMatchObject({
    cause: '#0 class 3/1/2 [interrupt out 1]',
  });
  expect(log.closed).toBe(true);
});
