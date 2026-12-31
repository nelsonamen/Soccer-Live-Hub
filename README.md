<img src="icon.png" align="right" width="100" alt="Soccer Live Hub">

# Soccer Live Hub

**English** · [Português (Portugal)](README.pt-PT.md)

[![Latest release](https://img.shields.io/github/v/release/nelsonamen/Soccer-Live-Hub?label=Release&color=168447)](https://github.com/nelsonamen/Soccer-Live-Hub/releases/latest)
[![Home Assistant 2026.6 or newer](https://img.shields.io/badge/Home%20Assistant-2026.6%2B-049cdb?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

Follow live scores, fixtures and standings from ESPN in Home Assistant. One download includes the integration and dashboard card. No API key required.

The Hub manages teams, competitions and shared data. The card controls what appears on each dashboard. ESPN coverage varies by competition and phase.

**Requirements** — Home Assistant 2026.6 or later, HACS (Marketplace) and internet access to ESPN. The card is registered automatically.

## Quick start

1. **Install Soccer Live Hub.** Use the **Marketplace** in Home Assistant 2026.11 or later, or HACS in earlier versions. The Marketplace normally opens setup after the first installation. Restart Home Assistant if prompted.

   [![Open Soccer Live Hub in the Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=nelsonamen&repository=Soccer-Live-Hub&category=integration)

2. **Choose what to follow.** Select **Add your first team** to find a club or national team. The Hub finds its competitions on ESPN automatically. You can also choose **Follow a competition** without adding a team, or **Enter ESPN team ID**. Nothing is selected in advance.

   If you closed setup, use the button below or go to **Settings → Devices & services → Add integration → Soccer Live Hub**.

   [![Add Soccer Live Hub to Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=soccer_live_hub)

3. **Add the card.** Refresh your browser, edit your dashboard and select **Add card → Soccer Live Hub**.

## Find a team or competition

After setup, open **Configure** (the gear icon) in Soccer Live Hub. The **Team** and **Competition** menus let you add more choices.

- **Team → Search for a team** looks up a club or national team by name on ESPN. Choose the team from the results. Teams with identical names have extra details to tell them apart.
- **Team → Clubs → Europe → Portugal** lists the Primeira Liga clubs. For other teams, search by name or use **Find a team by competition**.
- **Team → National teams → Europe** distinguishes the men's and women's teams. Regional lists depend on which competitions ESPN covers.
- **Competition** lets you search by name or ESPN code, browse by region or open **All competitions**. Under **Europe**, choose **Portugal** for domestic competitions or **UEFA** for European ones.

Competition search uses the Hub catalogue and ignores accents. For example, try **Champions League**, **Liga dos Campeoes** or the exact ESPN code `uefa.champions`.

Team search sends the name to ESPN when you select **Search**. To go back, leave the search blank or choose **Back** from a list.

## Choose competitions by team

The Hub automatically follows every competition ESPN lists for your team. To choose which ones to follow, open **Soccer Live Hub → Configure → Manage competitions by team**.

For example, select **Portugal**, turn off **Automatic mode**, tick only **UEFA Nations League** and save. New competitions stay unchecked.

## Configure each card

A new card starts with all the teams in the Hub. Under **Teams on this card**, use the arrows to reorder teams and the bin to remove one from this card. **Add team** lists only Hub teams that are missing from the card.

Expand a team to edit its three tabs.

| Tab | What you can change |
| --- | --- |
| **Matches** | Show or hide matches and choose how many previous and upcoming fixtures to show. Each list can show 0–5 matches and defaults to 5. |
| **Standings** | Highlight your team, show recent form and display goals per team. Choose a group when the competition has several. |
| **Competitions** | Reorder the competitions supplied by the Hub. Tables and knockout rounds appear automatically when available. |

Open **General settings** for the title, subtitle, Home Assistant, light or dark appearance, and navigation logos. **Top line colour** can follow the Home Assistant theme or the active team, use a custom HEX colour such as `#008ABD`, or be hidden. If ESPN provides no valid team colour, the theme colour takes over. The line leaves scores, buttons and tables unchanged.

## One Hub, independent cards

Use a combined FC Porto and Portugal card on the living room dashboard and a Portugal-only card on your phone. Each keeps its own order, preferences and colours. Both read the same sensors.

- **Add a team in the Hub** and it becomes available under **Add team** on existing cards.
- **Remove a team in the Hub** and it disappears from every card. Removing it in the editor only affects the current card.
- **Change competitions in the Hub** and the relevant tabs update automatically. A temporary outage keeps saved choices intact. The status under the team list indicates when some or all data is unavailable.

## On the dashboard

**Next match** shows the kickoff time between the team badges in your Home Assistant time zone. The line below shows **Today**, **Tomorrow** or the weekday and date. During a live match, you see the score and match minute. At half-time, a yellow **HALFTIME** label replaces the minute.

Tap anywhere on the fixture to open **Match details**. Each team’s position and points appear below its name when standings are available. You can also see available lineups, events and statistics.

Open the calendar to see the competition schedule. Select a team in the standings for its recent form and fixtures.

<p align="center">
  <img src="docs/images/matches.png" width="300" alt="FC Porto match results, next opponent, kickoff time and upcoming fixtures">
  <img src="docs/images/standings.png" width="300" alt="Primeira Liga table with FC Porto highlighted and recent form under every team">
</p>

<p align="center">
  <img src="docs/images/editor.png" width="400" alt="Card editor with general settings, automatic team colour, team logos, move and remove buttons, Matches, Standings, Competitions and Add team">
</p>

These screenshots use a saved ESPN data sample. The card follows Home Assistant in English or European Portuguese, with English as the fallback.

## Existing cards

The card reads previous module configurations automatically. Navigation now uses tabs, including for previously stacked cards. Different settings for the same team in different competitions are preserved. Changing a team option replaces only that option across competitions. Saving a visual edit stores the team configuration. Opening a dashboard does not rewrite it.

[YAML examples](CARDS.yaml) · [Release notes](CHANGELOG.md) · [Report an issue](https://github.com/nelsonamen/Soccer-Live-Hub/issues) · [Credits](NOTICE.md) · [GPL-3.0](LICENSE) · [Buy me a coffee](https://www.buymeacoffee.com/nelsonamen)
