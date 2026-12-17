import os
import subprocess,threading,http.server,socketserver,os,functools
os.chdir(os.environ.get('APP', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
h=functools.partial(http.server.SimpleHTTPRequestHandler)
srv=socketserver.TCPServer(('127.0.0.1',8099),h); srv.allow_reuse_address=True
threading.Thread(target=srv.serve_forever,daemon=True).start()
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None); pg=b.new_page()
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:8099/index.html'); pg.wait_for_timeout(1500)
    pg.click('[data-tab=ask]'); pg.wait_for_timeout(2500)
    row=pg.locator('.smartrow')
    print('smartrow count:', row.count())
    if row.count(): print('label:', row.locator('.linkish').inner_text())
    row.locator('.linkish').click(); pg.wait_for_timeout(500)
    print('after tap note:', row.locator('.muted').inner_text()[:120])
    print('button:', row.locator('.btn').inner_text() if row.locator('.btn').count() else 'none')
    print('button disabled:', row.locator('.btn').is_disabled() if row.locator('.btn').count() else '-')
    pg.screenshot(path='/tmp/ui/smartmode.png', full_page=False)
    # The Ask tab must still answer normally with the model off.
    pg.fill('.askbox','lions record in the winter against the packers bears and vikings'); pg.press('.askbox','Enter'); pg.wait_for_timeout(6000)
    print('answer:', pg.locator('.answers .card').last.locator('.headline').inner_text()[:150])
    print('errors:', errs)
    b.close()
srv.shutdown()
