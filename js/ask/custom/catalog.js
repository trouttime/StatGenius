// The base numbers that custom stats are built from. Every one is a sum over a "bag" of counts.
// Bags come from box scores (game logs, season totals) or are counted from individual plays.
import { points } from '../facts/stats.js';

const n = (b, k) => b[k] || 0;
const add = (...keys) => (b) => keys.reduce((t, k) => t + n(b, k), 0);
const isQB = (c) => c.role === 'passer';

// from: 'both' can be counted from plays (so it works with down, red zone etc.); 'box' comes only from box scores;
// 'play' only from plays. Longer phrases are matched before shorter ones.
const q = (id, re, label, f, from = 'both', one = null) => ({ id, re, label, f, from, one: one || label.replace(/(ies)$/, 'y').replace(/s$/, '') });

export const QUANTITIES = [
  q('scrimmage', /\b(yards from scrimmage|scrimmage yards|rushing (and|\+) receiving yards)\b/, 'yards from scrimmage', add('ryds', 'recyds')),
  q('allpurpose', /\b(all purpose yards|all purpose)\b/, 'all-purpose yards', add('ryds', 'recyds', 'pryds', 'kryds'), 'box'),
  q('passrush', /\b(total yards|total offense)\b/, 'total yards', (b, c) => (c.team ? (b.tyds ?? add('pyds', 'ryds')(b)) : isQB(c) ? add('pyds', 'ryds')(b) : add('ryds', 'recyds')(b))),
  q('ryds', /\b(rushing yards?|rush yards?|yards rushing|ground yards)\b/, 'rushing yards', add('ryds')),
  q('recyds', /\b(receiving yards?|yards receiving|catch yards)\b/, 'receiving yards', add('recyds')),
  q('pyds', /\b(passing yards?|pass yards?|yards passing|yards through the air)\b/, 'passing yards', add('pyds')),
  q('pryds', /\bpunt return yards?\b/, 'punt return yards', add('pryds'), 'box'),
  q('kryds', /\b(kick(off)? )?return yards?\b/, 'kickoff return yards', add('kryds'), 'box'),
  q('puntyds', /\bpunt(ing)? yards?\b/, 'punt yards', add('puntyds'), 'box'),
  q('penyds', /\bpenalty yards?\b/, 'penalty yards', add('penyds'), 'box'),
  q('yac', /\b(yards after (the )?catch|yac)\b/, 'yards after catch', add('yac'), 'play'),
  q('air', /\bair yards?\b/, 'air yards', add('air'), 'play'),
  q('yards', /\b(yards?|yardage)\b/, 'yards', (b, c) => (c.team ? (b.tyds ?? add('pyds', 'ryds')(b)) : isQB(c) ? n(b, 'pyds')
    : c.role === 'rusher' ? n(b, 'ryds') : c.role === 'receiver' ? n(b, 'recyds') : add('ryds', 'recyds')(b))),

  q('rtd', /\b(rushing|rush) (touchdowns?|tds?)\b/, 'rushing touchdowns', add('rtd')),
  q('rectd', /\b(receiving (touchdowns?|tds?)|(touchdown|td) (catches|receptions))\b/, 'receiving touchdowns', add('rectd')),
  q('ptd', /\b(passing (touchdowns?|tds?)|(touchdown|td) (passes|throws))\b/, 'passing touchdowns', add('ptd')),
  q('alltd', /\btotal (touchdowns?|tds?)\b/, 'total touchdowns', add('ptd', 'rtd', 'rectd', 'sttd', 'deftd'), 'box'),
  q('tds', /\b(touchdowns?|tds?|scores)\b/, 'touchdowns', (b, c) => (c.team ? add('ptd', 'rtd')(b) : isQB(c) ? add('ptd', 'rtd')(b) : add('rtd', 'rectd')(b))),
  q('points', /\b(points? allowed|points? (scored|for)|points?|ppg)\b/, 'points', (b, c) => (c.team ? n(b, c.side === 'defense' ? 'pa' : 'pf') : points(b)), 'box'),
  q('wins', /\b(wins?|victories)\b/, 'wins', add('wins'), 'box'),
  q('losses', /\b(losses|loss|defeats)\b/, 'losses', add('losses'), 'box', 'loss'),

  q('touches', /\b(touch(es)?)\b/, 'touches', add('car', 'rec'), 'both', 'touch'),
  q('opps', /\bopportunit(y|ies)\b/, 'opportunities (carries + targets)', add('car', 'tgt'), 'both', 'opportunity'),
  q('dropbacks', /\bdrop ?backs?\b/, 'dropbacks', add('att', 'sacked'), 'both', 'dropback'),
  q('car', /\b(carr(y|ies)|rush(ing)? attempts?|rushes|rush)\b/, 'carries', add('car'), 'both', 'carry'),
  q('cmp', /\bcompletions?\b/, 'completions', add('cmp')),
  q('inc', /\b(incompletions?|incomplete (passes|pass))\b/, 'incompletions', (b) => n(b, 'att') - n(b, 'cmp')),
  q('att', /\b((pass(ing)? )?attempts?|throws?|passes)\b/, 'pass attempts', add('att')),
  q('rec', /\b(receptions?|catch(es)?)\b/, 'catches', add('rec'), 'both', 'catch'),
  q('tgt', /\b(targets?)\b/, 'targets', add('tgt')),
  q('fd', /\b(1st downs?)\b/, 'first downs', add('fd'), 'play'),
  q('expl', /\b(explosive (plays?|runs?|catches|gains?)|big plays?|chunk plays?)\b/, 'explosive plays', add('expl'), 'play'),
  q('succ', /\bsuccessful (plays?|runs?|carries|passes)\b/, 'successful plays', add('succ'), 'play'),
  q('epa', /\bepa\b/, 'EPA', add('epa'), 'play', 'EPA'),

  q('int', /\b(interceptions? thrown|interceptions?|ints?|picks?)\b/, 'interceptions', (b, c) => n(b, c.role === 'defender' || c.side === 'defense' ? 'dint' : 'int')),
  q('sacked', /\b(sacks? (taken|allowed|given up)|times sacked)\b/, 'sacks taken', add('sacked')),
  q('tfl', /\b(tackles? for (a )?loss|tfls?)\b/, 'tackles for loss', add('tfl'), 'box', 'tackle for loss'),
  q('qbh', /\b(qb hits?|quarterback hits?|pressures?)\b/, 'QB hits', add('qbh'), 'box'),
  q('pd', /\b(pass(es)? (defended|defensed)|pass breakups?|pbus?)\b/, 'passes defended', add('pd'), 'box', 'pass defended'),
  q('forced', /\bforced fumbles?\b/, 'forced fumbles', add('ff'), 'box'),
  q('tackles', /\btackles?\b/, 'tackles', add('solo', 'twa', 'ast'), 'box'),
  q('sacks', /\bsacks?\b/, 'sacks', (b, c) => n(b, c.role === 'passer' ? 'sacked' : 'sk')),
  q('takeaways', /\btakeaways?\b/, 'takeaways', (b) => n(b, 'dint') + n(b, 'oppfuml'), 'box'),
  q('turnovers', /\b(turnovers?|giveaways?)\b/, 'turnovers', add('int', 'fuml'), 'box'),
  q('fuml', /\b(lost fumbles?|fumbles? lost)\b/, 'lost fumbles', add('fuml'), 'box'),
  q('fum', /\bfumbles?\b/, 'fumbles', add('fum'), 'box'),
  q('pen', /\b(penalt(y|ies)|flags?)\b/, 'penalties', add('pen'), 'box', 'penalty'),

  q('fga', /\b(field goal attempts?|fg attempts?|kicks? attempted)\b/, 'field goal attempts', add('fga'), 'box'),
  q('fgm', /\b(field goals?( made)?|fgs?)\b/, 'field goals', add('fgm'), 'box'),
  q('xpm', /\b(extra points?|xps?)\b/, 'extra points', add('xpm'), 'box'),
  q('punts', /\bpunts?\b/, 'punts', add('punts'), 'box'),
  q('snaps', /\bsnaps?\b/, 'snaps', (b, c) => n(b, c.role === 'defender' ? 'dsn' : 'osn'), 'box'),
  q('salary', /\b(million( dollars)?|dollars?|salary|money|cost|paid)\b/, '$ millions of salary', add('apy'), 'box', '$1M of salary'),
  q('drives', /\b(drives?|possessions?)\b/, 'drives', add('drv'), 'box'),
  q('trips', /\bred ?zone trips?\b/, 'red zone trips', add('rzt'), 'box'),
  q('games', /\bgames?\b/, 'games', add('games'), 'both'),
  q('plays', /\bplays?\b/, 'plays', add('plays'), 'play'),
];

// The same counts limited to one kind of play: used when a stat is divided by carries, targets or attempts.
const PARTS = ['fd', 'expl', 'succ', 'epa'].flatMap((id) => ['r', 'c', 'p'].map((k) => {
  const base = QUANTITIES.find((x) => x.id === id);
  return { ...base, id: `${k}${id}`, f: add(`${k}${id}`) };
}));

export const byId = Object.fromEntries([...QUANTITIES, ...PARTS].map((x) => [x.id, x]));

// What "X rate" divides by, depending on what the player does.
export const opportunityFor = (ctx) => (ctx.team ? 'plays' : ctx.role === 'passer' ? 'att' : ctx.role === 'receiver' ? 'tgt' : ctx.role === 'defender' ? 'snaps' : 'touches');
