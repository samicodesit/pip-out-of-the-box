"""Check both browsers, local restart, keyboard and touch, portable handoff and a drawing intervention."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import os,json,subprocess,tempfile,time,hashlib,sys
os.chdir(Path(__file__).resolve().parents[1])
dest=Path('.state/studio')
dest.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('INK_','BOX_'))}
port="17871"
url="http://127.0.0.1:"+port+"/"
def start():
    server=subprocess.Popen(['node','ink/showcase.mjs'],env=env,stdout=subprocess.PIPE)
    assert 'Local Scout' in server.stdout.readline().decode()
    return server
def stop(s):
    s.terminate()
    s.wait()
def check_ledge(page,phone):
    page.wait_for_selector('#start:enabled')
    b=page.locator('#page').bounding_box()
    coords=[(b['x']+b['width']*f,b['y']+b['height']*.607) for f in (.45,.55)]
    if not phone:
        page.mouse.move(*coords[0])
        page.mouse.down()
        page.mouse.move(*coords[1],steps=26)
        page.mouse.up()
    else:
        page.locator('#page').focus()
        for i in range(8):page.keyboard.press("Shift+ArrowRight")
        for i in range(3):page.keyboard.press("ArrowRight")
        page.keyboard.press("Shift+ArrowUp")
        page.keyboard.press("Space")
        for i in range(2):page.keyboard.press("Shift+ArrowRight")
        page.keyboard.press("Space")
    page.locator('#start').click()
    page.wait_for_selector('#end:visible,#approval:visible')
    assert page.inner_text('#stage')=='Pip made it!' and page.inner_text('#version')=='v1'
    page.locator('#notes').click()
    print("New ink",page.locator("#moves>li>span").all_inner_texts())
    assert 'Jump' in page.inner_text('#moves') and 'Take a pencil' not in page.inner_text('#moves')
    page.keyboard.press('Escape')
def watch(page,tag,phone):
    page.set_default_timeout(12000)
    def click(selector):
        if phone:page.tap(selector)
        else:page.click(selector)
    def focused(s):expect(page.locator(s)).to_be_focused()
    def shot(s):
        page.wait_for_timeout(120)
        page.screenshot(path=dest/(tag+'-'+s+'.png'),full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.goto(url)
    page.wait_for_selector('#start:enabled')
    for trigger,title,close in [('notes','bookTitle','close'),('sample','sampleTitle','cancelSamples')]:
        for kb in (True,False):
            if kb:
                page.focus('#'+trigger)
                page.keyboard.press('Enter')
            else:click('#'+trigger)
            focused('#'+title)
            if kb:page.keyboard.press('Escape')
            else:click('#'+close)
            focused('#'+trigger)
    for i in range(2):
        page.set_input_files('#photo','ink/dist/sample.png')
        page.wait_for_selector('#camera[open] #useCrop:enabled')
        focused('#cameraTitle')
        handle=page.locator('#bounds button').first
        if not i:
            handle.focus()
            page.keyboard.press('Shift+ArrowRight')
            page.wait_for_selector('#useCrop:enabled')
            assert float(handle.evaluate("e=>parseFloat(e.style.left)"))>2
            click('#resetCrop')
            page.keyboard.press('Escape')
        else:
            if phone:handle.tap()
            else:
                r=handle.bounding_box()
                page.mouse.move(r['x']+22,r['y']+22)
                page.mouse.down()
                page.mouse.move(r['x']+57,r['y']+43,steps=4)
                page.mouse.up()
                assert float(handle.evaluate("e=>parseFloat(e.style.left)"))>2
                click('#resetCrop')
            page.wait_for_selector('#useCrop:enabled')
            shot('scan')
            click('#useCrop')
        focused('#upload')
    click('#sample')
    click('#pages button:first-child')
    click('#start')
    page.wait_for_selector('#approval:visible')
    shot('restore')
    global server
    if not phone:
        stop(server)
        server=start()
    page.reload()
    click('#resume')
    page.wait_for_selector('#approval:visible')
    assert page.inner_text('#version')=='v2'
    click('#yes')
    page.wait_for_selector('#end:visible')
    shot('result')
    assert page.is_visible('#card') and page.is_visible('#game')
    with page.expect_download() as dl:click('#game')
    gift=dest/(tag+'-game.html')
    dl.value.save_as(gift)
    data=gift.read_bytes()
    assert b'sprite.internal' not in data and b'BOX_GATEWAY' not in data
    assert b'"file_version"' not in data
    assert data==next(p.read_bytes() for p in (Path(home)/'files').glob('*/Play Pip.html') if p.read_bytes()==data)
    if phone:
        page.context.route('https://**',lambda route:route.abort())
        page.context.route('http://**',lambda route:route.abort())
        page=page.context.new_page()
        page.set_default_timeout(12000)
    else:page.context.set_offline(True)
    page.goto(gift.absolute().as_uri())
    page.wait_for_selector('#recording:visible')
    shot('game')
    click('#recording')
    page.wait_for_selector('#play:visible')
    page.locator('#seek').press('End')
    expect(page.locator('#stage')).to_have_text('Pip made it!')
    click('.practice')
    check_ledge(page,phone)
    shot('reroute')
    print(tag,'pass',flush=True)
with tempfile.TemporaryDirectory() as home,sync_playwright() as pw:
    env.update(PORT=port,INK_STATE=home)
    server=start()
    try:
        for name,w,h in [('chromium',1366,820),('webkit',390,844)]:
            browser=getattr(pw,name).launch()
            c=browser.new_context(viewport=dict(width=w,height=h),is_mobile=w<600,has_touch=w<600,reduced_motion="reduce")
            p=c.new_page()
            errors=[]
            p.on("pageerror",lambda e: errors.append(str(e)[:140]))
            try:watch(p,name,w<600)
            finally:
                print(errors)
                browser.close()
            assert not errors
    finally:stop(server)
