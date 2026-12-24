import type { MachineLink } from './link';

export interface SerialOptions {
  baudRate: number;
  flowControl: FlowControlType;
}

export async function openSerialPort(port: SerialPort, options: SerialOptions): Promise<MachineLink> {
  await port.open({ ...options, bufferSize: 255 });
  if (options.flowControl === 'none') {
    await port.setSignals({ dataTerminalReady: true, requestToSend: true }).catch(() => {});
  }
  const writer = port.writable!.getWriter();
  let waiting = false;
  return {
    name: 'port serial',
    async write(data) {
      waiting = true;
      await writer.write(data as Uint8Array<ArrayBuffer>);
      waiting = false;
    },
    async close() {
      // Abort also drops bytes the system has not sent yet, so only use it to end a stuck write.
      if (waiting) await writer.abort().catch(() => {});
      writer.releaseLock();
      await port.close();
    },
  };
}
