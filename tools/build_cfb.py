"""College history for the Power 4 and Notre Dame, from sportsdataverse (ESPN play-by-play).

Writes play shards for teams and players, plus season totals and game logs built from the same plays.
"""
import datetime, pathlib, re
import pandas as pd
import pyarrow.parquet as pq
from common import fetch, clean, write

URL = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_cfb_pbp/play_by_play_{}.parquet"
# ESPN team id -> code used by the app, read from the same list the app uses.
SCHOOLS_JS = pathlib.Path(__file__).resolve().parent.parent / "js" / "data" / "schools.js"
TEAMS = {int(i): code for i, code in re.findall(r"id: '(\d+)', abbr: '([^']+)'", SCHOOLS_JS.read_text())}
CODES = set(TEAMS.values())
CONFS = {int(i): conf for i, conf in re.findall(r"id: '(\d+)'.*?conf: '([^']+)'", SCHOOLS_JS.read_text())}
NFL = set("ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split())
YEARS = 6
ONE = ["solo_tackle_1", "tackle_with_assist_1", "assist_tackle_1", "assist_tackle_2", "tackle_for_loss_1", "tackle_for_loss_2",
       "interception", "pass_breakup", "fumble_forced", "fumble", "penalty", "fg_kicker", "punter"]
COLS = ["game_id", "week", "season_type", "homeTeamId", "awayTeamId", "homeTeamAbbrev", "awayTeamAbbrev",
        "homeTeamName", "awayTeamName", "homeFinalScore", "awayFinalScore", "wallclock", "start.team.id", "start.down",
        "start.distance", "start.yardsToEndzone", "start.pos_score_diff", "period.number", "clock.minutes",
        "clock.seconds", "drive.id", "type.text", "text", "statYardage", "EPA", "rush", "pass", "sack",
        "penalty_no_play", "touchdown", "int", "game_play_number", "rusher_player_name", "passer_player_name",
        "receiver_player_name", "rusher_player_id", "passer_player_id", "receiver_player_id", "sack_player_id",
        "sack_player_id2", "sack_player_name", "sack_player_name2", "penalty_team_id",
        # The source's own readings; the play text and statYardage are not reliable on turnovers and returns.
        "yds_rushed", "yds_receiving", "yds_sacked", "yds_punted", "int_turnover", "pos_fumble_lost", "def_fumble_lost",
        "first_down_earned", "yds_penalty"]
COLS += [f"{k}_player_{f}" for k in ONE for f in ("id", "name")]
PLAY_COLS = "g off q sec dn tg yl sd t f rl rg pl pd air yac yds epa cpoe dr pa ru re desc".split()


def text_of(v):
    return v if isinstance(v, str) and v else None


def person(r, key, suffix=""):
    """(id, name) for one of the source's player columns. Falls back to the name when there is no athlete id."""
    name = text_of(r.get(f"{key}_player_name{suffix}"))
    num = clean(r.get(f"{key}_player_id{suffix}"))
    if not name:
        return None
    # Box-score rows like "TEAM", "- Team" or a school name carry no athlete id and are not people.
    if num in (None, "") and (len(re.findall(r"[A-Za-z]{2,}", name)) < 2 or re.search(r"\bteam\b|^\W|recovered|marks\.", name, re.I)):
        return None
    pid = f"c{int(float(num))}" if num not in (None, "") else "c-" + re.sub(r"[^a-z]+", "-", name.lower()).strip("-")
    return pid, name.strip()


def play_type(r, text):
    kind = str(r["type.text"])
    if "Kickoff" in kind or "Penalty" in kind or "Timeout" in kind or "End " in kind:
        return None
    if "Punt" in kind:
        return "u"
    if "Field Goal" in kind:
        return "f"
    if r["sack"] or ("Fumble" in kind and "sacked for loss" in text):  # strip-sacks are often unflagged
        return "s"
    if "kneel" in text.lower():
        return "k"
    if "spike" in text.lower():
        return "x"
    if r["pass"]:
        return "p"
    return "r" if r["rush"] else None


def direction(text, t):
    """Newer play text says 'rush left' or 'pass complete short right'; older text often says neither."""
    low = text.lower()
    if t == "p":
        m = re.search(r"\b(short|deep)\s+(left|middle|right)", low)
        return (None, m.group(1)[0], m.group(2)[0]) if m else (None, None, None)
    m = re.search(r"\b(?:rush|run)\s+(?:up the\s+)?(left|middle|right)", low)
    return (m.group(1)[0] if m and t == "r" else None, None, None)


class Season:
    """Totals for one year, keyed the same way as the NFL season files."""

    def __init__(self):
        self.players = {}  # (player, game) -> [team, name, role counts, stats]
        self.teams = {}    # (game, team) -> [opponent, type, stats]

    def add(self, who, gid, team, role, **stats):
        row = self.players.setdefault((who[0], gid), [team, who[1], {}, {}])
        row[2][role] = row[2].get(role, 0) + 1
        for k, v in stats.items():
            row[3][k] = row[3].get(k, 0) + v

    def team(self, gid, team, opp, kind, **stats):
        row = self.teams.setdefault((gid, team), [opp, kind, {}])
        for k, v in stats.items():
            row[2][k] = row[2].get(k, 0) + v


def credit(season, r, t, gid, off, deff, kind, yards, complete, td, pick, lost, pa, ru, re_):
    """Box-score style counting for one play."""
    def both(who, side, opp, role, **stats):
        season.team(gid, side, opp, kind, **stats)
        if who and side in CODES:
            season.add(who, gid, side, role, **stats)

    if t in "rk":
        both(ru, off, deff, "RB", car=1, ryds=yards, rtd=int(td and not lost))
    elif t == "p":
        both(pa, off, deff, "QB", att=1, cmp=int(complete), pyds=yards, ptd=int(td and complete), int=int(pick))
        if re_:
            both(re_, off, deff, "WR", tgt=1, rec=int(complete), recyds=yards, rectd=int(td and complete))
    elif t == "s":
        both(pa, off, deff, "QB", sacked=1, car=1, ryds=yards)  # college rule: a sack is a rush
        sackers = [p for p in (person(r, "sack"), person(r, "sack", "2")) if p]
        season.team(gid, deff, off, kind, sk=1)
        for who in sackers:
            if deff in CODES:
                season.add(who, gid, deff, "DEF", sk=1 / len(sackers))
    if t == "f":
        made = "Good" in str(r["type.text"]) and "Missed" not in str(r["type.text"])
        dist = int(yards) if yards else 0
        who = person(r, "fg_kicker")
        both(who, off, deff, "K", fga=1, fgm=int(made))
        if who and off in CODES and made and dist:
            row = season.players[(who[0], gid)][3]
            row["fglong"] = max(row.get("fglong", 0), dist)
    if t == "u":
        who = person(r, "punter")
        dist = int(clean(r.get("yds_punted")) or 0)  # the distance in the play text, before any return
        both(who, off, deff, "P", punts=1, puntyds=dist)
        if who and off in CODES and dist:
            row = season.players[(who[0], gid)][3]
            row["puntlong"] = max(row.get("puntlong", 0), dist)
    if lost:
        who = person(r, "fumble")
        if who and off in CODES:
            for stat in ("fum", "fuml"):
                season.add(who, gid, off, "RB", **{stat: 1})
    for key, stat in (("solo_tackle_1", "solo"), ("tackle_with_assist_1", "twa"), ("assist_tackle_1", "ast"),
                      ("assist_tackle_2", "ast"), ("tackle_for_loss_1", "tfl"), ("tackle_for_loss_2", "tfl"),
                      ("interception", "dint"), ("pass_breakup", "pd"), ("fumble_forced", "ff")):
        who = person(r, key)
        if who:
            both(who, deff, off, "DEF", **{stat: 1})


def situation(season, drives, t, gid, off, deff, kind, yards, moved, td, lost, pick, down, spot, epa, drive, complete):
    """The team numbers that aren't player stats, from the offense's side (same names as build_team.py)."""
    if t in "uf":
        drives.setdefault((gid, off, deff, kind, drive), [False, False])
        return
    if t not in "rpskx":
        return
    info = drives.setdefault((gid, off, deff, kind, drive), [False, False]) if t != "k" else [False, False]
    scored = td and not (lost or pick)
    stats = {"tyds": yards}
    if t in "rk":
        stats.update(gry=yards, runs=1)
    elif t == "s":
        stats.update(gry=yards, runs=1, sackruns=1, dbk=1)
    else:
        stats.update(npyds=yards, dbk=1)
    if t in "rps":
        stats["snp"] = 1
        if epa is not None:
            stats.update(epa=epa, succ=int(epa > 0))
        info[1] = info[1] or (spot is not None and spot <= 20)
        if (complete and yards >= 20) or (t == "r" and yards >= 10):
            stats["expl"] = 1
    got = bool(moved or scored)
    if down in (3, 4) and t != "k":
        stats[f"d{down}a"] = 1
        stats[f"d{down}c"] = int(got)
    info[0] = info[0] or scored
    season.team(gid, off, deff, kind, **stats)


def yes(v):
    return v is True or v == 1


def possession(season, r, gid, home, away, kind):
    """First downs and lost fumbles, from every row (special teams included)."""
    tid = clean(r["start.team.id"])
    if tid is None:
        return
    off, deff = (home, away) if int(tid) == int(r["homeTeamId"]) else (away, home)
    if yes(r.get("first_down_earned")):
        season.team(gid, off, deff, kind, fd=1)
    if yes(r.get("pos_fumble_lost")):
        season.team(gid, off, deff, kind, fuml=1)
    if yes(r.get("def_fumble_lost")):
        season.team(gid, deff, off, kind, fuml=1)


def gained(r, column):
    v = clean(r.get(column), 1)
    return int(clean(r["statYardage"]) or 0) if v is None else int(v)


def flag_penalty(totals, r, gid, home, away, kind, flagged):
    """Counts accepted penalties against the flagged team, and notes who it was."""
    tid = clean(r.get("penalty_team_id"))
    low = (text_of(r["text"]) or "").lower()
    if tid in (None, "") or "declined" in low or "offsetting" in low:
        return
    home_side = int(float(tid)) == int(r["homeTeamId"])
    if not home_side and int(float(tid)) != int(r["awayTeamId"]):
        return
    team, opp = (home, away) if home_side else (away, home)
    totals.team(gid, team, opp, kind, pen=1, penyds=int(clean(r.get("yds_penalty"), 1) or 0))
    name = text_of(r.get("penalty_player_name"))
    if name and team in CODES:
        flagged.append((name.strip(), team, gid))


def build_cfb(out, cache, season, drop=()):
    """drop: conferences to leave out to save space. Their names stay known; their history isn't written."""
    global CODES
    kept = [tid for tid in TEAMS if CONFS[tid] not in drop]
    CODES = {TEAMS[tid] for tid in kept}
    games, people, done = {}, {}, []
    player_shards, logs = {}, {}
    for year in range(season - YEARS + 1, season + 1):
        try:
            path = fetch(URL.format(year), cache, f"cfb_{year}.parquet")
        except Exception as e:
            print("no college plays for", year, e)
            continue
        have = set(pq.ParquetFile(path).schema.names)
        df = pd.read_parquet(path, columns=[c for c in COLS if c in have])
        df = df[df.homeTeamId.isin(kept) | df.awayTeamId.isin(kept)].sort_values(["game_id", "game_play_number"])
        done.append(year)
        totals, team_shards, flagged, drives = Season(), {}, [], {}
        for r in df.to_dict("records"):
            gid = f"c{int(r['game_id'])}"
            sides = []
            for key in ("home", "away"):
                tid = int(r[f"{key}TeamId"])
                code = TEAMS.get(tid)
                if not code:
                    code = str(r[f"{key}TeamAbbrev"])
                    # An opponent from outside the list must not share a code with a listed school or an NFL team.
                    if code in TEAMS.values() or code in NFL:
                        code = f"{code}-{tid}"
                sides.append(code)
            home, away = sides
            stamp = text_of(r["wallclock"])
            if gid not in games or (games[gid]["date"] is None and stamp):
                when = None
                if stamp:
                    # Kickoff in US Eastern terms is close enough to name the calendar day.
                    when = datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00")) - datetime.timedelta(hours=5)
                post = str(r["season_type"]).lower().startswith("post")
                games[gid] = {"id": gid, "season": year, "week": int(r["week"]), "type": "POST" if post else "REG",
                              "date": when.date().isoformat() if when else None, "time": when.strftime("%H:%M") if when else None,
                              "home": home, "away": away, "hs": clean(r["homeFinalScore"]), "as": clean(r["awayFinalScore"]),
                              "espn": str(int(r["game_id"])), "names": {home: r["homeTeamName"], away: r["awayTeamName"]}}
            flag_penalty(totals, r, gid, home, away, games[gid]["type"], flagged)
            possession(totals, r, gid, home, away, games[gid]["type"])
            if r["penalty_no_play"] is True or clean(r["start.team.id"]) is None:
                continue
            text = (text_of(r["text"]) or "").split("(Original Play")[0]  # after a review only the final ruling counts
            t = play_type(r, text)
            if t is None:
                continue
            off_home = int(r["start.team.id"]) == int(r["homeTeamId"])
            off, deff = (home, away) if off_home else (away, home)
            kind = games[gid]["type"]
            rl, pl, pd_ = direction(text, t)
            low = text.lower()
            pick = yes(r.get("int_turnover")) or r["int"] is True
            complete = t == "p" and "incomplete" not in low and "intercept" not in low and not pick
            yards = gained(r, "yds_sacked" if t == "s" else "yds_receiving" if t == "p" else "yds_rushed")
            if t == "p" and not complete:
                yards = 0
            if t == "s" and clean(r.get("yds_sacked"), 1) is None:
                loss = re.search(r"sacked for loss of (\d+)", low)
                if loss:
                    yards = -int(loss.group(1))  # otherwise the listed yardage stands (grounding is a rush loss too)
            lost = yes(r.get("pos_fumble_lost"))
            td = bool(r["touchdown"] is True)
            distance = clean(r["start.distance"])
            # The source's first-down column is mostly empty, so work it out from the gain.
            moved = t in "rpcs" and distance and yards >= distance and not (pick or lost)
            pa = person(r, "passer") if t in "psx" else None
            if t == "s" and not pa:
                pa = person(r, "rusher") or person(r, "fumble")
            ru = person(r, "rusher") if t in "rkc" else None
            re_ = person(r, "receiver") if t in "psx" else None
            credit(totals, r, t, gid, off, deff, kind, yards, complete, td, pick, lost, pa, ru, re_)
            situation(totals, drives, t, gid, off, deff, kind, yards, moved or yes(r.get("first_down_earned")), td, lost, pick, clean(r["start.down"]),
                      clean(r["start.yardsToEndzone"]), clean(r["EPA"], 2), str(r["drive.id"]), complete)
            flags = (1 * ("shotgun" in low) + 2 * ("no huddle" in low) + 4 * complete + 8 * td + 16 * pick + 32 * lost + 64 * bool(moved))
            mins, secs = clean(r["clock.minutes"]), clean(r["clock.seconds"])
            row = [gid, off, clean(r["period.number"]), (mins or 0) * 60 + (secs or 0), clean(r["start.down"]) or None, distance,
                   clean(r["start.yardsToEndzone"]), clean(r["start.pos_score_diff"]), t, int(flags), rl, None, pl, pd_,
                   None, None, yards, clean(r["EPA"], 2), None, str(r["drive.id"])]
            entry = ((pa, ru, re_), row, re.sub(r"^\(\d+:\d+\)\s*", "", text))
            for code in (home, away):
                if code in CODES:
                    team_shards.setdefault(f"{code}_{year}", []).append(entry)
            if off in CODES:
                for who in dict.fromkeys(p for p in (pa, ru, re_) if p):
                    player_shards.setdefault(who[0], []).append(entry)

        for name, entries in team_shards.items():
            write_shard(f"{out}/cfb/teams/{name}.json", entries)
        for (gid, off, deff, kind, _), (scored, near) in drives.items():
            totals.team(gid, off, deff, kind, drv=1, rzt=int(near), rztd=int(near and scored))
        finish_year(out, year, totals, games, people, logs, flagged)
        print("college", year, len(games), "games so far", flush=True)

    for pid, entries in player_shards.items():
        write_shard(f"{out}/cfb/players/{pid}.json", entries)
    for pid, rows in logs.items():
        write(f"{out}/cfb/log/{pid}.json", sorted(rows, key=lambda r: r[0]))
    write_meta(out, games, people, done, season, drop)


def finish_year(out, year, totals, games, people, logs, flagged):
    """Turns one year's per-game counts into season totals, game logs and player records."""
    rows = totals.players
    # Penalties name a player but carry no id, so match them to someone already seen on that team.
    ids = {(name, team): pid for (pid, _), (team, name, *_rest) in rows.items()}
    for name, team, gid in flagged:
        pid = ids.get((name, team))
        if pid:
            stats = rows.setdefault((pid, gid), [team, name, {}, {}])[3]
            stats["pen"] = stats.get("pen", 0) + 1

    season_totals = {}
    for (pid, gid), (team, name, roles, stats) in rows.items():
        stats = {k: round(v, 1) for k, v in stats.items() if v}
        logs.setdefault(pid, []).append([gid, team, stats])
        p = people.setdefault(pid, {"name": name, "teams": {}, "roles": {}})
        p["teams"].setdefault(team, set()).add(year)
        for role, n in roles.items():
            p["roles"][role] = p["roles"].get(role, 0) + n
        if games[gid]["type"] != "REG":
            continue
        sums = season_totals.setdefault(pid, [name, team, {}])
        sums[1] = team
        sums[2]["games"] = sums[2].get("games", 0) + 1
        for k, v in stats.items():
            sums[2][k] = max(sums[2].get(k, 0), v) if k in ("fglong", "puntlong") else round(sums[2].get(k, 0) + v, 1)
    write(f"{out}/cfb/season/{year}.json", {
        "players": [[pid, name, None, team, stats] for pid, (name, team, stats) in season_totals.items()],
        "teams": [[gid, team, opp, kind, {k: round(v, 2) for k, v in stats.items()}] for (gid, team), (opp, kind, stats) in totals.teams.items()]})


def write_shard(path, entries):
    table, index, rows = [], {}, []
    for who, row, text in entries:
        refs = []
        for p in who:
            if p is None:
                refs.append(None)
                continue
            if p[0] not in index:
                index[p[0]] = len(table)
                table.append(list(p))
            refs.append(index[p[0]])
        rows.append(row + refs + [text])
    write(path, {"cols": PLAY_COLS, "players": table, "rows": rows})


def write_meta(out, games, people, done, season, drop=()):
    cols = "id season week type date time home away hs as roof surface temp wind stadium div hrest arest espn".split()
    write(f"{out}/cfb/meta/games.json", {"cols": cols, "rows": [[g.get(c) if c != "div" else 0 for c in cols] for g in games.values()]})
    pcols = "id name first lname pos team jersey college born height weight dyear dround dpick dteam exp rookie last espn headshot teams def vol".split()
    rows = []
    for pid, p in people.items():
        parts = p["name"].split(" ")
        history = sorted(([t, min(y), max(y)] for t, y in p["teams"].items()), key=lambda h: h[2])
        latest = history[-1]
        main = max(p["roles"], key=p["roles"].get) if p["roles"] else "DEF"
        row = dict(id=pid, name=p["name"], first=parts[0], lname=" ".join(parts[1:]), pos=main, team=latest[0],
                   rookie=min(h[1] for h in history), last=latest[2], teams=history, vol=sum(p["roles"].values()),
                   espn=pid[1:] if pid[1:].isdigit() else None)
        rows.append([row.get(c) for c in pcols])
    write(f"{out}/cfb/meta/players.json", {"cols": pcols, "rows": rows})
    names = {}
    for g in games.values():
        names.update(g["names"])
    write(f"{out}/cfb/meta/manifest.json", {
        "built": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), "seasons": done,
        "latest": {"season": done[-1] if done else season,
                   "week": max([g["week"] for g in games.values() if g["season"] == season], default=0)},
        "teamNames": names, "dropped": list(drop)})
    print("college players", len(rows), flush=True)
