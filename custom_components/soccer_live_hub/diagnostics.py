"""Report aggregate health and failed public ESPN feeds, without team or HA IDs."""


async def async_get_config_entry_diagnostics(hass, entry):
    coordinator = entry.runtime_data
    engine = coordinator.engine
    issues = {}
    for key in engine.protected | {
        k for k, row in engine.snapshot.items() if row.get("stale")
    }:
        kind, _, slug = key.partition(":")
        if kind in ("calendar", "table"):
            issues.setdefault(slug, []).append(kind)
    return {
        "available": coordinator.last_update_success,
        "degraded": engine.degraded,
        "competition_issues": {slug: sorted(feeds) for slug, feeds in issues.items()},
        "entities": len(engine.snapshot),
        "cached_requests": len(engine.client.cache),
        "pending_requests": len(engine.client.pending),
        "failed_requests": len(engine.client.failures),
        "interval_seconds": coordinator.update_interval.total_seconds(),
    }
