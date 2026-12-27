"""Soccer Live Hub."""


async def async_setup_entry(hass, entry):
    from homeassistant.helpers.importlib import async_import_module

    runtime = await async_import_module(hass, f"{__package__}.runtime")
    return await runtime.setup(hass, entry)


async def async_unload_entry(hass, entry):
    if not await hass.config_entries.async_unload_platforms(entry, ["sensor"]):
        return False
    await entry.runtime_data.engine.client.close()
    return True
