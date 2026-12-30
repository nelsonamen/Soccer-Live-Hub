"""Navigation indexes for ESPN football. Never infer a fixture from a group."""

import asyncio
from collections import Counter

from .api import TeamChoice, Unavailable
from .discovery import normalized

# ESPN country prefixes are not ISO codes (for example GER, POR and ENG).
# National teams follow football associations, domestic competitions their country.
COUNTRIES = {
    "uefa": [
        "aut",
        "bel",
        "cyp",
        "den",
        "eng",
        "esp",
        "fra",
        "ger",
        "gre",
        "irl",
        "ita",
        "ned",
        "nor",
        "por",
        "rus",
        "sco",
        "swe",
        "tur",
    ],
    "conmebol": ["arg", "bol", "bra", "chi", "col", "ecu", "par", "per", "uru", "ven"],
    "concacaf": ["can", "crc", "gua", "hon", "mex", "slv", "usa"],
    "caf": ["rsa"],
    "afc": ["chn", "ind", "jpn", "ksa"],
    "ofc": ["aus", "nzl"],
}
REGION = {code: region for region, codes in COUNTRIES.items() for code in codes}
REGIONAL = {"aff": "afc", "campeones": "concacaf"}

# One broad pool per category, with alternatives for changes in coverage.
# Club cups and global finals cannot serve as regional national team lists.
NATIONAL_POOLS = {
    "uefa": {
        "men": ("uefa.nations", "fifa.worldq.uefa", "uefa.euroq", "uefa.euro"),
        "women": ("uefa.w.nations", "fifa.wworldq.uefa", "uefa.weuro"),
    },
    "conmebol": {
        "men": ("fifa.worldq.conmebol", "conmebol.america"),
        "women": ("conmebol.america.femenina",),
    },
    "concacaf": {
        "men": ("concacaf.nations.league", "fifa.worldq.concacaf", "concacaf.gold"),
        "women": ("concacaf.womens.championship", "concacaf.w.gold"),
    },
    "caf": {
        "men": ("fifa.worldq.caf", "caf.nations_qual", "caf.nations"),
        "women": ("caf.w.nations",),
    },
    "afc": {
        "men": ("fifa.worldq.afc", "afc.cupq", "afc.asian.cup"),
        "women": ("afc.w.asian.cup",),
    },
    "ofc": {"men": ("fifa.worldq.ofc",)},
}
NATIONAL_CATEGORY = {
    slug: category
    for pools in NATIONAL_POOLS.values()
    for category, slugs in pools.items()
    for slug in slugs
}


def competition_key(slug):
    """HA translation keys cannot contain dots. Escape underscores separately."""
    return slug.replace("_", "_us").replace(".", "_dot_")


def group_competitions(catalog):
    """Index slugs by region, then country or organising confederation."""
    groups = {}
    for slug in catalog:
        prefix, *parts = slug.split(".")
        if prefix in REGION:
            region, area = REGION[prefix], prefix
        else:
            region = REGIONAL.get(prefix, prefix)
            if prefix == "fifa":
                region = next((p for p in parts if p in COUNTRIES), "international")
            if region not in COUNTRIES:
                region = "international"
            area = region
        groups.setdefault(region, {}).setdefault(area, []).append(slug)
    return groups


def find_competitions(catalog, query, translations):
    """Match the ESPN labels, codes and translated names, ignoring accents."""
    if query.casefold() in catalog:
        return [query.casefold()]
    terms = list(filter(None, map(normalized, query.split())))
    if not terms:
        return []

    def matches(field):
        if not isinstance(field, str):
            return False
        # Keep the word order, so "Champions League" doesn't also find
        # "English League Championship". Allow omitted words and punctuation.
        rest = normalized(field)
        for word in terms:
            _, found, rest = rest.partition(word)
            if not found:
                return False
        return True

    return [
        slug
        for slug, row in catalog.items()
        if any(
            matches(field)
            for field in (
                slug,
                translations.get(competition_key(slug)),
                row.get("name"),
                row.get("shortName"),
                row.get("abbreviation"),
            )
        )
    ]


def club_pools(slugs):
    """Keep the country list short. Other squads remain available by competition."""

    def priority(slug):
        code = slug.partition(".")[2]
        if code in ("1", "w.1", "nwsl", "w.nsl"):
            return 0, code
        if code.isdigit():
            return 1, int(code)
        return 2, code

    ordered = sorted(slugs, key=priority)
    leagues = [s for s in ordered if priority(s)[0] < 2]
    return leagues[:3] or ordered[:1]


def national_pools(catalog, region):
    chosen = []
    for group in NATIONAL_POOLS[region].values():
        for slug in group:
            if slug in catalog:
                chosen.append(slug)
                break
    return chosen


async def browse_teams(client, catalog, sources, *, national=False):
    """Fetch one bounded selection, keeping partial results if a feed fails."""

    async def fetch(slug):
        try:
            return await client.teams(slug)
        except Unavailable:
            return None

    results = await asyncio.gather(*(fetch(s) for s in sources))
    choices = {}
    for slug, teams in zip(sources, results, strict=True):
        if not teams:
            continue
        row = catalog[slug]
        detail = NATIONAL_CATEGORY.get(slug) or row.get("shortName") or row["name"]
        if not isinstance(detail, str):
            detail = row["name"]
        # A regional pool is only for browsing. Don't pin a qualifying
        # competition to a national side after the qualifying cycle ends.
        for key, name in teams.items():
            choices.setdefault(key, TeamChoice(name, detail, "" if national else slug))
    if not choices and any(teams is None for teams in results):
        raise Unavailable
    return choices


def team_labels(choices, categories=None):
    """Disambiguate homonyms in the UI without changing the saved team name."""
    categories = categories or {}
    names = Counter(t.name.casefold() for t in choices.values())
    labels = {
        key: f"{t.name} · {categories.get(t.detail, t.detail)}"
        if names[t.name.casefold()] > 1 and t.detail
        else t.name
        for key, t in choices.items()
    }
    duplicates = Counter(label.casefold() for label in labels.values())
    return {
        key: f"{label} · #{key}" if duplicates[label.casefold()] > 1 else label
        for key, label in labels.items()
    }
