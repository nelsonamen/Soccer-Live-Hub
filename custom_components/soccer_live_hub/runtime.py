"""Home Assistant lifecycle, polling and on-demand details."""

import logging
from datetime import timedelta
from pathlib import Path

import voluptuous as vol
from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.loader import async_get_integration

from .api import Client, Unavailable
from .const import DETAIL, DOMAIN
from .engine import Engine
from .parsers import details

_LOGGER = logging.getLogger(__name__)
FILE = "soccer-live-hub.bundle.js"
URL = f"/{DOMAIN}/{FILE}"


class Coordinator(DataUpdateCoordinator):
    def __init__(self, hass, entry):
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            config_entry=entry,
            update_interval=timedelta(minutes=5),
            always_update=False,
        )
        self.engine = Engine(Client(async_get_clientsession(hass)))

    async def _async_update_data(self):
        try:
            snapshot, seconds = await self.engine.refresh(self.config_entry.options)
        except Unavailable as exc:
            self.update_interval = timedelta(minutes=5)
            raise UpdateFailed("ESPN unavailable") from exc
        self.update_interval = timedelta(seconds=seconds)
        return snapshot

    async def get_details(self, call):
        event = call.data["match_id"]
        for attrs in self.data.values():
            for field in ("matches", "previous_matches"):
                for item in attrs.get(field, []):
                    if item["event_id"] == event:
                        try:
                            result = await self.engine.client.summary(
                                item.get("league_slug") or "all",
                                event,
                                21600 if item["state"] == "post" else 25,
                            )
                        except Unavailable as exc:
                            raise HomeAssistantError(
                                translation_domain=DOMAIN,
                                translation_key="cannot_connect",
                            ) from exc
                        return {"match": details(result)}
        raise HomeAssistantError(
            translation_domain=DOMAIN, translation_key="unknown_match"
        )


async def setup(hass, entry):
    coordinator = Coordinator(hass, entry)
    entry.runtime_data = coordinator
    await coordinator.async_config_entry_first_refresh()
    if DOMAIN not in hass.data:
        await hass.http.async_register_static_paths(
            [StaticPathConfig(URL, str(Path(__file__).parent / "www" / FILE), False)]
        )
        hass.data[DOMAIN] = True
    version = (await async_get_integration(hass, DOMAIN)).version
    resource = f"{URL}?v={version}"
    frontend.add_extra_js_url(hass, resource)
    entry.async_on_unload(lambda: frontend.remove_extra_js_url(hass, resource))
    hass.services.async_register(
        DOMAIN,
        DETAIL,
        coordinator.get_details,
        schema=vol.Schema(
            {vol.Required("match_id"): vol.All(str, vol.Match(r"^[0-9]+$"))}
        ),
        supports_response=SupportsResponse.ONLY,
    )
    entry.async_on_unload(lambda: hass.services.async_remove(DOMAIN, DETAIL))
    await hass.config_entries.async_forward_entry_setups(entry, ["sensor"])
    return True
