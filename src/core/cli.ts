import { Receiver, Transport, TimeoutError } from './transport';

const PROMPT = '\r\n# ';

/**
 * Betaflight CLI over a serial transport.
 * Sending "#" switches the FC from MSP into CLI mode; each command answers with its output and the "# " prompt.
 */
export class CliSession {
  private rx: Receiver;
  private busy = false;
  inCli = false;

  constructor(private transport: Transport, private timeoutMs = 3000 * (transport.slowFactor ?? 1)) {
    this.rx = new Receiver(transport);
  }

  /** Enter CLI mode. Retries once with a newline in case the FC was already in CLI. */
  async enter(): Promise<void> {
    this.rx.clear();
    await this.transport.write('#');
    try {
      await this.rx.waitFor(() => this.rx.text().endsWith(PROMPT), this.timeoutMs, 'the CLI prompt');
    } catch (e) {
      if (!(e instanceof TimeoutError)) throw e;
      this.rx.clear();
      await this.transport.write('\r\n');
      await this.rx.waitFor(() => this.rx.text().endsWith(PROMPT), this.timeoutMs, 'the CLI prompt');
    }
    this.inCli = true;
  }

  /**
   * Run one raw CLI command and return its output (without the echoed command and the prompt).
   * Policy checks happen in the caller (ConnectionManager); this class only talks to the FC.
   */
  async run(command: string, timeoutMs = this.timeoutMs): Promise<string> {
    if (this.transport.slowFactor && timeoutMs !== this.timeoutMs) timeoutMs *= this.transport.slowFactor;
    if (!this.inCli) throw new Error('Not in CLI mode');
    if (this.busy) throw new Error('Another CLI command is still running');
    this.busy = true;
    try {
      this.rx.clear();
      await this.transport.write(command + '\r\n');
      await this.rx.waitFor(() => this.rx.text().endsWith(PROMPT), timeoutMs, `"${command}" to finish`);
      return cleanOutput(this.rx.text(), command);
    } finally {
      this.busy = false;
    }
  }

  /** Leave CLI. The FC reboots; unsaved changes are discarded. */
  async exit(): Promise<void> {
    await this.transport.write('exit\r\n');
    this.inCli = false;
  }

  dispose(): void {
    this.rx.dispose();
  }
}

/** Strip the echoed command line and the trailing prompt, normalise line endings. */
export function cleanOutput(raw: string, command: string): string {
  let text = raw.endsWith(PROMPT) ? raw.slice(0, -PROMPT.length) : raw;
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n');
  if (lines.length && lines[0].trim() === command.trim()) lines.shift();
  return lines.join('\n').replace(/^\n+/, '').replace(/\n+$/, '');
}
