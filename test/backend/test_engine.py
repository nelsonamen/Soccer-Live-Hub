"""Offline contract tests. All fixtures are synthetic."""

import asyncio
from datetime import UTC, datetime

import pytest

from custom_components.soccer_live_hub.api import (
    CachedFeed,
    Client,
    Unavailable,
    valid_events,
    valid_summary,
)
from custom_components.soccer_live_hub.discovery import discover, identify
from custom_components.soccer_live_hub.engine import (
    Engine,
    interval,
    season_events,
    summary_target,
    valid_table,
)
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


@pytest.mark.parametrize("state", ["pre", "in", "post"])
def test_match_omits_channels_but_keeps_fixture_data(state):
    event = fixture(state=state)
    competition = event["competitions"][0]
    competition["venue"] = {"fullName": "Estádio do Dragão"}
    expected = match(event, {"slug": "por.1"})
    assert expected["venue"] == "Estádio do Dragão" and expected["state"] == state
    assert "broadcasts" not in expected and "broadcast" not in expected
    competition["broadcasts"] = [{"names": ["Channel A", "Channel B"]}]
    assert match(event, {"slug": "por.1"}) == expected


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

    async def summary(self, slug, event, ttl, *, phase="lookup"):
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

    async def get(self, url, ttl, **kwargs):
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


def test_team_choice_limits_polling_without_stopping_discovery():
    class NationalTeam(Sample):
        qualified = False

        def __init__(self):
            super().__init__()
            self.boards = []

        @staticmethod
        def game(slug):
            key = {"uefa.nations": "301", "fifa.world": "302", "uefa.euro": "303"}[slug]
            event = fixture(key, slug, "in" if slug == "fifa.world" else "pre")
            event["competitions"][0]["competitors"][0]["team"] = {
                "id": "482",
                "displayName": "Portugal",
            }
            return event

        async def schedule(self, team_id, future, ttl):
            slugs = ["uefa.nations", "fifa.world"]
            if self.qualified:
                slugs.append("uefa.euro")
            return {"events": [self.game(s) for s in slugs] if future else []}

        async def board(self, slug, date="", ttl=0):
            self.boards.append(slug)
            return {
                "leagues": [{"slug": slug, "season": SEASON}],
                "events": [self.game(slug)],
            }

    async def scenario():
        client = NationalTeam()
        engine = Engine(client)
        portugal = {"id": "482", "name": "Portugal", "slug": "fifa.world"}
        manual = {**portugal, "selected_competitions": ["uefa.nations"]}
        now = datetime(2026, 12, 17, 20, 1, tzinfo=UTC)
        for qualified in (False, True):
            client.qualified = qualified
            data, delay = await engine.refresh({"teams": [manual]}, now)
            assert set(data) == {
                "team:482",
                "calendar:uefa.nations",
                "table:uefa.nations",
            }
            assert (
                "uefa.euro" in engine.available_competitions["team:482"]
            ) == qualified
            team = data["team:482"]
            assert team["selected_competitions"] == ["uefa.nations"]
            assert [c["slug"] for c in team["competitions"]] == ["uefa.nations"]
            assert [m["event_id"] for m in team["matches"]] == ["301"]
            assert not team["upcoming_matches"] and not team["previous_matches"]
            assert delay > 25
        assert set(client.boards) == {"uefa.nations"}
        assert len(client.tables) == 1 and not client.summary_calls
        restored, delay = await engine.refresh({"teams": [portugal]}, now)
        assert delay == 25
        assert "selected_competitions" not in restored["team:482"]
        assert len(restored["team:482"]["competitions"]) == 3
        assert client.summary_calls == [("fifa.world", "302")]
        await engine.refresh({"leagues": ["uefa.nations"]})
        assert not engine.available_competitions

    asyncio.run(scenario())


def test_team_filter_is_independent_of_shared_and_explicit_calendars():
    async def scenario():
        client = Sample()
        engine = Engine(client)
        porto = {**PORTO, "selected_competitions": [CUP]}
        benfica = {**BENFICA, "selected_competitions": ["por.1"]}
        data, _ = await engine.refresh({"teams": [porto, benfica]})
        assert set(engine.available_competitions["team:437"]) == {"por.1", CUP}
        assert [m["league_slug"] for m in data["team:437"]["matches"]] == [CUP]
        assert not data["team:1929"]["previous_matches"]
        assert "calendar:por.1" in data and "table:por.1" in data
        data, _ = await engine.refresh({"teams": [porto], "leagues": ["por.1"]})
        assert "table:por.1" in data and len(client.tables) == 1
        assert [c["slug"] for c in data["team:437"]["competitions"]] == [CUP]
        data, _ = await engine.refresh({"teams": [porto]})
        assert set(data) == {"team:437", "calendar:" + CUP}
        assert engine.can_remove("table:por.1")
        client.offline = True
        stale, _ = await engine.refresh({"teams": [porto]})
        assert set(stale) == set(data) and stale["team:437"]["stale"]
        assert "por.1" in engine.available_competitions["team:437"]

    asyncio.run(scenario())


def test_unresolved_matches_and_missing_selections_do_not_enable_other_leagues():
    class Unresolved(Sample):
        async def schedule(self, team_id, future, ttl):
            return {"events": [fixture("999", "")] if not future else [fixture()]}

    async def scenario():
        engine = Engine(Unresolved())
        manual = {**PORTO, "selected_competitions": [CUP]}
        data, _ = await engine.refresh({"teams": [manual]})
        assert set(data) == {"team:437"}
        assert not data["team:437"]["matches"]
        assert not data["team:437"]["previous_matches"]
        assert data["team:437"]["selected_competitions"] == [CUP]
        automatic, _ = await engine.refresh({"teams": [PORTO]})
        assert "calendar:por.1" in automatic
        assert automatic["team:437"]["previous_matches"][0]["event_id"] == "999"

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


def test_summary_metadata_recent_results_and_substitution_order():
    event = {
        "id": "900",
        "gameDate": "2026-12-01T20:00Z",
        "opponent": {"displayName": "Santa Clara"},
        "homeTeamId": "123",
        "awayTeamId": "437",
        "homeTeamScore": "0",
        "awayTeamScore": "2",
        "gameResult": "W",
    }
    game = fixture()["competitions"][0]
    game["date"] = "2026-12-17T20:00Z"
    payload = {
        "header": {"id": "101", "competitions": [game]},
        "gameInfo": {
            "venue": {"fullName": "Estádio do Dragão"},
            "attendance": 41000,
            "officials": [{"displayName": "Ref", "position": {"name": "Referee"}}],
        },
        "lastFiveGames": [
            {"team": BENFICA, "events": []},
            {
                "team": PORTO,
                "events": [
                    event,
                    {**event, "id": "101"},
                    {**event, "gameDate": "2026-12-19T20:00Z"},
                ],
            },
        ],
        "leaders": [
            {
                "team": PORTO,
                "leaders": [
                    {
                        "leaders": [
                            {
                                "athlete": {"displayName": "Player"},
                                "statistics": [
                                    {"name": "totalGoals", "displayValue": "8"}
                                ],
                            }
                        ]
                    },
                    {
                        "name": "defensiveInterventions",
                        "leaders": [
                            {
                                "athlete": {"displayName": "Defender"},
                                "displayValue": "9",
                            }
                        ],
                    },
                ],
            }
        ],
        "keyEvents": [
            {
                "type": {"type": "substitution"},
                "participants": [
                    {"athlete": {"displayName": n}} for n in ("Incoming", "Outgoing")
                ],
            }
        ],
    }
    result = details(payload)
    assert result["referee"] == "Ref"
    assert result["venue"] == "Estádio do Dragão" and result["attendance"] == 41000
    assert len(result["home_recent"]) == 1 and not result["home_recent"][0]["home"]
    assert result["home_recent"][0]["home_score"] == "0"
    assert result["home_leaders"][0] == {
        "name": "Player",
        "stat": "totalGoals",
        "value": "8",
    }
    assert result["home_leaders"][1] == {
        "name": "Defender",
        "stat": "defensiveInterventions",
        "value": "9",
    }
    assert "away_recent" not in result
    assert result["key_events"][0]["athletes"] == ["Outgoing", "Incoming"]
    assert "attendance" not in details({"gameInfo": {"attendance": 0}})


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

        async def get(self, url, ttl, **kwargs):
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


@pytest.mark.parametrize("empty", [True, False, None])
def test_partial_schedule_retains_confirmed_competitions(empty):
    class Partial(Sample):
        partial = False

        async def schedule(self, team_id, future, ttl):
            if self.partial and (empty is None or empty == future):
                return {"events": []}
            return await super().schedule(team_id, future, ttl)

    async def scenario():
        client = Partial()
        engine = Engine(client)
        settings = {"teams": [PORTO]}
        before, _ = await engine.refresh(settings)
        client.partial = True
        after, _ = await engine.refresh(settings)
        assert set(after) == set(before)
        assert "table:por.1" in after and "calendar:" + CUP in after
        assert {c["slug"] for c in after["team:437"]["competitions"]} == {"por.1", CUP}
        removed, _ = await engine.refresh({"leagues": ["por.1"]})
        assert "calendar:" + CUP not in removed and not engine.associations

    asyncio.run(scenario())


def test_retention_ends_at_confirmed_rollover():
    class Rollover(Sample):
        rollover = False

        async def schedule(self, team_id, future, ttl):
            if self.rollover and not future:
                return {"events": []}
            return await super().schedule(team_id, future, ttl)

        async def board(self, slug, date="", ttl=0):
            if self.rollover and slug == CUP:
                return {"leagues": [{"season": {"year": 2027}}], "events": []}
            return await super().board(slug, date, ttl)

    async def scenario():
        client = Rollover()
        engine = Engine(client)
        settings = {"teams": [PORTO]}
        await engine.refresh(settings)
        client.rollover = True
        engine.expiry.clear()
        after, _ = await engine.refresh(settings)
        assert "calendar:" + CUP not in after
        assert not after["team:437"]["previous_matches"]
        assert CUP not in engine.associations["team:437"][0]

    asyncio.run(scenario())


def test_nested_shootout_zero_and_scoreboard_enrichment():
    class Shootout(Sample):
        async def schedule(self, team_id, future, ttl):
            result = await super().schedule(team_id, future, ttl)
            if not future:
                sides = result["events"][0]["competitions"][0]["competitors"]
                for side in sides:
                    del side["shootoutScore"]
                    side["score"]["displayValue"] = "1"
                sides[0]["score"]["shootoutScore"] = 0
                sides[1]["winner"] = True
            return result

    data, _ = asyncio.run(Engine(Shootout()).refresh({"teams": [PORTO]}))
    last = data["team:437"]["previous_matches"][0]
    assert last["home_penalty"] == 0 and last["away_penalty"] == 4
    assert last["away_winner"] and last["home_score"] == "1"


def test_tableless_metadata_and_isolated_table_failure():
    class Friendlies(Sample):
        async def get(self, url, ttl, *, validate):
            if CUP in url:
                raise Unavailable
            payload = {"id": "53", "season": {"year": 2027}}
            assert validate(payload) and not validate({})
            return payload

    engine = Engine(Friendlies())
    data, _ = asyncio.run(engine.refresh({"leagues": ["fifa.friendly"]}))
    assert not engine.degraded and "table:fifa.friendly" not in data
    data, _ = asyncio.run(engine.refresh({"leagues": [CUP]}))
    assert engine.degraded and data["calendar:" + CUP]["table_error"]
    assert not engine.can_remove("table:" + CUP)
    assert engine.can_remove("calendar:fifa.friendly") and engine.can_remove("team:437")


def test_calendar_includes_last_year_of_multi_year_edition():
    class LongEdition(Sample):
        async def board(self, slug, date="", ttl=0):
            season = {**SEASON, "endDate": "2028-04-01"}
            event = {**fixture(), "date": "2028-03-10T20:00Z"}
            return {
                "leagues": [{"season": season}],
                "events": [event] if date == "2028" else [],
            }

    data, _ = asyncio.run(Engine(LongEdition()).refresh({"leagues": ["uefa.nations"]}))
    assert data["calendar:uefa.nations"]["matches"][0]["event_id"] == "101"


def test_summary_transition_expiry_and_invalid_payload(monkeypatch):
    class Response:
        status = 200
        count = 0

        def get(self, url, **kwargs):
            self.count += 1
            return self

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def json(self, **kwargs):
            return {"header": {"id": "101"}, "revision": self.count}

    async def scenario():
        now = 0
        monkeypatch.setattr(
            "custom_components.soccer_live_hub.api.monotonic", lambda: now
        )
        client = Client(Response())
        await client.summary("por.1", "101", 25, phase="in")
        now = 1
        final = await client.summary("por.1", "101", 21600, phase="post")
        assert final["revision"] == 2
        assert await client.summary("por.1", "101", 21600, phase="post") == final
        await client.get("short", 25)
        now = 30
        assert (await client.get("short", 10800))["revision"] == 4
        with pytest.raises(Unavailable):
            await client.schedule("437", False, 10800)
        assert not any("schedule" in url for url, _ in client.cache)

    asyncio.run(scenario())


def test_final_score_forces_standings_update():
    class Finishing(Sample):
        state = "in"

        async def board(self, slug, date="", ttl=0):
            return {
                "leagues": [{"season": SEASON}],
                "events": [fixture(state=self.state)],
            }

        async def get(self, url, ttl, **kwargs):
            self.tables.append(ttl)
            return table()

    async def scenario():
        client = Finishing()
        engine = Engine(client)
        settings = {"leagues": ["por.1"]}
        await engine.refresh(settings, datetime(2026, 12, 17, 20, 15, tzinfo=UTC))
        client.state = "post"
        _, delay = await engine.refresh(
            settings, datetime(2026, 12, 17, 20, 16, tzinfo=UTC)
        )
        assert client.tables[-1] == 0 and delay <= 90

    asyncio.run(scenario())


def test_final_beats_live_snapshot_and_lagging_summary():
    live = match(fixture(state="in"), {"slug": "por.1"})
    final = match(fixture(state="post"), {"slug": "por.1"})
    data = {
        "calendar:por.1": {"matches": [live]},
        "team:437": {"previous_matches": [final]},
    }
    assert summary_target(data, "101") == final
    assert summary_target(data, "102") is None
    status = {"state": "in", "completed": False}
    payload = {"header": {"id": "101", "competitions": [{"status": {"type": status}}]}}
    assert not valid_summary(payload, "101", "post")
    assert valid_summary(payload, "101", "in")
    status.update(state="post", completed=True)
    assert valid_summary(payload, "101", "post")


def test_normalized_archive_reused_during_live_poll_and_reloaded_on_expiry():
    class Polling(Sample):
        archive_requests = 0

        async def board(self, slug, date="", ttl=0):
            board = await super().board(slug, date, ttl)
            if date:
                self.archive_requests += 1
                board["events"] = [fixture("103")]
            return board

    async def scenario():
        client = Polling()
        client.live = True
        engine = Engine(client)
        settings = {"leagues": ["por.1"]}
        await engine.refresh(settings, datetime(2026, 12, 17, 20, 15, tzinfo=UTC))
        assert client.archive_requests == 2
        data, _ = await engine.refresh(
            settings, datetime(2026, 12, 17, 20, 16, tzinfo=UTC)
        )
        assert client.archive_requests == 2
        assert {m["event_id"] for m in data["calendar:por.1"]["matches"]} == {
            "101",
            "103",
        }
        await engine.refresh(settings, datetime(2026, 12, 18, 3, 0, tzinfo=UTC))
        assert client.archive_requests == 4

    asyncio.run(scenario())


def test_catalogue_outage_retains_live_data_and_recovers():
    class Outage(Sample):
        broken = False

        async def catalog(self):
            if self.broken:
                raise Unavailable
            return await super().catalog()

        async def summary(self, slug, event, ttl, *, phase="lookup"):
            if self.broken:
                raise Unavailable
            return await super().summary(slug, event, ttl, phase=phase)

    async def scenario():
        client = Outage()
        client.live = True
        engine = Engine(client)
        settings = {"teams": [PORTO]}
        before, _ = await engine.refresh(settings)
        client.broken = True
        during, delay = await engine.refresh(settings)
        assert engine.degraded and delay <= 300
        game = during["team:437"]["matches"][0]
        assert (
            game["details_stale"]
            and game["key_events"] == before["team:437"]["matches"][0]["key_events"]
        )
        assert "details_stale" not in before["team:437"]["matches"][0]
        client.broken = False
        after, _ = await engine.refresh(settings)
        assert not engine.degraded
        assert "details_stale" not in after["team:437"]["matches"][0]
        await engine.refresh({})
        assert not engine.live_details and not engine.catalog
        client.broken = True
        with pytest.raises(Unavailable):
            await engine.refresh(settings)

    asyncio.run(scenario())


def test_espn_contract_rejects_malformed_nested_rows():
    assert valid_events({"events": [fixture()]})
    assert not valid_events(
        {"events": [{"id": "101", "date": "2026-01-01", "competitions": {}}]}
    )
    assert not valid_events(
        {"events": [{**fixture(), "competitions": [{"competitors": [None]}]}]}
    )
    assert not valid_table({"children": [{"standings": {"entries": [{"stats": {}}]}}]})
    assert not valid_summary({"header": {"id": "101"}, "rosters": {}}, "101", "in")
    assert not valid_summary(
        {"header": {"id": "101"}, "keyEvents": [None]}, "101", "in"
    )


def test_partial_archive_retries_only_the_missing_year():
    class Partial(Sample):
        broken = True

        def __init__(self):
            super().__init__()
            self.years = []

        async def board(self, slug, date="", ttl=0):
            board = await super().board(slug, date, ttl)
            if date:
                self.years.append(date)
                if self.broken and date == "2027":
                    raise Unavailable
                board["events"] = [fixture(date)]
            return board

    async def scenario():
        client = Partial()
        engine = Engine(client)
        settings = {"leagues": ["por.1"]}
        result, delay = await engine.refresh(settings)
        assert result["calendar:por.1"]["stale"] and delay <= 300
        client.broken = False
        engine.expiry.clear()
        result, _ = await engine.refresh(settings)
        assert client.years == ["2026", "2027", "2027"]
        assert not engine.degraded and not engine.missing_years
        assert {m["event_id"] for m in result["calendar:por.1"]["matches"]} == {
            "101",
            "2026",
            "2027",
        }

    asyncio.run(scenario())


def test_live_poll_reuses_team_schedules_but_keeps_scores_fresh(monkeypatch):
    class Transport:
        def __init__(self):
            self.urls = []
            self.state = "in"

        def get(self, url, **kwargs):
            self.urls.append(url)
            game = fixture(state=self.state)
            if url.endswith("/standings"):
                payload = table()
            elif "leagues/dropdown" in url:
                payload = {"leagues": [{"slug": "por.1", "name": "Liga"}]}
            elif "/schedule" in url:
                payload = {"team": PORTO, "events": [game]}
            elif "/summary" in url:
                payload = {"header": {"id": "101"}, "keyEvents": []}
            else:
                payload = {
                    "leagues": [
                        {
                            "slug": "por.1",
                            "season": SEASON,
                            "logos": [{"href": "liga.png"}],
                        }
                    ],
                    "events": [game],
                }

            class Response:
                status = 200

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    pass

                async def json(self, **kwargs):
                    return payload

            return Response()

    async def scenario():
        start = datetime(2026, 12, 17, 20, 15, tzinfo=UTC).timestamp()
        now = start
        monkeypatch.setattr(
            "custom_components.soccer_live_hub.api.monotonic", lambda: now
        )
        session = Transport()
        client = Client(session)
        engine = Engine(client)
        settings = {"teams": [PORTO]}
        data, delay = await engine.refresh(settings, datetime.fromtimestamp(now, UTC))
        assert delay == 25
        assert not any("dates=" in url for url, _ in client.cache)
        cal = data["calendar:por.1"]
        assert (
            cal["league_logo"] == "liga.png" and "league_logo" not in cal["matches"][0]
        )
        session.urls.clear()
        now += 26
        await engine.refresh(settings, datetime.fromtimestamp(now, UTC))
        assert len(session.urls) == 2
        assert sum("/summary" in url for url in session.urls) == 1
        assert sum("/scoreboard" in url for url in session.urls) == 1
        now += 26
        session.state = "post"
        data, _ = await engine.refresh(settings, datetime.fromtimestamp(now, UTC))
        assert data["team:437"]["previous_matches"][0]["state"] == "post"
        assert not engine.live_details
        await client.close()

    asyncio.run(scenario())


def test_discovery_reuses_only_an_unchanged_pair_and_protects_results():
    class Feeds(Sample):
        past = CachedFeed(events=[fixture("102")])
        future = CachedFeed(events=[fixture("101", state="pre")])

        async def schedule(self, team_id, future, ttl):
            return self.future if future else self.past

    async def scenario():
        client = Feeds()
        catalog = await client.catalog()
        leagues, matches = await discover(client, PORTO, catalog, 300)
        game = matches["101"]
        matches.clear()
        leagues.clear()
        leagues, matches = await discover(client, PORTO, catalog, 300)
        assert matches["101"] is game and "por.1" in leagues
        client.future = CachedFeed(events=[fixture("103", CUP, "pre")])
        leagues, matches = await discover(client, PORTO, catalog, 300)
        assert set(matches) == {"102", "103"} and CUP in leagues
        client.past = CachedFeed(events=[])
        leagues, matches = await discover(client, PORTO, catalog, 300)
        assert set(matches) == {"103"}
        leagues, _ = await discover(client, {**PORTO, "slug": CUP}, catalog, 300)
        assert set(leagues) == {CUP}
        updated = {**catalog, CUP: {"name": "New edition"}}
        leagues, _ = await discover(client, {**PORTO, "slug": CUP}, updated, 300)
        assert leagues[CUP]["name"] == "New edition"

    asyncio.run(scenario())


def test_stop_domestic_search_for_each_resolved_date_and_retry_failed_lookups():
    class Missing(Sample):
        def __init__(self):
            super().__init__()
            self.games = [
                fixture("101", ""),
                {**fixture("102", ""), "date": "2026-12-18T19:00Z"},
            ]
            self.past = CachedFeed(events=self.games)
            self.future = CachedFeed(events=[])

        async def schedule(self, team_id, future, ttl):
            return self.future if future else self.past

        async def board(self, slug, date="", ttl=0):
            self.tables.append((slug, date))
            if self.offline:
                raise Unavailable
            game = self.games[0 if date == "20261217" else 1]
            return {"events": [game]}

    async def scenario():
        client = Missing()
        catalog = await client.catalog()
        client.offline = True
        _, matches = await discover(client, PORTO, catalog, 300)
        assert not any(m["league_slug"] for m in matches.values())
        client.offline = False
        client.tables.clear()
        _, matches = await discover(client, PORTO, catalog, 300)
        assert all(m["league_slug"] == "por.1" for m in matches.values())
        assert sorted(client.tables) == [("por.1", "20261217"), ("por.1", "20261218")]

    asyncio.run(scenario())


def test_profile_uses_existing_schedule_and_respects_user_label():
    class Profiles(Sample):
        def __init__(self):
            super().__init__()
            self.calls = []
            self.color = "0078aA"

        async def schedule(self, team_id, future, ttl):
            self.calls.append((team_id, future))
            return {
                **await super().schedule(team_id, future, ttl),
                "team": {
                    "id": team_id,
                    "displayName": "New name",
                    "color": self.color,
                    "logos": [{"href": "crest.png"}],
                },
            }

    async def scenario():
        client = Profiles()
        engine = Engine(client)
        result, _ = await engine.refresh({"teams": [{**PORTO, "label": "My team"}]})
        row = result["team:437"]
        assert row["team_name"] == "New name"
        assert row["team_label"] == "My team"
        assert row["team_color"] == "#0078aA"
        assert row["team_logo"] == "crest.png"
        assert sorted(client.calls) == [("437", False), ("437", True)]
        client.color = "#123456;invalid"
        engine.expiry.clear()
        result, _ = await engine.refresh({"teams": [PORTO]})
        assert result["team:437"]["team_color"] is None
        assert result["team:437"]["team_label"] == "New name"

    asyncio.run(scenario())
