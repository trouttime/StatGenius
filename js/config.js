export const CONFIG = {
  APP_NAME: 'StatGenius',
  HOME_TEAM: 'nfl:8',          // Detroit Lions (verified 2026-12-17)
  REFRESH_LIVE_MS: 10_000,     // whole-summary refresh when the faster play list can't be reached
  REFRESH_FAST_MS: 2_000,      // during a live game: newest plays from ESPN's play-by-play list
  SUMMARY_MS: 8_000,           // how often the full summary (box score, stats) is re-read between those
  REFRESH_GAMEDAY_MS: 300_000,
  MAX_BACKOFF_MS: 120_000,
  USE_PROXY: false,            // browser can reach ESPN directly; flip only if that changes
  PROXY_URL: '',               // e.g. https://film-room-proxy.<you>.workers.dev
  ASK_URL: 'https://statgenius-ask.hayd3nw.workers.dev',                 // the smart-reading Worker (worker/ask.js), e.g. https://statgenius-ask.<you>.workers.dev; empty = rules only
  SAMPLE_FIXTURE: 'tests/fixtures/summary_401873117.json',
};

const SPORT = { nfl: 'nfl', cfb: 'college-football' };
const site = (league) => `https://site.api.espn.com/apis/site/v2/sports/football/${SPORT[league]}`;
export const ENDPOINTS = {
  summary: (league, id) => `${site(league)}/summary?event=${id}`,
  roster: (league, teamId) => `${site(league)}/teams/${teamId}/roster`,
  schedule: (league, teamId, query = '') => `${site(league)}/teams/${teamId}/schedule${query}`,
};
