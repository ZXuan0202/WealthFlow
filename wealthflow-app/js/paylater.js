/* WealthFlow — Pay Later that works like Shopee SPayLater.
   A provider (SPayLater, Atome, Grab PayLater…) has one credit limit and one bill a month.
   Each purchase is split into monthly instalments; the monthly bill adds up every purchase's
   instalment due that month plus anything overdue. One bill payment is a single expense whose
   amount is split across the purchases (t.debtSplits = {debtId: amount}).
   Providers live in settings.payLaterProviders = [{name, limit, dueDay}]; purchases are `debts`
   records whose `merchant` is the provider name, so records from before V5.6 keep working.
   Plain browser scripts sharing one global scope, loaded in order by index.html. No build step. */
'use strict';
const PL_DUE_DAY=10;
const PL_MONTHS=[1,2,3,6,9,12,18,24];
const plDay=n=>Math.min(31,Math.max(1,parseInt(n,10)||PL_DUE_DAY));
function plSaved(){return Array.isArray(data.settings?.payLaterProviders)?data.settings.payLaterProviders.filter(p=>p&&typeof p.name==='string'&&p.name.trim()):[];}
// Saved providers first, then any provider name only found on purchases (older data).
function plProviderList(){
  const saved=plSaved().map(p=>({name:p.name,limit:Math.max(0,Number(p.limit)||0),dueDay:plDay(p.dueDay),saved:true}));
  const names=new Set(saved.map(p=>p.name));
  for(const d of data.debts){const name=d.merchant||'Pay Later';if(names.has(name))continue;names.add(name);
    const first=data.debts.find(x=>(x.merchant||'Pay Later')===name&&/^\d{4}-\d{2}-\d{2}$/.test(x.firstDueDate||''));
    saved.push({name,limit:0,dueDay:first?Number(first.firstDueDate.slice(8)):PL_DUE_DAY,saved:false});}
  return saved;
}
const plProvider=name=>plProviderList().find(p=>p.name===name);
const plPurchases=name=>data.debts.filter(d=>(d.merchant||'Pay Later')===name);
const plOwed=name=>round(plPurchases(name).reduce((s,d)=>s+owed(d),0));
const plBillDay=(p,month)=>addMonths(`${month}-${String(plDay(p.dueDay)).padStart(2,'0')}`,0);
// Bill month = the next due date on or after `day`; anything unpaid from earlier months rolls into it.
function plCurrentMonth(p,day=today()){const m=day.slice(0,7);return day<=plBillDay(p,m)?m:shiftMonth(m,1);}
// Unpaid amount of instalments scheduled on or before `day`.
function plDueBy(d,day){const scheduled=debtSchedule(d).filter(x=>x.day<=day).reduce((s,x)=>s+x.amount,0);return Math.max(0,round(scheduled-paidForDebt(d)));}
const plDueByMonth=(name,month)=>round(plPurchases(name).reduce((s,d)=>s+plDueBy(d,month+'-31'),0));
function plBill(p,day=today(),ahead=5){
  const month=plCurrentMonth(p,day),amount=plDueByMonth(p.name,month);
  const overdue=round(plPurchases(p.name).reduce((s,d)=>s+plDueBy(d,addDays(day,-1)),0));
  const upcoming=[];let before=amount;
  for(let k=1;k<=ahead;k++){const m=shiftMonth(month,k),cum=plDueByMonth(p.name,m);upcoming.push({month:m,day:plBillDay(p,m),amount:round(cum-before)});before=cum;}
  return {month,day:plBillDay(p,month),amount,overdue,upcoming,next:upcoming.find(x=>x.amount>0)||null};
}
// First instalment: the provider's due day in the month after the purchase.
function plFirstDue(name,purchaseDate){const p=plProvider(name)||{dueDay:PL_DUE_DAY};const day=/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate||'')?purchaseDate:today();return addMonths(`${day.slice(0,7)}-${String(plDay(p.dueDay)).padStart(2,'0')}`,1);}
// Split a bill payment: first what is due this bill (oldest purchase first), then early repayment.
function plAllocate(name,amount,month){
  const list=plPurchases(name).filter(d=>owed(d)>0).sort((a,b)=>(a.firstDueDate||'').localeCompare(b.firstDueDate||'')||String(a.id).localeCompare(String(b.id)));
  const splits={};let left=round(amount);
  const take=(d,max)=>{const v=round(Math.min(left,max));if(v>0){splits[d.id]=round((splits[d.id]||0)+v);left=round(left-v);}};
  for(const d of list)take(d,plDueBy(d,month+'-31'));
  for(const d of list)take(d,owed(d)-(splits[d.id]||0));
  if(left>0.001)throw Error(`That is more than you owe ${name} (${money(plOwed(name))}).`);
  return splits;
}
const plStatus=(bill,day=today())=>bill.overdue>0?['danger','Overdue']:!bill.amount?['neutral','Nothing due']:diffDays(bill.day,day)<=7?['warning','Due soon']:['','Upcoming'];

function renderDebts(){
  const providers=plProviderList(),bills=providers.map(p=>({p,bill:plBill(p)}));
  const owedTotal=totalDebt(),billTotal=round(bills.reduce((s,x)=>s+x.bill.amount,0));
  const limited=providers.filter(p=>p.limit>0),available=round(limited.reduce((s,p)=>s+Math.max(0,p.limit-plOwed(p.name)),0));
  const active=data.debts.filter(d=>owed(d)>0).length;
  const nextBill=bills.filter(x=>x.bill.amount>0).sort((a,b)=>a.bill.day.localeCompare(b.bill.day))[0];
  return `${heading('ONE BILL A MONTH','Pay Later','Like Shopee SPayLater: one credit limit, and one monthly bill that adds up every purchase.',button(icon('plus')+' Add provider','new-paylater-provider','btn-light')+button(icon('plus')+' Add purchase','new-debt','btn-primary'))}${banner()}
  <div class="grid-4">${metric('calendar','gold','Next Bills',money(billTotal),nextBill?'Next due '+prettyDay(nextBill.bill.day):'Nothing due')}${metric('credit-card','red','Total Owed',money(owedTotal),'Counted as a liability')}${metric('wallet','green','Credit Available',limited.length?money(available):'—',limited.length?'Across your credit limits':'Set a credit limit on a provider')}${metric('target','purple','Active Purchases',String(active),'Still being paid off')}</div>
  ${providers.length?providers.map(p=>plProviderCard(p,plBill(p))).join(''):`<div class="panel" style="margin-top:21px">${empty('🛍️','No Pay Later yet','Add your provider (for example Shopee SPayLater) with its credit limit, then add each purchase.','Add provider','new-paylater-provider')}</div>`}
  <div class="banner gold" style="margin-top:21px">${icon('info')}<span><strong>How this works:</strong> buying with Pay Later adds to what you owe but takes no money from your accounts. Paying the bill records one expense from the account you choose, which lowers what you owe. Check your provider's app for the official bill amount.</span></div>`;
}
function plProviderCard(p,bill){
  const used=plOwed(p.name),purchases=plPurchases(p.name).sort((a,b)=>(b.purchaseDate||b.firstDueDate||'').localeCompare(a.purchaseDate||a.firstDueDate||''));
  const usedPct=p.limit>0?Math.min(100,used/p.limit*100):0,[cls,label]=plStatus(bill),open=purchases.filter(d=>owed(d)>0),done=purchases.length-open.length;
  const limitRow=p.limit>0?`<div class="pl-limit"><div class="card-pair"><span>Available credit</span><strong>${money(Math.max(0,p.limit-used))} <small>of ${money(p.limit)}</small></strong></div><div class="progress ${usedPct>=90?'':'green'}"><span style="width:${usedPct}%"></span></div><div class="card-pair pl-small"><span>Used ${money(used)}</span><span>${Math.round(usedPct)}% used</span></div></div>`
    :`<div class="pl-limit"><div class="card-pair"><span>Owed</span><strong>${money(used)}</strong></div><button class="btn btn-sm btn-ghost" data-action="edit-paylater-provider" data-id="${esc(p.name)}">Set your credit limit</button></div>`;
  const upcoming=bill.upcoming.filter(x=>x.amount>0&&(bill.amount||x!==bill.next));
  return `<section class="panel pl-provider">
    <div class="panel-head"><div><h2 class="panel-title">${esc(p.name)}</h2><div class="panel-sub">Bill due on day ${plDay(p.dueDay)} of each month</div></div><div class="actions">${!purchases.length&&p.saved?`<button class="btn btn-icon" data-action="delete-paylater-provider" data-id="${esc(p.name)}" aria-label="Delete provider">${icon('trash','small-ico')}</button>`:''}<button class="btn btn-icon" data-action="edit-paylater-provider" data-id="${esc(p.name)}" aria-label="Edit provider">${icon('edit','small-ico')}</button></div></div>
    <div class="pl-top">
      <div class="pl-bill">${!bill.amount&&bill.next?`<span class="pl-paid">${icon('check','small-ico')} ${esc(monthLabel(bill.month))} bill paid</span><span class="pl-label">Next: ${esc(monthLabel(bill.next.month))} bill · due ${prettyDay(bill.next.day)}</span><strong class="pl-amount">${money(bill.next.amount)}</strong>`:`<span class="pl-label">${esc(monthLabel(bill.month))} bill · due ${prettyDay(bill.day)}</span><strong class="pl-amount">${money(bill.amount)}</strong>`}
        <div class="pl-bill-meta">${bill.amount||!bill.next?`<span class="mini-status ${cls}">${label}</span>`:''}${bill.overdue>0?`<span class="negative">Includes ${money(bill.overdue)} overdue</span>`:''}</div>
        <div class="actions">${used>0?`<button class="btn btn-primary" data-action="pay-paylater-bill" data-id="${esc(p.name)}">${bill.amount>0?'Pay bill':'Pay early'}</button>`:''}<button class="btn btn-light" data-action="new-debt" data-id="${esc(p.name)}">${icon('plus','small-ico')} Purchase</button></div></div>
      ${limitRow}
    </div>
    ${upcoming.length?`<div class="pl-upcoming"><span class="pl-label">Coming bills</span><div class="pl-months">${upcoming.map(x=>`<div><span>${esc(monthLabel(x.month,true))}</span><strong>${money(x.amount)}</strong></div>`).join('')}</div></div>`:''}
    <div class="pl-list-head"><span class="pl-label">Purchases · ${open.length} active${done?` · ${done} paid off`:''}</span></div>
    ${purchases.length?`<div class="pl-list">${purchases.map(plPurchaseRow).join('')}</div>`:`<p class="mini-empty">No purchases yet. Add one with the Purchase button.</p>`}
  </section>`;
}
function plPurchaseRow(d){
  const remain=owed(d),sched=debtSchedule(d),paid=paidForDebt(d),n=sched.length;let count=0,cum=0;for(const x of sched){cum=round(cum+x.amount);if(cum<=paid+.001)count++;}
  const next=nextDue(d),late=remain>0&&next.day<today();
  return `<div class="pl-item ${remain?'':'paid'}"><div class="pl-item-main"><strong>${esc(d.description||'Purchase')}</strong><span>${d.purchaseDate?'Bought '+prettyDay(d.purchaseDate)+' · ':''}${money(sched[0]?.amount||0)} × ${n} month${n>1?'s':''} · ${count} of ${n} paid</span></div>
    <div class="pl-item-side"><strong>${remain?money(remain):'Paid off'}</strong><span class="${late?'negative':''}">${remain?(late?'Overdue since ':'Next ')+prettyDay(next.day):'of '+money(d.total)}</span></div>
    <div class="actions">${remain?`<button class="btn btn-sm btn-light" data-action="pay-debt" data-id="${d.id}" title="Pay only this purchase">Pay this</button>`:''}<button class="btn btn-icon" data-action="edit-debt" data-id="${d.id}" aria-label="Edit">${icon('edit','small-ico')}</button><button class="btn btn-icon" data-action="delete-debt" data-id="${d.id}" aria-label="Delete">${icon('trash','small-ico')}</button></div></div>`;
}
// Overview panel: this month's bill for each provider.
function plOverviewPanel(){
  // Show this month's bill, or the next one once this month's is paid.
  const rows=plProviderList().map(p=>{const bill=plBill(p);return {p,bill,show:bill.amount>0?bill:bill.next};}).filter(x=>x.show).sort((a,b)=>a.show.day.localeCompare(b.show.day));
  const body=rows.length?rows.map(({p,bill,show})=>{const [cls,label]=show===bill?plStatus(bill):['neutral',monthLabel(bill.month,true)+' paid'];return `<div class="account-small"><div class="account-badge" style="background:#fff0e5">🛍️</div><div class="account-small-info"><strong>${esc(p.name)}</strong><span>${esc(monthLabel(show.month,true))} bill · due ${prettyDay(show.day)}</span></div><strong class="account-small-amount">${money(show.amount)}</strong><span class="mini-status ${cls}">${esc(label)}</span></div>`;}).join('')
    :empty('🎉','No Pay Later bill due',data.debts.some(d=>owed(d)>0)?'Nothing is due on your next bill.':'You have no Pay Later debt recorded.','Add purchase','new-debt');
  return `<section class="panel"><div class="panel-head"><div><h2 class="panel-title">Pay Later Bills</h2><div class="panel-sub">Your next monthly bill</div></div><button class="panel-link" data-nav="debts">Manage ${icon('chevron-right','small-ico')}</button></div>${body}</section>`;
}

/* ---------- Forms ---------- */
function plMonthOptions(current){const list=[...new Set([...PL_MONTHS,Number(current)||3])].sort((a,b)=>a-b);return list.map(n=>[String(n),n===1?'1 month (pay next month)':`${n} months`]);}
function plPurchaseModal(d,preset){
  const providers=plProviderList(),current=d.merchant||preset||providers[0]?.name||'Shopee SPayLater';
  const options=[...providers.map(p=>[p.name,p.name]),...(providers.some(p=>p.name===current)?[]:[[current,current]]),['__new__','+ Add a new provider']];
  const purchaseDate=d.purchaseDate||today(),first=d.firstDueDate||plFirstDue(current,purchaseDate);
  return {title:d.id?'Edit purchase':'Add Pay Later purchase',subtitle:'Buying with Pay Later adds to what you owe. It does not take money from your accounts.',
    content:`<form id="entry-form">${select('Provider','merchant',options,current)}<div id="pl-new-provider" class="form-grid" style="display:none">${field('New provider name','newProvider','text','','maxlength="70" placeholder="e.g. Atome, Grab PayLater"')}${field('Credit limit (RM, optional)','newLimit','number','','min="0" step="0.01"')}</div>
    ${field('What did you buy?','description','text',d.description||'','maxlength="100" placeholder="e.g. Earphones"')}
    <div class="form-grid">${field('Purchase date','purchaseDate','date',purchaseDate,'required')}${field('Total to repay (RM, incl. fees)','total','number',d.total??'','required min="0.01" step="0.01"')}${select('Split into','installments',plMonthOptions(d.installments),String(d.installments||3))}${field('First payment due','firstDueDate','date',first,'required')}${field('Already paid before tracking (RM)','paidBefore','number',d.paidBefore??0,'min="0" step="0.01"')}</div>
    <div class="note-box" id="pl-purchase-hint">${plHintText(current,d)}</div>${footer()}</form>`};
}
function plHintText(name,d,values=null){
  const v=values||{total:d.total,installments:d.installments||3,firstDueDate:d.firstDueDate||'',newLimit:''};
  const total=Number(v.total)||0,n=Math.max(1,parseInt(v.installments,10)||1),p=plProvider(name);
  const per=total?money(Math.floor(total/n*100)/100):'—';
  let text=`About <strong>${per}</strong> a month for ${n} month${n>1?'s':''}${/^\d{4}-\d{2}-\d{2}$/.test(v.firstDueDate||'')?`, first on your <strong>${esc(monthLabel(v.firstDueDate.slice(0,7)))}</strong> bill`:''}. Use the total shown in your provider's app (price plus any fee).`;
  const limit=name==='__new__'?Number(v.newLimit)||0:p?.limit||0;
  if(limit>0){const usedBefore=name==='__new__'?0:round(plOwed(name)-(d.id?owed(d):0)),left=round(limit-usedBefore-total);text+=`<br>Credit left after this: <strong class="${left<0?'negative':''}">${money(left)}</strong> of ${money(limit)}.`;}
  return text;
}
// Keeps the purchase form's helper text and first due date in step as the user types.
function plRefreshPurchaseForm(changedId){
  const f=document.getElementById('entry-form');if(!f||modalKind!=='debt')return;
  const name=f.elements.merchant.value,wrap=document.getElementById('pl-new-provider');if(wrap)wrap.style.display=name==='__new__'?'grid':'none';
  if(changedId==='field-merchant'||changedId==='field-purchaseDate')f.elements.firstDueDate.value=plFirstDue(name,f.elements.purchaseDate.value);
  const hint=document.getElementById('pl-purchase-hint');if(hint)hint.innerHTML=plHintText(name,byId('debts',editingId)||{},Object.fromEntries(new FormData(f)));
}
function plPurchaseChanges(values,existing,id){
  const changes=[];let name=String(values.merchant||'').trim();
  if(name==='__new__'){
    name=String(values.newProvider||'').trim();if(!name)throw Error('Enter the new provider name.');
    const same=plProviderList().find(p=>p.name.toLowerCase()===name.toLowerCase());
    if(same)name=same.name;else changes.push({kind:'settings',record:{...data.settings,payLaterProviders:[...plSaved(),{name,limit:safeNumber(values.newLimit||0,'Credit limit'),dueDay:PL_DUE_DAY}]}});
  }
  if(!name)throw Error('Choose a provider.');
  const total=requirePositive(values.total,'Total to repay'),paidBefore=safeNumber(values.paidBefore||0,'Already paid'),installments=parseInt(values.installments,10);
  if(!installments||installments<1||installments>120)throw Error('Split into 1 to 120 months.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(values.purchaseDate||''))throw Error('Enter the purchase date.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(values.firstDueDate||''))throw Error('Enter the first payment due date.');
  const record={...existing,id,merchant:name,description:String(values.description||'').trim().slice(0,100),total,paidBefore,installments,purchaseDate:values.purchaseDate,firstDueDate:values.firstDueDate};
  const already=existing?round(paidForDebt(existing)-(Number(existing.paidBefore)||0)):0;
  if(already+paidBefore>total+.001)throw Error('Paid amount cannot be more than the total.');
  const p=plProvider(name);
  if(p?.limit>0){const after=round(plOwed(name)-(existing?owed(existing):0)+Math.max(0,total-paidBefore-already));if(after>p.limit+.001&&!confirm(`This takes ${name} to ${money(after)}, over its ${money(p.limit)} credit limit. Save anyway?`))return null;}
  changes.push({kind:'debts',record});
  return changes;
}
function plProviderModal(name){
  const p=name?plProvider(name):null;
  return {title:p?'Edit provider':'Add Pay Later provider',subtitle:'One credit limit and one bill a month, like Shopee SPayLater.',
    content:`<form id="entry-form">${field('Provider name','name','text',p?.name||(plProviderList().length?'':'Shopee SPayLater'),'required maxlength="70" placeholder="e.g. Shopee SPayLater"')}<div class="form-grid">${field('Credit limit (RM)','limit','number',p?.limit||'','min="0" step="0.01" placeholder="e.g. 2000"')}${field('Bill due day of the month','dueDay','number',p?plDay(p.dueDay):PL_DUE_DAY,'required min="1" max="31" step="1"')}</div><div class="note-box">Find both in your provider's app. For Shopee: Me → SPayLater shows your limit, and the bill shows its due date. Changing the due day only changes the date for purchases you add after this.</div>${footer()}</form>`};
}
function savePlProvider(values){
  const old=editingId?plProvider(editingId):null,name=String(values.name||'').trim();
  if(!name)throw Error('Enter the provider name.');
  const limit=safeNumber(values.limit||0,'Credit limit'),dueDay=parseInt(values.dueDay,10);
  if(!(dueDay>=1&&dueDay<=31))throw Error('The due day must be between 1 and 31.');
  if((!old||old.name!==name)&&plProviderList().some(p=>p.name.toLowerCase()===name.toLowerCase()&&p.name!==old?.name))throw Error('You already have a provider with this name.');
  const list=plSaved().filter(p=>p.name!==old?.name);list.push({name,limit,dueDay});
  const changes=[{kind:'settings',record:{...data.settings,payLaterProviders:list}}];
  if(old&&old.name!==name)for(const d of plPurchases(old.name))changes.push({kind:'debts',record:{...d,merchant:name}});
  mutate(changes);closeModal();toast(old?'Provider updated.':'Provider added. Now add your purchases.');
}
function deletePlProvider(name){
  if(plPurchases(name).length)return toast('Delete this provider\'s purchases first.');
  if(!confirm(`Delete ${name}?`))return;
  mutate([{kind:'settings',record:{...data.settings,payLaterProviders:plSaved().filter(p=>p.name!==name)}}]);toast('Provider deleted.');
}
function plBillModal(name){
  const p=plProvider(name);if(!p)return null;const bill=plBill(p),total=plOwed(name),early=!bill.amount&&bill.next,target=early?bill.next:bill;
  const amount=bill.amount>0?bill.amount:early?bill.next.amount:total;
  return {title:bill.amount>0?`Pay ${esc(name)} bill`:`Pay ${esc(name)} early`,subtitle:`${esc(monthLabel(target.month))} bill · due ${prettyDay(target.day)} · ${money(total)} owed in total`,
    content:`<form id="entry-form"><input type="hidden" name="provider" value="${esc(name)}"><input type="hidden" name="billMonth" value="${esc(target.month)}"><div class="reconcile-current"><span>${esc(monthLabel(target.month))} bill</span><strong>${money(amount)}</strong></div>${bill.overdue>0?`<p class="usable-warning">${icon('info','small-ico')} Includes ${money(bill.overdue)} overdue.</p>`:''}<div class="form-grid">${field('Amount paid (RM)','amount','number',amount,`required min="0.01" max="${total}" step="0.01"`)}${selectorAccounts('Paid from account','accountId',data.accounts.find(a=>a.type==='ewallet')?.id||data.accounts.find(a=>a.type==='bank')?.id||data.accounts[0]?.id,false,a=>a.type!=='investment')}${field('Payment date & time (MYT)','occurredAt','datetime-local',mytInput(),'required')}</div><div class="note-box">Saving records <strong>one expense</strong> from the chosen account. WealthFlow splits it across your purchases: first what is due on this bill, oldest first; anything extra pays off purchases early.</div>${footer()}</form>`};
}
function savePlBill(values){
  const name=values.provider,p=plProvider(name);if(!p)throw Error('This provider no longer exists.');
  if(!byId('accounts',values.accountId))throw Error('Choose the account you paid from.');
  const amount=requirePositive(values.amount),splits=plAllocate(name,amount,/^\d{4}-\d{2}$/.test(values.billMonth||'')?values.billMonth:plCurrentMonth(p));
  const tx={id:uid(),type:'expense',amount,accountId:values.accountId,toAccountId:null,category:'Debt repayment',note:`Pay Later bill: ${name}`.slice(0,140),occurredAt:toIso(values.occurredAt),debtId:null,debtSplits:splits,payLaterProvider:name};
  if(!confirmNotRecorded(tx))return;
  mutate([{kind:'transactions',record:tx}]);closeModal();toast(`Paid ${money(amount)} to ${name}. ${plOwed(name)>0?money(plOwed(name))+' left to pay.':'All paid off!'}`);
}
