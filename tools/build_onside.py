"""Every onside kick and who recovered it, for data/meta/onside.json.

Kickoffs are left out of the play shards, so Ask reads these from their own file.
In nflverse, a kickoff's posteam is the RECEIVING team and defteam is the kicking team.
"""
from common import TEAM

COLS = ["season", "posteam", "defteam", "qtr", "desc", "kickoff_attempt", "own_kickoff_recovery"]
OUT_COLS = ["season", "kick", "recv", "qtr", "got"]


def onside_rows(df):
    k = df[(df.kickoff_attempt == 1) & df.desc.str.contains("onside", case=False, na=False)]
    # A kick wiped out by a penalty is re-kicked, so it isn't an attempt.
    k = k[~k.desc.str.contains("No Play", na=False)]
    return [[int(r.season), TEAM.get(r.defteam, r.defteam), TEAM.get(r.posteam, r.posteam), int(r.qtr), int(r.own_kickoff_recovery == 1)]
            for r in k.itertuples(index=False)]
