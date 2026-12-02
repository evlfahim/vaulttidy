/**
 * Vault scanner: walks .md files and parses frontmatter, wikilinks and dates.
 * Pure TypeScript, no UI imports. Works against a VaultFS abstraction.
 */

export interface VaultFS {
  /** List entries in a directory (relative path, '' for root). */
  list(dir: string): Promise<{ name: string; isDirectory: boolean }[]>;
  /** Read a file's text content. */
  readFile(path: string): Promise<string>;
  /** Write a file's text content (optional; required for apply). */
  writeFile?(path: string, content: string): Promise<void>;
  /** Delete a file (optional; required for archive). */
  deleteFile?(path: string): Promise<void>;
}

export interface ParsedFrontmatter {
  /** Raw key/value pairs (values are strings, trimmed). */
  fields: Record<string, string>;
  /** Date-like fields normalized to ISO yyyy-mm-dd when possible. */
  dates: Record<string, string>;
}

export interface Wikilink {
  /** Link target (note name, without extension). */
  target: string;
  /** Optional heading/block anchor. */
  anchor?: string;
  /** Optional display alias. */
  alias?: string;
  /** Line number (1-based) where the link appears. */
  line: number;
}

export interface NoteFile {
  /** Vault-relative path, posix separators. */
  path: string;
  /** Note name without extension (basename). */
  name: string;
  content: string;
  frontmatter: ParsedFrontmatter;
  wikilinks: Wikilink[];
  /** ISO dates found in frontmatter (normalized). */
  dates: Record<string, string>;
}

export interface ScanResult {
  notes: NoteFile[];
  /** Total .md files found. */
  total: number;
  /** Files skipped (unreadable). */
  errors: { path: string; error: string }[];
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---/;
const WIKILINK_RE = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;
const ISO_DATE_RE = /\b(\d{4}-\d{2}-\d{2})\b/;

/** Normalize a date-ish string to yyyy-mm-dd, or undefined. */
export function normalizeDate(value: string): string | undefined {
  const m = value.trim().match(ISO_DATE_RE);
  if (!m) return undefined;
  const d = new Date(m[1] + 'T00:00:00Z');
  if (isNaN(d.getTime())) return undefined;
  return m[1];
}

/** Parse a YAML-ish frontmatter block (flat key: value pairs). */
export function parseFrontmatter(content: string): ParsedFrontmatter {
  const m = content.match(FRONTMATTER_RE);
  const fields: Record<string, string> = {};
  const dates: Record<string, string> = {};
  if (!m) return { fields, dates };
  for (const rawLine of m[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (!key) continue;
    // strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    fields[key] = value;
    const d = normalizeDate(value);
    if (d) dates[key] = d;
  }
  return { fields, dates };
}

/** Extract all wikilinks from content (ignoring frontmatter block). */
export function extractWikilinks(content: string): Wikilink[] {
  const body = content.replace(FRONTMATTER_RE, '');
  const links: Wikilink[] = [];
  const lines = body.split(/\r?\n/);
  // compute line numbers by scanning with offsets
  let offset = 0;
  const lineStarts: number[] = [];
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1; // +1 for \n (approx; \r\n handled by regex tolerance)
  }
  let match: RegExpExecArray | null;
  const re = new RegExp(WIKILINK_RE.source, 'g');
  while ((match = re.exec(body)) !== null) {
    const target = match[1].trim();
    if (!target) continue;
    const anchor = match[2]?.trim() || undefined;
    const alias = match[3]?.trim() || undefined;
    const lineIdx = lineStarts.findIndex((s, i) => match!.index >= s && (i + 1 >= lineStarts.length || match!.index < lineStarts[i + 1]));
    links.push({ target, anchor, alias, line: lineIdx >= 0 ? lineIdx + 1 : 1 });
  }
  return links;
}

/** Walk the vault recursively and parse every .md file. */
export async function scanVault(fs: VaultFS, root = ''): Promise<ScanResult> {
  const notes: NoteFile[] = [];
  const errors: { path: string; error: string }[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.list(dir);
    } catch (e) {
      errors.push({ path: dir || '.', error: e instanceof Error ? e.message : String(e) });
      return;
    }
    for (const entry of entries) {
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        await walk(path);
      } else if (entry.name.toLowerCase().endsWith('.md')) {
        try {
          const content = await fs.readFile(path);
          const frontmatter = parseFrontmatter(content);
          notes.push({
            path,
            name: entry.name.replace(/\.md$/i, ''),
            content,
            frontmatter,
            wikilinks: extractWikilinks(content),
            dates: frontmatter.dates,
          });
        } catch (e) {
          errors.push({ path, error: e instanceof Error ? e.message : String(e) });
        }
      }
    }
  }

  await walk(root);
  notes.sort((a, b) => a.path.localeCompare(b.path));
  return { notes, total: notes.length, errors };
}

/** In-memory VaultFS for tests, web UI and Obsidian plugin. */
export class MemoryVaultFS implements VaultFS {
  private files = new Map<string, string>();
  constructor(files: Record<string, string> = {}) {
    for (const [p, c] of Object.entries(files)) this.files.set(p.replace(/^\.\//, ''), c);
  }
  add(path: string, content: string): void {
    this.files.set(path.replace(/^\.\//, ''), content);
  }
  async list(dir: string) {
    const prefix = dir ? dir.replace(/\/$/, '') + '/' : '';
    const names = new Map<string, boolean>(); // name -> isDirectory
    for (const p of this.files.keys()) {
      if (!p.startsWith(prefix)) continue;
      const rest = p.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash === -1) {
        names.set(rest, false);
      } else {
        names.set(rest.slice(0, slash), true);
      }
    }
    return [...names.entries()].map(([name, isDirectory]) => ({ name, isDirectory }));
  }
  async readFile(path: string) {
    const c = this.files.get(path.replace(/^\.\//, ''));
    if (c === undefined) throw new Error(`File not found: ${path}`);
    return c;
  }
  async writeFile(path: string, content: string) {
    this.files.set(path.replace(/^\.\//, ''), content);
  }
  async deleteFile(path: string) {
    this.files.delete(path.replace(/^\.\//, ''));
  }
}
