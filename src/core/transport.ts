/** A byte pipe to the flight controller (real serial port in the app, a fake FC in tests). */
export interface Transport {
  write(data: Uint8Array | string): Promise<void>;
  /** Subscribe to incoming bytes. Returns an unsubscribe function. */
  onData(cb: (chunk: Uint8Array) => void): () => void;
  close(): Promise<void>;
  isOpen(): boolean;
  /** Slow link (Bluetooth): waits are stretched this many times. */
  slowFactor?: number;
}

/** Collects incoming bytes so callers can wait for a pattern or a byte count. */
export class Receiver {
  private buf: number[] = [];
  private waiters: Array<() => void> = [];
  private unsubscribe: () => void;

  constructor(private transport: Transport) {
    this.unsubscribe = transport.onData((chunk) => {
      for (const b of chunk) this.buf.push(b);
      const w = this.waiters;
      this.waiters = [];
      w.forEach((fn) => fn());
    });
  }

  text(): string {
    return Buffer.from(this.buf).toString('latin1');
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.buf);
  }

  clear(): void {
    this.buf = [];
  }

  /** Drop the first n bytes. */
  consume(n: number): void {
    this.buf.splice(0, n);
  }

  /** Resolve once `test` returns true for the buffered data, or reject after timeoutMs. */
  waitFor(test: () => boolean, timeoutMs: number, what: string): Promise<void> {
    if (test()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== check);
        reject(new TimeoutError(`Timed out after ${timeoutMs} ms waiting for ${what}`));
      }, timeoutMs);
      const check = () => {
        if (test()) {
          clearTimeout(timer);
          resolve();
        } else {
          this.waiters.push(check);
        }
      };
      this.waiters.push(check);
    });
  }

  dispose(): void {
    this.unsubscribe();
  }
}

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}
