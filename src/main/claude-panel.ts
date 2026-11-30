/**
 * Claude panel, main process side. Kyle's own API key is stored encrypted with Electron
 * safeStorage (Windows DPAPI) and only ever used here; the renderer never sees it.
 * Claude can't touch the flight controller: replies only carry text, CLI suggestions and
 * part cards. Spend is tracked per month against a cap Kyle sets (default $5).
 */
import Anthropic from '@anthropic-ai/sdk';
import { safeStorage } from 'electron';
import {
  addSpend,
  capProblem,
  checkProposal,
  CLAUDE_MODEL,
  cliBlocks,
  costUsd,
  currentSpend,
  FALLBACK_BETA,
  looksLikeApiKey,
  PartProposal,
  proposalToPart,
  PROPOSE_PART_TOOL,
  SpendLog,
  systemPrompt,
  userTurn,
} from '../core/claude';
import type { Part } from '../core/parts';
import type { Store } from './store';

const KEY_FILE = 'key.bin';
const SPEND_FILE = 'spend.json';
const MAX_ROUNDS = 6;

export interface AskInput {
  question: string;
  tab: string;
  screen: string;
}

export interface AskResult {
  text: string;
  cli: string[][];
  proposals: Array<{ id: string; part: Part }>;
  costUsd: number;
  spend: SpendLog;
  note?: string;
}

export class ClaudePanel {
  private history: Anthropic.Beta.BetaMessageParam[] = [];
  /** tool_result blocks owed to the API when a turn ended mid tool loop; sent with the next question. */
  private owed: Anthropic.Beta.BetaToolResultBlockParam[] = [];
  private proposals = new Map<string, PartProposal>();
  private busy = false;
  private abort?: AbortController;

  constructor(private store: Store, private send: (channel: string, payload: unknown) => void) {}

  async spend(): Promise<SpendLog> {
    return currentSpend(await this.store.readJson<SpendLog>(SPEND_FILE), new Date());
  }

  async status() {
    return {
      hasKey: !!(await this.store.readBinary(KEY_FILE)),
      canEncrypt: safeStorage.isEncryptionAvailable(),
      spend: await this.spend(),
      busy: this.busy,
      turns: this.history.filter((m) => m.role === 'user' && typeof m.content === 'string').length,
      model: CLAUDE_MODEL,
    };
  }

  async setKey(key: string) {
    const k = key.trim();
    if (!looksLikeApiKey(k)) throw new Error('That does not look like a Claude API key. It starts with sk-ant-.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not lock the key, so it was not saved.');
    await this.store.writeBinary(KEY_FILE, safeStorage.encryptString(k));
    return this.status();
  }

  async clearKey() {
    await this.store.writeBinary(KEY_FILE, undefined);
    return this.status();
  }

  async setCap(usd: number) {
    if (!(usd >= 0 && usd <= 200)) throw new Error('Pick a monthly limit between $0 and $200.');
    const s = await this.spend();
    await this.store.writeJson(SPEND_FILE, { ...s, capUsd: Math.round(usd * 100) / 100 });
    return this.status();
  }

  reset() {
    this.history = [];
    this.owed = [];
    this.proposals.clear();
  }

  stop() {
    this.abort?.abort();
  }

  private async client(): Promise<Anthropic> {
    const enc = await this.store.readBinary(KEY_FILE);
    if (!enc) throw new Error('Add your Claude API key first.');
    return new Anthropic({ apiKey: safeStorage.decryptString(enc), maxRetries: 2 });
  }

  async ask(input: AskInput): Promise<AskResult> {
    if (this.busy) throw new Error('Claude is still answering the last question.');
    let spend = await this.spend();
    const cap = capProblem(spend);
    if (cap) throw new Error(cap);
    if (!input.question.trim()) throw new Error('Type a question first.');
    const client = await this.client();
    const system = systemPrompt((await this.store.parts()).parts);

    this.busy = true;
    this.abort = new AbortController();
    const before = this.history.length;
    const content: Anthropic.Beta.BetaContentBlockParam[] = [...this.owed, { type: 'text', text: userTurn(input.question, input.tab, input.screen) }];
    this.owed = [];
    this.history.push({ role: 'user', content });
    const texts: string[] = [];
    const found: Array<{ id: string; part: Part }> = [];
    let cost = 0;
    let note: string | undefined;
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const stream = client.beta.messages.stream(
          {
            model: CLAUDE_MODEL,
            max_tokens: 16000,
            betas: [FALLBACK_BETA],
            fallbacks: 'default',
            output_config: { effort: 'medium' },
            cache_control: { type: 'ephemeral' },
            system: [{ type: 'text', text: system }],
            tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }, PROPOSE_PART_TOOL as unknown as Anthropic.Beta.BetaTool],
            messages: this.history,
          },
          { signal: this.abort.signal },
        );
        stream.on('text', (t) => this.send('claude:delta', t));
        const msg = await stream.finalMessage();
        const c = costUsd(msg.usage as never);
        cost += c;
        spend = addSpend(spend, c);
        await this.store.writeJson(SPEND_FILE, spend);
        // Keep the reply exactly as it came (thinking blocks included), so the next turn stays valid.
        this.history.push({ role: 'assistant', content: msg.content as unknown as Anthropic.Beta.BetaContentBlockParam[] });
        for (const b of msg.content) {
          if (b.type === 'text') texts.push(b.text);
          if (b.type === 'fallback') note = `This answer came from ${b.to.model}, because ${b.from.model} declined it.`;
        }
        if (msg.stop_reason === 'refusal') {
          note = 'Claude declined to answer that one. Try asking it a different way.';
          break;
        }
        if (msg.stop_reason === 'pause_turn') {
          this.send('claude:delta', '\n');
          continue;
        }
        if (msg.stop_reason !== 'tool_use') {
          if (msg.stop_reason === 'max_tokens') note = 'The answer was cut short. Ask Claude to continue.';
          break;
        }
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const b of msg.content) {
          if (b.type !== 'tool_use') continue;
          if (b.name !== PROPOSE_PART_TOOL.name) {
            results.push({ type: 'tool_result', tool_use_id: b.id, is_error: true, content: 'Unknown tool.' });
            continue;
          }
          const chk = checkProposal(b.input);
          if (!chk.proposal) {
            results.push({ type: 'tool_result', tool_use_id: b.id, is_error: true, content: `Not shown. Fix and call again: ${chk.errors.join('; ')}` });
            continue;
          }
          const id = `p${Date.now().toString(36)}${found.length}`;
          this.proposals.set(id, chk.proposal);
          const lib = await this.store.parts();
          found.push({ id, part: proposalToPart(chk.proposal, lib.parts.map((p) => p.id), today()) });
          results.push({ type: 'tool_result', tool_use_id: b.id, content: 'Shown to the pilot as a card. He decides whether to add it; do not assume it was added.' });
        }
        if (round === MAX_ROUNDS - 1 || capProblem(spend)) {
          this.owed = results;
          if (capProblem(spend)) note = capProblem(spend);
          break;
        }
        this.history.push({ role: 'user', content: results });
      }
    } catch (e) {
      // Drop the half-finished turn so the conversation stays valid for the next question.
      this.history.length = before;
      this.owed = [];
      throw new Error(friendlyError(e));
    } finally {
      this.busy = false;
      this.abort = undefined;
    }
    const text = texts.join('\n\n').trim();
    return { text, cli: cliBlocks(text), proposals: found, costUsd: cost, spend, note };
  }

  async addPart(id: string) {
    const p = this.proposals.get(id);
    if (!p) throw new Error('That part card is out of date. Ask Claude again.');
    const lib = await this.store.parts();
    const part = proposalToPart(p, lib.parts.map((x) => x.id), today());
    await this.store.addUserPart(part);
    this.proposals.delete(id);
    return part;
  }
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function friendlyError(e: unknown): string {
  if (e instanceof Anthropic.APIUserAbortError) return 'Stopped.';
  if (e instanceof Anthropic.AuthenticationError) return 'Your API key was not accepted. Check it in the Claude settings.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Your API key is not allowed to use this model.';
  if (e instanceof Anthropic.RateLimitError) return 'Too many questions too fast, or your account is out of credit. Wait a minute and try again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Claude. Check the internet connection.';
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status ?? 'no status'}). ${String(e.message).replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]').slice(0, 300)}`;
  return String((e as Error)?.message ?? e).replace(/sk-ant-[A-Za-z0-9_-]+/g, '[key]');
}
