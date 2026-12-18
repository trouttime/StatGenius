// "Who is the best receiver in the NFL", "best QB in the league", "best pass rusher right now".
// "Best" is a judgment, so this lays out who leads on the numbers that usually decide it, with the rating worked out in code.
const POS = [
  ['qb', /\b(quarterbacks?|qbs?|passers?)\b/],
  ['rusher', /\b(pass rushers?|edge rushers?|sackers?|edges?)\b/],
  ['rb', /\b(running backs?|rbs?|rushers?|halfbacks?|backs?)\b/],
  ['te', /\b(tight ends?|tes?)\b/],
  ['wr', /\b(wide receivers?|wrs?|receivers?|wideouts?|pass catchers?)\b/],
  ['cb', /\b(cornerbacks?|cbs?|corners?)\b/],
  ['saf', /\b(safet(y|ies)|ss|fs)\b/],
  ['lb', /\b(linebackers?|lbs?)\b/],
  ['def', /\b(defenders?|defensive players?|defensive linem[ae]n|defensive ends?|defensive tackles?)\b/],
  ['k', /\b(kickers?|place ?kickers?)\b/],
];
const BEST = /\b(best|top|greatest|most (valuable|dominant|productive|impressive)|mvp|elite|better)\b/;
const NOW = /\b(in the (nfl|league)|right now|today|currently|this (season|year)|in football|of the (year|season)|in (19|20)\d\d)\b/;

export function readBest(t, { first, teams }) {
  if (first || teams || /\b(per|rate|ratio|percent\w*|average|avg|compared?|vs|versus)\b/.test(t) || !BEST.test(t) || /\b(career|ever|history|all time)\b/.test(t)) return null;
  const hit = POS.find(([, re]) => re.test(t));
  if (!hit || !(NOW.test(t) || /^(who|whos|best|top)/.test(t.trim()))) return null;
  return { kind: 'best', pos: hit[0], said: t };
}

const rating = (s) => {
  const c = (x) => Math.max(0, Math.min(2.375, x));
  const a = s.att;
  return ((c((s.cmp / a - 0.3) * 5) + c((s.pyds / a - 3) * 0.25) + c((s.ptd / a) * 20) + c(2.375 - (s.int / a) * 25)) / 6) * 100;
};
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const one = (n) => (Math.round(n * 10) / 10).toFixed(1);
const DEF = new Set(['LB', 'CB', 'DT', 'DE', 'SAF', 'S', 'DB', 'OLB', 'ILB', 'MLB', 'NT', 'DL', 'FS', 'SS', 'EDGE']);

// Each group: which players count, what to sort by, and the columns to show.
const SPEC = {
  qb: { label: 'quarterback', ok: (p) => p[2] === 'QB' && (p[4].att || 0) >= 150, by: 'passer rating', val: (s) => rating(s), cols: [['Rating', (s) => one(rating(s))], ['Yards', (s) => fmt(s.pyds)], ['TD', (s) => s.ptd], ['INT', (s) => s.int || 0]], alt: [['passing yards', (s) => s.pyds], ['passing touchdowns', (s) => s.ptd]], min: 'at least 150 attempts' },
  rb: { label: 'running back', ok: (p) => p[2] === 'RB' && (p[4].car || 0) >= 50, by: 'rushing yards', val: (s) => s.ryds || 0, cols: [['Yards', (s) => fmt(s.ryds || 0)], ['Carries', (s) => s.car], ['Avg', (s) => one((s.ryds || 0) / s.car)], ['TD', (s) => s.rtd || 0]], alt: [['yards per carry', (s) => (s.car >= 100 ? s.ryds / s.car : 0)], ['rushing touchdowns', (s) => s.rtd || 0]] },
  wr: { label: 'receiver', ok: (p) => p[2] === 'WR' && (p[4].rec || 0) >= 10, by: 'receiving yards', val: (s) => s.recyds || 0, cols: [['Yards', (s) => fmt(s.recyds || 0)], ['Catches', (s) => s.rec], ['Targets', (s) => s.tgt ?? ''], ['TD', (s) => s.rectd || 0]], alt: [['receptions', (s) => s.rec], ['receiving touchdowns', (s) => s.rectd || 0]] },
  te: { label: 'tight end', ok: (p) => p[2] === 'TE' && (p[4].rec || 0) >= 10, by: 'receiving yards', val: (s) => s.recyds || 0, cols: [['Yards', (s) => fmt(s.recyds || 0)], ['Catches', (s) => s.rec], ['Targets', (s) => s.tgt ?? ''], ['TD', (s) => s.rectd || 0]], alt: [['receptions', (s) => s.rec], ['receiving touchdowns', (s) => s.rectd || 0]] },
  rusher: { label: 'pass rusher', ok: (p) => ['DE', 'LB', 'DT', 'EDGE', 'OLB'].includes(p[2]) && (p[4].sk || 0) > 0, by: 'sacks', val: (s) => s.sk || 0, cols: [['Sacks', (s) => one(s.sk || 0)], ['QB hits', (s) => s.qbh ?? ''], ['TFL', (s) => s.tfl ?? ''], ['FF', (s) => s.ff || 0]], alt: [['tackles for loss', (s) => s.tfl || 0], ['forced fumbles', (s) => s.ff || 0]] },
  cb: { label: 'cornerback', ok: (p) => p[2] === 'CB', by: 'interceptions plus passes defended', val: (s) => (s.dint || 0) + (s.pd || 0), cols: [['INT', (s) => s.dint || 0], ['PD', (s) => s.pd || 0], ['Tackles', (s) => (s.solo || 0) + (s.ast || 0)]], alt: [['interceptions', (s) => s.dint || 0], ['passes defended', (s) => s.pd || 0]] },
  saf: { label: 'safety', ok: (p) => ['SAF', 'S', 'FS', 'SS'].includes(p[2]), by: 'interceptions plus passes defended', val: (s) => (s.dint || 0) + (s.pd || 0), cols: [['INT', (s) => s.dint || 0], ['PD', (s) => s.pd || 0], ['Tackles', (s) => (s.solo || 0) + (s.ast || 0)]], alt: [['tackles', (s) => (s.solo || 0) + (s.ast || 0)], ['interceptions', (s) => s.dint || 0]] },
  lb: { label: 'linebacker', ok: (p) => ['LB', 'OLB', 'ILB', 'MLB'].includes(p[2]), by: 'tackles', val: (s) => (s.solo || 0) + (s.ast || 0), cols: [['Tackles', (s) => (s.solo || 0) + (s.ast || 0)], ['Sacks', (s) => one(s.sk || 0)], ['TFL', (s) => s.tfl ?? ''], ['INT', (s) => s.dint || 0]], alt: [['sacks', (s) => s.sk || 0], ['tackles for loss', (s) => s.tfl || 0]] },
  def: { label: 'defender', ok: (p) => DEF.has(p[2]), by: 'tackles', val: (s) => (s.solo || 0) + (s.ast || 0), cols: [['Tackles', (s) => (s.solo || 0) + (s.ast || 0)], ['Sacks', (s) => one(s.sk || 0)], ['INT', (s) => s.dint || 0], ['FF', (s) => s.ff || 0]], alt: [['sacks', (s) => s.sk || 0], ['interceptions', (s) => s.dint || 0]] },
  k: { label: 'kicker', ok: (p) => (p[4].fga || 0) >= 10, by: 'field goal percentage', val: (s) => s.fgm / s.fga, cols: [['FG', (s) => `${s.fgm}/${s.fga}`], ['Pct', (s) => `${one((100 * s.fgm) / s.fga)}%`], ['50+', (s) => s.fg50 ?? ''], ['Long', (s) => s.fglong ?? '']], alt: [['field goals made', (s) => s.fgm]], min: 'at least 10 attempts' },
};

export async function bestAnswer(q, env) {
  const spec = SPEC[q.smart.pos];
  const year = q.scope?.kind === 'season' ? q.scope.season : env.season;
  const file = await env.store.file(`season/${year}`).catch(() => null);
  const pool = (file?.players || []).filter(spec.ok);
  if (!pool.length) return { headline: `I don’t have ${spec.label} stats for ${year}.`, notes: [], plays: [], empty: true };
  const rank = (val) => [...pool].sort((a, b) => val(b[4]) - val(a[4])).slice(0, 5);
  const top = rank(spec.val);
  const lead = new Map();
  for (const [name, val] of spec.alt) { const r = rank(val)[0][1]; lead.set(r, [...(lead.get(r) || []), name]); }
  const alt = [...lead].map(([who, names]) => `${who} leads in ${names.join(' and ')}`);
  return {
    headline: `“Best” is a judgment, but by ${spec.by} the top ${spec.label} in ${year} is ${top[0][1]} (${top[0][3]}).`,
    line: `${alt.join('; ')}.`,
    table: { head: ['Player', 'Team', ...spec.cols.map((c) => c[0])], rows: top.map((p) => [p[1], p[3], ...spec.cols.map(([, f]) => String(f(p[4])))]) },
    notes: [`Ranked by ${spec.by}${spec.min ? ` (${spec.min})` : ''}, from this season’s play-by-play. Passer rating uses the standard NFL formula.`, 'Ask about a specific stat for a different ranking.'],
    plays: [],
  };
}
