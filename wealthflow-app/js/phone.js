/* WealthFlow — phone auto-log review inbox (V5.3+).
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
// ---- Phone auto-log (V5.3 Beta) ----
// An Android automation app posts bank / e-wallet notifications to the
// capture_phone_message RPC (see phone-capture.sql). They wait in capture_inbox
// until the user adds or dismisses them here; nothing is counted automatically.
const Capture=window.WealthFlowCapture||null;
const CAPTURE_FIELDS='id,source,message,received_at';
function phoneSettings(){const p=data.settings.phoneCapture;return{accounts:{...(p&&typeof p.accounts==='object'?p.accounts:{})},categories:{...(p&&typeof p.categories==='object'?p.categories:{})}};}
const captureSourceKey=c=>String(c.source||Capture?.sourceLabel(c.message)||'phone').toLowerCase().slice(0,60);
function captureHandled(id){return data.transactions.some(t=>t.captureId===id||(Array.isArray(t.captureIds)&&t.captureIds.includes(id)));}
function accountForLabel(label,except=''){
  label=String(label||'').toLowerCase();if(!label)return '';
  const aliases={maybank:/maybank|\bmae\b|m2u/i,tng:/tng|touch ?'?n ?go/i,grab:/grab/i}[label];
  const hit=data.accounts.find(a=>a.id!==except&&a.type!=='investment'&&(aliases?aliases.test(a.name):a.name.toLowerCase().includes(label)));
  return hit?hit.id:'';
}
function guessCaptureAccount(c,parsed){
  const remembered=phoneSettings().accounts[captureSourceKey(c)];
  if(remembered&&byId('accounts',remembered))return remembered;
  return accountForLabel(parsed.sourceLabel);
}
// A single notification such as "Reload RM50 from Maybank" (in TNG) or "Transfer RM50
// to TNG eWallet" (in MAE) names another of the user's own accounts.
function ownAccountCounterpart(c,parsed,accountId){
  if(!Capture||!accountId||!Capture.looksLikeTransfer(c.message))return '';
  return accountForLabel(Capture.sourceLabel(parsed.party),accountId)||'';
}
function captureSuggestion(c){
  const parsed=Capture?Capture.parseCapture(c):{amount:null,type:'expense',party:'',category:'Other',sourceLabel:'',confident:false,note:c.source||'Phone notification'};
  const draft=captureDrafts[c.id]||{};
  const type=draft.type||parsed.type;
  const learned=phoneSettings().categories[(type==='income'?'in:':'out:')+(Capture?Capture.partyKey(parsed.party):'')];
  const cats=type==='income'?earningCategories():spendingCategories().filter(x=>x!=='Debt repayment');
  let category=draft.category||(parsed.party&&learned)||parsed.category;if(!cats.includes(category))category=cats.includes('Other')?'Other':cats[0];
  const accountId=draft.accountId??guessCaptureAccount(c,parsed);
  const amount=draft.amount??(parsed.amount==null?'':String(parsed.amount));
  // Suggest a transfer when the text names another of the user's own accounts.
  const other=draft.type?'':ownAccountCounterpart(c,parsed,accountId);
  if(type==='transfer'||other){
    const toAccountId=draft.toAccountId??other;
    // Money in: the named account is where it came from.
    const [from,to]=!draft.type&&parsed.type==='income'?[toAccountId,accountId]:[accountId,toAccountId];
    return{parsed,type:'transfer',category:'Transfer',cats:[],accountId:from,toAccountId:to,amount,note:draft.note??transferNote(from,to),ready:parsed.confident&&!!from&&!!to&&from!==to&&Number(amount)>0};
  }
  return{parsed,type,category,cats,accountId,amount,note:draft.note??parsed.note,ready:parsed.confident&&!!accountId&&Number(amount)>0};
}
function captureKeyFor(c,parsed){const account=guessCaptureAccount(c,parsed);return account?'acc:'+account:'src:'+String(parsed.sourceLabel||c.source||'').toLowerCase();}
function findCaptureDuplicates(list){
  if(!Capture?.findDuplicates)return{exact:[],similar:{}};
  return Capture.findDuplicates(list.map(c=>{const parsed=Capture.parseCapture(c);return{id:c.id,at:new Date(c.received_at).getTime(),message:c.message,amount:parsed.amount,type:parsed.type,party:parsed.party,sourceKey:captureKeyFor(c,parsed)};}));
}
// An entry in the ledger that already covers this phone item (bill, Pay Later or manual).
const captureRecorded=(c,s)=>recordedPayment({type:s.type,amount:s.amount,accountId:s.accountId,toAccountId:s.toAccountId||null,occurredAt:c.received_at},true);
const recordedNote=t=>`<div class="capture-repeat-note">${icon('info')}<span><strong>Already recorded?</strong> ${esc(t.note||t.category||'An entry')} for ${money(t.amount)} is in your transactions on ${formatDate(t.occurredAt)}. Dismiss this if it is the same payment, or it will count twice.</span></div>`;
const captureRepeatOf=c=>{const first=captureRepeats[c.id];return first&&captures.some(x=>x.id===first)?first:'';};
function transferNote(from,to){return from&&to?('Transfer: '+accName(from)+' → '+accName(to)).slice(0,140):'Transfer between my accounts';}
// Pairs of phone items that look like one transfer between the user's own accounts:
// money out of one app and the same amount into another, close together.
function captureTransferPairs(){
  if(!Capture?.findTransferPairs)return [];
  const items=captures.filter(c=>!captureUnpaired.has(c.id)&&!captureDrafts[c.id]?.type&&!captureRepeatOf(c)).map(c=>{
    const parsed=Capture.parseCapture(c);
    return{id:c.id,at:new Date(c.received_at).getTime(),amount:parsed.failed?null:parsed.amount,type:parsed.type,sourceKey:captureKeyFor(c,parsed)};
  });
  return Capture.findTransferPairs(items).map(p=>({out:captures.find(c=>c.id===p.outId),in:captures.find(c=>c.id===p.inId)}));
}
function pairSuggestion(pair){
  const po=Capture.parseCapture(pair.out),pi=Capture.parseCapture(pair.in);
  const draft=captureDrafts['pair:'+pair.out.id]||{};
  const accountId=draft.accountId??guessCaptureAccount(pair.out,po);
  const toAccountId=draft.toAccountId??guessCaptureAccount(pair.in,pi);
  const amount=draft.amount??String(po.amount);
  return{type:'transfer',accountId,toAccountId,amount,note:draft.note??transferNote(accountId,toAccountId),ready:po.confident&&pi.confident&&!!accountId&&!!toAccountId&&accountId!==toAccountId&&Number(amount)>0};
}
function phoneInboxNotice(){
  if(!captures.length)return '';
  return `<div class="banner phone-banner">${icon('sparkles')}<span><strong>${captures.length} phone ${captures.length===1?'transaction':'transactions'}</strong> waiting for you to check and add.</span><button class="btn btn-sm btn-ghost banner-right" data-nav="transactions">Review</button></div>`;
}
function captureRawHtml(c,label,warn){
  return `<div class="capture-raw"><div class="capture-meta">${label||c.source?`<span class="tag">${esc(c.source||label)}</span>`:''}<span class="muted">${formatDate(c.received_at,true)}</span>${warn||''}</div><p>${esc(c.message)}</p></div>`;
}
function captureFieldsHtml(key,s,withType=true){
  const k=esc(key),transfer=s.type==='transfer';
  const typeField=`<div class="form-row"><label class="form-label" for="cap-type-${k}">Type</label><select id="cap-type-${k}" name="type" class="form-input">${[['expense','− Money out'],['income','+ Money in'],['transfer','⇄ Transfer between my accounts']].map(([v,l])=>`<option value="${v}" ${s.type===v?'selected':''}>${l}</option>`).join('')}</select></div>`;
  const amountField=`<div class="form-row"><label class="form-label" for="cap-amount-${k}">Amount (RM)</label><input id="cap-amount-${k}" name="amount" class="form-input" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(s.amount)}"></div>`;
  const accountField=`<div class="form-row"><label class="form-label" for="cap-account-${k}">${transfer?'From account':'Account'}</label><select id="cap-account-${k}" name="accountId" class="form-input" required><option value="">Choose account</option>${accountOptions(s.accountId)}</select></div>`;
  const second=transfer?`<div class="form-row"><label class="form-label" for="cap-to-${k}">To account</label><select id="cap-to-${k}" name="toAccountId" class="form-input" required><option value="">Choose account</option>${accountOptions(s.toAccountId)}</select></div>`:`<div class="form-row"><label class="form-label" for="cap-category-${k}">Category</label><select id="cap-category-${k}" name="category" class="form-input">${s.cats.map(x=>`<option value="${esc(x)}" ${x===s.category?'selected':''}>${esc(x)}</option>`).join('')}</select></div>`;
  const noteField=`<div class="form-row capture-note"><label class="form-label" for="cap-note-${k}">Note</label><input id="cap-note-${k}" name="note" class="form-input" maxlength="140" value="${esc(s.note)}"></div>`;
  return `<div class="capture-fields">${withType?typeField:''}${amountField}${accountField}${second}${noteField}</div>`;
}
function phoneInbox(){
  if(!captures.length)return '';
  const pairs=captureTransferPairs(),paired=new Set(pairs.flatMap(p=>[p.out.id,p.in.id]));
  const rows=captures.filter(c=>!paired.has(c.id)).map(c=>{const s=captureSuggestion(c);return{c,s,already:captureRecorded(c,s)};});
  const pairRows=pairs.map(p=>{const s=pairSuggestion(p);return{p,s,already:captureRecorded(p.out,s)};});
  const ready=rows.filter(r=>r.s.ready&&!r.already&&!captureRepeatOf(r.c)).length+pairRows.filter(r=>r.s.ready&&!r.already).length;
  const pairHtml=pairRows.map(({p,s,already})=>{const lo=Capture.parseCapture(p.out),li=Capture.parseCapture(p.in);const key='pair-'+p.out.id;
    return `<form class="capture-form capture-transfer${already?' capture-repeat':''}" data-id="${esc(p.out.id)}" data-pair="${esc(p.in.id)}">${already?recordedNote(already):''}<div class="capture-pair-head">${icon('arrow-left-right')}<span><strong>Looks like a transfer between your own accounts.</strong> ${money(lo.amount)} left ${esc(p.out.source||lo.sourceLabel||'one app')} and arrived in ${esc(p.in.source||li.sourceLabel||'another')}. Adding it as one transfer keeps it out of your spending and income.</span></div><div class="capture-pair-raw">${captureRawHtml(p.out,lo.sourceLabel,'<span class="tag">Money out</span>')}${captureRawHtml(p.in,li.sourceLabel,'<span class="tag">Money in</span>')}</div>${captureFieldsHtml(key,{...s,cats:[]},false)}<div class="capture-actions"><button class="btn btn-primary btn-sm" type="submit">${icon('check')} ${already?'Add anyway':'Add as transfer'}</button>${already?button('Dismiss both','capture-dismiss','btn-light btn-sm',`data-id="${esc(p.out.id)}" data-pair="${esc(p.in.id)}"`):''}${button('Not a transfer','capture-unpair','btn-light btn-sm',`data-id="${esc(p.out.id)}" data-pair="${esc(p.in.id)}"`)}</div></form>`;}).join('');
  const rowHtml=rows.map(({c,s,already})=>{const repeat=captureRepeatOf(c),flagged=repeat||already;
    return `<form class="capture-form${flagged?' capture-repeat':''}" data-id="${esc(c.id)}">${repeat?`<div class="capture-repeat-note">${icon('info')}<span><strong>Possible repeat.</strong> This looks like the same payment as the item from ${formatDate(captures.find(x=>x.id===repeat).received_at,true)}. Dismiss it if your phone sent it twice, or add it if you really paid twice.</span></div>`:already?recordedNote(already):''}${captureRawHtml(c,s.parsed.sourceLabel,repeat?'<span class="tag warn">Possible repeat</span>':already?'<span class="tag warn">Already recorded?</span>':s.parsed.failed?'<span class="tag warn">May not have gone through</span>':s.ready?'':'<span class="tag warn">Check details</span>')}${captureFieldsHtml(c.id,s)}<div class="capture-actions">${flagged?button(repeat?'Dismiss repeat':'Dismiss','capture-dismiss','btn-primary btn-sm',`data-id="${esc(c.id)}"`)+`<button class="btn btn-light btn-sm" type="submit">${icon('check')} Add anyway</button>`:`<button class="btn btn-primary btn-sm" type="submit">${icon('check')} Add</button>${button('Dismiss','capture-dismiss','btn-light btn-sm',`data-id="${esc(c.id)}"`)}`}</div></form>`;}).join('');
  return `<section class="quick-entry phone-inbox" aria-label="Transactions from your phone"><div class="quick-heading"><div><div class="quick-kicker">📲 FROM YOUR PHONE</div><h2>${rows.length+pairRows.length} to review</h2><p>Check the amount, account and category, then add. Nothing counts until you press Add. Your choices of account and category are remembered for next time.</p></div>${ready>1?button(icon('check')+' Add all '+ready+' ready','capture-add-all','btn-primary btn-sm'):''}</div><div class="capture-list">${pairHtml}${rowHtml}</div></section>`;
}
async function loadCaptures(force=false){
  if(!Capture||!auth?.access_token||!cloudReady()||captureSupport===false||captureLoading)return;
  if(!force&&Date.now()-lastCaptureLoad<10000)return;
  const epoch=accountEpoch;captureLoading=true;
  try{
    const rows=await cloudFetch('/rest/v1/capture_inbox?select='+CAPTURE_FIELDS+'&order=received_at.asc&limit=100');
    if(epoch!==accountEpoch||!Array.isArray(rows))return;
    captureSupport=true;lastCaptureLoad=Date.now();
    const fresh=rows.filter(r=>safeUuid(r?.id)&&typeof r.message==='string');
    // Already added on another device: clear the leftover inbox copy.
    for(const r of fresh)if(captureHandled(r.id))void removeCapture(r.id,true);
    let next=fresh.filter(r=>!captureHandled(r.id));
    // The same notification sent twice: keep the first and clear the copies.
    const dupes=findCaptureDuplicates(next);
    for(const id of dupes.exact)void removeCapture(id,true);
    if(dupes.exact.length)next=next.filter(r=>!dupes.exact.includes(r.id));
    captureRepeats=dupes.similar;
    const changed=next.map(r=>r.id).join()!==captures.map(r=>r.id).join();
    captures=next;for(const id of Object.keys(captureDrafts))if(!next.some(r=>r.id===id.replace(/^pair:/,'')))delete captureDrafts[id];for(const id of [...captureUnpaired])if(!next.some(r=>r.id===id))captureUnpaired.delete(id);
    if(changed)render();
  }catch(err){
    if(epoch===accountEpoch&&/capture_inbox|PGRST20|does not exist|schema cache/i.test(err.message||''))captureSupport=false;
  }finally{captureLoading=false;}
}
async function removeCapture(id,quiet=false){
  try{await cloudFetch('/rest/v1/capture_inbox?id=eq.'+encodeURIComponent(id),{method:'DELETE'});}
  catch(err){if(!quiet)toast('Could not clear the phone item: '+(err.message||'try again.'));return false;}
  captures=captures.filter(c=>c.id!==id);delete captureDrafts[id];delete captureDrafts['pair:'+id];captureUnpaired.delete(id);return true;
}
function captureRecord(c,v,pairWith=null){
  if(v.type==='transfer'||pairWith){
    if(!byId('accounts',v.accountId)||!byId('accounts',v.toAccountId))throw Error('Choose both accounts for this transfer.');
    if(v.accountId===v.toAccountId)throw Error('Choose two different accounts for a transfer.');
    const amount=requirePositive(v.amount);
    const ids=pairWith?[c.id,pairWith.id]:[c.id];
    return{id:uid(),type:'transfer',amount,accountId:v.accountId,toAccountId:v.toAccountId,category:'Transfer',note:String(v.note||'').trim().slice(0,140),occurredAt:new Date(c.received_at).toISOString(),debtId:null,captureId:c.id,captureIds:ids,source:'phone'};
  }
  const type=v.type==='income'?'income':'expense';
  if(!byId('accounts',v.accountId))throw Error('Choose an account for this phone item.');
  const amount=requirePositive(v.amount);
  const cats=type==='income'?earningCategories():spendingCategories();
  const category=cats.includes(v.category)&&v.category!=='Debt repayment'?v.category:'Other';
  return{id:uid(),type,amount,accountId:v.accountId,toAccountId:null,category,note:String(v.note||'').trim().slice(0,140),occurredAt:new Date(c.received_at).toISOString(),debtId:null,captureId:c.id,source:'phone'};
}
function addCaptures(items){
  const learned=phoneSettings();let learnChanged=false;const changes=[];
  const remember=(c,accountId)=>{const key=captureSourceKey(c);if(learned.accounts[key]!==accountId){learned.accounts[key]=accountId;learnChanged=true;}};
  for(const {c,record,party,pair} of items){
    changes.push({kind:'transactions',record});
    if(pair){remember(c,record.accountId);remember(pair,record.toAccountId);continue;}
    if(record.type==='transfer')continue;
    remember(c,record.accountId);
    const pk=Capture?Capture.partyKey(party):'';if(pk){const k=(record.type==='income'?'in:':'out:')+pk;if(learned.categories[k]!==record.category){learned.categories[k]=record.category;learnChanged=true;}}
  }
  if(learnChanged){const cat=Object.entries(learned.categories);if(cat.length>300)learned.categories=Object.fromEntries(cat.slice(-300));changes.push({kind:'settings',record:{...data.settings,phoneCapture:learned}});}
  mutate(changes);
  const ids=new Set(items.flatMap(x=>x.pair?[x.c.id,x.pair.id]:[x.c.id]));captures=captures.filter(c=>!ids.has(c.id));
  for(const id of ids){delete captureDrafts[id];void removeCapture(id,true);}
  render();
}
function saveCapture(f){
  const c=captures.find(x=>x.id===f.dataset.id);if(!c)throw Error('This phone item was already handled.');
  const pair=f.dataset.pair?captures.find(x=>x.id===f.dataset.pair):null;
  if(f.dataset.pair&&!pair)throw Error('This phone item was already handled.');
  const record=captureRecord(c,Object.fromEntries(new FormData(f)),pair);
  if(isPossibleDuplicate(record)&&!confirm('A similar transaction was recorded within the last two minutes. Add anyway?'))return;
  // Cards already marked "Already recorded?" have an explicit Add anyway button.
  const already=f.classList.contains('capture-repeat')?null:recordedPayment(record,true);
  if(already&&!confirm(`${already.note||already.category} for ${money(already.amount)} is already in your transactions on ${formatDate(already.occurredAt)}. Add this as well?`))return;
  addCaptures([{c,record,pair,party:pair?'':captureSuggestion(c).parsed.party}]);
  toast(record.type==='transfer'?'Transfer added from your phone.':'Added from your phone.');
}
async function handleCaptureAction(action,id,target){
  if(action==='capture-unpair'){captureUnpaired.add(id);const other=target?.closest?.('[data-pair]')?.dataset.pair;if(other)captureUnpaired.add(other);delete captureDrafts['pair:'+id];render();return;}
  if(action==='capture-dismiss'){const other=target?.closest?.('[data-action]')?.dataset.pair;if(await removeCapture(id)&&(!other||await removeCapture(other))){toast('Phone item dismissed.');render();}return;}
  if(action==='capture-add-all'){
    const items=[];let skipped=0;
    const pairs=captureTransferPairs(),paired=new Set(pairs.flatMap(p=>[p.out.id,p.in.id]));
    for(const p of pairs){const s=pairSuggestion(p);if(!s.ready)continue;const record=captureRecord(p.out,s,p.in);if(isPossibleDuplicate(record)||recordedPayment(record,true)){skipped++;continue;}items.push({c:p.out,pair:p.in,record,party:''});}
    let repeats=0;
    for(const c of captures){if(paired.has(c.id))continue;if(captureRepeatOf(c)){repeats++;continue;}const s=captureSuggestion(c);if(!s.ready)continue;const record=captureRecord(c,{type:s.type,amount:s.amount,accountId:s.accountId,toAccountId:s.toAccountId,category:s.category,note:s.note});if(isPossibleDuplicate(record)||recordedPayment(record,true)){skipped++;continue;}items.push({c,record,party:s.parsed.party});}
    if(!items.length)return toast(repeats||skipped?'Only possible repeats are left. Check each item.':'Nothing is ready to add. Check each item.');
    addCaptures(items);toast(`Added ${items.length} phone ${items.length===1?'item':'items'}.`+(skipped+repeats?` ${skipped+repeats} possible duplicate(s) left for you to check.`:''));return;
  }
  if(action==='capture-create-key'){
    if(captureKeyInfo?.active&&!confirm('Create a new phone link key? The old key stops working, so you will need to paste the new one into MacroDroid.'))return;
    const key=await cloudFetch('/rest/v1/rpc/capture_key_create',{method:'POST',body:'{}'});
    if(typeof key!=='string'||!key.startsWith('wfk_'))throw Error('Could not create a key. Has phone-capture.sql been run in Supabase?');
    newCaptureKey=key;captureKeyInfo={active:true,created_at:new Date().toISOString(),last_used_at:null};captureSupport=true;render();
    document.getElementById('phone-autolog')?.scrollIntoView({block:'start'});return;
  }
  if(action==='capture-revoke'){
    if(!confirm('Turn off phone auto-log? The current key stops working immediately. Items already waiting stay until you review them.'))return;
    await cloudFetch('/rest/v1/rpc/capture_key_revoke',{method:'POST',body:'{}'});newCaptureKey='';captureKeyInfo={active:false};render();toast('Phone auto-log turned off.');return;
  }
  if(action==='capture-hide-key'){newCaptureKey='';render();return;}
  if(action==='capture-copy'){
    const text=target.closest('[data-copy]')?.dataset.copy||'';
    try{await navigator.clipboard.writeText(text);toast('Copied.');}catch{toast('Copy failed. Press and hold the text to copy it.');}
    return;
  }
}
async function loadCaptureKey(){
  if(!auth?.access_token||!cloudReady()||captureKeyLoading)return;
  const epoch=accountEpoch;captureKeyLoading=true;
  try{const info=await cloudFetch('/rest/v1/rpc/capture_key_status',{method:'POST',body:'{}'});if(epoch!==accountEpoch)return;captureKeyInfo=info&&typeof info==='object'?info:{active:false};captureSupport=true;}
  catch(err){if(epoch!==accountEpoch)return;captureKeyInfo={active:false,error:true};if(/capture_key_status|PGRST20|does not exist|schema cache/i.test(err.message||''))captureSupport=false;}
  finally{captureKeyLoading=false;}
  if(view==='settings')render();
}
function copyRow(label,value,secret=false){return `<div class="copy-row"><div><span class="form-label">${label}</span><code class="${secret?'secret':''}">${esc(value)}</code></div>${button('Copy','capture-copy','btn-light btn-sm',`data-copy="${esc(value)}"`)}</div>`;}
function phoneSettingsBlock(){
  if(!auth?.access_token||!cloudReady())return '';
  const info=captureKeyInfo;
  let body;
  if(captureSupport===false)body=`<div class="banner gold">${icon('info')}<span><strong>One-time setup needed:</strong> run <code>phone-capture.sql</code> in your Supabase SQL Editor, then reload this page. Steps are in PHONE-AUTOLOG-SETUP.md.</span></div>`;
  else if(newCaptureKey)body=`<div class="note-box"><strong>Your phone link key is shown only once.</strong> Copy these into MacroDroid now (see PHONE-AUTOLOG-SETUP.md). Anyone with this key can add items to your review list, but cannot read or change your records.</div><div class="copy-block">${copyRow('Web address (POST)',cloudUrl()+'/rest/v1/rpc/capture_phone_message')}${copyRow('Header: apikey',config.key)}${copyRow('Header: X-WealthFlow-Key',newCaptureKey,true)}${copyRow('Header: Content-Type','text/plain')}</div><div class="settings-actions">${button(icon('check')+' Done, hide key','capture-hide-key','btn-primary')}</div>`;
  else if(!info)body=`<p class="hint">Checking phone link…</p>`;
  else if(info.active)body=`<div class="sync-account"><div><strong>Phone link is on</strong><span>Key created ${formatDate(info.created_at,true)} · ${info.last_used_at?'last message '+formatDate(info.last_used_at,true):'no messages yet'}</span></div><span class="mini-status">On</span></div><div class="settings-actions">${button(icon('refresh')+' Create new key','capture-create-key','btn-ghost')}${button('Turn off','capture-revoke','btn-light')}</div>`;
  else body=`<div class="settings-actions">${button(icon('plus')+' Create phone link key','capture-create-key','btn-primary')}</div>`;
  return `<section class="setting-block setting-wide" id="phone-autolog"><h3>${icon('sparkles')} Auto-log from your phone</h3><p>Let an Android automation app (such as MacroDroid) send your bank and e-wallet payment notifications here. They wait in a review list on the Transactions page, and nothing is added until you confirm.</p>${body}<div class="note-box" style="margin-top:15px">Only messages that contain an RM amount are kept. Messages that look like one-time passwords, TAC or security codes are always dropped. Each item is deleted from the cloud inbox as soon as you add or dismiss it.</div></section>`;
}
const settingsBeforePhone=renderSettings;
renderSettings=function(){const html=settingsBeforePhone();return html.replace('<section class="setting-block"><h3>Monthly spending budget</h3>',phoneSettingsBlock()+'<section class="setting-block"><h3>Monthly spending budget</h3>');};
// Keep typing focus in a phone item when background sync re-renders the page.
const renderBeforePhone=render;
render=function(){
  const active=document.activeElement,keep=active?.closest?.('.capture-form')&&active.id?{id:active.id,start:active.selectionStart,end:active.selectionEnd}:null;
  renderBeforePhone();
  if(keep){const el=document.getElementById(keep.id);if(el){el.focus();try{if(keep.start!=null)el.setSelectionRange(keep.start,keep.end);}catch{}}}
  if(auth?.access_token&&view==='settings'&&!captureKeyInfo&&!captureKeyLoading)void loadCaptureKey();
};
function rememberCaptureDraft(e){
  const f=e.target.closest?.('.capture-form');if(!f)return;
  const id=(f.dataset.pair?'pair:':'')+f.dataset.id,v=Object.fromEntries(new FormData(f));
  if(e.target.name==='type'&&e.type==='change'){delete v.category;delete v.toAccountId;if(v.type==='transfer'||/^Transfer( between|:)/.test(v.note||''))delete v.note;captureDrafts[id]=v;render();return;}
  captureDrafts[id]=v;
}
document.addEventListener('input',rememberCaptureDraft);
document.addEventListener('change',rememberCaptureDraft);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void loadCaptures(true);});
