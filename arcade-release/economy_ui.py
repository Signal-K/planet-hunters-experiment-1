"""Narrow guest UI wiring onto exact frozen approved panels."""
import sys
from pathlib import Path
def patch(dst,replace_once):
    p=dst/'_next/static/chunks/40984_beu6_8z.js';s=p.read_text()
    def rep(a,b):
        nonlocal s
        s=replace_once(s,a,b)
    rep('c(0);h("moon");_("normal");w(crypto.randomUUID());','const funded=m.fundMission(localStorage,0);if(!funded){location.replace("/onboarding/");return}o(funded);c(0);h("moon");_("normal");w(crypto.randomUUID());')
    rep('return;r(),w(crypto.randomUUID()),k(null),b("run"),T("")','return;const funded=m.fundMission(localStorage,l);if(!funded){T("Fuel unavailable. Return to missions.");return}o(funded);r(),w(crypto.randomUUID()),k(null),b("run"),T("")')
    rep('M.charges+" charges left"','M.charges+" charges left · "+m.fmt(m.balance(n))')
    rep('M&&!M.clear&&(0,u.jsx)("p",{className:"compact-result-note",children:0===M.charges?"Laser depleted. Retry the attempt.":"Cargo target not reached."})','M&&(0,u.jsx)("p",{className:"compact-result-note",children:M.clear?"Earned "+m.fmt(m.receiptEarnings(n,x)):0===M.charges?"Laser depleted. Retry · fuel already paid.":"Cargo target not reached. Retry · fuel already paid."})')
    rep('children:M?.clear?"Replay":"Retry"','disabled:!m.fuelQuote(n,l).allowed,children:M?.clear?"Replay · "+m.fmt(m.fuelQuote(n,l).price):"Retry"')
    rep('const ready=seqReady(),step=', 'const ready=seqReady(),quote=m.fuelQuote(campaign,index),step=')
    rep('equipped?"Fitted":owned?"Owned":cost','equipped?"Fitted":owned?"Owned":cost+" · "+m.fmt(m.ECONOMY.parts[part])')
    rep('owned?equipped?"Unequip":"Equip":"Unlock",onFit','owned?equipped?"Unequip":"Equip":m.canBuy(campaign,part)?"Unlock":m.partUnlocked(campaign,part)?"Need funds":"Locked",onFit')
    rep('["PLAN","WORKSHOP","LAUNCH"][step]','["PLAN","WORKSHOP","LAUNCH"][step]+" · "+m.fmt(m.balance(campaign))')
    rep('!ready.built||!ready.rocket||!ready.fuel];','!ready.built||!ready.rocket||!ready.fuel||!quote.allowed];')
    rep('step===1?"Stock "+','step===1?"Stock "+')
    rep('ready.fuel?"✓ Fuel ready":"Fuel required"','quote.label')
    p.write_text(s)
    p=dst/'onboarding/index.html';s=p.read_text()
    rep('<script type="module">','<script src="/arcade-core/campaign-model.js"></script><script type="module">')
    rep('const reduced=matchMedia','const economy=LandnamArcadeCampaign;const readWallet=()=>economy.readCampaign(localStorage);const walletText=()=>economy.fmt(economy.balance(readWallet()));economy.writeCampaign(localStorage,readWallet());\nconst reduced=matchMedia')
    rep("  if(s==='placement')","  const wallet=readWallet();status.textContent+=' · '+walletText();\n  if(s==='placement')")
    rep("status.textContent='BUILD MODE';sub.textContent=","status.textContent='BUILD MODE · '+walletText();sub.textContent=")
    rep("status.textContent='Explorer is assembled';sub.textContent='Fill it with fuel'","status.textContent='Explorer is assembled · '+walletText();sub.textContent='Fill it with fuel';fill.textContent='Fill fuel · '+economy.fmt(economy.fuelQuote(wallet,0).price);fill.disabled=!economy.fuelQuote(wallet,0).allowed")
    rep("['Foundation','Utility cabinet','Fuel station'][placement.index];document.querySelector('#placement-hint')","['Foundation','Utility cabinet','Fuel station'][placement.index]+' · '+economy.fmt(economy.ECONOMY.construction[step]);document.querySelector('#placement-hint')")
    rep("document.querySelector('#confirm-placement').disabled=!preview;","document.querySelector('#confirm-placement').disabled=!preview||(!readWallet().wallet.placement[step]&&economy.balance(readWallet())<economy.ECONOMY.construction[step]);")
    rep("return;placement=confirmPlacement(localStorage,preview,reduced);","return;if(!economy.buyPlacement(localStorage,STEPS[placement.index]))return;placement=confirmPlacement(localStorage,preview,reduced);")
    rep("return;fuelState=beginFuel(localStorage,reduced);","return;if(!economy.fundMission(localStorage,0))return;fuelState=beginFuel(localStorage,reduced);")
    # fill const is initialized after initial view, so use DOM references there.
    s=s.replace("fill.textContent='Fill fuel · '","document.querySelector('#fill').textContent='Fill fuel · '").replace("fill.disabled=!economy.fuelQuote","document.querySelector('#fill').disabled=!economy.fuelQuote")
    p.write_text(s)
