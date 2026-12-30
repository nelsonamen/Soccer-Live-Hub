# Soccer Live Hub performance audit

These measurements use local builds on Windows. The historical comparison
below uses v4.2.1 at `0b357cc` and the working tree before the v4.2.2 version
bump. Each comparison uses the same dashboard and sensor fixtures for both
builds. No code was deployed to Home Assistant.

## Team configuration in v5

The Hub adds team IDs, logos, names and valid colours to the existing state
contract. Profiles reuse the two schedule responses already fetched for
discovery. The client never polls ESPN. A shared weak cache indexes the Hub
entities by the Home Assistant registry and state snapshot. With no registry,
the card falls back to the state attributes. Only the active view is mounted.

Each card stores its own `teams` list. Competition order affects presentation
only. The Hub supplies membership. A missing feed is distinct from a
team absent from the Hub roster. Entry ID, competition slug and season keep
calendars and tables together. Phase detection uses the same cached competition
view for navigation and display.

Legacy settings are read without mutating Lovelace. Per-competition differences
are stored under `overrides` by slug. A team-wide edit clears that field alone.
Unresolved legacy bindings are retained while Home Assistant starts. Changes
to `top_line` and `top_line_color` update only the wrapper's `--slh-top-line`.

### Local Chromium comparison

`scripts/benchmark-card.mjs` ran nine interleaved samples per build in
Chromium 149 after warm-up. The fixture includes two teams, 306 fixtures
and 2,000 unrelated states. Both builds received the same legacy configuration.

| Metric | v4.3.0 | v5.0.0 candidate |
| --- | ---: | ---: |
| JavaScript bytes | 310,878 | 300,628 |
| Gzip bytes at level 9 | 89,965 | 89,917 |
| Median initial render | 62.5 ms | 58.3 ms |
| Median for 10 live updates | 9.7 ms | 10.7 ms |
| Median competition switch | 3.5 ms | 2.3 ms |
| Median for 10 unrelated updates | 0.8 ms | 0.8 ms |
| Calendar renders on unrelated updates | 0 | 0 |

The local run showed a small increase in live update time alongside a faster
initial render. Timing varies by machine. These samples exclude ESPN latency
and Home Assistant startup.

## Dialogs and kickoff times after v4.2.2

The kickoff badge updates its text at local midnight in the Home Assistant time zone.
Its timer stops on a live result or disconnect. A single modal backdrop dims the
dashboard by 60%. The card no longer applies backdrop blur or measures frame
intervals while scrolling. The calendar reads theme colours from the visible
module even when a different tab supplies its fixtures.

A separate check of v4.2.3 used 42 simulated fixtures and Chromium without GPU acceleration.
At 375 px the median frame interval during scrolling was 16.7 ms with or without blur.
At 1280 px it rose to 33.3 ms with continuous blur. Once the fallback activated, the
median returned to 16.7 ms. The initial samples were still slow. These measurements
describe the local browser test only.

## What changed in v4.2.2

- The calendar reuses a competition view for the same Home Assistant sensor snapshots and selections. A weak cache keeps the latest result per primary snapshot. New fixtures, changed sources, user filters, display settings, midnight and the existing time cutoffs still cause a refresh.
- The calendar computes timestamps before sorting, reuses localized date and time formatters and groups the visible matches once. Repeated phase labels share the same interpretation. Team profiles reuse the current sorted rows and fixture index when available, with a fallback for other groups.
- The upcoming game updates the clock text alone. It waits until the 48-hour display window and stops on a live result or disconnect. A single removal timer cleans up the 36 confetti elements. Offline sensor data is serialized once per write.
- Standings and tournament badges use native deferred image loading. The main match logos remain eager. Popup styles use the same static CSS minifier as the card. The HACS ZIP uses DEFLATE level 9.
- The ESPN client keeps derived results with validated responses in its existing 96-entry cache. Both schedule halves, catalogue and competition must match to reuse discovery. Unresolved slugs still trigger fresh checks through the existing retry and cache rules. The domestic fallback stops when the outstanding matches for a date have been resolved.
- The engine skips final results when computing the next poll, stops at the 25-second minimum and shares finished results when the calendar adds no fields. Only fixed field names created by the parser are interned. The polling policy, history, API endpoints and recorder exclusions are unchanged.
- Removed two unused UI files, an obsolete module switch handler, empty controls, legacy header and background markup, dead styles, unused imports, 217 unused translation keys per language and five duplicate dictionary entries. Kept dynamically generated labels, compatibility aliases, migration logic, tested helpers, licence notices and credits. A private module declaration in `src/` lets Node load the sources directly as ES modules without changing the root build configuration.

## Distribution and code

Changes are calculated relative to the baseline. A negative value means a decrease.

| Metric | Baseline | Optimized | Change |
|---|---:|---:|---:|
| Production JavaScript, bytes | 330,341 | 308,072 | -6.7% |
| JavaScript with gzip level 9, bytes | 95,021 | 88,673 | -6.7% |
| Local HACS archive, bytes | 165,963 | 159,994 | -3.6% |
| Uncompressed files in the ZIP, bytes | 478,893 | 457,517 | -4.5% |
| Python in the local ZIP, bytes | 60,652 | 61,545 | 1.5% |
| JS and Python source, bytes | 598,520 | 562,305 | -6.1% |
| JS and Python source, lines | 14,461 | 13,644 | -5.6% |
| Direct production npm packages | 1 | 1 | 0% |
| Direct development npm packages | 5 | 5 | 0% |
| Additional integration requirements | 0 | 0 | 0% |

The source totals cover JavaScript under `src/` and Python under `custom_components/soccer_live_hub/`, normalized to LF. Git counted 1,323 removed lines and 506 added lines including moved code. Tests, benchmarks, documentation, build scripts, the module declaration and generated files are excluded from those source totals. Both archives contained 19 files. The icon, manifest, services, sensor implementation, licence and notice matched byte for byte.

All six direct npm dependencies have active uses. Lit is the only production dependency. The development tools cover testing, translation packing, bundling and minification. The integration declares no additional Python requirements. No tracked temporary archive, log or cache was found. The existing untracked `preview/` directory was left alone.

## Browser

Chromium 149.0.7827.55 ran a 440 × 880 viewport with inline badges, two tracked teams, a second competition, an 18-team table, a 306-game calendar and 2,000 other states. Each of three batches discarded one warm-up per bundle and alternated the order of the two bundles over 21 measured runs per version. The table shows the median of the three batch medians.

| Metric | Baseline | Optimized | Change |
|---|---:|---:|---:|
| Initial load, ms | 68.9 | 65.8 | -4.5% |
| Team switch, ms | 5.9 | 4.8 | -18.6% |
| Competition switch, ms | 3.7 | 3.4 | -8.1% |
| Match dialog, ms | 15.1 | 14.9 | -1.3% |
| Team profile, ms | 7.4 | 6.7 | -9.5% |
| Standings, ms | 14.5 | 13.4 | -7.6% |
| Calendar, ms | 103.5 | 60.8 | -41.3% |
| Ten live clock updates, ms | 17.2 | 11 | -36.0% |
| Ten unrelated HA updates with calendar open, ms | 453.5 | 0.8 | -99.82% |
| Calendar renders for those ten updates | 10 | 0 | -100.0% |
| Main-thread task time, ms | 715.752 | 205.7 | -71.3% |
| JS heap increase, MiB | 3.02 | 2.927 | -3.1% |

The script forces layout after Lit updates. Load starts at script injection and ends at the first card layout. Popup measurements use supplied details. Network latency, GPU painting and the Home Assistant application startup are excluded. The heap figure is the increase in Chromium JS heap after forced garbage collection, with the calendar still open. Main-thread task duration comes from the Chromium DevTools Protocol across this exact sequence, including the ten unrelated updates. Device-wide CPU percentage was unavailable.

Calendar opening, live updates and total main-thread time improved in all three batches. Short interactions varied. In the first batch initial load increased from 74.4 to 76.9 ms, match details from 15.6 to 19.8 ms and the team profile from 7.7 to 7.9 ms. Team and competition switches and the table also took slightly longer in that batch. The other two batches were faster for these actions. Small differences should be treated as inconclusive. The large saving on unrelated updates applies when a long calendar is open.

## Integration and storage

Python 3.11.9 ran the real client and engine against a local transport. Two clubs shared a live game and a season of 306 events. Each batch used one warm-up and nine timed runs of 25 polls at simulated 25-second intervals. The wall time sums only refresh calls. Mean process CPU time per run includes fixture transport, validation, serialization and hashing. Memory comes from a separate run using `tracemalloc` before closing the client and includes benchmark allocations. Results are medians across three batches.

| Metric | Baseline | Optimized | Change |
|---|---:|---:|---:|
| Refresh time for 25 cycles, ms | 56.01 | 26.04 | -53.5% |
| Python CPU per run, ms | 95.49 | 64.24 | -32.7% |
| Current traced bytes | 764,940 | 577,300 | -24.5% |
| Peak traced bytes | 2,095,281 | 1,907,642 | -9.0% |
| Simulated HTTP calls over 25 live cycles | 72 | 72 | 0% |
| Domestic scoreboard calls in a separate lookup | 4 | 2 | -50.0% |
| Serialized snapshot, bytes | 160,009 | 160,009 | 0% |
| Metadata after removing unrecorded collections, bytes | 994 | 994 | 0% |

In every live run there were 25 current scoreboards, two annual scoreboards, 25 match summaries, 12 team schedules, seven tables and one catalogue. The separate domestic discovery case used two missing league identifiers on different dates, failed summary lookups and three candidate competitions. Both games were verified against the first competition for their date. The savings depend on the order of candidates and ESPN coverage.

The SHA-256 digest of the 25 sorted JSON snapshots matched across both versions, `04726768cf9ccce4108d004567f07a7ff5d5ec76df66108bf9fd04bd3e6e64ed`. The final snapshot measured 160,009 bytes in compact JSON, or 994 bytes after excluding the four large collections already marked unrecorded in `sensor.py`. This is a payload comparison before Home Assistant adds its own fields. It does not measure database bytes, writes or WebSocket traffic. The expected benefit in Home Assistant is less Python processing and fewer redundant calendar updates in browsers. No reduction in Recorder storage is claimed. Production CPU, resident memory, database growth, real ESPN traffic and physical phone or tablet performance were not measured.

## Checks and reproduction

Node 24.24.0 and Playwright 1.61.1 were used. A clean `npm ci`, production build, 179 unit tests, nine date smoke cases, preview smoke test, Playwright version check, 48 browser tests, 26 backend tests, ZIP validation and `git diff --check` passed. The two generated bundles and the copy in the ZIP shared SHA-256 `6a2b721112826171971d6e57ae2333b203a894b17b004a4c0c9629375c449470`. Remote HACS validation and installation on a running Home Assistant instance were outside this local run.

Twenty full-page Chromium screenshot pairs were byte-identical with a fixed clock and animations disabled. The local harness covered the editor, hub, team, live, finished, empty, standings, knockout, match dialog and calendar at 320 px in Portuguese with the dark theme and 768 px in English with the light theme.

Use an independent copy of the baseline tree in `../baseline` with its original LF bundle. The Python environment needs the backend test dependencies. From the optimized checkout, run these commands in PowerShell.

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run build
npm.cmd run package:integration
$env:RUNS = '21'
node scripts/benchmark-card.mjs ../baseline/dist/soccer-live-hub.bundle.js dist/soccer-live-hub.bundle.js
python -B scripts/benchmark-engine.py ../baseline
python -B scripts/benchmark-engine.py
```

Repeat the last three commands for each batch. Both scripts use synthetic sports fixtures and require no Home Assistant credentials or live ESPN requests.
