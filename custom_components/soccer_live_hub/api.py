"""Read-only ESPN transport. Never follow URLs supplied in event payloads."""

import asyncio
import re
from collections import OrderedDict
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from time import monotonic

from aiohttp import ClientError

SITE = "https://site.api.espn.com/apis/site/v2/"
SOCCER = SITE + "sports/soccer/"
TABLE = "https://site.api.espn.com/apis/v2/sports/soccer/"
CATALOG = (
    SITE
    + "leagues/dropdown?lang=en&region=us&calendartype=whitelist&limit=200&sport=soccer"
)


class Unavailable(Exception):
    """No usable response."""


def valid_slug(value):
    return isinstance(value, str) and bool(
        re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,100}", value)
    )


class CachedFeed(dict):
    """Derived data expires with its validated response in the bounded LRU."""

    parsed = None


def parsed_feed(feed, parser):
    """Reuse read-only tables and catalogues only until the next HTTP refresh."""
    if not isinstance(feed, CachedFeed):
        return parser(feed)
    if feed.parsed is None:
        feed.parsed = parser(feed)
    return feed.parsed


def _catalog(data):
    return {
        x["slug"]: x
        for x in data["leagues"]
        if valid_slug(x.get("slug")) and x.get("name")
    }


class Client:
    def __init__(self, session):
        self.session = session
        self.cache = OrderedDict()
        self.pending = {}
        self.limit = asyncio.Semaphore(4)
        self.resume = 0
        self.failures = {}

    async def get(self, url, ttl, *, phase=None, validate=None):
        # A later caller must never extend the lifetime of a live response.
        # Isolate in-flight requests too, even if the final whistle comes
        # before the last live request has completed.
        key = (url, phase)
        item = self.cache.get(key)
        if item and monotonic() - item[0] < min(ttl, item[1]):
            self.cache.move_to_end(key)
            return item[2]
        if key not in self.pending:
            task = asyncio.create_task(self._load(key, ttl, validate))
            self.pending[key] = task

            def complete(done):
                self.pending.pop(key, None)
                if not done.cancelled():
                    done.exception()

            task.add_done_callback(complete)
        return await asyncio.shield(self.pending[key])

    async def close(self):
        tasks = list(self.pending.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.cache.clear()
        self.failures.clear()

    async def _load(self, key, ttl, validate):
        url, _ = key
        async with self.limit:
            count, retry = self.failures.get(url, (0, 0))
            if monotonic() < max(retry, self.resume):
                raise Unavailable
            try:
                async with (
                    asyncio.timeout(15),
                    self.session.get(url, allow_redirects=False) as response,
                ):
                    if response.status == 429:
                        delay = response.headers.get("Retry-After", "90")
                        self.resume = monotonic() + 90
                        seconds = (
                            int(delay)
                            if delay.isdigit()
                            else (
                                parsedate_to_datetime(delay) - datetime.now(UTC)
                            ).total_seconds()
                        )
                        self.resume = monotonic() + max(30, seconds)
                    if response.status != 200:
                        raise Unavailable
                    data = await response.json(content_type=None)
                    if (
                        not isinstance(data, dict)
                        or data.get("error")
                        or data.get("code") in (400, 404, 500)
                        or (validate and not validate(data))
                    ):
                        raise Unavailable
            except (
                ClientError,
                TimeoutError,
                ValueError,
                TypeError,
                Unavailable,
            ) as exc:
                if len(self.failures) >= 128:
                    self.failures.pop(next(iter(self.failures)))
                self.failures[url] = (count + 1, monotonic() + 30 * 2 ** min(count, 5))
                raise Unavailable from exc
            self.failures.pop(url, None)
            if not ttl:
                self.cache.pop(key, None)
                return data
            data = CachedFeed(data)
            self.cache[key] = (monotonic(), ttl, data)
            self.cache.move_to_end(key)
            if len(self.cache) > 96:
                self.cache.popitem(last=False)
            return data

    async def catalog(self):
        data = await self.get(
            CATALOG,
            86400,
            validate=lambda d: (
                bool(d.get("leagues"))
                and isinstance(d["leagues"], list)
                and all(isinstance(row, dict) for row in d["leagues"])
                and any(
                    valid_slug(row.get("slug")) and row.get("name")
                    for row in d["leagues"]
                )
            ),
        )
        return parsed_feed(data, _catalog)

    async def teams(self, slug):
        data = await self.get(
            f"{SOCCER}{slug}/teams",
            86400,
            validate=lambda d: isinstance(d.get("sports"), list) and bool(d["sports"]),
        )
        return {
            str(t["id"]): t["displayName"]
            for sport in data.get("sports", [])
            for league in sport.get("leagues", [])
            for row in league.get("teams", [])
            if (t := row.get("team")) and t.get("id") and t.get("displayName")
        }

    async def schedule(self, team_id, future, ttl):
        url = f"{SOCCER}all/teams/{team_id}/schedule"
        return await self.get(
            url + ("?fixture=true" if future else ""),
            ttl,
            validate=lambda d: (
                isinstance(d.get("team"), dict)
                and str(d["team"].get("id")) == team_id
                and valid_events(d)
            ),
        )

    async def board(self, slug, date="", ttl=21600):
        suffix = f"?dates={date}&limit=500" if date else ""
        # Engine retains the normalized season for six hours. Keeping the full
        # annual/monthly ESPN payload as well would duplicate the largest feeds.
        if len(date) in (4, 6):
            ttl = 0
        data = await self.get(
            f"{SOCCER}{slug}/scoreboard{suffix}",
            ttl,
            validate=lambda d: (
                isinstance(d.get("leagues"), list)
                and bool(d["leagues"])
                and isinstance(d["leagues"][0], dict)
                and valid_events(d)
            ),
        )
        if len(data["events"]) >= 500:
            if len(date) not in (4, 6):
                raise Unavailable
            import calendar

            end = (
                12
                if len(date) == 4
                else calendar.monthrange(int(date[:4]), int(date[4:]))[1]
            )
            events = []
            for part in range(1, end + 1):
                events.extend(
                    (await self.board(slug, f"{date}{part:02}", ttl))["events"]
                )
            return {**data, "events": events}
        return data

    async def summary(self, slug, event, ttl, *, phase="lookup"):
        if not valid_slug(slug) or not event.isdigit():
            raise Unavailable
        return await self.get(
            f"{SOCCER}{slug}/summary?event={event}",
            ttl,
            phase=phase,
            validate=lambda d: valid_summary(d, event, phase),
        )


def valid_summary(data, event, phase):
    header = data.get("header")
    if not isinstance(header, dict) or str(header.get("id")) != event:
        return False
    if not all(
        valid_rows(data.get(key, []))
        for key in ("rosters", "keyEvents", "lastFiveGames", "leaders", "seasonseries")
    ):
        return False
    if not valid_rows(header.get("competitions", [])):
        return False
    if phase == "post":
        competitions = header.get("competitions") or [{}]
        if not isinstance(competitions, list) or not isinstance(competitions[0], dict):
            return False
        meta = competitions[0].get("status") or {}
        if not isinstance(meta, dict):
            return False
        status = meta.get("type") or {}
        if not isinstance(status, dict):
            return False
        if status.get("state") in ("pre", "in") or status.get("completed") is False:
            return False
    return True


def valid_rows(value):
    return isinstance(value, list) and all(isinstance(row, dict) for row in value)


def valid_events(data):
    events = data.get("events")
    return valid_rows(events) and all(
        event.get("id")
        and isinstance(event.get("date"), str)
        and valid_rows(event.get("competitions"))
        and all(
            valid_rows(comp.get("competitors", [])) for comp in event["competitions"]
        )
        for event in events
    )
