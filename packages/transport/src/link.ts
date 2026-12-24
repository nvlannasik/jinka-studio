/** One open connection to a machine. `write` resolves when the bytes have been handed over. */
export interface MachineLink {
  readonly name: string;
  /** Technical description, shown so it can be copied for troubleshooting. */
  readonly details?: string;
  write(data: Uint8Array): Promise<void>;
  /** Must also end a write that is still waiting. */
  close(): Promise<void>;
}

/** Accepts everything and moves nothing: lets the app run without a machine. */
export const openSimulator = (): MachineLink => ({
  name: 'mesin simulasi',
  write: () => new Promise((resolve) => setTimeout(resolve, 2)),
  close: async () => {},
});
