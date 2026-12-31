"""Measure real Engine/Client code with fixed ESPN fixtures and no network."""

import asyncio
from collections import Counter
from datetime import UTC, datetime, timedelta
import hashlib
import json
from pathlib import Path
import runpy
import statistics
import sys
import time
import tracemalloc
from unittest.mock import patch

root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
sys.path.insert(0, str(root))
fixtures = runpy.run_path(str(root / "test/backend/test_engine.py"))
Client, Engine, fixture, table = (
    fixtures[n] for n in ("Client", "Engine", "fixture", "table")
)
teams = [fixtures["PORTO"], fixtures["BENFICA"]]
start = datetime(2026, 12, 17, 20, 15, tzinfo=UTC)
league = {"slug": "por.1", "name": "Liga", "season": fixtures["SEASON"]}


def history():
    games = []
    clubs = teams + [{"id": str(i), "name": f"Team {i}"} for i in range(3, 19)]
    for offset in range(1, 18):
        for i, club in enumerate(clubs):
            other = clubs[(i + offset) % 18]
            game = fixture(str(1000 + len(games)))
            game["date"] = (start - timedelta(hours=315 - len(games))).isoformat()
            for row, team in zip(game["competitions"][0]["competitors"], (club, other)):
                row["team"] = {"id": team["id"], "displayName": team["name"]}
            games.append(game)
    games[-18] = fixture(state="in")
    return games


games = history()
schedules = {
    team["id"]: [
        game
        for game in games
        if any(
            c["team"]["id"] == team["id"]
            for c in game["competitions"][0]["competitors"]
        )
    ]
    for team in teams
}


class Transport:
    def __init__(self):
        self.calls = Counter()

    def get(self, url, **kwargs):
        self.calls[url.split("?")[0].split("/")[-1]] += 1
        if "/schedule" in url:
            team = url.split("/")[-2]
            events = [
                g
                for g in schedules[team]
                if (g["id"] == "101") == ("fixture=true" in url)
            ]
            payload = {"team": {"id": team}, "events": events}
        elif "/dropdown" in url:
            payload = {"leagues": [league]}
        elif "/summary" in url:
            payload = {"header": {"id": "101"}, "keyEvents": []}
        elif "/standings" in url:
            payload = table()
        else:
            assert "/scoreboard" in url
            events = (
                games
                if "dates=2026" in url
                else []
                if "dates=" in url
                else [games[-18]]
            )
            payload = {"leagues": [league], "events": events}
        return Response(payload)


class Response:
    status = 200

    def __init__(self, data):
        self.data = data

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def json(self, **kwargs):
        return self.data


async def run(memory=None):
    transport = Transport()
    engine = Engine(Client(transport))
    digest = hashlib.sha256()
    timings = []
    with patch(
        "custom_components.soccer_live_hub.api.monotonic", lambda: now.timestamp()
    ):
        for i in range(25):
            now = start + timedelta(seconds=i * 25)
            t0 = time.perf_counter_ns()
            snapshot, delay = await engine.refresh(
                {"teams": teams, "leagues": ["por.1"]}, now
            )
            timings.append((time.perf_counter_ns() - t0) / 1e6)
            assert delay == 25 and len(snapshot["calendar:por.1"]["matches"]) == 306
            raw = json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()
            digest.update(raw)
    if memory is not None:
        memory["currentBytes"], memory["peakBytes"] = tracemalloc.get_traced_memory()
    await engine.client.close()
    small = {
        key: {
            k: v
            for k, v in attrs.items()
            if k
            not in {
                "matches",
                "previous_matches",
                "upcoming_matches",
                "standings_groups",
            }
        }
        for key, attrs in snapshot.items()
    }
    metadata = json.dumps(small, sort_keys=True, separators=(",", ":")).encode()
    return sum(timings), transport.calls, len(raw), digest.hexdigest(), len(metadata)


async def domestic_search():
    """Two dates with missing league IDs and three possible competitions."""
    discover = sys.modules["custom_components.soccer_live_hub.discovery"].discover

    class Missing(fixtures["Sample"]):
        games = [
            fixture("101", ""),
            {**fixture("102", ""), "date": "2026-12-18T19:00Z"},
        ]

        async def schedule(self, team_id, future, ttl):
            return {"events": [] if future else self.games}

        async def board(self, slug, date="", ttl=0):
            self.tables.append((slug, date))
            return {"events": [self.games[0 if date == "20261217" else 1]]}

    client = Missing()
    _, matches = await discover(client, teams[0], await client.catalog(), 300)
    assert len(matches) == 2 and all(
        m["league_slug"] == "por.1" for m in matches.values()
    )
    return len(client.tables)


async def main():
    await run()
    cpu = time.process_time_ns()
    trials = [await run() for _ in range(9)]
    cpu_ms = (time.process_time_ns() - cpu) / 1e6 / len(trials)
    assert all(trial[1:] == trials[0][1:] for trial in trials)
    _, calls, size, digest, metadata = trials[0]
    memory = {}
    tracemalloc.start()
    await run(memory)
    tracemalloc.stop()
    print(
        json.dumps(
            {
                "medianWallMs": statistics.median(t[0] for t in trials),
                "meanProcessCpuMs": cpu_ms,
                "tracedAllocations": memory,
                "calls": calls,
                "domesticBoards": await domestic_search(),
                "snapshotBytes": size,
                "metadataBytes": metadata,
                "digest": digest,
            }
        )
    )


asyncio.run(main())
