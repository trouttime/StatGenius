// Team comparison, current drive and leaders.
import { el, card, live, fold, playList, table } from './dom.js';
import { teamStats, passers, rushers, receivers, defenders } from '../engine/gamestats.js';
import { fmt, mmss } from '../engine/metrics.js';
import { isScrimmage } from '../data/schema.js';

const made = (e) => `${e.made}-${e.att}`;
const NFL_ROWS = [
  ['Total yards', (s) => s.totalYards],
  ['Yards / play', (s) => fmt(s.yardsPerPlay)],
  ['Rushing (YPC)', (s) => `${s.rushYards} (${fmt(s.ypc)})`],
  ['Passing (YPA)', (s) => `${s.passYards} (${fmt(s.ypa)})`],
  ['Comp / Att', (s) => `${s.completions}/${s.passAtt}`],
  ['First downs', (s) => s.firstDowns],
  ['3rd down', (s) => made(s.third)],
  ['4th down', (s) => made(s.fourth)],
  ['Red zone TDs', (s) => `${s.redZone.tds}-${s.redZone.trips}`],
  ['Turnovers', (s) => s.turnovers],
  ['Sacked (yds)', (s) => `${s.sacksAllowed} (${s.sackYards})`],
  ['Penalties', (s) => `${s.penalties}-${s.penaltyYards}`],
  ['Possession', (s) => mmss(s.possession)],
  ['Success rate', (s) => (s.successRate == null ? '—' : `${fmt(s.successRate, 0)}%`)],
  ['Explosive plays', (s) => s.explosive],
];
// College uses ESPN's box score: college scoring rules differ (sacks count as rushes, for one).
const CFB_ROWS = [['Total yards', 'totalYards'], ['Rushing yards', 'rushingYards'], ['Yards / rush', 'yardsPerRushAttempt'],
  ['Passing yards', 'netPassingYards'], ['Yards / pass', 'yardsPerPass'], ['Comp / Att', 'completionAttempts'],
  ['First downs', 'firstDowns'], ['3rd down', 'thirdDownEff'], ['4th down', 'fourthDownEff'], ['Turnovers', 'turnovers'],
  ['Penalties', 'totalPenaltiesYards'], ['Possession', 'possessionTime']];

export function comparison(summary, game, mine, theirs) {
  const abbr = (id) => (id === game.home.id ? game.home.abbr : game.away.abbr);
  let rows;
  if (game.league === 'cfb') {
    const box = (id, name) => summary.boxscore?.teams?.find((t) => String(t.team.id) === id)?.statistics.find((s) => s.name === name)?.displayValue ?? '—';
    rows = CFB_ROWS.map(([label, name]) => [live(`a-${name}`, box(mine, name)), label, live(`b-${name}`, box(theirs, name))]);
  } else {
    const a = teamStats(game, mine);
    const b = teamStats(game, theirs);
    rows = NFL_ROWS.map(([label, f]) => [live(`a-${label}`, f(a)), label, live(`b-${label}`, f(b))]);
  }
  const t = table([abbr(mine), '', abbr(theirs)], rows);
  t.className = 'versus';
  return card('Team stats', t, el('p', 'note', game.league === 'cfb' ? 'From ESPN’s box score.' : 'Computed from the play-by-play. Success uses the 40/60/100% rule.'));
}

export function currentDrive(game) {
  const d = [...game.drives].reverse().find((x) => x.plays.some(isScrimmage));
  if (!d) return null;
  const abbr = d.team === game.home.id ? game.home.abbr : game.away.abbr;
  const snaps = d.plays.filter(isScrimmage);
  const yards = d.result ? d.yards : snaps.reduce((t, p) => t + p.yards, 0);
  const count = d.result ? d.offensivePlays : snaps.length;
  return card(game.state === 'in' && !d.result ? 'Current drive' : 'Last drive',
    el('p', 'big', live('drive', `${abbr}: ${count} plays, ${yards} yds`)),
    el('p', 'muted', [d.result ? d.label : null, d.seconds != null ? mmss(d.seconds) : null].filter(Boolean).join(' · ')),
    fold('current-drive', 'Plays', playList(d.plays)));
}

// ESPN's college box score has leaders ready-made.
function boxLeaders(summary, teamId) {
  const team = summary.boxscore?.players?.find((t) => String(t.team.id) === teamId);
  const WANT = { passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', defensive: 'Defense' };
  return (team?.statistics || []).filter((c) => WANT[c.name] && c.athletes.length).map((c) => {
    const list = c.name === 'defensive' ? [...c.athletes].sort((a, b) => b.stats[0] - a.stats[0]) : c.athletes;
    return el('div', null, el('h3', null, WANT[c.name]),
      table(['', ...c.labels.slice(0, 4)], list.slice(0, 4).map((a) => [a.athlete.displayName, ...a.stats.slice(0, 4)])));
  });
}

function playLeaders(summary, game, id) {
  const block = (title, head, rows) => (rows.length ? el('div', null, el('h3', null, title), table(head, rows)) : null);
  const box = summary.boxscore?.players?.find((t) => String(t.team.id) === id)?.statistics.find((c) => c.name === 'defensive');
  const defense = box
    ? [...box.athletes].sort((a, b) => b.stats[0] - a.stats[0]).slice(0, 5).map((a) => [a.athlete.displayName, a.stats[0], a.stats[2]])
    : defenders(game, id).slice(0, 5).map((d) => [d.name, d.tackles, d.sacks]);
  return [
    block('Passing', ['', 'C/A', 'YDS', 'TD', 'INT', 'RTG'], passers(game, id).map((p) => [p.name, `${p.cmp}/${p.att}`, p.yds, p.td, p.int, fmt(p.rating)])),
    block('Rushing', ['', 'CAR', 'YDS', 'AVG', 'TD', 'LG'], rushers(game, id).slice(0, 4).map((p) => [p.name, p.car, p.yds, fmt(p.yds / p.car), p.td, p.long])),
    block('Receiving', ['', 'REC', 'TGT', 'YDS', 'TD'], receivers(game, id).sort((a, b) => b.yds - a.yds).slice(0, 4).map((p) => [p.name, p.rec, p.tgt, p.yds, p.td])),
    block('Defense', ['', 'TKL', 'SK'], defense),
  ];
}

export function leaders(summary, game, mine, theirs) {
  const side = (id) => {
    const abbr = id === game.home.id ? game.home.abbr : game.away.abbr;
    return fold(`leaders-${id}`, `${abbr} leaders`, game.league === 'cfb' ? boxLeaders(summary, id) : playLeaders(summary, game, id));
  };
  return card('Leaders', side(mine), side(theirs));
}
