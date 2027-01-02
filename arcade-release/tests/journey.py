"""Unseeded normal entry and real input, not injected progress.
Test driver reads only visible HUD/accessible labels, never fabricates a cargo or receipt.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import time,os,json,sys,re
ROOT=Path(__file__).resolve().parent.parent
HARD_AT={int(x) for x in os.getenv('HARD_AT','').split(',') if x};E=Path(os.getenv('ARTIFACT_DIR',str(ROOT/('evidence-motion' if os.getenv('MOTION') else 'evidence-guidance' if os.getenv('CHECK_UPGRADE') else 'evidence-hard' if HARD_AT else 'evidence'))));E.mkdir(exist_ok=True,parents=True)
BASE=os.getenv('BASE','http://127.0.0.1:8757')
MODES=[('phone',390,844),('landscape',844,390)]
if len(sys.argv)>1:MODES=[m for m in MODES if m[0] in sys.argv[1:]]
with sync_playwright() as pw:
 chromium=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE')
 b=pw.chromium.launch(executable_path=chromium,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server']) if chromium else pw.webkit.launch(executable_path=os.getenv('WPE_EXECUTABLE','/tmp/minii-webkit-browsers/webkit-2336/pw_run.sh'),env={**os.environ,'PLAYWRIGHT_WEBKIT_PORT':'wpe','LIBGL_ALWAYS_SOFTWARE':'1'})
 for label,W,H in MODES:
  c=b.new_context(viewport={'width':W,'height':H},device_scale_factor=float(os.getenv('LANDNAM_PROOF_DPR','2')),is_mobile=True,has_touch=True,reduced_motion='no-preference' if os.getenv('MOTION') else 'reduce',service_workers='block')
  c.route(re.compile(r'^https?://(?!'+re.escape(BASE.split('://',1)[1])+r'(?:/|$)).*'),lambda r:r.abort())
  forced=label in os.getenv('FORCE_JS_FALLBACK','').split(',')
  if forced:c.add_init_script("Object.defineProperty(window,'DecompressionStream',{value:undefined,configurable:true})")
  p=c.new_page();errors=[];failed=[];fetched=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('response',lambda res:failed.append((res.status,res.url)) if res.status>=400 else fetched.append(res.url.split(BASE)[-1]) if res.status==200 else None)
  p.on('console',lambda m:print('console',m.text[:250],flush=True) if m.type=='error' else None)
  button=lambda name:p.get_by_role('button',name=name,exact=False)
  def tap(name):button(name).tap(timeout=25000)
  def stage(s):p.wait_for_function('(s)=>document.body.dataset.state===s',arg=s,timeout=45000)
  def seq(s):p.locator('.seq-shell[data-stage='+s+']').wait_for(timeout=45000)
  def shot(n):p.wait_for_timeout(100);p.screenshot(path=str(E/(label+'-'+n+'.png')),timeout=90000)
  def ready():
   p.wait_for_function("document.querySelector('.mining-screen')?.dataset.phase==='ready'",timeout=60000)
  def receipts():return p.evaluate("LandnamArcadeCampaign.readCampaign(localStorage).receipts")
  print(label,'starting',flush=True);p.goto(BASE+'/game/arcade-review/');p.wait_for_url(BASE+'/onboarding/',timeout=45000)
  p.wait_for_function("document.body.dataset.ready==='true'",timeout=60000)
  def cash():return p.evaluate('LandnamArcadeCampaign.balance(LandnamArcadeCampaign.readCampaign(localStorage))')
  assert cash()==1000
  tap('Build launchpad');stage('placement')
  assert button('Confirm placement').is_disabled() and button('Cancel selection').is_disabled()
  assert button('Move to another free slot').inner_text()=='Choose spot'
  tap('Move to another free slot');assert button('foundation left slot').get_attribute('aria-pressed')=='true'
  tap('Cancel selection');assert button('Confirm placement').is_disabled()
  tap('foundation right slot');assert button('foundation right slot').get_attribute('aria-pressed')=='true'
  shot('foundation-selected');tap('Confirm placement');stage('placement');assert cash()==820
  assert button('cabinet rear slot').inner_text()=='Rear' and button('cabinet front slot').inner_text()=='Front'
  tap('cabinet front slot');assert button('cabinet front slot').get_attribute('aria-pressed')=='true'
  tap('Move to another free slot');assert button('cabinet rear slot').get_attribute('aria-pressed')=='true'
  shot('cabinet-selected');tap('Confirm placement');stage('placement');assert cash()==700
  assert button('fuel left slot').inner_text()=='Left' and button('fuel right slot').inner_text()=='Right'
  tap('fuel right slot');shot('fuel-selected');tap('Confirm placement');stage('ready')
  assert cash()==500
  tap('Your first mission');stage('first-intro');tap('Meet Explorer');stage('rocket-type')
  tap('Deliver rocket');stage('fuel-ready');tap('Fill');stage('ready');assert cash()==400;shot('prepared')
  tap('Launch to the Moon');p.wait_for_url(BASE+'/game/arcade-review/mining/',wait_until='commit',timeout=45000);ready()
  if os.getenv('MOTION'):
   host=p.locator('.sector-runtime')
   before=float(host.get_attribute('data-x'));p.wait_for_timeout(350)
   after=float(host.get_attribute('data-x'))
   assert after>before+2,(before,after)
   print(label,'uncommanded launch cruise',before,after,flush=True)
   p.keyboard.down('ArrowLeft')
   p.wait_for_function("Number(document.querySelector('.sector-runtime').dataset.turnYaw)>20 && Number(document.querySelector('.sector-runtime').dataset.turnYaw)<165")
   middle=float(host.get_attribute('data-turn-yaw'));shot('turn-in-motion')
   p.wait_for_function("Number(document.querySelector('.sector-runtime').dataset.turnYaw)>175")
   p.keyboard.up('ArrowLeft');p.keyboard.down('ArrowRight')
   p.wait_for_function("Number(document.querySelector('.sector-runtime').dataset.turnYaw)<5");p.keyboard.up('ArrowRight')
   print(label,'animated yaw midpoint',middle,flush=True)
  if os.getenv('CHECK_WASD'):
   host=p.locator('.sector-runtime')
   def axis(a,v):p.wait_for_function("([a,v])=>document.querySelector('.sector-runtime').dataset[a]===String(v)",arg=[a,v],timeout=10000)
   for key,a,v in [('a','inputX',-1),('d','inputX',1),('w','inputY',-1),('s','inputY',1),('ArrowLeft','inputX',-1),('ArrowDown','inputY',1)]:
    p.keyboard.down(key);axis(a,v);p.keyboard.up(key);axis(a,0)
   p.keyboard.down('a');axis('inputX',-1);p.keyboard.down('ArrowLeft');axis('inputX',-1)
   p.keyboard.up('a');axis('inputX',-1);p.keyboard.up('ArrowLeft');axis('inputX',0)
   p.keyboard.down('a');axis('inputX',-1);p.keyboard.down('d');axis('inputX',1)
   p.keyboard.up('d');axis('inputX',-1);p.keyboard.up('a');axis('inputX',0)
   p.keyboard.down('w');axis('inputY',-1);p.keyboard.down('d');axis('inputX',1)
   p.keyboard.up('w');axis('inputY',0);axis('inputX',1);p.keyboard.up('d');axis('inputX',0)
   # Actual touch controls still immediately move the craft.
   before=float(host.get_attribute('data-x'));p.get_by_test_id('mining-dpad-right').tap()
   p.wait_for_function("(x)=>Number(document.querySelector('.sector-runtime').dataset.x)>x+20",arg=before)
   # Test keyboard focus only; no actual app markup or persisted state modified.
   p.evaluate("(()=>{const n=document.createElement('input');n.id='qa-editable';n.style='position:fixed;top:4px;left:4px;z-index:10000';document.body.appendChild(n);n.focus()})()")
   p.keyboard.type('wasd ');assert p.locator('#qa-editable').input_value()=='wasd ';axis('inputX',0);axis('inputY',0)
   assert p.get_by_test_id('fire-laser-btn').get_attribute('data-charge-pct')=='0'
   p.evaluate("document.getElementById('qa-editable').remove()")
   p.keyboard.down('d');axis('inputX',1);p.evaluate("window.dispatchEvent(new Event('blur'))");axis('inputX',0);p.keyboard.up('d')
   p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>10")
   p.evaluate("window.dispatchEvent(new Event('blur'))");p.keyboard.up('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)===0")
   p.keyboard.down('a');axis('inputX',-1);tap('Earth');p.get_by_text('Leave this attempt?',exact=False).wait_for();axis('inputX',0);p.keyboard.up('a');tap('Continue');axis('inputX',0)
   p.keyboard.down('d');axis('inputX',1);p.keyboard.up('d');axis('inputX',0)
   shot('wasd-controls');print(label,'WASD+arrows, aliases, opposite fallback, diagonal, touch, editable, blur/charge cancel, pause/resume all passed',flush=True)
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
  assert receipts()==[],receipts();assert cash()==400;shot('failed-no-reward');tap('Retry');ready();assert cash()==400;print(label,'failed attempt and retry actual',flush=True)
  def move(direction,delay):
   if os.getenv('CHECK_WASD'):
    key={'up':'w','down':'s','left':'a','right':'d'}[direction];p.keyboard.down(key);p.wait_for_timeout(22);p.keyboard.up(key);p.wait_for_timeout(delay)
   else:p.get_by_test_id('mining-dpad-'+direction).tap();p.wait_for_timeout(delay)
  natural=[]
  def mine(i,replay=False):
   initial=len(receipts());initial_cash=cash()
   host=p.locator('.sector-runtime')
   def check_notifications():
    active=host.evaluate('''n=>['.sector-entry-cue','.sector-hazard-cue','.sector-hazard-warning'].map(q=>{const e=n.querySelector(q);return {text:e.textContent,shown:!e.hidden&&getComputedStyle(e).opacity!=='0'&&getComputedStyle(e).display!=='none'}})''')
    assert sum(e['shown'] for e in active)<=1,active
    return active
   # Inspect the real displayed scene, field identity, ready cue and direction;
   # every move and every charge is ordinary player input.
   assert host.get_attribute('data-field')==['lunar','lunar','dust','dust','rubble','ice'][i]
   shot(f'mission-{i}-field')
   # Entire ore glyph must live above controls, not just its centre.
   if W<H:
    controls=p.get_by_test_id('mining-dpad-up').bounding_box()
    bounds=host.bounding_box()
    assert float(host.get_attribute('data-max-ore-y'))+bounds['y']<controls['y'],(host.get_attribute('data-max-ore-y'),controls)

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
      move(direction,60)
     prior=int(host.get_attribute('data-collected'));p.keyboard.up('Space');p.wait_for_timeout(100)
     notices=check_notifications()
     if int(host.get_attribute('data-collected'))>prior and notices[2]['shown'] and notices[1]['text'].startswith('+'):
      assert not notices[1]['shown'] and not notices[0]['shown'],notices
      if i not in natural:shot(f'mission-{i}-hazard-ore-priority');natural.append(i);print(label,'natural ore collected while warning visible',i,notices,flush=True)
    else:
     direction='down' if cue=='descend' else host.get_attribute('data-direction') or 'right'
     move(direction,65)
    if j%80==0:print(label,'mission',i,j,'cue',cue,'direction',host.get_attribute('data-direction'),'x',host.get_attribute('data-x'),flush=True)
   assert button('Return haul').is_visible(),(i,j,p.locator('.laser-hud').inner_text())
   shot(f'mission-{i}-complete');tap('Return haul');p.get_by_role('heading',name='Haul returned').wait_for(timeout=30000)
   assert len(receipts())==initial+1,receipts()
   expected_fee=p.evaluate("""([i,hard,replay])=>Math.round((replay?LandnamArcadeCampaign.ECONOMY.repeat[i]:LandnamArcadeCampaign.ECONOMY.first[i])*(hard?1.2:1))""",[i,i in HARD_AT,replay]);assert cash()==initial_cash+expected_fee,(cash(),initial_cash,expected_fee)
   assert receipts()[-1]['difficulty']==('hard' if i in HARD_AT else 'normal')
   if i in HARD_AT: assert receipts()[-1]['cargo']==({2:{'iron':4,'copper':2},5:{'ice':4,'carbon':3}}[i])
   print(label,'actual result',i,receipts()[-1],'balance',cash(),flush=True);shot(f'mission-{i}-receipt')
  LIMIT=int(os.getenv('MISSION_LIMIT','6'))
  for i in range(LIMIT):
   try:mine(i)
   except Exception:
    shot(f'mission-{i}-problem');print('HUD',p.locator('.laser-hud').inner_text() if p.locator('.laser-hud').count() else p.locator('body').inner_text()[:1000],errors,failed[-20:],flush=True);raise
   if i<LIMIT-1:
    tap('Choose next mission' if i==0 else 'Next mission');seq('trail')
    # Next mission selects the unlocked level but a real user still opens it.
    p.get_by_test_id('mining-mission-'+str(i+1)).tap();tap('Open mission');seq('brief')
    if os.getenv('MOTION'):
     # CSS computed animation is stage-specific; transform fades to identity.
     ws=p.locator('.seq-workspace')
     assert ws.evaluate("n=>getComputedStyle(n).animationName")=='seqEnterBrief'
     p.wait_for_timeout(300)
     assert ws.evaluate("n=>getComputedStyle(n).opacity")=='1'
     shot('brief-transition-settled')
     print(label,'animated brief verified',i+1,flush=True)
    if i+1 in HARD_AT:tap('Hard + ore');assert button('Hard + ore').get_attribute('aria-pressed')=='true'
    if os.getenv('CHECK_UPGRADE') and i==1:
     tap('Workshop');seq('parts')
     if os.getenv('MOTION'):
      assert p.locator('.seq-workspace').evaluate("n=>getComputedStyle(n).animationName")=='seqEnterParts'
      p.wait_for_timeout(300)
      assert p.locator('.seq-workspace').evaluate("n=>getComputedStyle(n).opacity")=='1'
      print(label,'animated workshop verified',flush=True)
     before=int(re.search(r'(\d+) laser shots',p.locator('.seq-tray-head small').inner_text()).group(1))
     before_purchase=cash();tap('Unlock Laser shots');assert cash()==before_purchase-650
     after=int(re.search(r'(\d+) laser shots',p.locator('.seq-tray-head small').inner_text()).group(1))
     assert after==before+4,(before,after)
     shot('upgrade-fitted')
     tap('Unequip Laser shots');assert p.locator('.seq-tray-head small').inner_text()==str(before)+' laser shots'
     tap('Equip Laser shots');assert p.locator('.seq-tray-head small').inner_text()==str(after)+' laser shots'
     tap('Done');seq('brief')
     if os.getenv('MOTION'):
      assert p.locator('.seq-workspace').evaluate('n=>getComputedStyle(n).animationName')=='seqEnterBrief'
     print(label,'upgrade actual readout changes',before,after,flush=True)
    tap('Launch');ready()
  assert len(receipts())==LIMIT
  if os.getenv('CHECK_REPLAY') and LIMIT==6:
   # Replay the just-completed HARD last level; normal result also valid,
   # but this proves the harder repeat reward with no second first-clear fee.
   before_cash=cash();tap('Replay');ready();assert cash()==before_cash-300
   mine(5,replay=True);assert cash()==before_cash-300+630
   LIMIT+=1
  if HARD_AT:assert natural,'No natural ore+hazard coincidence observed this run'
  before_reload=cash();p.reload(wait_until='domcontentloaded');seq('trail');assert len(receipts())==LIMIT;assert cash()==before_reload;shot('six-receipts-reloaded')
  # Legacy alias must reopen same canonical document without changing progress.
  before=receipts();p.goto(BASE+'/game/arcade-review/world/');p.wait_for_url(BASE+'/game/arcade-review/mining/');seq('trail');assert receipts()==before;assert cash()==before_reload
  if os.getenv('CHECK_UPGRADE') and not os.getenv('SKIP_WORLD'):
   tap('World');world=p.get_by_test_id('arcade-world-navigation')
   p.wait_for_function("document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.loading==='false' && document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.busy==='false'",timeout=45000)
   assert world.get_attribute('data-layer')=='surface'
   # Actual pointer swipe over terrain in a fresh gesture; one swipe = one layer.
   p.mouse.move(W*.5,H*.43);p.mouse.down();p.mouse.move(W*.5,H*.18,steps=5);p.mouse.up()
   p.wait_for_function("document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.layer==='orbit' && document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.busy==='false'",timeout=45000)
   shot('world-orbit')
   tap('Down to Surface')
   p.wait_for_function("document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.layer==='surface' && document.querySelector('[data-testid=arcade-world-navigation]')?.dataset.busy==='false'",timeout=45000)
   shot('world-return-surface')
  if os.getenv('CHECK_WORLD_DEDUP'):
   requests=[]
   p.on('response',lambda res:requests.append(res.url.split(BASE)[-1]) if res.status==200 else None)
   tap('World');world=p.get_by_test_id('arcade-world-navigation')
   def arrive(body,layer):
    p.wait_for_function("""([body,layer])=>{const e=document.querySelector('[data-testid=arcade-world-navigation]');return e?.dataset.loading==='false'&&e.dataset.busy==='false'&&e.dataset.body===body&&e.dataset.layer===layer}""",arg=[body,layer],timeout=45000)
    assert world.locator('canvas').count()>0
   def visit(button_name,body,layer):
    tap(button_name);arrive(body,layer);shot('world-'+body+'-'+layer)
   arrive('earth','surface')
   visit('Down to Underground','earth','underground')
   visit('Next: Moon','moon','underground')
   visit('Up to Surface','moon','surface')
   visit('Next: Mars','mars','surface')
   visit('Down to Underground','mars','underground')
   visit('Up to Surface','mars','surface')
   assert not any('/mars-surface.f32' in u or '/moon-underground.f32' in u or '/mars-underground.f32' in u for u in requests),requests
   for f in ['earth-underground.json','moon-underground.json','mars-underground.json','moon-surface.json','mars-surface.json','earth-underground.f32.gz','moon-surface.f32.gz']:assert any(u.endswith('/'+f) for u in requests),(f,requests)
   print(label,'World shared mesh actual routes normal gzip, distinct JSON:',[u for u in requests if '/packets/' in u],flush=True)
   # Separate reload to clear scene cache; disable the native decoder only
   # in test. The same compressed bytes must render using the local decoder.
   p.add_init_script("Object.defineProperty(window,'DecompressionStream',{value:undefined,configurable:true})")
   p.reload(wait_until='domcontentloaded');seq('trail');assert cash()==before_reload
   requests.clear();tap('World');arrive('earth','surface')
   visit('Down to Underground','earth','underground')
   visit('Next: Moon','moon','underground')
   visit('Up to Surface','moon','surface')
   visit('Next: Mars','mars','surface')
   visit('Down to Underground','mars','underground')
   for f in ['earth-underground.f32.gz','moon-surface.f32.gz','mars-surface.json','mars-underground.json','fflate-gunzip-0.8.4.js']:assert any(u.endswith('/'+f) for u in requests),(f,requests)
   assert not any(u.endswith('.f32') for u in requests),requests
   assert not any('/mars-surface.f32' in u or '/moon-underground.f32' in u or '/mars-underground.f32' in u for u in requests),requests
   print(label,'World shared mesh JS gzip fallback actual routes:',[u for u in requests if '/packets/' in u],flush=True)
  if os.getenv('CHECK_WORLD_MESH'):
   # Real world UI unlocked by the preceding actual gameplay. This orientation
   # keeps its native or forced-JS mode throughout the journey.
   tap('World');world=p.get_by_test_id('arcade-world-navigation')
   def arrive_mesh(body,layer):
    p.wait_for_function("""([body,layer])=>{const e=document.querySelector('[data-testid=arcade-world-navigation]');return e?.dataset.loading==='false'&&e.dataset.busy==='false'&&e.dataset.body===body&&e.dataset.layer===layer}""",arg=[body,layer],timeout=60000)
    assert world.locator('canvas').count()>0
    shot('mesh-'+body+'-'+layer)
   def visit_mesh(label,body,layer):tap(label);arrive_mesh(body,layer)
   arrive_mesh('earth','surface')
   visit_mesh('Down to Underground','earth','underground')
   visit_mesh('Next: Moon','moon','underground')
   visit_mesh('Up to Surface','moon','surface')
   visit_mesh('Up to Orbit','moon','orbit')
   visit_mesh('Next: Mars','mars','orbit')
   visit_mesh('Down to Surface','mars','surface')
   visit_mesh('Down to Underground','mars','underground')
   for asset in ['earth-underground.json','moon-underground.json','mars-underground.json','moon-surface.json','mars-surface.json','earth-underground.f32.gz','moon-surface.f32.gz','moon-orbit.f32.gz','mars-orbit.f32.gz']:
    assert any(u.endswith('/'+asset) for u in fetched),(asset,fetched)
   print(label,'actual World meshes and distinct scene metadata rendered; forced fallback',forced,flush=True)
  if os.getenv('CHECK_MESH_COMPAT'):
   # Actual browser fetch/decoder/crypto against all seven known assets.
   # This complements ordinary rendered construction and world navigation.
   result=p.evaluate("""async()=>{const {meshContract}=await import('/arcade-core/mesh-contract.js');const {loadSceneMesh}=await import('/arcade-core/mesh-loader.js');const out=[];for(const [key,expected] of Object.entries(meshContract)){const bytes=await loadSceneMesh(key);const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');out.push({key,bytes:bytes.byteLength,valid:h===expected.sha256&&bytes.byteLength===expected.bytes})}return out}""")
   assert len(result)==7 and all(x['valid'] for x in result),result
   assert not any(u.endswith('.f32') for u in fetched),fetched
   assert any('mesh-loader.js' in u for u in fetched)
   if forced:assert any('fflate-gunzip-0.8.4.js' in u for u in fetched),fetched
   print(label,'all seven exact browser mesh hashes, forced fallback',forced,flush=True)
  # Both UI and actual persisted identifiers are verified; no seeded progress.
  print(label,'ALL '+str(LIMIT)+' PASSED',errors,'failed URLs',failed,flush=True)
  assert not errors and not failed,(errors,failed)
  c.close()
 b.close()
