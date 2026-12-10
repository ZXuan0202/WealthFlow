/* WealthFlow — one month at a time: the month picker, month grouping and the
   Monthly Report (where the money went, compared with the month before).
   Months are 'YYYY-MM' strings in Malaysia time. Nothing here changes stored data.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
const isMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m||''));
const thisMonth=()=>mon(new Date());
function shiftMonth(month,count){return addMonths(month+'-01',count).slice(0,7);}
function monthLabel(month,short=false){if(!isMonth(month))return 'All months';return new Intl.DateTimeFormat('en-MY',{month:short?'short':'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-15T00:00:00Z'));}
function daysInMonth(month){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate();}
// Every month from the oldest record (or 12 months back) up to this month, newest first.
function monthChoices(){const now=thisMonth();let oldest=shiftMonth(now,-11);for(const t of data.transactions){const m=mon(t.occurredAt);if(isMonth(m)&&m<oldest)oldest=m;}
  const list=[];for(let m=now;m>=oldest&&list.length<600;m=shiftMonth(m,-1))list.push(m);
  for(const m of [viewMonth,txMonth])if(isMonth(m)&&!list.includes(m))list.push(m);
  return list.sort().reverse();}
function setViewMonth(month){if(month==='all'){txMonth='all';render();return;}if(!isMonth(month))return;viewMonth=month>thisMonth()?thisMonth():month;txMonth=viewMonth;render();}
// allowAll adds an "All months" choice (Transactions only).
function monthPicker(current,allowAll=false){const base=isMonth(current)?current:viewMonth,now=thisMonth();
  return `<div class="month-picker" role="group" aria-label="Choose month"><button type="button" class="month-step" data-action="month-step" data-delta="-1" aria-label="Previous month">‹</button><label for="month-select" class="sr-only">Month</label><select id="month-select" class="month-select">${allowAll?`<option value="all" ${current==='all'?'selected':''}>All months</option>`:''}${monthChoices().map(m=>`<option value="${m}" ${m===current?'selected':''}>${esc(monthLabel(m))}</option>`).join('')}</select><button type="button" class="month-step" data-action="month-step" data-delta="1" aria-label="Next month" ${isMonth(current)&&base>=now?'disabled':''}>›</button>${current!==now?`<button type="button" class="btn btn-sm btn-light month-today" data-action="month-step" data-delta="0">This month</button>`:''}</div>`;}
function stepMonth(delta){const base=isMonth(txMonth)&&view==='transactions'?txMonth:viewMonth;setViewMonth(Number(delta)===0?thisMonth():shiftMonth(base,Number(delta)||0));}

// Header row per month when Transactions shows all months.
function monthGroupRow(month,list){const r=totals(list.filter(t=>mon(t.occurredAt)===month));return `<tr class="month-group"><td colspan="6"><strong>${esc(monthLabel(month))}</strong><span>In ${money(r.income)} · Out ${money(r.expense)}</span></td></tr>`;}

const pctChange=(now,before)=>before>0?round((now-before)/before*100):null;
function expenseByCategory(list){const by={};for(const t of list)if(t.type==='expense'){const c=t.category||'Other';by[c]=round((by[c]||0)+Number(t.amount||0));}return by;}
// Everything the report shows, as plain numbers, so it can be tested without a page.
function monthReport(month=viewMonth,now=today()){
  const prev=shiftMonth(month,-1),cur=monthTx(month),before=monthTx(prev),t=totals(cur),p=totals(before);
  const byNow=expenseByCategory(cur),byPrev=expenseByCategory(before);
  const categories=[...new Set([...Object.keys(byNow),...Object.keys(byPrev)])].map(name=>({name,amount:byNow[name]||0,prev:byPrev[name]||0,change:round((byNow[name]||0)-(byPrev[name]||0)),pct:pctChange(byNow[name]||0,byPrev[name]||0),share:t.expense?round((byNow[name]||0)/t.expense*100):0})).sort((a,b)=>b.amount-a.amount||b.prev-a.prev);
  const isCurrent=month===now.slice(0,7),elapsed=isCurrent?Number(now.slice(8,10)):month>now.slice(0,7)?0:daysInMonth(month);
  // For the running month, also compare with the same days of last month.
  const sameDay=isCurrent?Math.min(elapsed,daysInMonth(prev)):null;
  const prevToDate=isCurrent?round(before.filter(x=>x.type==='expense'&&Number(ymd(x.occurredAt).slice(8,10))<=sameDay).reduce((s,x)=>s+Number(x.amount||0),0)):null;
  const top=cur.filter(x=>x.type==='expense').sort((a,b)=>Number(b.amount)-Number(a.amount)).slice(0,5);
  const bills=cur.filter(x=>x.type==='expense'&&x.billId);
  const trend=Array.from({length:6},(_,i)=>{const m=shiftMonth(month,i-5);return {month:m,...totals(monthTx(m))};});
  const rises=categories.filter(c=>c.change>0).sort((a,b)=>b.change-a.change),falls=categories.filter(c=>c.change<0).sort((a,b)=>a.change-b.change);
  return {month,prev,income:t.income,expense:t.expense,net:round(t.income-t.expense),prevIncome:p.income,prevExpense:p.expense,prevNet:round(p.income-p.expense),
    expenseChange:round(t.expense-p.expense),expensePct:pctChange(t.expense,p.expense),incomePct:pctChange(t.income,p.income),
    categories,top,isCurrent,elapsed,dailyAvg:elapsed?round(t.expense/elapsed):0,sameDay,prevToDate,
    bills:{count:bills.length,amount:round(bills.reduce((s,x)=>s+Number(x.amount||0),0))},trend,biggestRise:rises[0]||null,biggestFall:falls[0]||null,
    count:cur.length,budget:Number(data.settings.monthlyBudget)||0};
}
// Spending up is shown as bad (red), down as good (green). Income is the reverse.
function changeText(diff,pct,spending=true){if(!diff)return '<span class="delta flat">No change</span>';const up=diff>0,good=spending?!up:up;return `<span class="delta ${good?'good':'bad'}">${up?'▲':'▼'} ${money(Math.abs(diff))}${pct===null?'':` <span class="delta-pct">(${Math.abs(pct)}%)</span>`}</span>`;}
function trendChart(r){const max=Math.max(...r.trend.map(x=>x.expense),1),nice=Math.ceil(max/100)*100||100,w=86;
  const bars=r.trend.map((x,i)=>{const h=x.expense/nice*150,height=Math.max(h,x.expense?3:0),xPos=58+i*w+(w-38)/2;return `<g class="trend-bar ${x.month===r.month?'active':''}" data-action="month-pick" data-id="${x.month}"><title>${esc(monthLabel(x.month))}: spent ${money(x.expense)}, earned ${money(x.income)}</title><rect x="${xPos-14}" y="18" width="66" height="182" fill="transparent"/><rect x="${xPos}" y="${180-height}" width="38" height="${height}" rx="5" class="bar-item ${x.month===r.month?'active':''}"/><text class="bar-label" x="${xPos+19}" y="203" text-anchor="middle">${esc(monthLabel(x.month,true).split(' ')[0])}</text></g>`;}).join('');
  return `<svg class="bar-chart trend-chart" viewBox="0 0 590 214" role="img" aria-label="Money out for the six months up to ${esc(monthLabel(r.month))}">${[0,1,2,3].map(i=>`<line class="gridline" x1="52" y1="${180-i*50}" x2="580" y2="${180-i*50}"/><text class="bar-tick" x="44" y="${184-i*50}" text-anchor="end">${shortMoney(nice*i/3).replace('RM ','')}</text>`).join('')}${bars}</svg><div class="chart-caption">Money out per month · tap a bar to open that month</div>`;}
function renderReport(){const r=monthReport(viewMonth),label=monthLabel(r.month),prevLabel=monthLabel(r.prev);
  const rows=r.categories.map(c=>`<tr><td><div class="report-cat"><i class="legend-dot" style="background:${categoryColor(c.name)}"></i><span>${esc(c.name)}</span></div><div class="report-share" aria-hidden="true"><span style="width:${Math.min(100,c.share)}%;background:${categoryColor(c.name)}"></span></div></td><td class="align-right"><strong>${money(c.amount)}</strong><div class="muted report-pct">${c.share}%<span class="report-pct-word"> of spending</span></div></td><td class="align-right">${money(c.prev)}</td><td class="align-right">${changeText(c.change,c.pct)}<div class="muted report-was">was ${money(c.prev)}</div></td></tr>`).join('');
  const highlights=[];
  if(r.biggestRise)highlights.push(`<li>${icon('arrow-up-right','small-ico')}<span>Biggest increase: <strong>${esc(r.biggestRise.name)}</strong>, up ${money(r.biggestRise.change)} from ${esc(prevLabel)}.</span></li>`);
  if(r.biggestFall)highlights.push(`<li>${icon('arrow-down-left','small-ico')}<span>Biggest drop: <strong>${esc(r.biggestFall.name)}</strong>, down ${money(-r.biggestFall.change)}.</span></li>`);
  if(r.isCurrent&&r.prevToDate!==null)highlights.push(`<li>${icon('calendar','small-ico')}<span>By day ${r.sameDay} of ${esc(prevLabel)} you had spent <strong>${money(r.prevToDate)}</strong>. This month so far: <strong>${money(r.expense)}</strong>.</span></li>`);
  if(r.bills.count)highlights.push(`<li>${icon('check','small-ico')}<span>Bills and subscriptions paid: <strong>${money(r.bills.amount)}</strong> across ${r.bills.count} payment${r.bills.count!==1?'s':''}.</span></li>`);
  if(r.budget)highlights.push(`<li>${icon('target','small-ico')}<span>${r.expense>r.budget?`Over your ${money(r.budget)} budget by <strong>${money(r.expense-r.budget)}</strong>.`:`${Math.round(r.expense/r.budget*100)}% of your ${money(r.budget)} budget used.`}</span></li>`);
  return `${heading('MONTHLY REPORT',esc(label),`Where your money went, compared with ${esc(prevLabel)}.`,monthPicker(viewMonth))}${banner()}
  <div class="grid-4">${metric('arrow-up-right','red','Money Out',money(r.expense),changeText(r.expenseChange,r.expensePct)+' vs '+esc(monthLabel(r.prev,true)))}${metric('arrow-down-left','green','Money In',money(r.income),changeText(round(r.income-r.prevIncome),r.incomePct,false)+' vs '+esc(monthLabel(r.prev,true)))}${metric('target',r.net>=0?'green':'red','Saved',money(r.net),r.income?`${Math.round(r.net/r.income*100)}% of money in`:'Money in − money out',r.net>=0?'positive':'negative')}${metric('chart','purple','Daily Average',money(r.dailyAvg),r.isCurrent?`Spent per day over ${r.elapsed} day${r.elapsed!==1?'s':''} so far`:`Spent per day in ${esc(monthLabel(r.month,true))}`)}</div>
  ${r.count||r.prevExpense||r.prevIncome?`${highlights.length?`<section class="panel report-highlights"><h2 class="panel-title">Highlights</h2><ul>${highlights.join('')}</ul></section>`:''}
  <section class="panel report-panel"><div class="panel-head"><div><h2 class="panel-title">Where your money went</h2><div class="panel-sub">Spending by category · ${esc(label)} vs ${esc(prevLabel)} · transfers and balance corrections left out</div></div></div>${rows?`<div class="table-wrap"><table class="money-table report-table"><thead><tr><th>Category</th><th class="align-right">${esc(monthLabel(r.month,true))}</th><th class="align-right">${esc(monthLabel(r.prev,true))}</th><th class="align-right">Change</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td><strong>Total</strong></td><td class="align-right"><strong>${money(r.expense)}</strong></td><td class="align-right">${money(r.prevExpense)}</td><td class="align-right">${changeText(r.expenseChange,r.expensePct)}<div class="muted report-was">was ${money(r.prevExpense)}</div></td></tr></tfoot></table></div>`:empty('🍩','No spending recorded','Nothing was spent in either month.')}</section>
  <div class="dashboard-columns"><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Six-month spending</h2><div class="panel-sub">Up to ${esc(label)}</div></div></div>${trendChart(r)}</section><section class="panel"><div class="panel-head"><div><h2 class="panel-title">Largest expenses</h2><div class="panel-sub">${esc(label)}</div></div><button class="panel-link" data-action="month-transactions">All ${esc(monthLabel(r.month,true))} transactions ${icon('chevron-right','small-ico')}</button></div>${r.top.length?`<div class="transaction-list">${r.top.map(txRow).join('')}</div>`:'<div class="mini-empty">No expenses this month.</div>'}</section></div>`
  :`<section class="panel">${empty('🗓️','Nothing recorded for '+esc(label),'Record income or spending in this month, or pick another month above.','Add transaction','new-transaction')}</section>`}`;}
