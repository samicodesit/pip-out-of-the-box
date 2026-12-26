from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
from playwright.sync_api import sync_playwright,expect
dest=Path('.state/cmp')
dest.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 for name,w,h in [('chromium',1440,810),('webkit',390,844),('webkit',320,680)]:
  touch=w<600
  b=getattr(pw,name).launch()
  p=b.new_page(viewport=dict(width=w,height=h),is_mobile=touch,has_touch=touch,reduced_motion="reduce")
  p.set_default_timeout(12000)
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  p.goto(Path('index.html').resolve().as_uri())
  p.wait_for_selector('#start:enabled')
  def capture(tag):
   p.wait_for_timeout(160)
   p.screenshot(path=dest/(tag+str(w)+'.png'),full_page=True)
   assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
  def click(key):
   if touch:p.tap(key)
   else:p.click(key)
  capture('first')
  box=p.locator('#page').bounding_box()
  def point(x,y):return [box['x']+box['width']*x/720,box['y']+box['height']*y/416]
  p.mouse.move(*point(464,240))
  p.mouse.down()
  p.mouse.move(*point(524,240),steps=24)
  p.mouse.up()
  click('#start')
  p.wait_for_selector('#compare:visible')
  expect(p.locator('#newMoves')).to_have_text('Now · 6')
  expect(p.locator('#version')).to_have_text('v1')
  capture('compare')
  click('#paths')
  expect(p.locator('#paths')).to_have_attribute('aria-pressed','false')
  p.focus('#paths')
  p.keyboard.press('Space')
  expect(p.locator('#paths')).to_have_attribute('aria-pressed','true')
  click('#edit')
  expect(p.locator('#compare')).to_be_hidden()
  click('#undo')
  click('#start')
  p.wait_for_selector('#approval:visible')
  click('#yes')
  p.wait_for_selector('#compare:visible')
  expect(p.locator('#newMoves')).to_have_text('Now · 10')
  click('#edit')
  click('#sample')
  p.get_by_role('button',name='The ravine').click()
  click('#start')
  p.wait_for_selector('#end:visible')
  expect(p.locator('#compare')).to_be_hidden()
  assert not errors,errors
  print(w,'ok')
  b.close()
