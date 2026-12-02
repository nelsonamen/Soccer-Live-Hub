# Browser & visual layout tests

Playwright verification suite covering all Soccer Live Hub cards (`team`,
`standings`, `mini-standings`, `last-match`, `team-form`, `bracket`), the
modular `soccer-live-hub` wrapper and editor, skins (`dark`, `light`, `ha`),
sync states, and the Google-style Tournament Bracket interactions (sticky round
tabs, dynamic height adjustment, snap-to-Final, and Cup stage localization).

## Run

```bash
npm run build           # test/visual/harness.html loads dist/soccer-live-hub.bundle.js
npm run test:visual
```

`npx playwright test` runs in headless Chromium in `.github/workflows/visual.yml`
using the Playwright container pinned to match `@playwright/test` in `package.json`.
