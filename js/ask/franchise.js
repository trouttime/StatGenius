// "Lions all time rushing leader", "who has the most career sacks for the Packers": a team's career leaders.
// Every player's seasons are known from 1999 on, so totals count from then; earlier years would need a source that is free to use.
import { LISTS } from './alltime.js';
import { SEASON_KEY, rowsFor, isMax } from './seasonrec.js';
import { TEAMS } from '../data/teams.js';

const WANTS = /\b(career|ever|history|all time|franchise|leader|leaders|most|top)\b/;
const NICK = { DET: ['Lions', 'Spartans'], TEN: ['Titans', 'Oilers'], WAS: ['Redskins', 'Commanders'], LA: ['Rams'] };
const fmt = (n) => n.toLocaleString('en-US');

export function readFranchise(t, { first, teams }) {
  if (first || teams !== 1 || !/\b(career|ever|history|all time|franchise)\b/.test(t) || !WANTS.test(t)) return null;
  const hit = LISTS.find(([, re]) => re.test(t));
  if (!hit || !SEASON_KEY[hit[0]]) return null;
  return { kind: 'franchise', stat: hit[0], label: hit[2], said: t };
}

export async function franchiseAnswer(q, env) {
  const { store, meta } = env;
  const team = env.team;
  const key = SEASON_KEY[q.smart.stat];
  const abbr = team;
  const name = TEAMS.find((x) => x.abbr === abbr)?.name || abbr;
  const totals = new Map();
  const add = (id, who, v, season) => {
    const r = totals.get(id) || totals.set(id, { name: who, v: 0, seasons: new Set() }).get(id);
    r.v += v; r.seasons.add(season);
  };
  const hist = await store.file('history/seasons').catch(() => null);
  for (const [id, who, , tm, season, st] of hist?.rows || []) if (tm === abbr && st?.[key] > 0) add(id, who, st[key], season);
  for (const y of meta.manifest.seasons) {
    const f = await store.file(`season/${y}`).catch(() => null);
    for (const p of f?.players || []) if (p[3] === abbr && p[4]?.[key] > 0) add(p[0], p[1], p[4][key], y);
  }
  const list = [...totals.values()].sort((a, b) => b.v - a.v).slice(0, 10);
  if (!list.length) return { headline: `I have no ${q.smart.label} for the ${name}.`, notes: [], plays: [], empty: true };
  const first1999 = hist?.rows?.length ? 1999 : meta.manifest.seasons[0];
  const annual = await rowsFor(q.smart.stat, env);
  const nicks = NICK[abbr] || [name];
  const best = (annual?.rows || []).filter((r) => r.lg === 'N' && r.season < 1999 && nicks.includes(r.team) && isMax(annual.rows, r)).sort((a, b) => b.value - a.value)[0];
  const f = (n) => (q.smart.stat === 'sacks' ? (Math.round(n * 2) / 2).toString() : fmt(n));
  return {
    headline: `Since ${first1999}, the ${name} career leader in ${q.smart.label} is ${list[0].name} with ${f(list[0].v)}.`,
    line: best ? `Before 1999 I only have league-leading seasons: the best was ${best.name}’s ${fmt(best.value)} in ${best.season}.` : undefined,
    table: { head: ['Player', q.smart.label[0].toUpperCase() + q.smart.label.slice(1), 'Seasons'], rows: list.map((r) => [r.name, f(r.v), String(r.seasons.size)]) },
    notes: [`Regular season only, counted from ${first1999}. Years before that need individual season lines that aren’t free to download, so players from earlier eras can be missing.`], plays: [],
  };
}
