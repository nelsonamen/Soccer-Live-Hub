# Soccer Live Hub

[![HACS Badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/default)
[![Release](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?include_prereleases&color=orange)](https://github.com/nelsonamen/Soccer-Live-Hub/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-Donate-yellow.svg)](https://www.buymeacoffee.com/nelsonamen)

A Home Assistant integration and dashboard card for football. One installation includes the ESPN client, sensors, visual editor and two dashboard modules.

<p align="center">
  <img src="https://raw.githubusercontent.com/nelsonamen/Soccer-Live-Hub/main/images/card-preview.png" alt="Soccer Live Hub Preview" width="350">
</p>

---

## Features

Choose a club or national team, then switch between its competitions. The visual
editor supports tabbed and stacked layouts, club crests, a header watermark,
light and dark skins, and the Home Assistant theme. English and European
Portuguese follow Home Assistant, with English as the fallback.

| Module | What you can do |
|---|---|
| **Matches** | Follow a live match or the next kickoff. Select up to five results and five further fixtures. Open any match for details. |
| **Standings** | Browse league tables, groups and knockout rounds. Select a team for its record, recent form and fixtures. |

The kickoff badge uses the Home Assistant time zone and switches between
**Today**, **Tomorrow** and a day/month date at local midnight. The full date
stays next to the venue. When ESPN reports halftime, an amber pause badge
replaces the live minute until play resumes.

The calendar button opens the full competition schedule when one is available.
Use **Escape** or the close button to return to the previous view. Dialogs dim
the dashboard without blurring it and keep the active card theme.
The screenshot shows sample data with two matches on each side of the featured game.

## Installation

Version 4 requires Home Assistant 2026.6 or newer.

1. In HACS, add `https://github.com/nelsonamen/Soccer-Live-Hub` as a custom **Integration** repository.
2. Download **Soccer Live Hub** and restart Home Assistant.
3. Under **Settings → Devices & services → Add integration**, select **Soccer Live Hub**.
4. Choose **Team**, then a competition and a team. You can also enter a numeric ESPN ID
   or follow a competition on its own. Use **Configure** to add or remove selections.
5. Refresh the browser and add **Soccer Live Hub** to your dashboard. The integration
   registers the JavaScript module automatically, including for YAML dashboards.

For manual testing copy `custom_components/soccer_live_hub` from this branch
to `<config>/custom_components/soccer_live_hub` and follow steps 3–5 after restarting.
A single HACS update installs both the backend and the matching card.

### Choose competitions for a team

New and existing teams follow all competitions automatically, including new ones
found in ESPN schedules. To follow only the Nations League for Portugal, for example,
open **Soccer Live Hub → Configure → Manage competitions by team**. Select Portugal
if you follow several teams, turn off **Automatic mode**, tick only **UEFA Nations
League** and save. The counts describe the current selection before saving.

Manual mode requires at least one competition. New competitions appear unchecked
and your choices survive gaps between seasons. Turn automatic mode back on to follow
everything again. ESPN team schedules are still checked for discovery. Games without
a confirmed competition are excluded in manual mode.

Calendars and tables are shared. They stay active if another team needs them or you
follow the competition separately. Otherwise the integration removes unused sensors,
so check any automations that use them. The dashboard hides the team's excluded
competition modules without changing saved settings. Re-enabling a competition restores
those modules. Add a module in the editor for a new competition on an existing card.

### Upgrading from 4.0 or 4.1

Update the integration in HACS, follow its restart prompt and refresh your browser.
The card reads existing dashboard YAML without writing to the dashboard. Last Match
and Team Form become Matches. Mini Standings, Race and Bracket become Standings.
Compatible modules sharing a team, competition and source are combined. Separate
sensor choices are retained. The editor saves the new layout when you save the
card. Back up the YAML first if you need to use it with an older release.

### Migration from 3.x

Back up dashboard YAML and record existing resource URLs and entity IDs first.
Remove the old Hub dashboard resource before loading the bundled card. HACS may
require removing the old Dashboard installation and re-adding this repository
in the Integration category. Keep dashboard configurations. The card type,
skins and entity selections are retained within the new layout. Recreate team and league
selections in the new integration. Select the corresponding new entities in each
module, including any explicit calendar and group overrides. The old `soccer_live`
integration can coexist during verification. No existing configuration is rewritten.
To roll back, unload the new integration and restore the old plugin, resource and YAML.

### Data coverage

No API key or separate data integration is required. ESPN schedules include
past and upcoming matches. Standings and calendars are shared by competition.
Select a team in the standings or a group table to see its
record, up to five recent results and five upcoming fixtures in that competition
and season. Live matches are shown separately. The team does not need to be
tracked. Opening the team sheet uses the existing calendar and creates no
additional sensors or ESPN requests. Select a match to see its details and
close it to return to the same team.

Details are loaded on demand, with automatic updates for tracked live games.
Open **Match details** on a match to see available statistics,
lineups, events, recent results, player leaders and head-to-head meetings.
Pre-match statistics describe the season. A match may have only partial coverage.
Standings shows a switch only when both tables and knockout rounds have data.
The knockout list uses the competition's published rounds. Tap a confirmed
fixture in the list or schedule to open its details,
including fixtures without a tracked team. For two-legged ties, switch legs
inside the dialog. Only the selected match is requested.

Typical polling ranges from 25 seconds during play to three hours when idle.
When the shared scoreboard covers a tracked live match, full team schedules
can be reused for five minutes while live scores and events continue to update.
The integration retains normalized season fixtures and retries missing years
independently. In calendar sensors, read the common `league_logo` and
`league_abbrev` from the sensor attributes. Empty broadcast lists are omitted.
ESPN endpoints can change. Coverage of national cups, lineups and events varies. Missing details are not filled from other providers.
The Portuguese League Cup and Super Cup have no confirmed coverage.
See [credits](NOTICE.md).

## Configuration (UI Editor)

1. Edit a dashboard, choose **Add card** and select **Soccer Live Hub**.
2. Choose a title, layout, appearance and crest visibility. Review the suggested teams and competitions.
3. Add **Matches** and select a team sensor. Choose a competition or leave all competitions selected.
4. Set the previous and upcoming counts independently from 0 to 5. Both default to 5. The featured match stays visible when either count is zero. Venue information appears when supplied. TV channels are visible by default and can use an external broadcast sensor.
5. For **Standings**, choose the competition table or the full calendar for a cup. Use the same team and category label to group the modules together. Tables show every team. You can highlight your team, show recent form and display goals scored under each name. Older row limits, compact settings and season totals are ignored.

## YAML and sensor selection

See [CARDS.yaml](CARDS.yaml) for example configurations. Replace the entity IDs
with those in your installation. Use `league_slug` to scope a mixed team sensor,
`previous_count` and `upcoming_count` for list lengths, `broadcast_entity` for
a channel sensor, and `hide_broadcasts: true` to hide the TV row.

A unique match-day sensor from the same integration entry can supply missing fixture
metadata and head-to-head results. Set `matches_entity` explicitly when ambiguous.
If the provider omits shootout scores, qualification may be inferred from the next
round, but the shootout score remains unknown.

The knockout list and schedule display undecided opponents when
the provider supplies the fixture. A draw such as `Alpha / Beta` or
`Winner of QF 1` stays provisional until a participant is confirmed.
Round names alone do not generate fixtures.

## Local verification

The separate **ESPN feed check** workflow runs weekly and on manual dispatch.
It checks the public catalog, teams, scoreboard, standings, team schedules and
one match summary. With Python 3.11+ and `aiohttp`, run `python scripts/check-espn.py`
locally. A failure can indicate an outage, missing coverage or a changed response.
The live check runs independently of offline tests and releases.

Use Node.js 24 and run `npm ci`, `npm run build`, `npm test` and
`npm run smoke:preview`. Install Chromium with `npx playwright install chromium`
before running `npm run test:visual`. Open [the local preview](docs/preview.html)
after building to inspect both modules with sample data.

Run `python -m pytest test/backend` with aiohttp and pytest for offline backend tests.
The Linux CI job also runs the Home Assistant lifecycle test.

## Support

If you enjoy this card and want to support development:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://www.buymeacoffee.com/nelsonamen)
