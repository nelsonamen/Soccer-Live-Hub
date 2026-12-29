"""ESPN competition → team selection, shared by setup and options."""

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    BooleanSelector,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .api import Client, Unavailable
from .const import DOMAIN, NAME
from .discovery import discover


def competition_key(slug):
    """HA translation keys cannot contain dots. Escape underscores separately."""
    return slug.replace("_", "_us").replace(".", "_dot_")


def team_counts(snapshot, key):
    """Count the current team's games and sensors without loading extra feeds."""
    if key not in snapshot:
        return {"matches": "—", "sensors": "—"}
    team = snapshot[key]
    matches = {
        game["event_id"]
        for field in ("previous_matches", "matches")
        for game in team[field]
    }
    shared = sum(
        kind + item["slug"] in snapshot
        for item in team["competitions"]
        for kind in ("calendar:", "table:")
    )
    return {"matches": str(len(matches)), "sensors": str(1 + shared)}


def select(values, *, competitions=False):
    config = SelectSelectorConfig(
        mode=SelectSelectorMode.DROPDOWN,
        options=[
            {"value": key, "label": name}
            for key, name in sorted(values.items(), key=lambda pair: pair[1].casefold())
        ],
    )
    if competitions:
        config.update(
            mode=SelectSelectorMode.LIST, multiple=True, translation_key="competition"
        )
    return SelectSelector(config)


class Selection:
    slug = ""
    client = None

    def begin(self, options):
        self.teams = list(options.get("teams", []))
        self.leagues = list(options.get("leagues", []))
        self.client = Client(async_get_clientsession(self.hass))
        choices = ["select_competition_for_team", "league", "manual_team"]
        if self.teams:
            choices.append("manage_team")
        if self.teams or self.leagues:
            choices.append("remove")
        return self.async_show_menu(step_id="follow", menu_options=choices)

    async def async_step_follow(self, user_input=None):
        return self.begin({"teams": self.teams, "leagues": self.leagues})

    async def async_step_select_competition_for_team(self, user_input=None):
        return await self.competition(user_input, True)

    async def async_step_league(self, user_input=None):
        return await self.competition(user_input, False)

    async def competition(self, user_input, selecting_team):
        try:
            catalog = await self.client.catalog()
        except Unavailable:
            return self.async_abort(reason="cannot_connect")
        if not catalog:
            return self.async_abort(reason="no_results")
        if user_input:
            self.slug = user_input["competition_code"]
            if self.slug not in catalog:
                return self.async_abort(reason="no_results")
            if selecting_team:
                return await self.async_step_team()
            if self.slug in self.leagues:
                return self.async_abort(reason="already_configured")
            self.leagues.append(self.slug)
            return self.finish()
        return self.async_show_form(
            step_id="select_competition_for_team" if selecting_team else "league",
            data_schema=vol.Schema(
                {
                    vol.Required("competition_code"): select(
                        {k: v["name"] for k, v in catalog.items()}
                    )
                }
            ),
        )

    async def async_step_team(self, user_input=None):
        try:
            teams = await self.client.teams(self.slug)
        except Unavailable:
            return self.async_abort(reason="cannot_connect")
        if not teams:
            return self.async_abort(reason="no_results")
        if user_input:
            key = user_input["team_id"]
            if key not in teams:
                return self.async_abort(reason="no_results")
            return self.add_team(key, teams[key], self.slug)
        return self.async_show_form(
            step_id="team",
            data_schema=vol.Schema({vol.Required("team_id"): select(teams)}),
        )

    async def async_step_manual_team(self, user_input=None):
        errors = {}
        if user_input:
            key = user_input["manual_team_id"].strip()
            if key.isascii() and key.isdigit() and len(key) <= 12:
                try:
                    team = (await self.client.schedule(key, False, 86400))["team"]
                    return self.add_team(
                        key,
                        team.get("displayName") or key,
                        "",
                        user_input.get("name", "").strip(),
                    )
                except Unavailable:
                    errors["base"] = "cannot_connect"
            else:
                errors["manual_team_id"] = "invalid_id"
        return self.async_show_form(
            step_id="manual_team",
            errors=errors,
            data_schema=vol.Schema(
                {vol.Required("manual_team_id"): str, vol.Optional("name"): str}
            ),
        )

    def add_team(self, key, name, slug, label=""):
        if any(t["id"] == key for t in self.teams):
            return self.async_abort(reason="already_configured")
        self.teams.append({"id": key, "name": name, "slug": slug, "label": label})
        return self.finish()

    async def async_step_remove(self, user_input=None):
        if user_input:
            key = user_input["selection"]
            self.teams = [t for t in self.teams if "team:" + t["id"] != key]
            self.leagues = [s for s in self.leagues if "league:" + s != key]
            return self.finish()
        values = {"team:" + t["id"]: t.get("label") or t["name"] for t in self.teams}
        values.update({"league:" + slug: slug for slug in self.leagues})
        return self.async_show_form(
            step_id="remove",
            data_schema=vol.Schema({vol.Required("selection"): select(values)}),
        )


class HubConfigFlow(Selection, config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        return self.begin({})

    def finish(self):
        return self.async_create_entry(
            title=NAME, data={}, options={"teams": self.teams, "leagues": self.leagues}
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return HubOptionsFlow()


class HubOptionsFlow(Selection, config_entries.OptionsFlowWithReload):
    async def async_step_init(self, user_input=None):
        return self.begin(self.config_entry.options)

    async def async_step_manage_team(self, user_input=None):
        labels = {t["id"]: t.get("label") or t["name"] for t in self.teams}
        if not user_input and len(labels) > 1:
            return self.async_show_form(
                step_id="manage_team",
                data_schema=vol.Schema({vol.Required("team_id"): select(labels)}),
            )
        team_id = user_input["team_id"] if user_input else self.teams[0]["id"]
        if team_id not in labels:
            return self.async_abort(reason="no_results")
        self.team = next(t for t in self.teams if t["id"] == team_id)
        key = "team:" + team_id
        runtime = getattr(self.config_entry, "runtime_data", None)
        engine = runtime.engine if runtime else None
        names = engine.available_competitions.get(key) if engine else None
        catalog = engine.catalog if engine else {}
        selected = self.team.get("selected_competitions", [])
        if names is None:
            # An unloaded entry has no snapshot. Reuse the coordinator's
            # request cache if only this team's initial discovery failed.
            client = engine.client if engine else self.client
            try:
                catalog = catalog or await client.catalog()
                found, _ = await discover(client, self.team, catalog, 10800)
                names = {s: info.get("name") or s for s, info in found.items()}
            except Unavailable:
                if not selected:
                    return self.async_abort(reason="cannot_connect")
                names = {}
        names = dict(names)
        # A saved choice survives a gap in ESPN's schedule between editions.
        for slug in selected:
            names.setdefault(slug, catalog.get(slug, {}).get("name") or slug)
        if not names:
            return self.async_abort(reason="no_results")
        self.slugs = {competition_key(s): s for s in names}
        self.competitions = {k: names[s] for k, s in self.slugs.items()}
        self.summary = {
            "team": labels[team_id],
            "count": str(len(selected or self.competitions)),
            "total": str(len(self.competitions)),
            **team_counts(engine.snapshot if engine else {}, key),
        }
        return await self.async_step_team_competitions()

    async def async_step_team_competitions(self, user_input=None):
        selected = self.team.get("selected_competitions")
        automatic = not selected
        checked = (
            [competition_key(s) for s in selected]
            if selected
            else list(self.competitions)
        )
        errors = {}
        if user_input is not None:
            automatic = user_input["automatic"]
            checked = list(dict.fromkeys(user_input.get("competitions", [])))
            if not automatic and (not checked or set(checked).difference(self.slugs)):
                errors["competitions"] = "select_competition"
            elif (
                automatic
                and not selected
                and checked
                and set(checked) != set(self.competitions)
            ):
                errors["automatic"] = "disable_automatic"
            else:
                # Never mutate a config entry (including its nested team dicts)
                # before HA has accepted the options and scheduled a reload.
                updated = dict(self.team)
                if automatic:
                    updated.pop("selected_competitions", None)
                else:
                    updated["selected_competitions"] = [self.slugs[k] for k in checked]
                self.teams[self.teams.index(self.team)] = updated
                return self.finish()
        return self.async_show_form(
            step_id="team_competitions",
            description_placeholders=self.summary,
            errors=errors,
            data_schema=vol.Schema(
                {
                    vol.Required("automatic", default=automatic): BooleanSelector(),
                    vol.Optional(
                        "competitions", description={"suggested_value": checked}
                    ): select(self.competitions, competitions=True),
                }
            ),
        )

    def finish(self):
        return self.async_create_entry(
            title="", data={"teams": self.teams, "leagues": self.leagues}
        )
