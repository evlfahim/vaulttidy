# VaultTidy

> A local-first vault tidy that scans your notes, flags stale, unlinked or unreviewed files, and ends in one-click archive/rewrite/link fixes instead of leaving you staring at a graph.

Task: VaultTidy: local-first vault tidy that flags stale, unlinked or unreviewed notes and proposes archive/rewrite/link actions; better than graph views by ending in one-click fixes #obsidian #web _(idea from Jarvis)_

## Why it is better than what exists
- Graph views that show structure but never act on it
- LLM wiki plugins that generate notes but don't maintain hygiene
- Manual vault audits that get abandoned after one pass

## Features
- Staleness detection by last-modified/review date with configurable thresholds
- Orphan and unlinked-note detection via wikilink graph
- Unreviewed-note detection via frontmatter review markers
- One-click proposed actions: archive, rewrite, add links, mark reviewed
- Batch review queue with undo and dry-run preview
- Local-first: reads/writes only the vault, no network or accounts
- Rule-based scoring plus optional local LLM (Ollama) for rewrite suggestions
- CLI and web UI sharing one core engine

## Stack
TypeScript/Node core engine + plain web UI (Vite), zero required services; Obsidian plugin wrapper via the same core

## Becoming a plugin
Obsidian plugin: core engine is UI-agnostic (pure TS, no Obsidian imports); the plugin is a thin adapter that mounts the web UI/commands and calls the core

## Steps
- [x] 1. Scaffold TypeScript project with Vite, Vitest and a core/ package with no UI imports
- [x] 2. Implement vault scanner that walks .md files and parses frontmatter, wikilinks and dates
- [x] 3. Build graph builder that computes inbound/outbound link counts and orphans
- [x] 4. Implement rule engine: stale (>N days), unlinked (0 inbound), unreviewed (missing review date)
- [x] 5. Add scoring and prioritization so the queue is ordered by impact
- [x] 6. Implement action proposals: archive, rewrite, link, mark-reviewed, each with a preview diff
- [x] 7. Add batch queue UI with one-click apply, undo and dry-run mode
- [x] 8. Add optional local LLM (Ollama) for rewrite suggestions, with rule-based fallback
- [x] 9. Add CLI entry point (vaulttidy scan/apply) sharing the core engine
- [x] 10. Add Obsidian plugin adapter: commands + settings panel calling the core
- [x] 11. Write README with how to run locally, how to use the CLI, and how to install the plugin
- [x] 12. Skip notes already under archive/ in rules/scoring so archived notes are not re-proposed
- [x] 13. Fix CLI apply to prompt for confirmation (or fix README), and exit non-zero with a clear error on a missing vault
- [x] 14. Validate --stale-days and warn/fail on invalid values
- [ ] 15. Document the web UI's sample-vault-only limitation and make plugin build output consistent (styles.css in dist)
