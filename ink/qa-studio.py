"""Isolated UI checks for both local engines and the paired first-attempt viewer."""
import json, os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parents[1])
dest=Path('.state/check')
dest.mkdir(parents=True,exist_ok=True)
def exercise(browser, phone, url, tag, classic=False):
    ctx=browser.new_context(viewport=dict(width=390 if phone else 1366,height=844 if phone else 820),
                            has_touch=phone,is_mobile=phone,reduced_motion="reduce")
    p=ctx.new_page()
    p.set_default_timeout(12000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    if url.startswith('file'):
        ctx.route('https://**',lambda route:route.abort())
        ctx.route('http://**',lambda route:route.abort())
    p.goto(url)
    p.wait_for_selector('#start:enabled')
    def snap(key):
        p.wait_for_timeout(120)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        p.screenshot(path=dest/(tag+'-'+key+'.png'),full_page=True)
    def hit(sel):
        if phone:p.tap(sel)
        else:p.click(sel)
    def shown(sel):
        p.wait_for_selector(sel+':visible')
    def pick(title):
        hit('#sample')
        expect(p.locator('#sampleTitle')).to_be_focused()
        p.get_by_role('button',name=title).first.click() if not phone else p.get_by_role('button',name=title).first.tap()
        expect(p.locator('#sample')).to_be_focused()
        expect(p.locator('#kit')).to_have_attribute('aria-pressed','true')
    def win():
        shown('#end')
        expect(p.locator('#stage')).to_have_text('Pip made it!')
    snap('start')
    if classic:
        ctx.close()
        return
    if p.get_attribute('#kit','aria-pressed')=='true':hit('#kit')
    hit('#kit')
    snap('kit')
    expect(p.locator('#kit')).to_have_attribute('aria-pressed','true')
    p.focus('#kit')
    p.keyboard.press('Space')
    expect(p.locator('#kit')).to_have_attribute('aria-pressed','false')
    p.focus('#sample')
    p.keyboard.press('Enter')
    expect(p.locator('#sampleTitle')).to_be_focused()
    snap('examples')
    p.keyboard.press('Escape')
    expect(p.locator('#sample')).to_be_focused()
    pick('The ravine')
    hit('#start')
    win()
    snap('ruler')
    expect(p.locator('#version')).to_have_text('v1')
    hit('#edit')
    pick('High step')
    hit('#start')
    win()
    expect(p.locator('#reason')).to_contain_text('eraser')
    snap('eraser')
    hit('#notes')
    expect(p.locator('#bookTitle')).to_be_focused()
    hit('.previews summary')
    snap('notebook')
    p.keyboard.press('Escape')
    expect(p.locator('#notes')).to_be_focused()
    hit('#edit')
    pick('Twin canyons')
    hit('#start')
    shown('#approval')
    expect(p.locator('#version')).to_have_text('v2')
    snap('wait')
    hit('#no')
    shown('#end')
    expect(p.locator('#version')).to_have_text('v2')
    expect(p.locator('#proposal')).to_be_hidden()
    hit('#edit')
    hit('#start')
    shown('#approval')
    hit('#yes')
    win()
    expect(p.locator('#version')).to_have_text('v4')
    snap('twin')
    hit('#edit')
    pick('The chasm')
    pixels=p.evaluate("document.getElementById('page').toDataURL()")
    hit('#start')
    shown('#proposal')
    snap('suggestion')
    hit('#decline')
    shown('#start')
    assert pixels==p.evaluate("document.getElementById('page').toDataURL()")
    hit('#start')
    shown('#proposal')
    if phone:hit('#accept')
    else:
        p.focus('#accept')
        p.keyboard.press('Enter')
    win()
    snap('accepted')
    if not url.startswith('file'):
        with p.expect_download() as save:hit('#card')
        save.value.save_as(dest/(tag+'.pdf'))
        assert (dest/(tag+'.pdf')).read_bytes().startswith(b'%PDF')
        with p.expect_download() as saved:hit('#game')
        game=dest/(tag+'.html')
        saved.value.save_as(game)
        buf=game.read_text('utf-8')
        r=json.JSONDecoder().raw_decode(buf.split('window.PIP_RECORD=')[1])[0]
        assert r['kit'] and r['edit']['moves'] and 'sprite.internal' not in buf
        tab=ctx.new_page()
        tab.goto(game.resolve().as_uri()+'#box')
        tab.locator('#seek').press('End')
        expect(tab.locator('#stage')).to_have_text('Pip made it!')
        tab.close()
    hit('#edit')
    assert pixels==p.evaluate("document.getElementById('page').toDataURL()")
    assert not errors,errors
    print(tag,'pass',flush=True)
    ctx.close()

def inspect_field(browser,phone,tag):
    proof=Path('demo/field-test.html')
    if not proof.exists():return
    rows=json.loads(Path('ink/proof/studio/results.json').read_text('utf-8'))['rows']
    p=browser.new_page(viewport=dict(width=390 if phone else 1366,height=844 if phone else 820),
                       has_touch=phone,is_mobile=phone)
    p.set_default_timeout(5000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto(proof.resolve().as_uri())
    expect(p.locator('#picker button')).to_have_count(len(rows))
    count=0
    for i,r in enumerate(rows):
        for key,sel in [('kit','withMemory'),('original','original'),('amended','amended')]:
            if not r[key]: continue
            def activate(loc):
                if phone:loc.tap()
                else:loc.click()
            if key=='kit':
                activate(p.locator('#picker button').nth(i))
                expect(p.locator('#stage')).to_have_text('Drawing '+r['file'][:2])
            activate(p.locator('#'+sel))
            expect(p.locator('#'+sel)).to_have_attribute('aria-pressed','true')
            expect(p.locator('#stage')).to_have_text('Drawing '+r['file'][:2])
            if not r[key]['actions']: continue
            p.locator('#seek').press('End')
            expect(p.locator('#stage')).to_have_text('Pip made it!' if r[key]['stage']=='solved' else 'Pip got stuck')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            count+=1
            if key=='amended' or key=='kit' and 'extract_object ruler' in r[key]['actions']:
                p.mouse.click(4,4)
                p.wait_for_timeout(420)
                p.screenshot(path=dest/(tag+'-field-'+key+'.png'),full_page=True)
    # The last inspected variant is pencil-only. A practice game must
    # inherit the selected inventory without copying a recorded outcome.
    activate(p.locator('#tryPage'))
    p.wait_for_selector('#start:enabled')
    expect(p.locator('#kit')).to_have_attribute('aria-pressed','false')
    activate(p.locator('#backPage'))
    expect(p.locator('#stage')).to_have_text('Drawing 16')
    for i in [9,13]:
        activate(p.locator('#picker button').nth(i))
        expect(p.locator('#stage')).to_have_text('Drawing '+rows[i]['file'][:2])
        activate(p.locator('#withMemory'))
        expect(p.locator('#withMemory')).to_have_attribute('aria-pressed','true')
        activate(p.locator('#tryPage'))
        p.wait_for_selector('#start:enabled')
        expect(p.locator('#kit')).to_have_attribute('aria-pressed','true')
        p.emulate_media(reduced_motion='reduce')
        activate(p.locator('#start'))
        if rows[i]['amended']:
            p.wait_for_selector('#proposal:visible')
            activate(p.locator('#accept'))
        p.wait_for_selector('#end:visible')
        expect(p.locator('#stage')).to_have_text('Pip made it!')
        activate(p.locator('#backPage'))
        expect(p.locator('#stage')).to_have_text('Drawing '+rows[i]['file'][:2])
    print(tag,count,'recordings checked',flush=True)
    assert not errors,errors
    p.close()

with tempfile.TemporaryDirectory() as home,sync_playwright() as pw:
    env={k:v for k,v in os.environ.items() if not k.startswith(('INK_','BOX_'))}
    env.update(PORT="17872",INK_STATE=home)
    server=subprocess.Popen(['node','ink/showcase.mjs'],env=env,stdout=subprocess.PIPE)
    try:
        assert 'Local Scout' in server.stdout.readline().decode()
        for kind in ['chromium','webkit']:
            phone=kind=='webkit'
            b=getattr(pw,kind).launch()
            try:
                exercise(b,phone,Path('demo/index.html').resolve().as_uri(),kind+'-before',True)
                exercise(b,phone,Path('demo/studio.html').resolve().as_uri(),kind+'-practice')
                exercise(b,phone,'http://127.0.0.1:17872/',kind+'-local')
                inspect_field(b,phone,kind)
            finally:b.close()
    finally:server.terminate();server.wait()
