"""Install the packaged card against Home Assistant's actual resource collections."""

from unittest.mock import patch

import pytest

pytest.importorskip("homeassistant")

from homeassistant.components import frontend
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.loader import async_get_integration
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry

# Select HA's client regardless of pytest plugin order. The generic aiohttp
# fixture freezes routes on connect, unlike the running Home Assistant server.
from pytest_homeassistant_custom_component.plugins import aiohttp_client as aiohttp_client

from custom_components.soccer_live_hub.const import DOMAIN
from test.backend.test_engine import PORTO, Sample

PATH = "/soccer_live_hub/soccer-live-hub.bundle.js"


@pytest.fixture
async def hub(hass, enable_custom_integrations):
    assert await async_setup_component(hass, "frontend", {})
    entry = MockConfigEntry(domain=DOMAIN, options={"teams": [PORTO], "leagues": []})
    entry.add_to_hass(hass)
    with patch(
        "custom_components.soccer_live_hub.runtime.Client", return_value=Sample()
    ):
        yield entry


def extra_modules(hass):
    return [
        url for url in hass.data[frontend.DATA_EXTRA_MODULE_URL].urls if PATH in url
    ]


@pytest.mark.asyncio
async def test_first_install_reload_upgrade_and_remove(hass, hub, hass_client):
    resources = hass.data[LOVELACE_DATA].resources
    version = (await async_get_integration(hass, DOMAIN)).version
    url = f"{PATH}?v={version}"
    assert await hass.config_entries.async_setup(hub.entry_id)
    assert not extra_modules(hass)
    (item,) = resources.async_items()
    assert item == {"id": item["id"], "type": "module", "url": url}

    client = await hass_client()
    response = await client.get(url)
    assert response.status == 200
    assert response.content_type in ("text/javascript", "application/javascript")
    assert f"v{version} Loaded successfully" in await response.text()

    await resources.async_update_item(item["id"], {"url": PATH + "?v=5.1.0"})
    assert await hass.config_entries.async_reload(hub.entry_id)
    assert await hass.config_entries.async_reload(hub.entry_id)
    assert resources.async_items() == [item]
    assert not extra_modules(hass)
    await hass.config_entries.async_remove(hub.entry_id)
    assert not resources.async_items()


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", ["", "?v=manual#card"])
async def test_preserve_manual_module_even_before_lazy_load(
    hass, hub, hass_storage, suffix
):
    manual = {"id": "manual", "type": "module", "url": PATH + suffix}
    other = {"id": "other", "type": "module", "url": "/other" + PATH}
    resources = hass.data[LOVELACE_DATA].resources
    hass_storage["lovelace_resources"] = {
        "version": 1,
        "key": "lovelace_resources",
        "data": {"items": [manual, other]},
    }
    assert not resources.loaded
    assert await hass.config_entries.async_setup(hub.entry_id)
    assert resources.async_items() == [manual, other]
    assert not extra_modules(hass)
    await hass.config_entries.async_remove(hub.entry_id)
    assert resources.async_items() == [manual, other]


@pytest.mark.asyncio
async def test_module_available_before_first_espn_response(hass, hub):
    from custom_components.soccer_live_hub.api import Unavailable

    with patch(
        "custom_components.soccer_live_hub.runtime.Engine.refresh",
        side_effect=Unavailable,
    ):
        assert not await hass.config_entries.async_setup(hub.entry_id)
    (item,) = hass.data[LOVELACE_DATA].resources.async_items()
    assert item["type"] == "module"
    assert item["url"].startswith(PATH + "?v=")
    await hass.config_entries.async_remove(hub.entry_id)
    assert not hass.data[LOVELACE_DATA].resources.async_items()


@pytest.mark.asyncio
@pytest.mark.parametrize("manual", [True, False])
async def test_yaml_uses_existing_resource_or_frontend(hass, hub, manual):
    from homeassistant.components.lovelace.resources import ResourceYAMLCollection

    data = hass.data[LOVELACE_DATA]
    original = [{"type": "module", "url": PATH}] if manual else []
    data.resource_mode = "yaml"
    data.resources = ResourceYAMLCollection(list(original))
    assert await hass.config_entries.async_setup(hub.entry_id)
    assert await hass.config_entries.async_reload(hub.entry_id)
    assert len(extra_modules(hass)) == (0 if manual else 1)
    await hass.config_entries.async_remove(hub.entry_id)
    assert data.resources.async_items() == original
    assert not extra_modules(hass)


@pytest.mark.asyncio
async def test_disable_and_preserve_user_replacement(hass, hub):
    from homeassistant.config_entries import ConfigEntryDisabler

    resources = hass.data[LOVELACE_DATA].resources
    assert await hass.config_entries.async_setup(hub.entry_id)
    assert len(resources.async_items()) == 1
    await hass.config_entries.async_set_disabled_by(
        hub.entry_id, ConfigEntryDisabler.USER
    )
    assert not resources.async_items()
    await hass.config_entries.async_set_disabled_by(hub.entry_id, None)
    (item,) = resources.async_items()
    manual = await resources.async_create_item({"url": PATH, "res_type": "module"})
    assert await hass.config_entries.async_reload(hub.entry_id)
    assert resources.async_items() == [manual]
    assert item["id"] != manual["id"]
    await hass.config_entries.async_remove(hub.entry_id)
    assert resources.async_items() == [manual]


@pytest.mark.asyncio
async def test_storage_error_keeps_card_and_sensors_available(hass, hub):
    resources = hass.data[LOVELACE_DATA].resources
    with patch.object(resources, "async_create_item", side_effect=OSError):
        assert await hass.config_entries.async_setup(hub.entry_id)
    assert len(extra_modules(hass)) == 1
    assert hass.states.get("sensor.soccer_live_hub_fc_porto_team")
    assert await hass.config_entries.async_reload(hub.entry_id)
    assert not extra_modules(hass)
    assert len(resources.async_items()) == 1
    await hass.config_entries.async_remove(hub.entry_id)


@pytest.mark.asyncio
async def test_existing_dashboard_session_sees_resource_after_install(
    hass, hub, hass_ws_client
):
    """The dashboard must be able to fetch the module when installed live."""
    ws = await hass_ws_client(hass)

    async def dashboard_resources():
        await ws.send_json_auto_id({"type": "lovelace/resources"})
        message = await ws.receive_json()
        assert message["success"]
        return message["result"]

    assert await dashboard_resources() == []
    assert await hass.config_entries.async_setup(hub.entry_id)
    (module,) = await dashboard_resources()
    assert module["type"] == "module"
    assert module["url"].startswith(PATH + "?v=")
    response = await ws.client.get(module["url"])
    assert response.status == 200
    assert "soccer-live-hub-editor" in await response.text()
    await hass.config_entries.async_remove(hub.entry_id)
    assert await dashboard_resources() == []
