// Decides whether a question is about a whole team's numbers.
import { METRICS } from './metrics.js';
import { parseFilters } from '../filters.js';

// Filters that pick whole games. Anything else (3rd down, red zone ...) is answered from the plays instead.
const GAME_LEVEL = ['opponent', 'home', 'week', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'month', 'primetime', 'division', 'playoffs', 'round', 'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'result'];
const DEFENSE = /\b(allow\w*|give\w* up|given up|defense|defensive|against them|opponents?)\b/;
const RANK = /\b(which|what) teams?\b|\bteams? (with|that)\b|\bin the (nfl|league|sec|big ten|big 10|big 12|acc)\b|\b(best|worst)\b|\bleague\b|\bnfl\b|\bleaders?\b/;
const SHEET = /\b(team stats|team numbers|team rankings?|stat sheet|(offense|offensive|defense|defensive) (stats|numbers|rankings?)|scouting report)\b/;

// t: normalized question with player names removed. Returns the team part of the query, or null.
export function detectTeam(t, { players, teams, season }) {
  if (players) return null;
  const sideWords = /\b(defense|defensive)\b/.test(t) ? 'defense' : /\b(offense|offensive)\b/.test(t) ? 'offense' : null;
  // Records under other conditions: scoring first, the halftime score, the turnover battle, a yardage mark.
  if (/\b(record|how many (games|times)|are they|do they win|win)\b/.test(t)) {
    if (/\b(scor\w+|score) (first|1st)\b|\bget on the board (first|1st)\b|\bscores? (first|1st)\b/.test(t)) return { kind: 'record', cond: 'first' };
    const half = t.match(/\b(leading|trailing|tied|ahead|behind|winning|losing) (at|by|going into) (the )?half(time)?\b/);
    if (half) return { kind: 'record', cond: 'half', state: /leading|ahead|winning/.test(half[1]) ? 'lead' : /tied/.test(half[1]) ? 'tie' : 'trail' };
    if (/\b(win|winning|won|lose|losing|lost) the turnover battle\b|\bturnover margin (is )?(positive|negative)\b|\b(plus|minus) (in )?turnovers?\b/.test(t)) return { kind: 'record', cond: 'turnovers', plus: !/\b(lose|losing|lost|negative|minus)\b/.test(t) };
    const yards = t.match(/\b(rush\w*|run\w*|pass\w*|throw\w*|gain\w*|total) (for )?(more than |over |at least |under |less than |fewer than )?(\d{2,3}) (rushing |passing |total )?yards\b/);
    if (yards) {
      const key = /pass|throw/.test(`${yards[1]} ${yards[5] || ''}`) ? ['npyds', 'passing'] : /rush|run/.test(`${yards[1]} ${yards[5] || ''}`) ? ['gry', 'rushing'] : ['tyds', 'total'];
      return { kind: 'record', cond: 'stat', key: key[0], label: key[1], over: !/under|less|fewer/.test(yards[3] || ''), line: Number(yards[4]) };
    }
  }
  const record = t.match(/\brecord (?:when|if) (?:they |we )?(scoring|score|scores|allowing|allow|allows|giving up|give up) (?:(under|less than|fewer than|below) )?(\d+)/);
  if (record) return { kind: 'record', field: /^scor/.test(record[1]) ? 'pf' : 'pa', over: !record[2], line: Number(record[3]) };

  // "Lions best quarter", "points by quarter", "which quarter do we score most in".
  if (!/\b(runs?|rush\w*|passes|passing|plays?|yards|carries|targets|sacks?)\b/.test(t) && /\b(best|worst|strongest|weakest|each|every|by|per) quarters?\b|\bquarter by quarter\b|\b(which|what) quarter\b|\b(scor\w+|points?) (in|by) (each )?quarters?\b/.test(t)) return { kind: 'quarters', side: sideWords || 'offense' };
  // Asking for a prediction: there is no model here, so show how the two have actually done against each other.
  if (teams > 1 && /\b(probab\w*|chances?|odds|likel\w*|predict\w*|who (will|wins?|would win|takes?)|(will|would|can|could) (they|the \w+|\w+) (win|beat)|going to (win|beat)|gonna (win|beat)|win against)\b/.test(t)) return { kind: 'h2h', side: 'offense', versus: false };

  const compare = teams > 1 && /\b(compar\w*|team stats|side by side|stats|matchup)\b/.test(t);
  if (compare && !METRICS.some((x) => x.re.test(t))) return { kind: 'sheet', side: sideWords || 'offense', versus: true };
  if (SHEET.test(t) && !METRICS.some((x) => x.re.test(t))) return { kind: 'sheet', side: sideWords, versus: compare };

  // The game in progress, or "against their average", is worked out from the plays.
  if (/\b(today|tonight|this game|right now|live|so far today|vs (their )?(season |career )?average)\b/.test(t)) return null;
  const metric = METRICS.find((x) => x.re.test(t) && (!x.needs || x.needs.test(t)));
  if (!metric) return null;
  // What's left after the stat's own words must not turn it into a different stat or a situation.
  const DIFF = /\b(minus|differential|net|gap|vs|versus|compared (to|with)|against)\.? (their |the |our )?(opponents?|opposition|opponent s)\b/;
  const diff = DIFF.test(t) && !metric.noSide;
  const rest = t.replace(metric.re, ' ').replace(DIFF, ' ').replace(metric.id === 'goforit' ? /\b(on )?4th downs?\b/ : /$^/, ' ');
  if (/\b(per|divided|plus|minus|times|multiplied)\b/.test(rest.replace(/\b(per|a) (game|play)\b/g, ' '))) return null;
  if (!metric.only && /\b(who|whos|leaders?|leads?|player|receiver|back|qb|quarterback)\b/.test(t) && !/\b(which|what) teams?\b/.test(t)) return null;
  const { filters } = parseFilters(rest, { season, runContext: false });
  if (Object.keys(filters).some((k) => !GAME_LEVEL.includes(k))) return null;

  // "sacks" alone means the pass rush; "sacks allowed" means the offensive line.
  let side = DEFENSE.test(t) ? 'defense' : 'offense';
  if (metric.id === 'sacked') side = /\b(allow\w*|taken|given up|gave up|gives? up|offense|offensive)\b/.test(t) ? 'offense' : 'defense';
  const kind = RANK.test(t) || /\b(who|whos)\b/.test(t) || (teams === 0 && /\b(most|fewest|highest|lowest)\b/.test(t)) ? 'rank' : 'value';
  if (diff && teams <= 1) return { kind: 'diff', metric: metric.id, side: 'offense' };
  return { kind, metric: metric.id, side, versus: teams > 1 && /\b(compar\w*|or|and)\b/.test(t) };
}
