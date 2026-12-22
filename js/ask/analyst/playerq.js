// Questions over the player game log: games above a threshold, and who is steadiest or most boom-or-bust.
import { teamName } from '../describe.js';
import { logOf } from './playerlog.js';

const MEAS = [
  ['rushyds', 'rushing yards', /\brush(ed|ing)?( for)? ?(\d+)?\s*(yards)?|\byards on the ground\b|\brushing yards\b/, 'rusher'], ['recyds', 'receiving yards', /\breceiving yards\b|\b(catch|caught|receive|received)\b.*\byards\b|\breceiving\b/, 'receiver'],
  ['passyds', 'passing yards', /\bpassing yards\b|\b(throw|threw|pass|passed)( for)?\b.*\byards\b/, 'passer'], ['rec', 'catches', /\b(receptions?|catches|catch(ed)?)\b/, 'receiver'], ['tgt', 'targets', /\btargets?\b/, 'receiver'],
  ['rushatt', 'carries', /\b(carries|rushing attempts|rushes)\b/, 'rusher'], ['passtd', 'touchdown passes', /\btouchdown passes\b|\bthrow\w* \d+ touchdowns?\b|\bpassing touchdowns?\b/, 'passer'], ['rushtd', 'rushing touchdowns', /\brushing touchdowns?\b/, 'rusher'], ['rectd', 'receiving touchdowns', /\breceiving touchdowns?\b/, 'receiver'],
  ['td', 'touchdowns', /\btouchdowns?\b|\btds?\b/, null], ['scrimyds', 'yards from scrimmage', /\byards from scrimmage\b|\bscrimmage yards\b|\btotal yards\b/, 'rusher'],
];
const ROLEKEY = { rusher: 'rushyds', receiver: 'recyds', passer: 'passyds' };
export function parsePlayerQ(lc, { hasPlayer, playerPos } = {}) {
  if (/\b(career|since 20\d\d|all.time|ever|history|last year)\b/.test(lc)) return null;
  const cons = /\b(consistent|consistency|steady|reliable|boom.or.bust|boom.and.bust|volatile|inconsistent|up and down|week to week|week.to.week)\b/.test(lc);
  const role = /\bwide receivers?|receivers?|wrs?|tight ends?|pass catchers?\b/.test(lc) ? 'receiver' : /\b(running backs?|backs|rbs?|rushers?)\b/.test(lc) ? 'rusher' : /\b(quarterbacks?|qbs?)\b/.test(lc) ? 'passer' : null;
  if (!hasPlayer && cons && role) return { op: 'steady', role, bust: /\b(boom|bust|volatile|inconsistent|up and down)\b/.test(lc) || undefined };
  if (!hasPlayer && /\b(who|which (of our )?(players?|guys)|which (rb|wr|te|running back|receiver|tight end))\b.*\bmost (explosive|big) plays?\b|\bmost explosive (player|playmaker)\b/.test(lc)) return { op: 'explead' };
  if (!hasPlayer && /\bwho\b.*\b(most targeted|most targets|gets? (the )?most targets|leads? .* in targets)\b.*\b(first|second|third|fourth|1st|2nd|3rd|4th) down\b|\bwho\b.*\b(most targeted|most targets)\b.*\bred ?zone\b/.test(lc) && /\b(our|we|lions|team)\b/.test(lc)) { const d = lc.match(/\b(first|second|third|fourth|1st|2nd|3rd|4th) down\b/); return { op: 'tgtlead', down: d ? { first: 1, second: 2, third: 3, fourth: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 }[d[1]] : null, rz: /\bred ?zone\b/.test(lc) || undefined }; }
  if (!hasPlayer) return null;
  if (hasPlayer) { const sm = lc.match(/\b(share|percent\w*|%|portion|fraction) of (our|the team'?s|the lions'?|his team'?s) ((?:rushing|receiving|passing|total) )?(yards|touchdowns|carries|rushes|attempts|catches|receptions)\b/); if (sm) return { op: 'pshare', kind: sm[3] ? sm[3].trim() : null, what: sm[4] }; }
  if (hasPlayer && /\b(which|what) games?\b.*\b(interception|touchdown|td|fumble|sack)/.test(lc) && !/\bcareer\b/.test(lc)) { const key = /interception/.test(lc) ? 'ints' : /touchdown|td/.test(lc) ? 'td' : null; if (key) return { op: 'count', key, n: 1, cmp: 'ge', list: true }; }
  if (hasPlayer) { const bm = lc.match(/\b(completions?|catches|receptions?|runs?|carries|rushes|plays|passes|touchdowns?)\b.*?\b(?:of|for|over|from)\s+(\d{2,3})\+?\s+yards?(?: or more)?\b/); if (bm && /\bhow many\b/.test(lc)) return { op: 'big', what: bm[1], n: Number(bm[2]) }; }
  if (hasPlayer && /\btarget share\b|\b(share|percent|percentage|%) of (our|the team'?s|the lions'?|goff'?s|his team'?s) targets\b|\bwhat (share|percent\w*) of (the )?(team )?targets\b/.test(lc)) return { op: 'tshare' };
  const fdm = lc.match(/\bhow many first downs\b.*?(?:(first|second|third|fourth|1st|2nd|3rd|4th) down)?/);
  if (fdm) { const d = lc.match(/\b(first|second|third|fourth|1st|2nd|3rd|4th) down\b/); return { op: 'fd', down: d ? { first: 1, second: 2, third: 3, fourth: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 }[d[1]] : null }; }
  if (!/\bhow many (games|times)\b|\bin how many games\b/.test(lc)) return null;
  const m = lc.match(/(?:(over|more than|at least|under|fewer than|less than|exactly)\s+)?(\d{1,3})(\+| or more| or fewer| or less)?\s+(rushing yards|receiving yards|passing yards|yards|receptions?|catches|targets?|carries|touchdowns?|touchdown passes|rushing touchdowns?|receiving touchdowns?)\b/);
  const posRole = { QB: 'passer', RB: 'rusher', FB: 'rusher', WR: 'receiver', TE: 'receiver' }[playerPos];
  if (!m) { if (/\b(score[sd]?|had|have|has|get|got) (a|at least one|an?) (touchdown|td)\b|\bscored\b|\bfound the end zone\b/.test(lc)) return { op: 'count', key: 'td', n: 1, cmp: 'ge' }; return null; }
  const w = m[1] || ''; const suf = m[3] || ''; const cmp = /under|fewer|less/.test(w) || /or fewer|or less/.test(suf) ? 'lt' : /over|more than/.test(w) ? 'gt' : /exactly/.test(w) ? 'eq' : 'ge';
  const phrase = m[4]; let key = /rushing yards/.test(phrase) ? 'rushyds' : /receiving yards/.test(phrase) ? 'recyds' : /passing yards/.test(phrase) ? 'passyds' : /yards/.test(phrase) ? (/\brush/.test(lc) ? 'rushyds' : /\b(catch|caught|receiv)/.test(lc) ? 'recyds' : /\b(throw|threw|pass)/.test(lc) ? 'passyds' : ROLEKEY[posRole] || 'rushyds')
    : /receptions?|catches/.test(phrase) ? 'rec' : /targets?/.test(phrase) ? 'tgt' : /carries/.test(phrase) ? 'rushatt' : /touchdown passes/.test(phrase) ? 'passtd' : /rushing touchdown/.test(phrase) ? 'rushtd' : /receiving touchdown/.test(phrase) ? 'rectd' : (/\b(throw|threw|pass)\w*\b/.test(lc) && posRole === 'passer' ? 'passtd' : 'td');
  return { op: 'count', key, n: Number(m[2]), cmp };
}
const CMP = { ge: (a, n) => a >= n, gt: (a, n) => a > n, lt: (a, n) => a < n, eq: (a, n) => a === n };
const LABEL = Object.fromEntries(MEAS.map((m) => [m[0], m[1]]));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z ]/g, '');
export function runPlayerQ(args, { teamCode, plays, followed }) {
  const log = logOf(plays);
  if (args.op === 'steady') {
    const team = teamCode(args.team) || followed; const key = ROLEKEY[args.role]; const by = new Map();
    for (const r of log) { if (r.team !== team) continue; const a = by.get(r.id) || { name: r.name, v: [] }; a.v.push(r[key]); by.set(r.id, a); }
    const total = Math.max(...[...by.values()].map((a) => a.v.length)); const rows = [...by.values()].filter((a) => a.v.length >= Math.max(5, total * 0.5)).map((a) => { const m = a.v.reduce((x, y) => x + y, 0) / a.v.length; const sd = Math.sqrt(a.v.reduce((x, y) => x + (y - m) ** 2, 0) / a.v.length); return { ...a, m, sd, cv: m > 0 ? sd / m : 9, n: a.v.length, lo: Math.min(...a.v), hi: Math.max(...a.v) }; }).filter((a) => a.m >= (args.role === 'passer' ? 100 : 30));
    if (rows.length < 2) return { headline: 'There aren’t enough games to compare steadiness yet.', notes: [], plays: [], empty: true };
    rows.sort((a, b) => (args.bust ? b.cv - a.cv : a.cv - b.cv)); const t = rows[0]; const lab = key === 'recyds' ? 'receiving' : key === 'rushyds' ? 'rushing' : 'passing';
    return { headline: `${t.name} is ${teamName(team).endsWith('s') ? `${teamName(team)}’` : `${teamName(team)}’s`} ${args.bust ? 'most boom-or-bust' : 'most consistent'} ${args.role} week to week: ${t.m.toFixed(0)} ${lab} yards a game, ranging from ${t.lo} to ${t.hi}.`, line: `Next: ${rows.slice(1, 4).map((a) => `${a.name} (${a.m.toFixed(0)} avg, ${a.lo} to ${a.hi})`).join('; ')}.`,
      table: { head: ['Player', 'Games', 'Avg yards', 'Low', 'High', 'Spread vs avg'], rows: rows.slice(0, 6).map((a) => [a.name, a.n, a.m.toFixed(0), a.lo, a.hi, `${(a.cv * 100).toFixed(0)}%`]) }, notes: ['Steadiness is how far a player’s weekly yards swing around his own average (smaller % is steadier). Players need at least half the team’s games and a real role.'], plays: [] };
  }
  if (args.op === 'tgtlead') { const seen = new Set(); const by = new Map(); let tot = 0; for (const p of plays) { if (p.offense !== followed || p.playType !== 'pass' || !p.receiver) continue; if (args.down && p.down !== args.down) continue; if (args.rz && !(p.yardline100 <= 20)) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k); tot += 1; const e = by.get(p.receiver.id) || { name: p.receiver.name, n: 0, c: 0 }; e.n += 1; if (p.complete) e.c += 1; by.set(p.receiver.id, e); }
    const rows = [...by.values()].sort((a, b) => b.n - a.n); if (!rows.length) return { headline: 'I found no targets in that spot.', notes: [], plays: [], empty: true }; const where = args.rz ? 'in the red zone' : `on ${['', '1st', '2nd', '3rd', '4th'][args.down]} down`;
    return { headline: `${rows[0].name} is the most targeted ${teamName(followed)} receiver ${where}: ${rows[0].n} of ${tot} targets (${(rows[0].n / tot * 100).toFixed(0)}%), ${rows[0].c} caught.`, line: `Next: ${rows.slice(1, 4).map((e) => `${e.name} ${e.n}`).join(', ')}.`, table: { head: ['Player', 'Targets', 'Catches'], rows: rows.slice(0, 6).map((e) => [e.name, e.n, e.c]) }, notes: ['Built from this season’s plays.'], plays: [] }; }
  if (args.op === 'big') { const nm = norm(args.player); const want3 = nm.split(/\s+/).filter((w) => w.length > 2).pop(); const ini3 = nm.replace(/ /g, '')[0]; let n = 0; let who = ''; const w = args.what; let seen = new Set();
    const pas = /completion|passes/.test(w); const rec = /catch|reception/.test(w); const run = /run|carr|rush/.test(w);
    for (const only of [true, false]) { if (who) break; n = 0; seen = new Set();
    for (const p of plays) { if (only && p.offense !== followed) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; let hit = null; const isRun = p.playType === 'run' || p.playType === 'scramble';
      if (pas || /plays|touchdown/.test(w)) { if (p.playType === 'pass' && p.complete && p.passer && norm(p.passer.name).includes(want3) && norm(p.passer.name).replace(/ /g, '')[0] === ini3) hit = p.passer; }
      if (!hit && (rec || /plays|touchdown/.test(w)) && p.playType === 'pass' && p.complete && p.receiver && norm(p.receiver.name).includes(want3) && norm(p.receiver.name).replace(/ /g, '')[0] === ini3) hit = p.receiver;
      if (!hit && (run || /plays|touchdown/.test(w)) && isRun) { const r = p.rusher || p.passer; if (r && norm(r.name).includes(want3) && norm(r.name).replace(/ /g, '')[0] === ini3) hit = r; }
      if (!hit || (p.yards || 0) < args.n) continue; if (/touchdown/.test(w) && !(p.touchdown && !p.interception && !p.fumbleLost)) continue; seen.add(k); n += 1; who = hit.name; } }
    const label = /touchdown/.test(w) ? 'touchdowns' : pas ? 'completions' : rec ? 'catches' : run ? 'runs' : 'plays';
    return { headline: who ? `${who} has ${n} ${label} of ${args.n}+ yards this season.` : 'I couldn’t find that player’s plays.', notes: ['Built from this season’s plays.'], plays: [], empty: !who }; }
  if (args.op === 'explead') { const seen = new Set(); const by = new Map(); for (const p of plays) { if (p.offense !== followed) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k);
      const rush = p.playType === 'run' || p.playType === 'scramble'; const ex = rush ? (p.yards || 0) >= 10 : p.playType === 'pass' && p.complete && (p.yards || 0) >= 20; if (!ex) continue; const w = rush ? (p.rusher || p.passer) : p.receiver; if (!w) continue; const e = by.get(w.id) || { name: w.name, n: 0, y: 0 }; e.n += 1; e.y += p.yards || 0; by.set(w.id, e); }
    const rows = [...by.values()].sort((a, b) => b.n - a.n); if (!rows.length) return { headline: 'I found no explosive plays yet.', notes: [], plays: [], empty: true };
    return { headline: `${rows[0].name} leads the ${teamName(followed)} with ${rows[0].n} explosive plays (${rows[0].y} yards).`, line: `Next: ${rows.slice(1, 4).map((e) => `${e.name} ${e.n}`).join(', ')}.`, table: { head: ['Player', 'Explosive plays', 'Yards'], rows: rows.slice(0, 6).map((e) => [e.name, e.n, e.y]) }, notes: ['Explosive means a run of 10+ yards or a completion of 20+ yards.'], plays: [] }; }
  if (args.op === 'pshare') { const kind = args.kind; const map = { rushing: { yards: 'rushyds', touchdowns: 'rushtd', carries: 'rushatt', rushes: 'rushatt' }, receiving: { yards: 'recyds', touchdowns: 'rectd', catches: 'rec', receptions: 'rec' }, passing: { yards: 'passyds', touchdowns: 'passtd', attempts: 'passatt' } };
    let key = kind ? map[kind]?.[args.what] : null; if (!key) { const wl = norm(args.player).split(/\s+/).pop(); const pr = log.filter((r) => norm(r.name).includes(wl) && r.team === followed); const rs = pr.reduce((a, r) => a + r.rushatt, 0); const rc = pr.reduce((a, r) => a + r.tgt, 0); const ps = pr.reduce((a, r) => a + r.passatt, 0); const role = ps > rs && ps > rc ? 'passing' : rs >= rc ? 'rushing' : 'receiving'; key = map[role][args.what] || map[role].yards; }
    const want2 = norm(args.player).split(/\s+/).filter((w) => w.length > 2).pop(); const ini2 = norm(args.player).replace(/ /g, '')[0]; let tot = 0; let mine2 = 0; let nm2 = '';
    for (const r of log) { if (r.team !== followed) continue; tot += r[key]; if (norm(r.name).includes(want2) && norm(r.name).replace(/ /g, '')[0] === ini2) { mine2 += r[key]; nm2 = r.name; } }
    if (!tot || !nm2) return { headline: 'I couldn’t work out that share.', notes: [], plays: [], empty: true };
    return { headline: `${nm2} accounts for ${(mine2 / tot * 100).toFixed(1)}% of the ${teamName(followed)}’ ${LABEL[key]}: ${mine2} of ${tot}.`, notes: ['Season totals from scrimmage plays.'], plays: [] }; }
  if (args.op === 'tshare') { const want1 = norm(args.player).split(/\s+/).filter((w) => w.length > 2).pop(); const ini1 = norm(args.player).replace(/ /g, '')[0]; let tot = 0; const by = new Map();
    for (const r of log) { if (r.team !== followed) continue; tot += r.tgt; if (norm(r.name).includes(want1) && norm(r.name).replace(/ /g, '')[0] === ini1) by.set(r.name, (by.get(r.name) || 0) + r.tgt); }
    const [nm, v] = [...by.entries()].sort((a, b) => b[1] - a[1])[0] || []; if (!nm || !tot) return { headline: 'I couldn’t work out that target share.', notes: [], plays: [], empty: true };
    return { headline: `${nm} has seen ${(v / tot * 100).toFixed(1)}% of the ${teamName(followed)}’ targets this season: ${v} of ${tot}.`, notes: ['Targets are all pass attempts thrown his way, caught or not.'], plays: [] }; }
  if (args.op === 'fd') { const want0 = norm(args.player).split(/\s+/).filter((w) => w.length > 2).pop(); const ini0 = norm(args.player).replace(/ /g, '')[0]; const seen = new Set(); const by = new Map();
    for (const p of plays) { if (!p.firstDown || (args.down && p.down !== args.down) || p.offense !== followed) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k);
      const rush = p.playType === 'run' || p.playType === 'scramble'; const w = rush ? (p.rusher || p.passer) : p.receiver; if (!w || !norm(w.name).includes(want0) || norm(w.name).replace(/ /g, '')[0] !== ini0) continue; const e = by.get(w.name) || { rush: 0, rec: 0 }; if (rush) e.rush += 1; else e.rec += 1; by.set(w.name, e); }
    const [nm, e] = [...by.entries()].sort((a, b) => b[1].rush + b[1].rec - a[1].rush - a[1].rec)[0] || []; const dn = args.down ? ` on ${['', '1st', '2nd', '3rd', '4th'][args.down]} down` : '';
    if (!nm) return { headline: `I found no first downs${dn} for that player.`, notes: [], plays: [], empty: true };
    return { headline: `${nm} has ${e.rush + e.rec} first downs${dn} this season (${e.rush} rushing, ${e.rec} receiving).`, notes: ['Counts first downs by rush or catch, not by penalty.'], plays: [] }; }
  const want = norm(args.player).split(/\s+/).filter((w) => w.length > 2).pop(); const ini = norm(args.player).replace(/ /g, '')[0];
  let mine = log.filter((r) => norm(r.name).includes(want) && norm(r.name).replace(/ /g, '')[0] === ini && (!args.team || r.team === args.team));
  if (new Set(mine.map((r) => r.id)).size > 1) { const cnt = new Map(); for (const r of mine) cnt.set(r.id, (cnt.get(r.id) || 0) + (r.team === followed ? 1000 : 1)); const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0]; mine = mine.filter((r) => r.id === best); }
  if (!mine.length) return { headline: 'I couldn’t find that player’s games.', notes: [], plays: [], empty: true };
  const f = CMP[args.cmp] || CMP.ge; const hits = mine.filter((r) => f(r[args.key], args.n)); const word = { ge: 'at least', gt: 'more than', lt: 'fewer than', eq: 'exactly' }[args.cmp];
  if (args.list) { const g = hits.sort((a, b) => a.week - b.week); return { headline: g.length ? `${mine[0].name} had ${args.key === 'ints' ? 'an interception' : 'a touchdown'} in ${g.length} of ${mine.length} games this season.` : `${mine[0].name} has none this season.`, line: g.map((r) => `Week ${r.week} vs ${r.opp} (${r[args.key]})`).join('; '), notes: ['Built from this season’s plays.'], plays: [] }; }
  return { headline: `${mine[0].name} had ${word} ${args.n} ${args.n === 1 ? LABEL[args.key].replace(/s$/, '') : LABEL[args.key]} in ${hits.length} of ${mine.length} games this season.`, line: hits.length ? `${hits.sort((a, b) => a.week - b.week).slice(0, 8).map((r) => `Week ${r.week} vs ${r.opp} (${r[args.key]})`).join('; ')}.` : '',
    notes: ['Built from this season’s plays. Games only count if he had at least one play in them.'], plays: [] };
}
