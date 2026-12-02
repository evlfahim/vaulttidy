/**
 * Graph builder: computes inbound/outbound link counts, orphans and unresolved links.
 * Pure TypeScript, no UI imports.
 */
import type { NoteFile, ScanResult } from './scanner';

export interface LinkRef {
  /** Source note path. */
  from: string;
  /** Target note path (resolved) or raw target (unresolved). */
  to: string;
  /** Whether the target resolved to a note in the vault. */
  resolved: boolean;
}

export interface NoteGraph {
  /** path -> inbound link count */
  inbound: Map<string, number>;
  /** path -> outbound link count */
  outbound: Map<string, number>;
  /** path -> set of resolved inbound source paths */
  inboundSources: Map<string, string[]>;
  /** path -> set of resolved outbound target paths */
  outboundTargets: Map<string, string[]>;
  /** Notes with zero inbound links (orphans). */
  orphans: string[];
  /** Notes with zero outbound links. */
  deadEnds: string[];
  /** All resolved links (deduplicated by from->to). */
  links: LinkRef[];
  /** Unresolved wikilink targets (raw target -> count). */
  unresolved: Map<string, number>;
}

/** Build a lookup of note name -> path (basename without extension). */
function buildNameIndex(notes: NoteFile[]): Map<string, string[]> {
  const idx = new Map<string, string[]>();
  for (const n of notes) {
    const key = n.name.toLowerCase();
    const arr = idx.get(key) ?? [];
    arr.push(n.path);
    idx.set(key, arr);
  }
  return idx;
}

/** Resolve a wikilink target to a note path. Supports basename and vault-relative path. */
export function resolveTarget(target: string, notes: NoteFile[], nameIndex: Map<string, string[]>): string | undefined {
  const t = target.trim().replace(/\.md$/i, '');
  if (!t) return undefined;
  // exact path match (with or without extension)
  const byPath = notes.find((n) => n.path === t || n.path === t + '.md' || n.path.replace(/\.md$/i, '') === t);
  if (byPath) return byPath.path;
  // basename match
  const candidates = nameIndex.get(t.toLowerCase());
  if (candidates && candidates.length === 1) return candidates[0];
  if (candidates && candidates.length > 1) {
    // ambiguous: prefer shortest path (closest to root)
    return candidates.slice().sort((a, b) => a.split('/').length - b.split('/').length)[0];
  }
  return undefined;
}

/** Build the link graph from a scan result. */
export function buildGraph(scan: ScanResult): NoteGraph {
  const notes = scan.notes;
  const nameIndex = buildNameIndex(notes);
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();
  const inboundSources = new Map<string, string[]>();
  const outboundTargets = new Map<string, string[]>();
  const links: LinkRef[] = [];
  const unresolved = new Map<string, number>();
  const seen = new Set<string>();

  for (const n of notes) {
    inbound.set(n.path, 0);
    outbound.set(n.path, 0);
    inboundSources.set(n.path, []);
    outboundTargets.set(n.path, []);
  }

  for (const n of notes) {
    for (const link of n.wikilinks) {
      const resolved = resolveTarget(link.target, notes, nameIndex);
      if (resolved) {
        outbound.set(n.path, (outbound.get(n.path) ?? 0) + 1);
        inbound.set(resolved, (inbound.get(resolved) ?? 0) + 1);
        const key = `${n.path}->${resolved}`;
        if (!seen.has(key)) {
          seen.add(key);
          links.push({ from: n.path, to: resolved, resolved: true });
        }
        const srcs = inboundSources.get(resolved)!;
        if (!srcs.includes(n.path)) srcs.push(n.path);
        const tgts = outboundTargets.get(n.path)!;
        if (!tgts.includes(resolved)) tgts.push(resolved);
      } else {
        unresolved.set(link.target, (unresolved.get(link.target) ?? 0) + 1);
        outbound.set(n.path, (outbound.get(n.path) ?? 0) + 1);
      }
    }
  }

  const orphans = notes.filter((n) => (inbound.get(n.path) ?? 0) === 0).map((n) => n.path);
  const deadEnds = notes.filter((n) => (outbound.get(n.path) ?? 0) === 0).map((n) => n.path);

  return { inbound, outbound, inboundSources, outboundTargets, orphans, deadEnds, links, unresolved };
}
