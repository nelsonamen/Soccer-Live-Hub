"""Serve the bundled dashboard card independently of ESPN polling."""

import logging
from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_STORAGE
from homeassistant.loader import async_get_integration

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)
_FILE = "soccer-live-hub.bundle.js"
_URL = f"/{DOMAIN}/{_FILE}"
_RESOURCE_ID = "card_resource_id"


def _is_card(url):
    """Match our local path, including manual URLs with a query or fragment."""
    return url.partition("?")[0].partition("#")[0] == _URL


async def _card_items(resources):
    # Lovelace loads the storage collection lazily. Reading async_items alone
    # during startup can hide an existing resource and create a duplicate.
    await resources.async_get_info()
    return [
        item
        for item in resources.async_items()
        if item["type"] in ("js", "module") and _is_card(item["url"])
    ]


async def _register_resource(hass, entry, url):
    """Reuse manual modules and update only the resource created by this entry."""
    data = hass.data.get(LOVELACE_DATA)
    if data is None:
        return False
    resources = data.resources
    items = await _card_items(resources)
    if data.resource_mode != MODE_STORAGE:
        return bool(items)

    owned_id = entry.data.get(_RESOURCE_ID)
    if items:
        owned = next((item for item in items if item["id"] == owned_id), None)
        if owned and len(items) > 1:
            # A manual resource was added after setup. Keep the user's choice.
            await resources.async_delete_item(owned_id)
        elif owned and owned["url"] != url:
            await resources.async_update_item(owned_id, {"url": url})
        return True

    item = await resources.async_create_item({"res_type": "module", "url": url})
    hass.config_entries.async_update_entry(
        entry, data={**entry.data, _RESOURCE_ID: item["id"]}
    )
    return True


async def async_setup_card(hass, entry):
    """Register one HTTP route and a single module, even across option reloads."""
    if DOMAIN not in hass.data:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(_URL, str(Path(__file__).parent / "www" / _FILE), False)]
        )
        hass.data[DOMAIN] = True

    if any(_is_card(url) for url in hass.data[frontend.DATA_EXTRA_MODULE_URL].urls):
        return
    version = (await async_get_integration(hass, DOMAIN)).version
    url = f"{_URL}?v={version}"
    try:
        if await _register_resource(hass, entry, url):
            return
    except Exception:  # Dashboard storage errors must not block the sensors.
        _LOGGER.warning(
            "Cannot register the Lovelace resource, using the frontend", exc_info=True
        )

    # YAML resources are read-only. Keep the frontend fallback for these users.
    frontend.add_extra_js_url(hass, url)
    entry.async_on_unload(lambda: frontend.remove_extra_js_url(hass, url))


async def async_remove_card(hass, entry):
    """Leave user resources alone, even if an old ID now points elsewhere."""
    owned_id = entry.data.get(_RESOURCE_ID)
    data = hass.data.get(LOVELACE_DATA)
    if not owned_id or data is None or data.resource_mode != MODE_STORAGE:
        return
    items = await _card_items(data.resources)
    if any(item["id"] == owned_id for item in items):
        await data.resources.async_delete_item(owned_id)
