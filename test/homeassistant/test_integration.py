"""Exercise the actual HA flow, entity platform and reload in Linux CI."""

from unittest.mock import patch

import pytest

pytest.importorskip("homeassistant")  # Optional outside Linux CI

from homeassistant import config_entries
from homeassistant.data_entry_flow import FlowResultType

from custom_components.soccer_live_hub.config_flow import competition_key
from custom_components.soccer_live_hub.const import DOMAIN
from test.backend.test_engine import BENFICA, CUP, PORTO, Sample


@pytest.mark.asyncio
async def test_install_manage_and_unload(hass, enable_custom_integrations):
    sample = Sample()
    sample.teams = teams
    with (
        patch(
            "custom_components.soccer_live_hub.config_flow.Client", return_value=sample
        ),
        patch("custom_components.soccer_live_hub.runtime.Client", return_value=sample),
    ):
        flow = hass.config_entries.flow
        result = await flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        assert result["type"] is FlowResultType.MENU
        uid = result["flow_id"]
        result = await flow.async_configure(
            uid, {"next_step_id": "select_competition_for_team"}
        )
        assert result["step_id"] == "select_competition_for_team"
        result = await flow.async_configure(uid, {"next_step_id": "clubs"})
        assert result["menu_options"] == ["uefa", "select_competition_for_team"]
        result = await flow.async_configure(uid, {"next_step_id": "uefa"})
        assert result["step_id"] == "country"
        result = await flow.async_configure(uid, {"area": "por"})
        assert result["step_id"] == "team"
        result = await flow.async_configure(uid, {"team_id": "437"})
        assert result["type"] is FlowResultType.CREATE_ENTRY
        await hass.async_block_till_done()
        entry = result["result"]
        assert entry.state is config_entries.ConfigEntryState.LOADED
        assert hass.services.has_service(DOMAIN, "get_match_details")
        states = [
            s
            for s in hass.states.async_all("sensor")
            if s.attributes.get("hub_domain") == DOMAIN
        ]
        assert len(states) == 4
        assert all(list(s.attributes["hub_team_ids"]) == ["437"] for s in states)
        assert not any(s.attributes["hub_degraded"] for s in states)
        assert (
            hass.states.get("sensor.soccer_live_hub_fc_porto_team").attributes[
                "team_id"
            ]
            == "437"
        )
        assert (
            len([s for s in states if s.attributes["sensor_type"] == "standings"]) == 1
        )
        options = hass.config_entries.options
        result = await options.async_init(entry.entry_id)
        uid = result["flow_id"]
        result = await options.async_configure(uid, {"next_step_id": "manage_team"})
        assert result["step_id"] == "team_competitions"
        assert result["description_placeholders"] == {
            "team": "FC Porto",
            "count": "2",
            "total": "2",
            "matches": "2",
            "sensors": "4",
        }
        result = await options.async_configure(uid, {"automatic": False})
        assert result["errors"] == {"competitions": "select_competition"}
        assert "selected_competitions" not in entry.options["teams"][0]
        result = await options.async_configure(
            uid, {"automatic": False, "competitions": [competition_key(CUP)]}
        )
        assert result["type"] is FlowResultType.CREATE_ENTRY
        await hass.async_block_till_done()
        assert entry.options["teams"][0]["selected_competitions"] == [CUP]
        assert set(entry.runtime_data.data) == {"team:437", "calendar:" + CUP}
        assert (
            len(
                [
                    s
                    for s in hass.states.async_all("sensor")
                    if s.attributes.get("hub_domain") == DOMAIN
                ]
            )
            == 2
        )
        result = await options.async_init(entry.entry_id)
        uid = result["flow_id"]
        result = await options.async_configure(uid, {"next_step_id": "manage_team"})
        assert result["description_placeholders"]["count"] == "1"
        assert result["description_placeholders"]["total"] == "2"
        await options.async_configure(uid, {"automatic": True})
        await hass.async_block_till_done()
        assert "selected_competitions" not in entry.options["teams"][0]
        assert len(entry.runtime_data.data) == 4
        result = await options.async_init(entry.entry_id)
        uid = result["flow_id"]
        await options.async_configure(uid, {"next_step_id": "remove"})
        await options.async_configure(uid, {"selection": "team:437"})
        await hass.async_block_till_done()
        assert not entry.options["teams"]
        assert not [
            s
            for s in hass.states.async_all("sensor")
            if s.attributes.get("hub_domain") == DOMAIN
        ]
        assert await hass.config_entries.async_unload(entry.entry_id)
        assert not hass.services.has_service(DOMAIN, "get_match_details")


@pytest.mark.asyncio
async def test_manage_one_of_two_teams(hass, enable_custom_integrations):
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    sample = Sample()
    entry = MockConfigEntry(
        domain=DOMAIN,
        options={"teams": [PORTO, BENFICA], "leagues": ["por.1"]},
    )
    entry.add_to_hass(hass)
    with patch("custom_components.soccer_live_hub.runtime.Client", return_value=sample):
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        options = hass.config_entries.options
        uid = (await options.async_init(entry.entry_id))["flow_id"]
        result = await options.async_configure(uid, {"next_step_id": "manage_team"})
        assert result["step_id"] == "manage_team"
        result = await options.async_configure(uid, {"team_id": "437"})
        assert result["description_placeholders"]["team"] == "FC Porto"
        result = await options.async_configure(
            uid, {"automatic": True, "competitions": [competition_key(CUP)]}
        )
        assert result["errors"] == {"automatic": "disable_automatic"}
        await options.async_configure(
            uid, {"automatic": False, "competitions": [competition_key(CUP)]}
        )
        await hass.async_block_till_done()
        assert entry.options["teams"][1] == BENFICA
        assert entry.options["leagues"] == ["por.1"]
        data = entry.runtime_data.data
        assert "table:por.1" in data
        assert len(data["team:437"]["competitions"]) == 1
        assert len(data["team:1929"]["competitions"]) == 2
        assert await hass.config_entries.async_unload(entry.entry_id)


async def teams(slug):
    return {"437": "FC Porto"}
