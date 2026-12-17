import os
import threading, functools, http.server
from playwright.sync_api import sync_playwright
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.environ.get('APP', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
http.server.SimpleHTTPRequestHandler.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8766),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None); c=b.new_context(); c.route('https://site.api.espn.com/**',lambda r:r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},body='{"events":[]}'))
    pg=c.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:8766/'); pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.reload()
    def ask():
        pg.click('[data-tab=ask]'); pg.wait_for_selector('text=Stats through'); pg.fill('.askbox','goff indoors vs outdoors'); pg.press('.askbox','Enter'); pg.wait_for_selector('.headline'); return pg.inner_text('.headline')
    print(ask()); pg.wait_for_timeout(1000)
    print(pg.evaluate("caches.open('film-room-data').then(c=>c.keys()).then(k=>k.map(r=>new URL(r.url).pathname))"))
    srv.shutdown(); srv.server_close(); c.set_offline(True)
    pg.reload(); print('offline:',ask()); print('errors',errs); b.close()
