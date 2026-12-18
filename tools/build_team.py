"""Per-game team numbers that the weekly totals don't carry: conversions, red zone, drives, time of possession.

Everything is from the offense's side. The app gets a team's defense by reading the opponent's row.
"""
import pandas as pd
from common import TEAM

COLS = """third_down_converted third_down_failed fourth_down_converted fourth_down_failed first_down_penalty
fixed_drive_result drive_time_of_possession two_point_conv_result posteam_score posteam_score_post total_home_score
total_away_score success rush_attempt pass_attempt home_team away_team play_id""".split()


def clock(v):
    try:
        m, s = str(v).split(":")
        return int(m) * 60 + int(s)
    except ValueError:
        return 0


def team_games(df):
    """{(game_id, team): stats}"""
    out = {}
    two = df.two_point_attempt == 1
    snap = df[~two & ((df.rush_attempt == 1) | (df.pass_attempt == 1)) & df.posteam.notna()]
    graded = snap[snap.play_type.isin(["run", "pass"])]

    # Who scored first: the first play that starts with a non-zero score (the score shown is from before the play).
    ordered = df[df.total_home_score.notna() & df.total_away_score.notna()].sort_values(["game_id", "play_id"])
    started = ordered[(ordered.total_home_score > 0) | (ordered.total_away_score > 0)].groupby("game_id").head(1)
    for r in started.itertuples(index=False):
        home_first = r.total_home_score > 0
        for team, flag in ((r.home_team, home_first), (r.away_team, not home_first)):
            out.setdefault((r.game_id, TEAM.get(team, team)), {})["sf"] = int(flag)

    def put(series, key):
        for (gid, team), v in series.items():
            out.setdefault((gid, TEAM.get(team, team)), {})[key] = round(float(v), 2)

    def count(frame, mask, key):
        put(frame[mask].groupby(["game_id", "posteam"]).size(), key)

    def total(frame, column, key):
        put(frame.groupby(["game_id", "posteam"])[column].sum(), key)

    keys = ["game_id", "posteam"]
    put(graded.groupby(keys).size(), "snp")
    total(graded, "epa", "epa")
    total(graded, "success", "succ")
    count(snap, snap.rush_attempt == 1, "runs")
    count(snap, snap.pass_attempt == 1, "dbk")
    count(snap, ((snap.complete_pass == 1) & (snap.passing_yards >= 20))
          | (snap.rusher_player_id.notna() & (snap.rushing_yards >= 10)), "expl")

    real = df[df.posteam.notna() & ~two]
    for col, key in (("third_down_converted", "d3c"), ("fourth_down_converted", "d4c")):
        count(real, real[col] == 1, key)
    count(real, (real.third_down_converted == 1) | (real.third_down_failed == 1), "d3a")
    count(real, (real.fourth_down_converted == 1) | (real.fourth_down_failed == 1), "d4a")
    # Fourth-down decisions: going for it (above), punting and kicking. Together they are what a coach chose on 4th down.
    count(real, (real.down == 4) & (real.play_type == "punt"), "d4p")
    count(real, (real.down == 4) & (real.play_type == "field_goal"), "d4k")
    count(real, (real.first_down_rush == 1) | (real.first_down_pass == 1) | (real.first_down_penalty == 1), "fd")
    tries = df[two & df.posteam.notna()]
    count(tries, tries.two_point_conv_result.notna(), "tpa")
    count(tries, tries.two_point_conv_result == "success", "tpm")

    # Drives: anything with a snap (kneel-downs included, as the official count does), punt or field goal.
    drive = ["game_id", "posteam", "fixed_drive"]
    live = df[df.posteam.notna() & df.fixed_drive.notna()]
    used = live[live.play_type.isin(["run", "pass", "punt", "field_goal", "qb_kneel", "qb_spike"])].groupby(drive).size().index
    info = live.groupby(drive).agg(result=("fixed_drive_result", "first"), held=("drive_time_of_possession", "first"),
                                   start=("posteam_score", "min"), end=("posteam_score_post", "max"))
    held = info.held.map(clock).groupby(level=[0, 1]).sum()
    put(held, "top")
    info = info.loc[info.index.isin(used)]
    put(info.groupby(level=[0, 1]).size(), "drv")
    put((info.end - info.start).clip(lower=0).groupby(level=[0, 1]).sum(), "dpts")
    near = graded[graded.yardline_100 <= 20].groupby(drive).size().index
    trips = info.loc[info.index.isin(near)]
    put(trips.groupby(level=[0, 1]).size(), "rzt")
    put((trips.result == "Touchdown").groupby(level=[0, 1]).sum(), "rztd")

    # Points by quarter, from the running score.
    for gid, g in df.groupby("game_id"):
        for side in ("home", "away"):
            team = g[f"{side}_team"].iloc[0]
            before = 0
            for q, part in g.groupby("qtr"):
                now = part[f"total_{side}_score"].max()
                if pd.isna(now):
                    continue
                key = f"q{int(q)}" if q <= 4 else "qot"
                row = out.setdefault((gid, TEAM.get(team, team)), {})
                row[key] = row.get(key, 0) + int(now - before)
                before = now
    return out
