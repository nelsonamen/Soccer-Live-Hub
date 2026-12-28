# Browser & visual layout tests

Playwright covers the Matches and Standings modules, legacy configurations,
the Hub editor, skins, mobile layouts, sync states, team and match dialogs,
knockout rounds and schedule navigation.

## Run

```bash
npm run build           # test/visual/harness.html loads dist/soccer-live-hub.bundle.js
npm run test:visual
```

`npx playwright test` runs in headless Chromium in `.github/workflows/visual.yml`
using the Playwright container pinned to match `@playwright/test` in `package.json`.
