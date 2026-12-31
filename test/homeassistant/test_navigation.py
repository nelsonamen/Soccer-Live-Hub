"""Check both native HA setup and options flows, including navigation without writes."""

from unittest.mock import AsyncMock, patch

import pytest

pytest.importorskip("homeassistant")

from homeassistant import config_entries
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers.translation import async_get_translations
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.soccer_live_hub.api import TeamChoice, Unavailable
from custom_components.soccer_live_hub.catalog import competition_key
from custom_components.soccer_live_hub.const import DOMAIN
from test.backend.test_catalog import CATALOG
from test.backend.test_engine import BENFICA, CUP, PORTO, Sample

TEAM = "select_competition_for_team"


def options(result):
    selector = next(iter(result["data_schema"].schema.values()))
    return {i["value"]: i["label"] for i in selector.config["options"]}


@pytest.fixture
def client():
    sample = Sample()
    sample.catalog = AsyncMock(return_value=CATALOG)
    sample.teams = AsyncMock(return_value={"437": "FC Porto"})
    sample.search_teams = AsyncMock(return_value={"437": TeamChoice("FC Porto")})
    with (
        patch(
            "custom_components.soccer_live_hub.config_flow.Client", return_value=sample
        ),
        patch(
            "custom_components.soccer_live_hub.runtime.Client", return_value=Sample()
        ),
    ):
        yield sample


async def start(hass):
    flow = hass.config_entries.flow
    result = await flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["step_id"] == "follow"
    assert result["menu_options"] == [TEAM, "league", "manual_team"]
    return flow, result["flow_id"]


@pytest.mark.parametrize("language", ["en", "pt"])
@pytest.mark.asyncio
async def test_first_setup_guidance_is_separate_from_options(
    hass, enable_custom_integrations, client, language
):
    """Use HA's menus and success screen without introducing a welcome step."""
    hass.config.language = language
    flow, uid = await start(hass)
    await flow.async_configure(uid, {"next_step_id": TEAM})
    welcome = await flow.async_configure(uid, {"next_step_id": "follow"})
    assert welcome["menu_options"] == [TEAM, "league", "manual_team"]
    assert not hass.config_entries.async_entries(DOMAIN)
    client.catalog.assert_not_awaited()
    client.teams.assert_not_awaited()
    client.search_teams.assert_not_awaited()

    texts = await async_get_translations(hass, language, "config", [DOMAIN])
    prefix = f"component.{DOMAIN}.config"
    menu = f"{prefix}.step.{welcome['step_id']}"
    assert "Soccer Live Hub" in texts[f"{menu}.title"]
    pt = language == "pt"
    assert ("Bem-vindo" if pt else "Welcome") in texts[f"{menu}.description"]
    assert "ESPN" in texts[f"{menu}.description"]
    assert texts[f"{menu}.menu_options.{TEAM}"] == (
        "Adicionar a primeira equipa" if pt else "Add your first team"
    )
    assert texts[f"{menu}.menu_options.league"] == (
        "Seguir uma competição" if pt else "Follow a competition"
    )
    assert "ESPN" in texts[f"{menu}.menu_options.manual_team"]

    manual = await flow.async_configure(uid, {"next_step_id": "manual_team"})
    assert manual["step_id"] == "manual_team"
    client.schedule = AsyncMock(return_value={"team": {"displayName": "Benfica"}})
    result = await flow.async_configure(uid, {"manual_team_id": BENFICA["id"]})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    entry = result["result"]
    assert entry.options == {
        "teams": [dict(BENFICA, slug="", label="")],
        "leagues": [],
    }
    hint = texts[f"{prefix}.create_entry.{result.get('description') or 'default'}"]
    assert ("Adicionar cartão" if pt else "Add card") in hint
    assert "Soccer Live Hub" in hint
    await hass.async_block_till_done()

    options_flow = hass.config_entries.options
    settings = await options_flow.async_init(entry.entry_id)
    assert "manage_team" in settings["menu_options"]
    texts = await async_get_translations(hass, language, "options", [DOMAIN])
    menu = f"component.{DOMAIN}.options.step.{settings['step_id']}"
    assert texts[f"{menu}.menu_options.{TEAM}"] == ("Equipa" if pt else "Team")
    options_flow.async_abort(settings["flow_id"])
    await hass.config_entries.async_unload(entry.entry_id)


@pytest.mark.asyncio
async def test_competition_browser(hass, enable_custom_integrations, client):
    flow, uid = await start(hass)

    async def go(data):
        return await flow.async_configure(
            uid, {"next_step_id": data} if isinstance(data, str) else data
        )

    result = await go("league")
    assert result["menu_options"] == [
        "competition_search",
        "uefa",
        "ofc",
        "international",
        "all_competitions",
        "follow",
    ]
    assert set(options(await go("uefa"))) == {"por", "uefa", "back"}
    result = await go({"area": "por"})
    assert set(options(result)) == {
        competition_key("por.1"),
        competition_key(CUP),
        "back",
    }
    assert result["last_step"]
    await go({"competition_code": "back"})
    result = await go({"area": "uefa"})
    assert competition_key("uefa.champions") in options(result)
    assert competition_key("por.1") not in options(result)
    await go({"competition_code": "back"})
    await go({"area": "back"})
    result = await go("international")
    assert {competition_key("fifa.world"), competition_key("new.league")} <= options(
        result
    ).keys()
    await go({"competition_code": "back"})
    assert len(options(await go("all_competitions"))) == len(CATALOG) + 1
    await go({"competition_code": "back"})
    await go("competition_search")
    assert (await go({"query": "unknown"}))["errors"] == {"query": "no_results"}
    result = await go({"query": "Liga dos Campeoes"})
    assert set(options(result)) == {competition_key("uefa.champions"), "back"}
    client.catalog.assert_awaited_once()
    client.teams.assert_not_awaited()
    client.search_teams.assert_not_awaited()
    await go({"competition_code": "back"})
    await go({"query": "Taça de Portugal"})
    result = await go({"competition_code": competition_key(CUP)})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["result"].options == {"teams": [], "leagues": [CUP]}
    await hass.async_block_till_done()
    await hass.config_entries.async_unload(result["result"].entry_id)


@pytest.mark.asyncio
async def test_team_search_retry_and_duplicate(
    hass, enable_custom_integrations, client
):
    original = {
        "teams": [dict(PORTO, selected_competitions=[CUP])],
        "leagues": ["por.1"],
    }
    entry = MockConfigEntry(domain=DOMAIN, options=original)
    entry.add_to_hass(hass)
    flow = hass.config_entries.options
    result = await flow.async_init(entry.entry_id)
    uid = result["flow_id"]
    assert result["menu_options"] == [
        TEAM,
        "league",
        "manual_team",
        "manage_team",
        "remove",
    ]
    await flow.async_configure(uid, {"next_step_id": TEAM})
    await flow.async_configure(uid, {"next_step_id": "team_search"})
    client.search_teams.side_effect = [Unavailable, {}, {"437": TeamChoice("FC Porto")}]
    for query, error in (
        ("x", "invalid_query"),
        ("porto", "cannot_connect"),
        ("none", "no_results"),
    ):
        result = await flow.async_configure(uid, {"query": query})
        assert error in result["errors"].values()
    result = await flow.async_configure(uid, {"query": "  FC    Porto "})
    client.search_teams.assert_awaited_with("FC Porto")
    assert options(result)["437"] == "FC Porto"
    result = await flow.async_configure(uid, {"team_id": "437"})
    assert result["reason"] == "already_configured"
    assert entry.options == original
    client.catalog.assert_not_awaited()
    client.teams.assert_not_awaited()


@pytest.mark.asyncio
async def test_national_team_by_region(hass, enable_custom_integrations, client):
    hass.config.language = "pt"
    flow, uid = await start(hass)
    client.teams.side_effect = [
        {"482": "Portugal"},
        {"9531": "Portugal"},
    ]
    for step in (TEAM, "national_teams", "uefa"):
        result = await flow.async_configure(uid, {"next_step_id": step})
    labels = options(result)
    assert labels.keys() == {"482", "9531", "back"}
    assert labels["482"] == "Portugal · Masculina"
    assert labels["9531"] == "Portugal · Feminina"
    result = await flow.async_configure(uid, {"team_id": "back"})
    assert result["step_id"] == "region"
    flow.async_abort(uid)


@pytest.mark.asyncio
async def test_previous_competition_to_team_route(
    hass, enable_custom_integrations, client
):
    flow, uid = await start(hass)
    for step in (TEAM, "by_competition", "uefa"):
        await flow.async_configure(uid, {"next_step_id": step})
    result = await flow.async_configure(uid, {"area": "por"})
    assert result["last_step"] is False
    client.teams.side_effect = [Unavailable, {}, {"437": "FC Porto"}]
    for error in ("cannot_connect", "no_results"):
        result = await flow.async_configure(
            uid, {"competition_code": competition_key("por.1")}
        )
        assert result["step_id"] == "competition" and result["errors"] == {
            "base": error
        }
    result = await flow.async_configure(
        uid, {"competition_code": competition_key("por.1")}
    )
    assert "437" in options(result)
    result = await flow.async_configure(uid, {"team_id": "437"})
    assert result["result"].options == {"teams": [dict(PORTO, label="")], "leagues": []}
    await hass.async_block_till_done()
    await hass.config_entries.async_unload(result["result"].entry_id)


@pytest.mark.asyncio
async def test_search_adds_team_without_resetting_manual_choices(
    hass, enable_custom_integrations, client
):
    existing = dict(PORTO, label="Dragões", selected_competitions=[CUP])
    entry = MockConfigEntry(
        domain=DOMAIN, options={"teams": [existing], "leagues": ["por.1"]}
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    flow = hass.config_entries.options
    uid = (await flow.async_init(entry.entry_id))["flow_id"]
    await flow.async_configure(uid, {"next_step_id": "league"})
    await flow.async_configure(uid, {"next_step_id": "follow"})
    await flow.async_configure(uid, {"next_step_id": TEAM})
    await flow.async_configure(uid, {"next_step_id": "team_search"})
    client.search_teams.return_value = {
        BENFICA["id"]: TeamChoice("Benfica", "Portuguese Liga")
    }
    await flow.async_configure(uid, {"query": "Benfica"})
    assert entry.options["teams"] == [existing]
    result = await flow.async_configure(uid, {"team_id": BENFICA["id"]})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert entry.options == {
        "teams": [existing, dict(BENFICA, label="", slug="")],
        "leagues": ["por.1"],
    }
    client.catalog.assert_not_awaited()
    client.teams.assert_not_awaited()
    assert await hass.config_entries.async_unload(entry.entry_id)


@pytest.mark.asyncio
async def test_empty_national_pool_offers_search_and_back(
    hass, enable_custom_integrations, client
):
    flow, uid = await start(hass)
    client.teams.return_value = {}
    for step in (TEAM, "national_teams", "ofc"):
        result = await flow.async_configure(uid, {"next_step_id": step})
    assert result["step_id"] == "team_search"
    assert result["errors"] == {"base": "no_results"}
    result = await flow.async_configure(uid, {})
    assert result["step_id"] == TEAM
    flow.async_abort(uid)
