// Query object → computed answer: sentence, stat line, context, definitions and the plays counted.
import { runQuery, leaders, rolePlays, applyScope, applyFilters, targetShare, gameList } from '../engine/query.js';
import { statLine, fmt, ratio } from '../engine/metrics.js';
import { shareAnswer } from './share.js';
import { filtersPhrase, scopePhrase, teamName, theTeam, pct, plural, signed, METRIC_NAMES, metricValue } from './describe.js';

const short = (s) => (s.kind === 'team' ? theTeam(s.id) : s.name);
const possessive = (s) => (s.kind === 'team' ? `${theTeam(s.id)}${teamName(s.id).endsWith('s') ? '’' : '’s'}` : `${s.name}’s`);
const yds = (n) => `${n} ${Math.abs(n) === 1 ? 'yard' : 'yards'}`;
const join = (...parts) => parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

// The stat line under the headline.
function detail(line, role, type = null) {
  const bits = [];
  if (role === 'passer') {
    bits.push(`${line.cmp}/${line.att}`, `${line.yards} yds`, `${line.tds} TD`, `${line.ints} INT`, `${fmt(line.rating)} rating`, `${fmt(line.ypa)} per att`);
    if (line.sacks) bits.push(plural(line.sacks, 'sack'));
  } else if (role === 'receiver') {
    bits.push(`${plural(line.rec, 'catch', 'catches')} on ${plural(line.targets, 'target')}`, `${line.yards} yds`, `${line.tds} TD`, `${fmt(ratio(line.yards, line.targets))} per target`);
  } else if (role === 'defense' && type === 'pass') {
    bits.push(`${line.cmp}/${line.att} allowed`, `${line.yards} yds`, `${line.tds} TD`, `${line.ints} INT`, plural(line.sacks, 'sack'));
  } else {
    bits.push(role === 'rusher' || (role === 'defense' && type === 'run') ? plural(line.n, 'carry', 'carries') : role === 'offense' && type === 'run' ? plural(line.n, 'run') : plural(line.n, 'play'), `${line.yards} yds`, `${fmt(line.avg)} avg`, `${line.tds} TD`);
  }
  if (line.success != null) bits.push(`${pct(line.success)} success`);
  if (line.epaPerPlay != null) bits.push(`${signed(line.epaPerPlay)} EPA/play`);
  if (line.long != null) bits.push(`long ${line.long}`);
  return bits.join(' · ');
}

function headline(q, res, when) {
  const { line } = res;
  const what = filtersPhrase(q.filters);
  const who = short(q.subject);
  const m = q.metric;
  if (m === 'rzTdRate' && res.redZone.plays) return res.redZone.trips ? `${possessive(q.subject)} touchdown rate on plays inside the 20 ${when} is ${pct(res.redZone.rate)} (${res.redZone.tds} of ${res.redZone.trips} ${q.role === 'passer' ? 'dropbacks that were passes or runs' : 'plays'}).` : `${q.subject.name} has no plays inside the 20 ${when}.`;
  if (m === 'rzTdRate') return `${possessive(q.subject)} red zone TD rate ${when} is ${pct(res.redZone.rate)} (${res.redZone.tds} of ${res.redZone.trips} trips).`;
  if (m === 'targetShare') return join(`${possessive(q.subject)} target share`, what, when, `is ${pct(res.share)} (${plural(line.targets, 'target')}).`);
  if (m === 'convRate') return join(`${possessive(q.subject)} conversion rate`, what, when, `is ${pct(line.convRate)} (${line.conversions} of ${line.n}).`);
  if (q.role === 'defense' && q.subject.kind === 'team' && m !== 'sacks' && !q.perGame) return defenseHeadline(q, line, what, when);
  const onType = ['epaPerPlay', 'epa', 'success'].includes(m) && q.filters.playType ? (q.filters.playType === 'run' ? 'on runs' : 'on passes') : '';
  if (METRIC_NAMES[m] && m !== 'avg') return join(`${possessive(q.subject)} ${METRIC_NAMES[m]}${onType ? ` ${onType}` : ''}`, what, when, `is ${metricValue(line, m)}.`);
  const verb = q.subject.kind === 'team' ? 'have' : 'has';
  const kind = { passer: 'passing ', rusher: 'rushing ', receiver: 'receiving ' }[q.role] || '';
  if (m === 'tds') return join(who, verb, plural(line.tds, `${kind}touchdown`), what, `${when}.`);
  if (m === 'sacks' && q.subject.kind === 'team') {
    return join(who, q.role === 'defense' ? `have ${plural(line.sacks, 'sack')} on defense` : `have allowed ${plural(line.sacks, 'sack')}`, what, `${when}.`);
  }
  if (q.perGame && res.games) return join(who, q.role === 'defense' ? 'allow' : q.subject.kind === 'team' ? 'average' : 'averages', `${fmt(line.yards / res.games)} ${kind}yards per game`, what, when, `(${line.yards} in ${plural(res.games, 'game')}).`);
  if (m === 'sacks' && q.role === 'passer') return join(who, 'has been sacked', plural(line.sacks, 'time'), what, `${when}.`);
  if (m === 'ints') return join(who, verb, plural(line.ints, 'interception'), what, `${when}.`);
  if (q.role === 'passer') return join(who, 'is', `${line.cmp} of ${line.att}`, `for ${yds(line.yards)}`, what, `${when}.`);
  if (q.role === 'receiver') return join(who, verb, plural(line.rec, 'catch', 'catches'), `on ${plural(line.targets, 'target')}`, what, when, `for ${yds(line.yards)}.`);
  const unit = q.role === 'rusher' ? plural(line.n, 'carry', 'carries') : q.role === 'offense' && q.filters.playType === 'run' ? plural(line.n, 'run') : q.role === 'offense' && q.filters.playType === 'pass' ? plural(line.n, 'dropback') : plural(line.n, 'play');
  const note = q.role === 'defense' ? 'allowed' : '';
  return join(who, verb, note, unit, what, when, `for ${yds(line.yards)} (${fmt(line.avg)} avg).`);
}

// A team defense is told from the offense's side: what opponents did against them.
function defenseHeadline(q, line, what, when) {
  const them = theTeam(q.subject.id, false);
  const type = q.filters.playType;
  // "Opponents ran 50 plays … when leading" would be read as the opponents leading: name the side.
  what = what.replace(/\bwhen (leading|trailing)( by (\d+)\+)?/, (x, v, by, n) => `while they ${v === 'leading' ? 'led' : 'trailed'}${n ? ` by ${n}+` : ''}`);
  const ok = line.success != null ? `, ${pct(line.success)} of them successful for the offense` : '';
  if (METRIC_NAMES[q.metric] && !['avg', 'long', 'ypa'].includes(q.metric)) return join(`Opponents’ ${METRIC_NAMES[q.metric]}${type ? ` ${type === 'run' ? 'on runs' : 'on passes'}` : ''} against ${them}`, what, when, `is ${metricValue(line, q.metric)} (${['compPct', 'rating', 'cpoe', 'adot'].includes(q.metric) ? plural(line.att, 'attempt') : plural(line.n, type === 'run' ? 'carry' : type === 'pass' ? 'dropback' : 'play', type === 'run' ? 'carries' : null)}).`);
  if (type === 'pass') return join(`Opponents went ${line.cmp} of ${line.att} for ${line.yards} yards against ${them}`, what, when, `(${fmt(line.ypa)} per attempt), with ${plural(line.sacks, 'sack')} and ${plural(line.ints, 'interception')}.`);
  if (type === 'run') return join(`Opponents ran ${plural(line.n, 'time')} against ${them}`, what, when, `for ${line.yards} yards (${fmt(line.avg)} a carry${ok}).`);
  return join(`Opponents ran ${plural(line.n, 'play')} against ${them}`, what, when, `for ${line.yards} yards (${fmt(line.avg)} a play${ok}).`);
}

const basis = (line) => (line.successBasis === 'epa' ? 'Success = EPA above zero.'
  : line.successBasis === 'mixed' ? 'Success = EPA above zero; plays without EPA use the 40/60/100% rule.'
    : line.success != null ? 'Success = 40% of yards to go on 1st down, 60% on 2nd, 100% on 3rd and 4th.' : null);

// "After a Goff completion" → "after a Goff completion": only the first letter drops, names keep their capitals.
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function compareValue(q, line) {
  // Head to head, "who has more" means totals.
  if (q.compare?.by === 'subject' && ['yards', 'tds', 'targets', 'rec', 'ints', 'sacks', 'firstDowns'].includes(q.metric)) {
    return { m: q.metric, name: { tds: 'touchdowns', rec: 'catches', ints: 'interceptions', firstDowns: 'first downs' }[q.metric] || q.metric };
  }
  const m = ['count', 'yards', 'tds', null, 'sacks', 'ints', 'targets', 'rec', 'firstDowns'].includes(q.metric)
    ? { passer: 'rating', receiver: 'ypa', rusher: 'avg' }[q.role] || 'avg' : q.metric;
  return { m, name: m === 'avg' ? (q.role === 'rusher' ? 'yards per carry' : 'yards per play') : METRIC_NAMES[m] };
}

const label0 = (m, name) => (m === 'ypa' ? 'yards per target' : name);
function splitTable(q, columns) {
  const passing = q.role === 'passer';
  const rows = passing
    ? [['Comp/Att', (l) => `${l.cmp}/${l.att}`], ['Comp %', (l) => pct(l.compPct)], ['Yards', (l) => l.yards], ['Per att', (l) => fmt(l.ypa)], ['TD / INT', (l) => `${l.tds} / ${l.ints}`], ['Rating', (l) => fmt(l.rating)], ['EPA/play', (l) => signed(l.epaPerPlay)], ['Success', (l) => pct(l.success)]]
    : [[q.role === 'receiver' ? 'Targets' : 'Plays', (l) => (q.role === 'receiver' ? l.targets : l.n)], ['Yards', (l) => l.yards], ['Average', (l) => fmt(q.role === 'receiver' ? ratio(l.yards, l.targets) : l.avg)], ['TD', (l) => l.tds], ['EPA/play', (l) => signed(l.epaPerPlay)], ['Success', (l) => pct(l.success)]];
  return { head: ['', ...columns.map((c) => c.label)], rows: rows.map(([name, f]) => [name, ...columns.map((c) => f(c.line))]) };
}

// data: { plays, teamPlays, ctx: { season, firstSeason, gameLabel } }
export function buildAnswer(q, data) {
  const { plays, ctx } = data;
  const when = scopePhrase(q.scope, ctx);
  const notes = [...(data.notes || [])];
  if (q.intent === 'leader') return leaderAnswer(q, data, when, notes);
  if (q.intent === 'lastTime') return lastTimeAnswer(q, data, notes);

  if (q.compare?.by === 'split' || q.compare?.by === 'subject') {
    const columns = q.compare.by === 'split'
      ? q.compare.values.map((v) => ({ label: v.label, ...runQuery(plays, { ...q, filters: { ...q.filters, ...v.filters } }, ctx) }))
      : [q.subject, q.compare.subject, ...(q.compare.more || [])].map((s) => ({ label: s.name, ...runQuery(data.playsFor?.[s.id] || plays, { ...q, subject: s }, ctx) }));
    if (q.compare.name === 'breakdown') {
      const bits = columns.map((c) => `${c.label} ${c.line.n} for ${c.line.yards} yards`);
      for (const c of columns) if (c.lowSample) notes.push(`Small sample: only ${plural(c.sample, 'play')} for ${c.label}.`);
      notes.push('Plays with no recorded direction or location are not in any column.');
      notes.push(basis(columns[0].line));
      return { headline: join(`${possessive(q.subject)} ${q.compare.title === 'play type' ? 'plays,' : { run: 'runs', pass: 'passes' }[q.filters.playType] || (q.role === 'rusher' ? 'carries' : q.role === 'passer' ? 'passes' : 'plays')} ${q.compare.title === 'play type' ? 'run vs pass' : `by ${q.compare.title}`}`, filtersPhrase(q.compare.title === 'play type' ? {} : q.filters).replace(/^on (runs|passes)\s*/, ''), when, `: ${bits.join(', ')}`).replace(' :', ':') + '.', table: splitTable(q, columns), notes: notes.filter(Boolean), groups: columns.map((c) => ({ label: c.label, plays: c.plays })), plays: [], lowSample: columns.some((c) => c.lowSample) };
    }
    const { m, name } = compareValue(q, columns[0].line);
    const val = (c) => (m === 'ypa' && q.role === 'receiver' ? ratio(c.line.yards, c.line.targets) : c.line[m]);
    const show = (c) => (m === 'ypa' && q.role === 'receiver' ? fmt(val(c)) : metricValue(c.line, m));
    const [a, b] = columns;
    if (columns.length > 2 && q.compare.by === 'subject') {
      // Three or more players: one sentence in order of the stat asked about, and a table with everyone.
      const vals = columns.filter((c) => val(c) != null).sort((x, y) => val(y) - val(x));
      const what = q.metric ? label0(m, name) : 'yards per target';
      for (const c of columns) if (c.lowSample) notes.push(`Small sample: only ${plural(c.sample, 'play')} for ${c.label}.`);
      notes.push(basis(a.line));
      return { headline: join(`${what[0].toUpperCase()}${what.slice(1)}`, filtersPhrase(q.filters), `${when}: ${vals.map((c) => `${c.label} ${m === 'ypa' && q.role === 'receiver' ? fmt(val(c)) : metricValue(c.line, m)}`).join(', ')}`) + '.', table: splitTable(q, columns), notes: notes.filter(Boolean), groups: columns.map((c) => ({ label: c.label, plays: c.plays })), plays: [], lowSample: columns.some((c) => c.lowSample) };
    }
    const label = m === 'ypa' && q.role === 'receiver' ? 'yards per target' : name;
    // Two players and no particular stat asked ("Vaki vs Pacheco stats"): give each one's whole line.
    const line = (c) => (q.role === 'passer' ? `${c.line.cmp ?? c.line.completions ?? '?'}/${c.line.att ?? c.line.n} for ${c.line.yards} yards, ${c.line.tds ?? 0} TD, ${c.line.ints ?? 0} INT`
      : q.role === 'receiver' ? `${c.line.rec ?? c.line.completions ?? '?'} catches on ${c.line.targets ?? c.line.n} targets for ${c.line.yards} yards${c.line.tds ? `, ${c.line.tds} TD` : ''}`
        : `${c.line.n} carries for ${c.line.yards} yards (${fmt(ratio(c.line.yards, c.line.n))} a carry)${c.line.tds ? `, ${c.line.tds} TD` : ''}`);
    const whole = q.compare.by === 'subject' && !q.metric && val(a) != null && val(b) != null;
    const lead = val(a) == null || val(b) == null ? 'There is not enough to compare'
      : whole ? join(`${when ? when.charAt(0).toUpperCase() + when.slice(1) : 'Head to head'}${filtersPhrase(q.filters) ? ` ${filtersPhrase(q.filters)}` : ''}: ${a.label} ${line(a)}; ${b.label} ${line(b)}`)
      : q.compare.by === 'split'
        ? join(`${possessive(q.subject)} ${label}`, filtersPhrase(q.filters), when, `is ${show(a)} ${low(a.label)} and ${show(b)} ${low(b.label)}`)
        : join(`${label[0].toUpperCase()}${label.slice(1)}`, filtersPhrase(q.filters), `${when}: ${a.label} ${show(a)}, ${b.label} ${show(b)}`);
    for (const c of columns) if (c.lowSample) notes.push(`Small sample: only ${plural(c.sample, 'play')} for ${c.label}.`);
    if (columns.some((c) => c.unknown)) notes.push('Some games have no recorded temperature and are left out.');
    if (q.compare.name === 'roof') notes.push('Indoors = dome or closed roof. Outdoors = open-air stadium or open roof.');
    if (q.compare.name === 'gap') notes.push('Outside = runs around an end. Inside = up the middle. Guard and tackle runs are in neither.');
    notes.push(basis(a.line));
    return { headline: `${lead}.`, table: splitTable(q, columns), notes: notes.filter(Boolean), groups: columns.map((c) => ({ label: c.label, plays: c.plays })), plays: [], lowSample: columns.some((c) => c.lowSample) };
  }

  if (q.metric === 'share') { const out = shareAnswer(q, data, notes); if (out) return out; }
  const res = runQuery(plays, q, ctx);
  if (q.metric === 'targetShare' && data.teamPlays) res.share = targetShare(res.plays, data.teamPlays);
  if (!res.plays.length && q.metric !== 'rzTdRate') {
    const none = { rusher: 'carries', passer: 'passes', receiver: 'targets' }[q.role] || { run: 'runs', pass: 'passes' }[q.filters.playType] || 'plays';
    // Nothing in this game: show the season alongside, so the answer is still useful.
    let season = null;
    if (q.scope.kind === 'game') {
      const wider = runQuery(plays, { ...q, scope: { kind: 'season', season: ctx.season } }, ctx);
      if (wider.plays.length) season = `This season: ${detail(wider.line, q.role)}`;
    }
    return { headline: join(`No ${none} for ${q.subject.kind === 'team' ? theTeam(q.subject.id, false) : q.subject.name}`, filtersPhrase(q.filters), `${when}.`), line: '', context: season, notes: notes.filter(Boolean), plays: [], empty: true };
  }
  // Plays, but none the rate is made of (only sacks, no attempts): say so instead of showing a dash.
  if (METRIC_NAMES[q.metric] && metricValue(res.line, q.metric) === '—') {
    const base = { rusher: 'carries', passer: 'pass attempts', receiver: 'targets' }[q.role] || 'plays';
    return { headline: join(`${q.subject.kind === 'team' ? theTeam(q.subject.id) : q.subject.name} had no ${base}`, filtersPhrase(q.filters), when, `, so there is no ${METRIC_NAMES[q.metric]}`).replace(' ,', ',') + (q.role === 'passer' && res.line.sacks ? ` (only ${plural(res.line.sacks, 'sack')}).` : '.'), line: detail(res.line, q.role), notes: notes.filter(Boolean), plays: res.plays, empty: true };
  }

  // Context: the same question over a wider net.
  let context = null;
  const baseScope = q.compare?.by === 'baseline' ? q.compare.scope
    : q.scope.kind === 'game' ? { kind: 'season', season: ctx.season }
      : Object.keys(q.filters).length ? q.scope : q.scope.kind === 'season' ? { kind: 'season', season: q.scope.season - 1 } : null;
  // A yardage filter picks plays by their result, so an average over them says nothing about form.
  if (baseScope && !('yardsMin' in q.filters) && !('yardsMax' in q.filters)) {
    const sameFilters = q.compare?.by === 'baseline' || q.scope.kind === 'game' || !Object.keys(q.filters).length;
    const base = runQuery(plays, { ...q, scope: baseScope, filters: sameFilters ? q.filters : {} }, ctx);
    if (base.plays.length) {
      const { m, name } = compareValue(q, res.line);
      const phrase = sameFilters ? join(filtersPhrase(q.filters), scopePhrase(baseScope, ctx)) : 'overall';
      const value = m === 'rzTdRate' ? pct(base.redZone?.rate) : metricValue(base.line, m);
      const mine = m === 'rzTdRate' ? res.redZone?.rate : res.line[m];
      const theirs = m === 'rzTdRate' ? base.redZone?.rate : base.line[m];
      const dir = mine == null || theirs == null ? null : mine > theirs + 0.05 ? 'Above' : mine < theirs - 0.05 ? 'Below' : 'In line with';
      if (dir && name) context = `${dir} ${q.subject.kind === 'team' ? 'their' : 'the'} ${value} ${name} ${phrase} (${plural(base.line.n, 'play')}).`;
    }
  }

  if (res.lowSample && q.metric !== 'rzTdRate') notes.push(`Small sample (${plural(res.sample, 'play')}).`);
  if (res.unknown) notes.push(`${plural(res.unknown, 'game')} with no recorded temperature or wind left out.`);
  notes.push(basis(res.line));
  return { headline: headline(q, res, when), line: detail(res.line, q.role, q.filters.playType), context, notes: notes.filter(Boolean), plays: res.plays, lowSample: res.lowSample };
}

function leaderAnswer(q, data, when, notes) {
  const scoped = applyFilters(applyScope(rolePlays(data.plays, q.subject, 'offense'), q.scope, data.ctx), q.filters, 'offense');
  const list = leaders(scoped, q.leaderStat, q.leaderWho);
  if (!list.length) return { headline: `No plays ${filtersPhrase(q.filters)} ${when}.`, notes, plays: [], empty: true };
  const word = { touches: 'touches (carries + targets)', carries: 'carries', targets: 'targets', yards: 'yards', tds: 'touchdowns', explosive: 'explosive plays', firstDowns: 'first downs', catches: 'catches' }[q.leaderStat];
  const tied = list.filter((r) => r.value === list[0].value);
  const names = tied.map((r) => r.name).join(' and ');
  return {
    headline: join(names, tied.length > 1 ? 'are tied with' : 'leads with', `${list[0].value} ${list[0].value === 1 ? word.replace('touches (carries + targets)', 'touch').replace('carries', 'carry').replace(/(play|yard|target|touchdown|down|catch)e?s\b/, '$1') : word}`, filtersPhrase(q.filters), `for the ${teamName(q.subject.id)}`, `${when}.`),
    table: { head: ['', word.split(' ')[0]], rows: list.slice(0, 6).map((r) => [r.name, r.value]) },
    notes, plays: scoped, groups: list.slice(0, 3).map((r) => ({ label: r.name, plays: r.plays })),
  };
}

function lastTimeAnswer(q, data, notes) {
  const { stat, min } = q.threshold;
  const all = rolePlays(data.plays, q.subject, q.role);
  const word = { yards: `${q.role === 'rusher' ? 'rushing' : q.role === 'passer' ? 'passing' : 'receiving'} yards`, tds: 'touchdowns', rec: 'catches', carries: 'carries', targets: 'targets' }[stat];
  const games = gameList(all).reverse();
  for (const id of games) {
    const plays = all.filter((p) => p.gameId === id);
    const line = statLine(plays, q.role);
    if (line[stat] >= min) {
      const p = plays[0];
      return {
        headline: `${q.subject.name} last had ${min}+ ${word} on ${p.date}, Week ${p.week} of ${p.season} against the ${teamName(p.defense)}: ${line[stat]}.`,
        line: detail(line, q.role), context: games[0] === id ? 'That was the most recent game played.' : `${plural(games.indexOf(id), 'game')} with ${word.startsWith('rushing') ? 'a carry' : 'a play'} since.`,
        notes, plays,
      };
    }
  }
  return { headline: `${q.subject.name} has not had ${min}+ ${word} since ${data.ctx.firstSeason}.`, notes, plays: [] };
}
