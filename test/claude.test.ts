import { describe, expect, it } from 'vitest';
import { addSpend, capProblem, checkProposal, cliBlocks, costUsd, currentSpend, looksLikeApiKey, mergeParts, proposalToPart, systemPrompt, userTurn } from '../src/core/claude';
import type { Part } from '../src/core/parts';

describe('claude panel logic', () => {
  it('prices a reply', () => {
    expect(costUsd({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(4);
    expect(costUsd({ input_tokens: 0, output_tokens: 100_000, cache_read_input_tokens: 1_000_000, server_tool_use: { web_search_requests: 3 } })).toBeCloseTo(2 + 0.2 + 0.03);
    expect(costUsd({})).toBe(0);
  });

  it('tracks the monthly cap', () => {
    const nov = new Date(2026, 10, 30);
    let log = currentSpend(undefined, nov);
    expect(log).toEqual({ month: '2026-11', usd: 0, capUsd: 5 });
    log = addSpend(log, 4.99);
    expect(capProblem(log)).toBeUndefined();
    log = addSpend(log, 0.02);
    expect(capProblem(log)).toMatch(/used up/);
    const dec = currentSpend({ ...log, capUsd: 8 }, new Date(2026, 11, 1));
    expect(dec).toEqual({ month: '2026-12', usd: 0, capUsd: 8 });
    expect(capProblem({ month: 'x', usd: 0, capUsd: 0 })).toMatch(/\$0/);
  });

  it('checks key shape', () => {
    expect(looksLikeApiKey('sk-ant-api03-' + 'a'.repeat(40))).toBe(true);
    expect(looksLikeApiKey('hello')).toBe(false);
  });

  it('keeps the system prompt stable and the screen in the user turn', () => {
    const parts = [{ id: 'm', category: 'motor', brand: 'AE', model: '2207', owned: true, specs: {}, source: 'x', verified: false }] as Part[];
    expect(systemPrompt(parts)).toBe(systemPrompt(parts));
    expect(systemPrompt(parts)).toContain('motor: AE 2207');
    const t = userTurn('why?', 'PID "Tuning"', 'a   \n\n\n\nb');
    expect(t).toContain('<screen tab="PID Tuning">\na\n\nb\n</screen>');
    expect(t.endsWith('why?')).toBe(true);
    expect(userTurn('q', 't', 'x'.repeat(9000))).toContain('(cut short)');
  });

  it('pulls CLI blocks and drops save', () => {
    const text = 'Try:\n```cli\nset simplified_feedforward_gain = 110\nsimplified_tuning apply\nsave\n```\nand\n```\nnot cli here\n```\n```\nget gyro_lpf1_static_hz\n```';
    expect(cliBlocks(text)).toEqual([['set simplified_feedforward_gain = 110', 'simplified_tuning apply'], ['get gyro_lpf1_static_hz']]);
  });

  const good = {
    category: 'battery', brand: 'CNHL', model: 'Black Series 6S 1300mAh 100C', weight_g: 205,
    specs: [{ name: 'cells', value: 6 }, { name: 'Capacity mAh', value: 1300 }, { name: 'weight_g', value: 205 }],
    source_url: 'https://chinahobbyline.com/x', amazon_url: 'https://www.amazon.com/dp/B0TEST', price_usd: 30, notes: 'Bigger pack.',
  };

  it('checks proposals strictly', () => {
    expect(checkProposal(good).errors).toEqual([]);
    expect(checkProposal({ ...good, source_url: 'http://x' }).errors).toContain('source_url must be an https link');
    expect(checkProposal({ ...good, amazon_url: 'https://evil.com/amazon.com' }).errors.length).toBe(1);
    expect(checkProposal({ ...good, category: 'toaster' }).errors.length).toBe(1);
    expect(checkProposal({ brand: 'x' }).errors.length).toBeGreaterThan(3);
  });

  it('turns a proposal into a part with a unique id', () => {
    const p = proposalToPart(checkProposal(good).proposal!, ['cnhl-black-series-6s-1300mah-100c'], '2026-11-30');
    expect(p.id).toBe('cnhl-black-series-6s-1300mah-100c-2');
    expect(p.specs).toEqual({ cells: 6, capacity_mah: 1300 });
    expect(p.weightG).toBe(205);
    expect(p.verified).toBe(false);
    expect(p.links?.[0]).toMatchObject({ store: 'Amazon', priceUsd: [30, 30], checked: '2026-11-30' });
    const merged = mergeParts([{ ...p, id: 'a' }, { ...p, id: 'b', model: 'old' }], [{ ...p, id: 'b', model: 'new' }]);
    expect(merged.map((x) => `${x.id}:${x.model}`)).toEqual(['a:' + p.model, 'b:new']);
  });
});
