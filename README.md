# VaultTidy

Local-first vault tidy: flags stale, unlinked or unreviewed notes and proposes one-click fixes.

## Develop

```sh
npm install
npm run dev        # web UI (Vite)
npm test           # Vitest
npm run build      # typecheck + production build
```

Core engine lives in `core/` (pure TypeScript, no UI imports); web UI in `web/`; CLI in `cli/`.

## CLI

```sh
npm run cli -- scan <vaultPath> [--stale-days N] [--json]
npm run cli -- apply <vaultPath> [--stale-days N] [--dry-run] [--yes]
```

- `scan` prints flagged notes, impact score and proposals (or JSON with `--json`).
- `apply` writes the proposals to the vault (archive moves files into `archive/`). Use `--dry-run` to preview without writing.

## Web UI

`npm run dev` opens the batch queue: stats header, dry-run toggle, Apply all / Undo / Reset, per-proposal cards with diff previews.

## Obsidian plugin

The plugin lives in `plugin/` and is a thin adapter over the core engine (pure TS, no Obsidian imports in `core/`).

Build:

```sh
npm run plugin:build   # bundles plugin/main.ts -> plugin/dist/main.js
```

Install: copy `plugin/dist/main.js`, `plugin/manifest.json` and `plugin/styles.css` into your vault's `.obsidian/plugins/vaulttidy/` folder, then enable "VaultTidy" in Settings → Community plugins.

Commands (Command palette):
- `VaultTidy: Scan vault and show proposals` — opens a modal listing flagged notes and proposals, with an "Apply all" button.
- `VaultTidy: Apply all proposals` — applies proposals directly (archive moves files into `archive/`).

Settings tab (Settings → VaultTidy): stale threshold (days), review field, archive threshold (days), optional hub note path.
