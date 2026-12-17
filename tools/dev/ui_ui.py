import json, threading, functools, http.server, datetime
from playwright.sync_api import sync_playwright
import os
ROOT=os.environ.get('APP', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8765),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
full=json.load(open(ROOT+'/tests/fixtures/summary_401873117.json'))
now=datetime.datetime.now(datetime.timezone.utc)
def ev(id,state,delta,a,b,sa,sb):
    return {'id':id,'date':(now+delta).strftime('%Y-%m-%dT%H:%MZ'),'shortName':f'{a[1]} @ {b[1]}','seasonType':{'type':2},
      'competitions':[{'status':{'type':{'state':state,'completed':state=='post'}},'broadcasts':[{'media':{'shortName':'NBC'}}],
      'competitors':[{'id':a[0],'team':{'abbreviation':a[1]},'score':{'value':sa}},{'id':b[0],'team':{'abbreviation':b[1]},'score':{'value':sb}}]}]}
mode={'live':False,'fail':False}
def handler(route):
    u=route.request.url
    if mode['fail']: return route.fulfill(status=500, body='x')
    cfb='college-football' in u
    if 'roster' in u: body={'athletes':[]}
    elif 'schedule' in u:
        if cfb: body={'events':[ev('9','in',datetime.timedelta(hours=-1),('2509','PUR'),('84','IU'),0,0)] if 'seasontype=2' in u else []}
        else:
            evs=[ev('401873117','post',datetime.timedelta(days=-4),('10','TEN'),('8','DET'),24,31)]
            evs.append(ev('401873138','in' if mode['live'] else 'pre',datetime.timedelta(hours=-1) if mode['live'] else datetime.timedelta(days=3),('8','DET'),('16','MIN'),None,None))
            body={'events':evs}
    elif 'summary' in u:
        if cfb:
            def team(i,ab,loc,ha,sc): return {'homeAway':ha,'score':sc,'team':{'id':i,'abbreviation':ab,'location':loc,'name':ab}}
            def play(n,t,txt,d,dist,y,sy): return {'id':str(n),'type':{'id':'5'},'text':txt,'period':{'number':1},'clock':{'displayValue':'9:00'},'start':{'down':d,'distance':dist,'yardsToEndzone':y,'team':{'id':t}},'end':{'down':2,'distance':4,'yardsToEndzone':y-sy,'team':{'id':t},'downDistanceText':'2nd & 4 at IU 42'}}
            body={'header':{'id':'9','competitions':[{'date':now.isoformat(),'status':{'period':1,'displayClock':'9:00','type':{'state':'in','shortDetail':'9:00 - 1st'}},'competitors':[team('84','IU','Indiana','home','0'),team('2509','PUR','Purdue','away','0')]}]},
              'drives':{'current':{'id':'d1','team':{'id':'84'},'plays':[play(1,'84','(10:07) Shotgun #10 J.Hoover rush right for 4 yards gain to the IU 42 (#5 C.Correa)',1,10,62,4),play(2,'84','(09:00) Shotgun #10 J.Hoover pass complete short left to #11 N.Marsh caught at IU 45, for 7 yards to the IU 49',2,6,58,7)]}},
              'boxscore':{'teams':[{'team':{'id':'84'},'statistics':[{'name':'totalYards','displayValue':'11'}]}],'players':[{'team':{'id':'84'},'statistics':[{'name':'rushing','labels':['CAR','YDS','AVG','TD','LONG'],'athletes':[{'athlete':{'id':'1','displayName':'Josh Hoover'},'stats':['1','4','4.0','0','4']}]}]}]}}
        else:
            body=json.loads(json.dumps(full))
            if 'event=401873138' in u: body['header']['competitions'][0]['status']={'period':4,'displayClock':'0:26','type':{'state':'in','shortDetail':'0:26 - 4th'}}
    else: body={}
    route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body=json.dumps(body))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None); ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',has_touch=True)
    ctx.route('https://site.api.espn.com/**',handler)
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    base='http://127.0.0.1:8765/'
    pg.goto(base); pg.wait_for_selector('text=Next game'); pg.screenshot(path='nogame.png',full_page=True)
    pg.click('text=Open full game'); pg.wait_for_selector('text=Team stats'); print('opened last game ok')
    # sample mode via five taps
    for i in range(5): pg.click('#title')
    pg.click('text=Start sample mode'); pg.wait_for_selector('text=Sample replay')
    for i in range(5): pg.click('#title')
    pg.click('text=Turbo'); pg.click('text=Done'); pg.wait_for_timeout(9000)
    print(pg.inner_text('.fresh')); pg.screenshot(path='mid.png')
    for i in range(5): pg.click('#title')
    pg.click('text=Jump to final'); pg.wait_for_selector('text=Sample replay 180/180')
    pg.screenshot(path='final.png',full_page=True)
    pg.click('.gap >> nth=1'); pg.click('.chips >> text=Pacheco'); 
    print('pacheco cells', pg.inner_text('.gaps').split())
    print('overflow', pg.evaluate('document.documentElement.scrollWidth'), 'errors', errs)
    # live path
    mode['live']=True; pg.goto(base); pg.wait_for_selector('text=Updated'); pg.wait_for_timeout(11500); print('live:',pg.inner_text('.fresh'), '|', pg.inner_text('.status').replace('\n',' '))
    mode['fail']=True; pg.wait_for_timeout(11000); print('on error:',pg.inner_text('.fresh')); mode['fail']=False
    pg.select_option('.picker','cfb:84'); pg.wait_for_selector('text=Team stats'); pg.screenshot(path='cfb.png',full_page=True)
    pg.click('[data-tab=ask]'); pg.click('[data-tab=live]')
    print('errors', errs)
    # service worker shell installs
    c2=b.new_context(); p2=c2.new_page(); c2.route('https://site.api.espn.com/**',handler); p2.goto(base)
    print('sw', p2.evaluate("navigator.serviceWorker.ready.then(()=>caches.open('film-room-v3')).then(c=>c.keys()).then(k=>k.length)"))
    b.close()
