// Answers a made-up stat for a player or team: one value, a head-to-head, a breakdown, or a leaderboard.
import { byId } from './catalog.js';
import { specLabel } from './parse.js';
import { valueOf, show, specialize, termsOf, denLabel, idsOf } from './math.js';
const whole = (n) => n.toLocaleString('en-US');
import { playerBoxRows, teamBoxRows, playRows, merge } from './data.js';
import { leaderboard } from './leaders.js';
import { theTeam, filtersPhrase, scopePhrase } from '../describe.js';

const GAME_LEVEL = ['opponent', 'home', 'week', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'month', 'primetime', 'division', 'playoffs', 'round', 'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'result'];
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const possessive = (name) => `${name}${name.endsWith('s') ? '’' : '’s'}`;

// Which source each part needs, and whether the combination can be done at all.
function sources(q, spec) {
  const ids = idsOf(spec).filter((id) => byId[id]);
  const narrowed = Object.keys(q.filters).filter((k) => !GAME_LEVEL.includes(k));
  const playOnly = ids.filter((id) => byId[id].from === 'play');
  const boxOnly = ids.filter((id) => byId[id].from === 'box' && id !== 'salary' && id !== 'games');
  if (narrowed.length && boxOnly.length) {
    return { error: `${byId[boxOnly[0]].label[0].toUpperCase()}${byId[boxOnly[0]].label.slice(1)} are only recorded per game, so I can’t narrow them ${filtersPhrase(q.filters)}.` };
  }
  return { needsPlay: narrowed.length > 0 || playOnly.length > 0, needsBox: boxOnly.length > 0 || !narrowed.length };
}

// A quarterback's touchdown-to-interception ratio means touchdown passes.
const byRole = (spec, q) => (q.role === 'passer' && spec.den?.[0]?.id === 'int'
  ? { ...spec, num: spec.num.map((t) => (t.id === 'tds' ? { ...t, id: 'ptd' } : t)) } : spec);

const COLLEGE_MISSING = ['snaps', 'penyds', 'puntyds', 'pryds', 'kryds', 'xpm', 'air', 'yac', 'salary'];

export async function customAnswer(q, env) {
  // A made-up stat over a breakdown ("yards per target month by month"): the same stat once per column.
  if (q.compare?.by === 'split' && q.compare.values?.length && q.mode !== 'leaders') {
    const parts = [];
    for (const v of q.compare.values) {
      const a = await customAnswer({ ...q, compare: null, filters: { ...q.filters, ...v.filters } }, env);
      parts.push({ label: v.label, a });
    }
    const shown = parts.filter((p) => !p.a.empty);
    if (!shown.length) return parts[0].a;
    const num = (a) => (String(a.headline).match(/\b(?:is|was|are) (-?\d[\d,]*\.?\d*%?)/) || String(a.headline).match(/(-?\d[\d,]*\.\d+%?)/) || [])[1] || '—';
    return {
      headline: `${shown[0].a.headline.split(/ is | in /)[0]}, ${q.compare.title || 'by split'}: ${shown.map((p) => `${p.label} ${num(p.a)}`).join(', ')}.`,
      table: { head: ['', 'Value', 'Worked out'], rows: parts.map((p) => [p.label, p.a.empty ? '—' : num(p.a), p.a.empty ? 'no plays' : (p.a.line || '').slice(0, 60)]) },
      notes: parts.find((p) => !p.a.empty)?.a.notes || [], plays: [],
    };
  }
  const { store, meta, season, college } = env;
  if (meta.noData) return none('Custom stats need the stats files, which aren’t built yet.');
  if (q.spec.error) return none(q.spec.error);
  let spec = specialize(q.spec);
  if (spec.pace) spec = { ...spec, pace: college ? 12 : 17 };
  const label = specLabel(spec) + (q.side === 'defense' && !spec.name ? ' (on defense)' : '');
  const missing = college && idsOf(spec).find((id) => COLLEGE_MISSING.includes(id) && !(id === 'penyds' && q.subject?.kind === 'team'));
  if (missing) return none(`College data doesn’t record ${byId[missing].label}.`);
  const src = sources(q, spec);
  if (src.error) return none(src.error);
  const contracts = college ? null : await store.file('meta/contracts');
  spec = byRole(spec, q);

  if (q.mode === 'leaders') {
    if (!['season', 'game'].includes(q.scope.kind)) return none('Leaderboards cover one season at a time. Add a year, like “in 2025”.');
    const year = q.scope.season || season;
    return leaderboard(q, spec, label, { ...env, season: year, games: meta.games, contracts, needsPlay: src.needsPlay });
  }

  const ctx = { season, firstSeason: env.firstSeason };
  const useBox = idsOf(spec).some((id) => byId[id]?.from === 'box') || !src.needsPlay;
  const live = q.scope.kind === 'game' && env.live?.state === 'in' ? env.live : null;
  if (live && useBox && !src.needsPlay) src.needsPlay = true;
  if (live && idsOf(spec).some((id) => byId[id]?.from === 'box')) return none('Part of that stat only arrives after the game, in the box score.');

  // One row of counts per game for a subject, over a given time span.
  async function rowsFor(subject, scope) {
    const query = { ...q, scope };
    const isTeam = subject.kind === 'team';
    let plays = [];
    if (src.needsPlay) {
      if (isTeam) {
        const years = meta.manifest.seasons.filter((y) => (scope.kind === 'season' ? y === scope.season : scope.kind === 'seasons' ? y >= scope.from : true));
        plays = (await Promise.all(years.map((y) => store.shard(`teams/${subject.id}_${y}`)))).flat();
      } else plays = await store.shard(`players/${subject.id}`);
      if (live) plays = [...plays.filter((p) => p.gameId !== live.gameId), ...live.plays];
    }
    const span = live ? { ...query, scope: { kind: 'game', gameId: live.gameId } } : query;
    const fromPlays = src.needsPlay ? playRows(plays, span, ctx, isTeam ? { team: subject.id } : { id: subject.id }) : null;
    if (fromPlays && (live || !useBox)) return fromPlays;
    let box;
    if (isTeam) {
      const years = meta.manifest.seasons.filter((y) => (scope.kind === 'season' ? y === scope.season : scope.kind === 'seasons' ? y >= scope.from : scope.kind === 'lastN' || scope.kind === 'game' ? y >= season - 1 : true));
      const totals = (await Promise.all(years.map((y) => store.file(`season/${y}`)))).filter(Boolean);
      box = teamBoxRows(totals, meta.games, subject.id, query, ctx);
    } else box = playerBoxRows(await store.file(`log/${subject.id}`), meta.games, query, ctx);
    if (!fromPlays) return box;
    // Play-only counts are added to the matching box score games.
    const extra = new Map(fromPlays.map((r) => [r.g.id, r.stats]));
    return box.map((r) => {
      // Keep the box score's own numbers and take only what it doesn't have from the plays.
      const more = Object.fromEntries(Object.entries(extra.get(r.g.id) || {}).filter(([k]) => /(fd|expl|succ|epa|air|yac|^plays)$/.test(k)));
      return { g: r.g, stats: { ...r.stats, ...more } };
    });
  }

  async function measure(subject, scope, only = null) {
    let rows = only || await rowsFor(subject, scope);
    const isTeam = subject.kind === 'team';
    const bag = merge(rows.map((r) => r.stats));
    bag.seasons = new Set(rows.map((r) => r.g.season)).size;
    bag.apy = contracts?.[subject.id]?.apy || 0;
    const who = isTeam ? { team: true, side: q.side } : { team: false, role: subject.id === q.subject.id ? q.role : subject.role || q.role };
    let teamBag = null;
    if (spec.share) {
      const code = isTeam ? subject.id : subject.team;
      const ids = new Set(rows.map((r) => r.g.id));
      const theirs = await rowsFor({ kind: 'team', id: code }, scope);
      // Only the games the player appeared in.
      teamBag = merge(theirs.filter((r) => isTeam || ids.has(r.g.id)).map((r) => r.stats));
    }
    return { rows, bag, who, teamBag, ...valueOf(spec, bag, who, teamBag) };
  }

  const name = (s) => (s.kind === 'team' ? theTeam(s.id) : s.name);
  const subject = q.subject;
  const breakdownScope = spec.by === 'season' && q.scope.kind === 'season' && !q.saidScope ? { kind: 'career' } : q.scope;
  const main = await measure(subject, breakdownScope);
  if (spec.share && subject.kind === 'team') return none('A team’s share of its own total is always 100%. Ask about a player.');
  if (!main.rows.length) return none(`I have nothing for ${name(subject)} ${filtersPhrase(q.filters)} ${scopePhrase(q.scope, ctx)}.`.replace(/\s+/g, ' '));
  if (spec.num.some((t) => t.id === 'salary') && !main.bag.apy) return none(`I don’t have a contract on file for ${name(subject)}.`);
  const when = [filtersPhrase(q.filters), live ? 'today' : q.scope.kind === 'game' ? `in Week ${main.rows[0].g.week}` : scopePhrase(breakdownScope, ctx)].filter(Boolean).join(' ');
  const notes = [src.needsPlay && !useBox ? 'Counted from play-by-play.' : src.needsPlay ? 'Box scores plus play-by-play.' : 'From box scores.'];
  if (spec.share && subject.kind === 'player') notes.push(`Compared with the team in the ${main.rows.length} game${main.rows.length === 1 ? '' : 's'} he played.`);
  if (spec.pace) notes.push(`A projection over ${spec.pace} games at the current rate, not a forecast.`);
  if (spec.num.some((t) => t.id === 'salary')) notes.push('Salary is the contract’s average per year, from OverTheCap.');

  if (q.compare?.by === 'subject') {
    const other = await measure(q.compare.subject, breakdownScope);
    const parts = [...spec.num, ...(termsOf(spec, main.who) || [])].filter((t) => byId[t.id]);
    const table = { head: ['', name(subject), name(q.compare.subject)], rows: [
      ...parts.map((t) => [byId[t.id].label, byId[t.id].f(main.bag, main.who).toLocaleString('en-US'), byId[t.id].f(other.bag, other.who).toLocaleString('en-US')]),
      [label, show(main.v, spec), show(other.v, spec)],
    ] };
    const gap = main.v - other.v;
    const diffLine = spec.diff && Number.isFinite(gap) ? ` The difference is ${show(Math.abs(gap), spec)}, in favor of ${gap >= 0 ? name(subject) : name(q.compare.subject)}.` : '';
    return { headline: `${label[0].toUpperCase()}${label.slice(1)} ${when}: ${name(subject)} ${show(main.v, spec)}, ${name(q.compare.subject)} ${show(other.v, spec)}.${diffLine}`, table, notes, plays: [] };
  }

  if (spec.pace && Number.isFinite(main.v) && subject.kind === 'player') {
    const word = spec.num.length === 1 && spec.num[0].id === 'yards' ? ({ rusher: 'rushing yards', receiver: 'receiving yards', passer: 'passing yards' }[q.role] || 'yards') : label;
    const goal = Number((q.said || '').replace(/,/g, '').match(/\b(?:on pace|pace|projected|reach|hit|get|for)\D{0,12}(\d{2,5})\b/)?.[1]);
    const games = main.bag.games || main.rows.length;
    const gap = Number.isFinite(goal) ? ` ${main.v >= goal ? `That clears ${whole(goal)} by ${whole(Math.round(main.v - goal))}.` : `That falls ${whole(Math.round(goal - main.v))} short of ${whole(goal)}.`}` : '';
    return { headline: `${name(subject)} is on pace for ${show(main.v, spec)} ${word} over ${spec.pace} games.${gap}`, line: main.working, notes: [`A projection at the current rate over ${games} games played, not a forecast.`], plays: [] };
  }
  const headline = Number.isFinite(main.v) ? `${possessive(name(subject))} ${label} is ${show(main.v, spec)} ${when}.`
    : `${name(subject)} has no ${denLabel(spec)} ${when}, so there is nothing to divide by.`;
  const out = { headline, line: main.working, notes, plays: [], empty: !Number.isFinite(main.v) };

  if (spec.by) {
    const groups = new Map();
    for (const r of main.rows) {
      const key = spec.by === 'season' ? String(r.g.season) : `Wk ${r.g.week}${main.bag.seasons > 1 ? ` ${r.g.season}` : ''}`;
      (groups.get(key) || groups.set(key, []).get(key)).push(r);
    }
    const table = [];
    for (const [key, rows] of [...groups].reverse().slice(0, 20)) {
      const part = await measure(subject, breakdownScope.kind === 'career' || spec.by === 'game' ? breakdownScope : breakdownScope, rows);
      table.push(spec.den ? [key, show(part.v, spec), part.working] : [key, show(part.v, spec)]);
    }
    out.table = { head: [spec.by === 'season' ? 'Season' : 'Game', 'Value', ...(spec.den ? ['Working'] : [])], rows: table };
  } else if (q.scope.kind === 'season' && !live && meta.manifest.seasons.includes(q.scope.season - 1)) {
    const before = await measure(subject, { kind: 'season', season: q.scope.season - 1 });
    if (before.rows.length && Number.isFinite(before.v)) out.context = `In ${q.scope.season - 1}: ${show(before.v, spec)} (${before.working}).`;
  }
  return out;
}
