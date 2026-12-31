"""One entity per team, competition schedule or standings table."""

from typing import ClassVar

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import slugify

from .const import DETAIL, DOMAIN


async def async_setup_entry(hass, entry, async_add_entities):
    coordinator = entry.runtime_data
    registry = er.async_get(hass)
    known = set()

    @callback
    def reconcile():
        if not coordinator.last_update_success:
            return
        keys = set(coordinator.data)
        for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
            if entity.unique_id not in keys and coordinator.engine.can_remove(
                entity.unique_id
            ):
                registry.async_remove(entity.entity_id)
                known.discard(entity.unique_id)
        if added := keys - known:
            known.update(added)
            async_add_entities(HubSensor(coordinator, key) for key in sorted(added))

    entry.async_on_unload(coordinator.async_add_listener(reconcile))
    reconcile()


class HubSensor(CoordinatorEntity, SensorEntity):
    _attr_has_entity_name = True
    _attr_icon = "mdi:soccer"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options: ClassVar[list[str]] = [
        "pre",
        "in",
        "post",
        "ready",
        "empty",
        "stale",
    ]
    _unrecorded_attributes = frozenset(
        {
            "matches",
            "previous_matches",
            "upcoming_matches",
            "standings_groups",
            "hub_team_ids",
        }
    )

    def __init__(self, coordinator, key):
        super().__init__(coordinator, context=key)
        self._attr_unique_id = key
        kind, identifier = key.split(":", 1)
        self._attr_translation_key = kind
        attrs = coordinator.data[key]
        self._attr_translation_placeholders = {
            "name": attrs.get("team_label")
            or attrs.get("team_name")
            or attrs["league_name"]
        }
        if kind == "team":
            identifier = slugify(attrs["team_name"]) or identifier
        self._object_id = f"{DOMAIN}_{identifier.replace('.', '_')}_{kind}"

    @property
    def suggested_object_id(self):
        return self._object_id

    @property
    def available(self):
        return super().available and self.unique_id in self.coordinator.data

    @property
    def native_value(self):
        data = self.coordinator.data.get(self.unique_id, {})
        if data.get("stale"):
            return "stale"
        if data.get("standings_groups"):
            return "ready"
        matches = data.get("matches", [])
        for state in ("in", "pre", "post"):
            if any(m["state"] == state for m in matches):
                return state
        return "empty"

    @property
    def extra_state_attributes(self):
        attrs = self.coordinator.data.get(self.unique_id, {})
        entry = self.coordinator.config_entry
        return {
            **attrs,
            "hub_domain": DOMAIN,
            "config_entry_id": entry.entry_id,
            # Distinguish a missing feed from a team removed in Configure.
            "hub_team_ids": [t["id"] for t in entry.options.get("teams", [])],
            "hub_degraded": self.coordinator.engine.degraded,
            "followed": attrs.get("league_slug") in entry.options.get("leagues", []),
            "detail_service": f"{DOMAIN}.{DETAIL}",
        }
