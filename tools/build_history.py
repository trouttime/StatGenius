"""All-time pieces that the 2010-on play-by-play can't give: every game back to 1920 and the all-time career leaders.

Games 1920-1998: thebigez8/NFLelo (Pro-Football-Reference results). 1999-2009: nflverse nfldata games.csv.
Franchise codes are today's (the Oilers are TEN, the Cardinals ARI, and so on), so a team's history follows the franchise.
Leaders: seed/alltime_leaders.json (from Wikipedia's career leader lists), copied through.
"""
import os, shutil, sys
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import TEAM, fetch, write

ELO = "https://raw.githubusercontent.com/thebigez8/NFLelo/master/data/nfl_results_{}.csv"
GAMES = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
FIRST_PLAY_SEASON = 2010
COLS = ["id", "season", "week", "type", "date", "home", "away", "hs", "as"]


def code(abbr):
    return TEAM.get(abbr, abbr)


def week_of(w):
    try:
        return int(w)
    except (TypeError, ValueError):
        return 0


def old_games(cache):
    rows = []
    for era in ("1920-1969", "1970-2001"):
        d = pd.read_csv(fetch(ELO.format(era), cache, f"nfl_results_{era}.csv"))
        for r in d.itertuples(index=False):
            season = int(r.season)
            if season >= 1999 or pd.isna(r[11]) or pd.isna(r[14]):
                continue
            rows.append([f"{r.date}_{r[10]}_{r[8]}", season, week_of(r.week), "POST" if int(r.playoff) else "REG", str(r.date),
                         code(r[10]), code(r[8]), int(r[14]), int(r[11])])
    return rows


def new_games(cache):
    g = pd.read_csv(fetch(GAMES, cache))
    g = g[(g.season >= 1999) & (g.season < FIRST_PLAY_SEASON)].dropna(subset=["home_score", "away_score"])
    return [[r.game_id, int(r.season), int(r.week), r.game_type, r.gameday, code(r.home_team), code(r.away_team), int(r.home_score), int(r.away_score)]
            for r in g.itertuples(index=False)]


def build_history(out, cache):
    rows = old_games(cache) + new_games(cache)
    rows.sort(key=lambda r: (r[4], r[0]))
    if len(rows) < 12000:
        sys.exit(f"history games look wrong ({len(rows)}); not publishing")
    write(f"{out}/history/games.json", {"cols": COLS, "rows": rows})
    seed = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "seed", "alltime_leaders.json")
    os.makedirs(f"{out}/history", exist_ok=True)
    shutil.copy(seed, f"{out}/history/leaders.json")
    shutil.copy(seed.replace("alltime_leaders", "annual_leaders"), f"{out}/history/annual.json")
    print("history", len(rows), "games", flush=True)


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data")
    ap.add_argument("--cache", default="/tmp/hist-cache")
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    build_history(a.out, a.cache)
