"""One shared snapshot per Home Assistant installation, with per-source polling."""

import asyncio
from datetime import UTC, datetime

from .api import TABLE, Unavailable
from .discovery import discover
from .parsers import details, logo, match, standings


def interval(matches, now):
    delay = 10800
    for item in matches:
        start = datetime.fromisoformat(item["date_iso"])
        seconds = (start - now).total_seconds()
        if item["state"] == "in" and seconds > -21600:
            delay = min(delay, 60 if "HALF" in str(item.get("status")) else 25)
        elif item["state"] == "pre" and seconds > -14400:
            delay = min(
                delay,
                60
                if seconds <= 600
                else 300
                if seconds <= 3600
                else 900
                if seconds <= 86400
                else max(60, seconds - 86400),
            )
    return int(delay)


def season_events(boards, season):
    year = season.get("year")
    start, end = season.get("startDate"), season.get("endDate")
    for board in boards:
        for event in board["events"]:
            edition = (event.get("season") or {}).get("year")
            if year and edition:
                if str(year) != str(edition):
                    continue
            elif not (start and end and start <= event.get("date", "") < end):
                continue
            yield event


async def competition(client, slug, meta, ttl, previous):
    current = await client.board(slug, ttl=ttl)
    league = current["leagues"][0]
    season = league.get("season") or current.get("season") or {}
    year = season.get("year")
    if not year:
        raise Unavailable
    try:
        start = int((season.get("startDate") or str(year))[:4])
        end = int((season.get("endDate") or str(year))[:4])
    except (TypeError, ValueError) as exc:
        raise Unavailable from exc
    years = range(start, min(end, start + 1) + 1)
    # Standings and current scores remain useful during an archive failure.
    incomplete = False
    try:
        boards = await asyncio.gather(*(client.board(slug, str(y)) for y in years))
    except Unavailable:
        boards = []
        incomplete = True
    common = {
        "competition_code": slug,
        "league_slug": slug,
        "league_name": league.get("name") or meta.get("name", slug),
        "season_year": year,
        "season_id": year,
        "season_start": season.get("startDate"),
        "season_end": season.get("endDate"),
        "league_logo": logo(league),
        "league_abbrev": league.get("abbreviation"),
    }
    events = {
        m["event_id"]: m
        for event in season_events([*boards, current], season)
        if (m := match(event, {**league, "slug": slug}))
    }
    for old in previous.get("matches", []):
        key = old["event_id"]
        if incomplete and old.get("season_year") == year:
            events.setdefault(key, old)
        if (
            old.get("season_year") == year
            and old["state"] == "post"
            and key in events
            and events[key]["state"] != "post"
        ):
            events[key] = old
    calendar = {
        **common,
        "sensor_type": "match_day",
        "matches": sorted(events.values(), key=lambda x: x["date_iso"]),
    }
    if incomplete:
        calendar["stale"] = True
    result = {"calendar:" + slug: calendar}
    phase = (meta.get("season") or {}).get("type")
    no_table = isinstance(phase, dict) and phase.get("hasStandings") is False
    # hasStandings describes the current stage. Group tables can remain
    # available after a tournament advances into the knockout rounds.
    table_ttl = 21600 if no_table else max(90, min(10800, ttl))
    try:
        data = await client.get(
            TABLE + slug + "/standings", table_ttl
        )
        table_season = data.get("season") or {}
        if isinstance(table_season, dict) and str(
            table_season.get("year", year)
        ) != str(year):
            raise Unavailable
        groups = standings(data)
        if groups:
            result["table:" + slug] = {
                **common,
                "sensor_type": "standings",
                "standings_groups": groups,
            }
    except Unavailable:
        calendar["table_error"] = True
    return result


class Engine:
    def __init__(self, client):
        self.client = client
        self.associations = {}
        self.snapshot = {}
        self.expiry = {}
        self.delays = {}
        self.degraded = False

    async def _calendar(self, slug, meta, now):
        key = "calendar:" + slug
        if key in self.snapshot and self.expiry.get(key, 0) > now.timestamp():
            return {
                k: self.snapshot[k]
                for k in (key, "table:" + slug)
                if k in self.snapshot
            }
        result = await competition(
            self.client,
            slug,
            meta,
            self.delays.get(key, 10800),
            self.snapshot.get(key, {}),
        )
        delay = interval(result[key]["matches"], now)
        self.expiry[key] = now.timestamp() + (
            min(delay, 300)
            if result[key].get("table_error") or result[key].get("stale")
            else delay
        )
        return result

    async def refresh(self, settings, now=None):
        now = now or datetime.now(UTC)
        if not settings.get("teams") and not settings.get("leagues"):
            self.associations.clear()
            self.snapshot = {}
            self.degraded = False
            return {}, 10800
        catalog = await self.client.catalog()
        if not catalog:
            raise Unavailable
        selected = settings.get("leagues", [])
        leagues = {s: catalog.get(s, {"slug": s, "name": s}) for s in selected}
        teams = settings.get("teams", [])
        results = await asyncio.gather(
            *(
                discover(
                    self.client, t, catalog, self.delays.get("team:" + t["id"], 10800)
                )
                for t in teams
            ),
            return_exceptions=True,
        )
        stale = set()
        for team, result in zip(teams, results):
            key = "team:" + team["id"]
            if isinstance(result, Unavailable):
                stale.add(key)
            elif isinstance(result, BaseException):
                raise result
            elif result[1] or key not in self.associations:
                self.associations[key] = result
            else:
                stale.add(key)
            if key in self.associations:
                leagues.update(self.associations[key][0])
        calendars = await asyncio.gather(
            *(self._calendar(s, meta, now) for s, meta in leagues.items()),
            return_exceptions=True,
        )
        output = {}
        for slug, result in zip(leagues, calendars):
            key = "calendar:" + slug
            table = "table:" + slug
            if isinstance(result, Unavailable):
                stale.update((key, table))
            elif isinstance(result, BaseException):
                raise result
            else:
                output.update(result)
                if (
                    table not in result
                    and self.snapshot.get(table, {}).get("season_year")
                    == result[key]["season_year"]
                ):
                    stale.add(table)
        for key in stale:
            if key in self.snapshot:
                output[key] = {**self.snapshot[key], "stale": True}
        live = {}
        used = set(selected)
        for team in teams:
            key = "team:" + team["id"]
            if key not in self.associations:
                continue
            found, items = self.associations[key]
            mixed = {}
            active = []
            for slug, info in found.items():
                calendar = output.get("calendar:" + slug, {})
                year = calendar.get("season_year")
                relevant = [
                    x
                    for x in items.values()
                    if x["league_slug"] == slug
                    and (
                        not year
                        or not x.get("season_year")
                        or str(x["season_year"]) == str(year)
                    )
                ]
                participants = [
                    x
                    for x in calendar.get("matches", [])
                    if team["id"] in (x["home_id"], x["away_id"])
                ]
                if not relevant and not participants and items:
                    continue
                used.add(slug)
                active.append(
                    {
                        "slug": slug,
                        "name": info.get("name", slug),
                        "has_standings": "table:" + slug in output,
                    }
                )
                mixed.update((x["event_id"], x) for x in relevant)
                for x in participants:
                    old = mixed.get(x["event_id"], {})
                    if old.get("state") == "post" or (
                        old.get("state") == "in" and x["state"] == "pre"
                    ):
                        continue
                    mixed[x["event_id"]] = {**old, **x}
            mixed.update((k, v) for k, v in items.items() if not v["league_slug"])
            ordered = sorted(mixed.values(), key=lambda x: x["date_iso"])
            for i, m in enumerate(ordered):
                if m["state"] == "pre":
                    table = output.get("table:" + m["league_slug"], {})
                    enriched = dict(m)
                    for side in ("home", "away"):
                        rows = [
                            r
                            for g in table.get("standings_groups", [])
                            for r in g["standings"]
                            if r["team_id"] == m[side + "_id"]
                        ]
                        if len(rows) == 1:
                            for field in ("rank", "points"):
                                enriched[side + "_" + field] = rows[0][field]
                    ordered[i] = enriched
                if m["state"] != "in" or key in stale:
                    continue
                event = m["event_id"]
                if event not in live:
                    try:
                        summary = await self.client.summary(
                            m["league_slug"] or "all", event, 25
                        )
                        live[event] = details(summary)
                    except Unavailable:
                        live[event] = {}
            ordered = [
                {**m, **live[m["event_id"]]} if m["event_id"] in live else m
                for m in ordered
            ]
            previous = [m for m in reversed(ordered) if m["state"] == "post"]
            upcoming = [m for m in ordered if m["state"] != "post"]
            output[key] = {
                "sensor_type": "team_matches_mixed",
                "team_id": team["id"],
                "team_name": team["name"],
                "team_label": team.get("label") or team["name"],
                "team_logo": next(
                    (
                        m.get(side + "_logo")
                        for m in ordered
                        for side in ("home", "away")
                        if m[side + "_id"] == team["id"] and m.get(side + "_logo")
                    ),
                    "",
                ),
                "competition_code": team.get("slug", ""),
                "competitions": active,
                "stale": key in stale,
                "matches": upcoming or previous[:1],
                "previous_matches": previous,
                "upcoming_matches": upcoming[1:],
            }
        output = {
            key: data
            for key, data in output.items()
            if key.startswith("team:") or data["league_slug"] in used
        }
        if not output and (teams or selected):
            raise Unavailable
        self.delays = {
            k: interval(v["matches"], now) for k, v in output.items() if "matches" in v
        }
        for key in stale:
            if key in output:
                output[key]["sync_status"] = "provider_unavailable"
        self.degraded = bool(stale) or any(
            row.get("stale") or row.get("table_error") for row in output.values()
        )
        self.snapshot = output
        pending = [
            max(1, int(ts - now.timestamp()))
            for key, ts in self.expiry.items()
            if key in output and ts > now.timestamp()
        ]
        return output, min([300 if stale else 10800, *self.delays.values(), *pending])
