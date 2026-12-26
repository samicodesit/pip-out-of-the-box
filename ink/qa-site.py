"""Exercise the hosted game and film with a clean browser and no Box account."""
import os,sys,threading,functools,http.server
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parents[1])
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def handle(self):
  try:super().handle()
  except (ConnectionResetError,ConnectionAbortedError,BrokenPipeError):pass
def run(url):
 dest=Path('.state/public' if len(sys.argv)>1 else '.state/host')
 dest.mkdir(parents=True,exist_ok=True)
 with sync_playwright() as pw:
  for w,h in [(1440,810),(390,844),(320,680)]:
   touch=w<600
   b=(pw.webkit if touch else pw.chromium).launch()
   c=b.new_context(viewport={'width':w,'height':h},is_mobile=touch,has_touch=touch,reduced_motion='reduce')
   p=c.new_page()
   errors=[]
   p.on('pageerror',lambda e: errors.append(str(e)))
   p.on('request',lambda r: errors.append('unexpected request') if r.url.startswith('http') and not r.url.startswith(url) else None)
   p.set_default_timeout(16000)
   def activate(sel):
    if touch:p.tap(sel)
    else:p.click(sel)
   def snap(n):
    p.wait_for_timeout(150)
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    p.screenshot(path=dest/(n+str(w)+'.png'),full_page=True)
   p.goto(url)
   p.wait_for_selector('#start:enabled')
   p.evaluate('document.fonts.ready')
   snap('home')
   activate('#watch')
   expect(p.locator('#filmTitle')).to_be_focused()
   p.wait_for_timeout(900)
   print(w, 'video',p.evaluate("(()=>{const v=document.querySelector('video');return [v.currentTime,v.duration,v.error?.code]})()"),flush=True)
   for _ in range(200):
    if p.evaluate("document.querySelector('video').currentTime>=7.48"):break
    p.wait_for_timeout(100)
   assert p.evaluate("document.querySelector('video').currentTime>=7.48")
   # The timer alone cannot distinguish blank playback in WebKit.
   pixels=p.locator('video').evaluate("""v=>{
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')
    ctx.drawImage(v,0,0,80,40)
    return Array.from(ctx.getImageData(48,18,1,1).data)
   }""")
   print('Video sample',pixels,flush=True)
   assert pixels[3]==255 and max(pixels[:3])>10
   snap('film')
   if p.evaluate('!!document.querySelector("video").videoWidth'):
    activate('#toggleFilm')
    assert p.evaluate("document.querySelector('video').paused")
    p.locator('#scrubFilm').press('ArrowRight')
    p.evaluate("document.querySelector('video').currentTime=7.68")
    for _ in range(60):
     if not p.evaluate("document.querySelector('video').seeking"):break
     p.wait_for_timeout(100)
   snap('seek')
   activate('#toggleFilm')
   assert p.evaluate("!document.querySelector('video').paused")
   activate('#exitFilm')
   expect(p.locator('#watch')).to_be_focused()
   assert p.evaluate("document.querySelector('video').paused")
   p.keyboard.press('Enter')
   expect(p.locator('#filmTitle')).to_be_focused()
   p.keyboard.press('Escape')
   expect(p.locator('#watch')).to_be_focused()
   activate('#notes')
   expect(p.locator('#bookTitle')).to_be_focused()
   activate('#close')
   activate('#watch')
   expect(p.locator('#filmTitle')).to_be_focused()
   activate('#exitFilm')
   activate('#start')
   p.wait_for_selector('#approval:visible')
   snap('approval')
   activate('#yes')
   p.wait_for_selector('#end:visible')
   expect(p.locator('#version')).to_have_text('v4')
   expect(p.locator('#stage')).to_have_text('Pip made it!')
   snap('success')
   p.goto(url+'?check=1#film')
   expect(p.locator('#film')).to_be_visible()
   activate('#exitFilm')
   assert not errors,errors
   print(w,'all checks passed',flush=True)
   b.close()
if len(sys.argv)>1 and sys.argv[1]!='--preview-live':run(sys.argv[1])
else:
 directory='.state/live-test/site' if '--preview-live' in sys.argv else 'docs'
 with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=directory)) as s:
  threading.Thread(target=s.serve_forever,daemon=True).start()
  try:run('http://127.0.0.1:%s/'%s.server_port)
  finally:s.shutdown()
