// Leaderboards and ranks for a made-up stat, across a team, a conference or the whole league.
import { valueOf, show, denLabel } from './math.js';
import { teamBoxRows, playRows, merge } from './data.js';
import { activeSchools } from '../../data/schools.js';
import { TEAMS } from '../../data/teams.js';
import { toCode } from '../../data/liveadapter.js';
import { teamName, theTeam, filtersPhrase } from '../describe.js';
import { conferenceNamed } from '../league.js';

const POSITIONS = [['quarterbacks', /\b(qbs?|quarterbacks?)\b/, ['QB']], ['running backs', /\b(running ?backs?|rbs?|backs?)\b/, ['RB', 'FB', 'HB']],
  ['receivers', /\b(receivers?|wrs?|wideouts?)\b/, ['WR']], ['tight ends', /\b(tight ends?|tes?)\b/, ['TE']],
  ['linebackers', /\blinebackers?\b/, ['LB', 'ILB', 'MLB', 'OLB']], ['defensive backs', /\b(corners?|cornerbacks?|safet(y|ies)|dbs?)\b/, ['CB', 'S', 'FS', 'SS', 'DB']]];
const BAD = ['fum', 'fuml', 'int', 'pen', 'penyds', 'sacked', 'inc', 'turnovers', 'losses', 'salary'];

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });

async function candidates(q, spec, env) {
  const { store, meta, season: year, college, needsPlay, games, contracts } = env;
  const conf = college ? conferenceNamed(q.said) : null;
  const members = college ? activeSchools().filter((s) => !conf || s.conf === conf).map((s) => s.abbr) : TEAMS.map((t) => toCode(t.abbr));
  const league = q.league || !!conf;
  const scope = { kind: 'season', season: year };
  const teamBoard = /\b(which|what) teams?\b|\bteams? (with|that)\b/.test(q.said) || (q.subject.kind === 'team' && /\brank\w*\b/.test(q.said));
  const codes = teamBoard || league ? members : [q.subject.kind === 'team' ? q.subject.id : q.subject.team];
  const where = conf ? `the ${conf}` : league || teamBoard ? (college ? 'the Power 4 and Notre Dame' : 'the NFL') : theTeam(codes[0]);
  const out = { list: [], teamBoard, where };

  if (needsPlay) {
    if (college && codes.length > 20) return { error: 'For a situation like that across college, name a conference (SEC, Big Ten, ACC or Big 12) or a team.' };
    for (const code of codes) {
      const plays = (await store.shard(`teams/${code}_${year}`)).filter((p) => (q.side === 'defense' && teamBoard ? p.defense : p.offense) === code);
      if (teamBoard) {
        const rows = playRows(plays, { ...q, scope }, { season: year }, { team: code });
        if (rows.length) out.list.push({ id: code, name: teamName(code), ctx: { team: true, side: q.side }, bag: merge(rows.map((r) => r.stats)), teamBag: null });
        continue;
      }
      const mine = new Map();
      for (const p of plays) {
        for (const w of [p.rusher, p.passer, p.receiver]) {
          if (!w) continue;
          const row = mine.get(w.id) || mine.set(w.id, { name: w.name, plays: new Set() }).get(w.id);
          row.name = meta.players.find((x) => x.id === w.id)?.name || row.name;
          row.plays.add(p);
        }
      }
      const whole = merge(playRows(plays, { ...q, scope }, { season: year }, { team: code }).map((r) => r.stats));
      for (const [id, w] of mine) {
        const rows = playRows([...w.plays], { ...q, scope }, { season: year }, { id });
        if (rows.length) out.list.push({ id, name: w.name, team: code, bag: merge(rows.map((r) => r.stats)), teamBag: whole });
      }
    }
  } else {
    const totals = await store.file(`season/${year}`);
    if (!totals) return { error: `I don’t have totals for ${year}.` };
    const teamBag = (code) => merge(teamBoxRows([totals], games, code, { filters: q.filters, scope, side: q.side }, { season: year }).map((r) => r.stats));
    if (teamBoard) {
      for (const code of members) {
        const bag = teamBag(code);
        if (bag.games) out.list.push({ id: code, name: teamName(code), ctx: { team: true, side: q.side }, bag });
      }
    } else {
      if (Object.keys(q.filters).length) return { error: 'I can only narrow a player leaderboard by situation (down, red zone and so on), not by opponent or venue.' };
      const share = spec.share ? new Map(codes.map((c) => [c, teamBag(c)])) : null;
      for (const [id, name, pos, team, stats] of totals.players) {
        if (!codes.includes(team)) continue;
        out.list.push({ id, name, team, pos, bag: { ...stats, apy: contracts?.[id]?.apy || 0 }, teamBag: share?.get(team) });
      }
    }
  }
  if (!teamBoard) {
    const byId = new Map(meta.players.map((p) => [p.id, p]));
    for (const x of out.list) {
      x.pos ||= byId.get(x.id)?.pos;
      x.ctx = { team: false, role: x.pos === 'QB' ? 'passer' : ['WR', 'TE'].includes(x.pos) ? 'receiver' : ['RB', 'FB'].includes(x.pos) ? 'rusher' : 'defender' };
    }
  }
  return out;
}

export async function leaderboard(q, spec, label, env) {
  const pool = await candidates(q, spec, env);
  if (pool.error) return none(pool.error);
  const position = pool.teamBoard ? null : POSITIONS.find(([, re]) => re.test(q.said));
  let list = pool.list.filter((x) => !position || position[2].includes(x.pos));
  // A salary stat means nothing for someone with no contract on file.
  const usesMoney = [...spec.num, ...(spec.den || [])].some((t) => t.id === 'salary');
  list = list.filter((x) => !usesMoney || x.bag.apy > 0).map((x) => ({ ...x, ...valueOf(spec, x.bag, x.ctx, x.teamBag) }));
  list = list.filter((x) => Number.isFinite(x.v));
  let floor = 0;
  // With salary on the bottom, require a real amount on top instead, or one lucky play wins.
  const perMoney = spec.den?.[0]?.id === 'salary';
  const least = perMoney ? Math.ceil(0.25 * Math.max(0, ...list.map((x) => x.n))) : 0;
  if ((spec.den || spec.rate) && !spec.share && !perMoney) {
    const biggest = Math.max(0, ...list.map((x) => x.d));
    floor = Math.ceil(biggest * (spec.den?.[0]?.id === 'games' ? 0.35 : 0.2));
  }
  const all = list;
  list = list.filter((x) => (perMoney ? x.n >= least : floor ? x.d >= floor : x.v !== 0 || /\b(fewest|lowest|least)\b/.test(q.said)));
  if (!list.length) return none(`Nobody in ${pool.where} has enough of that in ${env.season}.`);

  const bad = spec.num.length === 1 && BAD.includes(spec.num[0].id);
  const ascending = /\b(fewest|lowest|least|cheapest)\b/.test(q.said) || (/\bworst\b/.test(q.said) && !bad);
  list.sort((a, b) => (ascending ? a.v - b.v : b.v - a.v) || b.d - a.d);
  const wide = /^the (NFL|Power|SEC|Big|ACC)/.test(pool.where);
  const tag = (x) => (pool.teamBoard || !wide ? x.name : `${x.name} (${teamName(x.team)})`);
  const rankOf = (x) => list.filter((y) => (ascending ? y.v < x.v : y.v > x.v)).length + 1;

  const asked = q.subject.kind === 'player' ? q.subject.id : pool.teamBoard && /\brank\w*\b/.test(q.said) ? q.subject.id : null;
  const when = [filtersPhrase(q.filters), `in ${env.season}`].filter(Boolean).join(' ');
  const subjectName = (x) => (pool.teamBoard ? theTeam(x.id) : x.name);
  const owner = (name) => `${name}${name.endsWith('s') ? '’' : '’s'}`;
  const place = wide || pool.teamBoard ? `in ${pool.where}` : `for ${pool.where.replace(/^The /, 'the ')}`;
  let headline = `${subjectName(list[0])} ${pool.teamBoard ? 'have' : 'has'} the ${ascending ? 'lowest' : 'highest'} ${label} ${place} ${when}: ${show(list[0].v, spec)}.`;
  const mine = asked && list.find((x) => x.id === asked);
  if (asked) {
    const raw = all.find((x) => x.id === asked);
    headline = mine ? `${owner(subjectName(mine))} ${label} is ${show(mine.v, spec)} ${when}, number ${rankOf(mine)} of ${list.length} ${place}.`
      : raw ? `${owner(subjectName(raw))} ${label} is ${show(raw.v, spec)} ${when}, but with too few ${denLabel(spec)} to be ranked.` : `I have nothing to rank for that ${when}.`;
  }
  const top = list.slice(0, 10);
  if (mine && !top.includes(mine)) top.push(mine);
  return {
    headline,
    table: { head: [pool.teamBoard ? 'Team' : 'Player', 'Value', 'Working'], rows: top.map((x) => [`${rankOf(x)}. ${tag(x)}`, show(x.v, spec), x.working]) },
    notes: [floor ? `At least ${floor} ${denLabel(spec)} to qualify.` : null, position ? `${position[0]} only.` : null,
      q.scope.kind === 'game' ? 'Leaderboards for made-up stats cover the whole season, not one game.' : null,
      env.needsPlay ? 'Counted from play-by-play, playoffs included.' : 'Regular season box scores.'].filter(Boolean),
    plays: [],
  };
}
