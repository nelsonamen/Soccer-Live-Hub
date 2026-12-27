"""Normalize ESPN schedules, scoreboards, standings and summaries for the Hub."""

import re
from datetime import datetime


def logo(team):
    return team.get("logo") or next(
        (x.get("href") for x in team.get("logos", []) if x.get("href")), ""
    )


def score(value):
    if isinstance(value, dict):
        return value.get("displayValue", value.get("value"))
    return value


def match(event, league):
    comp = (event.get("competitions") or [{}])[0]
    status = comp.get("status") or event.get("status") or {}
    kind = status.get("type") or {}
    season = event.get("season") or {}
    date = event.get("date")
    if not event.get("id") or not date or not kind.get("state"):
        return None
    try:
        if not datetime.fromisoformat(date).tzinfo:
            return None
    except (ValueError, TypeError):
        return None
    sides = {x.get("homeAway"): x for x in comp.get("competitors", [])}
    if not all(
        sides.get(side, {}).get("team", {}).get("id") for side in ("home", "away")
    ):
        return None
    phase = season.get("slug") or event.get("seasonType", {}).get("name", "")
    phase = re.sub(r"^(\d+)(st|nd|rd|th)-round$", r"Round \1", phase or "")
    item = {
        "event_id": str(event["id"]),
        "date_iso": date,
        "date": date,
        "state": kind["state"],
        "status": kind.get("name"),
        "status_detail": kind.get("detail"),
        "clock": status.get("displayClock"),
        "league_slug": league.get("slug", ""),
        "league_name": league.get("name", ""),
        "league_abbrev": league.get("abbreviation"),
        "league_logo": logo(league),
        "season_year": season.get("year"),
        "season_id": season.get("year"),
        "season_info": phase,
        "venue": (comp.get("venue") or {}).get("fullName"),
        "is_friendly": "friendly" in league.get("slug", ""),
        "broadcasts": [
            n for b in comp.get("broadcasts", []) for n in b.get("names", [])
        ],
    }
    for side in ("home", "away"):
        row = sides[side]
        team = row["team"]
        if kind["state"] == "pre":
            item[side + "_form"] = row.get("form")
            item[side + "_record"] = next(
                (
                    r.get("summary")
                    for r in row.get("records") or []
                    if r.get("type") == "total"
                ),
                None,
            )
            for group in row.get("leaders") or []:
                if group.get("name") != "goals" or not group.get("leaders"):
                    continue
                leader = group["leaders"][0]
                athlete = leader.get("athlete") or {}
                item[side + "_top_scorer"] = {
                    "name": athlete.get("displayName"),
                    "short_name": athlete.get("shortName"),
                    "value": leader.get("displayValue"),
                }
        color = str(team.get("color", "")).lstrip("#")
        item.update(
            {
                side + "_id": str(team["id"]),
                side + "_team": team.get("displayName"),
                side + "_abbrev": team.get("abbreviation"),
                side + "_logo": logo(team),
                side + "_color": "#" + color
                if re.fullmatch("[a-fA-F0-9]{6}", color)
                else None,
                side + "_score": score(row.get("score"))
                if kind["state"] != "pre"
                else "",
                side + "_winner": row.get("winner"),
                side + "_penalty": score(row.get("shootoutScore")),
                side + "_aggregate": score(row.get("aggregateScore")),
            }
        )
    return {k: v for k, v in item.items() if v is not None}


def standings(data):
    groups = []
    for group in data.get("children") or [data]:
        rows = []
        for entry in (group.get("standings") or {}).get("entries", []):
            team = entry.get("team") or {}
            if not team.get("id"):
                continue
            stats = {
                x["name"]: x.get("value")
                for x in entry.get("stats", [])
                if x.get("name")
            }
            note = entry.get("note") or {}
            rows.append(
                {
                    "team_id": str(team["id"]),
                    "team_name": team.get("displayName"),
                    "team_logo": logo(team),
                    "team_abbrev": team.get("abbreviation"),
                    "rank": stats.get("rank"),
                    "games_played": stats.get("gamesPlayed"),
                    "points": stats.get("points"),
                    "wins": stats.get("wins"),
                    "draws": stats.get("ties"),
                    "losses": stats.get("losses"),
                    "goals_for": stats.get("pointsFor"),
                    "goals_against": stats.get("pointsAgainst"),
                    "goal_difference": stats.get("pointDifferential"),
                    "deductions": stats.get("deductions"),
                    "zone_color": note.get("color"),
                    "zone_abbrev": note.get("abbreviation"),
                    "zone_description": note.get("description"),
                }
            )
        if rows:
            groups.append({"name": group.get("name", ""), "standings": rows})
        groups.extend(
            standings({"children": group["children"]}) if group.get("children") else []
        )
    return groups


def details(data):
    out = {"detail_loaded": True, "key_events": []}
    for row in data.get("rosters") or []:
        side = row.get("homeAway")
        if side not in ("home", "away"):
            continue
        out["formation_" + side] = row.get("formation")
        out["lineup_" + side] = [
            {
                "name": p["athlete"].get("displayName"),
                "short_name": p["athlete"].get("shortName"),
                "jersey": p.get("jersey"),
                "starter": p.get("starter"),
                "position": (p.get("position") or {}).get("abbreviation"),
                "formation_place": p.get("formationPlace"),
            }
            for p in row.get("roster") or []
            if p.get("athlete")
        ]
    for row in (data.get("boxscore") or {}).get("teams", []):
        if row.get("homeAway") in ("home", "away"):
            out[row["homeAway"] + "_statistics"] = {
                x["name"]: x.get("displayValue")
                for x in row.get("statistics", [])
                if x.get("name")
            }
    for event in data.get("keyEvents") or []:
        kind = event.get("type") or {}
        players = [
            x["athlete"].get("displayName")
            for x in event.get("participants") or []
            if x.get("athlete")
        ]
        out["key_events"].append(
            {
                "event_id": event.get("id"),
                "scoring_play": event.get("scoringPlay", False),
                "type": kind.get("type"),
                "type_text": kind.get("text"),
                "clock": (event.get("clock") or {}).get("displayValue"),
                "team": (event.get("team") or {}).get("displayName"),
                "athletes": players,
                "short_text": event.get("shortText"),
            }
        )
    out["head_to_head"] = []
    for series in data.get("seasonseries") or []:
        if series.get("type") != "head-to-head":
            continue
        for e in series.get("events", []):
            comp = {**e, "status": {"type": e.get("statusType", {})}}
            if item := match({**e, "competitions": [comp]}, {}):
                out["head_to_head"].append(item)
    weather = (data.get("gameInfo") or {}).get("weather") or {}
    if isinstance(weather.get("temperature"), (float, int)) and weather.get("unit") in (
        "C",
        "F",
    ):
        out["weather"] = {"temp": weather["temperature"], "unit": weather["unit"]}
    return out
