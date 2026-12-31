"""Small offline examples of the ESPN catalogue, team and search contracts."""

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock
from urllib.parse import parse_qs, urlsplit

import pytest

from custom_components.soccer_live_hub.api import Client, TeamChoice, Unavailable
from custom_components.soccer_live_hub.catalog import (
    COUNTRIES,
    REGION,
    browse_teams,
    club_pools,
    competition_key,
    find_competitions,
    group_competitions,
    national_pools,
    team_labels,
)

CATALOG = {
    "por.1": {"name": "Portuguese Primeira Liga", "shortName": "Liga Portugal"},
    "por.taca.portugal": {"name": "Taca de Portugal"},
    "uefa.champions": {"name": "UEFA Champions League"},
    "uefa.nations": {"name": "UEFA Nations League"},
    "uefa.w.nations": {"name": "UEFA Women's Nations League"},
    "fifa.worldq.uefa": {"name": "World Cup Qualifying UEFA"},
    "fifa.worldq.ofc": {"name": "World Cup Qualifying OFC"},
    "fifa.world": {"name": "FIFA World Cup"},
    "global.finalissima": {"name": "CONMEBOL-UEFA Cup of Champions"},
    "new.league": {"name": "New Cup"},
}


def test_groups_preserve_all_slugs_without_cross_contamination():
    groups = group_competitions(CATALOG)
    assert groups["uefa"]["por"] == ["por.1", "por.taca.portugal"]
    assert "uefa.champions" in groups["uefa"]["uefa"]
    assert groups["ofc"]["ofc"] == ["fifa.worldq.ofc"]
    assert groups["international"]["international"] == [
        "fifa.world",
        "global.finalissima",
        "new.league",
    ]
    assert sorted(
        s for areas in groups.values() for slugs in areas.values() for s in slugs
    ) == sorted(CATALOG)
    assert national_pools(CATALOG, "uefa") == [
        "uefa.nations",
        "uefa.w.nations",
    ]
    assert national_pools(CATALOG, "afc") == []
    assert national_pools({"fifa.worldq.uefa": {}}, "uefa") == ["fifa.worldq.uefa"]
    assert club_pools(["por.taca.portugal", "por.1", "por.1.promotion.relegation"]) == [
        "por.1"
    ]
    assert club_pools(["eng.fa", "eng.3", "eng.2", "eng.w.1", "eng.1"]) == [
        "eng.1",
        "eng.w.1",
        "eng.2",
    ]


def test_competition_search_and_translations():
    folder = (
        Path(__file__).resolve().parents[2] / "custom_components" / "soccer_live_hub"
    )
    en, pt = (
        json.loads(
            (folder / "translations" / f"{lang}.json").read_text(encoding="utf-8")
        )
        for lang in ("en", "pt")
    )
    assert en == json.loads((folder / "strings.json").read_text(encoding="utf-8"))
    for data in (en, pt):
        assert (
            REGION.keys() | COUNTRIES.keys()
            <= data["selector"]["area"]["options"].keys()
        )
        for scope in ("config", "options"):
            steps = data[scope]["step"]
            assert COUNTRIES.keys() <= steps["region"]["menu_options"].keys()
            assert set(steps["select_competition_for_team"]["menu_options"]) == {
                "team_search",
                "clubs",
                "national_teams",
                "by_competition",
                "follow",
            }
    aliases = pt["selector"]["competition"]["options"]
    assert find_competitions(CATALOG, "Taça PORTUGAL", aliases) == ["por.taca.portugal"]
    assert find_competitions(CATALOG, "Liga dos Campeoes", aliases) == [
        "uefa.champions"
    ]
    assert find_competitions(CATALOG, "CHAMPIONS", aliases) == [
        "uefa.champions",
        "global.finalissima",
    ]
    assert "por.1" in find_competitions(CATALOG, "liga portugal", aliases)
    assert find_competitions(CATALOG, "por.1", aliases) == ["por.1"]
    assert not find_competitions(CATALOG, "!!!", aliases)
    extended = {
        **CATALOG,
        "eng.2": {"name": "English League Championship"},
        "uefa.champions_qual": {"name": "UEFA Champions League Qualifying"},
    }
    assert find_competitions(extended, "uefa.champions", aliases) == ["uefa.champions"]
    assert find_competitions(extended, "Champions League", aliases) == [
        "uefa.champions",
        "uefa.champions_qual",
    ]
    assert competition_key("a.b_c") != competition_key("a_b.c")


def test_search_uses_soccer_uids_not_guids_or_sports_with_the_same_name():
    row = {
        "type": "team",
        "sport": "soccer",
        "id": "guid",
        "uid": "s:600~t:482",
        "displayName": "Portugal",
        "subtitle": "Men's soccer team",
    }
    rows = [
        row,
        row,
        dict(row, uid="s:600~t:9531", subtitle="Women's soccer team"),
        dict(row, uid="s:300~t:27", sport="rugby"),
        dict(row, uid="s:200~t:134"),
        dict(row, uid="s:600~t:999", sport="cricket"),
        dict(row, uid="s:600~t:12/34"),
        dict(row, uid="s:600~t:99", displayName="  "),
        dict(row, type="player", uid="s:600~t:77"),
    ]
    client = Client(None)
    client.get = AsyncMock(
        return_value={"results": [{"type": "team", "contents": rows}]}
    )
    result = asyncio.run(client.search_teams("Portugal & Brasil"))
    assert set(result) == {"482", "9531"}
    assert result["482"].name == "Portugal" and not result["482"].slug
    labels = team_labels(result)
    assert labels["482"] != labels["9531"]
    url = client.get.await_args.args[0]
    assert urlsplit(url).hostname == "site.web.api.espn.com"
    assert parse_qs(urlsplit(url).query)["query"] == ["Portugal & Brasil"]
    validate = client.get.await_args.kwargs["validate"]
    assert validate({}) and not validate({"results": None})
    client.get.return_value = {}
    assert asyncio.run(client.search_teams("zzzz")) == {}


def test_offline_pool_and_overlapping_lists():
    client = Client(None)
    client.teams = AsyncMock(
        side_effect=[{"437": "FC Porto"}, {"437": "FC Porto", "88": "Other"}]
    )
    teams = asyncio.run(browse_teams(client, CATALOG, ["por.1", "por.taca.portugal"]))
    assert len(teams) == 2 and teams["437"].slug == "por.1"
    client.teams = AsyncMock(side_effect=[Unavailable, {"482": "Portugal"}])
    national = asyncio.run(
        browse_teams(
            client, CATALOG, ["uefa.nations", "fifa.worldq.uefa"], national=True
        )
    )
    assert national["482"].slug == ""
    client.teams = AsyncMock(side_effect=Unavailable)
    with pytest.raises(Unavailable):
        asyncio.run(browse_teams(client, CATALOG, ["por.1"]))
    labels = team_labels({"1": TeamChoice("United"), "2": TeamChoice("United")})
    assert len(set(labels.values())) == 2


def test_league_team_ids_and_scope():
    client = Client(None)
    one = {"team": {"displayName": "Example", "id": 123}}
    other = {"team": {"displayName": "Unexpected", "id": 999}}
    client.get = AsyncMock(
        return_value={
            "sports": [
                {
                    "id": "600",
                    "leagues": [
                        {
                            "slug": "por.1",
                            "teams": [
                                one,
                                {},
                                {"team": {"displayName": "Invalid", "id": "x"}},
                            ],
                        },
                        {"slug": "eng.1", "teams": [other]},
                    ],
                },
                {"id": "200", "leagues": [{"teams": [other]}]},
            ]
        }
    )
    assert asyncio.run(client.teams("por.1")) == {"123": "Example"}
    with pytest.raises(Unavailable):
        asyncio.run(client.teams("../unknown"))
