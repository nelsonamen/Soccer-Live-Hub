# Soccer Live Hub

[![HACS Badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/default)
[![Release](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?include_prereleases&color=orange)](https://github.com/nelsonamen/Soccer-Live-Hub/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-Donate-yellow.svg)](https://www.buymeacoffee.com/nelsonamen)

A Home Assistant integration and dashboard card for football. One installation includes the ESPN client, sensors, visual editor and all six dashboard modules.

<p align="center">
  <img src="https://raw.githubusercontent.com/nelsonamen/Soccer-Live-Hub/main/images/card-preview.png" alt="Soccer Live Hub Preview" width="350">
</p>

---

## Features

- **Automatic Competition Detection**: Automatically groups modules by tournament (Primeira Liga, UEFA Champions League, Premier League, etc.) without duplicate tabs.
- **Hierarchical Navigation**:
  - **Level 1 (Teams)**: Switch between configured clubs or national teams.
  - **Level 2 (Competitions)**: Filter content by league or cup.
  - **Level 3 (Modules)**: Switch between the six modules listed below.
- **Visual UI Editor**: Configure everything directly in the Home Assistant dashboard editor with live preview synchronization and module options.
- **Dynamic Team Watermark**: Subtle crest background in the card header.
- English and European Portuguese follow your Home Assistant language, with English as fallback.

---

## Available Modules

| Module | Description |
|---|---|
| **Next Match / Live** | Real-time scoreboard, kickoff time, clock, stadium, and TV broadcasts. |
| **Standings** | League table with points, goal difference, and qualification zones. |
| **Mini Standings** | Compact table focused on your team and direct rivals. |
| **Last Match** | Final score, goal scorers, head-to-head, and match recap. |
| **Team Form** | Form guide chart and win/draw/loss statistics. |
| **Bracket / Cups** | Round-by-round knockout list for cups and finals. |

---

## Installation

Version 4 requires Home Assistant 2026.6 or newer. This branch is for testing
until the first integration release is published. Earlier releases are dashboard plugins.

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

### Migration from 3.x

Back up dashboard YAML and record existing resource URLs and entity IDs first.
Remove the old Hub dashboard resource before loading the bundled card. HACS may
require removing the old Dashboard installation and re-adding this repository
in the Integration category. Keep dashboard configurations. The card type,
modules, skins and explicit entity choices remain valid. Recreate team and league
selections in the new integration. Select the corresponding new entities in each
module, including any explicit calendar and group overrides. The old `soccer_live`
integration can coexist during verification. No existing configuration is rewritten.
To roll back, unload the new integration and restore the old plugin, resource and YAML.

### Data coverage

No API key or separate data integration is required. ESPN schedules include
past and upcoming matches. Standings and calendars are shared by competition.
Select a team in the standings, mini standings or a group table to see its
record, up to five recent results and five upcoming fixtures in that competition
and season. Live matches are shown separately. The team does not need to be
tracked. Opening the team sheet uses the existing calendar and creates no
additional sensors or ESPN requests. Select a match to see its details and
close it to return to the same team.

Details are loaded on demand, with automatic updates for tracked live games.
Open **Match details** on the next or last match to see available statistics,
lineups, events, recent results, player leaders and head-to-head meetings.
Pre-match statistics describe the season. A match may have only partial coverage.
The knockout module always uses the round-by-round list. Existing tree settings
are ignored and can be removed from YAML.
Select **Soccer Live Hub** in the dashboard card picker to access this module.
Tap a confirmed fixture in **Bracket** or **Schedule** to open its details,
including fixtures without a tracked team. For two-legged ties, switch legs
inside the dialog. Only the selected match is requested.

Typical polling ranges from 25 seconds during play to three hours when idle.
When the shared scoreboard covers a tracked live match, full team schedules
can be reused for five minutes while live scores and events continue to update.
The integration retains normalized season fixtures and retries missing years
independently. In calendar sensors, read the common `league_logo` and
`league_abbrev` from the sensor attributes. Empty broadcast lists are omitted.
ESPN endpoints can change. Coverage of national cups, lineups, events and
weather varies. Missing details are not filled from other providers.
The Portuguese League Cup and Super Cup have no confirmed coverage.
See [credits](NOTICE.md).

## Configuration (UI Editor)

1. In any Home Assistant dashboard, click **Edit Dashboard** > **Add Card** and select **Soccer Live Hub**.
2. **General Card Settings**:
   - **Card Title**: Optional header title text.
   - **Layout Mode**: Choose between *Tabs (Navigation Bar)* or *Stacked*.
   - **Appearance**: Select *Home Assistant Theme*, *Dark*, or *Light*.
   - **Show Tab Logos**: Toggle logos/crests on navigation tabs.
3. **Adding & Editing Modules**:
   - Select content from the **Add Module** dropdown (e.g., *Next Match*, *Standings*, *Last Match*).
   - Select your sensor **Entity**.
   - Set an optional **Category / Competition** to group the module under a specific tab (e.g., *Primeira Liga*, *UEFA Champions League*). If left blank, the card automatically detects the competition!

---

## YAML and sensor selection

See [CARDS.yaml](CARDS.yaml) for a complete Hub configuration and standalone examples.
Replace the example entity IDs with those in your Home Assistant installation.
When several sensors represent the same club, select the intended entity explicitly.

For knockout competitions, select the competition calendar as the bracket module's entity.
A unique match-day sensor from the same integration entry can supply missing fixture
metadata and head-to-head results. Set `matches_entity` explicitly when ambiguous.
If the provider omits shootout scores, qualification may be inferred from the next
round, but the shootout score remains unknown.

The bracket, schedule and next-match banner display undecided opponents when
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
after building to inspect all six modules with sample data.

Run `python -m pytest test/backend` with aiohttp and pytest for offline backend tests.
The Linux CI job also runs the Home Assistant lifecycle test.

## Support

If you enjoy this card and want to support development:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://www.buymeacoffee.com/nelsonamen)
