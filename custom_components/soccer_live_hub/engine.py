"""One shared snapshot per Home Assistant installation, with per-source polling."""

import asyncio
from collections import defaultdict
from datetime import UTC, datetime

from .api import TABLE, Unavailable, parsed_feed, valid_rows
from .discovery import discover
from .parsers import details, logo, match, standings, team_color


def interval(matches, now):
    delay = 10800
    for item in matches:
        if item["state"] not in ("in", "pre"):
            continue
        start = datetime.fromisoformat(item["date_iso"])
        seconds = (start - now).total_seconds()
        if item["state"] == "in" and seconds > -21600:
            if "HALF" not in str(item.get("status")):
                return 25
            delay = 60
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


def summary_target(snapshot, event):
    """A team and a shared calendar can cross the final whistle at different polls."""
    candidates = (
        item
        for attrs in snapshot.values()
        for field in ("matches", "previous_matches")
        for item in attrs.get(field, [])
        if item["event_id"] == event
    )
    return max(
        candidates,
        key=lambda item: (
            item["state"] == "post",
            item["state"] == "in",
            bool(item.get("league_slug")),
        ),
        default=None,
    )


def valid_table(data):
    # ESPN also returns just competition and season metadata for tournaments
    # without a table (no children or standings keys at all).
    if "children" in data:
        return valid_rows(data["children"]) and all(
            valid_table(group) for group in data["children"]
        )
    if "standings" in data:
        table = data["standings"]
        return (
            isinstance(table, dict)
            and valid_rows(table.get("entries"))
            and all(
                isinstance(entry.get("team"), dict)
                and entry["team"].get("id")
                and valid_rows(entry.get("stats"))
                for entry in table["entries"]
            )
        )
    return bool(data.get("id") and isinstance(data.get("season"), dict))


def reconcile_schedule(previous, current):
    """Keep confirmed events for missing leagues until we verify the edition."""
    prior, history = previous
    found, items = current
    returned = {item["league_slug"] for item in items.values()}
    for event_id, item in history.items():
        slug = item["league_slug"]
        if slug not in prior:
            continue
        fresh = items.get(event_id)
        if (
            fresh
            and not fresh["league_slug"]
            and all(item[side] == fresh[side] for side in ("home_id", "away_id"))
        ):
            found.setdefault(slug, prior[slug])
            items[event_id] = {
                **fresh,
                "league_slug": slug,
                "league_name": item["league_name"],
            }
        elif slug not in returned:
            found.setdefault(slug, prior[slug])
            items.setdefault(event_id, item)
    return found, items


async def competition(
    client, slug, meta, ttl, previous, reuse_archive=False, retry_years=()
):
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
    if not 1 <= start <= end <= 9999 or end - start > 10:
        raise Unavailable
    years = range(start, end + 1)
    same_edition = (
        previous.get("season_year") == year
        and previous.get("season_start") == season.get("startDate")
        and previous.get("season_end") == season.get("endDate")
    )
    # Reuse the normalized archive between live polls. Always overlay the
    # current scoreboard and re-read all years on an edition boundary.
    reuse_archive = reuse_archive and same_edition
    events = {}
    boards = []
    missing = []
    if reuse_archive:
        events = {m["event_id"]: m for m in previous["matches"]}
        years = retry_years
    if years:
        replies = await asyncio.gather(
            *(client.board(slug, str(y)) for y in years), return_exceptions=True
        )
        for requested_year, reply in zip(years, replies):
            if isinstance(reply, Unavailable):
                missing.append(requested_year)
            elif isinstance(reply, BaseException):
                raise reply
            else:
                boards.append(reply)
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
    league_info = {**league, "slug": slug}
    for event in season_events([*boards, current], season):
        if item := match(event, league_info):
            # The shared schedule carries the competition branding once.
            for field in ("league_logo", "league_abbrev"):
                if item.get(field) == common[field]:
                    item.pop(field, None)
            if not item.get("broadcasts"):
                item.pop("broadcasts", None)
            events[item["event_id"]] = item
    finished = False
    prior_matches = previous.get("matches", []) if same_edition else []
    for old in prior_matches:
        key = old["event_id"]
        if old["state"] in ("pre", "in") and events.get(key, {}).get("state") == "post":
            finished = True
        if missing:
            events.setdefault(key, old)
        if old["state"] == "post" and key in events and events[key]["state"] != "post":
            events[key] = old
    calendar = {
        **common,
        "sensor_type": "match_day",
        "matches": sorted(events.values(), key=lambda x: x["date_iso"]),
    }
    if missing:
        calendar["stale"] = True
    result = {"calendar:" + slug: calendar}
    phase = (meta.get("season") or {}).get("type")
    no_table = isinstance(phase, dict) and phase.get("hasStandings") is False
    # hasStandings describes the current stage. Group tables can remain
    # available after a tournament advances into the knockout rounds.
    table_ttl = 21600 if no_table else max(90, min(10800, ttl))
    try:
        data = await client.get(
            TABLE + slug + "/standings",
            0 if finished or previous.get("table_error") else table_ttl,
            validate=valid_table,
        )
        groups = parsed_feed(data, standings)
        table_season = data.get("season") or {}
        if (
            groups
            and isinstance(table_season, dict)
            and str(table_season.get("year", year)) != str(year)
        ):
            raise Unavailable
        if groups:
            result["table:" + slug] = {
                **common,
                "sensor_type": "standings",
                "standings_groups": groups,
            }
    except Unavailable:
        calendar["table_error"] = True
    return result, finished, reuse_archive, missing


class Engine:
    def __init__(self, client):
        self.client = client
        self.associations = {}
        self.available_competitions = {}
        self.snapshot = {}
        self.expiry = {}
        self.archive_expiry = {}
        self.missing_years = {}
        self.delays = {}
        self.degraded = False
        self.protected = set()
        self.catalog = {}
        self.live_details = {}

    def _schedule_ttl(self, team_id):
        key = "team:" + team_id
        delay = self.delays.get(key, 10800)
        if delay >= 300:
            return delay
        # A tracked live game already has a shared scoreboard and summary.
        # Poll the team's full history less often only while both agree.
        for game in self.snapshot.get(key, {}).get("matches", []):
            if game["state"] != "in":
                continue
            calendar = self.snapshot.get("calendar:" + game["league_slug"], {})
            if calendar.get("stale") or not any(
                item["event_id"] == game["event_id"] and item["state"] == "in"
                for item in calendar.get("matches", [])
            ):
                return delay
            return 300
        return delay

    async def _calendar(self, slug, meta, now):
        key = "calendar:" + slug
        if key in self.snapshot and self.expiry.get(key, 0) > now.timestamp():
            return {
                k: self.snapshot[k]
                for k in (key, "table:" + slug)
                if k in self.snapshot
            }
        result, finished, reused, missing = await competition(
            self.client,
            slug,
            meta,
            self.delays.get(key, 10800),
            self.snapshot.get(key, {}),
            self.archive_expiry.get(key, 0) > now.timestamp(),
            self.missing_years.get(key, ()),
        )
        if not reused:
            self.archive_expiry[key] = now.timestamp() + 21600
        if missing:
            self.missing_years[key] = missing
        else:
            self.missing_years.pop(key, None)
        table = "table:" + slug
        if (
            table not in result
            and self.snapshot.get(table, {}).get("season_year")
            == result[key]["season_year"]
        ):
            result[key]["table_error"] = True
        delay = interval(result[key]["matches"], now)
        if finished:
            # Recheck after ESPN has had time to publish final ranks.
            delay = min(delay, 90)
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
            self.available_competitions.clear()
            self.snapshot = {}
            self.protected.clear()
            self.expiry.clear()
            self.archive_expiry.clear()
            self.missing_years.clear()
            self.delays.clear()
            self.catalog = {}
            self.live_details.clear()
            self.degraded = False
            return {}, 10800
        catalog_stale = False
        try:
            catalog = await self.client.catalog()
            if not catalog:
                raise Unavailable
            self.catalog = catalog
        except Unavailable:
            if not self.catalog:
                raise
            catalog = self.catalog
            catalog_stale = True
        selected = settings.get("leagues", [])
        leagues = {s: catalog.get(s, {"slug": s, "name": s}) for s in selected}
        teams = settings.get("teams", [])
        team_keys = {"team:" + team["id"] for team in teams}
        self.associations = {
            k: v for k, v in self.associations.items() if k in team_keys
        }
        self.available_competitions = {
            k: v for k, v in self.available_competitions.items() if k in team_keys
        }
        profiles = {t["id"]: {} for t in teams}
        results = await asyncio.gather(
            *(
                discover(
                    self.client,
                    t,
                    catalog,
                    self._schedule_ttl(t["id"]),
                    profile=profiles[t["id"]],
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
            else:
                found, items = reconcile_schedule(
                    self.associations.get(key, ({}, {})), result
                )
                # Keep only the names for the options flow. A new qualification
                # must be selectable even if we never poll that competition.
                self.available_competitions[key] = {
                    slug: info.get("name") or slug for slug, info in found.items()
                }
                self.associations[key] = found, items
            if key in self.associations:
                found, items = self.associations[key]
                if allowed := team.get("selected_competitions"):
                    # Restrict each team before sharing calendars. A fixture
                    # without verified membership cannot pass a manual filter.
                    found = {s: found[s] for s in allowed if s in found}
                    items = {
                        k: m for k, m in items.items() if m["league_slug"] in found
                    }
                    self.associations[key] = found, items
                leagues.update(found)
        calendars = await asyncio.gather(
            *(self._calendar(s, meta, now) for s, meta in leagues.items()),
            return_exceptions=True,
        )
        output = {}
        protected = stale.copy()
        for slug, result in zip(leagues, calendars):
            key = "calendar:" + slug
            table = "table:" + slug
            if isinstance(result, Unavailable):
                stale.update((key, table))
                protected.update((key, table))
            elif isinstance(result, BaseException):
                raise result
            else:
                output.update(result)
                if result[key].get("table_error"):
                    protected.add(table)
                if (
                    table not in result
                    and self.snapshot.get(table, {}).get("season_year")
                    == result[key]["season_year"]
                ):
                    stale.add(table)
        for key in stale:
            if key in self.snapshot:
                output[key] = {**self.snapshot[key], "stale": True}
        # Index a shared competition once, even when tracking several clubs.
        fixtures = defaultdict(list)
        ranks = defaultdict(list)
        tracked = {team["id"] for team in teams}
        for slug in leagues:
            for event in output.get("calendar:" + slug, {}).get("matches", []):
                for side in ("home_id", "away_id"):
                    if event[side] in tracked:
                        fixtures[slug, event[side]].append(event)
            for group in output.get("table:" + slug, {}).get("standings_groups", []):
                for row in group["standings"]:
                    ranks[slug, row["team_id"]].append(row)
        live = {}
        requested = set()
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
                participants = fixtures[slug, team["id"]]
                if not relevant and not participants and items:
                    continue
                used.add(slug)
                active.append(
                    {
                        "slug": slug,
                        "name": info.get("name", slug),
                        "season_year": year,
                        "has_standings": "table:" + slug in output,
                    }
                )
                mixed.update((x["event_id"], x) for x in relevant)
                for x in participants:
                    old = mixed.get(x["event_id"], {})
                    if old.get("state") == "post":
                        # The team result wins every overlapping field. Share
                        # it unless the calendar actually contributes new keys.
                        if x["state"] == "post" and not x.keys() <= old.keys():
                            mixed[x["event_id"]] = {**x, **old}
                        continue
                    if old.get("state") == "in" and x["state"] == "pre":
                        continue
                    mixed[x["event_id"]] = {
                        "league_logo": calendar.get("league_logo", ""),
                        "league_abbrev": calendar.get("league_abbrev"),
                        **old,
                        **x,
                    }
            mixed.update((k, v) for k, v in items.items() if not v["league_slug"])
            active_slugs = {info["slug"] for info in active}
            self.associations[key] = (
                {s: found[s] for s in found if s in active_slugs},
                mixed,
            )
            ordered = sorted(mixed.values(), key=lambda x: x["date_iso"])
            for i, m in enumerate(ordered):
                if m["state"] == "pre":
                    enriched = dict(m)
                    for side in ("home", "away"):
                        rows = ranks[m["league_slug"], m[side + "_id"]]
                        if len(rows) == 1:
                            for field in ("rank", "points"):
                                enriched[side + "_" + field] = rows[0][field]
                    ordered[i] = enriched
                if m["state"] != "in":
                    continue
                event = m["event_id"]
                if key in stale:
                    if event in self.live_details:
                        live.setdefault(
                            event, {**self.live_details[event], "details_stale": True}
                        )
                    continue
                if event not in requested:
                    requested.add(event)
                    try:
                        summary = await self.client.summary(
                            m["league_slug"] or "all", event, 25, phase="in"
                        )
                        live[event] = details(summary)
                    except Unavailable:
                        live[event] = {
                            **self.live_details.get(event, {}),
                            "details_stale": True,
                        }
            ordered = [
                {**m, **live[m["event_id"]]} if m["event_id"] in live else m
                for m in ordered
            ]
            previous = [m for m in reversed(ordered) if m["state"] == "post"]
            upcoming = [m for m in ordered if m["state"] != "post"]
            profile = profiles[team["id"]]
            old_team = self.snapshot.get(key, {})
            name = (
                profile.get("displayName") or old_team.get("team_name") or team["name"]
            )
            crest = logo(profile)
            color = team_color(profile)
            for game in reversed(ordered):
                if crest and color:
                    break
                side = "home" if game["home_id"] == team["id"] else "away"
                if game[side + "_id"] != team["id"]:
                    continue
                crest = crest or game.get(side + "_logo")
                color = color or game.get(side + "_color")
            output[key] = {
                "sensor_type": "team_matches_mixed",
                "team_id": team["id"],
                "team_name": name,
                "team_label": team.get("label") or name,
                "team_logo": crest or old_team.get("team_logo", ""),
                "team_color": color
                or (old_team.get("team_color") if key in stale else None),
                "competition_code": team.get("slug", ""),
                "competitions": active,
                "stale": key in stale,
                "matches": upcoming or previous[:1],
                "previous_matches": previous,
                "upcoming_matches": upcoming[1:],
            }
            if allowed := team.get("selected_competitions"):
                output[key]["selected_competitions"] = list(allowed)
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
        self.live_details = live
        self.degraded = (
            catalog_stale
            or bool(stale)
            or any(item.get("details_stale") for item in live.values())
            or any(
                row.get("stale") or row.get("table_error") for row in output.values()
            )
        )
        self.protected = protected
        self.snapshot = output
        for cache in (self.expiry, self.archive_expiry, self.missing_years):
            for key in cache.keys() - output.keys():
                del cache[key]
        pending = [
            max(1, int(ts - now.timestamp()))
            for key, ts in self.expiry.items()
            if key in output and ts > now.timestamp()
        ]
        return output, min(
            [300 if self.degraded else 10800, *self.delays.values(), *pending]
        )

    def can_remove(self, key):
        """Only defer cleanup for unavailable sources and their dependencies."""
        if key in self.protected:
            return False
        return key.startswith("team:") or not any(
            k.startswith("team:") for k in self.protected
        )
