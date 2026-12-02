import { describe, it, expect } from 'vitest';
import { parseFrontmatter, extractWikilinks, normalizeDate, scanVault, MemoryVaultFS } from './scanner';

describe('normalizeDate', () => {
  it('extracts ISO dates', () => {
    expect(normalizeDate('2026-01-15')).toBe('2026-01-15');
    expect(normalizeDate('reviewed: 2025-12-31')).toBe('2025-12-31');
    expect(normalizeDate('not a date')).toBeUndefined();
  });
});

describe('parseFrontmatter', () => {
  it('parses flat key/value pairs and normalizes dates', () => {
    const content = '---\ntitle: Hello\nreviewed: 2026-01-10\ntags: [a, b]\n---\nBody [[Link]]';
    const fm = parseFrontmatter(content);
    expect(fm.fields.title).toBe('Hello');
    expect(fm.dates.reviewed).toBe('2026-01-10');
    expect(fm.fields.tags).toBe('[a, b]');
  });
  it('returns empty for missing frontmatter', () => {
    const fm = parseFrontmatter('no frontmatter');
    expect(fm.fields).toEqual({});
  });
});

describe('extractWikilinks', () => {
  it('extracts target, anchor and alias with line numbers', () => {
    const content = '---\ntitle: x\n---\nFirst [[Note One]]\nSecond [[Note Two#Heading|alias]]\n';
    const links = extractWikilinks(content);
    expect(links).toHaveLength(2);
    expect(links[0].target).toBe('Note One');
    expect(links[1].target).toBe('Note Two');
    expect(links[1].anchor).toBe('Heading');
    expect(links[1].alias).toBe('alias');
  });
});

describe('scanVault', () => {
  it('walks nested dirs, skips dotfiles and non-md files', async () => {
    const fs = new MemoryVaultFS({
      'a.md': '---\nreviewed: 2026-01-01\n---\nLinks [[b]]',
      'sub/b.md': 'Links [[a]] and [[c]]',
      'sub/deep/c.md': 'No links',
      '.hidden/d.md': 'hidden',
      'sub/image.png': 'binary',
    });
    const result = await scanVault(fs);
    expect(result.total).toBe(3);
    expect(result.notes.map((n) => n.path)).toEqual(['a.md', 'sub/b.md', 'sub/deep/c.md']);
    const a = result.notes.find((n) => n.path === 'a.md')!;
    expect(a.dates.reviewed).toBe('2026-01-01');
    expect(a.wikilinks[0].target).toBe('b');
  });
});
