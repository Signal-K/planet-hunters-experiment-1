"""Actual browser + real disposable PocketBase migration proof. No mock HTTP or
injected account progress; only a deliberately forged unrelated guest key for
the negative test. Backend outage uses a real aborted transport."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os, sys
BASE='http://127.0.0.1:8757'
API='http://127.0.0.1:8192'
E=Path(os.getenv('ARTIFACT_DIR','proof-browser'));E.mkdir(exist_ok=True,parents=True)
PW='synthetic-pass-123'
LEGACY='landnam-fixture-legacy@local.test'
FRESH='landnam-fixture-fresh@local.test'
def login(page,email):
 page.goto(BASE+'/account-proof/')
 page.get_by_label('Email').fill(email)
 page.get_by_label('Password').fill(PW)
 page.get_by_role('button',name='Sign in',exact=True).click()
 page.locator('#proof-summary').wait_for(timeout=20000)
 return page.evaluate("JSON.parse(sessionStorage.getItem('arcade-proof-session'))")
def api(ctx,session,path,method='get',body=None):
 fn=getattr(ctx.request,method)
 return fn(API+path,headers={'Authorization':'Bearer '+session['token']},**({'data':body} if body is not None else {}))
with sync_playwright() as pw:
 exe=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE')
 b=pw.chromium.launch(**({'executable_path':exe} if exe else {}),args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
 proof={}
 for label,W,H,email in [('phone',390,844,LEGACY),('landscape',844,390,FRESH)]:
  c=b.new_context(viewport={'width':W,'height':H},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((BASE,API,'data:','blob:','about:')) else r.abort())
  p=c.new_page();p.bring_to_front();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  button=lambda name:p.get_by_role('button',name=name,exact=False)
  def tap(name):button(name).tap(timeout=25000)
  def stage(s):
   try:p.wait_for_function('(s)=>document.body.dataset.state===s',arg=s,timeout=90000)
   except Exception:
    print(label,'stage timeout expected',s,'actual',p.evaluate("document.body.dataset.state"),'HUD',p.locator('body').inner_text()[:900],'error',errors,flush=True)
    try:p.screenshot(path=str(E/(label+'-stage-timeout.png')),timeout=25000)
    except Exception:pass
    raise
  def ready():p.wait_for_function("document.querySelector('.mining-screen')?.dataset.phase==='ready'",timeout=60000)
  def shot(n):p.screenshot(path=str(E/(label+'-'+n+'.png')),timeout=90000)
  p.goto(BASE+'/account-proof/')
  # Forge a guest-only local save. Its apparent funds/receipts must not appear
  # in the authenticated account, or in legacy records or server receipts.
  p.evaluate("""localStorage.setItem('landnam.arcade.mining-campaign.v2',JSON.stringify({receipts:[{attempt:'forged-guest',mission:'lunar-first-haul',difficulty:'normal',cargo:{iron:2},charges:10,maxCharges:12,completedAt:1}],owned:[],equipped:{},wallet:{version:1,legacyOwned:[],legacyAttempts:[],placement:{},paid:{},spent:[]}}))""")
  s=login(p,email)
  before=api(c,s,'/api/landnam/arcade-proof').json()
  assert before['receipt'] is None
  legacy=before['legacy']
  if label=='phone':
   assert legacy['player']['francs']==24900 and legacy['player']['missionsDone']==7 and legacy['unknown']['legacyHistory']==['preserve-me'],legacy
   assert legacy['player']['nativeUnknown']=={'keep':[1,2]},legacy
  else:assert legacy is None,legacy
  shot('legacy-before')
  tap('Enter first haul practice')
  p.wait_for_url(BASE+'/onboarding/',timeout=45000)
  p.wait_for_function("document.body.dataset.ready==='true'",timeout=60000)
  s=p.evaluate("JSON.parse(sessionStorage.getItem('arcade-proof-session'))")
  assert isinstance(s['attempt'],str) and s['attempt']
  def cash():return p.evaluate('LandnamArcadeCampaign.balance(LandnamArcadeCampaign.readCampaign(localStorage))')
  def receipts():return p.evaluate('LandnamArcadeCampaign.readCampaign(localStorage).receipts')
  assert cash()==1000 and receipts()==[],(cash(),receipts())
  # Backend refuses an empty/insufficient proof and forged duplicate deposit IDs.
  for shots in ([0],[0,0],[999,1]):
   r=api(c,s,'/api/landnam/arcade-proof/settle','post',{'attempt':s['attempt'],'shots':shots});assert r.status==400,r.status
  tap('Build launchpad');stage('placement')
  # Use the proven ordinary-player input sequence and assert selection before
  # confirming. A renderer stall remains a failure, with an actionable image.
  tap('Move to another free slot');assert button('foundation left slot').get_attribute('aria-pressed')=='true'
  tap('Cancel selection');assert button('Confirm placement').is_disabled()
  tap('foundation right slot');assert button('foundation right slot').get_attribute('aria-pressed')=='true'
  shot('foundation-selected');tap('Confirm placement');stage('placement')
  p.get_by_text('Place the utility cabinet',exact=True).wait_for(timeout=90000)
  assert cash()==820;print(label,'foundation confirmed and actual cabinet ready',flush=True)
  tap('cabinet rear slot');assert button('cabinet rear slot').get_attribute('aria-pressed')=='true';shot('cabinet-selected')
  tap('Confirm placement');stage('placement');assert cash()==700
  tap('fuel right slot');tap('Confirm placement');stage('ready');assert cash()==500
  tap('Your first mission');stage('first-intro');tap('Meet Explorer');stage('rocket-type')
  tap('Deliver rocket');stage('fuel-ready');tap('Fill');stage('ready');assert cash()==400
  tap('Launch to the Moon');p.wait_for_url(BASE+'/game/arcade-review/mining/');ready()
  # Actual deliberate failed run (normal input; never inject completion).
  p.keyboard.down('ArrowUp');p.wait_for_timeout(750);p.keyboard.up('ArrowUp')
  for j in range(16):
   if p.get_by_role('heading',name='Try again').count():break
   assert not button('Return haul').count()
   fire=p.get_by_test_id('fire-laser-btn')
   if fire.is_disabled():p.wait_for_timeout(1800);break
   p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100");p.keyboard.up('Space');p.wait_for_timeout(120)
  p.get_by_role('heading',name='Try again').wait_for(timeout=15000)
  assert receipts()==[] and cash()==400
  assert api(c,s,'/api/landnam/arcade-proof').json()['receipt'] is None
  shot('failed-no-server-reward');tap('Retry');ready()
  host=p.locator('.sector-runtime')
  for j in range(650):
   if button('Return haul').count():break
   assert not p.get_by_role('heading',name='Try again').count()
   cue=host.get_attribute('data-cue')
   if cue=='ready':
    p.keyboard.down('Space');p.wait_for_function("Number(document.querySelector('[data-testid=fire-laser-btn]').dataset.chargePct)>=100")
    for k in range(10):
     cue=host.get_attribute('data-cue')
     if cue=='ready':break
     direction='down' if cue=='descend' else host.get_attribute('data-direction') or 'right'
     p.get_by_test_id('mining-dpad-'+direction).tap();p.wait_for_timeout(60)
    p.keyboard.up('Space');p.wait_for_timeout(100)
   else:
    direction='down' if cue=='descend' else host.get_attribute('data-direction') or 'right'
    p.get_by_test_id('mining-dpad-'+direction).tap();p.wait_for_timeout(65)
  assert button('Return haul').is_visible()
  shot('actual-haul')
  # Transport offline, static shell still available: actual receipt queues,
  # reload cannot silently acknowledge backend success, retry after reconnect.
  c.route(API+'/**',lambda r:r.abort())
  tap('Return haul');p.get_by_role('heading',name='Haul returned').wait_for(timeout=30000)
  p.wait_for_function("document.documentElement.dataset.proofStatus?.includes('pending')",timeout=10000)
  assert len(receipts())==1 and cash()==650
  pending=p.evaluate("""id=>JSON.parse(localStorage.getItem('arcade-proof-account:'+id+':pending-practice-proof'))""",s['id'])
  assert pending['attempt']==s['attempt'] and len(pending['shots'])<=12 and len([x for x in pending['shots'] if x is not None])>=2,pending
  assert api(c,s,'/api/landnam/arcade-proof').json()['receipt'] is None
  shot('offline-receipt')
  p.reload(wait_until='domcontentloaded')
  p.wait_for_function("document.documentElement.dataset.proofStatus?.includes('pending')",timeout=20000)
  assert len(receipts())==1 and cash()==650
  c.unroute(API+'/**')
  p.evaluate("window.dispatchEvent(new Event('online'))")
  p.wait_for_function("document.documentElement.dataset.proofStatus==='Practice receipt synced'",timeout=20000)
  after=api(c,s,'/api/landnam/arcade-proof').json()
  assert after['legacy']==legacy,(after['legacy'],legacy)
  assert after['receipt']['attempt']==s['attempt'] and after['receipt']['productionPayout'] is False
  assert after['receipt']['cargo']['iron']>=2,after
  replay=api(c,s,'/api/landnam/arcade-proof/settle','post',pending);assert replay.status==200,replay.status
  assert api(c,s,'/api/landnam/arcade-proof').json()==after
  # Another owner cannot settle or retrieve this attempt. Real PB auth.
  p.get_by_role('button',name='Practice account').click()
  p.locator('#proof-summary').wait_for(timeout=15000)
  assert 'saved' in p.locator('#proof-receipt').inner_text()
  shot('synced-summary');tap('Sign out')
  p.get_by_label('Email').wait_for()
  other=login(p,FRESH if email==LEGACY else LEGACY)
  old=api(c,other,'/api/landnam/arcade-proof').json()
  assert old['attempt']!=s['attempt'],old
  denied=api(c,other,'/api/landnam/arcade-proof/settle','post',pending)
  assert denied.status in (403,404,409),denied.status
  # Other account does not acquire these namespaced keys.
  if email==LEGACY:
   assert old['receipt'] is None and old['legacy'] is None
   assert p.locator('#proof-legacy').inner_text()=='No legacy account save'
  else:assert old['legacy']['player']['francs']==24900
  shot('other-account')
  assert not errors,errors
  proof[label]={'preservedLegacy':after['legacy']==legacy,'receipt':after['receipt'],'noProductionPayout':True,'actualOfflineQueueReload':True,'duplicateSameReceipt':True,'otherAccountRejected':True}
  print(label,'PASSED actual UI, server practice receipt, legacy preserved, offline/reload, account isolation',flush=True)
  c.close()
 (E/'browser-proof.json').write_text(json.dumps(proof,indent=2))
 b.close()
