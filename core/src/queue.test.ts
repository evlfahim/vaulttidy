import { describe, it, expect } from 'vitest';
import { MemoryVaultFS } from './scanner';
import { BatchQueue } from './queue';
import type { ActionProposal } from './actions';

function proposal(id: string, changes: { path: string; newContent?: string }[]): ActionProposal {
  return { id, type: 'rewrite', path: 'a.md', title: id, description: '', preview: '', changes };
}

describe('BatchQueue', () => {
  it('applies and undoes a write proposal', async () => {
    const fs = new MemoryVaultFS({ 'a.md': 'old' });
    const q = new BatchQueue(fs, [proposal('p1', [{ path: 'a.md', newContent: 'new' }])]);
    await q.apply('p1');
    expect(await fs.readFile('a.md')).toBe('new');
    expect(q.appliedCount).toBe(1);
    expect(q.pendingCount).toBe(0);
    await q.undo();
    expect(await fs.readFile('a.md')).toBe('old');
    expect(q.appliedCount).toBe(0);
  });

  it('applies and undoes an archive (move) proposal', async () => {
    const fs = new MemoryVaultFS({ 'a.md': 'content' });
    const q = new BatchQueue(fs, [proposal('p1', [
      { path: 'archive/a.md', newContent: 'content' },
      { path: 'a.md', newContent: undefined },
    ])]);
    await q.apply('p1');
    expect(await fs.readFile('archive/a.md')).toBe('content');
    await expect(fs.readFile('a.md')).rejects.toThrow();
    await q.undo();
    expect(await fs.readFile('a.md')).toBe('content');
    await expect(fs.readFile('archive/a.md')).rejects.toThrow();
  });

  it('dry-run records without writing', async () => {
    const fs = new MemoryVaultFS({ 'a.md': 'old' });
    const q = new BatchQueue(fs, [proposal('p1', [{ path: 'a.md', newContent: 'new' }])]);
    q.dryRun = true;
    await q.apply('p1');
    expect(await fs.readFile('a.md')).toBe('old');
    expect(q.appliedCount).toBe(1);
    await q.undo();
    expect(await fs.readFile('a.md')).toBe('old');
    expect(q.appliedCount).toBe(0);
  });

  it('applyAll applies everything pending', async () => {
    const fs = new MemoryVaultFS({ 'a.md': 'a', 'b.md': 'b' });
    const q = new BatchQueue(fs, [
      proposal('p1', [{ path: 'a.md', newContent: 'A' }]),
      proposal('p2', [{ path: 'b.md', newContent: 'B' }]),
    ]);
    await q.applyAll();
    expect(await fs.readFile('a.md')).toBe('A');
    expect(await fs.readFile('b.md')).toBe('B');
    expect(q.pendingCount).toBe(0);
  });
});
