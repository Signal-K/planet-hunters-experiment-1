"""Isolated valid two-clear guest fixture opens actual world navigation; not organic mission progression."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json,sys
ROOT=Path(__file__).resolve().parent.parent
E=ROOT/'evidence-motion';E.mkdir(exist_ok=True)
dump=json.loads((ROOT/'tests/rescue-fixtures.json').read_text())['legacy']
receipts=[next(r for r in dump['receipts'] if r['mission']==m) for m in ['lunar-first-haul','lunar-silicates']]
fixture={'receipts':receipts,'owned':[],'equipped':{}}
BASE=os.getenv('BASE','http://127.0.0.1:8877');mode=sys.argv[1]
with sync_playwright() as pw:
 b=pw.webkit.launch(executable_path=os.getenv('WPE_EXECUTABLE','/tmp/minii-webkit-browsers/webkit-2336/pw_run.sh'),env={**os.environ,'PLAYWRIGHT_WEBKIT_PORT':'wpe','LIBGL_ALWAYS_SOFTWARE':'1'})
 c=b.new_context(viewport={'width':844,'height':390},device_scale_factor=1,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((BASE,'data:','blob:','about:')) else r.abort())
 c.add_init_script("(()=>{if(location.origin!=="+json.dumps(BASE)+"||localStorage.getItem('test.mesh.initialized'))return;localStorage.setItem('test.mesh.initialized','yes');localStorage.setItem('landnam.arcade.mining-campaign.v2',"+json.dumps(json.dumps(fixture))+");})()")
 if mode=='raw':c.add_init_script("Object.defineProperty(window,'DecompressionStream',{value:undefined,configurable:true})")
 p=c.new_page();errors=[];failed=[];requests=[]
 p.on('pageerror',lambda e:errors.append(str(e)));p.on('response',lambda r:(requests.append(r.url.split(BASE)[-1]) if r.status==200 else failed.append((r.status,r.url)) if r.status>=400 else None))
 p.goto(BASE+'/game/arcade-review/');p.locator('.seq-shell[data-stage=trail]').wait_for(timeout=45000)
 assert p.evaluate("LandnamArcadeCampaign.readCampaign(localStorage).receipts.length")==2
 tap=lambda label:p.get_by_role('button',name=label,exact=False).tap(timeout=25000)
 tap('World');world=p.get_by_test_id('arcade-world-navigation')
 def arrive(body,layer):
  try:p.wait_for_function("""([body,layer])=>{const e=document.querySelector('[data-testid=arcade-world-navigation]');return e?.dataset.loading==='false'&&e.dataset.busy==='false'&&e.dataset.body===body&&e.dataset.layer===layer}""",arg=[body,layer],timeout=25000)
  except Exception:
   print("STATE",p.locator("[data-testid=arcade-world-navigation]").evaluate("e=>({dataset:{...e.dataset},text:e.innerText})"),"ERRORS",errors,failed,"REQUESTS",requests,flush=True);raise
  assert world.locator('canvas').count()>0
  p.screenshot(path=str(E/(mode+'-'+body+'-'+layer+'.png')),timeout=25000)
  print(mode,'rendered',body,layer,flush=True)
 def visit(label,body,layer):tap(label);arrive(body,layer)
 arrive('earth','surface')
 visit('Down to Underground','earth','underground')
 visit('Next: Moon','moon','underground')
 visit('Up to Surface','moon','surface')
 visit('Next: Mars','mars','surface')
 visit('Down to Underground','mars','underground')
 suffix='.f32.gz'
 for f in ['earth-underground.json','moon-underground.json','mars-underground.json','moon-surface.json','mars-surface.json','earth-underground'+suffix,'moon-surface'+suffix]:assert any(u.endswith('/'+f) for u in requests),(f,requests)
 assert not any('/mars-surface.f32' in u or '/moon-underground.f32' in u or '/mars-underground.f32' in u for u in requests),requests
 assert not any(u.endswith('.f32') for u in requests),requests
 if mode=='raw':assert any(u.endswith('/fflate-gunzip-0.8.4.js') for u in requests),requests
 assert not errors and not failed,(errors,failed)
 print('PASS',mode,'actual normal UI Earth/Moon/Mars surface+underground, distinct JSON, shared vertex requests, no 404/pageerror',json.dumps([u for u in requests if '/packets/' in u]),flush=True)
 c.close();b.close()
