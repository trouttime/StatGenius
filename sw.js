// Stale-while-revalidate for our own files. Cross-origin (ESPN) requests are never intercepted or cached.
const CACHE = 'statgenius-v120';
const DATA = 'film-room-data';
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/ask/teamboard.js',
  'js/ask/coaches.js',
  'js/ask/onside.js',
  'js/data/coaches.js',
  'icons/maskable-512.png',
  'js/ask/motion.js',
  'js/splash.js',
  'js/fx3d.js',
  'css/motion.css',
  'css/depth.css',
  'js/tracked/mine.js',
  'js/ask/brainanswer.js',
  'js/ask/brain.js',
  'js/ask/defsplit.js',
  'js/ask/analyze.js',
  'js/ask/clarify.js',
  'icons/icon-180.png',
  'fonts/anton.woff2',
  'css/bold.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/ask/answer.js',
  'js/ask/bio.js',
  'js/ask/context.js',
  'js/ask/custom/answer.js',
  'js/ask/custom/catalog.js',
  'js/ask/custom/data.js',
  'js/ask/custom/defs.js',
  'js/ask/custom/leaders.js',
  'js/ask/custom/math.js',
  'js/ask/custom/parse.js',
  'js/ask/league.js',
  'js/ask/team/answer.js',
  'js/ask/team/detect.js',
  'js/ask/team/metrics.js',
  'js/ask/describe.js',
  'js/ask/engine.js',
  'js/ask/entities.js',
  'js/ask/facts/detect.js',
  'js/ask/facts/games.js',
  'js/ask/facts/index.js',
  'js/ask/smart.js',
  'js/ask/threshold.js',
  'js/ask/thresholdanswer.js',
  'js/ask/smartmode.js',
  'js/ask/llm.js',
  'js/ask/tier.js',
  'js/ask/instance.js',
  'js/ask/trackprompt.js',
  'js/live/tracked.js',
  'js/ask/odds.js',
  'js/ask/share.js',
  'js/ask/comeback.js',
  'js/ask/rates.js',
  'js/ask/recordwhen.js',
  'js/ask/alltime.js',
  'js/ask/history.js',
  'js/ask/seasonrec.js',
  'js/ask/pair.js',
  'js/ask/best.js',
  'js/ask/franchise.js',
  'js/ask/histstats.js',
  'js/ask/repair.js',
  'js/live/fx.js',
  'js/live/favs.js',
  'js/tracked/view.js',
  'js/ask/analyst/tools.js',
  'js/ask/analyst/impact.js',
  'js/ask/analyst/teams.js',
  'js/ask/analyst/more.js',
  'js/ask/analyst/splits.js',
  'js/ask/analyst/tracked.js',
  'js/ask/analyst/shifts.js',
  'js/ask/analyst/advanced.js',
  'js/ask/analyst/players.js',
  'js/ask/analyst/conditions.js',
  'js/ask/analyst/builder.js',
  'js/ask/analyst/pbuilder.js',
  'js/ask/analyst/drives.js',
  'js/ask/analyst/gamesplit.js',
  'js/ask/analyst/counts.js',
  'js/ask/analyst/ratio.js',
  'js/ask/analyst/gametable.js',
  'js/ask/analyst/gameq.js',
  'js/ask/analyst/playerlog.js',
  'js/ask/analyst/playerq.js',
  'js/ask/analyst/compose.js',
  'js/ask/analyst/route.js',
  'js/ask/mini.js',
  'js/ask/after.js',
  'css/theme.css',
  'js/ask/gamebook.js',
  'js/data/livemerge.js',
  'js/ask/seasonctx.js',
  'js/ask/followups.js',
  'js/ask/facts/people.js',
  'js/ask/facts/stats.js',
  'js/ask/playanswer.js',
  'js/ask/filters.js',
  'js/ask/interpret.js',
  'js/ask/lexicon.js',
  'js/ask/livegame.js',
  'js/ask/misslog.js',
  'js/ask/parser.js',
  'js/ask/view.js',
  'js/config.js',
  'js/data/espn.js',
  'js/data/liveadapter.js',
  'js/data/nflverse.js',
  'js/data/schema.js',
  'js/data/schools.js',
  'js/data/teams.js',
  'js/engine/ep.js',
  'js/engine/gamestats.js',
  'js/engine/metrics.js',
  'js/engine/query.js',
  'js/live/deep.js',
  'js/live/dom.js',
  'js/live/gameview.js',
  'js/live/header.js',
  'js/live/lastplay.js',
  'js/live/playmodel.js',
  'js/live/nogame.js',
  'js/live/panels.js',
  'js/live/poller.js',
  'js/live/sample.js',
  'js/live/settings.js',
  'js/live/tracker.js',
  'js/parse/names.js',
  'js/parse/playtext-cfb.js',
  'js/parse/playtext.js',
];

// Data files carry ?v=<build time>, so a cached copy never goes stale. Older builds are dropped.
async function data(request, url) {
  const cache = await caches.open(DATA);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    for (const old of await cache.keys()) {
      const u = new URL(old.url);
      if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(old);
    }
    await cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// Never touch the on-device model's saved files (WebLLM keeps them in caches named webllm/...): clearing them made every app update re-download it.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== DATA && !/^webllm/i.test(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/meta/manifest.json')) {
    // Always ask the network which build is current; fall back to the saved copy offline.
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(DATA).then((c) => c.put(e.request, copy))); }
      return res;
    }).catch(() => caches.match(e.request)));
    return;
  }
  if (url.pathname.includes('/data/') && url.searchParams.has('v')) { e.respondWith(data(e.request, url)); return; }
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request);
    // no-cache: check with the server, so the browser's own 10-minute copy can't bring back old files.
    const fresh = fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  }));
});
