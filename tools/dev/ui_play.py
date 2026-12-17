# Last-play card and refresh button, in a real browser with ESPN mocked. Writes screenshots to /tmp.
import json, threading, functools, http.server, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
CHROME = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, service_workers='block', has_touch=True)
    ctx.route('https://site.api.espn.com/**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body='{"events":[],"athletes":[]}'))
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://127.0.0.1:8766/?sample'); pg.wait_for_selector('text=Last play', timeout=15000)
    pg.wait_for_timeout(3500)
    print('title', pg.inner_text('.card:has(.field) h2'), '|', pg.inner_text('.playbox').replace('\n', ' / '))
    pg.screenshot(path='/tmp/lastplay.png')
    # mid-animation frame
    pg.wait_for_timeout(2600)
    pg.evaluate("document.querySelector('.replay')?.click()"); pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/replay_mid.png', clip={'x': 0, 'y': 150, 'width': 390, 'height': 330})
    # refresh button states
    pg.evaluate("window.scrollTo(0,0)")
    pg.click('.chip.refresh'); pg.wait_for_timeout(150)
    print('busy class:', pg.get_attribute('.chip.refresh', 'class'), pg.inner_text('.chip.refresh'))
    pg.screenshot(path='/tmp/refresh_busy.png', clip={'x': 0, 'y': 0, 'width': 390, 'height': 120})
    pg.wait_for_timeout(1500)
    print('after:', pg.get_attribute('.chip.refresh', 'class'), pg.inner_text('.chip.refresh'))
    pg.screenshot(path='/tmp/refresh_done.png', clip={'x': 0, 'y': 0, 'width': 390, 'height': 120})
    pg.wait_for_timeout(2500)
    print('later:', pg.get_attribute('.chip.refresh', 'class'), pg.inner_text('.chip.refresh'))
    print('overflow', pg.evaluate('document.documentElement.scrollWidth'), 'errors', errs)
    b.close()
