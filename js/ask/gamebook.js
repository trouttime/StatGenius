// Questions about one game as it is (or was) played: the last play, who scored, the drive in progress, the scoring summary, a box score,
// conversions, first downs, biggest plays, time of possession, timeouts. Everything is counted from that game's plays.
import { teamName } from './describe.js';

const QW = ['', '1st', '2nd', '3rd', '4th', 'OT'];
const when = (p) => `${QW[p.quarter] || `Q${p.quarter}`} ${p.clock || clock(p.clockSec)}`;
const clock = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const desc = (p) => String(p.desc || '').split(' ** ')[0].replace(/\s+/g, ' ').trim();
const realPlay = (p) => p.playType && !['kneel', 'spike'].includes(p.playType) || /\b(pass|run|rush|sacked|scramble|punt|field goal|kick)\b/i.test(desc(p));
const scoring = (p) => p.touchdown || /\bfield goal is good\b|\bsafety\b/i.test(desc(p)) && !/no good/i.test(desc(p));
const points = (p) => (p.touchdown ? 6 : /field goal is good/i.test(desc(p)) ? 3 : /safety/i.test(desc(p)) ? 2 : 0);
const converted = (p) => p.firstDown || p.touchdown;
const isSack = (p) => p.playType === 'sack' || /\bsacked\b/i.test(desc(p));
const isTimeout = (p) => p.timeoutBy || /^timeout\b/i.test(desc(p));

// What kind of game question this is, or null. `t` is the normalized question.
const GAME = /\b(today|tonight|right now|so far|this game|the game|in game|live|this drive|current drive|last play|currently)\b/;
export function detectGame(t) {
  // "The game against Dallas" names a past meeting, not the game on now.
  const g = GAME.test(t.replace(/\bthe game (against|vs|versus|at|with)\b/g, ' '));
  if (/\b(last|previous|latest|most recent) play\b(?! (the|against|vs|versus|on|in|at|a|them|us|him)\b)|\bwhat (just )?happened\b|\bwhat was that( play)?\b/.test(t)) return { kind: 'lastPlay' };
  if (/\b(who (just )?scored( last)?|last (\w+ )?(score|scoring play|touchdown|td|points)|latest score|who scored the last)\b/.test(t) && !/\b(season|career|week \d+|since)\b/.test(t)) return { kind: 'lastScore' };
  if (/\b(scoring (summary|plays)|every score|all the scores|how did (they|we|\w+) score)\b/.test(t)) return { kind: 'scoring' };
  if (/\btimeouts?\b/.test(t)) return { kind: 'timeouts' };
  if (/\b(this|current|the) drive\b|\bdrive (so far|right now)\b|\bon (this|the current) drive\b/.test(t)) return { kind: 'drive' };
  if (/\b(drive (summary|chart|by drive)|drives (today|so far|this game|in the game)|every drive|list (of )?drives|how many drives)\b/.test(t)) return { kind: 'drives' };
  if (/\bbox ?score\b|\b(game|team) stats (today|so far)\b|\bstats for (both teams|the game)\b|\bhow (is|are) (the game|both teams)\b/.test(t)) return { kind: 'box' };
  if (/\b(3|three) and outs?\b|\b3 ?and ?outs?\b/.test(t)) return { kind: 'threeOuts' };
  if (g && /\b(field position|starting position|where (are|do) (their|the) drives start|drive starts?)\b/.test(t)) return { kind: 'fieldPos' };
  if (!g || /\b(vs|versus|compared?|average|this season|career|since)\b/.test(t)) return null;
  if (/\b(time of possession|possession time|top)\b/.test(t)) return { kind: 'possession' };
  if (/\b(1st|first) downs?\b/.test(t) && !/\bon 1st down\b/.test(t)) return { kind: 'firstDowns' };
  if (/\b(biggest|longest|best|top) (\d+ )?(plays?|runs?|rush(es)?|carry|carries|catch(es)?|receptions?|pass(es)?|completions?|gains?)\b|\bbig plays\b/.test(t)) return { kind: 'bigPlays', type: /\b(runs?|rush(es)?|carry|carries)\b/.test(t) ? 'run' : /\b(catch(es)?|receptions?|pass(es)?|completions?)\b/.test(t) ? 'pass' : null };
  if (/\b(3rd|third|4th|fourth) downs?\b/.test(t) && /\b(conver\w*|tries|attempts?|go for it|went for it|rate|how many|of)\b/.test(t) && !/\b(yards|carries|catches|targets|rating|passing|rushing|receiving)\b/.test(t)) return { kind: 'conversions', down: /\b(4th|fourth)\b/.test(t) ? 4 : 3 };
  if (/\b(who (has|have|got|scored) (a |any )?(touchdowns?|tds?)|touchdowns? (today|so far|scored)|scored touchdowns?)\b/.test(t) && !/\bmost\b/.test(t)) return { kind: 'tds' };
  if (/\bsacks?\b/.test(t) && !/\b(who|leader|most|leads?)\b/.test(t)) return { kind: 'sacks' };
  if (/\b(tackles?|tacklers?)\b/.test(t) && /\b(who|leader|leading|most|leads?|top)\b/.test(t)) return { kind: 'tacklers' };
  return null;
}

const name = (code) => teamName(code);
function teamLine(plays, code) {
  const off = plays.filter((p) => p.offense === code && realPlay(p));
  const scrim = off.filter((p) => ['run', 'pass', 'sack', 'scramble'].includes(p.playType) || (!p.playType && /\b(pass|left|right|middle|up the|sacked)\b/i.test(desc(p))));
  const rush = scrim.filter((p) => p.playType === 'run' || p.playType === 'scramble');
  const pass = scrim.filter((p) => p.playType === 'pass' || p.playType === 'sack');
  const sum = (a) => a.reduce((n, p) => n + (p.yards || 0), 0);
  const conv = (d) => { const s = scrim.filter((p) => p.down === d); return [s.filter(converted).length, s.length]; };
  return {
    plays: scrim.length, yards: sum(scrim), rush: sum(rush), pass: sum(pass), firstDowns: scrim.filter((p) => p.firstDown).length,
    third: conv(3), fourth: conv(4), turnovers: off.filter((p) => p.interception || p.fumbleLost).length, sacked: off.filter(isSack).length,
    tds: off.filter((p) => p.touchdown).length,
  };
}

// plays: every play of this one game, both teams. info: { live, teams: [away, home], scores, period, clock, defense }
export function gameAnswer(q, plays, info) {
  const k = q.game.kind;
  const [away, home] = info.teams;
  const team = q.subject?.kind === 'team' ? q.subject.id : q.subject?.team || null;
  const label = `${name(away)} at ${name(home)}${info.live ? '' : ' (last game)'}`;
  const out = (headline, extra = {}) => ({ headline, notes: [label, ...(extra.notes || [])], plays: extra.plays || [], table: extra.table, line: extra.line });
  const ordered = [...plays].sort((a, b) => (a.quarter - b.quarter) || (b.clockSec ?? 0) - (a.clockSec ?? 0));
  if (!ordered.length) return { headline: 'I don’t have any plays for that game yet.', notes: [], plays: [], empty: true };

  if (k === 'lastPlay') {
    const p = [...ordered].reverse().find((x) => desc(x) && !isTimeout(x)) || ordered.at(-1);
    return out(`${when(p)}, ${name(p.offense)} ball: ${desc(p)}`, { plays: [p] });
  }
  const scores = ordered.filter(scoring);
  if (k === 'lastScore') {
    const scorer = (x) => ((x.interception || x.fumbleLost) && x.touchdown ? x.defense : x.offense);
    const pool = q.game.named && team ? scores.filter((x) => scorer(x) === team && (!q.game.td || x.touchdown)) : q.game.td ? scores.filter((x) => x.touchdown) : scores;
    const p = pool.at(-1);
    if (!p) return out(q.game.named && team ? `The ${name(team)} haven’t scored${q.game.td ? ' a touchdown' : ''} in this game.` : 'No one has scored yet.');
    return out(`${name(scorer(p))} ${q.game.named ? `last scored${q.game.td ? ' a touchdown' : ''}` : 'scored last'}, ${when(p)}: ${desc(p)}`, { plays: [p] });
  }
  if (k === 'scoring') {
    if (!scores.length) return out('No scoring yet.');
    const by = (p) => ((p.interception || p.fumbleLost) && p.touchdown ? p.defense : p.offense);
    return out(`${scores.length} scoring plays.`, { table: { head: ['When', 'Team', 'Play'], rows: scores.map((p) => [when(p), name(by(p)), desc(p).slice(0, 110)]) }, plays: scores });
  }
  if (k === 'timeouts') {
    if (!info.live) return out('Timeouts only matter for a game in progress, and there isn’t one on for that team right now.');
    const half = info.period <= 2 ? [1, 2] : info.period <= 4 ? [3, 4] : [info.period];
    const left = (code, id) => Math.max(0, (info.period > 4 ? 2 : 3) - ordered.filter((p) => half.includes(p.quarter) && (p.timeoutBy === id || p.timeoutBy === code || (isTimeout(p) && new RegExp(`\\b${code}\\b`, 'i').test(desc(p))))).length);
    const rows = info.teams.map((c, i) => [name(c), left(c, info.ids?.[i])]);
    return out(`Timeouts left: ${rows.map(([n, v]) => `${n} ${v}`).join(', ')}.`, { notes: ['Counted from the timeouts in the play-by-play this half.'] });
  }
  const drives = new Map();
  for (const p of ordered) { if (p.drive == null) continue; const key = `${p.offense}:${p.drive}`; if (!drives.has(key)) drives.set(key, []); drives.get(key).push(p); }
  const driveRows = [...drives.values()].filter((d) => d.some(realPlay)).map((d) => {
    const real = d.filter(realPlay);
    const last = d.at(-1);
    const result = d.some((p) => p.touchdown && !(p.interception || p.fumbleLost)) ? 'Touchdown' : d.some((p) => /field goal is good/i.test(desc(p))) ? 'Field goal'
      : d.some((p) => p.interception) ? 'Interception' : d.some((p) => p.fumbleLost) ? 'Fumble' : d.some((p) => p.playType === 'punt' || /\bpunts?\b/i.test(desc(p))) ? 'Punt'
        : /no good/i.test(desc(last)) ? 'Missed FG' : last.down === 4 && !converted(last) ? 'Downs' : 'In progress / end of half';
    return { team: d[0].offense, plays: real.length, yards: real.filter((p) => p.playType !== 'punt' && p.playType !== 'fg').reduce((n, p) => n + (p.yards || 0), 0), result, start: d[0], list: d };
  });
  if (k === 'drive') {
    const mine = team ? driveRows.filter((d) => d.team === team) : driveRows;
    const d = mine.at(-1);
    if (!d) return out('No drives yet.');
    const now = info.live && d === driveRows.at(-1) && d.result.startsWith('In progress');
    return out(`${now ? 'This' : 'The last'} ${name(d.team)} drive: ${d.plays} plays, ${d.yards} yards${now ? ' so far' : `, ${d.result.toLowerCase()}`} (started ${when(d.start)}).`, { plays: d.list, table: { head: ['When', 'Down', 'Play'], rows: d.list.filter(realPlay).map((p) => [when(p), p.down ? `${p.down} & ${p.toGo}` : '', desc(p).slice(0, 100)]) } });
  }
  if (k === 'drives') {
    const rows = (team ? driveRows.filter((d) => d.team === team) : driveRows);
    return out(`${rows.length} drives${team ? ` for the ${name(team)}` : ''}: ${['Touchdown', 'Field goal', 'Punt'].map((r) => `${rows.filter((d) => d.result === r).length} ${r.toLowerCase()}${r === 'Punt' ? 's' : r === 'Touchdown' ? 's' : 's'}`).join(', ')}.`, { table: { head: ['Started', 'Team', 'Plays', 'Yards', 'Result'], rows: rows.map((d) => [when(d.start), name(d.team), d.plays, d.yards, d.result]) } });
  }
  if (k === 'threeOuts') {
    const tno = (d) => d.result === 'Punt' && d.plays <= 4 && !d.list.some((p) => p.firstDown);
    return out(`Three-and-outs: ${info.teams.map((c) => `${name(c)} ${driveRows.filter((d) => d.team === c && tno(d)).length}`).join(', ')} (of ${info.teams.map((c) => driveRows.filter((d) => d.team === c).length).join(' and ')} drives).`);
  }
  if (k === 'fieldPos') {
    const own = (d) => { const y = d.list.find((p) => p.yardline100 != null)?.yardline100; return y == null ? null : 100 - y; };
    const avg = (c) => { const v = driveRows.filter((d) => d.team === c).map(own).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    return out(`Average drive start: ${info.teams.map((c) => `${name(c)} their own ${avg(c) ?? '?'}`).join(', ')}.`, { notes: ['From the first snap of each drive; drives that begin with a kick are counted from where the offense took over.'] });
  }
  const lines = info.teams.map((c) => [c, teamLine(ordered, c)]);
  const pair = (f) => lines.map(([c, l]) => `${name(c)} ${f(l)}`).join(', ');
  if (k === 'box') {
    const sc = info.scores ? `${info.scores.map((s) => `${name(s.code)} ${s.score}`).join(', ')}. ` : '';
    const rows = [['Total yards', (l) => l.yards], ['Passing', (l) => l.pass], ['Rushing', (l) => l.rush], ['Plays', (l) => l.plays], ['First downs', (l) => l.firstDowns], ['3rd down', (l) => `${l.third[0]}/${l.third[1]}`], ['4th down', (l) => `${l.fourth[0]}/${l.fourth[1]}`], ['Turnovers', (l) => l.turnovers], ['Sacked', (l) => l.sacked]];
    return out(`${sc}Total yards: ${pair((l) => l.yards)}.`, { table: { head: ['', ...info.teams.map(name)], rows: rows.map(([n, f]) => [n, ...lines.map(([, l]) => f(l))]) }, notes: ['Passing yards here are net of sacks, as the NFL counts team passing.'] });
  }
  if (k === 'firstDowns') return out(`First downs: ${pair((l) => l.firstDowns)}.`, { notes: ['First downs by penalty are counted only when the feed marks them.'] });
  if (k === 'conversions') {
    const i = q.game.down === 4 ? 'fourth' : 'third';
    return out(`${q.game.down === 4 ? '4th' : '3rd'} down: ${pair((l) => `${l[i][0]} of ${l[i][1]}`)}.`);
  }
  if (k === 'sacks') return out(`Sacks: ${lines.map(([c]) => `${name(c)} defense ${lines.find(([o]) => o !== c)[1].sacked}`).join(', ')}.`);
  if (k === 'tds') {
    const tds = ordered.filter((p) => p.touchdown);
    if (!tds.length) return out('No touchdowns yet.');
    const who = (p) => p.receiver?.name || p.rusher?.name || (desc(p).match(/^\(?[^)]*\)?\s*([A-Z]\.[A-Za-z'-]+)/)?.[1]) || name(p.offense);
    return out(`Touchdowns: ${tds.map((p) => `${who(p)} (${name((p.interception || p.fumbleLost) ? p.defense : p.offense)}, ${when(p)})`).join('; ')}.`, { plays: tds });
  }
  if (k === 'bigPlays') {
    const kindOf = (p) => p.playType || (/pass/i.test(desc(p)) ? 'pass' : 'run');
    const big = ordered.filter((p) => realPlay(p) && (q.game.type ? (q.game.type === 'run' ? ['run', 'scramble'] : ['pass']).includes(kindOf(p)) && (q.game.type !== 'pass' || p.complete !== false) : ['run', 'pass', 'scramble'].includes(kindOf(p)))).sort((a, b) => (b.yards || 0) - (a.yards || 0)).slice(0, 5);
    if (!big.length) return out('No plays like that yet.');
    const who = big[0].receiver?.name || big[0].rusher?.name;
    return out(`${q.game.type === 'run' ? 'Longest run' : q.game.type === 'pass' ? 'Longest catch' : 'Biggest play'}: ${big[0].yards} yards${who ? ` by ${who}` : ''} (${name(big[0].offense)}, ${when(big[0])}).`, { table: { head: ['Yards', 'Team', 'When', 'Play'], rows: big.map((p) => [p.yards, name(p.offense), when(p), desc(p).slice(0, 90)]) }, plays: big });
  }
  if (k === 'possession') {
    const secs = Object.fromEntries(info.teams.map((c) => [c, 0]));
    for (let i = 0; i < ordered.length - 1; i++) {
      const a = ordered[i]; const b = ordered[i + 1];
      if (a.gameSecLeft == null || b.gameSecLeft == null || a.quarter !== b.quarter) continue;
      if (secs[a.offense] != null) secs[a.offense] += Math.max(0, a.gameSecLeft - b.gameSecLeft);
    }
    return out(`Time of possession, about: ${info.teams.map((c) => `${name(c)} ${clock(Math.round(secs[c]))}`).join(', ')}.`, { notes: ['Worked out from the game clock between plays, so it can be off by a little from the official figure.'] });
  }
  if (k === 'tacklers') {
    if (!info.defense?.size) return out('Tackles for a game come from the live feed; I don’t have them for this one.');
    const rows = [...info.defense.values()].filter((d) => !team || d.team === team || true).sort((a, b) => (b.tackles || 0) - (a.tackles || 0)).slice(0, 6);
    return out(`${rows[0].name} leads with ${rows[0].tackles} tackles.`, { table: { head: ['', 'Tackles', 'Sacks', 'INT'], rows: rows.map((d) => [d.name, d.tackles || 0, d.sacks || 0, d.ints || 0]) } });
  }
  return null;
}
