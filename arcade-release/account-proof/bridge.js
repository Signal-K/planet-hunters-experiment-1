// Isolated migration proof only. This adapter is never included in ordinary
// guest or production builds; only the dedicated loopback proof builder uses it.
(() => {
  'use strict';
  if (!['127.0.0.1','localhost'].includes(location.hostname)) throw Error('Account proof is loopback only');
  const API = 'http://127.0.0.1:8192';
  const sessionKey='arcade-proof-session';
  const get=Storage.prototype.getItem,set=Storage.prototype.setItem,remove=Storage.prototype.removeItem;
  const readSession=()=>{try{return JSON.parse(get.call(sessionStorage,sessionKey)||'null')}catch{return null}};
  const current=readSession();
  const key=(k)=>current&&String(k).startsWith('landnam.')?`arcade-proof-account:${current.id}:${k}`:k;
  // Both existing guest state and account state remain physically separate.
  // Only exact guest namespaces used by the current artifact are scoped.
  if(current){
    Storage.prototype.getItem=function(k){return get.call(this,key(k))};
    Storage.prototype.setItem=function(k,v){return set.call(this,key(k),v)};
    Storage.prototype.removeItem=function(k){return remove.call(this,key(k))};
  }
  const slot=(id,k)=>`arcade-proof-account:${id}:${k}`;
  const pendingKey=(id)=>slot(id,'pending-practice-proof');
  const proofState={shots:[],inFlight:null};
  async function api(path,{method='GET',body,session=current}={}){
    const response=await fetch(API+path,{method,headers:{...(session?{Authorization:'Bearer '+session.token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Object.assign(new Error('Request failed ('+response.status+')'),{status:response.status});
    return response.json();
  }
  const status=(text)=>{document.documentElement.dataset.proofStatus=text;const e=document.getElementById('proof-sync');if(e)e.textContent=text};
  async function sync(){
    if(!current)return;
    if(proofState.inFlight)return proofState.inFlight;
    const raw=get.call(localStorage,pendingKey(current.id));
    if(!raw)return;
    proofState.inFlight=(async()=>{
      try {
        const pending=JSON.parse(raw);
        await api('/api/landnam/arcade-proof/settle',{method:'POST',body:pending});
        // Account/session switches must not acknowledge a different queue.
        if(readSession()?.id===current.id&&get.call(localStorage,pendingKey(current.id))===raw){
          remove.call(localStorage,pendingKey(current.id));status('Practice receipt synced');
        }
      }catch(e){status('Practice receipt pending · retry online');}
    })().finally(()=>{proofState.inFlight=null});
    return proofState.inFlight;
  }
  function queueReceipt(receipt) {
    if(!current?.attempt||receipt.mission!=='lunar-first-haul'||receipt.difficulty!=='normal')return;
    if(proofState.shots.length!==receipt.maxCharges-receipt.charges||proofState.shots.length>12)return status('Practice receipt not synced · trace incomplete');
    if(get.call(localStorage,pendingKey(current.id)))return status('Practice receipt pending · retry online');
    set.call(localStorage,pendingKey(current.id),JSON.stringify({attempt:current.attempt,shots:[...proofState.shots]}));
    status('Practice receipt pending · retry online');void sync();
  }
  globalThis.LandnamAccountProof=Object.freeze({
    beginTrace:()=>{proofState.shots=[]},
    recordShot:id=>{if(proofState.shots.length<12)proofState.shots.push(id)},
    queueReceipt, sync,
    // No production currency or legacy save write is performed by this adapter.
    logout:()=>{remove.call(sessionStorage,sessionKey);location.replace('/account-proof/')},
  });
  window.addEventListener('online',()=>void sync());
  document.addEventListener('DOMContentLoaded',()=>{
    if(location.pathname.startsWith('/account-proof'))return;
    if(!current?.attempt){location.replace('/account-proof/');return}
    const toolbar=document.createElement('aside');
    toolbar.id='proof-toolbar';
    toolbar.innerHTML='<button type="button" id="proof-account">Practice account</button><span id="proof-sync" aria-live="polite"></span>';
    Object.assign(toolbar.style,{position:'fixed',top:'4px',right:'4px',zIndex:'99999',background:'#18252d',color:'#e2e8e8',font:'11px system-ui',padding:'4px',borderRadius:'4px',display:'flex',gap:'4px',alignItems:'center',maxWidth:'85vw'});
    const b=toolbar.querySelector('button');b.style.cssText='background:transparent;color:inherit;border:1px solid #789;padding:4px';b.onclick=()=>location.assign('/account-proof/');
    document.body.append(toolbar);
    const pending=get.call(localStorage,pendingKey(current.id));if(pending)status('Practice receipt pending · retry online');
    void sync();
  });
  window.addEventListener('DOMContentLoaded',async()=>{
    if(!location.pathname.startsWith('/account-proof'))return;
    const form=document.getElementById('proof-login'), summary=document.getElementById('proof-summary'), error=document.getElementById('proof-error'), enter=document.getElementById('proof-enter'), logout=document.getElementById('proof-logout');
    async function refresh(s){
      const data=await api('/api/landnam/arcade-proof',{session:s});
      form.hidden=true;summary.hidden=false;logout.hidden=false;enter.hidden=false;
      document.getElementById('proof-identity').textContent=s.id;
      document.getElementById('proof-legacy').textContent=data.legacy?.player?String(data.legacy.player.francs)+' Francs · '+String(data.legacy.player.missionsDone)+' legacy missions':'No legacy account save';
      document.getElementById('proof-receipt').textContent=data.receipt?'Server-verified practice receipt saved':'No server practice receipt';
      enter.onclick=async()=>{try{
        const start=await api('/api/landnam/arcade-proof/start',{method:'POST',body:{},session:s});
        set.call(sessionStorage,sessionKey,JSON.stringify({...s,attempt:start.attempt}));location.assign('/game/arcade-review/');
      }catch(e){error.textContent=e.message}};
      if(current){await sync();if(get.call(localStorage,pendingKey(current.id)))status('Practice receipt pending · retry online')}
    }
    logout.onclick=()=>LandnamAccountProof.logout();
    form.onsubmit=async event=>{
      event.preventDefault();error.textContent='';
      try{
        const auth=await api('/api/collections/users/auth-with-password',{method:'POST',body:{identity:form.email.value,password:form.password.value},session:null});
        const s={id:auth.record.id,token:auth.token};
        set.call(sessionStorage,sessionKey,JSON.stringify(s));
        // Reload to establish the account-scoped storage before game entry.
        location.reload();
      }catch(e){error.textContent=e.message};
    };
    if(current)try{await refresh(current)}catch(e){error.textContent=e.message;logout.hidden=false}
  });
})();
