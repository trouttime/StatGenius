import json, threading, functools, http.server, datetime
from playwright.sync_api import sync_playwright
import os
ROOT=os.environ.get('APP', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
H=functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message=lambda *a:None
http.server.SimpleHTTPRequestHandler.log_message=lambda *a:None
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
    if u.endswith('/injuries'): body={'injuries':[{'id':'8','displayName':'Detroit Lions','injuries':[{'athlete':{'displayName':'Jahmyr Gibbs','links':[{'href':'https://x/id/4429795/g'}]},'status':'Questionable','date':'2026-12-17T00:00Z','details':{'type':'Ankle','detail':'Sprain'},'shortComment':'Practiced.'}]}]}
    elif 'roster' in u: body={'athletes':[]}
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
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None); errs=[]
    def page(block_data=False):
        ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block')
        ctx.route('https://site.api.espn.com/**',handler)
        ctx.route('https://site.web.api.espn.com/**',lambda r:r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},content_type='application/json',body=json.dumps({'athlete':{'displayBirthPlace':'Novato, CA'}})))
        if block_data: ctx.route('http://127.0.0.1:8765/data/**',lambda r:r.fulfill(status=404,body=''))
        pg=ctx.new_page()
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
        pg.goto('http://127.0.0.1:8765/'); return pg
    def ask(pg,q):
        n=pg.locator('.answers .card').count()
        pg.fill('.askbox',q); pg.press('.askbox','Enter')
        pg.wait_for_function(f"document.querySelectorAll('.answers .card').length>{n}",timeout=20000)
        c=pg.locator('.answers .card').last
        print('Q:',q,'\n   ',c.locator('.headline').inner_text(),'|',' / '.join(c.locator('.note').all_inner_texts()))
        return c
    pg=page(); pg.click('[data-tab=ask]'); pg.wait_for_selector('text=Stats through')
    ask(pg,'goff indoors vs outdoors'); pg.screenshot(path='ask1.png')
    c=ask(pg,'how many times has gibbs rushed to the left this game')
    print('    ctx',c.inner_text().replace(chr(10),' ')[:260]); 
    ask(pg,'what about to the right')
    c=ask(pg,'gibbs left runs this season'); c.locator('summary').click(); print('    list items',c.locator('.plays li').count())
    c=ask(pg,'how old is goff'); ask(pg,'where is goff from')
    c=ask(pg,'gibbs on 3rd down this season'); pg.screenshot(path='ask2.png')
    c.locator('text=on 3rd down ✕').click(); pg.wait_for_timeout(1500); print('    removed chip ->',c.page.locator('.answers .card').last.locator('.headline').inner_text())
    last=pg.locator('.answers .card').last
    last.locator('select[aria-label=When]').select_option('career'); pg.wait_for_timeout(1500); print('    when=career ->',pg.locator('.answers .card').last.locator('.headline').inner_text())
    c=ask(pg,'blorp zzz'); print('    unknown:',c.locator('.headline').inner_text()[:80])
    for t in ["what's the lions record",'nfc north standings','how much does goff make','highest paid player on the lions','jake bates field goals this season','who leads the nfl in sacks','is gibbs hurt','gibbs fumbles this season']:
        c=ask(pg,t)
        if t.startswith('nfc') or t.startswith('highest'): c.screenshot(path=t[:3]+'.png')
    for t in ['gibbs touchdowns per touch','what about montgomery','who has the most yards per touch','gibbs vs montgomery yards per touch','define grind score as touches plus first downs per game','gibbs grind score','who has the most yards per touch in the sec','ohio state record']:
        c=ask(pg,t)
        if t.startswith('who has the most yards per touch'): c.screenshot(path='lead%d.png'%len(t))
    print('overflow',pg.evaluate('document.documentElement.scrollWidth'))
    print('misses',pg.evaluate("JSON.parse(localStorage.getItem('misses')).map(m=>m.why)"))
    print('overflow',pg.evaluate('document.documentElement.scrollWidth'))
    print('--- sample replay')
    pg=page(); pg.wait_for_selector('#title')
    for i in range(5): pg.click('#title')
    pg.click('text=Start sample mode'); pg.wait_for_selector('text=Sample replay'); pg.wait_for_timeout(14000)
    print(pg.inner_text('.fresh')); pg.click('[data-tab=ask]')
    ask(pg,'how many carries does gibbs have today'); ask(pg,'goff passing today'); ask(pg,'lions run left this game')
    print('--- live NFL (fake)')
    mode['live']=True; pg=page(); pg.wait_for_selector('text=Updated'); pg.click('[data-tab=ask]')
    ask(pg,'amon ra targets today'); ask(pg,'how many tackles does anzalone have today'); ask(pg,'hutch today')
    mode['live']=False
    print('--- college (fake)')
    pg=page(); print('options',pg.locator('.picker option').count()); pg.select_option('.picker','cfb:84'); pg.wait_for_selector('text=Team stats'); pg.click('[data-tab=ask]')
    ask(pg,'hoover rushing today'); ask(pg,'marsh catches'); ask(pg,'indiana run right'); pg.screenshot(path='ask3.png')
    print('--- no stats files')
    pg=page(block_data=True); pg.click('[data-tab=ask]'); pg.wait_for_selector('text=aren’t built')
    ask(pg,'how many carries does gibbs have today')
    print('errors',errs); b.close()
