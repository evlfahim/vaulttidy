import { describe, it, expect } from 'vitest';
import { scanVault, MemoryVaultFS } from './scanner';
import { buildGraph } from './graph';
import { evaluateRules } from './rules';
import { buildQueue, totalImpact } from './scoring';

const NOW = new Date('2026-12-02T00:00:00Z');

async function setup(files: Record<string, string>) {
  const scan = await scanVault(new MemoryVaultFS(files));
  const graph = buildGraph(scan);
  const rules = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
  return { scan, graph, rules };
}

describe('scoring', () => {
  it('orders queue by impact score descending', async () => {
    const { scan, graph, rules } = await setup({
      'a.md': '---\nreviewed: 2026-01-01\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
      'c.md': '---\ntitle: C\n---\nNo links',
    });
    const q = buildQueue(scan, graph, rules);
    expect(q.length).toBeGreaterThan(0);
    for (let i = 1; i < q.length; i++) expect(q[i - 1].score).toBeGreaterThanOrEqual(q[i].score);
    // c.md: unreviewed + stale + unlinked = highest
    expect(q[0].path).toBe('c.md');
  });

  it('compound bonus increases score for multi-rule notes', async () => {
    const { scan, graph, rules } = await setup({
      'a.md': '---\ntitle: A\n---\nBody',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    });
    const q = buildQueue(scan, graph, rules);
    const a = q.find((n) => n.path === 'a.md')!;
    expect(a.findings.length).toBeGreaterThanOrEqual(2);
    expect(a.compoundBonus).toBeGreaterThan(0);
  });

  it('scoreNote gives stale age bonus capped', async () => {
    const { scan, graph, rules } = await setup({
      'a.md': '---\nreviewed: 2020-01-01\n---\nBody [[b]]',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody',
    });
    const q = buildQueue(scan, graph, rules);
    const a = q.find((n) => n.path === 'a.md')!;
    const stale = a.breakdown.find((b) => b.rule === 'stale')!;
    expect(stale.points).toBeLessThanOrEqual(5 + 10);
  });

  it('totalImpact sums scores', async () => {
    const { scan, graph, rules } = await setup({
      'a.md': '---\ntitle: A\n---\nBody',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    });
    const q = buildQueue(scan, graph, rules);
    expect(totalImpact(q)).toBe(q.reduce((s, n) => s + n.score, 0));
  });
});

describe('archive skipping', () => {
  it('excludes archived notes from queue', async () => {
    const { scan, graph, rules } = await setup({
      'archive/old.md': '---\ntitle: Old\n---\nNo links',
      'a.md': '---\ntitle: A\n---\nBody',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    });
    const q = buildQueue(scan, graph, rules);
    expect(q.find((n) => n.path === 'archive/old.md')).toBeUndefined();
  });
});
