from pathlib import Path
import os,json,hashlib,sys
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parents[1])
folder=Path('ink/proof/cold')
assert hashlib.sha256((folder/'strokes.json').read_bytes()).hexdigest()=='7df224e884a070e0eaef93c0841f82fc18f229aa365032ea905f4ca70ae49ed9'
plan=json.loads((folder/'strokes.json').read_bytes())
dst=Path('.state/cold');dst.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
 b=pw.chromium.launch()
 for item in plan['drawings']:
  c=b.new_context(viewport=plan['viewport'],device_scale_factor=1,reduced_motion='reduce')
  p=c.new_page()
  p.set_default_timeout(12000)
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  p.goto(sys.argv[1] if len(sys.argv)>1 else Path('docs/index.html').resolve().as_uri())
  p.wait_for_selector('#start:enabled')
  p.evaluate("document.fonts.ready")
  for stroke in item['strokes']:
   p.mouse.move(*stroke[0])
   p.mouse.down()
   for xy in stroke[1:]: p.mouse.move(*xy)
   p.mouse.up()
  p.locator('#start').click()
  p.wait_for_selector('#end:visible,#approval:visible,#proposal:visible')
  state=p.locator('#stage').inner_text()
  report={'title':state,'summary':p.locator('#reason').inner_text(),'log':p.locator('#log').text_content()}
  (dst/(item['id']+'.json')).write_text(json.dumps(report,indent=2),encoding='utf-8')
  print(item['id'],state,report['summary'],report['log'][:700],flush=True)
  if item['id']=='cat':
   assert state=='Pip got stuck' and '120 physics tests' in report['summary']
   p.screenshot(path=dst/'stopped.png')
   p.click('#notes')
   expect(p.locator('#notebook .previews').last).to_have_attribute('open','')
   assert 'Landing out of reach.' in p.locator('#notebook').inner_text()
   p.screenshot(path=dst/'reason.png')
  else:
   assert state=='Pip made it!'
   expect(p.locator('#newMoves')).to_have_text('Now · '+str({'arches':1,'steps':5}[item['id']]))
  assert not errors,errors
  c.close()
 b.close()
