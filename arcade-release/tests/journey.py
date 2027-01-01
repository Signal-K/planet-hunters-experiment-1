"""Unseeded normal entry and real input, not injected progress.
Test driver reads only visible HUD/accessible labels, never fabricates a cargo or receipt.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import time,os,json,sys,re
ROOT=Path(__file__).resolve().parent.parent
E=ROOT/'evidence';E.mkdir(exist_ok=True)
BASE=os.getenv('BASE','http://127.0.0.1:8757')
MODES=[('phone',390,844),('landscape',844,390)]
if len(sys.argv)>1:MODES=[m for m in MODES if m[0] in sys.argv[1:]]
with sync_playwright() as pw:
 b=pw.webkit.launch(executable_path=os.getenv('WPE_EXECUTABLE','/tmp/minii-webkit-browsers/webkit-2336/pw_run.sh'),env={**os.environ,'PLAYWRIGHT_WEBKIT_PORT':'wpe','LIBGL_ALWAYS_SOFTWARE':'1'})
 for label,W,H in MODES:
  c=b.new_context(viewport={'width':W,'height':H},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((BASE,'data:','blob:','about:')) else r.abort())
  p=c.new_page();errors=[];failed=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('response',lambda res:failed.append((res.status,res.url)) if res.status>=400 else None)
  p.on('console',lambda m:print('console',m.text[:250],flush=True) if m.type=='error' else None)
  button=lambda name:p.get_by_role('button',name=name,exact=False)
  def tap(name):button(name).tap(timeout=25000)
  def stage(s):p.wait_for_function('(s)=>document.body.dataset.state===s',arg=s,timeout=45000)
  def seq(s):p.locator('.seq-shell[data-stage='+s+']').wait_for(timeout=45000)
  def shot(n):p.wait_for_timeout(100);p.screenshot(path=str(E/(label+'-'+n+'.png')),timeout=25000)
  def ready():
   p.wait_for_function("document.querySelector('.mining-screen')?.dataset.phase==='ready'",timeout=60000)
  def receipts():return p.evaluate("LandnamArcadeCampaign.readCampaign(localStorage).receipts")
  print(label,'starting',flush=True);p.goto(BASE+'/game/arcade-review/');p.wait_for_url(BASE+'/onboarding/',timeout=45000)
  p.wait_for_function("document.body.dataset.ready==='true'",timeout=60000)
  tap('Build launchpad');stage('placement');tap('foundation right slot');tap('Confirm placement');stage('placement');tap('cabinet rear slot');tap('Confirm placement');stage('placement');tap('fuel right slot');tap('Confirm placement');stage('ready')
  tap('Your first mission');stage('first-intro');tap('Meet Explorer');stage('rocket-type')
  tap('Deliver rocket');stage('fuel-ready');tap('Fill');stage('ready');shot('prepared')
  tap('Launch to the Moon');p.wait_for_url(BASE+'/game/arcade-review/mining/');ready()
  # Deliberate failed attempt, no cargo reward: steer up away from seams and
  # then consume finite charges using ordinary Fire input.
  p.keyboard.down('ArrowUp');p.wait_for_timeout(750);p.keyboard.up('ArrowUp')
  for j in range(16):
   if p.get_by_role('heading',name='Try again').count():break
   if button('Return haul').count():raise AssertionError('Unexpected successful deliberately missed attempt')
   fire=p.get_by_test_id('fire-laser-btn')
   if fire.is_disabled():p.wait_for_timeout(1800);break
   p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100");p.keyboard.up('Space');p.wait_for_timeout(120)
  p.get_by_role('heading',name='Try again').wait_for(timeout=15000)
  assert receipts()==[],receipts();shot('failed-no-reward');tap('Retry');ready();print(label,'failed attempt and retry actual',flush=True)
  def mine(i):
   moon=i<2
   for j in range(480):
    if button('Return haul').count():break
    if p.get_by_role('heading',name='Try again').count():raise RuntimeError('charges depleted unexpectedly')
    if moon:
     cue=p.locator('.sector-runtime').get_attribute('data-cue')
     if cue=='ready':
      p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100");p.keyboard.up('Space');p.wait_for_timeout(100)
     else:p.get_by_test_id('mining-dpad-'+('down' if cue=='descend' else 'right')).tap();p.wait_for_timeout(65)
    else:
     fire=p.get_by_test_id('fire-laser-btn'); text=p.locator('.laser-hud').inner_text()
     if j%40==0:print(label,'mission',i,'step',j,text[:200],flush=True);shot(f'progress-{i}-{j}')
     if fire.get_attribute('data-ready') and not fire.is_disabled():
      box=fire.bounding_box();p.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2);p.wait_for_timeout(100)
     elif re.search(r'Steer left into lane|Drift · steer left',text,re.I):p.keyboard.down('ArrowLeft');p.wait_for_timeout(180);p.keyboard.up('ArrowLeft')
     elif re.search(r'Steer right into lane|Drift · steer right',text,re.I):p.keyboard.down('ArrowRight');p.wait_for_timeout(180);p.keyboard.up('ArrowRight')
     elif 'Hold ↓' in text:p.keyboard.down('ArrowDown');p.wait_for_timeout(180);p.keyboard.up('ArrowDown')
     else:p.wait_for_timeout(90)
   assert button('Return haul').is_visible(),(i,j,p.locator('.laser-hud').inner_text())
   shot(f'mission-{i}-complete');tap('Return haul');p.get_by_role('heading',name='Haul returned').wait_for(timeout=30000)
   assert len(receipts())==i+1,receipts()
   print(label,'actual result',i,receipts()[-1],flush=True);shot(f'mission-{i}-receipt')
  for i in range(6):
   try:mine(i)
   except Exception:
    shot(f'mission-{i}-problem');print('HUD',p.locator('.laser-hud').inner_text() if p.locator('.laser-hud').count() else p.locator('body').inner_text()[:1000],errors,failed[-20:],flush=True);raise
   if i<5:
    tap('Choose next mission' if i==0 else 'Next mission');seq('trail')
    # Next mission selects the unlocked level but a real user still opens it.
    p.get_by_test_id('mining-mission-'+str(i+1)).tap();tap('Open mission');seq('brief')
    tap('Launch');ready()
  assert len(receipts())==6
  p.reload(wait_until='domcontentloaded');seq('trail');assert len(receipts())==6;shot('six-receipts-reloaded')
  # Legacy alias must reopen same canonical document without changing progress.
  before=receipts();p.goto(BASE+'/game/arcade-review/world/');p.wait_for_url(BASE+'/game/arcade-review/mining/');seq('trail');assert receipts()==before
  # Both UI and actual persisted identifiers are verified; no seeded progress.
  print(label,'ALL SIX PASSED',errors,'failed URLs',failed,flush=True)
  assert not errors and not failed,(errors,failed)
  c.close()
 b.close()
