"""Offline contract tests. All fixtures are synthetic."""

import asyncio
from datetime import UTC, datetime

import pytest

from custom_components.soccer_live_hub.api import Client, Unavailable
from custom_components.soccer_live_hub.discovery import identify
from custom_components.soccer_live_hub.engine import Engine, interval, season_events
from custom_components.soccer_live_hub.parsers import details, match, standings

PORTO = {"id": "437", "name": "FC Porto", "slug": "por.1"}
BENFICA = {"id": "1929", "name": "Benfica", "slug": "por.1"}
SEASON = {"year": 2026, "startDate": "2026-07-01", "endDate": "2027-07-01"}
CUP = "por.taca.portugal"


def fixture(key="101", slug="por.1", state="post"):
    return {
        "id": key,
        "date": "2026-12-17T20:00Z",
        "league": {"slug": slug},
        "season": {"year": 2026, "slug": "5th-round"},
        "competitions": [
            {
                "status": {"type": {"state": state}},
                "competitors": [
                    {
                        "homeAway": side,
                        "team": {"id": team["id"], "displayName": team["name"]},
                        "score": {"displayValue": str(i)},
                        "shootoutScore": i + 3,
                    }
                    for i, (side, team) in enumerate(
                        [("home", PORTO), ("away", BENFICA)]
                    )
                ],
            }
        ],
    }


def table():
    return {
        "children": [
            {
                "name": "Group A",
                "standings": {
                    "entries": [
                        {
                            "team": {"id": str(i), "displayName": str(i)},
                            "stats": [{"name": "rank", "value": 19 - i}],
                        }
                        for i in range(1, 19)
                    ]
                },
            }
        ]
    }


class Sample:
    def __init__(self):
        self.tables = []
        self.offline = False
        self.live = False
        self.summary_calls = []

    async def close(self):
        pass

    async def catalog(self):
        return {
            s: {"slug": s, "name": s, "season": {"type": {"hasStandings": s != CUP}}}
            for s in ("por.1", CUP, "por.1.promotion.relegation")
        }

    async def schedule(self, team_id, future, ttl):
        if self.offline:
            raise Unavailable
        return {
            "events": [fixture(state="in" if self.live else "pre")]
            if future
            else [fixture("102", "")]
        }

    async def summary(self, slug, event, ttl):
        self.summary_calls.append((slug, event))
        if slug == "all":
            raise Unavailable
        return {"keyEvents": [{"type": {"type": "goal"}, "scoringPlay": True}]}

    async def board(self, slug, date="", ttl=0):
        if self.offline:
            raise Unavailable
        event = (
            fixture("102", CUP)
            if slug == CUP
            else fixture(state="in" if self.live else "pre")
        )
        return {"leagues": [{"slug": slug, "season": SEASON}], "events": [event]}

    async def get(self, url, ttl):
        if CUP in url:
            return {"children": []}
        self.tables.append(url)
        return table()


def test_shared_table_discovery_removal_and_offline():
    async def scenario():
        client = Sample()
        engine = Engine(client)
        settings = {"teams": [PORTO, BENFICA], "leagues": ["por.1"]}
        data, _ = await engine.refresh(settings)
        assert len(client.tables) == 1
        assert len(data["table:por.1"]["standings_groups"][0]["standings"]) == 18
        assert data["team:437"]["previous_matches"][0]["league_slug"] == CUP
        assert "calendar:" + CUP in data and "table:" + CUP not in data
        assert "calendar:por.1.promotion.relegation" not in data
        engine.expiry.clear()
        client.offline = True
        stale, _ = await engine.refresh(settings)
        assert stale["team:437"]["stale"] and stale["table:por.1"]["stale"]
        client.offline = False
        data, _ = await engine.refresh({"teams": [BENFICA]})
        assert "team:437" not in data and "table:por.1" in data
        data, _ = await engine.refresh({"leagues": ["por.1"]})
        assert set(data) == {"calendar:por.1", "table:por.1"}
        assert (await engine.refresh({}))[0] == {}

    asyncio.run(scenario())


def test_live_details_shared():
    async def scenario():
        client = Sample()
        client.live = True
        data, delay = await Engine(client).refresh(
            {"teams": [PORTO, BENFICA]}, datetime(2026, 12, 17, 20, 15, tzinfo=UTC)
        )
        assert delay == 25
        assert client.summary_calls.count(("por.1", "101")) == 1
        assert data["team:437"]["matches"][0]["key_events"][0]["scoring_play"]

    asyncio.run(scenario())


def test_identity_and_season():
    catalog = {CUP: {"id": "20922", "name": "Taca de Portugal"}}
    assert identify({"league": {"id": "20922"}}, catalog) == CUP
    assert identify({"league_name": "Taça de Portugal"}, catalog) == CUP
    assert identify({"league_name": "Cup"}, catalog) is None
    current = fixture()
    old = {**current, "season": {"year": 2025}}
    assert list(season_events([{"events": [old, current]}], SEASON)) == [current]
    parsed = match(current, catalog[CUP])
    assert parsed["home_penalty"] == 3 and parsed["away_score"] == "1"
    assert parsed["season_info"] == "Round 5"
    assert standings(table())[0]["standings"][0]["rank"] == 18
    assert match({"id": "42"}, {}) is None
    assert not details({})["key_events"]


def test_polling():
    now = datetime(2026, 12, 17, 19, 55, tzinfo=UTC)
    assert interval([match(fixture(state="pre"), {})], now) == 60
    assert interval([match(fixture(), {})], now) == 10800


def test_concurrent_requests_and_retry_after():
    class Response:
        status = 200

        def __init__(self):
            self.headers = {"Retry-After": "120"}

        calls = 0

        def get(self, url, **kwargs):
            self.calls += 1
            return self

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def json(self, **kwargs):
            await asyncio.sleep(0)
            return {"events": []}

    async def scenario():
        session = Response()
        client = Client(session)
        await asyncio.gather(*(client.get("calendar", 90) for _ in range(6)))
        await client.get("calendar", 90)
        assert session.calls == 1
        session.status = 429
        for key in ("table", "other"):
            with pytest.raises(Unavailable):
                await client.get(key, 60)
        assert session.calls == 2
        await client.close()

    asyncio.run(scenario())


def test_table_survives_archive_failure_and_never_uses_another_edition():
    class MissingArchive(Sample):
        async def board(self, slug, date="", ttl=0):
            if date:
                raise Unavailable
            return await super().board(slug, date, ttl)

        async def get(self, url, ttl):
            return {**table(), "season": {"year": self.edition}}

    async def scenario():
        client = MissingArchive()
        client.edition = 2026
        snapshot, delay = await Engine(client).refresh({"leagues": ["por.1"]})
        assert "table:por.1" in snapshot
        assert snapshot["calendar:por.1"]["stale"]
        assert delay <= 300
        client.edition = 2025
        snapshot, _ = await Engine(client).refresh({"leagues": ["por.1"]})
        assert "table:por.1" not in snapshot

    asyncio.run(scenario())


def test_rollover_removes_old_competition():
    class NewSeason(Sample):
        async def schedule(self, team_id, future, ttl):
            if not future:
                return {"events": [{**fixture("102", CUP), "season": {"year": 2025}}]}
            return await super().schedule(team_id, future, ttl)

        async def board(self, slug, date="", ttl=0):
            board = await super().board(slug, date, ttl)
            if slug == CUP:
                board["events"] = []
            return board

    snapshot, _ = asyncio.run(Engine(NewSeason()).refresh({"teams": [PORTO]}))
    assert "calendar:" + CUP not in snapshot
    assert [c["slug"] for c in snapshot["team:437"]["competitions"]] == ["por.1"]

def test_group_standings_remain_available_in_knockout_stage():
    class GroupStage(Sample):
        async def catalog(self):
            return {"uefa.nations": {"season": {"type": {"hasStandings": False}}}}

    data, _ = asyncio.run(Engine(GroupStage()).refresh({"leagues": ["uefa.nations"]}))
    assert data["table:uefa.nations"]["standings_groups"]
