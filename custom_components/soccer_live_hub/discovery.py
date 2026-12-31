"""Resolve league identities from ESPN metadata and verified event membership."""

import asyncio
import re
import unicodedata
from weakref import ref

from .api import CachedFeed, Unavailable, valid_slug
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
        target = normalized(str(value))
        hits = [
            key
            for key, row in catalog.items()
            if normalized(str(row.get(field) or "")) == target
        ]
        if len(hits) == 1:
            return hits[0]
    return None


async def discover(client, team, catalog, ttl, *, profile=None):
    team_id = team["id"]
    past, future = await asyncio.gather(
        *(client.schedule(team_id, flag, ttl) for flag in (False, True))
    )
    origin = team.get("slug", "")
    # Both schedules already contain the ESPN team. Reuse it even on cache hits.
    if profile is not None:
        for feed in (past, future):
            source = feed.get("team") or {}
            if isinstance(source, dict) and str(source.get("id")) == team_id:
                profile.update({k: v for k, v in source.items() if v})
    # Always consult both TTLs. A replacement of either feed, a new catalogue
    # or a different selection invalidates the pair. Do not retain evicted feeds.
    cacheable = isinstance(past, CachedFeed) and isinstance(future, CachedFeed)
    if cacheable and past.parsed:
        other, source, selection, leagues, matches = past.parsed
        if other() is future and source is catalog and selection == origin:
            # Reconciliation can add or replace entries in both dictionaries.
            return leagues.copy(), matches.copy()
    events = {str(e["id"]): e for e in future["events"] + past["events"] if e.get("id")}
    resolved = {key: identify(event, catalog) for key, event in events.items()}
    unknown = {key for key, slug in resolved.items() if not slug}
    # Discovery that needs secondary lookups must retry independently.
    if unknown:
        cacheable = False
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
        by_date = {}
        for key in sorted(unknown):
            date = events[key].get("date", "")[:10].replace("-", "")
            by_date.setdefault(date, set()).add(key)
        for date, pending in by_date.items():
            if len(date) != 8 or not date.isdigit() or pending.isdisjoint(unknown):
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
                if pending.isdisjoint(unknown):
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
    if origin:
        leagues.setdefault(
            origin, catalog.get(origin, {"slug": origin, "name": origin})
        )
    if cacheable:
        past.parsed = (ref(future), catalog, origin, leagues.copy(), matches.copy())
    return leagues, matches
