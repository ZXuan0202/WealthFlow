/* WealthFlow — dependency-free, offline-capable, installable personal finance app.
   Cloud sync uses Supabase Auth + PostgREST + Realtime with row-level security.
   Monetary amounts are MYR; dates displayed in Asia/Kuala_Lumpur (MYT).
   Everything else builds on this file, so it loads first.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
const DATA_KEY='wealthflow_data_v1', CONFIG_KEY='wealthflow_cloud_v1', AUTH_KEY='wealthflow_auth_v1', QUEUE_KEY='wealthflow_queue_v1';
const DATA_PREFIX='wealthflow_private_data_v5_', QUEUE_PREFIX='wealthflow_private_queue_v5_';
const MIGRATION_BACKUP='wealthflow_unclaimed_legacy_backup_v5';
const AUTH_PERSIST='wealthflow_remember_auth_v51', LOGOUT_EVENT='wealthflow_security_logout_v51';
const publicConfig=(window.WEALTHFLOW_CLOUD||{});
const sharedConfigured=/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(String(publicConfig.url||''))&&/^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)$/.test(String(publicConfig.key||''));
let booting=false, authMessage='', accountEpoch=0;
const TZ='Asia/Kuala_Lumpur', CURRENCY='MYR';
const KINDS=['accounts','transactions','investments','debts','goals'];
const PALETTE=['#7a68ec','#29b993','#ff9e7b','#5c9dec','#e7af58','#d878b8','#6fcbbf','#888cac'];
const CATEGORIES=['Food & Drinks','Groceries','Shopping','Transport','Bills & Utilities','Subscriptions','Entertainment','Health','Education','Family','Travel','Debt repayment','Salary','Side Income','Investment Return','Gifts','Other'];
const EXPENSE_CATS=CATEGORIES.filter(x=>!['Salary','Side Income','Investment Return'].includes(x));
const INCOME_CATS=['Salary','Side Income','Investment Return','Gifts','Other'];
const GOAL_CATS=['General','Emergency','Travel','Education','Home','Family','Other'];
const INVESTMENT_CATS=['Fixed Deposit','Fund','Bonds','Stocks','Unit Trust','Other'];
const CUSTOM_GROUPS=[['expense','Expense categories'],['income','Income categories'],['accountType','Account types'],['goal','Savings categories'],['investment','Investment categories']];
const NAV=[['overview','Overview','layout-dashboard'],['transactions','Transactions','arrow-left-right'],['report','Monthly Report','chart'],['accounts','My Accounts','wallet'],['investments','Investments','trending-up'],['debts','Pay Later','credit-card'],['bills','Bills & Renewals','calendar'],['goals','Savings Goals','target'],['settings','Settings','settings']];
const ICON={
  'layout-dashboard':'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  'arrow-left-right':'<path d="M8 3 4 7l4 4M4 7h15M16 21l4-4-4-4m4 4H5"/>',
  'wallet':'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9V6a3 3 0 0 1 3-3h12M16 13h5"/><circle cx="16" cy="13" r=".8" fill="currentColor"/>',
  'trending-up':'<path d="m3 17 6-6 4 4 8-9M15 6h6v6"/>',
  'credit-card':'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M7 15h4"/>',
  'target':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  'settings':'<path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="2"/>',
  'plus':'<path d="M12 5v14M5 12h14"/>',
  'arrow-up-right':'<path d="M7 17 17 7M8 7h9v9"/>',
  'arrow-down-left':'<path d="M17 7 7 17m9 0H7V8"/>',
  'landmark':'<path d="M3 10h18M5 10v9m5-9v9m4-9v9m5-9v9M2 21h20M12 3 2 8h20z"/>',
  'calendar':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  'cloud':'<path d="M20 17a4 4 0 0 0-.7-7.9 7 7 0 0 0-13.4 1.1A4 4 0 0 0 7 18h12"/>',
  'cloud-off':'<path d="m3 3 18 18M10 5a7 7 0 0 1 9.3 4.1A4 4 0 0 1 20 17M6.3 8.4A4 4 0 0 0 7 18h8"/>',
  'close':'<path d="M18 6 6 18M6 6l12 12"/>',
  'edit':'<path d="M12 20h9M16 4l4 4L9 19l-5 1 1-5L16 4z"/>',
  'trash':'<path d="M3 6h18m-2 0-1 15H6L5 6m4 0V4h6v2M10 10v7m4-7v7"/>',
  'chevron-right':'<path d="m9 18 6-6-6-6"/>',
  'download':'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  'upload':'<path d="M12 21V9m-5 5 5-5 5 5M4 7V3h16v4"/>',
  'search':'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  'shield':'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6z"/><path d="m9 12 2 2 4-4"/>',
  'info':'<circle cx="12" cy="12" r="10"/><path d="M12 11v5m0-8v.1"/>',
  'chart':'<path d="M4 20V12m6 8V4m6 16v-7m4 7V9"/>',
  'check':'<path d="m4 12 5 5L20 6"/>',
  'log-out':'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"/>',
  'sparkles':'<path d="m12 2 1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9zM19 17l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  'refresh':'<path d="M20 7v5h-5M4 17v-5h5M6 8a8 8 0 0 1 13 0l1 4M4 12l1 4a8 8 0 0 0 13 0"/>'
};
const icon=(name,extra='')=>`<svg class="ico ${extra}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]||ICON.info}</svg>`;
const esc=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=crypto.getRandomValues(new Uint8Array(1))[0]%16;return(c==='x'?r:(r&3|8)).toString(16)});
const money=n=>new Intl.NumberFormat('en-MY',{style:'currency',currency:CURRENCY,minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n)||0).replace('MYR','RM');
const shortMoney=n=> Math.abs(n)>=1000?'RM '+(Number(n)/1000).toFixed(1)+'k':money(n);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const readSession=(key,fallback)=>{try{return JSON.parse(sessionStorage.getItem(key))??fallback}catch{return fallback}};
const blank=()=>({accounts:[],transactions:[],investments:[],debts:[],goals:[],settings:{id:uid(),monthlyBudget:2500}});
const cleanData=raw=>{
  let val=blank();
  if (!raw||typeof raw!=='object')return val;
  for(const kind of KINDS)val[kind]=Array.isArray(raw[kind])?raw[kind].filter(x=>x&&typeof x==='object'&&typeof x.id==='string'):[];
  val.settings={...val.settings,...(raw.settings&&typeof raw.settings==='object'?raw.settings:{})};
  return val;
};
// V5 isolates browser caches by Supabase user ID. Never merge legacy browser data into a new signup.
const previousConfig=read(CONFIG_KEY,{});
// Auth tokens are tab-session-only by default. Existing V5 credentials are migrated
// out of persistent localStorage on first V5.1 launch without losing this session.
let rememberSession=localStorage.getItem(AUTH_PERSIST)==='true';
const previousAuth=read(AUTH_KEY,null);
let auth=readSession(AUTH_KEY,null)||previousAuth;
if(previousAuth&&!rememberSession){
  try{sessionStorage.setItem(AUTH_KEY,JSON.stringify(previousAuth));}catch{}
  localStorage.removeItem(AUTH_KEY);
}
const clearAuthStorage=()=>{localStorage.removeItem(AUTH_KEY);localStorage.removeItem(AUTH_PERSIST);sessionStorage.removeItem(AUTH_KEY);};
const writeAuthStorage=()=>{
  if(!auth){clearAuthStorage();return;}
  sessionStorage.setItem(AUTH_KEY,JSON.stringify(auth));
  if(rememberSession){localStorage.setItem(AUTH_PERSIST,'true');localStorage.setItem(AUTH_KEY,JSON.stringify(auth));}
  else{localStorage.removeItem(AUTH_PERSIST);localStorage.removeItem(AUTH_KEY);}
};
let config=sharedConfigured?{url:publicConfig.url,key:publicConfig.key}:{url:'',key:'',...previousConfig};
const mismatchedProject=sharedConfigured&&previousConfig.url&&previousConfig.url.replace(/\/+$/,'')!==String(publicConfig.url).replace(/\/+$/,'');
if(mismatchedProject){auth=null;clearAuthStorage();}
const userStorageKey=id=>DATA_PREFIX+id;
const userQueueKey=id=>QUEUE_PREFIX+id;
const userId=()=>auth?.user?.id||null;
// Non-authenticated legacy entries remain in a local recovery copy, never auto-joined to a friend's account.
const legacy=read(DATA_KEY,null);
if(legacy){
  if(auth?.user?.id&&!localStorage.getItem(userStorageKey(auth.user.id))){
    localStorage.setItem(userStorageKey(auth.user.id),JSON.stringify(cleanData(legacy)));
    const oldQueue=read(QUEUE_KEY,[]).filter(x=>x.user_id===auth.user.id);
    if(oldQueue.length)localStorage.setItem(userQueueKey(auth.user.id),JSON.stringify(oldQueue));
  }else if(!auth?.user?.id&&!localStorage.getItem(MIGRATION_BACKUP)){
    localStorage.setItem(MIGRATION_BACKUP,JSON.stringify(legacy));
  }
  localStorage.removeItem(DATA_KEY);
}
localStorage.removeItem(QUEUE_KEY);
let data=auth?.user?.id?cleanData(read(userStorageKey(auth.user.id),null)):blank();
// Month view: Overview, Transactions and the Monthly Report show one month at a time (MYT).
let view='overview', txFilter='all', txSearch='', txAccount='all', viewMonth=mon(new Date()), txMonth=viewMonth;
let ops=auth?.user?.id?read(userQueueKey(auth.user.id),[]):[];
if(!Array.isArray(ops))ops=[];
let syncStatus='local', syncError='', localRevision=0, syncTask=null, flushTask=null, socket=null, wsHeartbeat=null, pollHandle=null;
let captures=[], captureDrafts={}, captureUnpaired=new Set(), captureRepeats={}, captureSupport=null, captureLoading=false, lastCaptureLoad=0, captureKeyInfo=null, captureKeyLoading=false, newCaptureKey='';
let billFilter='all', modalKind=null, editingId=null, formTxType='expense', lastCloudPull=0, cloudInit=false;
booting=!!auth?.access_token;
const persist=()=>{if(userId())localStorage.setItem(userStorageKey(userId()),JSON.stringify(data));};
const storeQueue=()=>{if(userId())localStorage.setItem(userQueueKey(userId()),JSON.stringify(ops));};
const clearCurrentCache=id=>{if(id){localStorage.removeItem(userStorageKey(id));localStorage.removeItem(userQueueKey(id));}};
const changeIdentity=next=>{accountEpoch++;captures=[];captureDrafts={};captureUnpaired=new Set();captureRepeats={};captureSupport=null;lastCaptureLoad=0;captureKeyInfo=null;newCaptureKey='';syncError='';localRevision++;closeRealtime();auth=next;data=next?.user?.id?cleanData(read(userStorageKey(next.user.id),null)):blank();ops=next?.user?.id?read(userQueueKey(next.user.id),[]):[];if(!Array.isArray(ops))ops=[];};
const today=()=>ymd(new Date());
function dateParts(x){const p=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(x));return Object.fromEntries(p.filter(v=>v.type!=='literal').map(v=>[v.type,v.value]));}
function ymd(x){const p=dateParts(x);return `${p.year}-${p.month}-${p.day}`;}
function mon(x){return ymd(x).slice(0,7);}
function mytInput(x=new Date()){return new Date(new Date(x).getTime()+8*3600000).toISOString().slice(0,16);}
function toIso(input){const d=new Date(input+':00+08:00');if(!Number.isFinite(d.getTime()))throw Error('Please enter a valid date and time.');return d.toISOString();}
function formatDate(x,withTime=false){if(!x)return'—';const d=new Date(x);if(Number.isNaN(d.getTime()))return esc(x);return new Intl.DateTimeFormat('en-MY',{timeZone:TZ,day:'numeric',month:'short',year:'numeric',...(withTime?{hour:'2-digit',minute:'2-digit',hour12:true}:{})}).format(d)}
function prettyDay(day){if(!day)return'—';return formatDate(`${day}T12:00:00+08:00`);}
function clockText(){return new Intl.DateTimeFormat('en-MY',{timeZone:TZ,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date())+' MYT';}
function addMonths(day,count){const [y,m,d]=day.split('-').map(Number);const shifted=new Date(Date.UTC(y,m-1+count,1,12));const yr=shifted.getUTCFullYear(),mo=shifted.getUTCMonth()+1;const last=new Date(Date.UTC(yr,mo,0)).getUTCDate();return `${yr}-${String(mo).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`;}
function diffDays(a,b){return Math.round((new Date(a+'T12:00:00+08:00')-new Date(b+'T12:00:00+08:00'))/86400000);}
const round=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
const byId=(kind,id)=>data[kind].find(x=>x.id===id);
const accName=id=>byId('accounts',id)?.name||'Deleted account';
const categoryColor=name=>{let i=0;for(const c of String(name))i=(i+c.charCodeAt(0)*7)%997;return PALETTE[i%PALETTE.length]};
const iconAccount=type=>({cash:'💵',bank:'🏦',ewallet:'📱',investment:'📈',other:'💼'})[type]||'💼';
const customCats=group=>Array.isArray(data.settings?.customCategories?.[group])?data.settings.customCategories[group].filter(v=>typeof v==='string'&&v.trim()):[];
const allAccountTypes=()=>[['cash','Cash'],['bank','Bank account'],['ewallet','E-wallet'],['investment','Investment account'],['other','Other'],...[...new Set([...customCats('accountType'),...data.accounts.map(a=>a.type).filter(t=>!['cash','bank','ewallet','investment','other'].includes(t))])].map(x=>[x,x])];
const labelAccount=type=>({cash:'Cash',bank:'Bank',ewallet:'E-wallet',investment:'Investment',other:'Other'})[type]||(customCats('accountType').includes(type)?type:'Other');
const isUsableAccount=a=>!!a&&a.type!=='investment'&&a.usable!==false;
const categoryChoices=(group,defaults)=>[...new Set([...defaults,...customCats(group)])];
const txEmoji=t=>t.type==='income'?'↙':t.type==='transfer'?'⇄':t.type==='adjustment'?'≈':'↗';
const spendingCategories=()=>[...new Set([...EXPENSE_CATS,...customCats('expense'),...data.transactions.filter(t=>t.type==='expense').map(t=>t.category).filter(Boolean)])];
const earningCategories=()=>[...new Set([...INCOME_CATS,...customCats('income'),...data.transactions.filter(t=>t.type==='income').map(t=>t.category).filter(Boolean)])];
function balances(){let r=Object.fromEntries(data.accounts.map(a=>[a.id,Number(a.openingBalance)||0]));for(const t of data.transactions){const amount=Number(t.amount)||0;if(t.type==='income'&&t.accountId in r)r[t.accountId]+=amount;else if(t.type==='expense'&&t.accountId in r)r[t.accountId]-=amount;else if(t.type==='transfer'){if(t.accountId in r)r[t.accountId]-=amount;if(t.toAccountId in r)r[t.toAccountId]+=amount;}else if(t.type==='adjustment'&&t.accountId in r)r[t.accountId]+=amount;}return r;}
// A repayment is linked by debtId (one purchase) or by debtSplits (a Pay Later bill split across purchases).
const debtPaidBy=(t,id)=>t.type!=='expense'?0:t.debtId===id?Number(t.amount)||0:Number(t.debtSplits?.[id])||0;
function paidForDebt(d){return round((Number(d.paidBefore)||0)+data.transactions.reduce((a,t)=>a+debtPaidBy(t,d.id),0));}
function owed(d){return Math.max(0,round(Number(d.total)-paidForDebt(d)));}
// Monthly instalments, rounded down to the sen; the last one takes the remainder.
function debtSchedule(d){const n=Math.max(1,parseInt(d.installments,10)||1),total=round(Number(d.total)||0),each=Math.floor(total/n*100)/100,first=/^\d{4}-\d{2}-\d{2}$/.test(d.firstDueDate||'')?d.firstDueDate:today();return Array.from({length:n},(_,i)=>({day:addMonths(first,i),amount:i===n-1?round(total-each*(n-1)):each}));}
function nextDue(d){const paid=paidForDebt(d),s=debtSchedule(d);let cum=0;for(let i=0;i<s.length;i++){cum=round(cum+s[i].amount);if(cum>paid+.001)return {day:s[i].day,amount:Math.min(owed(d),round(cum-paid)),index:i};}return {day:s[s.length-1].day,amount:0,index:s.length-1};}
function totalDebt(){return round(data.debts.reduce((s,d)=>s+owed(d),0));}
function wealth(){const asset=Object.values(balances()).reduce((a,b)=>a+b,0);return {assets:round(asset),debt:totalDebt(),net:round(asset-totalDebt())};}
// Usable funds are a cash-planning view, NOT net wealth. Investment accounts are always excluded.
// Explicit goal earmarks draw down only the selected linked account, capped to prevent double subtraction.
function moneyAvailable(){
  const bals=balances(), rows=data.accounts.filter(isUsableAccount).map(a=>({id:a.id,name:a.name,balance:round(bals[a.id]||0),reserve:0,free:0}));
  const map=new Map(rows.map(x=>[x.id,x])); let requested=0,unapplied=0;
  for(const g of data.goals){if(!g.reservedForSpending)continue;const amount=Math.max(0,Number(g.reservedAmount)||0);requested+=amount;const row=map.get(g.accountId);if(!row){unapplied+=amount;continue;}const remaining=Math.max(0,row.balance-row.reserve);const applied=Math.min(amount,remaining);row.reserve=round(row.reserve+applied);unapplied+=amount-applied;}
  for(const row of rows)row.free=round(Math.max(0,row.balance-row.reserve));
  const sourceTotal=round(rows.reduce((sum,row)=>sum+row.balance,0));
  const reserve=round(rows.reduce((sum,row)=>sum+row.reserve,0));
  const debt=totalDebt(), deductPayLater=data.settings?.deductPayLaterFromUsable===true;
  // With all PayLater debt deducted, its monthly bills are already covered.
  const payday=nextPayday(),coming=payday?comingBills(payday,!deductPayLater):[],comingTotal=round(coming.reduce((sum,x)=>sum+x.amount,0));
  const net=round(sourceTotal-reserve-(deductPayLater?debt:0)-comingTotal);
  return {rows,sourceTotal,reserve,debt,deductPayLater,payday,coming,comingTotal,net,unapplied:round(unapplied),requested:round(requested),chartTotal:round(rows.reduce((sum,row)=>sum+row.free,0))};
}
function availablePanel(){
  const info=moneyAvailable();const pieRows=info.rows.filter(x=>x.free>0).sort((a,b)=>b.free-a.free);
  let position=0;const stops=[];
  for(const [index,row] of pieRows.entries()){const end=position+row.free/info.chartTotal*100;stops.push(`${PALETTE[index%PALETTE.length]} ${position}% ${end}%`);position=end;}
  const donut=pieRows.length?`<div class="donut available-donut" style="background:conic-gradient(${stops.join(',')})" role="img" aria-label="Usable money by named account, after savings reservations"><div class="donut-center"><strong>${shortMoney(info.chartTotal)}</strong><span>Available accounts</span></div></div>`:`<div class="available-no-pie">💳<span>No usable account balances yet</span></div>`;
  const legend=pieRows.map((row,index)=>`<div class="available-legend-item"><i class="legend-dot" style="background:${PALETTE[index%PALETTE.length]}"></i><span title="${esc(row.name)}">${esc(row.name)}</span><strong>${money(row.free)}</strong></div>`).join('');
  const warning=info.unapplied>0?`<p class="usable-warning">${icon('info','small-ico')} ${money(info.unapplied)} of goal reservations could not be deducted because the linked account is excluded or has insufficient money. Review your goals and included accounts.</p>`:'';
  return `<section class="panel usable-panel">
    <div class="panel-head"><div><h2 class="panel-title">Money You Can Use</h2><div class="panel-sub">By account name · customize included accounts &amp; goal reservations</div></div><button class="panel-link" data-nav="accounts">Choose accounts ${icon('chevron-right','small-ico')}</button></div>
    <div class="usable-body">
      <div class="usable-headline">
        <span>Estimated money available from selected accounts</span>
        <strong class="${info.net<0?'negative':''}">${money(info.net)}</strong>
        <p>Not an extra bank balance — a planning estimate based on your entries.</p>
        <div class="usable-breakdown">
          <div><span>Included account balances</span><b>${money(info.sourceTotal)}</b></div>
          <div><span>Reserved for savings goals</span><b>− ${money(info.reserve)}</b></div>
          <div><span>${info.deductPayLater?'Outstanding PayLater deducted':'Outstanding PayLater (tracked separately)'}</span><b>${info.deductPayLater?'− ':''}${money(info.debt)}</b></div>
          ${info.payday?`<div><span>Bills due before ${prettyDay(info.payday)}</span><b>− ${money(info.comingTotal)}</b></div>`:''}
        </div>
        ${comingBillsHtml(info)}
        <label class="check-row paylater-toggle"><input type="checkbox" id="deduct-paylater-toggle" ${info.deductPayLater?'checked':''}><span>Subtract outstanding PayLater from Money You Can Use</span></label>
        <p class="paylater-explainer">${info.deductPayLater?'PayLater is subtracted from this estimate.':info.payday?'Only PayLater bills due before your payday are subtracted.':'PayLater is not deducted from this estimate.'} Your debt is still tracked under Pay Later and deducted when calculating net wealth.</p>
        <div class="usable-chart-note">Investments are excluded. Pie slices show positive balances from selected accounts after savings reservations.${info.deductPayLater?' PayLater is deducted from the headline, not the pie slices.':''} Overdrafts reduce the headline but have no positive slice.</div>
      </div>
      <div class="usable-visual">${donut}<div class="available-legend">${legend||'<span class="mini-empty">Choose a cash, bank or e-wallet account to start.</span>'}</div></div>
    </div>${warning}
  </section>`;
}
function monthTx(month=mon(new Date())){return data.transactions.filter(t=>mon(t.occurredAt)===month);}
function totals(trans){return {income:round(trans.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount),0)),expense:round(trans.filter(t=>t.type==='expense').reduce((s,t)=>s+Number(t.amount),0))};}
function goalCurrent(g){return g.accountId?balances()[g.accountId]||0:Number(g.manualSaved)||0;}
const latestTx=()=>[...data.transactions].sort((a,b)=>new Date(b.occurredAt)-new Date(a.occurredAt));
function safeNumber(str,field='Amount'){const n=Number(str);if(!Number.isFinite(n)||n<0)throw Error(`${field} must be a valid positive number.`);return round(n);}
function requirePositive(str,field='Amount'){const n=safeNumber(str,field);if(n<=0)throw Error(`${field} must be greater than zero.`);return n;}
function safeUuid(id){return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)}
