"""Downloads nflverse data and writes the compact JSON the app reads, into data/.

Run by .github/workflows/data.yml. Locally:  python tools/build_data.py --out data
"""
import argparse, datetime, math, os, shutil, sys
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import REL, TEAM, fetch, clean, write
from build_extra import build_extra
import build_team
import build_defense
import build_onside
from build_cfb import build_cfb
from build_history import build_history
from build_history_players import build_history_players

FIRST_SEASON = 2010
GAMES = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
PBP_COLS = """game_id season week posteam defteam qtr down ydstogo yardline_100 quarter_seconds_remaining score_differential
play_type shotgun no_huddle qb_scramble qb_kneel qb_spike pass_length pass_location air_yards yards_after_catch run_location
run_gap yards_gained rushing_yards receiving_yards passing_yards first_down_rush first_down_pass pass_touchdown
rush_touchdown interception fumble_lost sack complete_pass epa ep cpoe two_point_attempt passer_player_id passer_player_name
receiver_player_id receiver_player_name rusher_player_id rusher_player_name desc fixed_drive""".split()
# Defenders on each snap: who made the sack, pick, tackle, hit. Code letters: s sack, h half sack, i interception, t solo tackle,
# a assisted tackle, q QB hit, f forced fumble, d pass defended, l tackle for loss.
DEF_SLOTS = [("sack_player", "s"), ("half_sack_1_player", "h"), ("half_sack_2_player", "h"), ("interception_player", "i"),
             ("solo_tackle_1_player", "t"), ("solo_tackle_2_player", "t"), ("assist_tackle_1_player", "a"), ("assist_tackle_2_player", "a"),
             ("assist_tackle_3_player", "a"), ("qb_hit_1_player", "q"), ("qb_hit_2_player", "q"), ("forced_fumble_player_1_player", "f"),
             ("pass_defense_1_player", "d"), ("pass_defense_2_player", "d"), ("tackle_for_loss_1_player", "l"), ("tackle_for_loss_2_player", "l")]
PBP_COLS += [f"{slot}_{k}" for slot, _ in DEF_SLOTS for k in ("id", "name")]
PLAY_COLS = "g off q sec dn tg yl sd t f rl rg pl pd air yac yds epa cpoe dr pa ru re desc df".split()


def play_type(r):
    if r.qb_kneel == 1: return "k"
    if r.qb_spike == 1: return "x"
    if r.sack == 1: return "s"
    if r.qb_scramble == 1: return "c"
    return {"run": "r", "pass": "p", "field_goal": "f", "punt": "u"}.get(r.play_type)


def compact_plays(df):
    """One row per snap, plus the three player ids used to shard it."""
    out = []
    short = {"left": "l", "middle": "m", "right": "r", "short": "s", "deep": "d", "end": "e", "tackle": "t", "guard": "g"}
    for r in df.itertuples(index=False):
        t = play_type(r)
        if t is None or r.two_point_attempt == 1 or not isinstance(r.posteam, str):
            continue
        complete = r.complete_pass == 1
        td = r.pass_touchdown == 1 or r.rush_touchdown == 1
        flags = (1 * (r.shotgun == 1) + 2 * (r.no_huddle == 1) + 4 * complete + 8 * td + 16 * (r.interception == 1)
                 + 32 * (r.fumble_lost == 1) + 64 * (r.first_down_rush == 1 or r.first_down_pass == 1))
        # Official yardage where there is one; a penalty can make it differ from the ball movement.
        official = r.rushing_yards if t in "rck" else r.passing_yards if t == "p" else r.yards_gained
        yds = official if not pd.isna(official) else (r.yards_gained if t != "p" or complete else 0)
        desc = r.desc if isinstance(r.desc, str) else ""
        if desc.startswith("(") and desc[1:6].replace(":", "").isdigit():
            desc = desc.split(") ", 1)[-1]
        ids = [(i, n) if isinstance(i, str) else None for i, n in
               ((r.passer_player_id, r.passer_player_name), (r.rusher_player_id, r.rusher_player_name),
                (r.receiver_player_id, r.receiver_player_name))]
        row = [r.game_id, TEAM.get(r.posteam, r.posteam), clean(r.qtr), clean(r.quarter_seconds_remaining), clean(r.down),
               clean(r.ydstogo), clean(r.yardline_100), clean(r.score_differential), t, int(flags),
               short.get(r.run_location), short.get(r.run_gap), short.get(r.pass_length), short.get(r.pass_location),
               clean(r.air_yards), clean(r.yards_after_catch), clean(yds) or 0, clean(r.epa, 2), clean(r.cpoe, 1), clean(r.fixed_drive)]
        dfn = {}
        for slot, code in DEF_SLOTS:
            i = getattr(r, f"{slot}_id", None)
            if isinstance(i, str):
                dfn.setdefault(i, [getattr(r, f"{slot}_name", None) or "", ""])[1] += code
        out.append((r.season, TEAM.get(r.posteam, r.posteam), TEAM.get(r.defteam, r.defteam), ids, row, desc, list(dfn.items())))
    return out


def shard(entries):
    """Player names are listed once per file; rows refer to them by position."""
    people, index, rows = [], {}, []
    for _, _, _, ids, row, desc, dfn in entries:
        refs = []
        for who in ids:
            if who is None:
                refs.append(None)
                continue
            if who[0] not in index:
                index[who[0]] = len(people)
                people.append([who[0], who[1]])
            refs.append(index[who[0]])
        df = []
        for pid, (name, codes) in dfn:
            if pid not in index:
                index[pid] = len(people)
                people.append([pid, name])
            df.append([index[pid], codes])
        rows.append(row + refs + [desc, df or None])
    return {"cols": PLAY_COLS, "players": people, "rows": rows}


def ep_table(frames):
    """Mean nflverse expected points by down, distance bucket and 5-yard field bucket."""
    df = pd.concat(frames)
    df = df.dropna(subset=["ep", "down", "ydstogo", "yardline_100"])
    dist = pd.cut(df.ydstogo, [0, 2, 4, 7, 10, 15, 200], labels=False)
    spot = ((df.yardline_100 - 1) // 5).astype(int)
    means = df.groupby([df.down.astype(int), dist, spot]).ep.mean()
    by_spot = df.groupby([df.down.astype(int), spot]).ep.mean()
    return {"distance": [2, 4, 7, 10, 15], "cells": {f"{d}-{int(t)}-{s}": round(float(v), 3) for (d, t, s), v in means.items()},
            "fallback": {f"{d}-{s}": round(float(v), 3) for (d, s), v in by_spot.items()}}


def games_file(cache, seasons):
    g = pd.read_csv(fetch(GAMES, cache))
    g = g[g.season.isin(seasons)]
    # Recent games sometimes lack a surface: use the last one recorded for that stadium.
    known = g.dropna(subset=["surface"]).groupby("stadium_id").surface.last().to_dict()
    cols = "id season week type date time home away hs as roof surface temp wind stadium div hrest arest espn".split()
    rows = []
    for r in g.itertuples(index=False):
        surface = r.surface if isinstance(r.surface, str) and r.surface.strip() else known.get(r.stadium_id)
        rows.append([r.game_id, int(r.season), int(r.week), r.game_type, r.gameday, clean(r.gametime),
                     TEAM.get(r.home_team, r.home_team), TEAM.get(r.away_team, r.away_team), clean(r.home_score),
                     clean(r.away_score), clean(r.roof), clean(surface.strip() if isinstance(surface, str) else None),
                     clean(r.temp), clean(r.wind), clean(r.stadium), int(r.div_game == 1), clean(r.home_rest),
                     clean(r.away_rest), str(clean(r.espn, 0)) if clean(r.espn) is not None else None])
    return {"cols": cols, "rows": rows}


def players_file(cache, seasons, played, volume):
    p = pd.read_parquet(fetch(f"{REL}/players/players.parquet", cache))
    teams, numbers, defense = {}, {}, {}
    for s in seasons:
        try:
            r = pd.read_parquet(fetch(f"{REL}/rosters/roster_{s}.parquet", cache), columns=["gsis_id", "team", "jersey_number"])
        except Exception as e:
            print("no roster for", s, e)
            continue
        for x in r.dropna(subset=["gsis_id", "team"]).itertuples(index=False):
            t = TEAM.get(x.team, x.team)
            teams.setdefault(x.gsis_id, {}).setdefault(t, []).append(s)
            if clean(x.jersey_number) is not None:
                numbers[x.gsis_id] = clean(x.jersey_number)
        try:
            d = pd.read_parquet(fetch(f"{REL}/stats_player/stats_player_reg_{s}.parquet", cache))
        except Exception as e:
            print("no season stats for", s, e)
            continue
        for x in d.itertuples(index=False):
            vals = [clean(getattr(x, c, 0), 1) or 0 for c in
                    ("def_tackles_solo", "def_tackle_assists", "def_sacks", "def_interceptions", "def_tackles_for_loss",
                     "def_qb_hits", "def_pass_defended")]
            # ESPN's "solo" includes tackles that were also credited with an assist.
            vals[0] += clean(getattr(x, "def_tackles_with_assist", 0), 1) or 0
            if any(vals):
                defense.setdefault(x.player_id, {})[str(s)] = vals
    cols = "id name first lname pos team jersey college born height weight dyear dround dpick dteam exp rookie last espn headshot teams def vol".split()
    rows = []
    for x in p.itertuples(index=False):
        i = x.gsis_id
        if not isinstance(i, str) or (i not in played and i not in teams):
            continue
        history = [[t, min(y), max(y)] for t, y in sorted(teams.get(i, {}).items(), key=lambda kv: min(kv[1]))]
        team = TEAM.get(x.latest_team, x.latest_team) if isinstance(x.latest_team, str) else None
        number = numbers.get(i) if i in numbers else clean(x.jersey_number)
        rows.append([i, x.display_name, clean(x.common_first_name) or clean(x.first_name), clean(x.last_name), clean(x.position),
                     team, number, clean(x.college_name), clean(str(x.birth_date)[:10] if isinstance(x.birth_date, str) else x.birth_date),
                     clean(x.height), clean(x.weight), clean(x.draft_year), clean(x.draft_round), clean(x.draft_pick),
                     TEAM.get(x.draft_team, x.draft_team) if isinstance(x.draft_team, str) else None,
                     clean(x.years_of_experience), clean(x.rookie_season), clean(x.last_season),
                     str(clean(x.espn_id, 0)) if clean(x.espn_id) is not None else None, clean(x.headshot), history,
                     defense.get(i), volume.get(i, 0)])
    return {"cols": cols, "rows": rows}


# GitHub Pages allows about 1 GB. Past this, college history is dropped one conference at a time, in this
# order. The Big Ten (and Notre Dame) always stay.
LIMIT = int(os.environ.get("FILM_ROOM_LIMIT_MB", "950")) * 1_000_000
DROP_ORDER = ["ACC", "Big 12", "SEC"]


def size_of(folder):
    return sum(os.path.getsize(os.path.join(root, f)) for root, _, files in os.walk(folder) for f in files)


def fit_space(out, cache, season):
    for n in range(1, len(DROP_ORDER) + 1):
        if size_of(out) <= LIMIT:
            return
        print(f"data is {size_of(out) / 1e6:.0f} MB; dropping college history for", ", ".join(DROP_ORDER[:n]), flush=True)
        shutil.rmtree(f"{out}/cfb", ignore_errors=True)
        build_cfb(out, cache, season, drop=DROP_ORDER[:n])
    if size_of(out) > LIMIT:
        sys.exit("data is still over the size limit; not publishing")


def main():
    now = datetime.date.today()
    current = now.year if now.month >= 9 else now.year - 1
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data")
    ap.add_argument("--cache", default=".nflverse-cache")
    ap.add_argument("--from", dest="first", type=int, default=FIRST_SEASON)
    ap.add_argument("--to", type=int, default=current)
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    shutil.rmtree(a.out, ignore_errors=True)
    seasons = list(range(a.first, a.to + 1))
    by_player, ep_frames, done, latest, situations, defq = {}, [], [], {}, {}, {}
    onside = []
    for s in seasons:
        try:
            path = fetch(f"{REL}/pbp/play_by_play_{s}.parquet", a.cache)
        except Exception as e:
            if s == a.to and s != a.first:
                print("season", s, "not published yet:", e)
                continue
            raise
        df = pd.read_parquet(path, columns=list(dict.fromkeys(PBP_COLS + build_team.COLS + build_defense.COLS + build_onside.COLS)))
        onside.extend(build_onside.onside_rows(df))
        situations.update(build_team.team_games(df))
        defq.update(build_defense.defense_quarters(df))
        if s >= a.to - 6:
            ep_frames.append(df[["ep", "down", "ydstogo", "yardline_100"]])
        entries = compact_plays(df)
        by_team = {}
        for e in entries:
            by_team.setdefault(e[1], []).append(e)
            by_team.setdefault(e[2], []).append(e)
            for who in {w[0] for w in e[3] if w}:
                by_player.setdefault(who, []).append(e)
        for team, list_ in by_team.items():
            write(f"{a.out}/teams/{team}_{s}.json", shard(list_))
        done.append(s)
        latest = {"season": s, "week": int(df.week.max())}
        print(s, len(entries), "plays", flush=True)
    for pid, list_ in by_player.items():
        write(f"{a.out}/players/{pid}.json", shard(list_))
    write(f"{a.out}/meta/onside.json", {"cols": build_onside.OUT_COLS, "rows": onside})
    write(f"{a.out}/meta/games.json", games_file(a.cache, seasons))
    build_history(a.out, a.cache)
    build_history_players(a.out, a.cache)
    # Recent involvement ranks players who share a name.
    volume = {pid: sum(1 for e in list_ if e[0] >= done[-1] - 1) for pid, list_ in by_player.items()}
    players = players_file(a.cache, done, set(by_player), volume)
    if len(players["rows"]) < 1000:
        sys.exit("player table looks wrong; not publishing")
    write(f"{a.out}/meta/players.json", players)
    write(f"{a.out}/meta/ep_table.json", ep_table(ep_frames))
    build_extra(a.out, a.cache, done, situations, defq)
    build_cfb(a.out, a.cache, done[-1])
    fit_space(a.out, a.cache, done[-1])
    write(f"{a.out}/meta/manifest.json", {"built": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
                                          "seasons": done, "latest": latest})


if __name__ == "__main__":
    main()
