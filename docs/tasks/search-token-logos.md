# Search sample token logos

- Виконано (VERIFIED): Added BONK, WIF and TMR logos to shared sample mint cards, including the search dialog. Reused bundled BONK/WIF logos and the existing Token Monitor brand mark for TMR. Narrow card styles hide only the arrow, preserving logo fallback visibility.
- Протестовано: `npm run typecheck` — exit 0; `node tests/token-logos.mjs` — exit 0 (1440, 390, 344 px: previous six logos and image fallback, three visible search logos, card fit, Enter opens WIF trades); `git diff --check` — exit 0. Inspected `outputs/token-logos-search.png`.
- Local implementation commit: `611f576` (Add token logos to sample mint cards in search).
- Push scope: this task and the preceding token logo commits only. Local main diverges from origin/main and contains unrelated work; prepare an isolated branch from origin/main and cherry-pick the logo commits before a normal push to main.
- Протестовано / VERIFIED integration: isolated worktree based on `origin/main` (`085a43f`), `npm run typecheck` — exit 0; `git diff origin/main --check` — exit 0; `$env:TEST_BASE_URL = 'http://localhost:3191'; node tests/token-logos.mjs` — exit 0, all six desktop/mobile cases passed. Diff reviewed: 15 files, only token logos, their styles, tests and task records.
- Release implementation commits: `d37604f` (volume split and allocation), `1506b69` (search sample cards). Original local commits are recorded above and in token-logos.md.
