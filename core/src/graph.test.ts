import { describe, it, expect } from 'vitest';
import { scanVault, MemoryVaultFS } from './scanner';
import { buildGraph, resolveTarget } from './graph';

function vault() {
  return new MemoryVaultFS({
    'a.md': '# A\nLinks to [[b]] and [[c]].',
    'b.md': '# B\nLinks to [[a]].',
    'c.md': '# C\nNo links.',
    'sub/d.md': '# D\nLinks to [[b]] and [[missing]].',
  });
}

describe('buildGraph', () => {
  it('computes inbound/outbound counts', async () => {
    const scan = await scanVault(vault());
    const g = buildGraph(scan);
    expect(g.outbound.get('a.md')).toBe(2);
    expect(g.inbound.get('b.md')).toBe(2); // from a and sub/d
    expect(g.inbound.get('a.md')).toBe(1);
    expect(g.outbound.get('sub/d.md')).toBe(2); // b + missing (unresolved counts as outbound)
  });

  it('detects orphans and dead ends', async () => {
    const scan = await scanVault(vault());
    const g = buildGraph(scan);
    expect(g.orphans).toContain('sub/d.md');
    expect(g.orphans).not.toContain('a.md');
    expect(g.orphans).not.toContain('c.md');
    expect(g.deadEnds).toContain('c.md');
    expect(g.deadEnds).not.toContain('a.md');
  });

  it('tracks unresolved targets', async () => {
    const scan = await scanVault(vault());
    const g = buildGraph(scan);
    expect(g.unresolved.get('missing')).toBe(1);
  });

  it('deduplicates links in the link list', async () => {
    const fs = new MemoryVaultFS({
      'a.md': '[[b]] [[b]] [[b]]',
      'b.md': 'x',
    });
    const g = buildGraph(await scanVault(fs));
    expect(g.links.filter((l) => l.from === 'a.md' && l.to === 'b.md')).toHaveLength(1);
    expect(g.outbound.get('a.md')).toBe(3);
  });
});

describe('resolveTarget', () => {
  it('resolves by basename and by path', async () => {
    const scan = await scanVault(vault());
    const nameIndex = new Map<string, string[]>();
    for (const n of scan.notes) {
      const arr = nameIndex.get(n.name.toLowerCase()) ?? [];
      arr.push(n.path);
      nameIndex.set(n.name.toLowerCase(), arr);
    }
    expect(resolveTarget('b', scan.notes, nameIndex)).toBe('b.md');
    expect(resolveTarget('sub/d', scan.notes, nameIndex)).toBe('sub/d.md');
    expect(resolveTarget('nope', scan.notes, nameIndex)).toBeUndefined();
  });
});
