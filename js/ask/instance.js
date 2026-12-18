// One shared Ask engine, so the Ask tab and the Live tab's tracked stats read the same data and live feed.
import { makeAsk } from './engine.js';
import { smartLlm } from './smartmode.js';
import { makeStore, fetchRead } from '../data/nflverse.js';
import { makeLiveFinder, teamByKey } from './livegame.js';
import { browserDefs } from './custom/defs.js';

export async function hometown(espnId) {
  try {
    const res = await fetch(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${espnId}`, { signal: AbortSignal.timeout(8000) });
    return res.ok ? (await res.json()).athlete?.displayBirthPlace || null : null;
  } catch { return null; }
}

let shared = null;
export function getAsk({ teamKey, onScreen }) {
  if (!shared) {
    const store = makeStore(fetchRead);
    const cfbStore = makeStore(fetchRead, 'data/cfb');
    shared = { store, ask: makeAsk({
      store, cfbStore, followed: () => teamByKey(teamKey()).code, liveFor: makeLiveFinder(onScreen), hometown, today: () => new Date(), defs: browserDefs(), llm: smartLlm,
    }) };
  }
  return shared;
}
