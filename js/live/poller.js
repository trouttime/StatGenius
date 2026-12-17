// One refresh loop: pauses while the app is hidden, backs off on errors.
import { CONFIG } from '../config.js';

// hooks.busy(true|false, ok) tells the screen when a refresh starts and ends.
export function makePoller(task, hooks = {}) {
  let timer = null;
  let failures = 0;
  let running = false;
  let again = false;
  async function run() {
    clearTimeout(timer);
    if (running) { again = true; return; }
    running = true;
    let delay = null;
    let ok = true;
    hooks.busy?.(true);
    try {
      delay = await task();
      failures = 0;
    } catch (err) {
      ok = false;
      console.warn(err);
      failures += 1;
      delay = Math.min(CONFIG.REFRESH_LIVE_MS * 2 ** (failures - 1), CONFIG.MAX_BACKOFF_MS);
    }
    running = false;
    hooks.busy?.(false, ok);
    if (again) { again = false; run(); return; }
    if (delay != null && !document.hidden) timer = setTimeout(run, delay);
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : run()));
  return { now: run };
}

export function pullToRefresh(onPull) {
  let start = null;
  addEventListener('touchstart', (e) => { start = scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchend', (e) => {
    if (start != null && e.changedTouches[0].clientY - start > 90) onPull();
    start = null;
  }, { passive: true });
}
