/* WealthFlow — button, form and keyboard handlers for the whole app.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
async function handleAction(action,id,target){
  if(!auth?.access_token&&!['auth-tab','forgot-password','open-auth','close-modal','edit-cloud','dismiss-backdrop'].includes(action))return;
  if(action.startsWith('capture-')){await handleCaptureAction(action,id,target);return;}
  if(action==='close-modal'){closeModal();return;}
  if(action==='dismiss-backdrop'){if(target.classList.contains('modal-backdrop'))closeModal();return;}
  if(action==='new-transaction'){openModal('transaction');return;}
  if(action==='month-step'){stepMonth(target.closest('[data-action]')?.dataset.delta);return;}
  if(action==='month-pick'){setViewMonth(id);return;}
  if(action==='month-transactions'){txMonth=viewMonth;navTo('transactions');return;}
  if(action==='bill-notify-on'){await enableBillNotify();return;}
  if(action==='bill-notify-off'){disableBillNotify();return;}
  if(action==='match-balance'){openModal('reconcile',id);return;}
  if(action==='account-history'){txAccount=id;txMonth='all';view='transactions';txFilter='all';txSearch='';render();window.scrollTo({top:0,behavior:'instant'});return;}
  if(action==='repeat-transaction'){const t=byId('transactions',id);if(!t||t.type==='adjustment')return;openModal('transaction',null,{type:t.type,amount:t.amount,accountId:t.accountId,toAccountId:t.toAccountId,category:t.category,note:t.note,occurredAt:new Date().toISOString(),debtId:null});return;}
  if(action==='new-transfer'){openModal('transaction',null,{type:'transfer'});return;}
  if(action==='new-account'){openModal('account');return;}
  if(action==='toggle-usable'){
    const a=byId('accounts',id);if(!a)return;
    if(a.type==='investment')return toast('Investment accounts never count as usable money.');
    mutate([{kind:'accounts',record:{...a,usable:!isUsableAccount(a)}}]);
    toast(isUsableAccount(byId('accounts',id))?'Account included in usable money.':'Account excluded from usable money.');return;
  }
  if(action==='remove-category'){
    const group=target.closest('[data-action]')?.dataset.group;
    if(!CUSTOM_GROUPS.some(x=>x[0]===group))return;
    const categories={...(data.settings.customCategories||{})};categories[group]=customCats(group).filter(x=>x!==id);
    mutate([{kind:'settings',record:{...data.settings,customCategories:categories}}]);toast('Custom label removed. Existing records unchanged.');return;
  }
  if(action==='new-investment'){openModal('investment');return;}
  if(action==='new-debt'){openModal('debt',null,{provider:id});return;}
  if(action==='new-paylater-provider'){openModal('paylater-provider');return;}
  if(action==='edit-paylater-provider'){openModal('paylater-provider',id);return;}
  if(action==='delete-paylater-provider'){deletePlProvider(id);return;}
  if(action==='pay-paylater-bill'){if(!data.accounts.length){navTo('accounts');return toast('Add an account before paying a bill.');}openModal('paylater-bill',id);return;}
  if(action==='new-goal'){openModal('goal');return;}
  if(action==='new-bill'){openModal('bill');return;}
  if(action==='edit-bill'){openModal('bill',id);return;}
  if(action==='pay-bill'){const b=billSchedules().find(x=>x.id===id);if(!b)return;if(!data.accounts.length){navTo('accounts');return toast('Add an account before recording a payment.');}openModal('bill-payment',id);return;}
  if(action==='toggle-bill'){const schedules=billSchedules().map(b=>b.id!==id?b:b.paused&&b.autoLog?{...b,paused:false,autoLogFrom:today()}:{...b,paused:!b.paused});mutate([{kind:'settings',record:{...data.settings,billSchedules:schedules}}]);toast('Reminder updated.');return;}
  if(action==='skip-bill'){const b=billSchedules().find(x=>x.id===id),next=b&&nextBillDue(b);if(!next)return;if(!confirm('Skip the '+prettyDay(next.day)+' occurrence of '+b.name+'? No expense will be recorded.'))return;const map={...billSkips()};map[b.id]=[...new Set([...(map[b.id]||[]),next.day])];mutate([{kind:'settings',record:{...data.settings,billSkippedOccurrences:map}}]);toast('This due date has been skipped.');return;}
  if(action==='delete-bill'){const b=billSchedules().find(x=>x.id===id);if(!b)return;if(!confirm('Delete '+b.name+' from your reminders? Previous payment transactions will remain in your spending history.'))return;const schedules=billSchedules().filter(x=>x.id!==id),map={...billSkips()};delete map[id];mutate([{kind:'settings',record:{...data.settings,billSchedules:schedules,billSkippedOccurrences:map}}]);toast('Reminder deleted. Historical expenses unchanged.');return;}
  if(action==='edit-transaction'){openModal('transaction',id);return;}
  if(action==='edit-account'){openModal('account',id);return;}
  if(action==='edit-investment'){openModal('investment',id);return;}
  if(action==='edit-debt'){openModal('debt',id);return;}
  if(action==='edit-goal'){openModal('goal',id);return;}
  if(action==='close-my-account'){await deleteAccount();return;}
  if(action.startsWith('delete-')){const kind={'delete-transaction':'transactions','delete-account':'accounts','delete-investment':'investments','delete-debt':'debts','delete-goal':'goals'}[action];if(kind)handleDelete(kind,id);return;}
  if(action==='pay-debt'){const d=byId('debts',id);if(!d)return;if(!data.accounts.length)return openModal('account');openModal('transaction',null,{type:'expense',amount:nextDue(d).amount,category:'Debt repayment',note:'Repayment: '+d.merchant,accountId:data.accounts.find(a=>a.type==='bank')?.id||data.accounts[0].id,debtId:d.id});return;}
  if(action==='mature-investment'){const i=byId('investments',id);if(i&&confirm('Mark this placement closed? This does NOT move your money or add interest. Record an actual transfer and any return when received.')){mutate([{kind:'investments',record:{...i,status:'matured'}}]);toast('Investment marked closed.');}return;}
  if(action==='switch-tx'){const current=document.getElementById('entry-form');const values=current?Object.fromEntries(new FormData(current)):{};if(target.dataset.type!==formTxType)delete values.category;formTxType=target.dataset.type;modalMarkup(values);return;}
  if(action==='forgot-password'){await recoverPassword();return;}
  if(action==='auth-tab'){authMessage='';const signup=target.dataset.mode==='signup';document.querySelectorAll('[data-action="auth-tab"]').forEach(x=>x.classList.toggle('active',x===target));const f=document.getElementById('auth-form');f.elements.mode.value=signup?'signup':'login';document.getElementById('auth-submit').textContent=signup?'Create account':'Sign in';const password=document.getElementById('auth-password');if(password){password.autocomplete=signup?'new-password':'current-password';password.minLength=signup?8:6;}return;}
  if(action==='go-transactions'){navTo('transactions');return;}
  if(action==='export-json'){exportJSON();return;}
  if(action==='export-csv'){exportCSV();return;}
  if(action==='import-json'){document.getElementById('import-file')?.click();return;}
  if(action==='edit-cloud'){openModal('cloud');return;}
  if(action==='open-auth'){openModal('auth');return;}
  if(action==='sign-out'){await signOut();return;}
  if(action==='sync-info'){navTo('settings');return;}
  if(action==='sync-now'){syncStatus='pending';render();const synced=await pullCloud();toast(synced?'Cloud records are up to date.':'Unable to sync. Your saved copy and pending changes were kept.');return;}
  if(action==='clear-data'){
    if(!confirm('Permanently DELETE all financial records'+(auth?.access_token?' from this device AND your cloud account':' on this device')+'? This cannot be undone. Download a backup first.'))return;
    const changes=[];for(const k of KINDS)for(const x of data[k])changes.push({kind:k,action:'delete',id:x.id});changes.push({kind:'settings',record:{...data.settings,demo:false,billSchedules:[],billSkippedOccurrences:{},payLaterProviders:[]},replace:true});mutate(changes);toast('All financial records cleared.');return;
  }
  if(action==='load-sample'){if(data.accounts.length||data.transactions.length)return toast('Sample data can only load into an empty tracker.');const sample=sampleData(),changes=[];for(const k of KINDS)for(const r of sample[k])changes.push({kind:k,record:r});changes.push({kind:'settings',record:sample.settings});mutate(changes);toast('Example entries loaded. These are NOT your actual finances.');return;}
}
document.addEventListener('click',async e=>{const nav=e.target.closest('[data-nav]');if(nav){if(!auth?.access_token)return;navTo(nav.dataset.nav);return;}const el=e.target.closest('[data-action]');if(!el)return;try{await handleAction(el.dataset.action,el.dataset.id,e.target);}catch(err){toast(err.message||'Something went wrong.');}});
document.addEventListener('submit',async e=>{const f=e.target;if(!['entry-form','cloud-form','auth-form','budget-form','quick-form','category-form'].includes(f.id)&&!f.classList.contains('capture-form'))return;e.preventDefault();const submit=f.querySelector('button[type=submit]');if(submit)submit.disabled=true;
  try{if(f.classList.contains('capture-form'))saveCapture(f);else if(f.id==='quick-form')saveQuick(f);else if(f.id==='entry-form')saveForm(f);else if(f.id==='cloud-form')setConfig(Object.fromEntries(new FormData(f)));else if(f.id==='auth-form')await signIn(Object.fromEntries(new FormData(f)));else if(f.id==='budget-form'){const v=requirePositive(f.elements.monthlyBudget.value,'Budget');mutate([{kind:'settings',record:{...data.settings,monthlyBudget:v}}]);toast('Budget updated.');}
    else if(f.id==='category-form'){
      const group=f.elements.group.value, name=f.elements.name.value.trim();if(!CUSTOM_GROUPS.some(x=>x[0]===group))throw Error('Choose a valid category type.');
      if(!name||name.length>42)throw Error('Category name must have 1–42 characters.');
      const builtins=group==='expense'?EXPENSE_CATS:group==='income'?INCOME_CATS:group==='goal'?GOAL_CATS:group==='investment'?INVESTMENT_CATS:allAccountTypes().map(a=>a[1]);
      if([...builtins,...customCats(group)].some(x=>x.toLowerCase()===name.toLowerCase()))throw Error('This category already exists.');
      const categories={...(data.settings.customCategories||{})};categories[group]=[...customCats(group),name];
      mutate([{kind:'settings',record:{...data.settings,customCategories:categories}}]);toast('Custom category added.');
    }}
  catch(err){toast(err.message||'Unable to save.');}finally{if(submit)submit.disabled=false;}
});
document.addEventListener('input',e=>{const el=e.target;if(modalKind==='debt'&&el.closest('#entry-form')){plRefreshPurchaseForm(el.id);}if(el.closest('#quick-form')&&['quick-amount','quick-account','quick-type'].includes(el.id))refreshQuickBalance();if(el.id==='tx-search'){const start=el.selectionStart;txSearch=el.value;render();const newInput=document.getElementById('tx-search');if(newInput){newInput.focus();newInput.setSelectionRange(start,start);}return;}if(el.id==='field-startDate'||el.id==='field-duration'){const start=document.getElementById('field-startDate'),duration=document.getElementById('field-duration'),maturity=document.getElementById('field-maturityDate');if(start&&duration&&maturity&&duration.value!=='custom'&&start.value)maturity.value=addMonths(start.value,Number(duration.value));}});
document.addEventListener('change',async e=>{const el=e.target;
  if(el.id==='payday-select'){const day=Number(el.value);mutate([{kind:'settings',record:{...data.settings,payday:day}}]);toast(day?`Bills due before ${prettyDay(nextPayday())} are subtracted from usable money.`:'Bills are no longer subtracted from usable money.');return;}
  if(el.id==='deduct-paylater-toggle'){mutate([{kind:'settings',record:{...data.settings,deductPayLaterFromUsable:el.checked}}]);toast(el.checked?'PayLater will be deducted from usable money.':'PayLater remains tracked, but is no longer deducted from usable money.');return;}
  if(el.id==='bill-filter'){billFilter=el.value;render();}
  if(el.id==='tx-type-filter'){txFilter=el.value;render();}
  if(el.id==='tx-account-filter'){txAccount=el.value;render();}
  if(el.id==='quick-type'){refreshQuickCategory();}
  if(el.id==='quick-now'){document.getElementById('quick-date-wrap').hidden=el.checked;}
  if(el.id==='month-select'){setViewMonth(el.value);}
  if(el.id==='field-category'){const wrapper=document.getElementById('custom-category-wrapper');if(wrapper)wrapper.style.display=el.value==='__custom__'?'block':'none';}
  if(el.id==='field-accountId'&&modalKind==='transaction'&&formTxType==='transfer'){const to=document.getElementById('field-toAccountId');if(to&&to.value===el.value){const other=data.accounts.find(a=>a.id!==el.value);to.value=other?.id||'';}}
  if(el.id==='import-file'&&el.files?.length){try{await importJSON(el.files[0]);}catch(err){toast(err.message||'Import failed.');}el.value='';}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modalKind)closeModal();});
window.addEventListener('online',()=>{if(auth?.access_token)void(resumePending?resumeCloud():pullCloud());});
window.addEventListener('offline',()=>{if(auth?.access_token){syncStatus='error';render();}});
window.addEventListener('beforeunload',()=>{persist();});
