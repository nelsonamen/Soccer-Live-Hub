"""Exercise the public ESPN feeds with a small, read-only sample."""

import asyncio
import sys
from pathlib import Path

import aiohttp

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from custom_components.soccer_live_hub.api import TABLE, Client
from custom_components.soccer_live_hub.engine import valid_table
from custom_components.soccer_live_hub.parsers import details, match, standings


async def check(client, slug):
    catalog = await client.catalog()
    if slug not in catalog:
        raise ValueError(f"{slug} missing from the league catalog")
    teams = await client.teams(slug)
    if not teams:
        raise ValueError("Missing team IDs and names")
    board = await client.board(slug)
    season = board["leagues"][0].get("season") or board.get("season") or {}
    if not season.get("year"):
        raise ValueError("Scoreboard season is missing")
    data = await client.get(TABLE + slug + "/standings", 0, validate=valid_table)
    rows = [r for g in standings(data) for r in g["standings"]]
    if not rows or not all(
        r.get("team_id") and r.get("team_name") and r.get("points") is not None
        for r in rows
    ):
        raise ValueError("Standings missing teams or points")
    team = next((r["team_id"] for r in rows if r["team_id"] in teams), None)
    if not team:
        raise ValueError("The standings and team list have no common IDs")
    past = await client.schedule(team, False, 0)
    future = await client.schedule(team, True, 0)
    fixtures = [
        item
        for event in past["events"] + future["events"]
        if (item := match(event, event.get("league") or {}))
        and team in (item["home_id"], item["away_id"])
    ]
    if not fixtures:
        raise ValueError("No readable fixtures in the team's schedules")
    game = next((m for m in fixtures if m["state"] == "post"), fixtures[0])
    summary = await client.summary(
        game["league_slug"] or "all", game["event_id"], 0, phase=game["state"]
    )
    details(summary)
    print(
        f"{slug} · {len(rows)} standings rows · {len(fixtures)} fixtures · summary OK"
    )


async def main():
    async with aiohttp.ClientSession() as session:
        client = Client(session)
        try:
            await check(client, sys.argv[1] if len(sys.argv) > 1 else "por.1")
        finally:
            await client.close()


if __name__ == "__main__":
    asyncio.run(main())
