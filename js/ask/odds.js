// "Win probability" questions: what the betting market and ESPN's FPI say about the next game.
// Both are read from ESPN's game page. The only math here is turning moneylines into percentages.
// This is information, not advice: no bets, parlays or fantasy.
import { TEAMS } from '../data/teams.js';
import { getSchedule, getSummary } from '../data/espn.js';

const ASKS = /\b(win probabilit\w*|probability|chances?|odds|predict(?!ab)\w*|forecast|favou?rites?|underdogs?|spread|money ?line|over ?under|o\/u|fpi|who (will|wins?|would win|takes?)|(will|would|can|could) (they|the \w+|\w+) (win|beat)|going to (win|beat)|gonna (win|beat))\b/;
const DECLINE = /\b(super ?bowl|championship|playoffs?|parlays?|fantasy|should i bet|bet on|how (much|many) .*bet|lock of the|best bets?|picks? for me)\b/;
const STATS = /\b(yards|touchdowns?|tds?|sacks?|interceptions?|completions?|receptions?|carries|tackles?|passer rating|targets)\b/;
export const isOutlookQuestion = (t) => ASKS.test(t) && !DECLINE.test(t) && !STATS.test(t);

const lc = (s) => s.toLowerCase();
// NFL teams named in the question, in the order they appear.
export function teamsNamed(text) {
  const t = ` ${lc(text).replace(/[^a-z0-9 ]/g, ' ')} `;
  const hits = [];
  for (const team of TEAMS) {
    const words = [lc(team.name), lc(team.city)];
    const at = words.map((w) => t.indexOf(` ${w} `)).filter((i) => i >= 0);
    if (at.length) hits.push({ team, at: Math.min(...at) });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.team);
}

// Moneyline to chance. Both sides are scaled to add up to 100 so the sportsbook's cut is removed.
export function impliedChances(homeLine, awayLine) {
  const raw = (ml) => (ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100));
  if (![homeLine, awayLine].every(Number.isFinite)) return null;
  const h = raw(homeLine); const a = raw(awayLine);
  return { home: (100 * h) / (h + a), away: (100 * a) / (h + a) };
}
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const pct = (n) => `${Math.round(n)}%`;

// summary: ESPN game summary. subjectId: the team the question is about.
export function outlook(summary, subjectId) {
  const comp = summary.header.competitions[0];
  const side = (ha) => comp.competitors.find((c) => c.homeAway === ha);
  const home = side('home'); const away = side('away');
  const info = (c) => ({ id: String(c.team.id), abbr: c.team.abbreviation, name: c.team.displayName || c.team.name });
  const H = info(home); const A = info(away);
  const me = subjectId === H.id ? H : A; const them = me === H ? A : H;
  const state = comp.status.type.state;
  const out = { me, them, state, home: H, away: A, date: comp.date, rows: [], notes: [], headline: null, line: null };
  const book = (summary.pickcenter || []).find((p) => p.homeTeamOdds?.moneyLine != null && p.awayTeamOdds?.moneyLine != null);
  const chances = book ? impliedChances(book.homeTeamOdds.moneyLine, book.awayTeamOdds.moneyLine) : null;
  const fpi = summary.predictor?.homeTeam?.gameProjection != null && summary.predictor?.awayTeam?.gameProjection != null
    ? { home: Number(summary.predictor.homeTeam.gameProjection), away: Number(summary.predictor.awayTeam.gameProjection) } : null;
  const live = state === 'in' && summary.winprobability?.length ? summary.winprobability.at(-1) : null;
  const mine = (v) => (me === H ? v.home : v.away);
  const bits = [];
  if (live) {
    const p = 100 * (me === H ? live.homeWinPercentage : 1 - live.homeWinPercentage - (live.tiePercentage || 0));
    out.headline = `ESPN’s live win probability has ${me.name} at ${pct(p)} right now.`;
    bits.push('live');
  } else if (chances) {
    const fav = chances.home >= chances.away ? H : A;
    out.headline = `The betting market gives ${me.name} about a ${pct(mine(chances))} chance to ${me === H ? 'beat' : 'win at'} ${them.name}${fav === me ? ' (favorites)' : ' (underdogs)'}.`;
    bits.push('market');
  } else if (fpi) {
    out.headline = `ESPN’s FPI gives ${me.name} about a ${pct(mine(fpi))} chance against ${them.name}.`;
  } else {
    out.headline = `I couldn’t find a betting line or FPI number yet for ${A.abbr} at ${H.abbr}.`;
    return out;
  }
  if (book) {
    out.line = `${book.provider?.name || 'Sportsbook'}: ${book.details || ''}${book.overUnder != null ? ` · over/under ${book.overUnder}` : ''}`.replace(/: $/, '');
    out.rows.push(['', A.abbr, H.abbr]);
    out.rows.push(['Moneyline', signed(book.awayTeamOdds.moneyLine), signed(book.homeTeamOdds.moneyLine)]);
    if (chances) out.rows.push(['Market chance', pct(chances.away), pct(chances.home)]);
  }
  if (fpi) {
    if (!out.rows.length) out.rows.push(['', A.abbr, H.abbr]);
    out.rows.push(['ESPN FPI', pct(fpi.away), pct(fpi.home)]);
    if (chances && Math.abs(mine(chances) - mine(fpi)) >= 15) out.notes.push('FPI and the betting market disagree here. Neither is a guarantee.');
  }
  out.notes.push('Odds and FPI come from ESPN’s game page. The market chance is the moneylines with the sportsbook’s cut removed. This is information, not betting advice.');
  return out;
}

const daysFrom = (iso) => (new Date(iso) - Date.now()) / 86400e3;
// Finds the next unplayed (or live) game for the first team named, against the second if one is named.
export async function findGame(named, followed) {
  const [a, b] = named.length ? named : [followed];
  if (!a) return null;
  const events = await getSchedule('nfl', a.id);
  const game = events.find((e) => {
    const c = e.competitions?.[0];
    const state = c?.status?.type?.state;
    if (state === 'post' || daysFrom(e.date) > 14) return false;
    return !b || c.competitors.some((x) => String(x.team?.id ?? x.id) === b.id);
  });
  return game ? { event: game, team: a } : null;
}

export async function oddsAnswer(question, followedCode) {
  const named = teamsNamed(question);
  const followed = TEAMS.find((t) => t.abbr === followedCode) || TEAMS.find((t) => t.abbr === 'DET');
  const found = await findGame(named.slice(0, 2), followed);
  if (!found) return null;
  const summary = await getSummary('nfl', found.event.id);
  const o = outlook(summary, found.team.id);
  const when = new Date(o.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  return {
    headline: o.headline, line: o.line ? `${o.away.abbr} at ${o.home.abbr}, ${when} · ${o.line}` : `${o.away.abbr} at ${o.home.abbr}, ${when}`,
    table: o.rows.length ? { head: o.rows[0], rows: o.rows.slice(1) } : null, notes: o.notes, plays: [], odds: true,
  };
}
