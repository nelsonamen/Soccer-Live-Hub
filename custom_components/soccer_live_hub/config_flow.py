"""ESPN team and competition selection, shared by setup and options."""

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
from homeassistant.helpers.translation import async_get_translations

from .api import Client, Unavailable
from .catalog import (
    COUNTRIES,
    REGION,
    browse_teams,
    club_pools,
    competition_key,
    find_competitions,
    group_competitions,
    national_pools,
    team_labels,
)
from .const import DOMAIN, NAME
from .discovery import discover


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


def select(values, *, competitions=False, navigation=None):
    config = SelectSelectorConfig(
        mode=SelectSelectorMode.DROPDOWN,
        options=[
            {"value": key, "label": name}
            for key, name in sorted(values.items(), key=lambda pair: pair[1].casefold())
        ],
    )
    if navigation:
        config["translation_key"] = navigation
        config["sort"] = navigation in ("area", "competition")
        config["options"].insert(0, {"value": "back", "label": "↩ Back"})
    if competitions:
        config.update(
            mode=SelectSelectorMode.LIST, multiple=True, translation_key="competition"
        )
    return SelectSelector(config)


class Selection:
    """Shared navigation for the first setup and the options dialog."""

    def begin(self, options, catalog=None):
        self.teams = list(options.get("teams", []))
        self.leagues = list(options.get("leagues", []))
        self.client = Client(async_get_clientsession(self.hass))
        self.catalog = catalog
        self.groups = None
        return self._main_menu()

    def _main_menu(self):
        choices = ["select_competition_for_team", "league", "manual_team"]
        if self.teams:
            choices.append("manage_team")
        if self.teams or self.leagues:
            choices.append("remove")
        return self.async_show_menu(step_id="follow", menu_options=choices)

    async def async_step_follow(self, user_input=None):
        return self._main_menu()

    async def async_step_select_competition_for_team(self, user_input=None):
        return self.async_show_menu(
            step_id="select_competition_for_team",
            menu_options=[
                "team_search",
                "clubs",
                "national_teams",
                "by_competition",
                "follow",
            ],
        )

    async def async_step_clubs(self, user_input=None):
        self.mode = "clubs"
        return await self.async_step_region()

    async def async_step_national_teams(self, user_input=None):
        self.mode = "national_teams"
        return await self.async_step_region()

    async def async_step_by_competition(self, user_input=None):
        self.mode = "by_competition"
        return await self.async_step_region()

    async def async_step_league(self, user_input=None):
        self.mode = "league"
        return await self.async_step_region()

    async def async_step_region(self, user_input=None):
        if not self.catalog:
            try:
                self.catalog = await self.client.catalog()
            except Unavailable:
                return self.async_abort(reason="cannot_connect")
        if not self.catalog:
            return self.async_abort(reason="no_results")
        if self.groups is None:
            self.groups = group_competitions(self.catalog)
        if self.mode == "clubs":
            choices = [
                r for r in COUNTRIES if any(c in REGION for c in self.groups.get(r, {}))
            ]
        elif self.mode == "national_teams":
            choices = [r for r in COUNTRIES if national_pools(self.catalog, r)]
        else:
            choices = ["competition_search"]
            choices += [r for r in (*COUNTRIES, "international") if r in self.groups]
            choices.append("all_competitions")
        if not choices:
            return await self._back("team_search", "no_results")
        choices.append(
            "follow" if self.mode == "league" else "select_competition_for_team"
        )
        return self.async_show_menu(step_id="region", menu_options=choices)

    # Home Assistant dispatches native menu choices to their named flow steps.
    async def async_step_uefa(self, user_input=None):
        return await self._region("uefa")

    async def async_step_conmebol(self, user_input=None):
        return await self._region("conmebol")

    async def async_step_concacaf(self, user_input=None):
        return await self._region("concacaf")

    async def async_step_caf(self, user_input=None):
        return await self._region("caf")

    async def async_step_afc(self, user_input=None):
        return await self._region("afc")

    async def async_step_ofc(self, user_input=None):
        return await self._region("ofc")

    async def async_step_international(self, user_input=None):
        return await self._region("international")

    async def _region(self, region):
        if self.mode == "national_teams":
            return await self._load_teams(
                national_pools(self.catalog, region), "region"
            )
        self.areas = {
            area: slugs
            for area, slugs in self.groups[region].items()
            if self.mode != "clubs" or area in REGION
        }
        if region == "international":
            return await self._list_competitions(self.areas[region], "region")
        return await self.async_step_area()

    async def async_step_area(self, user_input=None):
        if user_input:
            area = user_input["area"]
            if area == "back":
                return await self.async_step_region()
            sources = self.areas[area]
            if self.mode == "clubs":
                return await self._load_teams(club_pools(sources), "area")
            return await self._list_competitions(sources, "area")
        step = "country" if self.mode == "clubs" else "area"
        return self._picker(
            step, "area", {a: a.upper() for a in self.areas}, last=False
        )

    async def async_step_country(self, user_input=None):
        return await self.async_step_area(user_input)

    async def async_step_all_competitions(self, user_input=None):
        return await self._list_competitions(self.catalog, "region")

    async def async_step_competition_search(self, user_input=None):
        return await self._search("competition_search", user_input)

    async def async_step_team_search(self, user_input=None):
        return await self._search("team_search", user_input)

    async def _search(self, step, user_input):
        errors = {}
        if user_input is not None:
            query = " ".join(user_input.get("query", "").split())
            if not query:
                if step == "team_search":
                    return await self.async_step_select_competition_for_team()
                return await self.async_step_region()
            if not 2 <= len(query) <= 80:
                errors["query"] = "invalid_query"
            elif step == "team_search":
                try:
                    choices = await self.client.search_teams(query)
                except Unavailable:
                    errors["base"] = "cannot_connect"
                else:
                    if choices:
                        return await self._list_teams(choices, step)
                    errors["query"] = "no_results"
            else:
                # The catalogue is English. Always accept Portuguese aliases too,
                # even if a user's display language differs from the server's.
                strings = await async_get_translations(
                    self.hass, "pt", "selector", [DOMAIN]
                )
                prefix = f"component.{DOMAIN}.selector.competition.options."
                aliases = {
                    k.removeprefix(prefix): v
                    for k, v in strings.items()
                    if k.startswith(prefix)
                }
                matches = find_competitions(self.catalog, query, aliases)
                if matches:
                    return await self._list_competitions(matches, step)
                errors["query"] = "no_results"
        return self.async_show_form(
            step_id=step,
            data_schema=vol.Schema({vol.Optional("query"): str}),
            errors=errors,
            last_step=False,
        )

    def _picker(self, step, field, labels, *, last=True):
        return self.async_show_form(
            step_id=step,
            data_schema=vol.Schema(
                {
                    vol.Required(field): select(
                        labels, navigation="area" if field == "area" else step
                    )
                }
            ),
            last_step=last,
        )

    async def _list_competitions(self, slugs, parent):
        self.competition_parent = parent
        self.filtered = {competition_key(s): s for s in slugs}
        return await self.async_step_competition()

    async def async_step_competition(self, user_input=None):
        if user_input:
            key = user_input["competition_code"]
            if key == "back":
                return await self._back(self.competition_parent)
            slug = self.filtered[key]
            if self.mode == "by_competition":
                return await self._load_teams([slug], "competition")
            if slug in self.leagues:
                return self.async_abort(reason="already_configured")
            self.leagues.append(slug)
            return self.finish()
        names = {key: self.catalog[s]["name"] for key, s in self.filtered.items()}
        return self._picker(
            "competition", "competition_code", names, last=self.mode == "league"
        )

    async def _load_teams(self, sources, parent):
        try:
            choices = await browse_teams(
                self.client,
                self.catalog,
                sources,
                national=self.mode == "national_teams",
            )
        except Unavailable:
            return await self._back(parent, "cannot_connect")
        if not choices:
            return await self._back(parent, "no_results")
        return await self._list_teams(choices, parent)

    async def _list_teams(self, choices, parent):
        self.team_parent = parent
        self.team_choices = choices
        return await self.async_step_team()

    async def async_step_team(self, user_input=None):
        if user_input:
            key = user_input["team_id"]
            if key == "back":
                return await self._back(self.team_parent)
            choice = self.team_choices[key]
            return self.add_team(key, choice.name, choice.slug)
        categories = {}
        if any(
            choice.detail in ("men", "women") for choice in self.team_choices.values()
        ):
            locale = "pt" if self.hass.config.language.startswith("pt") else "en"
            strings = await async_get_translations(
                self.hass, locale, "selector", [DOMAIN]
            )
            prefix = f"component.{DOMAIN}.selector.team.options."
            categories = {
                key: strings.get(prefix + key, key) for key in ("men", "women")
            }
        return self._picker(
            "team", "team_id", team_labels(self.team_choices, categories)
        )

    async def _back(self, parent, error=None):
        if error and parent == "region":
            # Native menus have no error fields. Offer search instead of aborting.
            parent = "team_search"
        step = getattr(self, f"async_step_{parent}")
        result = await step()
        if error:
            result["errors"] = {"base": error}
        return result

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
        runtime = getattr(self.config_entry, "runtime_data", None)
        return self.begin(
            self.config_entry.options, runtime.engine.catalog if runtime else None
        )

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
