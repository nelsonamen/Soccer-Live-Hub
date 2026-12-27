"""Report only aggregate health information, without selections or payloads."""


async def async_get_config_entry_diagnostics(hass, entry):
    coordinator = entry.runtime_data
    engine = coordinator.engine
    return {
        "available": coordinator.last_update_success,
        "degraded": engine.degraded,
        "entities": len(engine.snapshot),
        "cached_requests": len(engine.client.cache),
        "pending_requests": len(engine.client.pending),
        "failed_requests": len(engine.client.failures),
        "interval_seconds": coordinator.update_interval.total_seconds(),
    }
