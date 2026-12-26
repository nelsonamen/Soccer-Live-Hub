# Soccer Live Hub

[![HACS Badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/default)
[![Release](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?include_prereleases&color=orange)](https://github.com/nelsonamen/Soccer-Live-Hub/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-Donate-yellow.svg)](https://www.buymeacoffee.com/nelsonamen)

A clean, modular, and fast Home Assistant Lovelace card for tracking live football matches, standings, results, and team form.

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
- **Multilingual**: Supports English, Português, Español, Français, Deutsch, Italiano, and Nederlands.

---

## Available Modules

| Module | Description |
|---|---|
| **Next Match / Live** | Real-time scoreboard, kickoff time, clock, stadium, and TV broadcasts. |
| **Standings** | League table with points, goal difference, and qualification zones. |
| **Mini Standings** | Compact table focused on your team and direct rivals. |
| **Last Match** | Final score, goal scorers, head-to-head, and match recap. |
| **Team Form** | Form guide chart and win/draw/loss statistics. |
| **Bracket / Cups** | Tournament bracket tree or round-by-round knockout list for cups and finals. |

---

## Installation

### HACS (Recommended)

1. Open **HACS** in Home Assistant > **Frontend**.
2. Click the top-right menu (3 dots) > **Custom repositories**.
3. Add `https://github.com/nelsonamen/Soccer-Live-Hub` as a **Dashboard** repository.
4. Search for **Soccer Live Hub** and click **Download**.
5. Refresh your browser (`Ctrl + F5`).

### Manual

1. Download `dist/soccer-live-hub.bundle.js` from the [latest release](https://github.com/nelsonamen/Soccer-Live-Hub/releases).
2. Copy the file to `<config>/www/soccer-live-hub.bundle.js`.
3. Add `/local/soccer-live-hub.bundle.js` as a **JavaScript Module** under **Settings** > **Dashboards** > **Resources**.

---

## Requirements

Requires sensor entities provided by:
- [Soccer Live Integration](https://github.com/rononline/soccerlive) by [@rononline](https://github.com/rononline)

---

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

For knockout competitions, use the bracket entity with the competition calendar.
If there is no bracket sensor, select the competition's all-matches sensor directly.
A unique match-day sensor from the same integration entry can supply missing fixture
metadata and head-to-head results. Set `matches_entity` explicitly when ambiguous.
If the provider omits shootout scores, qualification may be inferred from the next
round, but the shootout score remains unknown.

The bracket, schedule and next-match banner display undecided opponents when
the provider supplies the fixture. A draw such as `Alpha / Beta` or
`Winner of QF 1` stays provisional until a participant is confirmed.
Round names alone do not generate fixtures.

## Local verification

Use Node.js 24 and run `npm ci`, `npm run build`, `npm test` and
`npm run smoke:preview`. Install Chromium with `npx playwright install chromium`
before running `npm run test:visual`. Open [the local preview](docs/preview.html)
after building to inspect all six modules with sample data.

## Support

If you enjoy this card and want to support development:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://www.buymeacoffee.com/nelsonamen)
