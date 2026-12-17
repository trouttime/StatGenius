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
      ...conditions(g),
    });
  }
  return out;
}

export function conditions(g) {
  const hour = g.time ? Number(g.time.split(':')[0]) : null;
  return {
    roof: g.roof, surface: g.surface, tempF: g.temp, windMph: g.wind,
    primetime: hour == null ? null : hour >= 19, stadium: g.stadium ?? null, month: g.date ? Number(g.date.slice(5, 7)) : null, division: !!g.div,
    restDays: { [g.home]: g.hrest, [g.away]: g.arest },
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
    return {
      manifest, version: v, ep,
      games: new Map(toObjects(games).map((g) => [g.id, g])),
      players: toObjects(players),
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
