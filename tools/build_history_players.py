"""Player season totals for 1999-2009 (nflverse), the years before the play-by-play starts.
Same short stat names as data/season/{year}.json, so the app can read both the same way."""
import os, sys
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import REL, TEAM, fetch, write
from build_extra import stats_of

FIRST, LAST = 1999, 2009


def build_history_players(out, cache):
    rows = []
    for s in range(FIRST, LAST + 1):
        d = pd.read_csv(fetch(f"{REL}/stats_player/stats_player_reg_{s}.csv", cache))
        d = d[d.season_type == "REG"]
        for r in d.to_dict("records"):
            pid = r.get("player_id")
            if not isinstance(pid, str):
                continue
            st = stats_of(r)
            games = r.get("games")
            if games == games and games:
                st["games"] = int(games)
            if st:
                text = lambda v: v if isinstance(v, str) else None
                rows.append([pid, text(r.get("player_display_name")), text(r.get("position")), TEAM.get(r.get("recent_team"), text(r.get("recent_team"))), s, st])
    if len(rows) < 10000:
        sys.exit(f"history players look wrong ({len(rows)}); not publishing")
    write(f"{out}/history/seasons.json", {"cols": ["id", "name", "pos", "team", "season", "stats"], "rows": rows})
    # A directory of everyone in those seasons, so the app can find retired players by name.
    seen = {}
    for pid, name, pos, team, season, _ in rows:
        if not name:
            continue
        r = seen.setdefault(pid, [pid, name, pos, team, season])
        if season >= r[4]:
            r[2], r[3], r[4] = pos or r[2], team, season
    people = []
    for pid, name, pos, team, last in seen.values():
        first, _, lname = name.partition(" ")
        people.append([pid, name, first, lname or first, pos, team, last])
    write(f"{out}/history/players.json", {"cols": ["id", "name", "first", "lname", "pos", "team", "last"], "rows": people})
    print("history players", len(rows), flush=True)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data")
    ap.add_argument("--cache", default="/tmp/hist-cache")
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    build_history_players(a.out, a.cache)
