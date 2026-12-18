// Answers about whole teams: one number with its league rank, leaderboards, stat sheets and comparisons.
import { METRICS } from './metrics.js';
import { teamTable, pick } from '../facts/stats.js';
import { TEAMS } from '../../data/teams.js';
import { activeSchools } from '../../data/schools.js';
import { toCode } from '../../data/liveadapter.js';
import { teamName, theTeam, filtersPhrase, scopePhrase } from '../describe.js';
import { conferenceNamed } from '../league.js';

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const ordinal = (k) => `${k}${['th', 'st', 'nd', 'rd'][k % 10 > 3 || (k % 100 > 10 && k % 100 < 14) ? 0 : k % 10]}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const owner = (s) => `${s}${s.endsWith('s') ? '’' : '’s'}`;
const SHEET = ['ppg', 'yards', 'ypp', 'rush', 'pass', 'fd', 'third', 'fourth', 'redzone', 'ppd', 'epa', 'succ', 'expl', 'turnovers', 'sacked', 'pen', 'top', 'diff', 'margin'];
const byId = Object.fromEntries(METRICS.map((x) => [x.id, x]));

const flip = (rows) => rows.map((r) => ({ own: r.opp, opp: r.own, pf: r.pa, pa: r.pf }));
const labelFor = (metric, side) => (side === 'defense' && !metric.noSide ? metric.def || `${metric.label} allowed` : metric.label);
const lowIsGood = (metric, side) => (side === 'defense' && !metric.noSide ? !metric.low : !!metric.low);

// team code → that team's games that match the question.
async function gameRows(q, env) {
  const { store, meta, season, college } = env;
  const s = q.scope;
  const all = meta.manifest.seasons;
  const years = s.kind === 'season' ? [s.season] : s.kind === 'seasons' ? all.filter((y) => y >= s.from) : s.kind === 'career' ? all : [season - 1, season];
  const log = new Map();
  for (const year of years.filter((y) => all.includes(y))) {
    const totals = await store.file(`season/${year}`);
    for (const [code, rows] of teamTable(totals, meta.games)) {
      const mine = log.get(code) || log.set(code, []).get(code);
      for (const r of rows) mine.push([r.g.id, code, r]);
    }
  }
  const filters = { ...q.filters };
  delete filters.opponent;
  if (!q.team.versus && q.filters.opponent) filters.opponent = q.filters.opponent;
  const out = new Map();
  for (const [code, list] of log) {
    const rows = pick(list, meta.games, { ...q, filters }, { season, firstSeason: all[0] }).map((x) => x.stats);
    if (rows.length) out.set(code, rows);
  }
  const conf = college ? conferenceNamed(q.said) || null : null;
  const members = new Set(college ? activeSchools().filter((x) => !conf || x.conf === conf).map((x) => x.abbr) : TEAMS.map((t) => toCode(t.abbr)));
  return { out, members, where: conf ? `the ${conf}` : college ? 'the Power 4 and Notre Dame' : 'the NFL' };
}

// Every team's value for one metric, best first.
function table(data, metric, side, include, perGame = false) {
  const list = [];
  for (const [code, rows] of data.out) {
    if (!data.members.has(code) && !include.includes(code)) continue;
    let got = metric.value(side === 'defense' && !metric.noSide ? flip(rows) : rows);
    if (perGame && got.counted) got = { ...got, v: got.v / rows.length };
    if (Number.isFinite(got.v)) list.push({ code, ...got, games: rows.length, member: data.members.has(code) });
  }
  const low = lowIsGood(metric, side);
  return list.sort((a, b) => (low ? a.v - b.v : b.v - a.v));
}
const rankIn = (list, x, low) => list.filter((y) => y.member && (low ? y.v < x.v : y.v > x.v)).length + 1;

export async function teamAnswer(q, env) {
  if (env.meta.noData) return none('Team stats need the stats files, which aren’t built yet.');
  const { kind, side, versus } = q.team;
  const me = q.subject.id;
  const data = await gameRows(q, env);
  const when = [filtersPhrase(q.filters.opponent && versus ? { ...q.filters, opponent: undefined } : q.filters), scopePhrase(q.scope, { season: env.season, firstSeason: env.meta.manifest.seasons[0] })].filter(Boolean).join(' ');
  if (kind === 'h2h') return headToHead(q, data, me, when);
  if (kind === 'record') return record(q, data, me, when);
  if (kind === 'quarters') return quarters(data, me, when, q.said || '');
  if (kind === 'sheet') return sheet(data, me, versus, side, when);

  if (kind === 'diff') {
    const m = byId[q.team.metric];
    const mine = table(data, m, 'offense', [me]).find((x) => x.code === me);
    const theirs = table(data, m, 'defense', [me]).find((x) => x.code === me);
    if (!mine || !theirs) return none(`I don’t have ${m.label} for ${theTeam(me, false)} ${when}.`);
    const gap = mine.v - theirs.v;
    const shown = m.show(Math.abs(gap));
    const unit = /rate|percent|%/.test(m.label) ? ' percentage points' : '';
    return {
      headline: `${owner(cap(theTeam(me, false)))} ${m.label} ${when} is ${m.show(mine.v)}, against ${m.show(theirs.v)} for their opponents: ${gap === 0 ? 'no gap' : `${gap > 0 ? '+' : '−'}${shown.replace('%', '')}${unit}`}.`,
      line: `Offense ${mine.work} · opponents ${theirs.work}`, notes: ['Opponents’ number is what other teams did in the same games.'], plays: [],
    };
  }
  let metric = byId[q.team.metric];
  if (metric.nfl && env.college) return none(`College data doesn’t record ${metric.label.replace(' per game', '')}.`);
  const include = [me, versus].filter(Boolean);
  // Against one opponent there is nothing fair to rank: only this team played those games.
  const vsOne = !versus && !!q.filters.opponent;
  let list = table(data, metric, side, include);
  let perGameDone = false;
  if (/\b(per|a|each) game\b/.test(q.said || '') && list.some((x) => x.counted) && !/ per /.test(metric.label)) {
    list = table(data, metric, side, include, true);
    perGameDone = true;
    metric = { ...metric, label: `${metric.label} per game`, show: (v) => (Math.round(v * 100) / 100).toString() };
  }
  const low = lowIsGood(metric, side);
  let label = labelFor(metric, side);
  if (perGameDone && !/per game/.test(label)) label += ' per game';
  const size = list.filter((x) => x.member).length;
  const mine = list.find((x) => x.code === me);
  const notes = [`${filtersPhrase(q.filters) || q.scope.kind !== 'season' ? 'Same games for every team. ' : 'Regular season. '}${metric.neutral ? 'Listed high to low.' : low ? 'Lower ranks higher.' : 'Higher ranks higher.'}`];
  if (env.college) notes.push('College rushing follows the college rule: sacks count as rushing, not passing.');
  const counted = list.some((x) => x.counted);
  const rows = (items) => ({
    head: ['Team', 'Value', counted ? 'Games' : 'Working'],
    rows: items.map((x) => [`${x.member && !vsOne ? `${rankIn(list, x, low)}. ` : ''}${teamName(x.code)}`, metric.show(x.v), counted ? String(x.games) : x.work]),
  });

  if (versus) {
    const other = list.find((x) => x.code === versus);
    if (!mine || !other) return none(`I don’t have ${label} for both of those teams ${when}.`);
    return { headline: `${cap(label)} ${when}: ${teamName(me)} ${metric.show(mine.v)}, ${teamName(versus)} ${metric.show(other.v)}.`, table: rows([mine, other]), notes, plays: [] };
  }
  if (kind === 'rank') {
    const members = list.filter((x) => x.member);
    // "Most" and "fewest" are about the number; "best" and "worst" are about which direction is good.
    const said = q.said;
    const bigFirst = /\b(most|highest)\b/.test(said) ? true : /\b(fewest|lowest|least)\b/.test(said) ? false : /\bworst\b/.test(said) ? low : !low;
    const ordered = [...members].sort((a, b) => (bigFirst ? b.v - a.v : a.v - b.v));
    if (!ordered.length) return none(`Nobody has ${label} recorded ${when}.`);
    const word = /\bworst\b/.test(said) ? 'worst' : /\bbest\b/.test(said) ? 'best' : counted ? (bigFirst ? 'most' : 'fewest') : bigFirst ? 'highest' : 'lowest';
    const top = ordered.slice(0, 8);
    if (mine && mine.member && !top.includes(mine)) top.push(mine);
    return { headline: `${cap(theTeam(ordered[0].code, false))} ${env.college ? 'has' : 'have'} the ${word} ${label} in ${data.where} ${when}: ${metric.show(ordered[0].v)}.`, table: rows(top), notes, plays: [] };
  }
  if (!mine) return none(`I have no ${label} for ${theTeam(me, false)} ${when}.`);
  const tied = list.filter((x) => x.member && x.v === mine.v).length > 1;
  const place = mine.member && !metric.neutral && !vsOne ? `, ${tied ? 'tied for ' : ''}${ordinal(rankIn(list, mine, low))} of ${size} in ${data.where}` : '';
  const top = vsOne ? [mine] : list.filter((x) => x.member).slice(0, 5);
  if (!top.includes(mine)) top.push(mine);
  return {
    headline: counted ? `${cap(theTeam(me, false))} ${env.college ? 'has' : 'have'} ${metric.show(mine.v)} ${label} ${when}${place}.`
      : `${owner(cap(theTeam(me, false)))} ${label} is ${metric.show(mine.v)} ${when}${place}.`,
    line: `${counted ? '' : `${mine.work} · `}${mine.games} game${mine.games === 1 ? '' : 's'}`, table: rows(top), notes, plays: [],
  };
}

function sheet(data, me, versus, side, when) {
  if (!data.out.has(me)) return none(`I have no games for ${theTeam(me, false)} ${when}.`);
  const include = [me, versus].filter(Boolean);
  const cell = (id, team, s) => {
    const metric = byId[id];
    const list = table(data, metric, s, include);
    const x = list.find((y) => y.code === team);
    return x ? `${metric.show(x.v)}${x.member ? ` (${ordinal(rankIn(list, x, lowIsGood(metric, s)))})` : ''}` : '—';
  };
  const cols = versus ? [[teamName(me), me, side], [teamName(versus), versus, side]]
    : side === 'defense' ? [['Defense', me, 'defense']] : side === 'offense' ? [['Offense', me, 'offense']] : [['Offense', me, 'offense'], ['Defense', me, 'defense']];
  const rows = SHEET.map((id) => {
    const metric = byId[id];
    const oneSided = metric.noSide && !versus && cols.length === 2;
    return [cap(metric.label), ...cols.map(([, team, s], i) => (oneSided && i ? '' : cell(id, team, s)))];
  }).filter((r) => r.slice(1).some((v) => v && v !== '—'));
  const title = versus ? `${teamName(me)} and ${teamName(versus)}` : owner(cap(theTeam(me, false)));
  return {
    headline: versus ? `${title}, side by side ${when}.` : `${title} team stats ${when}, with ranks in ${data.where}.`,
    table: { head: ['Stat', ...cols.map(([h]) => h)], rows },
    notes: [`Ranks are in ${data.where}; 1st is always the good end.`, versus ? null : 'The defense column is what opponents have done against them.'].filter(Boolean), plays: [],
  };
}

function record(q, data, me, when) {
  const { field, over, line, cond } = q.team;
  const all = data.out.get(me) || [];
  const half = (r, who) => (r[who].q1 || 0) + (r[who].q2 || 0);
  const turns = (r, who) => (r[who].int || 0) + (r[who].fuml || 0);
  let rows;
  let what;
  if (cond === 'first') { rows = all.filter((r) => r.own.sf === 1); what = 'scoring first'; if (!rows.length) return none(`I don’t have who scored first for those games ${when}.`); }
  else if (cond === 'half') {
    const d = (r) => half(r, 'own') - half(r, 'opp');
    const { state } = q.team;
    rows = all.filter((r) => r.own.q1 != null && (state === 'lead' ? d(r) > 0 : state === 'tie' ? d(r) === 0 : d(r) < 0));
    what = `${state === 'lead' ? 'leading' : state === 'tie' ? 'tied' : 'trailing'} at halftime`;
  } else if (cond === 'turnovers') {
    rows = all.filter((r) => (q.team.plus ? turns(r, 'opp') > turns(r, 'own') : turns(r, 'opp') < turns(r, 'own')));
    what = q.team.plus ? 'winning the turnover battle' : 'losing the turnover battle';
  } else if (cond === 'stat') {
    rows = all.filter((r) => (r.own[q.team.key] != null) && (q.team.over ? r.own[q.team.key] >= q.team.line : r.own[q.team.key] < q.team.line));
    what = `gaining ${q.team.over ? `${q.team.line}+` : `under ${q.team.line}`} ${q.team.label} yards`;
  } else {
    rows = all.filter((r) => (over ? r[field] >= line : r[field] < line));
    what = `${field === 'pf' ? 'scoring' : 'allowing'} ${over ? `${line} or more` : `under ${line}`}`;
  }
  if (!rows.length) return none(`I have no games for ${theTeam(me, false)} ${what} ${when}.`);
  const w = rows.filter((r) => r.pf > r.pa).length;
  const l = rows.filter((r) => r.pf < r.pa).length;
  const ties = rows.length - w - l;
  return { headline: `${cap(theTeam(me))} ${/^the /i.test(theTeam(me)) ? 'are' : 'is'} ${w}-${l}${ties ? `-${ties}` : ''} when ${what} ${when}.`, line: `${rows.length} games`, notes: [], plays: [] };
}

// There is no forecast here. What the games already played say about this matchup is real, so that is the answer.
function headToHead(q, data, me, when) {
  const rows = data.out.get(me) || [];
  const note = 'I couldn’t reach ESPN’s odds just now. This is only what has happened in their past meetings.';
  if (!rows.length) return none(`${note} I have no games for ${theTeam(me, false)} ${when}.`);
  const w = rows.filter((r) => r.pf > r.pa).length;
  const l = rows.filter((r) => r.pf < r.pa).length;
  const ties = rows.length - w - l;
  const avg = (k) => (rows.reduce((t, r) => t + r[k], 0) / rows.length).toFixed(1);
  return {
    headline: `${cap(theTeam(me))} ${/^the /i.test(theTeam(me)) ? 'are' : 'is'} ${w}-${l}${ties ? `-${ties}` : ''} ${when}.`,
    line: `${rows.length} games, averaging ${avg('pf')} to ${avg('pa')}`,
    notes: [note], plays: [],
  };
}

// Points scored and allowed in each quarter, per game, and which quarter is the team's best by the margin.
function quarters(data, me, when, said = '') {
  const all = (data.out.get(me) || []).filter((r) => r.own.q1 != null && r.opp.q1 != null);
  if (!all.length) return none(`I don’t have scoring by quarter for ${theTeam(me, false)} ${when}.`);
  const avg = (who, k) => all.reduce((t, r) => t + (r[who][k] || 0), 0) / all.length;
  const rows = ['q1', 'q2', 'q3', 'q4'].map((k, i) => ({ name: `${ordinal(i + 1)} quarter`, own: avg('own', k), opp: avg('opp', k) }));
  const net = (r) => r.own - r.opp;
  const best = [...rows].sort((a, b) => net(b) - net(a))[0];
  const worst = [...rows].sort((a, b) => net(a) - net(b))[0];
  const most = [...rows].sort((a, b) => b.own - a.own)[0];
  const f = (v) => v.toFixed(1);
  const sign = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
  const bad = /\b(worst|weakest)\b/.test(said);
  const lead = bad ? worst : best;
  return {
    headline: `${owner(cap(theTeam(me, false)))} ${bad ? 'worst' : 'best'} quarter ${when} is the ${lead.name}: ${f(lead.own)} points scored to ${f(lead.opp)} allowed per game (${sign(net(lead))}).`,
    line: `${bad ? 'Best' : 'Worst'} is the ${(bad ? best : worst).name} (${sign(net(bad ? best : worst))}). They score the most in the ${most.name} (${f(most.own)} per game). ${all.length} games.`,
    table: { head: ['Quarter', 'Scored', 'Allowed', 'Net'], rows: rows.map((r) => [r.name, f(r.own), f(r.opp), sign(net(r))]) },
    notes: ['Points per game by quarter, regular season. Overtime is not included.'], plays: [],
  };
}
