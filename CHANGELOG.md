# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-02

### Added

- Local-first vault scanner: walks `.md` files and parses frontmatter, wikilinks and dates
- Wikilink graph builder: inbound/outbound link counts and orphan detection
- Rule engine: stale (>N days), unlinked (0 inbound), unreviewed (missing review date)
- Rule-based scoring and impact-ordered batch review queue
- One-click action proposals with preview diffs: archive, rewrite, add links, mark reviewed
- Batch queue UI with one-click apply, undo and dry-run mode
- Optional local LLM (Ollama) for rewrite suggestions, with rule-based fallback
- CLI entry point (`vaulttidy scan` / `vaulttidy apply`) sharing the core engine
- Obsidian plugin adapter: commands + settings panel calling the core
- Archived notes (under `archive/`) are skipped in rules, scoring and proposals
- CLI confirmation prompt for `apply`, non-zero exit on missing vault, `--stale-days` validation
- Web UI sample-vault limitation documented; plugin build emits `styles.css` in `dist/`
