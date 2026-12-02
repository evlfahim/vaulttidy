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
