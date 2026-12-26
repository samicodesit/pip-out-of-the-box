from pathlib import Path
import os,json,hashlib
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parents[1])
shots=Path('.state/receipt')
shots.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 for name,w,h in [('chromium',1440,810),('webkit',390,844),('webkit',320,680)]:
  touch=w<600
  b=getattr(pw,name).launch()
  c=b.new_context(viewport=dict(width=w,height=h),is_mobile=touch,has_touch=touch,reduced_motion="reduce",offline=not touch)
  p=c.new_page()
  p.set_default_timeout(10000)
  errors=[]
  for pattern in ('http://**','https://**'):c.route(pattern,lambda r: (errors.append('external request'),r.abort()))
  p.on('pageerror',lambda e: errors.append(str(e)))
  for idx,tag in enumerate(['first','changed']):
   p.goto(Path('demo/Box.html').resolve().as_uri())
   p.wait_for_selector('#runs .open')
   p.evaluate('document.fonts.ready')
   assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   if not idx:
    p.screenshot(path=shots/(str(w)+'.png'),full_page=True)
    with p.expect_download() as save:p.click('#report')
    reports=json.loads(save.value.path().read_bytes())
    for i,k in enumerate(['first','changed']):
     report=json.loads(Path('ink/proof/one-line',k+'.json').read_bytes())
     assert reports[i]==report
     with p.expect_download() as save:p.locator('section nav a[download$=".pdf"]').nth(i).click()
     assert hashlib.sha256(save.value.path().read_bytes()).hexdigest()==report['pdfSha256']
     for n,v in enumerate(report['versions']):
      with p.expect_download() as save:p.locator('section').nth(i).locator('li a').nth(n).click()
      assert hashlib.sha256(save.value.path().read_bytes()).hexdigest()==v['sha256']
   link=p.locator('.open').nth(idx)
   with p.expect_download() as save:
    if touch:link.tap()
    elif idx:link.focus();p.keyboard.press('Enter')
    else:link.click()
   path=shots/(tag+'.html')
   save.value.save_as(path)
   assert save.value.suggested_filename=='Play Pip.html'
   assert hashlib.sha256(path.read_bytes()).hexdigest()==reports[idx]['playable']['sha256']
   game=c.new_page()
   game.goto(path.resolve().as_uri())
   game.set_default_timeout(10000)
   game.on('pageerror',lambda e: errors.append(str(e)))
   game.on('console',lambda msg:errors.append(msg.text[:110]) if msg.type=='error' else None)
   game.wait_for_selector('#start:enabled')
   expect(game.locator('#mode')).to_have_text('Practice')
   assert game.evaluate('window.PIP_RECORD.version')==(1 if idx else 4)
   game.locator('#recording').click()
   game.wait_for_selector('#seek:visible')
   game.locator('#seek').press('End')
   expect(game.locator('#stage')).to_have_text('Pip made it!')
   game.close()
   p.bring_to_front()
   p.wait_for_selector('#runs .open')
  assert not errors,errors
  print(w,'both files open offline, receipts and photos match',flush=True)
  b.close()
