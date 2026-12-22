/* WealthFlow — Supabase cloud requests, pulling and pushing records, realtime updates.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
const cloudUrl=()=>String(config.url||'').replace(/\/+$/,'');
function cloudReady(){return /^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(cloudUrl())&&/^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)$/.test(String(config.key||''));}
// status is the HTTP code, or 0 when the cloud could not be reached at all.
const cloudError=(message,status=0,extra={})=>Object.assign(Error(message),{status,...extra});
async function cloudFetch(path,options={},retry=true,includeResponse=false){if(!cloudReady())throw Error('Cloud connection is not configured.');const epoch=accountEpoch;const headers={'apikey':config.key,'Content-Type':'application/json',...options.headers};if(auth?.access_token)headers.Authorization='Bearer '+auth.access_token;
  let res;try{res=await fetch(cloudUrl()+path,{...options,headers});}catch{throw cloudError('Cannot connect to cloud. Check your internet connection.');}
  if(epoch!==accountEpoch)throw Error('Your session changed while the request was running.');
  if(res.status===401&&retry&&auth?.refresh_token){await refreshAuth();return cloudFetch(path,options,false,includeResponse);}
  const txt=await res.text();let val;try{val=txt?JSON.parse(txt):{}}catch{val={message:txt}};
  if(!res.ok)throw cloudError(val.msg||val.message||val.error_description||val.error||'Cloud request failed ('+res.status+').',res.status);return includeResponse?{data:val,contentRange:res.headers.get('Content-Range')}:val;
}
function rowsAsData(rows){const v=blank();for(const k of KINDS)v[k]=[];v.settings={...v.settings};for(const row of rows){if(KINDS.includes(row.kind)&&row.payload&&typeof row.payload==='object'&&safeUuid(row.id)){v[row.kind].push({...row.payload,id:row.id});}else if(row.kind==='settings'&&row.payload){v.settings={...v.settings,...row.payload,id:row.id};}}return v;}
// A complete, counted result is required before replacing the browser cache.
// Stable ID ordering avoids records moving between pages when balances are edited.
async function fetchCloudRecords(isCurrent=()=>true){
  const rows=[], seen=new Set(), pageSize=500;
  let total=null;
  do{
    if(!isCurrent())return null;
    const offset=rows.length;
    const page=await cloudFetch('/rest/v1/finance_records?select=id,kind,payload,updated_at&order=id.asc&limit='+pageSize+'&offset='+offset,
      {headers:{Prefer:'count=exact'}},true,true);
    if(!isCurrent())return null;
    if(!Array.isArray(page.data))throw Error('Unexpected cloud response. Your saved copy was kept.');
    const range=/^(?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(page.contentRange||'');
    if(!range)throw Error('Could not verify the complete cloud record count. Your saved copy was kept.');
    const count=Number(range[3]);
    if(total!==null&&count!==total)throw Error('Cloud records changed during loading. Please sync again.');
    total=count;
    if(!Number.isSafeInteger(total)||total<0)throw Error('Invalid cloud record count.');
    if(total===0&&offset===0&&page.data.length===0)return [];
    if(Number(range[1])!==offset||Number(range[2])!==offset+page.data.length-1||!page.data.length||offset+page.data.length>total){
      throw Error('Cloud returned an incomplete page. Your saved copy was kept.');
    }
    for(const row of page.data){
      if(!safeUuid(row?.id)||seen.has(row.id))throw Error('Cloud returned duplicate or invalid records. Please sync again.');
      seen.add(row.id);rows.push(row);
    }
  }while(rows.length<total);
  return rows;
}
function updateSyncIndicator(){
  const node=document.querySelector('.sync-chip');
  if(node)node.innerHTML=`<span class="sync-dot ${syncStatus==='synced'&&!ops.length?'connected':syncStatus==='pending'?'pending':''}"></span>${esc(syncLabel())}`;
}
// ---- Settings merge ----
// Settings are one record holding bills, budget, Pay Later providers, categories and
// more. Each queued settings change keeps the version it started from (op.base), so
// only what really changed here is applied on top of what other devices saved.
const isMap=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function sameValue(a,b){
  if(a===b)return true;
  if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((x,i)=>sameValue(x,b[i]));
  if(isMap(a)&&isMap(b))return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>sameValue(a[k],b[k]));
  return false;
}
function merge3(base,mine,theirs){
  if(sameValue(mine,base))return theirs;
  if(sameValue(theirs,base)||sameValue(mine,theirs))return mine;
  if(isMap(mine)&&isMap(theirs)){
    const from=isMap(base)?base:{},out={};
    for(const k of new Set([...Object.keys(theirs),...Object.keys(mine)])){const v=merge3(from[k],mine[k],theirs[k]);if(v!==undefined)out[k]=v;}
    return out;
  }
  if(Array.isArray(mine)&&Array.isArray(theirs)){
    // Bills match by id, providers by name, plain values (dates, labels) by themselves.
    const key=x=>isMap(x)?String(x.id??x.name??JSON.stringify(x)):typeof x+':'+x,index=list=>new Map((Array.isArray(list)?list:[]).map(x=>[key(x),x]));
    const b=index(base),m=index(mine),t=index(theirs);
    return [...new Set([...t.keys(),...m.keys()])].map(k=>merge3(b.get(k),m.get(k),t.get(k))).filter(x=>x!==undefined);
  }
  return mine;
}
async function saveSettingsOp(op,owner,isCurrent){
  for(let attempt=0;attempt<4;attempt++){
    const rows=await cloudFetch('/rest/v1/finance_records?select=id,payload,updated_at&kind=eq.settings&order=id.asc');
    if(!isCurrent())return;
    if(!Array.isArray(rows))throw Error('Unexpected cloud response. Your changes are kept and will be retried.');
    const target=rows[rows.length-1];
    if(!target){
      await cloudFetch('/rest/v1/finance_records?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
        body:JSON.stringify([{id:op.record.id,user_id:owner,kind:'settings',payload:op.record}])});
      return;
    }
    const theirs=Object.assign({},...rows.map(r=>r.payload));
    const payload={...(op.base&&!op.replace?merge3(op.base,op.record,theirs):op.record),id:target.id};
    // Only write if nobody saved in between; otherwise read again and redo the merge.
    const saved=await cloudFetch('/rest/v1/finance_records?id=eq.'+encodeURIComponent(target.id)+(target.updated_at?'&updated_at=eq.'+encodeURIComponent(target.updated_at):'')+'&select=id',
      {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload})});
    if(!isCurrent()||(Array.isArray(saved)&&saved.length))return;
  }
  throw Error('Settings are being changed on another device. Your change is kept and will be retried.');
}
// All callers for one identity share a sync operation. A local revision is
// checked even after the queue drains: an older GET must never replace edits.
function pullCloud(first=false){
  if(!auth?.access_token||!cloudReady())return Promise.resolve(false);
  if(syncTask?.epoch===accountEpoch)return syncTask.promise;
  const task={epoch:accountEpoch,owner:auth.user.id,promise:null};
  const isCurrent=()=>accountEpoch===task.epoch&&auth?.user?.id===task.owner;
  syncTask=task;
  task.promise=(async()=>{
    try{
      while(isCurrent()){
        if(ops.length&&!(await flushQueue()))return false;
        if(!isCurrent())return false;
        const revision=localRevision;
        const rows=await fetchCloudRecords(isCurrent);
        if(!isCurrent()||rows===null)return false;
        if(revision!==localRevision||ops.length)continue;
        data=rowsAsData(rows);persist();
        lastCloudPull=Date.now();syncStatus='synced';syncError='';booting=false;render();
        void loadCaptures();
        // Bill reminders and automatic bill payments need complete, fresh data.
        setTimeout(runBillChecks,0);
        return true;
      }
      return false;
    }catch(err){
      if(!isCurrent())return false;
      syncStatus='error';syncError=err.message||'Could not load your cloud records.';
      booting=false;render();
      if(first)toast(syncError);
      return false;
    }finally{
      if(syncTask===task)syncTask=null;
    }
  })();
  return task.promise;
}
function flushQueue(){
  if(!auth?.access_token||!cloudReady())return Promise.resolve(false);
  if(flushTask?.epoch===accountEpoch)return flushTask.promise;
  const task={epoch:accountEpoch,owner:auth.user.id,promise:null};
  const isCurrent=()=>accountEpoch===task.epoch&&auth?.user?.id===task.owner;
  flushTask=task;
  task.promise=(async()=>{
    try{
      while(ops.length&&isCurrent()){
        const op=ops[0];
        if(op.user_id!==task.owner)throw Error('An entry belongs to a different account. Sync stopped to protect your data.');
        if(op.action==='delete'){
          await cloudFetch('/rest/v1/finance_records?id=eq.'+encodeURIComponent(op.id),{method:'DELETE'});
        }else if(op.kind==='settings'){
          await saveSettingsOp(op,task.owner,isCurrent);
        }else{
          await cloudFetch('/rest/v1/finance_records?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},
            body:JSON.stringify([{id:op.record.id,user_id:task.owner,kind:op.kind,payload:op.record}])});
        }
        if(!isCurrent())return false;
        if(ops[0]===op){ops.shift();storeQueue();}
      }
      if(!isCurrent())return false;
      // Writes are acknowledged; the following complete read verifies the view.
      syncStatus='pending';syncError='';
      return ops.length===0;
    }catch(err){
      if(isCurrent()){
        syncStatus='error';syncError=err.message||'Could not save your changes.';
        booting=false;render();
      }
      return false;
    }finally{
      if(flushTask===task){flushTask=null;updateSyncIndicator();}
    }
  })();
  return task.promise;
}
function closeRealtime(){if(socket){socket.onclose=null;socket.close();socket=null;}if(wsHeartbeat)clearInterval(wsHeartbeat);wsHeartbeat=null;if(pollHandle)clearInterval(pollHandle);pollHandle=null;}
function startRealtime(){closeRealtime();resumePending=false;if(!auth?.access_token||!cloudReady())return;
  // Database-change notifications where the project enables Supabase Realtime.
  try{const wsUrl=cloudUrl().replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(config.key)+'&vsn=1.0.0';socket=new WebSocket(wsUrl);let ref=1;
    socket.onopen=()=>{const topic='realtime:finance_records:'+auth.user.id;socket.send(JSON.stringify({topic,event:'phx_join',payload:{config:{broadcast:{self:false},postgres_changes:[{event:'*',schema:'public',table:'finance_records',filter:'user_id=eq.'+auth.user.id}]},access_token:auth.access_token},ref:String(ref++)}));wsHeartbeat=setInterval(()=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:String(ref++)}));},25000);};
    socket.onmessage=event=>{try{const message=JSON.parse(event.data);if(message.event==='postgres_changes')void pullCloud(false);}catch{}};
    socket.onerror=()=>{};socket.onclose=()=>{if(wsHeartbeat)clearInterval(wsHeartbeat);};
  }catch{}
  // Polling fallback, for projects without Realtime publication or websocket access.
  startPolling();
}
function startPolling(){
  if(pollHandle)clearInterval(pollHandle);
  pollHandle=setInterval(()=>{if(!auth?.access_token||navigator.onLine===false)return;if(resumePending)void resumeCloud();else if(ops.length||!modalKind)void pullCloud(false);},12000);
}
// The saved session could not be checked yet (offline or a server problem).
let resumePending=false,resumeTask=null;
const hasSavedRecords=()=>KINDS.some(k=>data[k].length);
// Only a clear "no" from the server ends a session. No connection is not a "no".
const sessionRejected=err=>err?.sessionEnded===true||[400,401,403].includes(err?.status);
function resumeCloud(){
  if(resumeTask?.epoch===accountEpoch)return resumeTask.promise;
  const task={epoch:accountEpoch,promise:null};resumeTask=task;
  task.promise=resumeSession().finally(()=>{if(resumeTask===task)resumeTask=null;});
  return task.promise;
}
async function resumeSession(){
  if(!auth?.access_token||!cloudReady()){booting=false;render();return;}
  const epoch=accountEpoch, expectedId=auth.user.id;
  try{
    if(auth.expires_at<Date.now()/1000+100)await refreshAuth();
    const verified=await cloudFetch('/auth/v1/user');
    if(epoch!==accountEpoch||auth?.user?.id!==expectedId)return;
    if(verified.id!==expectedId)throw cloudError('Session identity mismatch.',0,{sessionEnded:true});
    await pullCloud(true);
    if(auth?.user?.id===expectedId&&epoch===accountEpoch)startRealtime();
  }catch(err){
    if(epoch!==accountEpoch||auth?.user?.id!==expectedId)return;
    const wasWaiting=resumePending&&!booting;
    syncStatus='error';booting=false;
    if(!sessionRejected(err)){
      // Keep the user signed in with the copy saved on this device, and try again later.
      resumePending=true;syncError="Can't reach the cloud right now. WealthFlow will keep trying.";
      startPolling();if(wasWaiting)updateSyncIndicator();else render();
      return;
    }
    resumePending=false;
    authMessage='Your session has ended. Please sign in again. Changes that were not synced are kept on this device.';
    // The account was deleted on another device: also clear the copy saved here.
    const gone=/sub claim in JWT does not exist|user_not_found/i.test(err?.message||'');
    if(gone)authMessage='This account has been deleted. Its data was removed from this device.';
    changeIdentity(null);if(gone)clearCurrentCache(expectedId);clearAuthStorage();render();
  }
}
