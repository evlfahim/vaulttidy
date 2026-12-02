import { describe, it, expect } from 'vitest';
import { scanVault, MemoryVaultFS } from './scanner';
import { buildGraph } from './graph';
import { evaluateRules, lastActivityDate } from './rules';

const NOW = new Date('2026-12-02T00:00:00Z');

async function setup(files: Record<string, string>) {
  const scan = await scanVault(new MemoryVaultFS(files));
  const graph = buildGraph(scan);
  return { scan, graph };
}

describe('rule engine', () => {
  it('flags unreviewed notes missing review marker', async () => {
    const { scan, graph } = await setup({ 'a.md': '---\ntitle: A\n---\nBody' });
    const r = evaluateRules(scan, graph, { staleDays: 90 }, NOW);
    expect(r.byPath.get('a.md')).toContain('unreviewed');
  });

  it('flags stale notes with old activity date', async () => {
    const { scan, graph } = await setup({
      'a.md': '---\nreviewed: 2026-01-01\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-01\n---\nBody [[a]]',
    });
    const r = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
    const a = r.findings.find((f) => f.path === 'a.md' && f.rule === 'stale');
    expect(a).toBeDefined();
    expect(a!.ageDays).toBeGreaterThan(30);
  });

  it('flags unlinked notes with zero inbound', async () => {
    const { scan, graph } = await setup({
      'a.md': '---\nreviewed: 2026-11-01\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-01\n---\nNo links',
    });
    const r = evaluateRules(scan, graph, { staleDays: 365 }, NOW);
    expect(r.byPath.get('a.md')).toContain('unlinked');
    expect(r.byPath.get('b.md') ?? []).not.toContain('unlinked');
  });

  it('does not flag fresh, linked, reviewed notes', async () => {
    const { scan, graph } = await setup({
      'a.md': '---\nreviewed: 2026-11-30\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    });
    const r = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
    expect(r.findings.filter((f) => f.path === 'a.md')).toHaveLength(0);
  });

  it('flags notes with no activity date as stale', async () => {
    const { scan, graph } = await setup({ 'a.md': '---\ntitle: A\n---\nBody [[b]]', 'b.md': '---\nreviewed: 2026-11-30\n---\nBody' });
    const r = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
    const f = r.findings.find((f) => f.path === 'a.md' && f.rule === 'stale');
    expect(f).toBeDefined();
    expect(f!.message).toMatch(/No activity date/);
  });

  it('lastActivityDate picks latest across fields', async () => {
    const { scan } = await setup({ 'a.md': '---\ncreated: 2026-01-01\nupdated: 2026-06-01\n---\nBody' });
    const d = lastActivityDate(scan.notes[0], ['created', 'updated']);
    expect(d?.toISOString().slice(0, 10)).toBe('2026-06-01');
  });
});

describe('archive skipping', () => {
  it('skips notes under archive/ in rules', async () => {
    const { scan, graph } = await setup({
      'archive/old.md': '---\ntitle: Old\n---\nNo links',
      'a.md': '---\nreviewed: 2026-11-30\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    });
    const r = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
    expect(r.findings.filter((f) => f.path === 'archive/old.md')).toHaveLength(0);
  });
});
