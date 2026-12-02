/**
 * Action proposals: archive, rewrite, link, mark-reviewed.
 * Each proposal carries a preview diff and a list of file changes.
 * Pure TypeScript, no UI imports.
 */
import type { NoteFile, ScanResult, VaultFS } from './scanner';
import type { NoteGraph } from './graph';
import type { RuleResult } from './rules';
import { isArchivedPath } from './rules';

export type ActionType = 'archive' | 'rewrite' | 'link' | 'mark-reviewed';

export interface FileChange {
  /** Vault-relative path. */
  path: string;
  /** New content. `undefined` means delete the file. */
  newContent?: string;
}

export interface ActionProposal {
  id: string;
  type: ActionType;
  /** Primary note path. */
  path: string;
  title: string;
  description: string;
  /** Human-readable preview (unified-diff-ish). */
  preview: string;
  changes: FileChange[];
  /** Optional LLM/fallback rewrite suggestion. */
  suggestion?: string;
  /** Where the suggestion came from. */
  suggestionSource?: 'llm' | 'fallback';
}

export interface ActionConfig {
  staleDays: number;
  reviewField?: string;
  /** Hub note used for link proposals (default: first of index.md/home.md/readme.md found). */
  hubPath?: string;
  /** Archive directory (default 'archive'). */
  archiveDir?: string;
  /** Age (days) above which a stale note is proposed for archive instead of rewrite. */
  archiveAfterDays?: number;
}

const DEFAULTS = {
  reviewField: 'reviewed',
  archiveDir: 'archive',
  archiveAfterDays: 180,
};

function isoToday(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Simple line-based unified diff (LCS). */
export function diffLines(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const n = a.length, m = b.length;
  // LCS table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: string[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push(' ' + a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push('- ' + a[i]); i++; }
    else { out.push('+ ' + b[j]); j++; }
  }
  while (i < n) { out.push('- ' + a[i++]); }
  while (j < m) { out.push('+ ' + b[j++]); }
  return out.join('\n');
}

/** Set or replace a frontmatter key with a date value. */
export function setFrontmatterField(content: string, key: string, value: string): string {
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm) {
    const body = fm[1];
    const re = new RegExp(`^(${key}\\s*:).*$`, 'm');
    if (re.test(body)) {
      const newBody = body.replace(re, `$1 ${value}`);
      return content.replace(fm[0], `---\n${newBody}\n---`);
    }
    const newBody = body.trimEnd() + `\n${key}: ${value}`;
    return content.replace(fm[0], `---\n${newBody}\n---`);
  }
  return `---\n${key}: ${value}\n---\n${content}`;
}

function findHub(scan: ScanResult, configured?: string): NoteFile | undefined {
  if (configured) return scan.notes.find((n) => n.path === configured);
  for (const name of ['index.md', 'home.md', 'readme.md', 'index.markdown']) {
    const found = scan.notes.find((n) => n.path === name || n.path.endsWith('/' + name));
    if (found) return found;
  }
  return undefined;
}

/** Build action proposals for every finding in the rule result. */
export function buildProposals(
  scan: ScanResult,
  _graph: NoteGraph,
  ruleResult: RuleResult,
  config: ActionConfig,
  now: Date = new Date(),
): ActionProposal[] {
  const cfg = { ...DEFAULTS, ...config };
  const today = isoToday(now);
  const notesByPath = new Map(scan.notes.map((n) => [n.path, n]));
  const proposals: ActionProposal[] = [];

  for (const finding of ruleResult.findings) {
    const note = notesByPath.get(finding.path);
    if (!note) continue;
    if (isArchivedPath(note.path, cfg.archiveDir ?? 'archive')) continue;

    if (finding.rule === 'unreviewed') {
      const newContent = setFrontmatterField(note.content, cfg.reviewField, today);
      proposals.push({
        id: `mark-reviewed:${note.path}`,
        type: 'mark-reviewed',
        path: note.path,
        title: `Mark reviewed: ${note.name}`,
        description: `Set "${cfg.reviewField}" to ${today}`,
        preview: diffLines(note.content, newContent),
        changes: [{ path: note.path, newContent }],
      });
    } else if (finding.rule === 'stale') {
      const age = finding.ageDays ?? 0;
      if (age > (cfg.archiveAfterDays ?? 180)) {
        const newPath = isArchivedPath(note.path, cfg.archiveDir ?? 'archive') ? note.path : `${cfg.archiveDir}/${note.path}`;
        proposals.push({
          id: `archive:${note.path}`,
          type: 'archive',
          path: note.path,
          title: `Archive: ${note.name}`,
          description: `Stale (${age}d) — move to ${cfg.archiveDir}/`,
          preview: `move: ${note.path} → ${newPath}`,
          changes: [
            { path: newPath, newContent: note.content },
            { path: note.path, newContent: undefined },
          ],
        });
      } else {
        const newContent = setFrontmatterField(note.content, 'updated', today);
        const preview = diffLines(note.content, newContent);
        proposals.push({
          id: `rewrite:${note.path}`,
          type: 'rewrite',
          path: note.path,
          title: `Rewrite: ${note.name}`,
          description: `Refresh "updated" to ${today} and re-check content`,
          preview,
          changes: [{ path: note.path, newContent }],
        });
      }
    } else if (finding.rule === 'unlinked') {
      const hub = findHub(scan, cfg.hubPath);
      if (hub) {
        const linkLine = `- [[${note.name}]]`;
        const newHub = hub.content.trimEnd() + `\n\n## Linked notes\n${linkLine}\n`;
        proposals.push({
          id: `link:${note.path}`,
          type: 'link',
          path: note.path,
          title: `Link: ${note.name}`,
          description: `Add wikilink from ${hub.path}`,
          preview: diffLines(hub.content, newHub),
          changes: [{ path: hub.path, newContent: newHub }],
        });
      } else {
        proposals.push({
          id: `link:${note.path}`,
          type: 'link',
          path: note.path,
          title: `Link: ${note.name}`,
          description: 'No hub note found — add a wikilink manually',
          preview: `+ [[${note.name}]]  (add to a hub note)`,
          changes: [],
        });
      }
    }
  }

  return proposals;
}

/** Apply a proposal's file changes against a VaultFS (requires writeFile/deleteFile). */
export async function applyProposal(fs: VaultFS, proposal: ActionProposal): Promise<void> {
  for (const change of proposal.changes) {
    if (change.newContent === undefined) {
      await fs.deleteFile?.(change.path);
    } else {
      await fs.writeFile?.(change.path, change.newContent);
    }
  }
}
