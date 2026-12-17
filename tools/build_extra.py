"""Weekly player and team totals, snap counts and contracts: everything that isn't a snap-by-snap stat."""
import json
import pandas as pd
from common import REL, TEAM, fetch, clean, write

# app name -> nflverse weekly column
STATS = {
    "cmp": "completions", "att": "attempts", "pyds": "passing_yards", "ptd": "passing_tds", "int": "passing_interceptions",
    "sacked": "sacks_suffered", "car": "carries", "ryds": "rushing_yards", "rtd": "rushing_tds", "tgt": "targets",
    "rec": "receptions", "recyds": "receiving_yards", "rectd": "receiving_tds", "fum": "fumbles_total", "fuml": "fumbles_lost_total",
    "pen": "penalties", "penyds": "penalty_yards", "solo": "def_tackles_solo", "ast": "def_tackle_assists",
    "twa": "def_tackles_with_assist", "sk": "def_sacks", "tfl": "def_tackles_for_loss", "qbh": "def_qb_hits",
    "dint": "def_interceptions", "pd": "def_pass_defended", "ff": "def_fumbles_forced", "deftd": "def_tds",
    "fgm": "fg_made", "fga": "fg_att", "fglong": "fg_long", "fg50": "fg_made_50_59", "fg60": "fg_made_60_",
    "xpm": "pat_made", "xpa": "pat_att", "punts": "pt_att", "puntyds": "pt_yards", "puntin20": "pt_inside_20", "puntlong": "pt_long",
    "pr": "punt_returns", "pryds": "punt_return_yards", "kr": "kickoff_returns", "kryds": "kickoff_return_yards",
    "sttd": "special_teams_tds", "two": "rushing_2pt_conversions", "two_rec": "receiving_2pt_conversions",
    "rfumrec": "fumble_recovery_opp",
}
LONGEST = {"fglong", "puntlong"}

# Pro Football Reference advanced stats (2018 on): file kind -> {app name: column}. Added to weekly rows and season totals.
ADV = {
    "rush": {"ybc": "rushing_yards_before_contact", "yac": "rushing_yards_after_contact", "btk": "rushing_broken_tackles"},
    "rec": {"drop": "receiving_drop", "rbtk": "receiving_broken_tackles"},
    "pass": {"pdrop": "passing_drops", "bad": "passing_bad_throws", "prs": "times_pressured", "hur": "times_hurried",
             "hit": "times_hit", "blz": "times_blitzed"},
    "def": {"dtgt": "def_targets", "dcmp": "def_completions_allowed", "dyds": "def_yards_allowed", "dtd": "def_receiving_td_allowed",
            "mtk": "def_missed_tackles", "dprs": "def_pressures", "dhur": "def_times_hurried", "dblz": "def_times_blitzed"},
}


def stats_of(row):
    out = {}
    for short, col in STATS.items():
        v = clean(row.get(col), 1)
        if v:
            out[short] = v
    return out


def official_yards(row):
    """Team yardage as the league counts it (laterals included, sacks taken off passing)."""
    passing = (clean(row.get("passing_yards"), 1) or 0) - abs(clean(row.get("sack_yards_lost"), 1) or 0)
    rushing = clean(row.get("rushing_yards"), 1) or 0
    return {"npyds": passing, "gry": rushing, "tyds": passing + rushing}


def totals(frame, key):
    """Season totals per key from weekly rows. 'Longest' columns take the maximum."""
    cols = {c: ("max" if s in LONGEST else "sum") for s, c in STATS.items() if c in frame.columns}
    return frame.groupby(key).agg(cols).reset_index()


def build_extra(out, cache, seasons, situations=None, defq=None):
    players = pd.read_parquet(fetch(f"{REL}/players/players.parquet", cache))
    by_pfr = {p: g for p, g in zip(players.pfr_id, players.gsis_id) if isinstance(p, str) and isinstance(g, str)}
    info = {r.gsis_id: (r.display_name, r.position) for r in players.itertuples(index=False) if isinstance(r.gsis_id, str)}
    logs = {}
    for s in seasons:
        week = pd.read_parquet(fetch(f"{REL}/stats_player/stats_player_week_{s}.parquet", cache))
        team_week = pd.read_parquet(fetch(f"{REL}/stats_team/stats_team_week_{s}.parquet", cache))
        week["team"] = week.team.replace(TEAM)
        team_week["team"] = team_week.team.replace(TEAM)
        team_week["opponent_team"] = team_week.opponent_team.replace(TEAM)
        rows = {}
        for r in week.to_dict("records"):
            pid = r.get("player_id")
            if not isinstance(pid, str):
                continue
            rows[(pid, r["game_id"])] = [r["game_id"], r["team"], stats_of(r)]
        for (pid, gid), v in (defq or {}).items():
            if not gid.startswith(f"{s}_"):
                continue
            extra = {k: round(x, 1) if x % 1 else int(x) for k, x in v.items() if k != "team"}
            row = rows.setdefault((pid, gid), [gid, TEAM.get(v["team"], v["team"]), {}])
            row[2].update(extra)
        if s >= 2012:
            try:
                snaps = pd.read_parquet(fetch(f"{REL}/snap_counts/snap_counts_{s}.parquet", cache))
            except Exception as e:
                print("no snap counts for", s, e)
                snaps = None
            for r in (snaps.itertuples(index=False) if snaps is not None else []):
                pid = by_pfr.get(r.pfr_player_id)
                if not pid:
                    continue
                row = rows.setdefault((pid, r.game_id), [r.game_id, TEAM.get(r.team, r.team), {}])
                for key, n, share in (("osn", r.offense_snaps, r.offense_pct), ("dsn", r.defense_snaps, r.defense_pct),
                                      ("ssn", r.st_snaps, r.st_pct)):
                    if clean(n):
                        row[2][key] = int(n)
                        row[2][key + "p"] = round(float(share) * 100)
        if s >= 2018:
            for kind, cols in ADV.items():
                try:
                    adv = pd.read_parquet(fetch(f"https://github.com/nflverse/nflverse-data/releases/download/pfr_advstats/advstats_week_{kind}_{s}.parquet", cache, f"advstats_week_{kind}_{s}.parquet"))
                except Exception as e:
                    print("no advanced stats", kind, s, e)
                    continue
                for r in adv.to_dict("records"):
                    pid = by_pfr.get(r.get("pfr_player_id"))
                    if not pid:
                        continue
                    vals = {k: clean(r.get(c), 1) for k, c in cols.items()}
                    vals = {k: v for k, v in vals.items() if v}
                    if vals:
                        row = rows.setdefault((pid, r["game_id"]), [r["game_id"], TEAM.get(r["team"], r["team"]), {}])
                        for k, v in vals.items():
                            row[2][k] = row[2].get(k, 0) + v
        for (pid, _), row in rows.items():
            logs.setdefault(pid, []).append(row)

        reg = week[week.season_type == "REG"]
        last_team = reg.sort_values("week").groupby("player_id").team.last().to_dict()
        # Games played and snaps, so made-up stats can divide by them.
        reg_games = set(reg.game_id)
        played = {}
        adv_keys = {k for cols in ADV.values() for k in cols}
        for (pid, gid), row in rows.items():
            if gid not in reg_games:
                continue
            t = played.setdefault(pid, {"games": 0})
            t["games"] += 1
            for key in adv_keys:
                if row[2].get(key):
                    t[key] = round(t.get(key, 0) + row[2][key], 1)
            for key in ("osn", "dsn", "ssn"):
                if row[2].get(key):
                    t[key] = t.get(key, 0) + row[2][key]
        leaders = []
        for r in totals(reg, "player_id").to_dict("records"):
            pid = r["player_id"]
            name, pos = info.get(pid, (pid, None))
            stats = stats_of(r)
            if stats:
                stats.update(played.get(pid, {}))
            if stats:
                leaders.append([pid, name, clean(pos), last_team.get(pid), stats])
        team_rows = [[r["game_id"], r["team"], r["opponent_team"], r["season_type"],
                      {**stats_of(r), **(situations or {}).get((r["game_id"], r["team"]), {}), **official_yards(r)}]
                     for r in team_week.to_dict("records")]
        write(f"{out}/season/{s}.json", {"players": leaders, "teams": team_rows})
        print(s, "totals", len(leaders), "players", flush=True)
    for pid, rows in logs.items():
        write(f"{out}/log/{pid}.json", sorted(rows, key=lambda r: r[0]))
    contracts(out, cache, seasons[-1])


def contracts(out, cache, season):
    c = pd.read_parquet(fetch(f"{REL}/contracts/historical_contracts.parquet", cache))
    c = c[c.is_active & c.gsis_id.notna()].sort_values("year_signed")
    table = {}
    for r in c.itertuples(index=False):
        year = next((y for y in (r.season_history if r.season_history is not None else []) if str(y.get("year")) == str(season)), {})
        # Money is in millions of dollars.
        table[r.gsis_id] = {"signed": clean(r.year_signed), "years": clean(r.years), "value": clean(r.value, 3),
                            "apy": clean(r.apy, 3), "gtd": clean(r.guaranteed, 3), "cap": clean(year.get("cap_number"), 3),
                            "base": clean(year.get("base_salary"), 3), "season": season}
    write(f"{out}/meta/contracts.json", table)
    print("contracts", len(table), flush=True)
