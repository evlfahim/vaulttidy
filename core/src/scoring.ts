/**
 * Scoring and prioritization: turns rule findings into an impact-ordered queue.
 * Pure TypeScript, no UI imports.
 */
import type { NoteFile, ScanResult } from './scanner';
import type { NoteGraph } from './graph';
import type { Finding, RuleResult, RuleId } from './rules';
import { isArchivedPath } from './rules';

export interface ScoreBreakdown {
  rule: RuleId;
  points: number;
  reason: string;
}

export interface ScoredNote {
  path: string;
  name: string;
  score: number;
  findings: Finding[];
  breakdown: ScoreBreakdown[];
  /** Compound bonus for multiple triggered rules. */
  compoundBonus: number;
}

export interface ScoringConfig {
  /** Points for an unreviewed note. */
  unreviewedPoints?: number;
  /** Base points for a stale note. */
  staleBasePoints?: number;
  /** Extra points per 30 days of age (capped). */
  staleAgePointsPer30d?: number;
  /** Cap on stale age bonus. */
  staleAgeCap?: number;
  /** Points for an unlinked (orphan) note. */
  unlinkedPoints?: number;
  /** Bonus per additional triggered rule beyond the first. */
  compoundBonusPerRule?: number;
  /** Archive directory; archived notes are excluded (default 'archive'). */
  archiveDir?: string;
}

const DEFAULTS = {
  unreviewedPoints: 10,
  staleBasePoints: 5,
  staleAgePointsPer30d: 2,
  staleAgeCap: 10,
  unlinkedPoints: 8,
  compoundBonusPerRule: 3,
};

function stalePoints(f: Finding, cfg: typeof DEFAULTS): number {
  const age = f.ageDays;
  if (age === undefined) return cfg.staleBasePoints; // unknown age: base only
  const ageBonus = Math.min(cfg.staleAgeCap, Math.floor(age / 30) * cfg.staleAgePointsPer30d);
  return cfg.staleBasePoints + ageBonus;
}

/** Score a single note from its findings. */
export function scoreNote(note: NoteFile, findings: Finding[], config: ScoringConfig = {}): ScoredNote {
  const cfg = { ...DEFAULTS, ...config };
  const breakdown: ScoreBreakdown[] = [];
  let score = 0;
  for (const f of findings) {
    let pts = 0;
    let reason = '';
    if (f.rule === 'unreviewed') {
      pts = cfg.unreviewedPoints;
      reason = 'Missing review marker';
    } else if (f.rule === 'unlinked') {
      pts = cfg.unlinkedPoints;
      reason = 'No inbound links';
    } else if (f.rule === 'stale') {
      pts = stalePoints(f, cfg);
      reason = f.ageDays !== undefined ? `Stale (${f.ageDays}d)` : 'Stale (unknown age)';
    }
    breakdown.push({ rule: f.rule, points: pts, reason });
    score += pts;
  }
  const compoundBonus = Math.max(0, findings.length - 1) * cfg.compoundBonusPerRule;
  score += compoundBonus;
  return { path: note.path, name: note.name, score, findings, breakdown, compoundBonus };
}

/** Build the prioritized queue: notes with findings, ordered by score desc. */
export function buildQueue(
  scan: ScanResult,
  _graph: NoteGraph,
  ruleResult: RuleResult,
  config: ScoringConfig = {},
): ScoredNote[] {
  const archiveDir = config.archiveDir ?? 'archive';
  const notesByPath = new Map(scan.notes.map((n) => [n.path, n]));
  const queue: ScoredNote[] = [];
  for (const [path, ruleIds] of ruleResult.byPath) {
    const note = notesByPath.get(path);
    if (!note) continue;
    if (isArchivedPath(path, archiveDir)) continue;
    const findings = ruleResult.findings.filter((f) => f.path === path && ruleIds.includes(f.rule));
    queue.push(scoreNote(note, findings, config));
  }
  queue.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return queue;
}

/** Total impact score across the queue. */
export function totalImpact(queue: ScoredNote[]): number {
  return queue.reduce((s, n) => s + n.score, 0);
}
