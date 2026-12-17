// Player background answers, from the nflverse player table plus ESPN for hometown.
import { teamName } from './describe.js';

export function age(born, today) {
  if (!born) return null;
  const [y, m, d] = born.split('-').map(Number);
  return today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
}
const height = (h) => (h ? `${Math.floor(h / 12)}′${h % 12}″` : null);
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 > 10 && n % 100 < 14) ? 0 : n % 10]}`;
const draftText = (p) => (p.dround ? `round ${p.dround}, ${ordinal(p.dpick)} overall in ${p.dyear} by the ${teamName(p.dteam)}` : null);

export function bioAnswer(p, field, { today, hometown, season }) {
  const years = age(p.born, today);
  const colleges = p.college?.split(';').map((s) => s.trim()).join(', then ');
  const active = p.last >= season;
  const sentences = {
    college: colleges ? `${p.name} went to ${colleges}.` : `I don’t have a college listed for ${p.name}.`,
    age: years != null ? `${p.name} is ${years} (born ${p.born}).` : `I don’t have a birth date for ${p.name}.`,
    draft: draftText(p) ? `${p.name} was drafted in ${draftText(p)}.` : `${p.name} went undrafted, as far as the player table shows.`,
    height: p.height ? `${p.name} is ${height(p.height)}, ${p.weight} pounds.` : `I don’t have a height for ${p.name}.`,
    weight: p.weight ? `${p.name} weighs ${p.weight} pounds (${height(p.height)}).` : `I don’t have a weight for ${p.name}.`,
    hometown: hometown ? `${p.name} is from ${hometown}.` : `I couldn’t get a hometown for ${p.name} right now.`,
    experience: p.rookie ? `${p.name} entered the NFL in ${p.rookie}; ${season - p.rookie + 1} seasons counting ${season}.` : `I don’t have experience data for ${p.name}.`,
    teams: `${p.name} has played for ${p.teams.map(([t, a, b]) => `the ${teamName(t)} (${a === b ? a : `${a}–${b}`})`).join(', ') || 'no listed team'}.`,
    about: `${p.name} is ${active ? '' : 'a former '}${p.pos}${p.jersey != null ? `, #${p.jersey}` : ''}${p.team ? `, ${teamName(p.team)}` : ''}.`,
  };
  const rows = [
    ['Position', p.pos], ['Number', p.jersey != null ? `#${p.jersey}` : null], ['Age', years], ['Height / weight', p.height ? `${height(p.height)}, ${p.weight} lb` : null],
    ['College', colleges], ['Hometown', hometown], ['Draft', draftText(p) || 'Undrafted'], ['First season', p.rookie],
    ['Teams', p.teams.map(([t, a, b]) => `${t} ${a === b ? a : `${a}–${String(b).slice(2)}`}`).join(', ')],
  ].filter(([, v]) => v != null && v !== '');
  return { headline: sentences[field] || sentences.about, table: { head: null, rows }, notes: [], plays: [], bio: true };
}

export function defenderAnswer(p, season, liveRow, liveLabel) {
  if (liveRow) {
    const { tackles, sacks, ints } = liveRow;
    const headline = tackles || sacks || ints
      ? `${p.name} ${liveLabel}: ${tackles} ${tackles === 1 ? 'tackle' : 'tackles'}, ${sacks} ${sacks === 1 ? 'sack' : 'sacks'}${ints ? `, ${ints} INT` : ''}.`
      : `${p.name} has no tackles, sacks or interceptions recorded ${liveLabel}.`;
    return { headline, notes: ['Counted from the play-by-play; the official box score can differ by a tackle.'], plays: liveRow.plays || [] };
  }
  const d = p.def?.[String(season)];
  if (!d) return { headline: `I have no defensive stats for ${p.name} in ${season}.`, notes: [], plays: [], empty: true };
  const [solo, ast, sacks, ints, tfl, hits, pd] = d;
  const rows = Object.entries(p.def).sort().reverse().map(([y, v]) => [y, v[0] + v[1], v[2], v[4], v[5], v[3], v[6]]);
  return {
    headline: `${p.name} has ${sacks} sacks and ${solo + ast} tackles in ${season}.`,
    line: `${solo} solo · ${ast} assisted · ${tfl} for loss · ${hits} QB hits · ${ints} INT · ${pd} PD`,
    table: { head: ['Season', 'TKL', 'SK', 'TFL', 'QBH', 'INT', 'PD'], rows }, notes: ['Season totals from nflverse; they update weekly.'], plays: [],
  };
}

// College players: only what the roster feed gives.
export function rosterBio(p) {
  const rows = [['Position', p.pos], ['Number', p.jersey != null ? `#${p.jersey}` : null], ['Class', p.classYear],
    ['Height / weight', p.height ? `${height(p.height)}, ${p.weight} lb` : null], ['Hometown', p.hometown],
    ['Seasons', p.teams?.map(([t, a, b]) => `${t} ${a === b ? a : `${a}–${b}`}`).join(', ')]].filter(([, v]) => v);
  return { headline: `${p.name} is ${p.pos || 'a player'}${p.jersey != null ? `, #${p.jersey}` : ''}.`, table: { head: null, rows }, notes: ['From the ESPN roster.'], plays: [], bio: true };
}
