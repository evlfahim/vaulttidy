import { describe, it, expect } from 'vitest';
import { ObsidianVaultFS, type ObsidianVaultLike } from './vault-fs';

function makeVault(files: Record<string, string>): ObsidianVaultLike & { files: Map<string, string> } {
  const map = new Map(Object.entries(files));
  return {
    files: map,
    getFiles() {
      return [...map.keys()].map((p) => ({ path: p, name: p.split('/').pop()!, extension: 'md' }));
    },
    async read(f: { path: string }) {
      const c = map.get(f.path);
      if (c === undefined) throw new Error('not found');
      return c;
    },
    async modify(f: { path: string }, content: string) { map.set(f.path, content); },
    async delete(f: { path: string }) { map.delete(f.path); },
    async create(p: string, c: string) { map.set(p, c); },
  };
}

describe('ObsidianVaultFS', () => {
  it('lists root entries and subdirectories', async () => {
    const fs = new ObsidianVaultFS(makeVault({ 'a.md': 'x', 'sub/b.md': 'y' }));
    const root = await fs.list('');
    const names = root.map((e) => e.name).sort();
    expect(names).toContain('a.md');
    expect(names).toContain('sub');
    const sub = await fs.list('sub');
    expect(sub.map((e) => e.name)).toContain('b.md');
  });

  it('reads, writes and deletes files', async () => {
    const vault = makeVault({ 'a.md': 'old' });
    const fs = new ObsidianVaultFS(vault);
    expect(await fs.readFile('a.md')).toBe('old');
    await fs.writeFile('a.md', 'new');
    expect(vault.files.get('a.md')).toBe('new');
    await fs.writeFile('new.md', 'created');
    expect(vault.files.get('new.md')).toBe('created');
    await fs.deleteFile('a.md');
    expect(vault.files.has('a.md')).toBe(false);
  });
});
