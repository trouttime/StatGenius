// Questions about a team's games: counts, averages, records and extremes under any mix of conditions and thresholds.
// "How many games have we scored 30+", "average rushing yards when we win", "record when we hold teams under 17", "toughest opponent faced".
import { teamName } from '../describe.js';
import { gamesOf } from './gametable.js';

const M = {
  pf: ['points scored', (r) => r.pf], pa: ['points allowed', (r) => r.pa], yards: ['total yards', (r) => r.yards], rushyards: ['rushing yards', (r) => r.rushyards], passyards: ['passing yards', (r) => r.passyards], plays: ['plays', (r) => r.plays],
  turnovers: ['turnovers', (r) => r.turnovers], takeaways: ['takeaways', (r) => r.takeaways], sacks: ['sacks allowed', (r) => r.sacks], sacksmade: ['sacks', (r) => r.sacksmade], explosive: ['explosive plays', (r) => r.explosive],
  top: ['minutes of possession', (r) => r.top], thirdrate: ['third-down conversion rate', (r) => r.thirdrate], margin: ['point margin', (r) => r.margin],
};
const MW = [
  ['pa', /\b(allow\w*|give up|gave up|hold\w*|limit\w*)( the)?( opponents?| opposing teams?| teams?| them| the other team)?( to| under| below| below| at)? ?\d*\+? ?points?\b|\bopponents? (score|scored|scoring|put up)\b|\bpoints allowed\b|\bpoints against\b/],
  ['rushyards', /\brushing yards\b|\brush(ed)? for\b|\byards on the ground\b|\bground yards\b|\brushing\b/], ['passyards', /\bpassing yards\b|\b(throw|threw|pass|passed) for\b|\bthrough the air\b/],
  ['top', /\btime of possession\b|\bminutes of possession\b|\bpossession time\b/], ['thirdrate', /\bthird.down (rate|percentage|conversion)\b/],
  ['sacks', /\b(allow|allowed|give up|gave up|take|taken|suffer\w*)\b.*\bsacks?\b|\bsacked\b/], ['sacksmade', /\bsacks?\b/], ['takeaways', /\btakeaways?\b|\bforce\w* (\d+ )?turnovers?\b/], ['turnovers', /\bturnovers?\b|\bgiveaways?\b/],
  ['explosive', /\bexplosive plays?\b|\bbig plays?\b/], ['plays', /\bplays\b|\bsnaps\b/], ['yards', /\b(total |offensive )?yards\b/], ['margin', /\bmargin\b|\bpoint differential\b/], ['pf', /\bpoints?\b|\bscor\w+\b/],
];
const CONDS = [
  ['won', 'we win', (r) => r.win, /\bwhen we (win|won)\b|\bin (our )?wins\b|\b(and|but) (still |then )?won\b|\bwe win\b/], ['lost', 'we lose', (r) => !r.win, /\bwhen we (lose|lost)\b|\bin (our )?(losses|defeats)\b|\b(and|but) (still |then )?lost\b/],
  ['home', 'we play at home', (r) => r.home, /\bat home\b|\bhome games?\b|\bhome (?:vs\.?|versus|or|and)\b|\b(?:vs\.?|versus|or|and|than) home\b/], ['away', 'we are on the road', (r) => !r.home, /\bon the road\b|\baway games?\b|\broad games?\b|\b(?:vs\.?|versus|or|and|than) away\b/],
  ['good', 'we face a winning team', (r) => r.oppwin != null && r.oppwin > 0.5, /\bagainst (teams|opponents) (over|above) \.?500\b|\bagainst (winning|good|playoff|top) (teams|opponents)\b|\bvs\.? (winning|good|playoff) teams\b|\bwinning records?\b/],
  ['bad', 'we face a losing team', (r) => r.oppwin != null && r.oppwin < 0.5, /\bagainst (teams|opponents) (under|below) \.?500\b|\bagainst (losing|bad|weak) (teams|opponents)\b|\blosing records?\b/],
  ['goodD', 'we face an above-average defense', (r) => r.oppdef != null && r.oppdef < r.lgpa, /\b(above.average|good|top|elite|strong|better than average|best) defenses?\b/],
  ['badD', 'we face a below-average defense', (r) => r.oppdef != null && r.oppdef > r.lgpa, /\b(below.average|bad|weak|poor|worse than average|worst|soft) defenses?\b/],
  ['goodO', 'we face an above-average offense', (r) => r.oppoff != null && r.oppoff > r.lgpf, /\b(above.average|good|top|elite|strong|best) offenses?\b/],
  ['badO', 'we face a below-average offense', (r) => r.oppoff != null && r.oppoff < r.lgpf, /\b(below.average|bad|weak|poor|worst) offenses?\b/],
  ['shut1h', 'we are shut out in the first half', (r) => r.pf1h === 0, /\bshut ?out\b.*\b(first half|1st half|at half|at halftime)\b|\b(no|zero|0) points in the first half\b|\bscoreless first half\b|\bfail\w* to score in the first half\b/],
  ['shutout', 'we are shut out', (r) => r.pf === 0, /\bshut ?out\b|\bscoreless games?\b/],
  ['first', 'we score first', (r) => r.scoredfirst === true, /\b(score|scored|scores) first\b|\bscoring first\b/], ['hlead', 'we lead at halftime', (r) => r.halfdiff != null && r.halfdiff > 0, /\b(lead|led|leading|ahead)( at| by) (the )?half(time)?\b/],
  ['htrail', 'we trail at halftime', (r) => r.halfdiff != null && r.halfdiff < 0, /\b(trail|trailed|trailing|behind|down) at (the )?half(time)?\b/], ['close', 'the game is within one score', (r) => Math.abs(r.margin) <= 8, /\bone.score games?\b|\bclose games?\b|\bdecided by (one score|8 points or fewer|a (touchdown|score) or less)\b|\bby a (touchdown|score) or less\b/],
  ['blow', 'the game is decided by 17+', (r) => Math.abs(r.margin) >= 17, /\bblowouts?\b/], ['blown', 'we blow a lead of 7+', (r) => !r.win && r.maxlead >= 7, /\bblow\w* (a |the |our )?leads?\b|\bblown leads?\b|\blost after leading\b|\bgave away a lead\b/],
  ['comeback', 'we come back from 7+ down', (r) => r.win && r.maxdeficit >= 7, /\bcomebacks?\b|\bcame back\b|\bcome back\b|\bwon after trailing\b/],
];
const OPS = { under: (a, n) => a < n, over: (a, n) => a > n, ge: (a, n) => a >= n, le: (a, n) => a <= n, eq: (a, n) => a === n };
function thresholds(lc) {
  const out = []; const re = /(?:(under|fewer than|less than|below|at most|no more than|over|more than|above|at least|exactly|to)\s+)?(\d{1,3})(\+| or more| or higher| or fewer| or less| or lower)?\s+((?:rushing |passing |total |offensive )?(?:points?|yards|turnovers?|takeaways?|sacks?|plays|explosive plays?))\b/g;
  for (const m of lc.matchAll(re)) {
    const w = m[1] || ''; const suf = m[3] || ''; const n = Number(m[2]); const phrase = m[4];
    const op = /under|fewer than|less than|below/.test(w) ? 'under' : /at most|no more than/.test(w) ? 'le' : /over|more than|above/.test(w) ? 'over' : /exactly/.test(w) ? 'eq' : /or fewer|or less|or lower/.test(suf) ? 'le' : w === 'to' ? 'le' : /\+|or more|or higher/.test(suf) || /at least/.test(w) ? 'ge' : /^turnovers?$|^takeaways?$|^sacks?$/.test(phrase) && !w ? 'eq' : 'ge';
    const before = lc.slice(0, m.index); const head = before.slice(-40); let key = (MW.find(([, re2]) => re2.test(`${head} ${phrase}`)) || [])[0] || 'pf';
    if (/points?/.test(phrase)) key = /\b(allow\w*|hold\w*|limit\w*|give up|gave up|against)\b/.test(head) || /\b(opponents?|them)\b/.test(head) ? 'pa' : 'pf';
    else if (/rushing/.test(phrase) || /\brush\w* for\b/.test(head)) key = 'rushyards'; else if (/passing/.test(phrase) || /\b(throw|threw|pass|passed) for\b/.test(head)) key = 'passyards';
    else if (/total|offensive/.test(phrase)) key = 'yards'; else if (/yards/.test(phrase)) key = /\brush\w* for\b|\bground\b/.test(head) ? 'rushyards' : /\b(throw|threw|pass|passed) for\b/.test(head) ? 'passyards' : 'yards';
    else if (/turnover/.test(phrase)) key = 'turnovers'; else if (/takeaway/.test(phrase)) key = 'takeaways'; else if (/sack/.test(phrase)) key = /\b(allow|allowed|take|taken|give up|gave up)\b/.test(head) ? 'sacks' : 'sacksmade'; else if (/plays/.test(phrase) && !/explosive/.test(phrase)) key = 'plays'; else if (/explosive/.test(phrase)) key = 'explosive';
    out.push({ key, op, n });
  }
  for (const m of lc.matchAll(/\b(?:hold|held|holding|limit|limited|keep|kept|keeping)(?: the)?(?: opponents?| teams?| them| other teams?)? (to|under|below|fewer than|less than) (\d{1,2})\b(?! ?(yards|plays|turnovers|sacks))/g)) out.push({ key: 'pa', op: m[1] === 'to' ? 'le' : 'under', n: Number(m[2]) });
  return out;
}
export function parseGameQ(lc) {
  if (/\b(1st|2nd|3rd|4th|first|second|third|fourth) (and \w+|down|quarter)\b|\bred.?zone\b|\bgoal.?line\b|\bshotgun\b|\bdeep\b|\bplay action\b|\bper (play|drive|carry|attempt|dropback)\b|\binside the \d+|\b(two.minute|fourth.quarter)\b/.test(lc)) return null;
  const wl = /\b(in|when|during)\b.*\b(wins?|won)\b.*\b(vs\.?|versus|and|compared (to|with)|or)\b.*\b(losses|lost|loss|defeats)\b/.test(lc);
  if (wl) { const ms = (MW.find(([, re]) => re.test(lc.replace(/\bwins?\b|\blosses\b/g, ''))) || [])[0]; if (ms && /\b(we|our|us|lions|team)\b/.test(lc)) return { op: 'wl', measure: ms }; }
  const ex = lc.match(/\bwhich (?:of our )?games?\b.*\b(most|fewest|highest|lowest|least|biggest|smallest|best|worst)\b/);
  if (ex && !/\bgame_rank\b/.test(lc)) { const ms = (MW.find(([, re]) => re.test(lc.replace(/\bwhich (of our )?games?\b/, ''))) || [])[0]; if (ms && ms !== 'pf' && ms !== 'pa' && /\b(we|our|us|lions|team|of our)\b/.test(lc)) return { op: 'extreme', measure: ms, low: /\b(fewest|lowest|least|smallest|worst)\b/.test(lc) }; }
  if (/\b(vs\.?|versus|compare\w*)\b/.test(lc) && !/\b(home|away|road)\b/.test(lc)) return null;
  if (/\b(prime ?time|night|sunday|monday|thursday|saturday|1pm|4pm|cold|hot|warm|dome|domes|indoors?|outdoors?|grass|turf|wind\w*|rain\w*|snow\w*|weather|late in the sea\w*|early in the sea\w*|early season|late season|after (a|the) bye|rest|divisional|division|conference|primetime|in (january|december|november|october|september)|(19|20)\d\d)\b/.test(lc)) return null;
  if (!/\b(we|our|us|we've|lions|team|offense|offensive|defense|defensive|opponents?)\b/.test(lc)) return null;
  if (/\bwhen (was|did|is)\b|\blast time\b|\bhow many games (did|does|do|has|had) (?!we\b|our\b|the\b|us\b)\w+/.test(lc)) return null;
  if (/\b(catches|carries|targets|receptions|completions|attempts)\b/.test(lc)) return null;
  const opq0 = /\b(toughest|hardest|strongest|best|worst|weakest|easiest)\b.*\b(opponent|team)s?\b.*\b(faced|played|beat|beaten|lost to)\b|\b(best|worst) (team|opponent) we (have )?(beat|beaten|lost to|faced|played)\b|\bstrength of (our )?schedule\b/.test(lc);
  if (/\b(career|since 20\d\d|all.time|ever|history|playoffs?|super bowl|last year|vs the|against the)\b/.test(lc) && !/\bagainst the (winning|good|playoff)\b/.test(lc)) return null;
  if (!opq0 && /\b(who|which player)\b|\b(he|his|goff|gibbs|st\.? brown|laporta)\b/.test(lc)) return null;
  let conds = CONDS.filter((c) => c[3].test(lc)).map((c) => c[0]); if (conds.includes('shut1h')) conds = conds.filter((c) => c !== 'shutout' && c !== 'hlead' && c !== 'htrail'); const th = thresholds(lc);
  if (conds.includes('home') && conds.includes('away')) conds = conds.filter((c) => c !== 'away'); // "home vs away" is one split: home games against the rest
  if (/\bhow many wins\b|\bmargin of victory\b|\bwon\b.*\bby\b/.test(lc) && !conds.includes('won')) conds.push('won'); if (/\bhow many (losses|defeats)\b/.test(lc) && !conds.includes('lost')) conds.push('lost');
  const opq = lc.match(/\b(toughest|hardest|strongest|best|worst|weakest|easiest)\b.*\b(opponent|team)s?\b.*\b(faced|played|beat|beaten|lost to)\b|\b(best|worst) (team|opponent) we (have )?(beat|beaten|lost to|faced|played)\b|\bstrength of (our )?schedule\b/);
  if (opq) return { op: 'opp', kind: /\bbeat|beaten\b/.test(lc) ? 'beat' : /\blost to\b/.test(lc) ? 'lostto' : /\b(worst|weakest|easiest)\b/.test(lc) ? 'easiest' : 'toughest' };
  const count = /\bhow many (games|times|wins|losses|defeats|comebacks?|blown leads?)\b/.test(lc); const rec = /\b(record|how often|how do we do|how are we|do we win|are we)\b/.test(lc);
  const avg0 = /\b(average|avg|mean|on average|how many .* per game|per game)\b/.test(lc); const avg = avg0 || (!count && !rec && /\b(time of possession|margin|yards|points|turnovers|sacks|plays)\b/.test(lc) && /\bwhat is\b/.test(lc));
  if (!conds.length && !th.length) return null;
  let measure = (MW.find(([, re]) => re.test(lc)) || [])[0]; if (th.length && !avg) measure = null;
  if (avg && !conds.length && !th.length) return null;
  if (!count && !rec && !avg) { if (!th.length || !/\b(when|if|in games)\b/.test(lc)) return null; }
  if (avg && !count && conds.every((k) => k === 'home' || k === 'away') && ['turnovers', 'takeaways', 'sacks', 'sacksmade', 'explosive', 'plays'].includes(measure)) return null;
  return { op: avg && measure && !count ? 'avg' : count ? 'count' : 'record', conds, th, measure };
}
const rec = (gs) => `${gs.filter((g) => g.win).length}-${gs.filter((g) => g.margin < 0).length}${gs.some((g) => g.margin === 0) ? `-${gs.filter((g) => g.margin === 0).length}` : ''}`;
const mean = (gs, f) => gs.reduce((a, g) => a + f(g), 0) / (gs.length || 1); const sgn = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`;
const phrase = (conds, th) => [...conds.map((k) => CONDS.find((c) => c[0] === k)[1]), ...th.map((t) => `${M[t.key][0]} ${{ under: 'under', over: 'over', ge: 'at least', le: 'at most', eq: 'exactly' }[t.op]} ${t.n}`)].join(' and ');
export function runGameQ(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const all0 = gamesOf(plays); const tp = new Map(); for (const r of all0) { const e = tp.get(r.team) || { pf: 0, pa: 0, n: 0 }; e.pf += r.pf; e.pa += r.pa; e.n += 1; tp.set(r.team, e); }
  const lgpf = [...tp.values()].reduce((a, e) => a + e.pf, 0) / [...tp.values()].reduce((a, e) => a + e.n, 0);
  const all = all0.map((r) => { const o = tp.get(r.opp); return o ? { ...r, oppdef: o.pa / o.n, oppoff: o.pf / o.n, lgpa: lgpf, lgpf } : r; }); const mine = all.filter((r) => r.team === team).sort((a, b) => a.week - b.week);
  if (mine.length < 4) return { headline: 'I don’t have enough finished games for that.', notes: [], plays: [], empty: true };
  const tn = teamName(team);
  if (args.op === 'opp') {
    const pool = mine.filter((r) => r.oppwin != null && (args.kind !== 'beat' || r.win) && (args.kind !== 'lostto' || !r.win)); if (!pool.length) return { headline: 'There are no games like that yet.', notes: [], plays: [], empty: true };
    pool.sort((a, b) => (args.kind === 'easiest' ? a.oppwin - b.oppwin : b.oppwin - a.oppwin)); const t = pool[0]; const pct = (v) => `${Math.round(v * 100)}%`;
    const lab = { toughest: 'toughest opponent faced', easiest: 'weakest opponent faced', beat: 'best team beaten', lostto: 'best team lost to' }[args.kind];
    return { headline: `${tn.endsWith('s') ? `${tn}’` : `${tn}’s`} ${lab} by win rate: ${teamName(t.opp)} (${pct(t.oppwin)} wins this season), Week ${t.week}, ${t.win ? 'W' : 'L'} by ${Math.abs(t.margin)}.`, line: `Next: ${pool.slice(1, 4).map((r) => `${teamName(r.opp)} ${pct(r.oppwin)} (${r.win ? 'W' : 'L'} ${Math.abs(r.margin)})`).join(', ')}.`,
      table: { head: ['Week', 'Opponent', 'Their win rate', 'Result'], rows: pool.slice(0, 6).map((r) => [r.week, teamName(r.opp), pct(r.oppwin), `${r.win ? 'W' : 'L'} ${Math.abs(r.margin)}`]) }, notes: ['Opponent strength is their full-season win rate in the games in this data, so early-season opponents count their later games too.'], plays: [] };
  }
  if (args.op === 'wl') { const m = M[args.measure]; const f = m[1]; const w = mine.filter((r) => r.win && f(r) != null); const l = mine.filter((r) => !r.win && f(r) != null); const fm = (v) => (args.measure === 'thirdrate' ? `${v.toFixed(1)}%` : v.toFixed(1)); if (!w.length || !l.length) return { headline: 'I need both wins and losses for that.', notes: [], plays: [], empty: true };
    return { headline: `${tn} average ${fm(mean(w, f))} ${m[0]} in wins (${w.length}) and ${fm(mean(l, f))} in losses (${l.length}).`, notes: ['Built from this season’s finished games; time of possession is estimated from drive clocks.'], plays: [] }; }
  if (args.op === 'extreme') { const m = M[args.measure]; const rows = mine.filter((r) => m[1](r) != null).sort((a, b) => (args.low ? m[1](a) - m[1](b) : m[1](b) - m[1](a))); const t = rows[0];
    return { headline: `${tn} had the ${args.low ? 'fewest' : 'most'} ${m[0]} in Week ${t.week} against ${teamName(t.opp)}: ${(+m[1](t).toFixed(1))} (${t.win ? 'W' : 'L'} by ${Math.abs(t.margin)}).`, line: `Next: ${rows.slice(1, 4).map((r) => `Week ${r.week} vs ${r.opp} ${(+m[1](r).toFixed(1))}`).join('; ')}.`, table: { head: ['Week', 'Opponent', m[0], 'Result'], rows: rows.slice(0, 6).map((r) => [r.week, teamName(r.opp), +m[1](r).toFixed(1), `${r.win ? 'W' : 'L'} ${Math.abs(r.margin)}`]) }, notes: ['Built from this season’s finished games.'], plays: [] }; }
  const pass = (r) => args.conds.every((k) => CONDS.find((c) => c[0] === k)[2](r)) && args.th.every((t) => { const v = M[t.key][1](r); return v != null && OPS[t.op](v, t.n); });
  const yes = mine.filter(pass); const no = mine.filter((r) => !pass(r)); const what = phrase(args.conds, args.th);
  if (args.op === 'count') return { headline: `${tn} ${yes.length} of ${mine.length} games where ${what}.`.replace(`${tn} `, `${tn}: `), line: yes.length ? `${yes.slice(0, 8).map((r) => `Week ${r.week} vs ${r.opp} (${r.win ? 'W' : 'L'} ${Math.abs(r.margin)})`).join('; ')}.` : '', notes: ['Built from this season’s finished games. Points come from touchdowns (7) and made field goals (3), so they can be a point or two off the final score.'], plays: [] };
  if (args.op === 'avg') { const m = M[args.measure]; const f = m[1]; const fmt = (v) => (args.measure === 'thirdrate' ? `${v.toFixed(1)}%` : v.toFixed(1)); const A = yes.filter((r) => f(r) != null);
    return { headline: `${tn} average ${fmt(mean(A, f))} ${m[0]} per game${what ? ` when ${what}` : ''} (${A.length} games).`, line: no.length ? `In the other ${no.length} games: ${fmt(mean(no.filter((r) => f(r) != null), f))}.` : '', notes: ['Built from this season’s finished games; time of possession is estimated from drive clocks.'], plays: [] }; }
  if (yes.length < 2) return { headline: `${tn} only have ${yes.length} game${yes.length === 1 ? '' : 's'} where ${what}, which is too few to say anything.`, notes: [], plays: [] };
  return { headline: `${tn} are ${rec(yes)} (${sgn(mean(yes, (r) => r.margin))} points a game) in the ${yes.length} games where ${what}${no.length ? `, and ${rec(no)} (${sgn(mean(no, (r) => r.margin))}) in the others` : ''}.`, line: 'Margin is final score difference from the team’s side.',
    table: { head: ['Games', 'Record', 'Avg margin', 'Count'], rows: [[`Where ${what}`, rec(yes), sgn(mean(yes, (r) => r.margin)), yes.length], ...(no.length ? [['Otherwise', rec(no), sgn(mean(no, (r) => r.margin)), no.length]] : [])] }, notes: ['Built from this season’s finished games.'], plays: [] };
}
