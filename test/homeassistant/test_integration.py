"""Exercise the actual HA flow, entity platform and reload in Linux CI."""

from unittest.mock import patch

import pytest

pytest.importorskip("homeassistant")  # Optional outside Linux CI

from homeassistant import config_entries
from homeassistant.data_entry_flow import FlowResultType

from custom_components.soccer_live_hub.const import DOMAIN
from test.backend.test_engine import Sample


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
        result = await flow.async_configure(uid, {"competition_code": "por.1"})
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


async def teams(slug):
    return {"437": "FC Porto"}
