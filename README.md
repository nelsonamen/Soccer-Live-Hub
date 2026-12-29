# Soccer Live Hub

**English** · [Português (Portugal)](README.pt-PT.md)

[![Latest release](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?label=Release&color=168447)](https://github.com/nelsonamen/Soccer-Live-Hub/releases/latest)
[![Home Assistant 2026.6 or newer](https://img.shields.io/badge/Home%20Assistant-2026.6%2B-049cdb?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

Follow live scores, fixtures and standings from ESPN in Home Assistant. One download includes the integration and dashboard card. No API key required.

## Quick start

1. **Install via HACS (Marketplace).** Download **Soccer Live Hub** and restart Home Assistant.

   [![Open Soccer Live Hub in the Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=nelsonamen&repository=Soccer-Live-Hub&category=integration)

2. **Add the integration.** Choose **Team** to follow a club or national team, or **Competition** to follow a league or cup.

   [![Add Soccer Live Hub to Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=soccer_live_hub)

3. **Add the card.** Refresh your browser, edit your dashboard and select **Add card → Soccer Live Hub**.

## Choose competitions by team

The Hub automatically follows every competition ESPN lists for your team. To choose which ones to follow, open **Soccer Live Hub → Configure → Manage competitions by team**.

For example, select **Portugal**, turn off **Automatic mode**, tick only **UEFA Nations League** and save. New competitions stay unchecked.

## On your dashboard

- **Matches** — Tap a fixture for lineups, events and statistics when available.
- **Standings** — Browse tables, groups and knockout rounds. Tap a team for form and fixtures.

Use the visual editor to choose tabs or a stacked layout. The card supports English and European Portuguese.

<p align="center">
  <img src="https://raw.githubusercontent.com/nelsonamen/Soccer-Live-Hub/main/images/card-preview.png" width="320" alt="Sample FC Porto dashboard with competition tabs, recent results and upcoming matches">
</p>

[YAML examples](CARDS.yaml) · [Release notes](CHANGELOG.md) · [Report an issue](https://github.com/nelsonamen/Soccer-Live-Hub/issues) · [Credits](NOTICE.md) · [GPL-3.0](LICENSE) · [Buy me a coffee](https://www.buymeacoffee.com/nelsonamen)
