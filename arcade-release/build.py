"""Reproduce the standalone guest arcade review from its exact frozen input.
Never installs assets into the ordinary authenticated Next app. Output must not exist.
"""
import argparse, hashlib, json, re, shutil, zipfile, subprocess
from pathlib import Path
from fetch_vendor import verify
from install_icons import prepare_icons, validate_icons

BASE_SHA = '25c9f9f04791f3addfd5f5c36ff332caf4e82eec8fa0846cd9668fb32755f5f4'
HERE = Path(__file__).resolve().parent

def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def replace_once(text, old, new):
    assert text.count(old)==1, f'Expected one exact patch match: {old[:100]} ({text.count(old)})'
    return text.replace(old,new,1)

def build(base,dst):
    assert not dst.exists(), 'Use an empty new output directory'
    if base.is_dir():
        verify(base);shutil.copytree(base,dst)
    else:
        assert sha(base)==BASE_SHA, 'Frozen reviewed archive mismatch'
        with zipfile.ZipFile(base) as z:
            assert all(not Path(n).is_absolute() and '..' not in Path(n).parts for n in z.namelist())
            z.extractall(dst)
    verify(dst)
    before=sum(p.stat().st_size for p in dst.rglob('*') if p.is_file()); count_before=sum(p.is_file() for p in dst.rglob('*'))
    (dst/'arcade-core').mkdir()
    (dst/'arcade-core/campaign-model.js').write_bytes(subprocess.check_output(['node',str(HERE/'compile-levels.mjs')]))
    # Only the real mining document loads this generated entry bundle. The model
    # is authored once above; the third-party framework adapter only exports it.
    chunks=dst/'_next/static/chunks'
    p=chunks/'0w6kru3ocxsdq.js'; s=p.read_text()
    start=s.index('69980,e=>{'); end=s.index('},98429',start)+1
    s=s[:start]+'''69980,e=>{"use strict";const model=globalThis.LandnamArcadeCampaign;if(!model)throw Error("Arcade model unavailable");e.s(Object.entries(model).flatMap(([key,value])=>[key,0,value]))}'''+s[end:]
    p.write_text(s)
    # Remove old client, refinery/academy scene descriptors, generated contracts,
    # old broad destination catalog and Saturn subject thumbnails initialized
    # but never used by the mining renderer. Preserve the original vendor
    # archive and production source; nothing is deleted from an account save.
    p=chunks/'40984_beu6_8z.js';s=p.read_text()
    a=s.index(',52803,(e,t,r)=>{'); b=s.index(',13109,e=>{',a);s=s[:a]+s[b:]
    a=s.index('var iy=e.i(52803);'); b=s.index('let ix={radiantRightAscensionDeg:',a);s=s[:a]+s[b:]
    a=s.index('let iq=iy.default.missions,'); b=s.index('let i1={earth:',a);s=s[:a]+s[b:]
    assert all(word not in s for word in ['Belt Courier Run','Helios Propulsion Depot','Astronaut Academy','panoptes-uploads.zooniverse.org','/game/scenes/hub.scene.json'])
    s=replace_once(s,'t7={explorer:t6.upper.right,surveyor:`'+ '${t5}/workshop/capsule-upper-up.png`,prospector:t3.transferCraft.right}','t7=Object.fromEntries(Object.entries(m.ROCKETS).map(([id,model])=>[id,model.field]))')
    s=replace_once(s,'const craftName=title(m.MINING_MISSIONS[index]?.rocket||"explorer");','const craftKey=m.MINING_MISSIONS[index]?.rocket||"explorer",craftName=m.ROCKETS[craftKey].name;')
    s=replace_once(s,'const craftSrc=({explorer:"/mission-ui/explorer/landscape.png",surveyor:t7.surveyor,prospector:t7.prospector})[craftName.toLowerCase()];','const craftSrc=m.ROCKETS[craftKey].image;')
    # Shared sector runtime for every existing mining mission. Keep the exact
    # established HUD, campaign, local save keys and settlement path.
    s=replace_once(s,'let moon=e.world==="moon",hold=', 'let moon=true,hold=')
    s=replace_once(s,'D=(0,p.useRef)((e,t,r)=>_(e?{id:e,ready:t,guidance:r}:null))','D=(0,p.useRef)((e,t,r,dir)=>_(e?{id:e,ready:t,guidance:r,dir}:null))')
    s=replace_once(s,'v?(guided?"Move over iron":"Align "+ig[v.id].sym)', 'v?(guided?"Move over iron":"Align "+ig[v.id].sym+(e.world==="moon"?"":" "+(v.dir==="left"?"←":"→")))')
    s=replace_once(s,'className:"sector-transit-body moon",children:[(0,u.jsx)("i",{"aria-hidden":true}),(0,u.jsx)("small",{children:"Moon"})]', 'className:"sector-transit-body moon",children:[(0,u.jsx)("i",{"aria-hidden":true}),(0,u.jsx)("small",{children:e.destination})]')
    s=replace_once(s,'children:"Preparing Moon mining field"', 'children:"Preparing "+e.destination+" mining field"')
    s=replace_once(s,'alt:"Explorer in transit"','alt:"Mining rocket in transit"')
    # Clarify the existing guidance and workshop readout without changing UI layout or mission rules.
    s=replace_once(s,'const info=step===0?"Choose a mission":step===1?((mission?.charges||12)+" laser shots"):goal;',
        'const info=step===0?"Choose a mission":step===1?(m.missionVariant(m.MINING_MISSIONS[index]||m.MINING_MISSIONS[0],difficulty,campaign.equipped).charges+" laser shots"):goal;')
    s=replace_once(s,'v?(guided?"Move over iron":"Align "+ig[v.id].sym+(e.world==="moon"?"":" "+(v.dir==="left"?"←":"→")))',
        'v?("Align "+ig[v.id].sym+" "+(v.dir==="left"?"←":"→"))')
    s=replace_once(s,'guided?(chargePct>=1?"Release now":"Hold until full")',
        'guided?(chargePct>=1?"Release Fire":chargePct>0?"Keep holding Fire":"Hold Fire to charge")')
    p.write_text(s)
    shutil.copyfile(HERE/'src/sector-mining/runtime.js',dst/'sector-mining/runtime.js')
    shutil.copyfile(HERE/'src/sector-mining/field-model.js',dst/'sector-mining/field-model.js')
    # Validated guide gate; no client/personal-auth storage access. Old world
    # route and front door are aliases to one actual document, never a second
    # competing world renderer. Keep query strings for immutable review versions.
    gate='''<script src="/arcade-core/campaign-model.js"></script><script>(function(){try{var c=LandnamArcadeCampaign.readCampaign(localStorage),p=JSON.parse(localStorage.getItem('landnam.design.pad-construction.v1')||'null'),r=JSON.parse(localStorage.getItem('landnam.guest.rocket-preparation.v1')||'null'),f=JSON.parse(localStorage.getItem('landnam.design.fuel-visual.v1')||'null'),intent=JSON.parse(sessionStorage.getItem('landnam.guest.launch-intent.v1')||'null'),built=localStorage.getItem('landnam.design.pad-complete')==='yes'||p&&p.status==='complete';var guided=intent&&intent.mission===LandnamArcadeCampaign.MINING_MISSIONS[0].id&&intent.guided===true&&intent.difficulty==='normal'&&built&&r&&r.status==='complete'&&r.type===LandnamArcadeCampaign.MINING_MISSIONS[0].rocket&&f&&f.status==='complete';if(!c.receipts.length&&!guided)location.replace('/onboarding/'+location.search)}catch(e){location.replace('/onboarding/'+location.search)}})();</script>'''
    mining=dst/'game/arcade-review/mining/index.html'
    s=mining.read_text(); s,count=re.subn(r'<script>\(function\(\)\{try\{var c=JSON\.parse\(localStorage\.getItem\(\'landnam\.arcade\.mining-campaign\.v2\'\).*?</script>',lambda _:gate,s,count=1,flags=re.S);assert count==1
    mining.write_text(s)
    alias='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Landnám arcade review</title><script src="/arcade-core/campaign-model.js"></script><script>try{location.replace((LandnamArcadeCampaign.readCampaign(localStorage).receipts.length?'/game/arcade-review/mining/':'/onboarding/')+location.search)}catch(e){location.replace('/onboarding/'+location.search)}</script><body><p>Opening Landnám…</p><a href="/game/arcade-review/mining/">Continue</a></body></html>'''
    for name in ['index.html','game/arcade-review/index.html','game/arcade-review/world/index.html']:(dst/name).write_text(alias)
    # Eliminate unreachable duplicate geometry and compiled world entry. Keep
    # actual shared outpost renderer's fuel packet; old world Earth packet and
    # separate transport prototype packet have no surviving entry.
    removals=[chunks/'0kjmqxk0kxtgk.js',*list((dst/'art/scenes/arcade/world-navigation/packets').glob('earth-surface.*'))]
    for path in removals:path.unlink()
    shutil.rmtree(dst/'onboarding/transport-packets')
    p=dst/'manifest.webmanifest'; manifest=json.loads(p.read_text())
    manifest['start_url']='/game/arcade-review/'
    manifest['description']='A local arcade review: construct your launchpad, prepare the Explorer, mine ore and unlock the next mission. No account or live rewards.'
    prepare_icons(dst, manifest)
    p.write_text(json.dumps(manifest,indent=2)+'\n')
    # Authored style sources: shared exact approved theme, separate layout
    # modules, original inline construction styles compiled into same cascade.
    styles=HERE/'src/styles'
    for name in ('theme.css','sequence.css','first-guide.css'):
        shutil.copyfile(styles/name,dst/'mission-ui'/name)
    for page,css in ((dst/'onboarding/index.html','first-guide.css'),(mining,'sequence.css')):
        html=page.read_text()
        href=f'href="/mission-ui/{css}"'
        assert html.count(href)==1
        html=re.sub(r'(<link[^>]*'+re.escape(href)+r'[^>]*>)',r'<link rel="stylesheet" href="/mission-ui/theme.css">\1',html,count=1)
        if css=='first-guide.css':
            blocks=iter(('onboarding-base.css','onboarding-state.css'))
            html,count=re.subn(r'<style>.*?</style>',lambda _: '<style>'+(styles/next(blocks)).read_text()+'</style>',html,flags=re.S)
            assert count==2
        page.write_text(html)
    # Make the existing three placement controls self-explanatory and identify
    # every candidate slot; no new scene, button, or construction state.
    page=dst/'onboarding/index.html'; html=page.read_text()
    for id,label in [('move-placement','Choose spot'),('confirm-placement','Place'),('cancel-placement','Clear')]:
        start=html.index('id="'+id+'"'); end=html.index('</button>',start)
        html=html[:end]+'<span>'+label+'</span>'+html[end:]
    html=replace_once(html,"s==='building'?'Watch the robots build'","s==='building'?'Building automatically · wait'")
    html=replace_once(html,"sub.textContent='Watch the parts arrive'","sub.textContent='Assembly underway · wait'")
    html=replace_once(html,"sub.textContent='Fuel station pumping'","sub.textContent='Fuel pumping · wait'")
    # Keep selection visible on the button, not merely a change in 3D shading.
    html=replace_once(html,"b.title='Site '+b.textContent+' · '+(slot.id==='left'?'left':'right')}b.setAttribute",
        "b.title='Site '+b.textContent+' · '+(slot.id==='left'?'left':'right')}else{b.textContent=slot.id==='rear'?'Rear':slot.id==='front'?'Front':slot.id==='left'?'Left':'Right';b.title=b.textContent}b.setAttribute")
    html=replace_once(html,"'Choose a front or rear cabinet position.'","'Tap Rear or Front, then Place.'")
    html=replace_once(html,"'Choose which side the fuel station sits on.'","'Tap Left or Right, then Place.'")
    html=replace_once(html,"'A · left  /  B · right. Tap either to preview the same pad in its chosen location.'","'Tap A or B to preview the pad. Then Place.'")
    html=replace_once(html,"' selected. Same pad, different location.'","' selected. Tap Place to build.'")
    assert html.count("' side selected.'")==2
    html=html.replace("' side selected.'","' side selected. Tap Place.'")
    page.write_text(html)
    # The guided first mission briefing reflects the same real editable goal.
    missions=json.loads(subprocess.check_output(['node',str(HERE/'compile-levels.mjs'),'--json']))
    iron=missions[0]['goal']['iron']
    if iron != 2:
        page=dst/'onboarding/index.html'
        html=page.read_text()
        html=html.replace('2 iron',f'{iron} iron').replace('two pieces of iron',f'{iron} pieces of iron')
        page.write_text(html)
    from economy_ui import patch
    patch(dst,replace_once)
    from keyboard_ui import patch as patch_keyboard
    patch_keyboard(dst,replace_once)
    from cleanup_export import patch as patch_cleanup
    patch_cleanup(dst,replace_once)
    from asset_cleanup import patch as patch_assets
    patch_assets(dst,replace_once)
    # Restrict actual routable HTML pages to the three compatibility entry
    # aliases, guided construction and single interactive campaign document.
    allowed={'index.html','game/arcade-review/index.html','game/arcade-review/world/index.html','game/arcade-review/mining/index.html','onboarding/index.html'}
    actual={str(p.relative_to(dst)) for p in dst.rglob('*.html')};assert actual==allowed,actual-allowed
    validate_icons(dst, manifest)
    after=sum(p.stat().st_size for p in dst.rglob('*') if p.is_file());count_after=sum(p.is_file() for p in dst.rglob('*'))
    print(json.dumps({'before_files':count_before,'after_files':count_after,'before_bytes':before,'after_bytes':after,'bytes_removed':before-after,'html':sorted(actual)},indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('base',type=Path);parser.add_argument('out',type=Path);a=parser.parse_args();build(a.base,a.out)
