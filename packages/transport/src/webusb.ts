import type { MachineLink } from './link';

export interface UsbOptions {
  baudRate: number;
  /** Send the CDC "port opened" signal, for machines that stay silent without it. */
  serialSignal: boolean;
}

const FILTERS: USBDeviceFilter[] = [{ vendorId: 0x0483 }, { vendorId: 0x1a86 }, { classCode: 7 }];
// Printer, then CDC data, then vendor specific.
const CLASS_RANK: Record<number, number> = { 7: 0, 10: 1, 255: 2 };

export const requestUsbDevice = () => navigator.usb.requestDevice({ filters: FILTERS });

export async function openUsbDevice(device: USBDevice, options: UsbOptions): Promise<MachineLink> {
  let details = 'tanpa info antarmuka';
  try {
    await device.open();
    if (!device.configuration) await device.selectConfiguration(device.configurations[0]!.configurationValue);
    const all = device.configuration!.interfaces.flatMap((i) =>
      i.alternates.map((alternate) => ({ number: i.interfaceNumber, alternate })),
    );
    details = all
      .map(({ number, alternate: a }) => {
        const endpoints = a.endpoints.map((e) => `${e.type} ${e.direction} ${e.endpointNumber}`).join(', ');
        return `#${number} kelas ${a.interfaceClass}/${a.interfaceSubclass}/${a.interfaceProtocol} [${endpoints}]`;
      })
      .join('; ');

    const rank = (c: { alternate: USBAlternateInterface }) => CLASS_RANK[c.alternate.interfaceClass] ?? 99;
    const chosen = all
      .flatMap((c) => {
        const out = c.alternate.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
        return out && rank(c) < 99 ? [{ ...c, endpoint: out.endpointNumber }] : [];
      })
      .sort((a, b) => rank(a) - rank(b))[0];
    if (!chosen) throw new Error('tidak ada jalur data yang bisa dipakai browser');

    await device.claimInterface(chosen.number);
    if (chosen.alternate.alternateSetting) {
      await device.selectAlternateInterface(chosen.number, chosen.alternate.alternateSetting);
    }
    if (options.serialSignal || chosen.alternate.interfaceClass === 10) {
      const control = all.find((c) => c.alternate.interfaceClass === 2)?.number ?? chosen.number;
      await sendSerialSignal(device, control, control !== chosen.number, options.baudRate);
    }

    return {
      name: device.productName || 'mesin',
      details,
      async write(data) {
        let rest = data as Uint8Array<ArrayBuffer>;
        while (rest.length) {
          const result = await device.transferOut(chosen.endpoint, rest);
          if (result.status !== 'ok') {
            await device.clearHalt('out', chosen.endpoint).catch(() => {});
            throw new Error(`mesin menolak data (${result.status})`);
          }
          rest = rest.slice(result.bytesWritten);
        }
      },
      close: () => device.close(),
    };
  } catch (e) {
    await device.close().catch(() => {});
    throw new Error(`${e instanceof Error ? e.message : e}. Info antarmuka: ${details}`);
  }
}

/** SET_LINE_CODING (8N1) and SET_CONTROL_LINE_STATE (DTR + RTS). Optional for the machine, so failures are ignored. */
async function sendSerialSignal(device: USBDevice, control: number, claim: boolean, baud: number) {
  if (claim) await device.claimInterface(control).catch(() => {});
  const setup = { requestType: 'class', recipient: 'interface', index: control } as const;
  const coding = new Uint8Array([baud & 255, (baud >> 8) & 255, (baud >> 16) & 255, 0, 0, 0, 8]);
  await device.controlTransferOut({ ...setup, request: 0x20, value: 0 }, coding).catch(() => {});
  await device.controlTransferOut({ ...setup, request: 0x22, value: 3 }).catch(() => {});
}
