/**
 * Rule engine: flags stale, unlinked and unreviewed notes.
 * Pure TypeScript, no UI imports.
 */
import { normalizeDate, type NoteFile, type ScanResult } from './scanner';
import type { NoteGraph } from './graph';

export interface RuleConfig {
  /** Days after which a note is considered stale. */
  staleDays: number;
  /** Frontmatter field used as the review marker (default 'reviewed'). */
  reviewField?: string;
  /** Frontmatter fields treated as activity dates (default: reviewed, updated, modified, created). */
  activityFields?: string[];
  /** Archive directory; notes under it are skipped (default 'archive'). */
  archiveDir?: string;
}

export type RuleId = 'stale' | 'unlinked' | 'unreviewed';

export interface Finding {
  rule: RuleId;
  path: string;
  message: string;
  /** Days since last activity (if known). */
  ageDays?: number;
}

export interface RuleResult {
  findings: Finding[];
  /** path -> list of triggered rule ids */
  byPath: Map<string, RuleId[]>;
}

const DEFAULT_ACTIVITY_FIELDS = ['reviewed', 'updated', 'modified', 'created'];

/** True if the note path is inside the archive directory. */
export function isArchivedPath(path: string, archiveDir = 'archive'): boolean {
  const dir = archiveDir.replace(/\/+$/, '');
  return path === dir || path.startsWith(dir + '/');
}

function parseISO(d: string): Date | undefined {
  const t = Date.parse(d + 'T00:00:00Z');
  return isNaN(t) ? undefined : new Date(t);
}

/** Latest activity date for a note from frontmatter fields. */
export function lastActivityDate(note: NoteFile, activityFields: string[]): Date | undefined {
  let latest: Date | undefined;
  for (const f of activityFields) {
    const raw = note.frontmatter.dates[f] ?? note.frontmatter.fields[f];
    if (!raw) continue;
    const iso = normalizeDate(raw);
    if (!iso) continue;
    const d = parseISO(iso);
    if (d && (!latest || d > latest)) latest = d;
  }
  return latest;
}

function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86400000);
}

/** Evaluate all rules against a scan + graph. */
export function evaluateRules(
  scan: ScanResult,
  graph: NoteGraph,
  config: RuleConfig,
  now: Date = new Date(),
): RuleResult {
  const reviewField = config.reviewField ?? 'reviewed';
  const activityFields = config.activityFields ?? DEFAULT_ACTIVITY_FIELDS;
  const archiveDir = config.archiveDir ?? 'archive';
  const findings: Finding[] = [];
  const byPath = new Map<string, RuleId[]>();

  const push = (f: Finding) => {
    findings.push(f);
    const arr = byPath.get(f.path) ?? [];
    if (!arr.includes(f.rule)) arr.push(f.rule);
    byPath.set(f.path, arr);
  };

  for (const note of scan.notes) {
    if (isArchivedPath(note.path, archiveDir)) continue;
    // unreviewed: missing review marker
    const reviewRaw = note.frontmatter.dates[reviewField] ?? note.frontmatter.fields[reviewField];
    if (!reviewRaw) {
      push({ rule: 'unreviewed', path: note.path, message: `Missing "${reviewField}" review marker` });
    }

    // stale: last activity older than staleDays (or unknown)
    const last = lastActivityDate(note, activityFields);
    if (!last) {
      push({ rule: 'stale', path: note.path, message: 'No activity date found' });
    } else {
      const age = daysBetween(last, now);
      if (age > config.staleDays) {
        push({ rule: 'stale', path: note.path, message: `Last activity ${age} days ago (> ${config.staleDays}d)`, ageDays: age });
      }
    }

    // unlinked: zero inbound links
    const inbound = graph.inbound.get(note.path) ?? 0;
    if (inbound === 0) {
      push({ rule: 'unlinked', path: note.path, message: 'No inbound links (orphan)' });
    }
  }

  return { findings, byPath };
}
