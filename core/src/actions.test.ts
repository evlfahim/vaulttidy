import { describe, it, expect } from 'vitest';
import { scanVault, MemoryVaultFS } from './scanner';
import { buildGraph } from './graph';
import { evaluateRules } from './rules';
import { buildProposals, applyProposal, diffLines, setFrontmatterField } from './actions';

const NOW = new Date('2026-12-02T00:00:00Z');

async function setup(files: Record<string, string>) {
  const fs = new MemoryVaultFS(files);
  const scan = await scanVault(fs);
  const graph = buildGraph(scan);
  const rules = evaluateRules(scan, graph, { staleDays: 90 }, NOW);
  return { fs, scan, graph, rules };
}

describe('diffLines', () => {
  it('produces +/- lines', () => {
    const d = diffLines('a\nb\nc', 'a\nB\nc');
    expect(d).toContain('- b');
    expect(d).toContain('+ B');
    expect(d).toContain(' a');
  });
});

describe('setFrontmatterField', () => {
  it('replaces existing key', () => {
    const out = setFrontmatterField('---\nreviewed: 2020-01-01\n---\nbody', 'reviewed', '2026-12-02');
    expect(out).toContain('reviewed: 2026-12-02');
    expect(out).not.toContain('2020-01-01');
  });
  it('adds key when missing', () => {
    const out = setFrontmatterField('---\ntitle: x\n---\nbody', 'reviewed', '2026-12-02');
    expect(out).toContain('reviewed: 2026-12-02');
  });
  it('creates frontmatter when absent', () => {
    const out = setFrontmatterField('body', 'reviewed', '2026-12-02');
    expect(out.startsWith('---\nreviewed: 2026-12-02\n---')).toBe(true);
  });
});

describe('buildProposals', () => {
  it('proposes mark-reviewed for unreviewed notes', async () => {
    const { scan, graph, rules } = await setup({
      'a.md': '---\ncreated: 2026-01-01\n---\nbody',
      'index.md': '# Index\n[[a]]\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90 }, NOW);
    const mark = proposals.find((p) => p.type === 'mark-reviewed' && p.path === 'a.md');
    expect(mark).toBeDefined();
    expect(mark!.changes[0].newContent).toContain('reviewed: 2026-12-02');
  });

  it('proposes archive for very stale notes', async () => {
    const { scan, graph, rules } = await setup({
      'old.md': '---\nupdated: 2025-01-01\nreviewed: 2025-01-01\n---\nbody',
      'index.md': '# Index\n[[old]]\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90, archiveAfterDays: 180 }, NOW);
    const archive = proposals.find((p) => p.type === 'archive' && p.path === 'old.md');
    expect(archive).toBeDefined();
    expect(archive!.changes.some((c) => c.path === 'archive/old.md')).toBe(true);
  });

  it('proposes rewrite for moderately stale notes', async () => {
    const { scan, graph, rules } = await setup({
      'mid.md': '---\nupdated: 2026-07-15\nreviewed: 2026-07-15\n---\nbody',
      'index.md': '# Index\n[[mid]]\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90, archiveAfterDays: 180 }, NOW);
    const rewrite = proposals.find((p) => p.type === 'rewrite' && p.path === 'mid.md');
    expect(rewrite).toBeDefined();
  });

  it('proposes link from hub for orphan notes', async () => {
    const { scan, graph, rules } = await setup({
      'orphan.md': '---\nreviewed: 2026-12-01\nupdated: 2026-12-01\n---\nbody',
      'index.md': '# Index\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90 }, NOW);
    const link = proposals.find((p) => p.type === 'link' && p.path === 'orphan.md');
    expect(link).toBeDefined();
    expect(link!.changes[0].path).toBe('index.md');
    expect(link!.changes[0].newContent).toContain('[[orphan]]');
  });
});

describe('applyProposal', () => {
  it('applies mark-reviewed change', async () => {
    const { fs, scan, graph, rules } = await setup({
      'a.md': '---\ncreated: 2026-01-01\n---\nbody',
      'index.md': '# Index\n[[a]]\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90 }, NOW);
    const mark = proposals.find((p) => p.type === 'mark-reviewed')!;
    await applyProposal(fs, mark);
    const content = await fs.readFile('a.md');
    expect(content).toContain('reviewed: 2026-12-02');
  });

  it('applies archive move (write new + delete old)', async () => {
    const { fs, scan, graph, rules } = await setup({
      'old.md': '---\nupdated: 2025-01-01\nreviewed: 2025-01-01\n---\nbody',
      'index.md': '# Index\n[[old]]\n',
    });
    const proposals = buildProposals(scan, graph, rules, { staleDays: 90, archiveAfterDays: 180 }, NOW);
    const archive = proposals.find((p) => p.type === 'archive')!;
    await applyProposal(fs, archive);
    await expect(fs.readFile('old.md')).rejects.toThrow();
    expect(await fs.readFile('archive/old.md')).toContain('body');
  });
});

describe('archive skipping', () => {
  it('does not propose actions for archived notes', async () => {
    const files = {
      'archive/old.md': '---\ntitle: Old\n---\nNo links',
      'a.md': '---\ntitle: A\n---\nBody',
      'b.md': '---\nreviewed: 2026-11-30\n---\nBody [[a]]',
    };
    const scan = await scanVault(new MemoryVaultFS(files));
    const graph = buildGraph(scan);
    const rules = evaluateRules(scan, graph, { staleDays: 30 }, NOW);
    const proposals = buildProposals(scan, graph, rules, { staleDays: 30 }, NOW);
    expect(proposals.filter((p) => p.path === 'archive/old.md')).toHaveLength(0);
  });
});
