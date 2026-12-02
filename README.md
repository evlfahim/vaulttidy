# VaultTidy

Local-first vault tidy: flags stale, unlinked or unreviewed notes and proposes one-click fixes.

## Develop

```sh
npm install
npm run dev        # web UI (Vite)
npm test           # Vitest
npm run build      # typecheck + production build
```

Core engine lives in `core/` (pure TypeScript, no UI imports); web UI in `web/`.
