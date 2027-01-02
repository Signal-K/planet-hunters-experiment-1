"""Separate seeded local-storage fixture tests; not a fresh initial game.
Play the real campaign with a synthetic exhausted historical guest wallet.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json
ROOT=Path(__file__).resolve().parent.parent
E=ROOT/'evidence-motion';E.mkdir(exist_ok=True)
FIX=json.loads((ROOT/'tests/rescue-fixtures.json').read_text())
BASE=os.getenv('BASE','http://127.0.0.1:8873')
with sync_playwright() as pw:
 b=pw.webkit.launch(executable_path=os.getenv('WPE_EXECUTABLE','/tmp/minii-webkit-browsers/webkit-2336/pw_run.sh'),env={**os.environ,'PLAYWRIGHT_WEBKIT_PORT':'wpe','LIBGL_ALWAYS_SOFTWARE':'1'})
 for label,fixture in [('legacy',FIX['legacy']),('rescue',FIX['rescue'])]:
  c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((BASE,'data:','blob:','about:')) else r.abort())
  c.add_init_script("(()=>{if(location.origin!=="+json.dumps(BASE)+"||localStorage.getItem('test.fixture.initialized'))return;localStorage.setItem('test.fixture.initialized','yes');localStorage.setItem('landnam.arcade.mining-campaign.v2',"+json.dumps(json.dumps(fixture))+");localStorage.setItem('landnam-game-state-v1:user:legacy','unchanged fixture');})()")
  p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(BASE+'/game/arcade-review/');p.locator('.seq-shell[data-stage=trail]').wait_for(timeout=45000)
  balance=lambda:p.evaluate('LandnamArcadeCampaign.balance(LandnamArcadeCampaign.readCampaign(localStorage))')
  btn=lambda s:p.get_by_role('button',name=s,exact=False)
  assert p.evaluate("localStorage.getItem('landnam-game-state-v1:user:legacy')")=='unchanged fixture'
  if label=='legacy':
   assert balance()==FIX['legacyBalance'];assert p.evaluate("LandnamArcadeCampaign.readCampaign(localStorage).equipped.capacitor")
   p.screenshot(path=str(E/'legacy-migration.png'));p.reload();p.locator('.seq-shell[data-stage=trail]').wait_for();assert balance()==FIX['legacyBalance']
   print('legacy visible first-clear wallet',balance(),'old equipped state retained',flush=True)
  else:
   assert balance()==80
   btn('Moon').tap();p.get_by_test_id('mining-mission-0').tap();btn('Open mission').tap()
   p.get_by_text('Recovery fuel · free',exact=True).wait_for();p.screenshot(path=str(E/'rescue-fuel-voucher.png'));btn('Launch').tap()
   p.wait_for_function("document.querySelector('.mining-screen')?.dataset.phase==='ready'",timeout=60000)
   assert balance()==80
   host=p.locator('.sector-runtime')
   for j in range(650):
    if btn('Return haul').count():break
    cue=host.get_attribute('data-cue')
    if cue=='ready':
     p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100")
     for k in range(10):
      if host.get_attribute('data-cue')=='ready':break
      d='down' if host.get_attribute('data-cue')=='descend' else host.get_attribute('data-direction')
      p.get_by_test_id('mining-dpad-'+d).tap();p.wait_for_timeout(60)
     p.keyboard.up('Space');p.wait_for_timeout(100)
    else:
     d='down' if cue=='descend' else host.get_attribute('data-direction') or 'right';p.get_by_test_id('mining-dpad-'+d).tap();p.wait_for_timeout(65)
   assert btn('Return haul').is_visible();btn('Return haul').tap();p.get_by_role('heading',name='Haul returned').wait_for(timeout=30000)
   assert balance()==230;assert p.get_by_text('Earned ₣150',exact=True).is_visible();p.screenshot(path=str(E/'rescue-return.png'))
   p.reload();p.locator('.seq-shell[data-stage=trail]').wait_for(timeout=45000);assert balance()==230
   print('rescue actual voucher → user-controlled mining → repeat reward ₣150 → ₣230 preserved reload',flush=True)
  assert not errors,errors;c.close()
 b.close()
