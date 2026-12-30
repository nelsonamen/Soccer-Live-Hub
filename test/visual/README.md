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

## Team editor

`team-editor.spec.mjs` mounts the built card, an editor, a live preview and a
second independent card. Local HA state fixtures exercise team changes, shared
standings, knockout rounds, unavailable sensors, configuration replay and
preview replacement. The tests check both languages, narrow screens and the
top border without contacting ESPN. The Linux Home Assistant tests exercise
the integration lifecycle separately.
