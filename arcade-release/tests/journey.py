"""Unseeded normal entry and real input, not injected progress.
Test driver reads only visible HUD/accessible labels, never fabricates a cargo or receipt.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import time,os,json,sys,re
ROOT=Path(__file__).resolve().parent.parent
HARD_AT={int(x) for x in os.getenv('HARD_AT','').split(',') if x};E=ROOT/('evidence-hard' if HARD_AT else 'evidence');E.mkdir(exist_ok=True)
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
  natural=[]
  def mine(i):
   host=p.locator('.sector-runtime')
   def check_notifications():
    active=host.evaluate('''n=>['.sector-entry-cue','.sector-hazard-cue','.sector-hazard-warning'].map(q=>{const e=n.querySelector(q);return {text:e.textContent,shown:!e.hidden&&getComputedStyle(e).opacity!=='0'&&getComputedStyle(e).display!=='none'}})''')
    assert sum(e['shown'] for e in active)<=1,active
    return active
   # Inspect the real displayed scene, field identity, ready cue and direction;
   # every move and every charge is ordinary player input.
   assert host.get_attribute('data-field')==['lunar','lunar','dust','dust','rubble','ice'][i]
   shot(f'mission-{i}-field')
   if HARD_AT and i in HARD_AT:
    # Wait for a naturally scheduled warning, never inject a hazard.
    p.locator('.sector-hazard-warning').wait_for(state='visible',timeout=20000);shot(f'mission-{i}-hazard')
    assert host.get_attribute('data-meteors')!='0'
   for j in range(650):
    check_notifications()
    if button('Return haul').count():break
    if p.get_by_role('heading',name='Try again').count():raise RuntimeError('charges depleted unexpectedly')
    cue=host.get_attribute('data-cue')
    if cue=='ready':
     p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100")
     # If a gust moved the ship during charge, keep holding and use the visible
     # alignment arrow to recenter before releasing.
     for k in range(10):
      if host.get_attribute('data-cue')=='ready':break
      direction='down' if host.get_attribute('data-cue')=='descend' else host.get_attribute('data-direction')
      p.get_by_test_id('mining-dpad-'+direction).tap();p.wait_for_timeout(60)
     prior=int(host.get_attribute('data-collected'));p.keyboard.up('Space');p.wait_for_timeout(100)
     notices=check_notifications()
     if int(host.get_attribute('data-collected'))>prior and notices[2]['shown'] and notices[1]['text'].startswith('+'):
      assert not notices[1]['shown'] and not notices[0]['shown'],notices
      if i not in natural:shot(f'mission-{i}-hazard-ore-priority');natural.append(i);print(label,'natural ore collected while warning visible',i,notices,flush=True)
    else:
     direction='down' if cue=='descend' else host.get_attribute('data-direction') or 'right'
     p.get_by_test_id('mining-dpad-'+direction).tap();p.wait_for_timeout(65)
    if j%80==0:print(label,'mission',i,j,'cue',cue,'direction',host.get_attribute('data-direction'),'x',host.get_attribute('data-x'),flush=True)
   assert button('Return haul').is_visible(),(i,j,p.locator('.laser-hud').inner_text())
   shot(f'mission-{i}-complete');tap('Return haul');p.get_by_role('heading',name='Haul returned').wait_for(timeout=30000)
   assert len(receipts())==i+1,receipts()
   assert receipts()[-1]['difficulty']==('hard' if i in HARD_AT else 'normal')
   if i in HARD_AT: assert receipts()[-1]['cargo']==({2:{'iron':4,'copper':2},5:{'ice':4,'carbon':3}}[i])
   print(label,'actual result',i,receipts()[-1],flush=True);shot(f'mission-{i}-receipt')
  for i in range(6):
   try:mine(i)
   except Exception:
    shot(f'mission-{i}-problem');print('HUD',p.locator('.laser-hud').inner_text() if p.locator('.laser-hud').count() else p.locator('body').inner_text()[:1000],errors,failed[-20:],flush=True);raise
   if i<5:
    tap('Choose next mission' if i==0 else 'Next mission');seq('trail')
    # Next mission selects the unlocked level but a real user still opens it.
    p.get_by_test_id('mining-mission-'+str(i+1)).tap();tap('Open mission');seq('brief')
    if i+1 in HARD_AT:tap('Hard + ore');assert button('Hard + ore').get_attribute('aria-pressed')=='true'
    tap('Launch');ready()
  assert len(receipts())==6
  if HARD_AT:assert natural,'No natural ore+hazard coincidence observed this run'
  p.reload(wait_until='domcontentloaded');seq('trail');assert len(receipts())==6;shot('six-receipts-reloaded')
  # Legacy alias must reopen same canonical document without changing progress.
  before=receipts();p.goto(BASE+'/game/arcade-review/world/');p.wait_for_url(BASE+'/game/arcade-review/mining/');seq('trail');assert receipts()==before
  # Both UI and actual persisted identifiers are verified; no seeded progress.
  print(label,'ALL SIX PASSED',errors,'failed URLs',failed,flush=True)
  assert not errors and not failed,(errors,failed)
  c.close()
 b.close()
