# Track a stat from Ask, then see it on the Live tab (sample replay, real data folder symlinked as ./data).
import functools, http.server, threading, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8770), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True)
    ctx.route('https://site.api.espn.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"events":[],"athletes":[]}'))
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8770/?sample'); pg.wait_for_selector('text=Tracked stats'); print('hint:', pg.inner_text('.card:has-text("Tracked stats")')[:120].replace('\n', ' '))
    pg.click('nav >> text=Ask'); pg.wait_for_selector('.askbox')
    for q in ['Gibbs rushing yards today', 'Lions third down conversion rate this season']:
        pg.fill('.askbox', q); pg.press('.askbox', 'Enter'); pg.wait_for_selector(f'.asked:has-text("{q}")', timeout=20000); pg.wait_for_timeout(2500)
        card = pg.locator('.answers .card').last
        print(q, '->', card.locator('.headline').inner_text()[:90], '| button:', card.locator('.trackbox .chip').all_inner_texts() if card.locator('.trackbox').count() else 'none')
    pg.locator('.answers .card').nth(0).locator('.trackbox .chip').click(); pg.wait_for_timeout(3000); pg.locator('.answers .card').nth(1).locator('.trackbox .chip').click(); pg.wait_for_timeout(3000)
    print('after tap:', pg.locator('.answers .card').nth(0).locator('.trackbox').inner_text().replace('\n', ' '))
    pg.click('nav >> text=Live'); pg.wait_for_timeout(3500)
    print('live card:', pg.inner_text('.card:has-text("Tracked stats")').replace('\n', ' | ')[:300])
    pg.locator('.card:has-text("Tracked stats")').screenshot(path='/tmp/tracked.png')
    pg.reload(); pg.wait_for_selector('text=Tracked stats'); pg.wait_for_timeout(3500)
    print('after reload:', pg.inner_text('.card:has-text("Tracked stats")').replace('\n', ' | ')[:300], errs)
    b.close()
