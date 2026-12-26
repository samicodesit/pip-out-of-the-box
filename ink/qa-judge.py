"""Anonymous judge journey. Default uses disposable local files.
--tunnel, --preview or --public URL uses one real, bounded test-account crossing.
"""
import json, hashlib, os, re, sys, tempfile, subprocess, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
os.chdir(root)
mode=sys.argv[1] if len(sys.argv)>1 else '--local'
assert mode in ('--local','--tunnel','--preview','--public')
local=mode=='--local'
url='http://127.0.0.1:17875' if local else 'http://127.0.0.1:17873' if mode!='--public' else sys.argv[2]
if mode=='--public':
    assert re.fullmatch('https://pip--[a-z0-9-]+[.]sprites[.]app',url)
dest=root/'.state/live-test'/mode[2:]
dest.mkdir(parents=True,exist_ok=True)
def journey(pw,mobile,decline=False):
    browser=(pw.webkit if mobile else pw.chromium).launch()
    label='skip' if decline else 'phone' if mobile else 'desktop'
    size=dict(width=390,height=844) if mobile else dict(width=1280,height=800)
    record={} if mobile else dict(record_video_dir=str(dest),record_video_size=size)
    c=browser.new_context(viewport=size,has_touch=mobile,is_mobile=mobile,
                          reduced_motion='reduce' if decline else 'no-preference',**record)
    assert c.cookies()==[]
    if mode=='--preview':
        landing=c.new_page()
        landing.goto((dest.parent/'site/index.html').as_uri())
        with c.expect_page() as opened:
            landing.tap('#liveBox')
        p=opened.value
        p.wait_for_load_state()
        assert p.url==url+'/' and p.evaluate('window.opener === null')
    else:
        p=c.new_page()
    errors=[]
    posts=[]
    p.on('pageerror',lambda e: errors.append(str(e)[:100]))
    def request(r):
        if r.url.startswith('http') and not r.url.startswith(url+'/'):errors.append('external request')
        if r.method=='POST': posts.append((r.url[len(url):],r.post_data_json.get('approval')))
    p.on('request',request)
    p.set_default_timeout(30000 if local else 85000)
    def hit(sel):
        if mobile:p.tap(sel)
        else:p.click(sel)
    def snap(k):
        p.wait_for_timeout(240)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        p.screenshot(path=dest/(label+'-'+k+'.png'),full_page=True)
    def state():
        r=c.request.get(url+'/session')
        assert r.status==200, r.status
        assert not any(key in r.body() for key in [b'sprite.internal',b'Bearer ',b'gateway_base',b'@gmail',b'"rec":',b'"folder":',b'"proof":'])
        return r.json()
    def stage():
        return p.locator('#stage').inner_text()
    try:
        if mode!='--preview':assert p.goto(url).status==200
        p.wait_for_selector('#start:enabled')
        p.evaluate('document.fonts.ready')
        assert not p.locator('input[type=file],#edit,#camera').count()
        assert p.locator('#practiceLink').is_visible()
        assert state()==None and not posts
        snap('start')
        for n in range(2):
            if n==1 and not mobile:p.locator('#notes').press('Enter')
            else:hit('#notes')
            expect(p.locator('#bookTitle')).to_be_focused()
            if n==1 and not mobile:p.keyboard.press('Escape')
            else:hit('#close')
            expect(p.locator('#notes')).to_be_focused()
        hit('#start')
        p.wait_for_selector('#yes:visible')
        first=state()
        assert first['version']==2 and first['stage']=='waiting'
        assert posts.count(('/start',None))==1 and not any(a for _,a in posts)
        snap('ask')
        print(label,'waiting at version 2',flush=True)
        other=browser.new_context()
        assert other.request.get(url+'/').ok
        assert other.request.get(url+'/session').json() is None
        before=posts[:]
        p.reload()
        p.wait_for_selector('#yes:visible')
        assert state()==first and before==posts
        if decline:
            hit('#no')
            expect(p.locator('#stage')).to_have_text('Pip stopped short')
            assert state()['version']==2 and not p.locator('#card').is_visible()
            assert not errors,errors
            print('skip passed')
            return
        if mobile:hit('#yes')
        else:p.locator('#yes').press('Enter')
        p.wait_for_selector('#game:visible')
        a=state()
        assert a['stage']=='solved' and a['card'] and a['playable'] and a['version']==4
        assert len(a['history'])==4 and a['history'][:2]==a['history'][2:] and a['history'][0]!=a['history'][1]
        assert posts.count(('/turn','yes'))==1
        snap('end')
        report=dict(versions=a['history'],steps=len(a['steps']),postCount=len(posts))
        for key in ['game','card']:
            assert other.request.get(url+'/'+key).status==404
            with p.expect_download(timeout=16000) as ev:hit('#'+key)
            blob=ev.value.path().read_bytes()
            assert blob.lstrip().lower().startswith(b'<!doctype') if key=='game' else blob.startswith(b'%PDF')
            assert not any(s in blob for s in [b'sprite.internal',b'gateway_base_url',b'@gmail.com',a['run'].encode()])
            report[key]=hashlib.sha256(blob).hexdigest()
        other.close()
        before=posts[:]
        p.reload()
        p.wait_for_selector('#game:visible')
        assert state()==a and before==posts
        assert not errors,errors
        (dest/(label+'.json')).write_text(json.dumps(report,indent=2))
        print(label,report,flush=True)
    except Exception:
        print('Unable to complete',label,p.locator('body').inner_text()[:350],errors,flush=True)
        snap('debug')
        raise
    finally:
        c.close()
        browser.close()
with tempfile.TemporaryDirectory() as work:
    if local:
        server=subprocess.Popen(['node',root/'ink/live.mjs'],cwd=work,env=dict(os.environ,PIP_ORIGIN=url,PIP_LOCAL_TEST='1'))
    try:
        if local:
            for i in range(50):
                try:
                    if urllib.request.urlopen(url+'/mode').status==200:
                        assert server.poll() is None
                        break
                except OSError:time.sleep(.12)
            else:raise RuntimeError('No local server')
        with sync_playwright() as pw:
            if mode not in ('--preview','--public'):journey(pw,False)
            if mode!='--tunnel':journey(pw,True)
            if local:journey(pw,True,True)
    finally:
        if local:
            server.terminate()
            server.wait()
