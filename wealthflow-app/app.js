/* WealthFlow — dependency-free, offline-capable, installable personal finance app.
   Cloud sync uses Supabase Auth + PostgREST + Realtime with row-level security.
   Monetary amounts are MYR; dates displayed in Asia/Kuala_Lumpur (MYT). */
(() => {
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
  const NAV=[['overview','Overview','layout-dashboard'],['transactions','Transactions','arrow-left-right'],['accounts','My Accounts','wallet'],['investments','Investments','trending-up'],['debts','Pay Later','credit-card'],['bills','Bills & Renewals','calendar'],['goals','Savings Goals','target'],['settings','Settings','settings']];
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
  let view='overview', txFilter='all', txSearch='', txMonth='all', txAccount='all';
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
  function paidForDebt(d){return round((Number(d.paidBefore)||0)+data.transactions.filter(t=>t.type==='expense'&&t.debtId===d.id).reduce((a,t)=>a+Number(t.amount||0),0));}
  function owed(d){return Math.max(0,round(Number(d.total)-paidForDebt(d)));}
  function nextDue(d){const count=Math.max(1,Number(d.installments)||1),amount=Number(d.total)/count,paid=paidForDebt(d);let index=Math.min(count-1,Math.floor((paid+.001)/amount));const partial=paid-amount*index;return {day:addMonths(d.firstDueDate||today(),index),amount:Math.min(owed(d),round(Math.max(0.01,amount-partial))),index};}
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
    const net=round(sourceTotal-reserve-(deductPayLater?debt:0));
    return {rows,sourceTotal,reserve,debt,deductPayLater,net,unapplied:round(unapplied),requested:round(requested),chartTotal:round(rows.reduce((sum,row)=>sum+row.free,0))};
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
          </div>
          <label class="check-row paylater-toggle"><input type="checkbox" id="deduct-paylater-toggle" ${info.deductPayLater?'checked':''}><span>Subtract outstanding PayLater from Money You Can Use</span></label>
          <p class="paylater-explainer">${info.deductPayLater?'PayLater is subtracted from this estimate.':'PayLater is not deducted from this estimate.'} Your debt is still tracked under Pay Later and deducted when calculating net wealth.</p>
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
  function button(label,action,variant='btn-light',attr=''){return `<button type="button" class="btn ${variant}" data-action="${action}" ${attr}>${label}</button>`;}
  function empty(iconMark,title,copy,cta='',action=''){return `<div class="empty"><span class="empty-emoji">${iconMark}</span><h3>${title}</h3><p>${copy}</p>${cta?button(cta,action,'btn-ghost'):''}</div>`;}
  function toast(message){const root=document.getElementById('toast-root');const el=document.createElement('div');el.className='toast';el.textContent=message;root.appendChild(el);setTimeout(()=>el.remove(),3800);}
  function navTo(next){view=next;txFilter='all';txSearch='';render();window.scrollTo({top:0,behavior:'instant'});}
  function heading(label,title,subtitle,actions=''){return `<div class="page-heading"><div><div class="eyebrow">${label}</div><h1 class="page-title">${title}</h1><p class="subtitle">${subtitle}</p></div>${actions?`<div class="actions">${actions}</div>`:''}</div>`;}
  function sidebar(){return `<aside class="sidebar"><div class="brand"><div class="brand-symbol">${icon('trending-up')}</div>WealthFlow</div><div class="nav-label">MAIN MENU</div><nav class="nav" aria-label="Main navigation">${NAV.map(([id,label,glyph])=>`<button class="nav-item ${view===id?'active':''}" data-nav="${id}">${icon(glyph)}<span>${label}</span></button>`).join('')}</nav><div class="sidebar-bottom"><div class="sidebar-tip">${icon('sparkles')}<strong>Make every ringgit count.</strong><p>See what you own, what you spend, and what you're growing — all together.</p></div><div class="aside-foot">Built for everyday clarity · MYR 🇲🇾</div></div></aside>`;}
  function syncLabel(){
    if(!auth?.access_token)return 'Local device only';
    if(syncStatus==='error')return 'Sync needs attention';
    if(ops.length||syncStatus==='pending')return 'Sync pending';
    return syncStatus==='synced'?'Cloud synced':'Cloud connected';
  }
  function topbar(){const label=NAV.find(n=>n[0]===view)?.[1]||'Overview';const isCloud=!!auth?.access_token;const status=syncLabel();return `<header class="topbar"><div class="crumb">My Workspace ${icon('chevron-right','small-ico')} <strong>${esc(label)}</strong></div><div class="header-actions"><div class="clock-chip">${icon('calendar','small-ico')}<span id="live-clock">${esc(clockText())}</span></div><button class="sync-chip" type="button" data-action="sync-info"><span class="sync-dot ${syncStatus==='synced'?'connected':syncStatus==='pending'?'pending':''}"></span>${esc(status)}</button></div></header>`;}
  function renderGateway(){
    const siteSetup=!cloudReady();
    return `<div class="auth-layout"><main class="auth-card" aria-label="WealthFlow account access">
      <div class="auth-brand"><span class="auth-logo">↗</span><strong>WealthFlow</strong><span class="auth-version">V5.2 · Beta</span></div>
      <div class="auth-eyebrow">YOUR OWN PRIVATE MONEY SPACE</div>
      <h1>${siteSetup?'Set up your website':'Welcome to WealthFlow'}</h1>
      <p class="auth-intro">${siteSetup?'The site owner needs to add a Supabase project URL and public publishable key to <code>cloud-config.js</code>, then redeploy this folder. No private bank details are required.':'Track your spending, accounts, savings, investments and bills. Each person starts with an empty workspace, separate from everyone else.'}</p>
      ${siteSetup?`<div class="note-box">The website owner can follow <strong>SHARE-SETUP.txt</strong> included in the V5 download. Once public settings are deployed, friends only need the website link and their own email.</div>`:`
      <div class="form-tab two auth-tabs"><button type="button" class="active" data-action="auth-tab" data-mode="login">Sign in</button><button type="button" data-action="auth-tab" data-mode="signup">Create account</button></div>
      <form id="auth-form" class="auth-form"><input type="hidden" name="mode" value="login">
        <div class="form-row"><label class="form-label" for="auth-email">Your email</label><input class="form-input" id="auth-email" name="email" type="email" autocomplete="username" placeholder="you@example.com" required></div>
        <div class="form-row"><label class="form-label" for="auth-password">Password</label><input class="form-input" id="auth-password" name="password" type="password" autocomplete="current-password" minlength="6" required></div>
        <label class="auth-remember"><input type="checkbox" name="remember" value="on" ${rememberSession?'checked':''}> Stay signed in on this device <small>(do not use on shared computers)</small></label>
        <button class="btn btn-primary auth-submit" id="auth-submit" type="submit">Sign in</button>
      </form>
      <div class="auth-help"><button class="text-button" data-action="forgot-password" type="button">Forgot password?</button></div>
      ${authMessage?`<p class="auth-message" role="status">${esc(authMessage)}</p>`:''}
      <div class="auth-privacy">${icon('shield','small-ico')} Your financial records are private to your signed-in account. Passwords are handled by Supabase. The owner of this Supabase database can technically access stored records.</div><p class="auth-help">Beta testing · <a href="privacy.html">Privacy &amp; data use</a></p>`}
    </main><aside class="auth-aside"><div class="auth-aside-inner"><span class="auth-aside-tag">Your money · Your rules</span><h2>One link.<br>Separate accounts.</h2><p>Friends can create their own account without seeing yours or configuring a database.</p><div class="auth-benefits"><span>✓ Start empty</span><span>✓ Sync across devices</span><span>✓ Log spending in RM</span><span>✓ Keep investments & bills organized</span></div></div></aside></div>`;
  }
  function render(){const app=document.getElementById('app');if(!app)return;
    if(booting){app.innerHTML='<div class="auth-layout"><div class="auth-card"><div class="auth-brand"><span class="auth-logo">↗</span><strong>WealthFlow</strong></div><h1>Connecting your private workspace…</h1><p>Verifying your session and loading your own records.</p></div></div>';return;}
    if(!auth?.access_token){app.innerHTML=renderGateway();return;}
    const quickOld=document.getElementById('quick-form');const quickDraft=quickOld?{type:quickOld.elements.type.value,amount:quickOld.elements.amount.value,accountId:quickOld.elements.accountId.value,category:quickOld.elements.category.value,note:quickOld.elements.note.value,now:document.getElementById('quick-now')?.checked,customDate:document.getElementById('quick-date')?.value,activeId:document.activeElement?.id}:null;let contents={overview:renderOverview,transactions:renderTransactions,accounts:renderAccounts,investments:renderInvestments,debts:renderDebts,bills:renderBills,goals:renderGoals,settings:renderSettings};app.innerHTML=`<div class="layout">${sidebar()}<main class="main">${topbar()}${contents[view]()}</main></div>`;if(quickDraft){const f=document.getElementById('quick-form');if(f){f.elements.type.value=quickDraft.type;refreshQuickCategory();f.elements.amount.value=quickDraft.amount;if([...f.elements.accountId.options].some(x=>x.value===quickDraft.accountId))f.elements.accountId.value=quickDraft.accountId;if([...f.elements.category.options].some(x=>x.value===quickDraft.category))f.elements.category.value=quickDraft.category;f.elements.note.value=quickDraft.note;document.getElementById('quick-now').checked=quickDraft.now;document.getElementById('quick-date-wrap').hidden=quickDraft.now;document.getElementById('quick-date').value=quickDraft.customDate;refreshQuickBalance();if(quickDraft.activeId){const active=document.getElementById(quickDraft.activeId);if(active)active.focus();}}}}
  function metric(iconName,color,label,value,foot,footClass=''){return `<div class="metric"><div class="micon ${color}">${icon(iconName)}</div><div class="metric-label">${label}</div><div class="metric-value">${value}</div><div class="metric-foot ${footClass}">${foot}</div></div>`;}
  function banner(){if(data.settings.demo)return `<div class="banner gold">${icon('sparkles')}<span><strong>EXAMPLE DATA ONLY:</strong> These accounts and amounts are fictional. Go to Settings → Delete all financial records to start your own tracker.</span></div>`;if(!auth?.access_token)return `<div class="banner">${icon('cloud-off')}<span><strong>Local mode:</strong> Your data stays in this browser. To see updates on your phone and computer, enable cloud sync in Settings.</span><button class="btn btn-sm btn-ghost banner-right" data-nav="settings">Set up sync</button></div>`;if(syncStatus==='error')return `<div class="banner gold">${icon('info')}<span><strong>Sync needs attention:</strong> ${esc(syncError||'Check your connection and try Sync now.')} Your saved copy and pending changes are kept on this device.</span></div>`;return '';}
  function defaultEntryAccount(){return latestTx().find(t=>t.type==='expense'||t.type==='income')?.accountId||data.accounts[0]?.id||'';}
  function quickEntry(){
    const cats=spendingCategories().filter(x=>x!=='Debt repayment'),incomes=earningCategories();
    return `<section class="quick-entry" aria-label="Quick manual transaction"><div class="quick-heading"><div><div class="quick-kicker">✍️ EVERYDAY MONEY LOG</div><h2>Quick manual entry</h2><p>Enter an amount and account. The current Malaysia date and time are recorded when you save.</p></div>${button('Advanced entry '+icon('chevron-right','small-ico'),'new-transaction','btn-light btn-sm')}</div>${data.accounts.length?`<form id="quick-form"><div class="quick-fields"><div class="form-row"><label class="form-label" for="quick-type">Money movement</label><select id="quick-type" name="type" class="form-input"><option value="expense">− Money out</option><option value="income">+ Money in</option></select></div><div class="form-row quick-amount"><label class="form-label" for="quick-amount">Amount (RM)</label><input id="quick-amount" name="amount" class="form-input" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" required></div><div class="form-row"><label class="form-label" for="quick-account">From / to account</label><select id="quick-account" name="accountId" class="form-input" required>${accountOptions(defaultEntryAccount())}</select></div><div class="form-row"><label class="form-label" for="quick-category">Category</label><select id="quick-category" name="category" class="form-input">${cats.map(c=>`<option value="${esc(c)}" ${c==='Food & Drinks'?'selected':''}>${esc(c)}</option>`).join('')}</select></div><div class="form-row quick-note"><label class="form-label" for="quick-note">What was it for? (optional)</label><input id="quick-note" name="note" class="form-input" maxlength="140" placeholder="e.g. Lunch, petrol, salary"></div></div><div class="quick-bottom"><div class="quick-datetime"><label class="check-row"><input type="checkbox" id="quick-now" checked> <span>Use current time automatically</span></label><div id="quick-date-wrap" hidden><label class="form-label" for="quick-date">Choose date and time (MYT)</label><input type="datetime-local" id="quick-date" name="customDate" class="form-input" value="${mytInput()}"></div></div><div class="quick-submit"><div class="quick-balance" id="quick-balance-preview" aria-live="polite"></div><button class="btn btn-primary" type="submit">${icon('check')} Save entry</button></div></div></form>`:empty('🏦','Add an account to begin','Set up cash, a bank account or an e-wallet first.','Add account','new-account')}<div class="quick-tips">${icon('info','small-ico')} Need to move money between your own accounts or pay SPayLater? Use <button type="button" data-action="new-transfer">Transfer</button> or <button type="button" data-nav="debts">Pay Later</button>. Neither should be entered as an ordinary purchase here.</div></section>`;
  }
  function refreshQuickCategory(){const f=document.getElementById('quick-form');if(!f)return;const select=f.elements.category;const previous=select.value;const cats=f.elements.type.value==='income'?earningCategories():spendingCategories().filter(x=>x!=='Debt repayment');select.innerHTML=cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');select.value=cats.includes(previous)?previous:(f.elements.type.value==='income'?'Salary':'Food & Drinks');refreshQuickBalance();}
  function refreshQuickBalance(){const f=document.getElementById('quick-form');if(!f)return;const aid=f.elements.accountId.value,balance=balances()[aid],amount=Number(f.elements.amount.value),node=document.getElementById('quick-balance-preview');if(!node)return;if(balance===undefined){node.textContent='';return;}const delta=Number.isFinite(amount)&&amount>0?(f.elements.type.value==='income'?amount:-amount):0;node.innerHTML=`${esc(accName(aid))}: ${money(balance)} <span>→ ${money(round(balance+delta))}</span>${balance+delta<-.001?'<small class="negative"> Balance below zero</small>':''}`;}
  function isPossibleDuplicate(record,ignoreId=null){return data.transactions.some(t=>t.id!==ignoreId&&t.type===record.type&&t.accountId===record.accountId&&t.toAccountId===record.toAccountId&&Number(t.amount)===Number(record.amount)&&t.category===record.category&&Math.abs(new Date(t.occurredAt).getTime()-new Date(record.occurredAt).getTime())<=120000);}
  function saveQuick(f){const v=Object.fromEntries(new FormData(f));if(!['expense','income'].includes(v.type))throw Error('Choose income or expense.');if(!byId('accounts',v.accountId))throw Error('Choose an existing account.');if(v.category==='Debt repayment')throw Error('Record pay-later repayments from the Pay Later page.');const amount=requirePositive(v.amount);const now=document.getElementById('quick-now')?.checked;const occurredAt=now?new Date().toISOString():toIso(v.customDate||'');const record={id:uid(),type:v.type,amount,accountId:v.accountId,toAccountId:null,category:(v.category||'Other').trim(),note:(v.note||'').trim(),occurredAt,debtId:null};if(isPossibleDuplicate(record)&&!confirm('A very similar transaction was entered within the last two minutes. Save it again anyway?'))return;mutate([{kind:'transactions',record}]);toast(`${v.type==='income'?'Income':'Expense'} saved to ${accName(v.accountId)} · ${money(amount)}`);const input=document.getElementById('quick-amount');if(input){input.value='';document.getElementById('quick-note').value='';refreshQuickBalance();input.focus();}}
  function adjustmentAmountText(t){return (t.amount>=0?'+':'−')+money(Math.abs(t.amount));}
  function renderOverview(){const w=wealth(),tx=monthTx(),t=totals(tx),save=t.income-t.expense;return `${heading('FINANCIAL OVERVIEW','Your money, at a glance.','Everything you own, owe and spend — all in one place.',`${button(icon('plus')+' Add transaction','new-transaction','btn-primary')}`)}${banner()}${phoneInboxNotice()}${quickEntry()}${availablePanel()}<div class="grid-4">${metric('wallet','purple','Total Assets',money(w.assets),`${data.accounts.length} account${data.accounts.length!==1?'s':''} tracked`)}${metric('trending-up','green','Net Wealth',money(w.net),'Assets minus outstanding pay-later')}${metric('arrow-down-left','gold','Cash In · This Month',money(t.income),`Cash out ${money(t.expense)}`)}${metric('target',save>=0?'green':'red','Monthly Savings',money(save),`Income − expenses`,save>=0?'positive':'negative')}</div><div class="dashboard-columns"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Daily Spending</h2><div class="panel-sub">Last ${window.innerWidth<=650?7:14} days · money out</div></div>${button('View all '+icon('chevron-right','small-ico'),'go-transactions','btn-sm btn-light')}</div>${spendingBars()}</section><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Where Your Money Goes</h2><div class="panel-sub">Expense breakdown · this month</div></div></div>${spendingDonut(tx)}</section></div><div class="bottom-grid"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Recent Activity</h2><div class="panel-sub">Your latest recorded events</div></div><button class="panel-link" data-nav="transactions">See all ${icon('chevron-right','small-ico')}</button></div>${data.transactions.length?`<div class="transaction-list">${latestTx().slice(0,5).map(txRow).join('')}</div>`:empty('🧾','No activity yet','Log your first expense, income or transfer.','Add transaction','new-transaction')}</section><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Your Accounts</h2><div class="panel-sub">Live calculated balances</div></div><button class="panel-link" data-nav="accounts">All accounts ${icon('chevron-right','small-ico')}</button></div>${data.accounts.length?`<div class="account-summary">${data.accounts.slice(0,4).map(accountSmall).join('')}</div>`:empty('🏦','No accounts yet','Add cash, bank, e-wallet or investment accounts.','Add account','new-account')}<div class="callout">${icon('target')}<div><strong>Build your savings</strong><p>Set targets and track how close you are.</p></div><button data-nav="goals">Explore</button></div></section></div>${billOverview()}${bottomSummary()}`;}
  // V4: Bill schedules are stored inside the existing protected Supabase settings row.
  // This avoids changing the user's existing SQL table / Row Level Security policies.
  const billSchedules=()=>Array.isArray(data.settings?.billSchedules)?data.settings.billSchedules.filter(b=>b&&typeof b.id==='string'):[];
  const billSkips=()=>data.settings?.billSkippedOccurrences&&typeof data.settings.billSkippedOccurrences==='object'?data.settings.billSkippedOccurrences:{};
  const billTypes=[['subscription','Subscription'],['bill','Bill'],['renewal','Renewal']];
  const billIntervals=[['once','One time'],['weekly','Weekly'],['monthly','Monthly'],['quarterly','Every 3 months'],['halfyear','Every 6 months'],['yearly','Yearly']];
  const billFrequency=r=>Object.fromEntries(billIntervals)[r]||'One time';
  const billTypeName=r=>Object.fromEntries(billTypes)[r]||'Bill';
  function addDays(day,n){const [y,m,d]=day.split('-').map(Number);const dt=new Date(Date.UTC(y,m-1,d+n,12));return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}-${String(dt.getUTCDate()).padStart(2,'0')}`;}
  function billDate(b,i){const d=b.firstDueDate;if(!/^\d{4}-\d{2}-\d{2}$/.test(d||''))return null;
    if(b.frequency==='once')return i===0?d:null;
    if(b.frequency==='weekly')return addDays(d,i*7);
    const months={monthly:1,quarterly:3,halfyear:6,yearly:12}[b.frequency];return months?addMonths(d,i*months):null;
  }
  function paidBillOccurrences(b){return new Set(data.transactions.filter(t=>t.type==='expense'&&t.billId===b.id&&t.billDue).map(t=>t.billDue));}
  function nextBillDue(b){if(b.paused)return null;
    const paid=paidBillOccurrences(b),skipped=new Set(billSkips()[b.id]||[]);
    for(let i=0;i<2400;i++){const day=billDate(b,i);if(!day)return null;if(!paid.has(day)&&!skipped.has(day))return {day,days:diffDays(day,today())};}
    return null;
  }
  function dueBills(){return billSchedules().filter(b=>!b.paused).map(b=>({...b,next:nextBillDue(b)})).filter(b=>b.next).sort((a,b)=>a.next.day.localeCompare(b.next.day));}
  function dueStatus(next){return next.days<0?['Overdue','danger']:next.days===0?['Due today','warning']:next.days<=7?['Due soon','warning']:['Upcoming','neutral'];}
  function billOverview(){const list=dueBills(),soon=list.filter(b=>b.next.days<=7),item=list[0];return `<section class="panel bills-overview"><div class="panel-head"><div><h2 class="panel-title">${icon('calendar','small-ico')} Bills &amp; Renewals</h2><div class="panel-sub">Subscriptions and payment reminders · nothing is charged automatically</div></div><button class="panel-link" data-nav="bills">Manage ${icon('chevron-right','small-ico')}</button></div>${!billSchedules().length?`<div class="bills-empty-inline"><span class="bill-illustration">🗓️</span><div><strong>No subscriptions or bills added yet</strong><p>Whenever you have one, add its amount and first due date. Your balance will not change until you record the payment.</p></div>${button(icon('plus')+' Add later','new-bill','btn-ghost btn-sm')}</div>`:`<div class="bills-home-stats"><div><span>Active reminders</span><strong>${dueBills().length}</strong></div><div><span>Due / overdue within 7 days</span><strong class="${soon.length?'bill-alert':''}">${soon.length}</strong></div><div><span>Next due</span><strong>${item?prettyDay(item.next.day):'Nothing scheduled'}</strong></div></div>${item?`<div class="bill-inline-next"><span>${esc(item.name)} · ${billTypeName(item.type)}</span><strong>${money(item.amount)}</strong><span class="mini-status ${dueStatus(item.next)[1]}">${dueStatus(item.next)[0]}</span></div>`:''}`}</section>`;}
  function renderBills(){const list=billSchedules(),upcoming=dueBills(),soon=upcoming.filter(b=>b.next.days>=0&&b.next.days<=30),late=upcoming.filter(b=>b.next.days<0),active=list.filter(b=>!b.paused).length;
    const visible=list.filter(b=>billFilter==='all'||(billFilter==='active'&&!b.paused)||(billFilter==='paused'&&b.paused));
    return `${heading('KEEP THE DATES IN VIEW','Subscriptions, Bills & Renewals','Add your own commitments when you have them. No sample bills have been created.',button(icon('plus')+' Add subscription / bill','new-bill','btn-primary'))}${banner()}<div class="grid-4">${metric('calendar','purple','Scheduled Items',String(list.length),'Includes paused items')}${metric('check','green','Active Reminders',String(active),'Tracking due dates')}${metric('info','red','Overdue',String(late.length),'Unpaid scheduled occurrences')}${metric('wallet','gold','Upcoming · 30 Days',money(soon.reduce((t,b)=>t+Number(b.amount||0),0)),'Planned amount, not deducted')}</div><div class="bill-hint">${icon('info')} <span><strong>Manual tracking only.</strong> Adding a subscription, bill or renewal does not automatically deduct money from your accounts. When you pay, choose <strong>Record payment</strong> to create one actual expense. Reminders appear while WealthFlow is open; no email or push notifications are sent.</span></div><div class="bills-toolbar"><h2 class="section-heading">Your schedule</h2><div><label for="bill-filter" class="sr-only">Filter schedules</label><select class="field-inline" id="bill-filter"><option value="all" ${billFilter==='all'?'selected':''}>All schedules</option><option value="active" ${billFilter==='active'?'selected':''}>Active</option><option value="paused" ${billFilter==='paused'?'selected':''}>Paused</option></select></div></div>${!list.length?`<div class="bill-empty-state"><div class="bill-empty-art">🗓️</div><h3>No bills or subscriptions yet</h3><p>You're all set. When you start a subscription, receive a bill or need to remember a renewal, add it here. Until then, this section stays empty.</p>${button(icon('plus')+' Add your first item','new-bill','btn-primary')}</div>`:!visible.length?empty('🔎','Nothing in this filter','Choose another filter to see your schedules.'):`<div class="bill-card-grid">${visible.map(b=>{const next=nextBillDue(b),status=b.paused?['Paused','neutral']:next?dueStatus(next):['Completed','neutral'];const payments=data.transactions.filter(t=>t.type==='expense'&&t.billId===b.id).length;return `<article class="bill-card"><div class="bill-card-top"><div class="bill-avatar">${b.type==='subscription'?'🔄':b.type==='renewal'?'📅':'🧾'}</div><div class="bill-card-title"><strong>${esc(b.name)}</strong><span>${esc(billTypeName(b.type))} · ${esc(billFrequency(b.frequency))}</span></div><span class="mini-status ${status[1]}">${status[0]}</span></div><div class="bill-amount">${money(b.amount)}</div><div class="bill-details"><div><span>${next?'Next payment':'Schedule'}</span><strong>${next?prettyDay(next.day):b.paused?'Paused':'Completed'}</strong></div><div><span>Default account</span><strong>${b.accountId?esc(accName(b.accountId)):'Choose when paying'}</strong></div><div><span>Recorded payments</span><strong>${payments}</strong></div></div>${b.notes?`<p class="bill-notes">${esc(b.notes)}</p>`:''}<div class="bill-card-actions">${next&&!b.paused?button('Record payment','pay-bill','btn-primary btn-sm',`data-id="${esc(b.id)}"`):''}${next&&!b.paused?button('Skip this due date','skip-bill','btn-light btn-sm',`data-id="${esc(b.id)}"`):''}${button(b.paused?'Resume':'Pause', 'toggle-bill', 'btn-light btn-sm',`data-id="${esc(b.id)}"`)}<button type="button" class="btn btn-icon" aria-label="Edit ${esc(b.name)}" data-action="edit-bill" data-id="${esc(b.id)}">${icon('edit','small-ico')}</button><button type="button" class="btn btn-icon" aria-label="Delete ${esc(b.name)}" data-action="delete-bill" data-id="${esc(b.id)}">${icon('trash','small-ico')}</button></div></article>`}).join('')}</div>`}<div class="bill-end-note">Tip: Your phone and computer will share these schedules through your current cloud account. Pausing a schedule stops due-date reminders without deleting past payment transactions.</div>`;
  }
  function saveBill(v){const id=editingId||uid(),existing=billSchedules().find(b=>b.id===id),name=(v.name||'').trim();if(!name||name.length>90)throw Error('Please enter a name (up to 90 characters).');if(!billTypes.some(x=>x[0]===v.type))throw Error('Choose a valid item type.');if(!billIntervals.some(x=>x[0]===v.frequency))throw Error('Choose a repeat schedule.');if(!/^\d{4}-\d{2}-\d{2}$/.test(v.firstDueDate||'')||isNaN(Date.parse(v.firstDueDate+'T12:00:00+08:00')))throw Error('Choose a valid first due date.');const amount=requirePositive(v.amount);if(v.accountId&&!byId('accounts',v.accountId))throw Error('Choose an existing account or leave the account empty.');const b={...existing,id,name,type:v.type,amount,frequency:v.frequency,firstDueDate:v.firstDueDate,accountId:v.accountId||null,category:(v.category||'Bills & Utilities'),notes:(v.notes||'').trim().slice(0,180),paused:v.paused==='on'};
    if(existing&&data.transactions.some(t=>t.billId===id)&&(existing.firstDueDate!==b.firstDueDate||existing.frequency!==b.frequency)&&!confirm('Changing the original due date or frequency can change how past payments match this schedule. Continue?'))return;
    const schedules=billSchedules(),index=schedules.findIndex(x=>x.id===id);if(index>=0)schedules[index]=b;else schedules.push(b);mutate([{kind:'settings',record:{...data.settings,billSchedules:schedules}}]);closeModal();toast(existing?'Schedule updated.':'Schedule added. No money deducted.');
  }
  function saveBillPayment(v){const b=billSchedules().find(b=>b.id===v.billId),next=b&&nextBillDue(b);if(!b||!next||b.paused)throw Error('This item no longer has an active unpaid due date.');if(v.billDue!==next.day)throw Error('Due date changed. Reopen the payment form.');if(!byId('accounts',v.accountId))throw Error('Choose an account to pay from.');const amount=requirePositive(v.amount);const occurredAt=toIso(v.occurredAt);const tx={id:uid(),type:'expense',amount,accountId:v.accountId,toAccountId:null,category:b.category||'Bills & Utilities',note:(v.note||`Payment: ${b.name}`).trim().slice(0,140),occurredAt,debtId:null,billId:b.id,billDue:next.day};if(data.transactions.some(t=>t.type==='expense'&&t.billId===b.id&&t.billDue===next.day))throw Error('This due date was already recorded as paid.');mutate([{kind:'transactions',record:tx}]);closeModal();toast(`Payment recorded: ${money(amount)}. Next due date updated.`);
  }
  function bottomSummary(){const monthly=totals(monthTx()).expense,budget=Number(data.settings.monthlyBudget)||0,p=budget?Math.round(monthly/budget*100):0;const bills=data.debts.filter(d=>owed(d)>0).sort((a,b)=>nextDue(a).day.localeCompare(nextDue(b).day));const due=bills[0];return `<div class="bottom-grid"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Monthly Spending Budget</h2><div class="panel-sub">A little awareness goes a long way</div></div><button class="panel-link" data-nav="settings">Edit budget ${icon('chevron-right','small-ico')}</button></div><div class="card-pair"><strong style="font-size:18px;color:#2c3851">${money(monthly)}</strong><span>of ${money(budget)} budget</span></div><div class="progress ${p<95?'green':''}"><span style="width:${Math.min(p,100)}%"></span></div><div class="card-footer"><span>${p}% of monthly budget used</span><span class="${p>100?'negative':'positive'}">${p>100?'Over by '+money(monthly-budget):money(Math.max(0,budget-monthly))+' left'}</span></div></section><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Upcoming Pay Later</h2><div class="panel-sub">Stay ahead of installments</div></div><button class="panel-link" data-nav="debts">Manage ${icon('chevron-right','small-ico')}</button></div>${due?`<div class="account-small"><div class="account-badge" style="background:#fff0e5">🛍️</div><div class="account-small-info"><strong>${esc(due.merchant)}</strong><span>${esc(due.description||'Installment')}</span></div><strong class="account-small-amount">${money(nextDue(due).amount)}</strong></div><div class="card-footer"><span>Next due · ${prettyDay(nextDue(due).day)}</span><span class="mini-status ${nextDue(due).day<today()?'danger':'warning'}">${nextDue(due).day<today()?'Past due':'Upcoming'}</span></div>`:empty('🎉','No unpaid installments','You have no active pay-later debt recorded.','Add pay later','new-debt')}</section></div>`;}
  function accountSmall(a){const b=balances()[a.id]||0;return `<div class="account-small"><div class="account-badge" style="background:${a.color||'#f1efff'}">${iconAccount(a.type)}</div><div class="account-small-info"><strong>${esc(a.name)}</strong><span>${labelAccount(a.type)}</span></div><strong class="account-small-amount">${money(b)}</strong></div>`;}
  function txRow(t){const amt=t.type==='adjustment'?adjustmentAmountText(t):(t.type==='income'?'+':t.type==='expense'?'−':'')+money(t.amount);return `<div class="tx-row"><div class="tx-icon ${esc(t.type)}">${txEmoji(t)}</div><div class="tx-info"><div class="tx-name">${esc(t.note||t.category||'Transfer')}</div><div class="tx-meta">${esc(t.type==='transfer'?`${accName(t.accountId)} → ${accName(t.toAccountId)}`:`${t.category||'Other'} · ${accName(t.accountId)}`)} · ${formatDate(t.occurredAt,true)}</div></div><div class="tx-amount ${esc(t.type)}">${amt}</div><div class="tx-menu">${t.type==='adjustment'?'':`<button class="btn btn-icon" aria-label="Repeat as new entry" title="Repeat this entry" data-action="repeat-transaction" data-id="${t.id}">${icon('refresh','small-ico')}</button><button class="btn btn-icon" aria-label="Edit transaction" data-action="edit-transaction" data-id="${t.id}">${icon('edit','small-ico')}</button>`}</div></div>`;}
  function spendingBars(){const count=window.innerWidth<=650?7:14;const d=Array.from({length:count},(_,i)=>{const x=new Date(Date.now()-(count-1-i)*86400000);return{day:ymd(x),amount:0}});const index=Object.fromEntries(d.map((x,i)=>[x.day,i]));for(const t of data.transactions)if(t.type==='expense'&&index[ymd(t.occurredAt)]!==undefined)d[index[ymd(t.occurredAt)]].amount+=Number(t.amount);const max=Math.max(...d.map(x=>x.amount),1),nice=Math.ceil(max/100)*100||100;const bars=d.map((x,i)=>{const spacing=630/count;const barWidth=Math.min(35,spacing*.62);const xPos=51+i*spacing+(spacing-barWidth)/2;const h=(x.amount/nice)*156;const height=Math.max(h,x.amount?3:0);const lab=x.day.slice(8);return `<g><title>${esc(x.day)}: ${money(x.amount)}</title><rect x="${xPos}" y="${185-height}" width="${barWidth}" height="${height}" rx="5" class="bar-item ${i===13?'active':''}"/><text class="bar-label" x="${xPos+barWidth/2}" y="210" text-anchor="middle">${lab}</text></g>`}).join('');return `<svg class="bar-chart" viewBox="0 0 695 224" role="img" aria-label="Daily expenses for the last ${count} days">${[0,1,2,3].map(i=>`<line class="gridline" x1="48" y1="${185-i*50}" x2="680" y2="${185-i*50}"/><text class="bar-tick" x="38" y="${189-i*50}" text-anchor="end">${shortMoney(nice*i/3).replace('RM ','')}</text>`).join('')}${bars}</svg><div class="chart-caption">Spending by day (MYT) · Hover on bars to see amounts</div>`;}
  function spendingDonut(txs){const by={};for(const t of txs)if(t.type==='expense')by[t.category||'Other']=(by[t.category||'Other']||0)+Number(t.amount);const values=Object.entries(by).sort((a,b)=>b[1]-a[1]);const grand=values.reduce((s,v)=>s+v[1],0);if(!grand)return empty('🍩','Nothing to break down','Record an expense this month to see the category chart.');let start=0;const stops=[];for(const [name,amount] of values){const end=start+amount/grand*100;stops.push(`${categoryColor(name)} ${start}% ${end}%`);start=end;}return `<div class="pie-area"><div class="donut" style="background:conic-gradient(${stops.join(',')})" role="img" aria-label="Spending by category"><div class="donut-center"><strong>${shortMoney(grand)}</strong><span>Total spent</span></div></div><div class="legend">${values.slice(0,6).map(([cat,amount])=>`<div class="legend-item"><i class="legend-dot" style="background:${categoryColor(cat)}"></i><span class="legend-name" title="${esc(cat)}">${esc(cat)}</span><span class="legend-value">${Math.round(amount/grand*100)}%</span></div>`).join('')}${values.length>6?`<div class="mini-empty">+${values.length-6} more categories</div>`:''}</div></div>`;}
  function renderTransactions(){let list=latestTx();if(txFilter!=='all')list=list.filter(t=>t.type===txFilter);if(txMonth!=='all')list=list.filter(t=>mon(t.occurredAt)===txMonth);if(txAccount!=='all')list=list.filter(t=>t.accountId===txAccount||t.toAccountId===txAccount);if(txSearch)list=list.filter(t=>[t.note,t.category,accName(t.accountId),accName(t.toAccountId)].join(' ').toLowerCase().includes(txSearch.toLowerCase()));const r=totals(list),months=[...new Set(data.transactions.map(t=>mon(t.occurredAt)))].sort().reverse();return `${heading('YOUR MONEY MOVEMENT','Transactions','A clear timeline of every cash-in, cash-out and account transfer.',button(icon('plus')+' Add transaction','new-transaction','btn-primary'))}${banner()}${phoneInbox()}${quickEntry()}<div class="grid-4">${metric('arrow-down-left','green','Cash In',money(r.income),'For selected records')}${metric('arrow-up-right','red','Cash Out',money(r.expense),'For selected records')}${metric('target','purple','Net Cash Flow',money(r.income-r.expense),'Transfers excluded')}${metric('arrow-left-right','gold','Entries',String(list.length),'Recorded events')}</div><h2 class="section-heading">Your activity</h2><div class="data-panel"><div class="toolbar"><div class="search-wrap">${icon('search')}<input class="field-inline" id="tx-search" type="search" placeholder="Search by event, category, account..." value="${esc(txSearch)}" aria-label="Search transactions"></div><select id="tx-type-filter" class="field-inline" aria-label="Filter type"><option value="all">All types</option><option value="expense" ${txFilter==='expense'?'selected':''}>Expenses</option><option value="income" ${txFilter==='income'?'selected':''}>Income</option><option value="transfer" ${txFilter==='transfer'?'selected':''}>Transfers</option><option value="adjustment" ${txFilter==='adjustment'?'selected':''}>Balance corrections</option></select><select id="tx-account-filter" class="field-inline" aria-label="Filter account"><option value="all">All accounts</option>${accountOptions(txAccount)}</select><select id="tx-month-filter" class="field-inline" aria-label="Filter month"><option value="all">All dates</option>${months.map(m=>`<option value="${m}" ${m===txMonth?'selected':''}>${m}</option>`).join('')}</select>${button(icon('download')+' CSV','export-csv','btn-light')}</div>${list.length?`<div class="table-wrap"><table class="money-table"><thead><tr><th>Event</th><th>Type</th><th>Account</th><th>Date & time (MYT)</th><th class="align-right">Amount</th><th></th></tr></thead><tbody>${list.map(t=>`<tr><td><div class="strong">${esc(t.note||t.category||'Transfer')}</div><div class="muted" style="font-size:11px;margin-top:4px">${esc(t.category||'')}</div></td><td><span class="type-pill ${esc(t.type)}">${esc(t.type)}</span></td><td>${esc(accName(t.accountId))}${t.type==='transfer'?' → '+esc(accName(t.toAccountId)):''}</td><td>${formatDate(t.occurredAt,true)}</td><td class="align-right"><strong class="${t.type==='income'?'positive':t.type==='expense'?'negative':''}">${t.type==='adjustment'?adjustmentAmountText(t):(t.type==='income'?'+':t.type==='expense'?'−':'')+money(t.amount)}</strong></td><td><div class="actions" style="flex-wrap:nowrap">${t.type==='adjustment'?'':`<button class="btn btn-icon" data-action="repeat-transaction" data-id="${t.id}" title="Repeat as new transaction" aria-label="Repeat">${icon('refresh','small-ico')}</button><button class="btn btn-icon" data-action="edit-transaction" data-id="${t.id}" aria-label="Edit">${icon('edit','small-ico')}</button>`}<button class="btn btn-icon" data-action="delete-transaction" data-id="${t.id}" aria-label="Delete">${icon('trash','small-ico')}</button></div></td></tr>`).join('')}</tbody></table></div>`:empty('🧾','No matching transactions','Add an event or change your filters.','New transaction','new-transaction')}</div>`;}
  function renderAccounts(){const bals=balances();const types=['cash','bank','ewallet','investment','other'];return `${heading('ALL YOUR MONEY','Your Accounts','Cash, bank accounts, e-wallets and investment accounts, calculated together.',`${button(icon('arrow-left-right')+' Transfer','new-transfer','btn-light')}${button(icon('plus')+' Add account','new-account','btn-primary')}`)}${banner()}${availablePanel()}<div class="grid-4">${metric('wallet','purple','Total Assets',money(wealth().assets),'All accounts combined')}${metric('landmark','green','Bank Balances',money(data.accounts.filter(a=>a.type==='bank').reduce((s,a)=>s+(bals[a.id]||0),0)),'Bank accounts')}${metric('chart','gold','Invested Balance',money(data.accounts.filter(a=>a.type==='investment').reduce((s,a)=>s+(bals[a.id]||0),0)),'Investment-type accounts')}${metric('credit-card','red','Outstanding Debt',money(totalDebt()),'Liabilities deducted from net wealth')}</div><h2 class="section-heading">All accounts</h2><p class="section-note">Choose which accounts count as usable money. Investments are always excluded from the usable-money chart, but still count toward total wealth.</p>${data.accounts.length?`<div class="account-grid">${[...data.accounts].sort((a,b)=>types.indexOf(a.type)-types.indexOf(b.type)).map(a=>`<div class="account-card"><div class="account-card-top"><div class="account-card-icon" style="background:${a.color||'#f0edff'}">${iconAccount(a.type)}</div><div class="account-actions"><button class="btn btn-icon" data-action="edit-account" data-id="${a.id}" aria-label="Edit account">${icon('edit','small-ico')}</button><button class="btn btn-icon" data-action="delete-account" data-id="${a.id}" aria-label="Delete account">${icon('trash','small-ico')}</button></div></div><h3>${esc(a.name)}</h3><div class="account-balance">${money(bals[a.id])}</div><div class="detail">${esc(labelAccount(a.type))} · Starting ${money(a.openingBalance)}</div><div class="account-tools"><button type="button" class="btn btn-sm ${isUsableAccount(a)?'btn-usable-on':'btn-usable-off'}" data-action="toggle-usable" data-id="${a.id}" ${a.type==='investment'?'disabled title="Investments are never counted as usable cash"':''}>${a.type==='investment'?'🔒 Investment excluded':isUsableAccount(a)?'✓ Count as usable':'＋ Include as usable'}</button><button type="button" class="btn btn-sm btn-light" data-action="account-history" data-id="${a.id}">History</button><button type="button" class="btn btn-sm btn-ghost" data-action="match-balance" data-id="${a.id}">Match balance</button></div></div>`).join('')}</div>`:empty('🏦','Start with your first account','For example: Cash Wallet, Maybank, CIMB, TNG eWallet or ASNB.','Add account','new-account')}<p class="section-note" style="margin-top:20px">Balances = starting balance + income − expenses ± transfers. Moving money between your own accounts does not count as income or spending. <strong>Match balance</strong> creates a separately labeled correction if your bank or wallet shows a different amount; it does not change your spending charts.</p>`;}
  function investmentYield(i){const days=Math.max(0,diffDays(i.maturityDate,i.startDate));return round(Number(i.principal)*(Number(i.rate)||0)/100*days/365);}
  function renderInvestments(){const list=[...data.investments].sort((a,b)=>(a.maturityDate||'').localeCompare(b.maturityDate||'')),active=list.filter(i=>i.status!=='matured'),principal=active.reduce((s,i)=>s+Number(i.principal),0),yieldAmount=active.reduce((s,i)=>s+investmentYield(i),0);const upcoming=active.filter(i=>i.maturityDate>=today()).slice(0,1)[0];return `${heading('GROW YOUR MONEY','Investment Tracker','Record each placement, its duration, maturity date and expected return.',button(icon('plus')+' Add investment','new-investment','btn-primary'))}${banner()}<div class="grid-4">${metric('chart','purple','Tracked Principal',money(principal),'Active investment records')}${metric('trending-up','green','Est. Simple Return',money(yieldAmount),'Illustrative, not guaranteed')}${metric('calendar','gold','Active Investments',String(active.length),'Individual placements')}${metric('target','red','Next Maturity',upcoming?prettyDay(upcoming.maturityDate):'—','Based on entered maturity dates')}</div><h2 class="section-heading">Your placements</h2>${list.length?`<div class="feature-grid">${list.map(i=>{const days=diffDays(i.maturityDate,today()),done=i.status==='matured',matured=!done&&days<0;return `<div class="investment-card"><div class="card-top"><div><h3>${esc(i.name)}</h3><p>${esc(accName(i.accountId))} · ${esc(i.category||'Other')}</p></div><span class="mini-status ${done?'neutral':matured?'warning':''}">${done?'Closed':matured?'Maturity reached':'Active'}</span></div><div class="card-amount">${money(i.principal)}</div><div class="card-pair"><span>Estimated simple return</span><strong class="positive">+ ${money(investmentYield(i))}</strong></div><div class="card-pair"><span>Annual rate (entered)</span><strong>${Number(i.rate)||0}%</strong></div><div class="card-pair"><span>Start</span><strong>${prettyDay(i.startDate)}</strong></div><div class="card-pair"><span>Maturity</span><strong>${prettyDay(i.maturityDate)}</strong></div><div class="card-footer"><span>${done?'Marked as completed':matured?'Maturity date has passed':days+' days to maturity'}</span><div class="actions">${!done?`<button class="btn btn-sm btn-ghost" data-action="mature-investment" data-id="${i.id}">Mark closed</button>`:''}<button class="btn btn-icon" data-action="edit-investment" data-id="${i.id}" aria-label="Edit">${icon('edit','small-ico')}</button><button class="btn btn-icon" data-action="delete-investment" data-id="${i.id}" aria-label="Delete">${icon('trash','small-ico')}</button></div></div></div>`}).join('')}</div>`:empty('🌱','No investments yet','Track fixed deposits, ASNB, or any placement with its own 6-month, 12-month or custom end date.','Add investment','new-investment')}<div class="banner gold" style="margin-top:21px">${icon('info')}<span><strong>Counting wealth correctly:</strong> Investment holdings are already reflected in the selected investment account's balance. Creating a placement can transfer money from a funding account. Maturity and returns are not automatically deposited; record the real cash movement when it happens.</span></div>`;}
  function renderDebts(){const list=[...data.debts].sort((a,b)=>nextDue(a).day.localeCompare(nextDue(b).day)),open=list.filter(d=>owed(d)>0),paid=list.reduce((s,d)=>s+paidForDebt(d),0),owedTotal=totalDebt(),dueSoon=open.filter(d=>diffDays(nextDue(d).day,today())<=7).length;return `${heading('STAY ON TOP OF BILLS','Pay Later & Installments','Keep Shopee SPayLater and other buy-now-pay-later balances visible.',button(icon('plus')+' Add pay later','new-debt','btn-primary'))}${banner()}<div class="grid-4">${metric('credit-card','red','Remaining to Pay',money(owedTotal),'Included as liability')}${metric('check','green','Payments Tracked',money(paid),'Includes previously paid amounts')}${metric('calendar','gold','Due Within 7 Days',String(dueSoon),'Includes overdue plans')}${metric('target','purple','Active Plans',String(open.length),'Installments outstanding')}</div><h2 class="section-heading">Payment plans</h2>${list.length?`<div class="feature-grid">${list.map(d=>{const remain=owed(d),n=nextDue(d),p=d.total>0?100*paidForDebt(d)/d.total:100,late=n.day<today()&&remain>0;return `<div class="debt-card"><div class="card-top"><div><h3>${esc(d.merchant)}</h3><p>${esc(d.description||'Purchase or balance')}</p></div><span class="mini-status ${!remain?'neutral':late?'danger':'warning'}">${!remain?'Paid off':late?'Past due':'Active'}</span></div><div class="card-amount">${money(remain)}</div><div class="card-pair"><span>Remaining of ${money(d.total)}</span><strong>${Math.round(Math.min(100,p))}% paid</strong></div><div class="progress ${p<100?'':'green'}"><span style="width:${Math.min(100,p)}%"></span></div><div class="card-pair" style="margin-top:17px"><span>Installments</span><strong>${Number(d.installments)} months</strong></div><div class="card-pair"><span>${remain?'Next estimated due':'Status'}</span><strong>${remain?prettyDay(n.day):'Complete'}</strong></div><div class="card-footer"><div class="actions">${remain?`<button class="btn btn-sm btn-primary" data-action="pay-debt" data-id="${d.id}">Record payment</button>`:''}<button class="btn btn-icon" data-action="edit-debt" data-id="${d.id}" aria-label="Edit">${icon('edit','small-ico')}</button><button class="btn btn-icon" data-action="delete-debt" data-id="${d.id}" aria-label="Delete">${icon('trash','small-ico')}</button></div></div></div>`}).join('')}</div>`:empty('🛍️','Nothing to pay later','Add an installment plan and see your outstanding liability and next due date.','Add pay later','new-debt')}<div class="banner gold" style="margin-top:21px">${icon('info')}<span><strong>Cash-basis tracking:</strong> Adding a pay-later purchase increases your outstanding debt, but does not withdraw cash. Each repayment records an actual expense and reduces your liability. Due dates are estimated from your payment schedule; check your provider's statement for the official due date.</span></div>`;}
  function renderGoals(){const list=data.goals,active=list.length,reached=list.filter(g=>goalCurrent(g)>=g.target).length,goalTotal=list.reduce((s,g)=>s+Number(g.target),0),savedTotal=list.reduce((s,g)=>s+Math.max(0,goalCurrent(g)),0);return `${heading('FUTURE YOU, FUNDED','Savings Goals','Turn plans into progress — holidays, emergency funds, and more.',button(icon('plus')+' New savings goal','new-goal','btn-primary'))}${banner()}<div class="grid-4">${metric('target','purple','Savings Goals',String(active),'Personal milestones')}${metric('wallet','green','Tracked Progress',money(savedTotal),'Across all savings goals')}${metric('chart','gold','Total Targets',money(goalTotal),'Your combined goals')}${metric('check','green','Goals Reached',String(reached),'Targets met')}</div><h2 class="section-heading">Your goals</h2>${list.length?`<div class="feature-grid">${list.map(g=>{const amount=goalCurrent(g),p=Math.max(0,Math.min(100,amount/g.target*100));return `<div class="goal-card"><div class="card-top"><div><h3>${esc(g.emoji||'🎯')} ${esc(g.name)}</h3><p>${g.accountId?'Linked to '+esc(accName(g.accountId)):'Manual progress tracker'} · ${esc(g.category||'General')}</p></div><span class="mini-status ${p>=100?'':'neutral'}">${p>=100?'Reached':'In progress'}</span></div><div class="card-amount">${money(amount)}</div>${g.reservedForSpending?`<p class="reserve-label">🔒 ${money(g.reservedAmount||0)} earmarked from usable money</p>`:''}<div class="card-pair"><span>Target ${money(g.target)}</span><strong>${Math.round(p)}%</strong></div><div class="progress green"><span style="width:${p}%"></span></div><div class="card-footer"><span>${g.deadline?'Goal date: '+prettyDay(g.deadline):'No deadline'}</span><div class="actions"><button class="btn btn-icon" data-action="edit-goal" data-id="${g.id}" aria-label="Edit">${icon('edit','small-ico')}</button><button class="btn btn-icon" data-action="delete-goal" data-id="${g.id}" aria-label="Delete">${icon('trash','small-ico')}</button></div></div></div>`}).join('')}</div>`:empty('🎯','What are you saving for?','Create a goal and link it to a bank account, or track progress manually.','Create a goal','new-goal')}<p class="section-note" style="margin-top:19px">A linked goal displays the current balance of its selected account. A manually tracked goal is only a progress note and does not create money or affect net wealth. Avoid linking multiple goals to the same account if you want their combined total to represent distinct savings.</p>`;}
  function renderSettings(){const cloudReady=!!(config.url&&config.key),connected=!!auth?.access_token;return `${heading('YOUR PREFERENCES','Settings & Cloud Sync','Make this tracker yours, back up your records and connect your devices.')}${banner()}<div class="settings-grid"><section class="setting-block setting-wide"><h3>${icon('cloud')} Multi-device sync</h3><p>Use the same Supabase-hosted account on your phone and computer. Updates sync between both while online; changes made offline will retry once connected.</p>${connected?`<div class="sync-account"><div><strong>${esc(auth.user?.email||'Signed in')}</strong><span>Cloud account connected · ${esc(syncStatus)} · ${ops.length} queued change(s)</span></div><span class="mini-status">Connected</span></div><div class="settings-actions">${button(icon('refresh')+' Sync now','sync-now','btn-ghost')}${button(icon('log-out')+' Sign out','sign-out','btn-light')}</div>`:cloudReady?`<div class="settings-actions">${button(icon('cloud')+' Sign in or register','open-auth','btn-primary')}${button('Change cloud connection','edit-cloud','btn-light')}</div>`:`<div class="banner gold">${icon('info')}<span>A Supabase project is needed for private cloud storage. The setup guide is included with the app files.</span></div>${button(icon('cloud')+' Connect cloud','edit-cloud','btn-primary')}`}<div class="note-box" style="margin-top:15px">Never enter a Supabase <strong>service_role</strong> or secret API key here. Only use the public <strong>publishable / anon</strong> key. The SQL setup enables per-user database security. Financial data may be saved in this browser to support offline use. Sign out on shared devices; for stronger protection use a trusted personal device. The Supabase project owner can access stored records.</div></section><section class="setting-block"><h3>Monthly spending budget</h3><p>Get a clear indication of how much of your chosen monthly limit you have used.</p><form id="budget-form"><div class="form-row"><label class="form-label" for="budget-value">Budget (MYR)</label><input id="budget-value" name="monthlyBudget" class="form-input" type="number" min="1" step="0.01" required value="${Number(data.settings.monthlyBudget)||0}"></div><button class="btn btn-primary" type="submit">Save budget</button></form></section><section class="setting-block"><h3>Install on your phone</h3><p>Android: open the hosted website in Chrome and choose “Install app” from the menu. iPhone: Safari → Share → Add to Home Screen.</p><div class="info-strip">${icon('check')} No app store required · Works offline</div></section><section class="setting-block"><h3>Backup & export</h3><p>Download all records as a JSON backup, or export your transaction list as CSV for Excel.</p><div class="settings-actions">${button(icon('download')+' Download backup','export-json','btn-light')}${button('Export CSV','export-csv','btn-light')}${button(icon('upload')+' Restore backup','import-json','btn-ghost')}</div><input type="file" id="import-file" accept=".json,application/json" hidden /></section><section class="setting-block setting-wide"><h3>Custom categories &amp; account types</h3><p>Create your own categories for daily spending, income, savings goals and investments, plus custom account types. Changes sync through your existing cloud Settings record. Removing a label does not delete any historical records.</p><form id="category-form" class="custom-category-form"><div class="form-row"><label class="form-label" for="custom-category-group">Add to</label><select class="form-input" id="custom-category-group" name="group">${CUSTOM_GROUPS.map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></div><div class="form-row"><label class="form-label" for="custom-category-name">New category name</label><input id="custom-category-name" class="form-input" name="name" maxlength="42" required placeholder="e.g. Parking, Holiday fund"></div><button class="btn btn-primary" type="submit">${icon('plus')} Add category</button></form><div class="custom-category-groups">${CUSTOM_GROUPS.map(([group,label])=>`<div><strong>${label}</strong><div class="category-tags">${customCats(group).length?customCats(group).map(name=>`<span class="category-tag">${esc(name)} <button type="button" data-action="remove-category" data-group="${group}" data-id="${esc(name)}" aria-label="Remove ${esc(name)}" title="Remove category">×</button></span>`).join(''):'<span class="hint">No custom entries yet</span>'}</div></div>`).join('')}</div></section><section class="setting-block"><h3>Time, currency & privacy</h3><p><a href="privacy.html">Privacy &amp; data use</a> · WealthFlow Beta</p><p>All values are assumed to be Malaysian ringgit (MYR). Event dates appear in Malaysia time (UTC+8). The live clock uses your device clock; cloud updates also have a server timestamp.</p><div class="info-strip"><span class="tag">MYR · RM</span><span class="tag">Asia/Kuala_Lumpur</span><span class="tag">No advertisements</span></div></section><section class="setting-block setting-wide"><h3>Data controls</h3><p>Delete all local records or remove individual entries elsewhere in the app. Clearing data while cloud-connected also deletes your saved cloud records.</p><div class="settings-actions">${button(icon('trash')+' Delete all financial records','clear-data','btn-danger')}</div>${connected?`<div class="danger-zone"><h4>Delete my account</h4><p>Permanently deletes your sign-in account and everything stored with it: all financial records, settings, and any phone auto-log items and key. This cannot be undone. Download a backup first if you want a copy. <a href="privacy.html#closing-your-account">What happens to your data</a></p><div class="settings-actions">${button(icon('trash')+' Delete my account','close-my-account','btn-danger')}</div></div>`:''}</section></div>`;}
  const accountOptions=(selected='',filter=null)=>data.accounts.filter(a=>!filter||filter(a)).map(a=>`<option value="${a.id}" ${a.id===selected?'selected':''}>${esc(a.name)} (${labelAccount(a.type)})</option>`).join('');
  const field=(label,name,type='text',value='',opts='')=>`<div class="form-row"><label class="form-label" for="field-${name}">${label}</label><input class="form-input" id="field-${name}" name="${name}" type="${type}" value="${esc(value)}" ${opts}></div>`;
  const select=(label,name,options,selected,extra='')=>`<div class="form-row"><label class="form-label" for="field-${name}">${label}</label><select class="form-input" id="field-${name}" name="${name}" ${extra}>${options.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(selected)?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`;
  const selectorAccounts=(label,name,selected,canEmpty=false,filter=null)=>`<div class="form-row"><label class="form-label" for="field-${name}">${label}</label><select class="form-input" id="field-${name}" name="${name}" ${canEmpty?'':'required'}>${canEmpty?'<option value="">No transfer / already counted</option>':''}${accountOptions(selected,filter)}</select></div>`;
  const footer=()=>`<div class="modal-footer"><button type="button" class="btn btn-light" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">${modalKind==='reconcile'?'Match balance':modalKind==='bill-payment'?'Record payment':editingId?'Save changes':'Save record'}</button></div>`;
  function openModal(kind,id=null,prefill={}){modalKind=kind;editingId=id;formTxType=prefill.type||byId('transactions',id)?.type||'expense';modalMarkup(prefill);}
  function closeModal(){modalKind=null;editingId=null;document.getElementById('modal-root').innerHTML='';}
  function modalMarkup(prefill={}){
    const kind=modalKind;const recordsKind=({transaction:'transactions',account:'accounts',investment:'investments',debt:'debts',goal:'goals'})[kind];const record=editingId&&recordsKind?byId(recordsKind,editingId):null;
    let title='',subtitle='',content='';
    if(kind==='transaction'){
      title=editingId?'Edit transaction':'New transaction';subtitle='Log the real date, amount and account involved.';
      const t={...record,...prefill}; const type=formTxType;const cats=type==='income'?earningCategories():spendingCategories();const catValues=[...new Set([...cats,t.category].filter(Boolean))];
      content=`${data.accounts.length?`<form id="entry-form"><div class="form-tab">${[['expense','Expense'],['income','Income'],['transfer','Transfer']].map(([v,l])=>`<button type="button" class="${v===type?'active':''}" data-action="switch-tx" data-type="${v}">${l}</button>`).join('')}</div><div class="form-grid">${field('Amount (RM)','amount','number',t.amount??'','min="0.01" step="0.01" required')}${field('Date & time (MYT)','occurredAt','datetime-local',t.occurredAt?(String(t.occurredAt).length===16?t.occurredAt:mytInput(t.occurredAt)):mytInput(),'required')}${selectorAccounts(type==='transfer'?'From account':'Account','accountId',t.accountId)}${type==='transfer'?selectorAccounts('To account','toAccountId',t.toAccountId||data.accounts.find(a=>a.id!==t.accountId)?.id||'',false,a=>a.id!==t.accountId):select('Category','category',[...catValues.map(x=>[x,x]),['__custom__','+ New category']],t.category|| (type==='income'?'Salary':'Food & Drinks'))}${type!=='transfer'?`<div class="form-row" id="custom-category-wrapper" style="display:none"><label class="form-label">Custom category name</label><input class="form-input" name="customCategory" maxlength="40" placeholder="e.g. Parking"></div>`:''}${field('Event / description','note','text',t.note??'','maxlength="140" placeholder="e.g. Lunch at café"')}${type==='expense'&&data.debts.length?select('Linked pay-later plan (optional)','debtId',[['','Not a pay-later payment'],...data.debts.map(d=>[d.id,d.merchant+(d.description?' — '+d.description:'')])],t.debtId||''):''}</div><div class="note-box">Transfers only move money between your accounts; they are not treated as income or expenses. Event time is shown in Malaysia time.</div>${footer()}</form>`:`${empty('🏦','Create an account first','You need at least one account before recording transactions.','Add account','new-account')}`}`;
    } else if(kind==='reconcile'){
      const a=byId('accounts',editingId);if(!a){closeModal();return;}
      const current=balances()[a.id]||0;title='Match account balance';subtitle='Correct your ledger to match the real bank or wallet amount.';
      content=`<form id="entry-form"><div class="reconcile-current"><span>Current WealthFlow balance · ${esc(a.name)}</span><strong>${money(current)}</strong></div><input type="hidden" name="accountId" value="${esc(a.id)}">${field('Actual balance shown in your account (RM)','actualBalance','number',current,'required step="0.01"')}${field('Date & time checked (MYT)','occurredAt','datetime-local',mytInput(),'required')}${field('Reason (optional)','note','text','Manual balance correction','maxlength="140"')}<div class="note-box">WealthFlow adds a <strong>balance correction</strong> equal to the difference. This changes your tracked wealth, but <strong>does not count as income or spending</strong>. If an expense is missing, record the actual transaction instead of correcting the balance.</div>${footer()}</form>`;
    } else if(kind==='account'){
      title=record?'Edit account':'Add an account';subtitle='Cash, bank, e-wallet, investment — all in one view.';const a=record||{};
      content=`<form id="entry-form">${field('Account name','name','text',a.name||'','maxlength="55" placeholder="e.g. Maybank Savings" required')}<div class="form-grid">${select('Account type','type',allAccountTypes(),a.type||'bank')}${field('Starting balance (RM)','openingBalance','number',a.openingBalance??0,'step="0.01" required')}</div><label class="check-row usable-checkbox"><input type="checkbox" name="usable" ${a.type==='investment'?'':a.usable!==false?'checked':''}><span>Include this account in Money You Can Use (investments are always excluded)</span></label><div class="note-box">Starting balance is the amount this account held <strong>before</strong> the transactions you enter. Do not include transaction amounts twice.</div>${footer()}</form>`;
    } else if(kind==='investment'){
      title=record?'Edit investment':'Add investment';subtitle='You control the principal, duration, account and rate.';const i=record||{},day=i.startDate||today(),end=i.maturityDate||addMonths(day,6);
      content=`${data.accounts.some(a=>a.type==='investment')?`<form id="entry-form">${field('Investment name','name','text',i.name||'','required maxlength="70" placeholder="e.g. 6-month Fixed Deposit"')}<div class="form-grid">${field('Principal (RM)','principal','number',i.principal??'','required min="0.01" step="0.01"')}${field('Annual interest / yield (%)','rate','number',i.rate??0,'min="0" step="0.001"')}${selectorAccounts('Investment account','accountId',i.accountId||data.accounts.find(a=>a.type==='investment')?.id,false,a=>a.type==='investment')}${!record?selectorAccounts('Fund from account (optional)','fundingAccountId','',true,a=>a.type!=='investment'):''}${field('Start date','startDate','date',day,'required')}${select('Duration','duration',[['6','6 months'],['12','12 months'],['3','3 months'],['24','24 months'],['custom','Custom date']],record?'custom':'6')}${field('Maturity date','maturityDate','date',end,'required')}${select('Status','status',[['active','Active'],['matured','Closed / matured']],i.status||'active')}${select('Investment category','category',[...new Set([...categoryChoices('investment',INVESTMENT_CATS),i.category].filter(Boolean))].map(x=>[x,x]),i.category||'Other')}</div><div class="note-box">For a new investment, choosing a funding account automatically records a transfer into the investment account. Choose “already counted” if you added an existing investment's balance manually. Return estimates use simple interest; no return is credited automatically.</div>${footer()}</form>`:empty('📈','Investment account needed','First add an account with type “Investment account” so principal is counted correctly.','Add account','new-account')}`;
    } else if(kind==='debt'){
      title=record?'Edit pay-later plan':'Add pay-later plan';subtitle='Track your installments without double counting cash spent.';const d=record||{};
      content=`<form id="entry-form">${field('Provider / merchant','merchant','text',d.merchant||'Shopee SPayLater','required maxlength="70"')}${field('Purchase / description','description','text',d.description||'','maxlength="100" placeholder="e.g. Laptop"')}<div class="form-grid">${field('Total amount owed originally (RM)','total','number',d.total??'','required min="0.01" step="0.01"')}${field('Number of installments','installments','number',d.installments??3,'required min="1" max="120" step="1"')}${field('First payment due','firstDueDate','date',d.firstDueDate||today(),'required')}${field('Already paid before tracking (RM)','paidBefore','number',d.paidBefore??0,'min="0" step="0.01"')}</div><div class="note-box">“Already paid” is historical context and does not deduct cash again. New payments can be recorded against your bank or wallet; these count as money out.</div>${footer()}</form>`;
    } else if(kind==='goal'){
      title=record?'Edit savings goal':'Create savings goal';subtitle='A small target is still a strong first step.';const g=record||{};
      content=`<form id="entry-form">${field('Goal name','name','text',g.name||'','required maxlength="70" placeholder="e.g. Emergency fund"')}<div class="form-grid">${field('Target amount (RM)','target','number',g.target??'','required min="0.01" step="0.01"')}${field('Target date (optional)','deadline','date',g.deadline||'')}${selectorAccounts('Link savings account (optional)','accountId',g.accountId||'',true)}${field('Manual saved amount (RM)','manualSaved','number',g.manualSaved??0,'min="0" step="0.01"')}${select('Savings category','category',[...new Set([...categoryChoices('goal',GOAL_CATS),g.category].filter(Boolean))].map(x=>[x,x]),g.category||'General')}${field('Emoji (optional)','emoji','text',g.emoji||'🎯','maxlength="8"')}${field('Amount earmarked from linked account (RM)','reservedAmount','number',g.reservedAmount??0,'min="0" step="0.01"')}</div><label class="check-row usable-checkbox"><input type="checkbox" name="reservedForSpending" ${g.reservedForSpending?'checked':''}><span>Reserve this goal's earmarked money (deduct from usable money)</span></label><div class="note-box">To reserve savings, link the actual cash/bank/e-wallet account holding the funds, enter the amount earmarked, then tick the checkbox. It will be <strong>deducted once</strong> from that account for the usable-money estimate. Other savings progress remains informational. When linked to an account, the goal uses that account's live balance. Manual saved amounts track progress only and do not alter actual wealth.</div>${footer()}</form>`;
    } else if(kind==='bill'){
      const b=billSchedules().find(x=>x.id===editingId)||{};title=editingId?'Edit subscription / bill':'Add subscription / bill';subtitle='Start empty and add items whenever you need them. No charges happen automatically.';
      const cats=[...new Set([...spendingCategories(),'Subscriptions','Bills & Utilities',b.category].filter(Boolean))];
      content=`<form id="entry-form">${field('Name','name','text',b.name||'','required maxlength="90" placeholder="e.g. Mobile plan, insurance renewal"')}<div class="form-grid">${select('Type','type',billTypes,b.type||'subscription')}${field('Expected amount (RM)','amount','number',b.amount??'','required min="0.01" step="0.01"')}${select('Repeat','frequency',billIntervals,b.frequency||'monthly')}${field('First / next due date','firstDueDate','date',b.firstDueDate||today(),'required')}${selectorAccounts('Default payment account (optional)','accountId',b.accountId||'',true)}${select('Expense category','category',cats.map(x=>[x,x]),b.category||(b.type===undefined||b.type==='subscription'?'Subscriptions':'Bills & Utilities'))}</div>${field('Notes (optional)','notes','text',b.notes||'','maxlength="180" placeholder="e.g. Renewal instructions"')}<label class="check-row usable-checkbox"><input type="checkbox" name="paused" ${b.paused?'checked':''}><span>Pause reminders for this item</span></label><div class="note-box">This is a reminder, <strong>not an automatic bank payment</strong>. Expenses and account balances change only after you select Record payment. Dates use Malaysia time.</div>${footer()}</form>`;
    } else if(kind==='bill-payment'){
      const b=billSchedules().find(x=>x.id===editingId),next=b&&nextBillDue(b);if(!b||!next){closeModal();return;}
      title='Record bill payment';subtitle=`${b.name} · due ${prettyDay(next.day)} · ${billFrequency(b.frequency)}`;
      content=`${data.accounts.length?`<form id="entry-form"><input type="hidden" name="billId" value="${esc(b.id)}"><input type="hidden" name="billDue" value="${esc(next.day)}"><div class="reconcile-current"><span>Expected payment amount</span><strong>${money(b.amount)}</strong></div><div class="form-grid">${field('Actual amount paid (RM)','amount','number',b.amount,'required min="0.01" step="0.01"')}${selectorAccounts('Paid from account','accountId',b.accountId||data.accounts[0]?.id,false)}${field('Payment date & time (MYT)','occurredAt','datetime-local',mytInput(),'required')}${field('Description','note','text',`Payment: ${b.name}`,'maxlength="140"')}</div><div class="note-box">Saving creates <strong>one expense transaction</strong> for the due date shown, reducing your selected account balance. It will also appear in your daily spending chart. If you already recorded this payment manually, cancel rather than recording it again.</div>${footer()}</form>`:empty('🏦','Add an account first','Create a cash, bank or e-wallet account so WealthFlow knows where the payment came from.','Add account','new-account')}`;
    } else if(kind==='cloud'){
      title='Connect cloud storage';subtitle='This lets you use one account on your website and phone.';
      content=`<form id="cloud-form">${field('Supabase project URL','url','url',config.url||'','required placeholder="https://your-project.supabase.co"')}${field('Supabase publishable / anon key','key','text',config.key||'','required autocomplete="off" placeholder="sb_publishable_... or eyJ..."')}<div class="note-box">Create a Supabase project, run the included <strong>database.sql</strong> in SQL Editor, then paste its project URL and public key from Project Settings → API Keys. Never paste a service_role or secret key.</div>${footer()}</form>`;
    } else if(kind==='auth'){
      title='Sign in to sync';subtitle='Use this same email and password on all of your devices.';
      content=`<div class="form-tab two"><button type="button" class="active" data-action="auth-tab" data-mode="login">Sign in</button><button type="button" data-action="auth-tab" data-mode="signup">Create account</button></div><form id="auth-form"><input type="hidden" name="mode" value="login" />${field('Email','email','email','','autocomplete="username" required')}${field('Password','password','password','','autocomplete="current-password" minlength="6" required')}<div class="note-box">Your financial records are protected by Supabase Auth and database Row Level Security. Check your inbox if signup requires email confirmation.</div><div class="modal-footer"><button type="button" class="btn btn-light" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary" id="auth-submit">Sign in</button></div></form>`;
    }
    document.getElementById('modal-root').innerHTML=`<div class="modal-backdrop" data-action="dismiss-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-header"><div><h2 id="modal-title">${title}</h2><p>${subtitle}</p></div><button type="button" class="btn btn-icon" data-action="close-modal" aria-label="Close">${icon('close')}</button></div><div class="modal-body">${content}</div></div></div>`;
    const focus=document.querySelector('#entry-form .form-input, #cloud-form .form-input, #auth-form .form-input'); if(focus)setTimeout(()=>focus.focus(),0);
  }
  function mutate(changes){
    if(!auth?.access_token)throw Error('Sign in before making changes.');
    for(const change of changes){const {kind,record,id,action}=change;if(kind==='settings'){if(action==='delete')continue;data.settings=record;}else if(action==='delete'){data[kind]=data[kind].filter(x=>x.id!==id);}else{const index=data[kind].findIndex(x=>x.id===record.id);if(index<0)data[kind].push(record);else data[kind][index]=record;}}
    localRevision++;
    ops.push(...changes.map(c=>({...c,user_id:auth.user.id})));
    persist();storeQueue();syncStatus='pending';syncError='';render();
    void pullCloud();
  }
  function saveForm(form){const values=Object.fromEntries(new FormData(form).entries());const old=editingId;const kind=modalKind;const id=old||uid();const existingKind={transaction:'transactions',account:'accounts',investment:'investments',debt:'debts',goal:'goals'}[kind];const existing=old&&existingKind?byId(existingKind,id):null;
    let record,changes=[];
    if(kind==='bill'){saveBill(values);return;}
    if(kind==='bill-payment'){saveBillPayment(values);return;}
    if(kind==='transaction'){
      if(!data.accounts.length)throw Error('Add an account first.');
      const type=formTxType,amount=requirePositive(values.amount);const category=type==='transfer'?'Transfer':(values.category==='__custom__'?String(values.customCategory||'').trim():values.category);if(!category)throw Error('Enter a category name.');if(type==='transfer'&&(!values.toAccountId||values.accountId===values.toAccountId))throw Error('Choose two different accounts for a transfer.');
      record={...existing,id,type,amount,accountId:values.accountId,toAccountId:type==='transfer'?values.toAccountId:null,category,note:(values.note||'').trim(),occurredAt:toIso(values.occurredAt),debtId:type==='expense'?(values.debtId||null):null};
      if(record.debtId){const d=byId('debts',record.debtId);const prior=existing?.debtId===record.debtId?existing.amount:0;if(d&&amount>owed(d)+prior+.001)throw Error('This payment exceeds the remaining pay-later balance.');}
      if(isPossibleDuplicate(record,old)&&!confirm('A similar transaction was recorded within the last two minutes. Save anyway?'))return;
      if(type!=='expense'){delete record.billId;delete record.billDue;}
      changes=[{kind:'transactions',record}];
    }else if(kind==='reconcile'){
      const account=byId('accounts',values.accountId);if(!account)throw Error('Account no longer exists.');const actual=Number(values.actualBalance);if(!Number.isFinite(actual))throw Error('Enter the balance shown by your bank or wallet.');const delta=round(actual-(balances()[account.id]||0));if(Math.abs(delta)<.001){closeModal();toast('Balance already matches. No correction needed.');return;}record={id:uid(),type:'adjustment',amount:delta,accountId:account.id,toAccountId:null,category:'Balance correction',note:(values.note||'Manual balance correction').trim(),occurredAt:toIso(values.occurredAt),debtId:null};if(!confirm(`Record a ${delta>0?'positive':'negative'} balance correction of ${money(Math.abs(delta))} for ${account.name}? This is not a spending or income event.`))return;changes=[{kind:'transactions',record}];
    }else if(kind==='account'){
      const name=values.name.trim();if(!name)throw Error('Enter an account name.');record={...existing,id,name,type:values.type,usable:values.type==='investment'?false:values.usable==='on',openingBalance:safeNumber(values.openingBalance,'Starting balance'),color:existing?.color||({cash:'#fff2dc',bank:'#e9efff',ewallet:'#e5f8f3',investment:'#f1ebff',other:'#f1f3f6'}[values.type])};
      changes=[{kind:'accounts',record}];
    }else if(kind==='investment'){
      const principal=requirePositive(values.principal,'Principal');if(!values.accountId||byId('accounts',values.accountId)?.type!=='investment')throw Error('Please choose an investment account.');if(values.maturityDate<values.startDate)throw Error('Maturity must be after the start date.');const rate=safeNumber(values.rate,'Rate');record={...existing,id,name:values.name.trim(),principal,rate,startDate:values.startDate,maturityDate:values.maturityDate,accountId:values.accountId,status:values.status,category:values.category||'Other'};if(!record.name)throw Error('Enter an investment name.');changes=[{kind:'investments',record}];
      if(!old&&values.fundingAccountId){if(values.fundingAccountId===values.accountId)throw Error('Choose a different source account.');changes.push({kind:'transactions',record:{id:uid(),type:'transfer',amount:principal,accountId:values.fundingAccountId,toAccountId:values.accountId,category:'Transfer',note:'Funding: '+record.name,occurredAt:toIso(values.startDate+'T12:00'),debtId:null}});}
    }else if(kind==='debt'){
      const total=requirePositive(values.total,'Plan amount'),paidBefore=safeNumber(values.paidBefore,'Already paid'),installments=parseInt(values.installments,10);if(!installments||installments<1||installments>120)throw Error('Installments must be between 1 and 120.');record={...existing,id,merchant:values.merchant.trim(),description:values.description.trim(),total,paidBefore,installments,firstDueDate:values.firstDueDate};if(!record.merchant)throw Error('Enter the merchant name.');const already=data.transactions.filter(t=>t.type==='expense'&&t.debtId===id).reduce((s,t)=>s+Number(t.amount),0);if(already+paidBefore>total+.001)throw Error('Paid amount cannot exceed total due.');changes=[{kind:'debts',record}];
    }else if(kind==='goal'){
      const target=requirePositive(values.target,'Goal target'),manualSaved=safeNumber(values.manualSaved,'Saved amount'),reservedAmount=safeNumber(values.reservedAmount,'Reserved amount'),reservedForSpending=values.reservedForSpending==='on';if(reservedForSpending&&!values.accountId)throw Error('Link the savings goal to an account before reserving money.');if(reservedForSpending&&byId('accounts',values.accountId)?.type==='investment')throw Error('Investment accounts are excluded from usable money. Link a cash, bank or e-wallet account instead.');if(reservedForSpending&&reservedAmount<=0)throw Error('Enter an amount greater than zero to reserve.');record={...existing,id,name:values.name.trim(),target,deadline:values.deadline||'',accountId:values.accountId||null,manualSaved,emoji:(values.emoji||'🎯').trim().slice(0,8),category:values.category||'General',reservedForSpending,reservedAmount};if(!record.name)throw Error('Enter a goal name.');changes=[{kind:'goals',record}];
    }else return;
    mutate(changes);closeModal();toast(kind==='reconcile'?'Account balance matched':old?'Changes saved':'Record added successfully');
  }
  function handleDelete(kind,id){const record=byId(kind,id);if(!record)return;
    if(kind==='accounts'&&(data.transactions.some(t=>t.accountId===id||t.toAccountId===id)||data.investments.some(i=>i.accountId===id)||data.goals.some(g=>g.accountId===id)))return toast('This account is in use. Remove linked entries before deleting it.');
    if(kind==='debts'&&data.transactions.some(t=>t.debtId===id))return toast('Remove linked repayment transactions before deleting this plan.');
    if(!confirm(`Delete this ${kind.slice(0,-1)}? This cannot be undone.`))return;
    mutate([{kind,action:'delete',id}]);toast('Record removed.');
  }
  function exportFile(filename,contents,mime){const b=new Blob([contents],{type:mime});const url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
  function exportJSON(){exportFile('WealthFlow-backup-'+today()+'.json',JSON.stringify({format:'WealthFlow backup',version:1,exportedAt:new Date().toISOString(),currency:'MYR',timeZone:TZ,data},null,2),'application/json');toast('Backup downloaded.');}
  function exportCSV(){const rows=[['Date MYT','Type','Event','Category','From account','To account','Amount MYR','Pay-later linked']];for(const t of latestTx())rows.push([formatDate(t.occurredAt,true),t.type,t.note,t.category,accName(t.accountId),t.type==='transfer'?accName(t.toAccountId):'',t.amount,t.debtId?byId('debts',t.debtId)?.merchant||'Yes':'']);const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');exportFile('WealthFlow-transactions-'+today()+'.csv',csv,'text/csv;charset=utf-8');toast('CSV exported.');}
  async function importJSON(file){
    if(!auth?.access_token)throw Error('Sign in before restoring a backup.');
    const epoch=accountEpoch;
    const content=JSON.parse(await file.text());
    if(epoch!==accountEpoch)throw Error('Your account changed. Choose the backup again after signing in.');
    if(content?.format!=='WealthFlow backup'||!content.data)throw Error('This is not a WealthFlow backup file.');
    const imported=cleanData(content.data);
    for(const k of KINDS)if(imported[k].some(r=>!safeUuid(r.id)))throw Error('Backup contains an invalid record ID.');
    if(!safeUuid(imported.settings.id))throw Error('Backup contains an invalid settings ID.');
    if(!confirm('Replace ALL current records with this backup? Existing local and cloud data will be deleted.'))return;
    const changes=[];
    for(const k of KINDS){
      for(const prev of data[k])changes.push({kind:k,action:'delete',id:prev.id});
      for(const next of imported[k])changes.push({kind:k,record:next});
    }
    if(data.settings.id!==imported.settings.id)changes.push({kind:'settings',action:'delete',id:data.settings.id});
    changes.push({kind:'settings',record:imported.settings});
    mutate(changes);
    const synced=await pullCloud();
    if(epoch===accountEpoch)toast(synced?'Backup restored and synced.':'Backup restored on this device. Cloud sync needs attention.');
  }
  function sampleData(){const date=new Date(),past=(d)=>new Date(date.getTime()-d*86400000).toISOString();const a=[{id:uid(),name:'Cash Wallet',type:'cash',openingBalance:320,color:'#fff2dc'},{id:uid(),name:'Maybank Savings',type:'bank',openingBalance:8100,color:'#e9efff'},{id:uid(),name:'TNG eWallet',type:'ewallet',openingBalance:185,color:'#e5f8f3'},{id:uid(),name:'ASNB Investment',type:'investment',openingBalance:6000,color:'#f1ebff'}];const t=[['expense',16.5,'Food & Drinks','Lunch',0,0],['expense',42,'Groceries','Supermarket',2,1],['income',3500,'Salary','Monthly salary',1,3],['expense',36,'Transport','Grab ride',2,4],['expense',155,'Shopping','Clothing',1,5],['expense',8.5,'Food & Drinks','Coffee',0,7],['transfer',350,'Transfer','Move to eWallet',1,8,2],['expense',62,'Food & Drinks','Dinner with friends',1,10],['expense',27,'Transport','Fuel',1,12]].map(([type,amount,category,note,accountIndex,days,to])=>({id:uid(),type,amount,category,note,accountId:a[accountIndex].id,toAccountId:to===undefined?null:a[to].id,occurredAt:past(days),debtId:null}));const d={id:uid(),merchant:'Shopee SPayLater',description:'Home electronics',total:600,installments:6,paidBefore:100,firstDueDate:addMonths(today(),0)};const i={id:uid(),name:'12-month Fixed Deposit',principal:6000,rate:3.1,startDate:addMonths(today(),-3),maturityDate:addMonths(today(),9),accountId:a[3].id,status:'active'};const g={id:uid(),name:'Emergency Fund',target:12000,accountId:a[1].id,manualSaved:0,emoji:'🛟',deadline:addMonths(today(),8)};return {accounts:a,transactions:t,investments:[i],debts:[d],goals:[g],settings:{id:uid(),monthlyBudget:2000,demo:true}};}
  const cloudUrl=()=>String(config.url||'').replace(/\/+$/,'');
  function cloudReady(){return /^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(cloudUrl())&&/^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)$/.test(String(config.key||''));}
  async function cloudFetch(path,options={},retry=true,includeResponse=false){if(!cloudReady())throw Error('Cloud connection is not configured.');const epoch=accountEpoch;const headers={'apikey':config.key,'Content-Type':'application/json',...options.headers};if(auth?.access_token)headers.Authorization='Bearer '+auth.access_token;
    let res;try{res=await fetch(cloudUrl()+path,{...options,headers});}catch{throw Error('Cannot connect to cloud. Check your internet connection.');}
    if(epoch!==accountEpoch)throw Error('Your session changed while the request was running.');
    if(res.status===401&&retry&&auth?.refresh_token){await refreshAuth();return cloudFetch(path,options,false,includeResponse);}
    const txt=await res.text();let val;try{val=txt?JSON.parse(txt):{}}catch{val={message:txt}};
    if(!res.ok)throw Error(val.msg||val.message||val.error_description||val.error||'Cloud request failed ('+res.status+').');return includeResponse?{data:val,contentRange:res.headers.get('Content-Range')}:val;
  }
  function saveAuth(payload){
    if(!payload?.access_token||!payload?.user?.id)throw Error('Sign in response was incomplete.');
    const next={access_token:payload.access_token,refresh_token:payload.refresh_token,expires_at:Math.floor(Date.now()/1000)+Number(payload.expires_in||3600),user:{id:payload.user.id,email:payload.user.email}};
    if(auth?.user?.id!==next.user.id)changeIdentity(next);else auth=next;
    writeAuthStorage();
  }
  async function refreshAuth(){
    if(!auth?.refresh_token)throw Error('Your session has expired. Sign in again.');
    const epoch=accountEpoch, id=auth.user.id, token=auth.refresh_token;
    const payload=await cloudFetch('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:token})},false);
    if(epoch!==accountEpoch||auth?.user?.id!==id||auth?.refresh_token!==token)throw Error('Session changed while refreshing.');
    if(payload.user?.id!==id)throw Error('Session identity changed. Sign in again.');
    saveAuth(payload);return auth;
  }
  async function signIn(values){
    if(!cloudReady())throw Error('The site owner has not configured cloud sign-in yet.');
    const signup=values.mode==='signup';
    if(signup&&String(values.password||'').length<8)throw Error('Choose a password with at least 8 characters.');
    rememberSession=values.remember==='on';
    const path=signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'/auth/v1/token?grant_type=password';
    const reply=await cloudFetch(path,{method:'POST',body:JSON.stringify({email:values.email,password:values.password})});
    if(signup&&!reply.access_token){authMessage='Check your email to confirm your account, then return here and sign in. Check spam if needed.';render();return;}
    saveAuth(reply);authMessage='';closeModal();booting=true;render();
    await pullCloud(true);startRealtime();
    if(syncStatus==='synced')toast('Welcome! Your private workspace is ready.');
  }
  async function recoverPassword(){
    if(!cloudReady())throw Error('Cloud sign-in is not configured.');
    const email=prompt('Enter the email address for your WealthFlow account:');
    if(!email)return;
    await cloudFetch('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+location.pathname),{method:'POST',body:JSON.stringify({email:email.trim()})});
    authMessage='If the account exists, a password reset email has been sent. Please check your inbox.';render();
  }
  async function acceptAuthRedirect(){
    const hash=new URLSearchParams(location.hash.replace(/^#/,''));
    if(!hash.has('access_token')||!hash.has('refresh_token'))return false;
    const token=hash.get('access_token');
    try{
      const user=await cloudFetch('/auth/v1/user',{headers:{Authorization:'Bearer '+token}});
      saveAuth({access_token:token,refresh_token:hash.get('refresh_token'),expires_in:Number(hash.get('expires_in')||3600),user});
      history.replaceState(null,'',location.pathname+location.search);
      if(hash.get('type')==='recovery'){
        const pwd=prompt('Enter your new password (at least 8 characters):');
        if(pwd&&pwd.length>=8){await cloudFetch('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:pwd})});authMessage='Password updated.';}
      }
      booting=true;render();await pullCloud(true);startRealtime();return true;
    }catch(err){history.replaceState(null,'',location.pathname+location.search);authMessage='Email link could not be completed: '+(err.message||'Please sign in.');return false;}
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
  function startRealtime(){closeRealtime();if(!auth?.access_token||!cloudReady())return;
    // Database-change notifications where the project enables Supabase Realtime.
    try{const wsUrl=cloudUrl().replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(config.key)+'&vsn=1.0.0';socket=new WebSocket(wsUrl);let ref=1;
      socket.onopen=()=>{const topic='realtime:finance_records:'+auth.user.id;socket.send(JSON.stringify({topic,event:'phx_join',payload:{config:{broadcast:{self:false},postgres_changes:[{event:'*',schema:'public',table:'finance_records',filter:'user_id=eq.'+auth.user.id}]},access_token:auth.access_token},ref:String(ref++)}));wsHeartbeat=setInterval(()=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:String(ref++)}));},25000);};
      socket.onmessage=event=>{try{const message=JSON.parse(event.data);if(message.event==='postgres_changes')void pullCloud(false);}catch{}};
      socket.onerror=()=>{};socket.onclose=()=>{if(wsHeartbeat)clearInterval(wsHeartbeat);};
    }catch{}
    // Polling fallback, for projects without Realtime publication or websocket access.
    pollHandle=setInterval(()=>{if(!auth?.access_token||navigator.onLine===false)return;if(ops.length||!modalKind)void pullCloud(false);},12000);
  }
  async function resumeCloud(){
    if(!auth?.access_token||!cloudReady()){booting=false;render();return;}
    const epoch=accountEpoch, expectedId=auth.user.id;
    try{
      if(auth.expires_at<Date.now()/1000+100)await refreshAuth();
      const verified=await cloudFetch('/auth/v1/user');
      if(epoch!==accountEpoch||auth?.user?.id!==expectedId)return;
      if(verified.id!==expectedId)throw Error('Session identity mismatch.');
      await pullCloud(true);
      if(auth?.user?.id===expectedId&&epoch===accountEpoch)startRealtime();
    }catch(err){
      if(epoch!==accountEpoch||auth?.user?.id!==expectedId)return;
      syncStatus='error';booting=false;
      authMessage='Could not verify your session. Please sign in again when online.';
      changeIdentity(null);clearAuthStorage();render();
    }
  }
  function endLocalSession(message,signal=true){
    const oldId=userId();
    changeIdentity(null);
    clearCurrentCache(oldId);
    clearAuthStorage();localStorage.removeItem('wealthflow_last_cloud_user');
    booting=false;authMessage=message;syncStatus='local';view='overview';closeModal();render();
    if(signal&&oldId)localStorage.setItem(LOGOUT_EVENT,JSON.stringify({userId:oldId,nonce:uid()}));
  }
  // Settings -> Delete my account. Calls delete_my_account (account-deletion.sql), which
  // removes the user's records, phone inbox and key, and sign-in account in one step.
  async function deleteAccount(){
    if(!auth?.access_token||!cloudReady())throw Error('Sign in to delete your account.');
    if(!navigator.onLine)throw Error('You are offline. Connect to the internet to delete your account.');
    const email=auth.user?.email||'this account';
    if(!confirm(`Permanently delete ${email} and ALL of its data?\n\nThis removes every account, transaction, bill, goal and setting, plus any phone auto-log items and key, from the cloud and this device. It cannot be undone.`))return;
    const typed=prompt('To confirm, type DELETE in capital letters.');
    if(typed===null)return;
    if(typed.trim()!=='DELETE')return toast('Account not deleted. You need to type DELETE to confirm.');
    const epoch=accountEpoch;
    let result;
    try{result=await cloudFetch('/rest/v1/rpc/delete_my_account',{method:'POST',body:'{}'});}
    catch(err){
      if(/delete_my_account|PGRST202|schema cache/i.test(err.message||''))throw Error('Account deletion is not set up yet. The site owner needs to run account-deletion.sql in Supabase.');
      throw Error('Your account was not deleted: '+(err.message||'please try again.'));
    }
    if(epoch!==accountEpoch)return;
    if(!result||result.deleted!==true)throw Error('Your account was not deleted. Please try again.');
    // The server removed everything; drop unsynced changes and this device's cache too.
    ops=[];
    endLocalSession('Your account and all of its data have been deleted.');
    toast('Account deleted.');
  }
  async function signOut(){
    if(ops.length)return toast('There are unsynced entries. Reconnect and sync before signing out.');
    if(!confirm('Sign out on this device? Your cloud records remain saved.'))return;
    const session=auth;
    // Wipe the visible dashboard and browser session even if network logout fails.
    endLocalSession('Signed out. Your cloud records remain in your account.');
    if(!session?.access_token)return;
    try{
      const res=await fetch(cloudUrl()+'/auth/v1/logout?scope=local',{
        method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+session.access_token}
      });
      if(!res.ok)throw Error('Supabase sign-out was not confirmed ('+res.status+').');
      toast('Signed out of this device and Supabase session.');
    }catch{
      toast('Signed out on this device. Server logout could not be confirmed; reconnect and review your sessions if needed.');
    }
  }
  // Other tabs on the same browser origin must not retain a signed-out user's dashboard.
  window.addEventListener('storage',event=>{
    if(event.key!==LOGOUT_EVENT||!event.newValue||!userId())return;
    try{const msg=JSON.parse(event.newValue);if(msg.userId===userId())endLocalSession('Signed out in another browser tab.',false);}catch{}
  });
  function setConfig(values){if(sharedConfigured)throw Error('This shared website is already configured by its owner.');let url=values.url.trim().replace(/\/+$/,'');if(!/^https:\/\/.+/.test(url))throw Error('Use a full HTTPS Supabase project URL.');if(/service_role|sb_secret_/i.test(values.key))throw Error('Never use a secret or service_role key in a website.');if(!values.key.trim())throw Error('Enter your public Supabase key.');if(auth?.access_token)throw Error('Sign out before switching your Supabase project.');config={url,key:values.key.trim()};localStorage.setItem(CONFIG_KEY,JSON.stringify(config));closeModal();openModal('auth');toast('Cloud project saved on this device.');}
  async function handleAction(action,id,target){
    if(!auth?.access_token&&!['auth-tab','forgot-password','open-auth','close-modal','edit-cloud','dismiss-backdrop'].includes(action))return;
    if(action.startsWith('capture-')){await handleCaptureAction(action,id,target);return;}
    if(action==='close-modal'){closeModal();return;}
    if(action==='dismiss-backdrop'){if(target.classList.contains('modal-backdrop'))closeModal();return;}
    if(action==='new-transaction'){openModal('transaction');return;}
    if(action==='match-balance'){openModal('reconcile',id);return;}
    if(action==='account-history'){txAccount=id;view='transactions';txFilter='all';txSearch='';render();window.scrollTo({top:0,behavior:'instant'});return;}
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
    if(action==='new-debt'){openModal('debt');return;}
    if(action==='new-goal'){openModal('goal');return;}
    if(action==='new-bill'){openModal('bill');return;}
    if(action==='edit-bill'){openModal('bill',id);return;}
    if(action==='pay-bill'){const b=billSchedules().find(x=>x.id===id);if(!b)return;if(!data.accounts.length){navTo('accounts');return toast('Add an account before recording a payment.');}openModal('bill-payment',id);return;}
    if(action==='toggle-bill'){const schedules=billSchedules().map(b=>b.id===id?{...b,paused:!b.paused}:b);mutate([{kind:'settings',record:{...data.settings,billSchedules:schedules}}]);toast('Reminder updated.');return;}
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
      const changes=[];for(const k of KINDS)for(const x of data[k])changes.push({kind:k,action:'delete',id:x.id});changes.push({kind:'settings',record:{...data.settings,demo:false,billSchedules:[],billSkippedOccurrences:{}}});mutate(changes);toast('All financial records cleared.');return;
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
  document.addEventListener('input',e=>{const el=e.target;if(el.closest('#quick-form')&&['quick-amount','quick-account','quick-type'].includes(el.id))refreshQuickBalance();if(el.id==='tx-search'){const start=el.selectionStart;txSearch=el.value;render();const newInput=document.getElementById('tx-search');if(newInput){newInput.focus();newInput.setSelectionRange(start,start);}return;}if(el.id==='field-startDate'||el.id==='field-duration'){const start=document.getElementById('field-startDate'),duration=document.getElementById('field-duration'),maturity=document.getElementById('field-maturityDate');if(start&&duration&&maturity&&duration.value!=='custom'&&start.value)maturity.value=addMonths(start.value,Number(duration.value));}});
  document.addEventListener('change',async e=>{const el=e.target;
    if(el.id==='deduct-paylater-toggle'){mutate([{kind:'settings',record:{...data.settings,deductPayLaterFromUsable:el.checked}}]);toast(el.checked?'PayLater will be deducted from usable money.':'PayLater remains tracked, but is no longer deducted from usable money.');return;}
    if(el.id==='bill-filter'){billFilter=el.value;render();}
    if(el.id==='tx-type-filter'){txFilter=el.value;render();}
    if(el.id==='tx-account-filter'){txAccount=el.value;render();}
    if(el.id==='quick-type'){refreshQuickCategory();}
    if(el.id==='quick-now'){document.getElementById('quick-date-wrap').hidden=el.checked;}
    if(el.id==='tx-month-filter'){txMonth=el.value;render();}
    if(el.id==='field-category'){const wrapper=document.getElementById('custom-category-wrapper');if(wrapper)wrapper.style.display=el.value==='__custom__'?'block':'none';}
    if(el.id==='field-accountId'&&modalKind==='transaction'&&formTxType==='transfer'){const to=document.getElementById('field-toAccountId');if(to&&to.value===el.value){const other=data.accounts.find(a=>a.id!==el.value);to.value=other?.id||'';}}
    if(el.id==='import-file'&&el.files?.length){try{await importJSON(el.files[0]);}catch(err){toast(err.message||'Import failed.');}el.value='';}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modalKind)closeModal();});
  window.addEventListener('online',()=>{if(auth?.access_token)void pullCloud();});
  window.addEventListener('offline',()=>{if(auth?.access_token){syncStatus='error';render();}});
  window.addEventListener('beforeunload',()=>{persist();});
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
  const captureRepeatOf=c=>{const first=captureRepeats[c.id];return first&&captures.some(x=>x.id===first)?first:'';};
  function transferNote(from,to){return from&&to?('Transfer: '+accName(from)+' → '+accName(to)).slice(0,140):'Transfer between my accounts';}
  // Pairs of phone items that look like one transfer between the user's own accounts:
  // money out of one app and the same amount into another, close together.
  function captureTransferPairs(){
    if(!Capture?.findTransferPairs)return [];
    const items=captures.filter(c=>!captureUnpaired.has(c.id)&&!captureDrafts[c.id]?.type&&!captureRepeatOf(c)).map(c=>{
      const parsed=Capture.parseCapture(c);
      return{id:c.id,at:new Date(c.received_at).getTime(),amount:parsed.amount,type:parsed.type,sourceKey:captureKeyFor(c,parsed)};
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
    const rows=captures.filter(c=>!paired.has(c.id)).map(c=>({c,s:captureSuggestion(c)}));
    const pairRows=pairs.map(p=>({p,s:pairSuggestion(p)}));
    const ready=rows.filter(r=>r.s.ready&&!captureRepeatOf(r.c)).length+pairRows.filter(r=>r.s.ready).length;
    const pairHtml=pairRows.map(({p,s})=>{const lo=Capture.parseCapture(p.out),li=Capture.parseCapture(p.in);const key='pair-'+p.out.id;
      return `<form class="capture-form capture-transfer" data-id="${esc(p.out.id)}" data-pair="${esc(p.in.id)}"><div class="capture-pair-head">${icon('arrow-left-right')}<span><strong>Looks like a transfer between your own accounts.</strong> ${money(lo.amount)} left ${esc(p.out.source||lo.sourceLabel||'one app')} and arrived in ${esc(p.in.source||li.sourceLabel||'another')}. Adding it as one transfer keeps it out of your spending and income.</span></div><div class="capture-pair-raw">${captureRawHtml(p.out,lo.sourceLabel,'<span class="tag">Money out</span>')}${captureRawHtml(p.in,li.sourceLabel,'<span class="tag">Money in</span>')}</div>${captureFieldsHtml(key,{...s,cats:[]},false)}<div class="capture-actions"><button class="btn btn-primary btn-sm" type="submit">${icon('check')} Add as transfer</button>${button('Not a transfer','capture-unpair','btn-light btn-sm',`data-id="${esc(p.out.id)}" data-pair="${esc(p.in.id)}"`)}</div></form>`;}).join('');
    const rowHtml=rows.map(({c,s})=>{const repeat=captureRepeatOf(c);
      return `<form class="capture-form${repeat?' capture-repeat':''}" data-id="${esc(c.id)}">${repeat?`<div class="capture-repeat-note">${icon('info')}<span><strong>Possible repeat.</strong> This looks like the same payment as the item from ${formatDate(captures.find(x=>x.id===repeat).received_at,true)}. Dismiss it if your phone sent it twice, or add it if you really paid twice.</span></div>`:''}${captureRawHtml(c,s.parsed.sourceLabel,repeat?'<span class="tag warn">Possible repeat</span>':s.ready?'':'<span class="tag warn">Check details</span>')}${captureFieldsHtml(c.id,s)}<div class="capture-actions">${repeat?button('Dismiss repeat','capture-dismiss','btn-primary btn-sm',`data-id="${esc(c.id)}"`)+`<button class="btn btn-light btn-sm" type="submit">${icon('check')} Add anyway</button>`:`<button class="btn btn-primary btn-sm" type="submit">${icon('check')} Add</button>${button('Dismiss','capture-dismiss','btn-light btn-sm',`data-id="${esc(c.id)}"`)}`}</div></form>`;}).join('');
    return `<section class="quick-entry phone-inbox" aria-label="Transactions from your phone"><div class="quick-heading"><div><div class="quick-kicker">📲 FROM YOUR PHONE</div><h2>${captures.length} to review</h2><p>Check the amount, account and category, then add. Nothing counts until you press Add. Your choices of account and category are remembered for next time.</p></div>${ready>1?button(icon('check')+' Add all '+ready+' ready','capture-add-all','btn-primary btn-sm'):''}</div><div class="capture-list">${pairHtml}${rowHtml}</div></section>`;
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
    addCaptures([{c,record,pair,party:pair?'':captureSuggestion(c).parsed.party}]);
    toast(record.type==='transfer'?'Transfer added from your phone.':'Added from your phone.');
  }
  async function handleCaptureAction(action,id,target){
    if(action==='capture-unpair'){captureUnpaired.add(id);const other=target?.closest?.('[data-pair]')?.dataset.pair;if(other)captureUnpaired.add(other);delete captureDrafts['pair:'+id];render();return;}
    if(action==='capture-dismiss'){if(await removeCapture(id)){toast('Phone item dismissed.');render();}return;}
    if(action==='capture-add-all'){
      const items=[];let skipped=0;
      const pairs=captureTransferPairs(),paired=new Set(pairs.flatMap(p=>[p.out.id,p.in.id]));
      for(const p of pairs){const s=pairSuggestion(p);if(!s.ready)continue;const record=captureRecord(p.out,s,p.in);if(isPossibleDuplicate(record)){skipped++;continue;}items.push({c:p.out,pair:p.in,record,party:''});}
      let repeats=0;
      for(const c of captures){if(paired.has(c.id))continue;if(captureRepeatOf(c)){repeats++;continue;}const s=captureSuggestion(c);if(!s.ready)continue;const record=captureRecord(c,{type:s.type,amount:s.amount,accountId:s.accountId,toAccountId:s.toAccountId,category:s.category,note:s.note});if(isPossibleDuplicate(record)){skipped++;continue;}items.push({c,record,party:s.parsed.party});}
      if(!items.length)return toast(repeats?'Only possible repeats are left. Check each item.':'Nothing is ready to add. Check each item.');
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
  // Optional example-data link is shown in Settings when the tracker is empty.
  const originalSettings=renderSettings;
  renderSettings=function(){const html=originalSettings();const isEmpty=!KINDS.some(k=>data[k].length);return isEmpty?html.replace('<h3>Data controls</h3>',`<h3>Data controls</h3><p>Want to explore the interface first?</p>${button(icon('sparkles')+' Load clearly labeled example records','load-sample','btn-ghost')}<div style="height:16px"></div>`):html;};
  render();setInterval(()=>{const el=document.getElementById('live-clock');if(el)el.textContent=clockText();},15000);
  if('serviceWorker'in navigator&&location.protocol!=='file:')window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
  if(location.hash.includes('access_token='))acceptAuthRedirect().then(done=>{if(!done){booting=false;render();}});
  else if(auth?.access_token){syncStatus='pending';booting=true;render();resumeCloud();}
})();
