// Answers for the reasoning questions (see brain.js for the methods they use).
import { applyFilters } from '../engine/query.js';
import { teamName, filtersPhrase } from './describe.js';
import { METRICS, DIMS, drivers, influencers, loadPlays, snap, isRun, gained, success, explosive, mean, group, ORD } from './brain.js';

const outcomeOf = (t) => (/\b(interceptions?|picks?|ints?)\b/.test(t) ? 'int' : /\b(sack(s|ed)?)\b/.test(t) ? 'sack' : /\b(big plays?|explosive|chunk)\b/.test(t) ? 'explosive' : /\b(touchdowns?|tds?|score)\b/.test(t) ? 'td' : /\b(first downs?|convert\w*|move the chains)\b/.test(t) ? 'firstDown' : /\b(yards per carry|ypc|rushing average)\b/.test(t) ? 'ypc' : /\b(yards|ypp)\b/.test(t) ? 'ypp' : /\bepa\b/.test(t) ? 'epa' : 'success');

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const poss = (w) => (/s$/.test(w) ? `${w}’` : `${w}’s`);
const verb = (subject, one, many) => (subject.kind === 'team' ? many : one);
const pctTimes = (lift) => (lift >= 1 ? `${lift.toFixed(1)}x as often` : `${Math.round((1 - lift) * 100)}% less often`);

// ---- answers ----
export async function brainAnswer(q, env) {
  const { season } = env;
  const k = q.brain.kind;
  const said = String(q.said || '').toLowerCase();
  const subject = q.subject;
  const side = subject.kind === 'team' && /\b(defen[cs]e|allow\w*|give up)\b/.test(said) ? 'defense' : 'offense';
  const who = subject.kind === 'team' ? `the ${teamName(subject.id)}${side === 'defense' ? ' defense' : ''}` : subject.name;
  const metric = outcomeOf(said);
  const M = METRICS[metric];
  const career = /\b(career|ever|all time|since)\b/.test(said);
  const years = career ? Array.from({ length: 8 }, (_, i) => season - i) : [season];

  const narrow = (list) => (Object.keys(q.filters || {}).length ? applyFilters(list, q.filters, side === 'defense' ? 'offense' : (subject.kind === 'player' ? 'player' : 'offense')) : list);
  const where = filtersPhrase(q.filters || {}).trim();

  if (k === 'versus') {
    const other = q.other;
    const a = await loadPlays(env, subject, years, side); const b = await loadPlays(env, other, years, side);
    const m = /\b(yards per carry|ypc|run\w*|rush\w*)\b/.test(said) || (/RB/.test(subject.pos || '') && /RB/.test(other.pos || '')) ? 'ypc' : /\bsuccess\b/.test(said) ? 'success' : 'ypp';
    const r = drivers(narrow(a), narrow(b), m);
    const MM = METRICS[m];
    if (r.nT < 15 || r.nC < 15) return { headline: `Not enough plays to compare (${r.nT} and ${r.nC}).`, notes: [], plays: [], empty: true };
    const top = r.list.slice(0, 3);
    const say = (x) => (Math.abs(x.rate) >= Math.abs(x.mix) ? `${x.dim.say(x.v)}: ${MM.fmt(x.mT)} to ${MM.fmt(x.mC)}` : `${x.dim.say(x.v)} is ${Math.round(x.wT * 100)}% of ${subject.name.split(' ').at(-1)}’s plays and ${Math.round(x.wC * 100)}% of ${other.name.split(' ').at(-1)}’s`);
    const better = r.total >= 0;
    const lead = `${subject.name} ${MM.fmt(r.mT)} ${MM.label} vs ${other.name} ${MM.fmt(r.mC)}${where ? ` ${where}` : ''} in ${season}.`;
    return {
      headline: `${lead} ${better ? '' : `${subject.name.split(' ').at(-1)} is actually behind. `}The gap comes from ${top.map(say).join('; ')}.`,
      table: { head: ['Situation', subject.name.split(' ').at(-1), other.name.split(' ').at(-1), 'Explains'], rows: r.list.slice(0, 8).map((x) => [cap(x.dim.say(x.v)), MM.fmt(x.mT), MM.fmt(x.mC), r.total ? `${Math.round((100 * x.contrib) / r.total)}%` : '—']) },
      notes: [`${r.nT} plays against ${r.nC}.`, 'Each situation’s share of the gap mixes how often each player is in it and how well each does there.'], plays: [],
    };
  }

  if (k === 'condwhy') {
    const all = await loadPlays(env, subject, years, side);
    const f = { ...(q.filters || {}) };
    const kind = f.playType; delete f.playType;
    const pool = all.filter((p) => snap(p) && (!kind || (kind === 'run' ? isRun(p) : ['pass', 'sack', 'scramble'].includes(p.playType))));
    const inSet = new Set(applyFilters(pool, f, side === 'defense' ? 'offense' : (subject.kind === 'player' ? 'player' : 'offense')));
    const A = pool.filter((p) => inSet.has(p)); const B = pool.filter((p) => !inSet.has(p));
    const m = kind === 'run' || /RB|FB/.test(subject.pos || '') ? 'ypc' : 'ypp'; const MM = METRICS[m];
    const r = drivers(A, B, m);
    r.list = r.list.filter((x) => x.dim.key !== 'type' || (!kind && subject.kind !== 'player'));
    const cond = filtersPhrase(f).trim() || 'in that situation';
    if (r.nT < 12) return { headline: `Only ${r.nT} plays for ${who} ${cond} ${career ? `since ${years.at(-1)}` : `in ${season}`}, too few to explain.`, notes: [], plays: [], empty: true, clarify: null };
    const sA = mean(A, (p) => (success(p) ? 1 : 0)); const sB = mean(B, (p) => (success(p) ? 1 : 0));
    const askedBetter = /\b(better|good|great|well|dominat|effective|efficient|explosive)/.test(said) && !/\b(worse|struggle|bad|poor)/.test(said);
    const isBetter = side === 'defense' ? r.total < 0 : r.total > 0;
    const premise = askedBetter === isBetter ? '' : `Actually ${isBetter ? 'better' : 'worse'}: `;
    const say = (x) => (Math.abs(x.rate) >= Math.abs(x.mix) ? `${x.dim.say(x.v)} (${MM.fmt(x.mT)} ${cond} vs ${MM.fmt(x.mC)} otherwise)` : `they’re ${x.dim.say(x.v)} on ${Math.round(x.wT * 100)}% of plays ${cond} vs ${Math.round(x.wC * 100)}% otherwise`);
    const top = r.list.filter((x) => Math.sign(x.contrib) === Math.sign(r.total)).slice(0, 2);
    return {
      headline: `${premise}${cap(who)}${kind ? (kind === 'run' ? ' on runs' : ' on dropbacks') : ''} ${cond}: ${MM.fmt(r.mT)} ${MM.label} vs ${MM.fmt(r.mC)} otherwise (success ${Math.round(sA * 100)}% vs ${Math.round(sB * 100)}%).${top.length ? ` What drives it: ${top.map(say).join('; ')}.` : ''}`,
      table: { head: ['Situation', cap(cond), 'Otherwise', 'Explains'], rows: r.list.slice(0, 8).map((x) => [cap(x.dim.say(x.v)), MM.fmt(x.mT), MM.fmt(x.mC), r.total ? `${Math.round((100 * x.contrib) / r.total)}%` : '—']) },
      notes: [`${r.nT} plays ${cond}, ${r.nC} otherwise, ${career ? `since ${years.at(-1)}` : `in ${season}`}.`, 'Each situation’s part of the gap is how often it comes up and how well they do in it.'], plays: [],
    };
  }

  if (k === 'splitwhy') {
    const pairs = [[/\b(home|road|away)\b/, [{ isHome: true }, 'at home'], [{ isHome: false }, 'on the road']], [/\b(indoors|outdoors|dome)\b/, [{ in: 1 }, 'indoors'], [{ in: 0 }, 'outdoors']],
      [/\b(shotgun|under center)\b/, [{ gun: 1 }, 'from shotgun'], [{ gun: 0 }, 'from under center']], [/\b(half)\b/, [{ half: 1 }, 'in the 1st half'], [{ half: 2 }, 'in the 2nd half']],
      [/\b(leading|winning|ahead|trailing|losing|behind)\b/, [{ lead: 1 }, 'when leading'], [{ lead: 0 }, 'when trailing']]];
    const hit = pairs.find(([re]) => re.test(said));
    if (!hit) return null;
    const test = (f) => (p) => (f.isHome != null ? p.isHome === f.isHome : f.in != null ? (p.roof && p.roof !== 'outdoors' && p.roof !== 'open') === !!f.in : f.gun != null ? !!p.shotgun === !!f.gun : f.half ? (f.half === 1 ? p.quarter <= 2 : p.quarter >= 3 && p.quarter <= 4) : f.lead != null ? (f.lead ? p.scoreDiff > 0 : p.scoreDiff < 0) : true);
    const plays = narrow(await loadPlays(env, subject, years, side));
    const A = plays.filter(test(hit[1][0])); const B = plays.filter(test(hit[2][0]));
    const m = /\b(yards per carry|ypc)\b/.test(said) || (/RB/.test(subject.pos || '')) ? 'ypc' : /\bsuccess\b/.test(said) ? 'success' : /\bepa\b/.test(said) ? 'epa' : 'ypp';
    const r = drivers(A, B, m); const MM = METRICS[m];
    if (r.nT < 12 || r.nC < 12) return { headline: `Not enough plays to compare ${hit[1][1]} and ${hit[2][1]} (${r.nT} and ${r.nC}).`, notes: [], plays: [], empty: true };
    const succ = (l) => mean(l.filter(snap), (p) => (success(p) ? 1 : 0));
    const better = r.total > 0 ? hit[1][1] : hit[2][1];
    const top = r.list.slice(0, 2);
    const say = (x) => (Math.abs(x.rate) >= Math.abs(x.mix) ? `${x.dim.say(x.v)} (${MM.fmt(x.mT)} ${hit[1][1]} vs ${MM.fmt(x.mC)} ${hit[2][1]})` : `how often they’re ${x.dim.say(x.v)} (${Math.round(x.wT * 100)}% vs ${Math.round(x.wC * 100)}% of plays)`);
    return {
      headline: `${cap(who)}${where ? ` ${where}` : ''}: ${MM.fmt(r.mT)} ${MM.label} ${hit[1][1]}, ${MM.fmt(r.mC)} ${hit[2][1]}, so better ${better}${Math.abs(r.total) / (Math.abs(r.mC) || 1) < 0.04 ? ' by a hair' : ''}. ${top.length ? `Why: ${top.map(say).join('; ')}.` : ''}`,
      line: `Success rate ${Math.round(succ(A) * 100)}% ${hit[1][1]}, ${Math.round(succ(B) * 100)}% ${hit[2][1]}.`,
      table: { head: ['Situation', cap(hit[1][1]), cap(hit[2][1]), 'Explains'], rows: r.list.slice(0, 8).map((x) => [cap(x.dim.say(x.v)), MM.fmt(x.mT), MM.fmt(x.mC), r.total ? `${Math.round((100 * x.contrib) / r.total)}%` : '—']) },
      notes: [`${r.nT} plays ${hit[1][1]}, ${r.nC} ${hit[2][1]}, ${career ? `since ${years.at(-1)}` : `in ${season}`}.`], plays: [],
    };
  }

  if (k === 'clutch') {
    const team = subject.kind === 'team' ? subject.id : subject.team;
    const all = narrow((await Promise.all(years.map((y) => env.store.shard(`teams/${team}_${y}`).catch(() => [])))).flat()).filter((p) => p.offense === team && snap(p) && p.seasonType !== 'POST');
    const crunch = all.filter((p) => (p.quarter >= 4) && p.scoreDiff != null && Math.abs(p.scoreDiff) <= 8);
    const by = new Map();
    for (const p of crunch) {
      for (const [who2, role] of [[p.passer, 'passer'], [p.rusher, 'rusher'], [p.receiver, 'receiver']]) {
        if (!who2) continue;
        const r = by.get(who2.id) || by.set(who2.id, { name: who2.name, n: 0, epa: 0, succ: 0, big: 0, roles: new Set() }).get(who2.id);
        r.n += 1; r.epa += p.epa || 0; r.succ += success(p) ? 1 : 0; r.big += explosive(p) ? 1 : 0; r.roles.add(role);
      }
    }
    const rows = [...by.values()].filter((r) => r.n >= 8).sort((a, b) => b.epa - a.epa);
    if (!rows.length) return { headline: `Not enough one-score 4th-quarter plays for the ${teamName(team)} yet.`, notes: [], plays: [], empty: true };
    const [top] = rows;
    return {
      headline: `Most clutch on the ${teamName(team)} ${career ? `since ${years.at(-1)}` : `in ${season}`}: ${top.name}, +${top.epa.toFixed(1)} expected points added on ${top.n} plays in one-score 4th quarters and overtime (${Math.round((100 * top.succ) / top.n)}% successful).`,
      line: rows.slice(1, 3).map((r) => `${r.name} ${r.epa >= 0 ? '+' : ''}${r.epa.toFixed(1)} on ${r.n}`).join(', ') ? `Next: ${rows.slice(1, 3).map((r) => `${r.name} ${r.epa >= 0 ? '+' : ''}${r.epa.toFixed(1)} on ${r.n}`).join(', ')}.` : '',
      table: { head: ['', 'Plays', 'EPA', 'Per play', 'Success', 'Big plays'], rows: rows.slice(0, 8).map((r) => [r.name, r.n, `${r.epa >= 0 ? '+' : ''}${r.epa.toFixed(1)}`, (r.epa / r.n).toFixed(2), `${Math.round((100 * r.succ) / r.n)}%`, r.big]) },
      notes: ['Clutch = 4th quarter or overtime with the score within 8. Ranked by total expected points added there, which rewards doing a lot and doing it well.', 'A passer and his receiver share credit for the same completion.'], plays: [],
    };
  }

  if (k === 'withWithout') {
    const team = q.withTeam || (subject.kind === 'player' ? subject.team : null);
    const player = q.withPlayer || (subject.kind === 'player' ? subject : null);
    if (!player || !team) return { headline: 'Tell me which player: “how much better are the Lions with Gibbs”.', notes: [], plays: [], empty: true };
    const log = await env.store.file(`log/${player.id}`).catch(() => []);
    const played = new Set((log || []).filter(([, t, st]) => t === team && ((st.car || 0) + (st.tgt || 0) + (st.att || 0) + (st.solo || 0) + (st.ast || 0) + (st.snp || 0) + (st.dsn || 0) + (st.osn || 0) > 0)).map(([g]) => g));
    const all = (await Promise.all(years.map((y) => env.store.shard(`teams/${team}_${y}`).catch(() => [])))).flat().filter((p) => p.seasonType !== 'POST' && snap(p));
    const side2 = /\b(DE|DT|DL|LB|OLB|ILB|CB|S|FS|SS|DB|NT|EDGE)\b/.test(player.pos || '') ? 'defense' : 'offense';
    const mine = all.filter((p) => (side2 === 'defense' ? p.defense === team : p.offense === team));
    const withP = mine.filter((p) => played.has(p.gameId)); const without = mine.filter((p) => !played.has(p.gameId));
    const gWith = new Set(withP.map((p) => p.gameId)).size; const gWithout = new Set(without.map((p) => p.gameId)).size;
    if (gWithout < 1) return { headline: `${player.name} has played every ${teamName(team)} game ${career ? `since ${years.at(-1)}` : 'this season'}, so there’s nothing to compare. Ask with “career” to look further back.`, notes: [], plays: [], empty: true };
    const ptsFor = (ids) => { let pts = 0; let n = 0; for (const id of ids) { const g = env.meta.games.get(id); if (!g || g.hs == null) continue; pts += side2 === 'defense' ? (g.home === team ? g.as : g.hs) : (g.home === team ? g.hs : g.as); n += 1; } return n ? pts / n : null; };
    const wIds = [...new Set(withP.map((p) => p.gameId))]; const woIds = [...new Set(without.map((p) => p.gameId))];
    const rows = [['Points per game' + (side2 === 'defense' ? ' allowed' : ''), ptsFor(wIds), ptsFor(woIds), (x) => x.toFixed(1)], ['Yards per play', mean(withP, gained), mean(without, gained), (x) => x.toFixed(1)], ['Success rate', mean(withP, (p) => (success(p) ? 1 : 0)), mean(without, (p) => (success(p) ? 1 : 0)), (x) => `${Math.round(x * 100)}%`], ['EPA per play', mean(withP.filter((p) => p.epa != null), (p) => p.epa), mean(without.filter((p) => p.epa != null), (p) => p.epa), (x) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`], ['Big-play rate', mean(withP, (p) => (explosive(p) ? 1 : 0)), mean(without, (p) => (explosive(p) ? 1 : 0)), (x) => `${(x * 100).toFixed(1)}%`]];
    const [pts] = rows;
    const gap = pts[1] != null && pts[2] != null ? pts[1] - pts[2] : null;
    const good = side2 === 'defense' ? gap < 0 : gap > 0;
    return {
      headline: `The ${teamName(team)} ${side2 === 'defense' ? 'allow' : 'score'} ${pts[3](pts[1])} points a game with ${player.name} and ${pts[3](pts[2])} without him (${gWith} games with, ${gWithout} without) — ${gap == null ? '' : good ? `${Math.abs(gap).toFixed(1)} better with him` : `${Math.abs(gap).toFixed(1)} worse with him`}.`,
      line: `${side2 === 'defense' ? 'Opponents get' : 'They get'} ${rows[1][3](rows[1][1])} yards a play with him, ${rows[1][3](rows[1][2])} without.`,
      table: { head: ['', 'With', 'Without'], rows: rows.map(([n, a, b, f]) => [n, a == null ? '—' : f(a), b == null ? '—' : f(b)]) },
      notes: [gWithout < 4 ? `Only ${gWithout} game${gWithout === 1 ? '' : 's'} without him, so treat this as a hint, not proof.` : `${gWith} games with him, ${gWithout} without.`, 'Opponents, injuries to others and game situations differ between the two sets.'], plays: [],
    };
  }

  if (k === 'tendencies') {
    const plays = narrow(await loadPlays(env, subject.kind === 'player' ? { kind: 'team', id: subject.team } : subject, years, side)).filter((p) => isRun(p) || ['pass', 'sack', 'scramble'].includes(p.playType));
    if (plays.length < 40) return { headline: 'Not enough plays to read tendencies yet.', notes: [], plays: [], empty: true };
    const runRate = mean(plays, (p) => (isRun(p) ? 1 : 0));
    const cells = [];
    for (const d of DIMS.filter((x) => ['down', 'dist', 'formation', 'score', 'quarter', 'zone', 'prev', 'tempo'].includes(x.key))) {
      for (const [v, list] of group(plays, d.of)) { if (list.length >= 15) cells.push({ label: d.say(v), n: list.length, run: mean(list, (p) => (isRun(p) ? 1 : 0)) }); }
    }
    // Two-factor cells: down x formation and down x distance are where play-callers give themselves away.
    for (const [a, b] of [['down', 'formation'], ['down', 'dist'], ['formation', 'score']]) {
      const da = DIMS.find((x) => x.key === a); const db = DIMS.find((x) => x.key === b);
      const gmap = new Map();
      for (const p of plays) { const va = da.of(p); const vb = db.of(p); if (va == null || vb == null) continue; const key = `${da.say(va)}, ${db.say(vb)}`; (gmap.get(key) || gmap.set(key, []).get(key)).push(p); }
      for (const [label, list] of gmap) if (list.length >= 15) cells.push({ label, n: list.length, run: mean(list, (p) => (isRun(p) ? 1 : 0)) });
    }
    const tells = cells.map((c) => ({ ...c, tilt: Math.abs(c.run - 0.5) })).sort((x, y) => y.tilt * Math.sqrt(y.n) - x.tilt * Math.sqrt(x.n));
    const entropy = (x) => (x <= 0 || x >= 1 ? 0 : -(x * Math.log2(x) + (1 - x) * Math.log2(1 - x)));
    const weighted = cells.length ? cells.filter((c) => !c.label.includes(',')).reduce((a, c) => a + entropy(c.run) * c.n, 0) / cells.filter((c) => !c.label.includes(',')).reduce((a, c) => a + c.n, 0) : 1;
    const scoreQ = /\b(leading|winning|ahead|trailing|losing|behind)\b/.test(said);
    const scoreRows = cells.filter((c) => /leading|trailing|tied/.test(c.label) && !c.label.includes(','));
    const say = (c) => `${c.label} they run ${Math.round(c.run * 100)}% of the time (${c.n} plays)`;
    return {
      headline: scoreQ && scoreRows.length
        ? `Run rate by score for ${who}${where ? ` ${where}` : ''}: ${scoreRows.map((c) => `${c.label} ${Math.round(c.run * 100)}%`).join(', ')} (overall ${Math.round(runRate * 100)}%).`
        : `${cap(who)} run ${Math.round(runRate * 100)}% of the time overall. Biggest tells: ${tells.slice(0, 3).map(say).join('; ')}.`,
      line: `Predictability: ${Math.round((1 - weighted) * 100)} out of 100 (0 = a coin flip in every situation, 100 = you always know).`,
      table: { head: ['Situation', 'Run %', 'Pass %', 'Plays'], rows: tells.slice(0, 10).map((c) => [cap(c.label), `${Math.round(c.run * 100)}%`, `${Math.round((1 - c.run) * 100)}%`, c.n]) },
      notes: ['Dropbacks count as passes, scrambles and sacks included. Tells are the situations where the call leans hardest one way, weighted by how often they come up.', 'The predictability score is 1 minus the average uncertainty (entropy) of run vs pass across downs, distances, formations, score and field position.'], plays: [],
    };
  }

  if (k === 'influencers' || k === 'insights') {
    const plays = narrow(await loadPlays(env, subject, years, side));
    if (plays.length < 25) return { headline: `There aren’t enough plays for ${who} to find patterns yet (${plays.length}).`, notes: [], plays: [], empty: true };
    const metrics = k === 'insights' ? ['success', 'ypp', 'explosive', 'firstDown'] : [metric];
    let rows = [];
    let avgs = {};
    for (const m of metrics) {
      const r = influencers(plays, m, { minN: Math.max(15, Math.round(plays.length / 40)) });
      avgs[m] = r.avg;
      rows.push(...r.list.slice(0, 12).map((x) => ({ ...x, m })));
    }
    // For "find me something", favour two-factor splits and the biggest surprises across measures.
    rows.sort((a, b) => b.score * (k === 'insights' && b.parts.length > 1 ? 1.3 : 1) - a.score * (k === 'insights' && a.parts.length > 1 ? 1.3 : 1));
    const seen = new Set();
    rows = rows.filter((r) => { const key = r.label + r.m; if (seen.has(r.label) && k === 'insights') return false; seen.add(r.label); return !seen.has(key); });
    const say = (r) => {
      const MM = METRICS[r.m];
      const additive = ['ypp', 'ypc', 'epa'].includes(r.m);
      const dir = r.lift > (additive ? 0 : 1);
      const opp = side === 'defense';
      if (additive) return `${r.label}, ${opp ? 'opponents get' : `${who} ${dir ? verb(subject, 'gets', 'get') : verb(subject, 'gets only', 'get only')}`} ${MM.fmt(r.value)}${MM.unit} ${r.m === 'epa' ? 'EPA' : 'a play'} (${MM.fmt(r.rest)} otherwise, ${r.n} plays)`;
      if (['explosive', 'td'].includes(r.m)) return `${r.label}, ${opp ? 'opponents hit' : `${who} ${verb(subject, 'hits', 'hit')}`} ${r.m === 'td' ? 'touchdowns' : 'big plays'} ${r.lift >= 1 ? `${r.lift.toFixed(1)}x as often` : `${Math.round((1 - r.lift) * 100)}% less often`} (${MM.fmt(r.value)} vs ${MM.fmt(r.rest)}, ${r.n} plays)`;
      return `${r.label}, ${opp ? 'opponents’ ' : ''}${MM.label} is ${MM.fmt(r.value)} vs ${MM.fmt(r.rest)} otherwise (${r.n} plays)`;
    };
    const up = rows.filter((r) => (['ypp', 'ypc', 'epa'].includes(r.m) ? r.lift > 0 : r.lift > 1));
    const down = rows.filter((r) => (['ypp', 'ypc', 'epa'].includes(r.m) ? r.lift < 0 : r.lift < 1));
    // For a defense, the offense doing well is the defense doing badly.
    // For a defense, or a bad outcome (interceptions, sacks), more of it is worse.
    const flip = (side === 'defense') !== ['int', 'sack'].includes(metric);
    const [best, worst] = flip ? [down, up] : [up, down];
    const lead = k === 'insights' ? rows.slice(0, 3) : [...best.slice(0, 2), ...worst.slice(0, 1)];
    const span = career ? `since ${years.at(-1)}` : `in ${season}`;
    return {
      headline: k === 'insights'
        ? `The wildest splits I found for ${who} ${span}: ${cap(say(lead[0]))}.`
        : `${cap(who)} ${span}: ${side === 'defense' ? 'opponents’ ' : ''}${M.label} ${M.fmt(avgs[metric])} overall. ${side === 'defense' ? 'Stingiest' : 'Best'}: ${say(best[0] || rows[0])}.${worst[0] ? ` ${side === 'defense' ? 'Most vulnerable' : 'Worst'}: ${say(worst[0])}.` : ''}`,
      table: { head: ['Situation', 'Measure', 'Value', 'Rest of the time', 'Plays'], rows: (k === 'insights' ? rows.slice(0, 8) : [...best.slice(0, 5), ...worst.slice(0, 3)]).map((r) => [cap(r.label), METRICS[r.m].label, METRICS[r.m].fmt(r.value), METRICS[r.m].fmt(r.rest), r.n]) },
      line: k === 'insights' ? lead.slice(1).map((r) => `${cap(say(r))}.`).join(' ') : '',
      notes: [`Searched ${plays.length} plays across ${DIMS.length} situations (down, distance, field zone, quarter, score, formation, tempo, run direction and gap, pass depth and direction, the play before, home/road, roof, weather, opponent) and every pair of them.`,
        'Each split is scored by how far it sits from the rest of the time and how many plays back it up, so tiny samples don’t win.', `Success = EPA above zero.`],
      plays: [],
    };
  }

  if (k === 'change') {
    let test; let control; let tLabel; let cLabel;
    if (q.brain.lately) {
      const plays = await loadPlays(env, subject, [season], side);
      const games = [...new Set(plays.map((p) => p.gameId))];
      const recent = new Set(games.slice(-3));
      test = plays.filter((p) => recent.has(p.gameId)); control = plays.filter((p) => !recent.has(p.gameId)); tLabel = 'last 3 games'; cLabel = 'before that';
    } else {
      test = await loadPlays(env, subject, [season], side); control = await loadPlays(env, subject, [season - 1], side); tLabel = String(season); cLabel = String(season - 1);
    }
    const m = /\b(yards per carry|ypc|rushing)\b/.test(said) ? 'ypc' : /\b(success)\b/.test(said) ? 'success' : /\b(big plays?|explosive)\b/.test(said) ? 'explosive' : /\bepa\b/.test(said) ? 'epa' : 'ypp';
    const r = drivers(test, control, m);
    if (r.nT < 15 || r.nC < 15) return { headline: `Not enough plays to compare ${who} (${r.nT} vs ${r.nC}).`, notes: [], plays: [], empty: true };
    const MM = METRICS[m];
    const top = r.list.slice(0, 3);
    const say = (x) => {
      const where = x.dim.say(x.v);
      const rateBig = Math.abs(x.rate) >= Math.abs(x.mix);
      return rateBig
        ? `${where}: ${MM.fmt(x.mC)} → ${MM.fmt(x.mT)}`
        : `${where} went from ${Math.round(x.wC * 100)}% to ${Math.round(x.wT * 100)}% of plays (those average ${MM.fmt(x.mC)})`;
    };
    const share = (x) => (r.total ? Math.round((100 * x.contrib) / r.total) : 0);
    const rel = Math.abs(r.total) / (Math.abs(r.mC) || 1);
    const askedDown = /\b(down|worse|dropped|declined|fallen|fell|lower|regressed|slumping|slipping|off)\b/.test(said);
    const wentDown = r.total < 0 === !['td'].includes(m) ? r.total < 0 : r.total < 0;
    const askedUp = /\b(up|better|improved|higher|jump|improvement)\b/.test(said);
    const premise = (askedDown || askedUp) && askedDown !== wentDown ? `It actually went ${wentDown ? 'down' : 'up'}: ` : '';
    if (rel < 0.04) {
      const ups = r.list.filter((x) => x.contrib > 0).slice(0, 1); const dns = r.list.filter((x) => x.contrib < 0).slice(0, 1);
      return { headline: `${premise}${cap(poss(who))} ${MM.label} barely moved: ${MM.fmt(r.mC)} (${cLabel}) → ${MM.fmt(r.mT)} (${tLabel}).${ups[0] && dns[0] ? ` Under the hood, ${say(ups[0])} while ${say(dns[0])}, and those cancel out.` : ''}`,
        table: { head: ['Situation', cLabel, tLabel, 'Share of plays'], rows: r.list.slice(0, 8).map((x) => [cap(x.dim.say(x.v)), MM.fmt(x.mC), MM.fmt(x.mT), `${Math.round(x.wC * 100)}% → ${Math.round(x.wT * 100)}%`]) }, notes: [`${r.nT} plays (${tLabel}) against ${r.nC} (${cLabel}).`], plays: [] };
    }
    const fmtShare = (x) => { const v = share(x); return v > 100 ? 'more than all' : `about ${v}%`; };
    return {
      headline: `${premise}${cap(poss(who))} ${MM.label}: ${MM.fmt(r.mC)} (${cLabel}) → ${MM.fmt(r.mT)} (${tLabel}). ${top.length ? `Biggest driver: ${say(top[0])}, ${fmtShare(top[0])} of the change.` : 'No single situation explains it; it’s spread evenly.'}`,
      line: top.slice(1).map((x) => `${cap(say(x))} (${fmtShare(x)}).`).join(' '),
      table: { head: ['Situation', cLabel, tLabel, 'Share of plays', 'Explains'], rows: r.list.slice(0, 8).map((x) => [cap(x.dim.say(x.v)), MM.fmt(x.mC), MM.fmt(x.mT), `${Math.round(x.wC * 100)}% → ${Math.round(x.wT * 100)}%`, `${share(x)}%`]) },
      notes: [`${r.nT} plays (${tLabel}) against ${r.nC} (${cLabel}).`, 'Each situation’s part of the change is split into doing it more or less often and doing it better or worse; the parts within one way of slicing add up to the whole change. Shares can overlap between different ways of slicing.'],
      plays: [],
    };
  }

  if (k === 'result') {
    const team = subject.kind === 'team' ? subject.id : subject.team;
    const live = env.live && env.live.teams.includes(team) ? env.live : null;
    let plays; let label;
    if (live) { plays = live.plays; label = live.label; }
    else {
      const all = (await env.store.shard(`teams/${team}_${season}`).catch(() => [])).filter((p) => p.seasonType !== 'POST' || true);
      const last = all.at(-1)?.gameId;
      plays = all.filter((p) => p.gameId === last);
      const other = plays.find((p) => p.offense !== team)?.offense || plays.find((p) => p.defense !== team)?.defense;
      if (other) plays = [...plays, ...(await env.store.shard(`teams/${other}_${season}`).catch(() => [])).filter((p) => p.gameId === last && p.offense === other && !plays.some((x) => x.desc === p.desc))];
      label = plays[0] ? `Week ${plays[0].week}, ${teamName(plays[0].away)} at ${teamName(plays[0].home)}` : '';
    }
    if (!plays.length) return { headline: 'I couldn’t find that game.', notes: [], plays: [], empty: true };
    const opp = plays.find((p) => p.offense && p.offense !== team)?.offense;
    const line = (code) => {
      const o = plays.filter((p) => p.offense === code && snap(p));
      return { plays: o.length, ypp: mean(o, gained), succ: mean(o, (p) => (success(p) ? 1 : 0)), giveaways: o.filter((p) => p.interception || p.fumbleLost).length, big: o.filter(explosive).length, sacks: o.filter((p) => p.playType === 'sack').length,
        third: [o.filter((p) => p.down === 3 && (p.firstDown || p.touchdown)).length, o.filter((p) => p.down === 3).length], rz: [o.filter((p) => p.yardline100 <= 20 && p.touchdown).length, new Set(o.filter((p) => p.yardline100 <= 20).map((p) => p.drive)).size] };
    };
    const us = line(team); const them = line(opp);
    const edges = [
      ['Turnovers', us.giveaways, them.giveaways, (a, b) => b - a, (a, b) => `turnovers ${a}-${b}`],
      ['Yards per play', us.ypp, them.ypp, (a, b) => (a - b) * 2, (a, b) => `${a.toFixed(1)} yards a play to ${b.toFixed(1)}`],
      ['Success rate', us.succ, them.succ, (a, b) => (a - b) * 10, (a, b) => `${Math.round(a * 100)}% of plays successful to ${Math.round(b * 100)}%`],
      ['Big plays', us.big, them.big, (a, b) => (a - b) * 0.7, (a, b) => `${a} big plays to ${b}`],
      ['Sacks taken', us.sacks, them.sacks, (a, b) => (b - a) * 0.6, (a, b) => `sacked ${a} time${a === 1 ? '' : 's'} to ${b}`],
      ['3rd down', us.third[1] ? us.third[0] / us.third[1] : 0, them.third[1] ? them.third[0] / them.third[1] : 0, (a, b) => (a - b) * 4, () => `${us.third[0]}/${us.third[1]} on 3rd down to ${them.third[0]}/${them.third[1]}`],
      ['Red zone TDs', us.rz[0], them.rz[0], (a, b) => (a - b) * 0.8, () => `${us.rz[0]} red-zone touchdowns on ${us.rz[1]} trips to ${them.rz[0]} on ${them.rz[1]}`],
    ].map(([n, a, b, score, text]) => ({ n, a, b, score: score(a, b), text: text(a, b) }));
    const g = env.meta?.games?.get(plays[0].gameId);
    const final = g && g.hs != null ? { us: g.home === team ? g.hs : g.as, them: g.home === team ? g.as : g.hs } : live ? { us: live.scores.find((x) => x.code === team)?.score, them: live.scores.find((x) => x.code !== team)?.score } : null;
    const actuallyWon = final ? Number(final.us) > Number(final.them) : null;
    const askedWon = /\b(win|won|beat|right)\b/.test(said);
    const won = actuallyWon ?? askedWon;
    const fix = final && actuallyWon !== null && askedWon !== actuallyWon ? `They didn’t ${askedWon ? 'win' : 'lose'}: they ${actuallyWon ? 'won' : 'lost'} ${final.us}-${final.them}. ` : final ? `${actuallyWon ? 'Won' : 'Lost'} ${final.us}-${final.them}. ` : '';
    const ranked = [...edges].sort((x, y) => (won ? y.score - x.score : x.score - y.score));
    const swings = plays.filter((p) => snap(p) && p.epa != null).sort((a, b) => Math.abs(b.epa) - Math.abs(a.epa)).slice(0, 3);
    const nm = teamName(team);
    return {
      headline: `${fix}${label}: the ${nm} ${won ? 'won it' : 'lost it'} on ${ranked.slice(0, 3).filter((e) => (won ? e.score > 0 : e.score < 0)).map((e) => e.text).join(', ') || 'small margins everywhere'}.`,
      line: swings.length ? `Biggest swings: ${swings.map((p) => `${ORD[p.quarter] || 'OT'} ${Math.floor((p.clockSec || 0) / 60)}:${String((p.clockSec || 0) % 60).padStart(2, '0')}, ${String(p.desc || '').split(' ** ')[0].slice(0, 90)} (${p.epa >= 0 ? '+' : ''}${p.epa.toFixed(1)} EPA)`).join('; ')}.` : '',
      table: { head: ['', teamName(team), teamName(opp)], rows: edges.map((e) => [e.n, typeof e.a === 'number' && e.a < 1 && e.n !== 'Turnovers' && e.n !== 'Big plays' && e.n !== 'Sacks taken' && e.n !== 'Red zone TDs' ? `${Math.round(e.a * 100)}%` : (e.n === 'Yards per play' ? e.a.toFixed(1) : e.a), typeof e.b === 'number' && e.b < 1 && e.n !== 'Turnovers' && e.n !== 'Big plays' && e.n !== 'Sacks taken' && e.n !== 'Red zone TDs' ? `${Math.round(e.b * 100)}%` : (e.n === 'Yards per play' ? e.b.toFixed(1) : e.b)]) },
      notes: ['Edges are ranked by how much each usually swings a game: a turnover is worth far more than a yard a play.', swings.length ? 'Swings are the plays with the biggest change in expected points.' : 'Expected points aren’t in the live feed, so no swing plays for a game in progress.'],
      plays: swings,
    };
  }
  return null;
}
