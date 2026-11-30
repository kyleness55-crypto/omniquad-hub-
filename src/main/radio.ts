/**
 * EdgeTX radio over USB Storage: finds the radio's SD card drive, reads RADIO/radio.yml and the
 * model files, and writes model edits (backup first, then write, then read back).
 */
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { ModelEdit, RadioInfo, applyModelEdits, checkEdits, parseModel, parseRadio, Model } from '../core/edgetx';

export interface RadioModelEntry {
  file: string;
  name: string;
  current: boolean;
}

export interface RadioConnection {
  root: string;
  radio: RadioInfo;
  models: RadioModelEntry[];
}

const looksLikeRadio = (root: string) => existsSync(path.join(root, 'RADIO', 'radio.yml')) && existsSync(path.join(root, 'MODELS'));

async function candidates(): Promise<string[]> {
  const out: string[] = [];
  if (process.env.OMNI_RADIO_DIR) out.push(process.env.OMNI_RADIO_DIR);
  if (process.platform === 'win32') {
    for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') out.push(`${l}:\\`);
  } else {
    const bases = process.platform === 'darwin' ? ['/Volumes'] : [`/media/${os.userInfo().username}`, `/run/media/${os.userInfo().username}`, '/media'];
    for (const b of bases) {
      try {
        for (const d of await readdir(b)) out.push(path.join(b, d));
      } catch {
        /* not there */
      }
    }
  }
  return out;
}

export class RadioService {
  conn?: RadioConnection;
  constructor(private backupDir: string) {}

  async find(): Promise<string[]> {
    return (await candidates()).filter((p) => {
      try {
        return looksLikeRadio(p);
      } catch {
        return false;
      }
    });
  }

  async connect(root?: string): Promise<RadioConnection> {
    let r = root;
    if (!r) {
      const found = await this.find();
      if (!found.length)
        throw new Error('No EdgeTX radio found. Turn the radio on, plug in the USB cable and pick "USB Storage (SD)" on the radio screen. Then click Connect again.');
      r = found[0];
    }
    if (!looksLikeRadio(r)) throw new Error(`${r} doesn't look like an EdgeTX SD card (no RADIO/radio.yml and MODELS folder). EdgeTX 2.6 or newer is needed.`);
    const radio = parseRadio(await readFile(path.join(r, 'RADIO', 'radio.yml'), 'utf8'));
    const models: RadioModelEntry[] = [];
    for (const f of (await readdir(path.join(r, 'MODELS'))).filter((n) => /^model\d+\.yml$/i.test(n)).sort()) {
      const m = parseModel(await readFile(path.join(r, 'MODELS', f), 'utf8'));
      models.push({ file: f, name: m.name || f, current: f === radio.currentModel });
    }
    this.conn = { root: r, radio, models };
    return this.conn;
  }

  disconnect() {
    this.conn = undefined;
  }

  private modelPath(file: string): string {
    if (!this.conn) throw new Error('Connect the radio first.');
    if (!/^model\d+\.yml$/i.test(file)) throw new Error('Not a model file.');
    return path.join(this.conn.root, 'MODELS', file);
  }

  async readModel(file: string): Promise<{ text: string; model: Model }> {
    const text = await readFile(this.modelPath(file), 'utf8');
    return { text, model: parseModel(text) };
  }

  /** Backs up, writes and reads back. `expected` is the text the edits were made against. */
  async writeModel(file: string, edits: ModelEdit[], expected: string, opts: { unlockSticks?: boolean } = {}): Promise<{ backup: string; text: string; model: Model }> {
    const p = this.modelPath(file);
    const now = await readFile(p, 'utf8');
    if (now !== expected) throw new Error('The model file changed on the radio since the app read it. Reload the model and make the changes again. Nothing was written.');
    const { errors } = checkEdits(parseModel(now), edits, opts);
    if (errors.length) throw new Error(errors.join(' '));
    const next = applyModelEdits(now, edits);
    parseModel(next); // must still read back
    await mkdir(this.backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backup = path.join(this.backupDir, `${this.conn!.radio.board ?? 'radio'}_${file.replace(/\.yml$/i, '')}_${stamp}.yml`);
    await copyFile(p, backup);
    await writeFile(p, next, 'utf8');
    const back = await readFile(p, 'utf8');
    if (back !== next) {
      await writeFile(p, now, 'utf8').catch(() => undefined);
      throw new Error(`The radio didn't keep the change (read-back didn't match). The original was put back; a copy is in ${backup}.`);
    }
    return { backup, text: back, model: parseModel(back) };
  }

  async listBackups(): Promise<string[]> {
    try {
      return (await readdir(this.backupDir)).filter((n) => n.endsWith('.yml')).sort().reverse();
    } catch {
      return [];
    }
  }

  /** Puts a backed-up model file back (backs up the current one first). */
  async restoreModel(file: string, backupName: string): Promise<string> {
    const p = this.modelPath(file);
    if (!/^[\w.-]+\.yml$/.test(backupName)) throw new Error('Bad backup name.');
    const src = path.join(this.backupDir, backupName);
    const text = await readFile(src, 'utf8');
    parseModel(text);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const before = path.join(this.backupDir, `${this.conn!.radio.board ?? 'radio'}_${file.replace(/\.yml$/i, '')}_${stamp}_before-restore.yml`);
    await copyFile(p, before);
    await writeFile(p, text, 'utf8');
    return before;
  }
}
