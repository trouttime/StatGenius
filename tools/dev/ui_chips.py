# Ask a question, check the "try next" chips, tap one, and check the card count and answer. Needs ./data symlinked to real data.
import functools, http.server, threading, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8771), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', has_touch=True)
    ctx.route('https://site.api.espn.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"events":[],"athletes":[]}'))
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8771/?sample'); pg.click('nav >> text=Ask'); pg.wait_for_selector('.askbox')
    pg.fill('.askbox', 'Gibbs rushing yards this season'); pg.press('.askbox', 'Enter'); pg.wait_for_selector('.answers .card .chips.next', timeout=30000)
    chips = pg.locator('.answers .card').last.locator('.chips.next .chip').all_inner_texts(); print('chips:', chips)
    pg.locator('.answers .card').last.locator('.chips.next .chip').first.click(); pg.wait_for_function('document.querySelectorAll(".answers .card").length==2', timeout=30000); pg.wait_for_timeout(1500)
    print('second:', pg.locator('.answers .card').last.locator('.headline').inner_text()[:100], '| chips:', pg.locator('.answers .card').last.locator('.chips.next .chip').all_inner_texts())
    pg.screenshot(path='/tmp/chips.png'); print('errors:', errs); b.close()
