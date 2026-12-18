// Loads the historical shards built by tools/build_data.py and turns rows into the unified Play shape.
const TYPES = { r: 'run', p: 'pass', s: 'sack', c: 'scramble', k: 'kneel', x: 'spike', f: 'fg', u: 'punt' };
const WORD = { l: 'left', m: 'middle', r: 'right', s: 'short', d: 'deep', e: 'end', t: 'tackle', g: 'guard' };

export const toObjects = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));

export function decodeShard(shard, games) {
  const col = Object.fromEntries(shard.cols.map((c, i) => [c, i]));
  const who = (ref) => (ref == null ? null : { id: shard.players[ref][0], name: shard.players[ref][1] });
  const out = [];
  for (const r of shard.rows) {
    const g = games.get(r[col.g]);
    if (!g) continue;
    const off = r[col.off];
    const f = r[col.f];
    const q = r[col.q];
    const epa = r[col.epa];
    out.push({
      src: 'hist', league: 'nfl', gameId: g.id, season: g.season, week: g.week, date: g.date, seasonType: g.type,
      offense: off, defense: off === g.home ? g.away : g.home, home: g.home, away: g.away, isHome: off === g.home,
      quarter: q, clockSec: r[col.sec], gameSecLeft: Math.max(0, 4 - q) * 900 + (q <= 4 ? r[col.sec] : 0),
      down: r[col.dn], toGo: r[col.tg], yardline100: r[col.yl], scoreDiff: r[col.sd], playType: TYPES[r[col.t]],
      shotgun: !!(f & 1), noHuddle: !!(f & 2), complete: !!(f & 4), touchdown: !!(f & 8), interception: !!(f & 16),
      fumbleLost: !!(f & 32), firstDown: !!(f & 64),
      runLocation: WORD[r[col.rl]] || null, runGap: WORD[r[col.rg]] || null,
      passLength: WORD[r[col.pl]] || null, passLocation: WORD[r[col.pd]] || null,
      airYards: r[col.air], yac: r[col.yac], yards: r[col.yds], epa, cpoe: r[col.cpoe], success: epa == null ? null : epa > 0,
      drive: r[col.dr], rusher: who(r[col.ru]), passer: who(r[col.pa]), receiver: who(r[col.re]), desc: r[col.desc],
      defenders: col.df == null || !r[col.df] ? null : r[col.df].map(([ref, code]) => ({ id: shard.players[ref][0], name: shard.players[ref][1], code })),
      ...conditions(g),
    });
  }
  return out;
}

// Adds each team's result in its previous game to every game (prev[team] = 'W' | 'L' | 'T' | null).
export function withHistory(map) {
  const last = new Map();
  const done = (g) => g.hs != null && g.as != null;
  for (const g of [...map.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    g.prev = { [g.home]: last.get(g.home) ?? null, [g.away]: last.get(g.away) ?? null };
    if (!done(g)) continue;
    last.set(g.home, g.hs > g.as ? 'W' : g.hs < g.as ? 'L' : 'T');
    last.set(g.away, g.as > g.hs ? 'W' : g.as < g.hs ? 'L' : 'T');
  }
  return map;
}

export function conditions(g) {
  const hour = g.time ? Number(g.time.split(':')[0]) : null;
  return {
    roof: g.roof, surface: g.surface, tempF: g.temp, windMph: g.wind,
    primetime: hour == null ? null : hour >= 19, kickoff: hour == null ? null : hour < 15 ? 'early' : hour < 19 ? 'late' : 'night', stadium: g.stadium ?? null, month: g.date ? Number(g.date.slice(5, 7)) : null, weekday: g.date ? new Date(`${g.date}T12:00:00Z`).getUTCDay() : null, division: !!g.div,
    restDays: { [g.home]: g.hrest, [g.away]: g.arest },
    prevResult: g.prev || null, margin: g.hs == null || g.as == null ? null : { [g.home]: g.hs - g.as, [g.away]: g.as - g.hs },
  };
}

// `read(path)` returns parsed JSON; the app passes a fetch, tests pass a file reader.
export function makeStore(read, base = 'data') {
  let meta = null;
  const shards = new Map();
  async function load() {
    const manifest = await read(`${base}/meta/manifest.json`, true);
    const v = `?v=${encodeURIComponent(manifest.built)}`;
    const names = base === 'data' ? ['games', 'players', 'ep_table'] : ['games', 'players'];
    const [games, players, ep = null] = await Promise.all(names.map((n) => read(`${base}/meta/${n}.json${v}`)));
    // Players from 1999-2009 who never appear in the play-by-play, so retired stars can still be found by name.
    const old = base === 'data' ? await read(`${base}/history/players.json${v}`).catch(() => null) : null;
    const known = new Set(players.rows.map((r) => r[0]));
    const retired = old ? toObjects(old).filter((p) => !known.has(p.id)).map((p) => ({ ...p, hist: true, vol: 0, teams: [], jersey: null, exp: 0 })) : [];
    // Career leaders from earlier eras who have no season lines here: findable by name, answered from the leader lists.
    const lead = base === 'data' ? await read(`${base}/history/leaders.json${v}`).catch(() => null) : null;
    const have = new Set([...players.rows.map((r) => r[1]), ...retired.map((p) => p.name)].map((n) => String(n).toLowerCase().replace(/[^a-z]/g, '')));
    const gone = new Map();
    for (const raw of Object.values(lead?.lists || {})) {
      for (const row of raw.split(';')) {
        const [, name, , , pos] = row.split('|');
        const key = String(name).toLowerCase().replace(/[^a-z]/g, '');
        if (!name || have.has(key) || gone.has(key)) continue;
        const [first, ...rest] = name.split(' ');
        gone.set(key, { id: `L:${name}`, name, first, lname: rest.join(' ') || first, pos: pos || null, team: null, last: 0, hist: true, leaderOnly: true, vol: 0, teams: [], jersey: null, exp: 0 });
      }
    }
    retired.push(...gone.values());
    return {
      manifest, version: v, ep,
      games: withHistory(new Map(toObjects(games).map((g) => [g.id, g]))),
      players: [...toObjects(players), ...retired],
    };
  }
  const files = new Map();
  return {
    // Any other data file (season totals, game logs, contracts), or null if there isn't one.
    async file(path) {
      const m = await this.meta();
      if (!files.has(path)) {
        files.set(path, read(`${base}/${path}.json${m.version}`)
          .catch((e) => { if (e.status === 404 || e.code === 'ENOENT') return null; files.delete(path); throw e; }));
      }
      return files.get(path);
    },
    meta() {
      meta ||= load().catch((e) => { meta = null; throw e; });
      return meta;
    },
    // A missing shard means the player or team has no plays there.
    async shard(path) {
      const m = await this.meta();
      if (!shards.has(path)) {
        shards.set(path, read(`${base}/${path}.json${m.version}`)
          .then((s) => decodeShard(s, m.games))
          .catch((e) => { if (e.status === 404 || e.code === 'ENOENT') return []; shards.delete(path); throw e; }));
      }
      return shards.get(path);
    },
  };
}

export async function fetchRead(path, fresh) {
  const res = await fetch(path, fresh ? { cache: 'no-store' } : undefined);
  if (!res.ok) throw Object.assign(new Error(`Could not load ${path} (${res.status})`), { status: res.status });
  return res.json();
}
