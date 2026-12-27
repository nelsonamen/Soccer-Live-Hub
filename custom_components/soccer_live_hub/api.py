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


class Client:
    def __init__(self, session):
        self.session = session
        self.cache = OrderedDict()
        self.pending = {}
        self.limit = asyncio.Semaphore(4)
        self.resume = 0
        self.failures = {}

    async def get(self, url, ttl):
        item = self.cache.get(url)
        if item and monotonic() - item[0] < ttl:
            self.cache.move_to_end(url)
            return item[1]
        if url not in self.pending:
            task = asyncio.create_task(self._load(url))
            self.pending[url] = task

            def complete(done):
                self.pending.pop(url, None)
                if not done.cancelled():
                    done.exception()

            task.add_done_callback(complete)
        return await asyncio.shield(self.pending[url])

    async def close(self):
        tasks = list(self.pending.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    async def _load(self, url):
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
            self.cache[url] = (monotonic(), data)
            self.cache.move_to_end(url)
            if len(self.cache) > 96:
                self.cache.popitem(last=False)
            return data

    async def catalog(self):
        data = await self.get(CATALOG, 86400)
        return {
            x["slug"]: x
            for x in data.get("leagues", [])
            if valid_slug(x.get("slug")) and x.get("name")
        }

    async def teams(self, slug):
        data = await self.get(f"{SOCCER}{slug}/teams", 86400)
        return {
            str(t["id"]): t["displayName"]
            for sport in data.get("sports", [])
            for league in sport.get("leagues", [])
            for row in league.get("teams", [])
            if (t := row.get("team")) and t.get("id") and t.get("displayName")
        }

    async def schedule(self, team_id, future, ttl):
        url = f"{SOCCER}all/teams/{team_id}/schedule"
        data = await self.get(url + ("?fixture=true" if future else ""), ttl)
        if str(data.get("team", {}).get("id")) != team_id or not isinstance(
            data.get("events"), list
        ):
            raise Unavailable
        return data

    async def board(self, slug, date="", ttl=21600):
        suffix = f"?dates={date}&limit=500" if date else ""
        data = await self.get(f"{SOCCER}{slug}/scoreboard{suffix}", ttl)
        if not data.get("leagues") or not isinstance(data.get("events"), list):
            raise Unavailable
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

    async def summary(self, slug, event, ttl):
        if not valid_slug(slug) or not event.isdigit():
            raise Unavailable
        data = await self.get(f"{SOCCER}{slug}/summary?event={event}", ttl)
        if str(data.get("header", {}).get("id")) != event:
            raise Unavailable
        return data
