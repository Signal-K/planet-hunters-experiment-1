"""Actual browser + real disposable PocketBase migration proof. No mock HTTP or
injected account progress; only a deliberately forged unrelated guest key for
the negative test. Backend outage uses a real aborted transport."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os, sys, time, re
from urllib.parse import urlsplit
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
  # SwiftShader CI is CPU-bound. Keep genuine phone/landscape CSS viewport and
  # controls; use 1x raster scale by default (local proof can explicitly use 2x).
  DPR=float(os.getenv('LANDNAM_PROOF_DPR','1'))
  c=b.new_context(viewport={'width':W,'height':H},device_scale_factor=DPR,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
  # Block any external HTTP(S) origin, but do not intercept every local asset
  # with a Python route callback. Navigation now follows browser networking.
  c.route(re.compile(r'^https?://(?!127\.0\.0\.1:(8757|8192)(?:/|$)).*'),lambda r:r.abort())
  t0=time.monotonic()
  def safeurl(url):
   parsed=urlsplit(url);return parsed.scheme+'://'+parsed.netloc+parsed.path
  def event(kind,**data):
   row={'t':round(time.monotonic()-t0,3),'event':kind,**data}
   with (E/(label+'-navigation.jsonl')).open('a') as stream:stream.write(json.dumps(row)+'\n')
   if kind in ('launch-before','launch-commit','launch-dom-ready','launch-field-ready','launch-error','pageerror','lifecycle','nav-response','nav-request','nav-failed'):
    print(label,row,flush=True)
  c.add_init_script("""(() => {
    const log=(phase,data={})=>console.log('LANDNAM_PROOF_EVENT '+JSON.stringify({phase,url:location.pathname,ready:document.readyState,...data}));
    for(const phase of ['DOMContentLoaded','load','pagehide','pageshow','visibilitychange']) addEventListener(phase,e=>{let intent=false;try{intent=!!sessionStorage.getItem('landnam.guest.launch-intent.v1')}catch{}log(phase,{persisted:e.persisted??null,visibility:document.visibilityState,launchIntent:intent})},true);
    addEventListener('click',e=>{const b=e.target.closest?.('button');if(b&&b.id==='plan')log('launch-click',{text:b.innerText,disabled:b.disabled,keyWasWritten:!!sessionStorage.getItem('landnam.guest.launch-intent.v1')})},true);
    log('init');
  })()""")
  p=c.new_page();p.bring_to_front();errors=[]
  p.on('pageerror',lambda e:(errors.append(str(e)),event('pageerror',error=str(e)[:300])))
  p.on('framenavigated',lambda frame:event('frame-committed',url=safeurl(frame.url)) if frame==p.main_frame else None)
  def log_console(msg):
   message=msg.text
   if message.startswith('LANDNAM_PROOF_EVENT '):
    try:event('lifecycle',**json.loads(message[len('LANDNAM_PROOF_EVENT '):]))
    except Exception:event('console-invalid')
   elif msg.type in ('warning','error'):event('console-'+msg.type,text=message[:400])
  p.on('console',log_console)
  p.on('request',lambda q:event('nav-request' if q.is_navigation_request() else 'request',url=safeurl(q.url),resource=q.resource_type,method=q.method))
  p.on('response',lambda r:event('nav-response' if r.request.is_navigation_request() else 'response',url=safeurl(r.url),status=r.status))
  p.on('requestfailed',lambda q:event('nav-failed' if q.is_navigation_request() else 'request-failed',url=safeurl(q.url),reason=q.failure))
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
  # Previous run served mining HTML (200) but never parsed it or requested
  # any subresources. Separate real click, commit, parsing and field readiness.
  launch=button('Launch to the Moon')
  before=launch.evaluate("""b=>({url:location.pathname,ready:document.readyState,bodyState:document.body.dataset.state,button:b.id,text:b.innerText,disabled:b.disabled,hit:document.elementFromPoint(b.getBoundingClientRect().x+b.getBoundingClientRect().width/2,b.getBoundingClientRect().y+b.getBoundingClientRect().height/2)?.closest('button')?.id??null,pad:JSON.parse(localStorage.getItem('landnam.design.pad-construction.v1')||'null')?.status,rocket:JSON.parse(localStorage.getItem('landnam.guest.rocket-preparation.v1')||'null')?.status,fuel:JSON.parse(localStorage.getItem('landnam.design.fuel-visual.v1')||'null')?.status,canvas:[...document.querySelectorAll('canvas')].map(c=>({width:c.width,height:c.height})),history:history.length})""")
  event('launch-before',**before)
  assert before['button']==before['hit']=='plan' and not before['disabled'] and before['bodyState']=='ready',before
  assert before['pad']==before['rocket']==before['fuel']=='complete',before
  shot('prelaunch-ready')
  try:
   launch.tap(timeout=25000,no_wait_after=True)
   p.wait_for_url(BASE+'/game/arcade-review/mining/',wait_until='commit',timeout=30000)
   event('launch-commit',url=safeurl(p.url))
   p.wait_for_load_state('domcontentloaded',timeout=30000)
   event('launch-dom-ready',url=safeurl(p.url))
   ready()
   event('launch-field-ready',url=safeurl(p.url))
  except Exception as exc:
   event('launch-error',url=safeurl(p.url),error=str(exc)[:1000],pageErrors=errors)
   try:p.screenshot(path=str(E/(label+'-launch-error.png')),timeout=10000)
   except Exception:pass
   raise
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
