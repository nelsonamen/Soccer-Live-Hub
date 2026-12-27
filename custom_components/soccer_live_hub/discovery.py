"""Resolve league identities from ESPN metadata and verified event membership."""

import asyncio
import re
import unicodedata

from .api import Unavailable, valid_slug
from .parsers import match


def normalized(name):
    value = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode()
    return re.sub("[^a-z0-9]", "", value.lower())


def identify(event, catalog):
    comp = (event.get("competitions") or [{}])[0]
    league = {
        **(event.get("league") or {}),
        **{k: v for k, v in (comp.get("league") or {}).items() if v},
    }
    slug = league.get("slug") or event.get("league_slug")
    if valid_slug(slug):
        return slug
    for field in ("id", "alternateId", "name"):
        value = league.get(field) or event.get("league_" + field)
        if not value:
            continue
        hits = [
            key
            for key, row in catalog.items()
            if normalized(str(row.get(field) or "")) == normalized(str(value))
        ]
        if len(hits) == 1:
            return hits[0]
    return None


async def discover(client, team, catalog, ttl):
    team_id = team["id"]
    past, future = await asyncio.gather(
        *(client.schedule(team_id, flag, ttl) for flag in (False, True))
    )
    events = {str(e["id"]): e for e in future["events"] + past["events"] if e.get("id")}
    origin = team.get("slug", "")
    resolved = {key: identify(event, catalog) for key, event in events.items()}
    unknown = {key for key, slug in resolved.items() if not slug}
    if unknown:
        for key in sorted(unknown):
            try:
                summary = await client.summary("all", key, 43200)
            except Unavailable:
                continue
            resolved[key] = identify(summary["header"], catalog)
        unknown = {key for key in unknown if not resolved[key]}
    if unknown:
        # Never assign a cup just because a club shares its country's prefix.
        roots = {
            s.split(".")[0] for s in [origin, *resolved.values()] if s and "." in s
        }
        candidates = [s for s in catalog if s.split(".")[0] in roots]
        for date in {events[k].get("date", "")[:10].replace("-", "") for k in unknown}:
            if len(date) != 8 or not date.isdigit():
                continue
            for slug in candidates:
                try:
                    data = await client.board(slug, date, 43200)
                except Unavailable:
                    continue
                for event in data["events"]:
                    key = str(event.get("id"))
                    if (
                        key in unknown
                        and (item := match(event, {}))
                        and team_id in (item["home_id"], item["away_id"])
                    ):
                        resolved[key] = slug
                        unknown.remove(key)
                if not unknown:
                    break
    matches = {}
    leagues = {}
    for key, event in events.items():
        slug = resolved[key]
        league = {
            **catalog.get(slug, {}),
            **(event.get("league") or {}),
            "slug": slug or "",
        }
        item = match(event, league)
        if item and team_id in (item["home_id"], item["away_id"]):
            matches[key] = item
            if slug:
                leagues[slug] = league
    # The initial competition is useful even before fixtures have been drawn.
    if origin and (not leagues or not past["events"]):
        leagues[origin] = catalog.get(origin, {"slug": origin, "name": origin})
    return leagues, matches
