"""Defender events by quarter, from play-by-play. Season stat files have no quarters, so this fills them in.

Result: {(player_id, game_id): {"team": defending team, "sk_q2": 1, ...}} for quarters 1-5 (5 = overtime).
Keys match the weekly totals: sk, tfl, qbh, dint (interceptions), pd, ff, solo, twa, ast.
"""
import pandas as pd

GROUPS = {
    "sk": ["sack_player_id"], "tfl": ["tackle_for_loss_1_player_id", "tackle_for_loss_2_player_id"],
    "qbh": ["qb_hit_1_player_id", "qb_hit_2_player_id"], "dint": ["interception_player_id"],
    "pd": ["pass_defense_1_player_id", "pass_defense_2_player_id"],
    "ff": ["forced_fumble_player_1_player_id", "forced_fumble_player_2_player_id"],
    "solo": ["solo_tackle_1_player_id", "solo_tackle_2_player_id"],
    "twa": ["tackle_with_assist_1_player_id", "tackle_with_assist_2_player_id"],
    "ast": ["assist_tackle_1_player_id", "assist_tackle_2_player_id", "assist_tackle_3_player_id", "assist_tackle_4_player_id"],
}
HALF = ["half_sack_1_player_id", "half_sack_2_player_id"]
COLS = sorted({c for v in GROUPS.values() for c in v} | set(HALF) | {"qtr", "defteam", "game_id"})


def defense_quarters(df):
    out = {}
    have = set(df.columns)
    plays = df[df.qtr.notna() & df.defteam.notna()]
    for stat, cols in list(GROUPS.items()) + [("sk", HALF)]:
        weight = 0.5 if cols is HALF else 1
        for col in cols:
            if col not in have:
                continue
            sub = plays[plays[col].notna()]
            for pid, gid, team, q, n in sub.groupby([col, "game_id", "defteam", "qtr"]).size().reset_index().itertuples(index=False):
                row = out.setdefault((pid, gid), {"team": team})
                key = f"{stat}_q{min(int(q), 5)}"
                row[key] = row.get(key, 0) + n * weight
    return out
