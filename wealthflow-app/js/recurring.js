/* WealthFlow — recurring bills: due-date reminders and optional automatic logging.
   A bill with autoLog records its own expense on each due date from autoLogFrom
   (the day auto-logging was switched on), into its default account. The
   transaction id is derived from the bill and due date, so two devices that log
   the same due date write the same record instead of a duplicate.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
const REMIND_CHOICES=[[0,'On the due date'],[1,'1 day before'],[3,'3 days before'],[7,'1 week before']];
const remindDays=b=>REMIND_CHOICES.some(x=>x[0]===b?.remindDays)?b.remindDays:3;
const remindLabel=b=>Object.fromEntries(REMIND_CHOICES)[remindDays(b)];
// Same bill + due date always gives the same UUID (v4 layout, hashed with FNV-1a).
function billTxId(billId,day){let hex='';for(const seed of [0x811c9dc5,0x01000193,0x2c1b3c6d,0x297a2d39]){let h=seed>>>0;for(const ch of `${billId}|${day}|${seed}`){h^=ch.charCodeAt(0);h=Math.imul(h,0x01000193)>>>0;}hex+=h.toString(16).padStart(8,'0');}
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-${'89ab'[parseInt(hex[16],16)&3]}${hex.slice(17,20)}-${hex.slice(20,32)}`;}
const autoLogs=b=>!!b?.autoLog&&!b.paused&&!!byId('accounts',b.accountId);
// Due dates that are scheduled to log themselves (today or later, from autoLogFrom on).
const willAutoLog=(b,day)=>autoLogs(b)&&day>=(b.autoLogFrom||'9999-12-31');
// Changing a bill's date or frequency moves every due date, so payments already made no
// longer line up. Due dates up to coveredUntil count as handled: the last one paid or
// skipped, plus half a cycle. A first due date after that is taken exactly as entered.
const BILL_HALF_DAYS={weekly:3,monthly:15,quarterly:45,halfyear:91,yearly:182};
const billCovered=(b,day)=>!!b.coveredUntil&&day<=b.coveredUntil;
const billHandledDays=b=>[...paidBillOccurrences(b),...(billSkips()[b.id]||[])].sort();
function coveredAfterReschedule(old,next){const last=billHandledDays(old).pop();if(!last||next.firstDueDate>last)return '';
  const half=Math.min(BILL_HALF_DAYS[old.frequency]??999,BILL_HALF_DAYS[next.frequency]??999);return addDays(last,half===999?0:half);}
// ---- The same payment recorded twice ----
// A phone notification and a bill, Pay Later or manual entry can describe one payment.
// Returns the entry already recorded for it, if there is one. Bill dates and bank dates
// can differ by a few days; a manual entry is normally typed the same day.
const HOUR=3600000;
function recordedPayment(record,fromPhone){
  const at=new Date(record.occurredAt).getTime(),sen=Math.round(Number(record.amount)*100);if(!(sen>0))return null;
  return data.transactions.find(t=>{
    if(t.id===record.id||t.type!==record.type||Math.round(Number(t.amount)*100)!==sen||(t.source==='phone')===fromPhone)return false;
    const gap=Math.abs(new Date(t.occurredAt).getTime()-at);
    if(t.type==='transfer')return t.accountId===record.accountId&&t.toAccountId===record.toAccountId&&gap<=6*HOUR;
    if(fromPhone&&(t.billId||t.debtId||t.debtSplits))return gap<=72*HOUR;
    return t.accountId===record.accountId&&gap<=(fromPhone?6:72)*HOUR;
  })||null;
}
function confirmNotRecorded(tx){const hit=recordedPayment(tx,false);return !hit||confirm(`Your phone already recorded ${money(hit.amount)} from ${accName(hit.accountId)} on ${formatDate(hit.occurredAt)} (${hit.note||hit.category}). If this is the same payment, choose Cancel and delete that entry first, or it will count twice. Record it anyway?`);}
// A payment added from the phone before the bill logged itself: same account and amount,
// within three days, and naming the bill. It is linked to the bill instead of logged again.
const BILL_WORDS=/^(bill|bills|plan|monthly|payment|subscription|auto|the|and|for|sdn|bhd)$/;
function phonePaymentFor(entry,name,used){const words=String(name||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2&&!BILL_WORDS.test(w)),at=new Date(entry.billDue+'T12:00:00+08:00').getTime();
  return data.transactions.find(t=>t.source==='phone'&&t.type==='expense'&&!t.billId&&!t.debtId&&!t.debtSplits&&!used.has(t.id)&&t.accountId===entry.accountId&&Math.round(Number(t.amount)*100)===Math.round(entry.amount*100)&&Math.abs(new Date(t.occurredAt).getTime()-at)<=84*HOUR&&words.some(w=>String(t.note||'').toLowerCase().includes(w)))||null;}
// Expenses to create now: every unpaid, unskipped due date from autoLogFrom up to today.
function autoBillEntries(now=today()){const out=[],skips=billSkips();
  for(const b of billSchedules()){if(!autoLogs(b)||!b.autoLogFrom)continue;const paid=paidBillOccurrences(b),skipped=new Set(skips[b.id]||[]);
    for(let i=0;i<2400;i++){const day=billDate(b,i);if(!day||day>now)break;if(day<b.autoLogFrom||paid.has(day)||skipped.has(day)||billCovered(b,day))continue;
      const id=billTxId(b.id,day);if(byId('transactions',id))continue;
      const at=Math.min(Date.now(),new Date(day+'T09:00:00+08:00').getTime());
      out.push({id,type:'expense',amount:round(Number(b.amount)||0),accountId:b.accountId,toAccountId:null,category:b.category||'Bills & Utilities',note:`Auto: ${b.name}`.slice(0,140),occurredAt:new Date(at).toISOString(),debtId:null,billId:b.id,billDue:day,autoLogged:true});}}
  return out.filter(t=>t.amount>0);}
// Bills inside their reminder window (or overdue), soonest first.
function billReminders(){return dueBills().filter(b=>b.next.days<=remindDays(b));}
// Pay Later bills due within 3 days, plus anything overdue, in the same shape as a bill reminder.
function payLaterReminders(){const now=today();
  return plProviderList().map(p=>{const bill=plBill(p,now),soon=bill.amount>0&&diffDays(bill.day,now)<=3;if(!soon&&!bill.overdue)return null;
    const day=bill.overdue?plPurchases(p.name).filter(d=>owed(d)>0).map(d=>nextDue(d).day).sort()[0]:bill.day;
    return {payLater:true,id:p.name,name:`${p.name} bill`,amount:soon?bill.amount:bill.overdue,next:{day,days:diffDays(day,now)}};}).filter(Boolean);}
const allReminders=()=>[...billReminders(),...payLaterReminders()].sort((a,b)=>a.next.day.localeCompare(b.next.day));
// ---- Bills still to come before payday ----
// settings.payday is a day of the month. Not set means the 1st, so bills to the end of
// this month count. 0 means the user chose not to subtract bills.
const paydayDay=()=>{const n=Number(data.settings?.payday??1);return Number.isInteger(n)&&n>=0&&n<=31?n:1;};
function nextPayday(now=today()){const dueDay=paydayDay();if(!dueDay)return '';const m=now.slice(0,7),day=plBillDay({dueDay},m);return day>now?day:plBillDay({dueDay},shiftMonth(m,1));}
// Unpaid bills due before `until`. A bill counts one overdue date at most: older gaps are
// usually payments nobody recorded. Bills paid from an account that is not included in
// usable money, and bills the phone already recorded, are left out.
function comingBills(until,withPayLater,now=today()){const out=[],skips=billSkips(),used=new Set();
  for(const b of billSchedules()){const account=byId('accounts',b.accountId),amount=round(Number(b.amount)||0);if(b.paused||!(amount>0)||(account&&!isUsableAccount(account)))continue;
    const paid=paidBillOccurrences(b),skipped=new Set(skips[b.id]||[]),ahead=[];let late='';
    for(let i=0;i<2400;i++){const day=billDate(b,i);if(!day||day>=until)break;if(paid.has(day)||skipped.has(day)||billCovered(b,day))continue;
      const hit=phonePaymentFor({billDue:day,accountId:b.accountId,amount},b.name,used);if(hit){used.add(hit.id);continue;}
      if(day<now)late=day;else ahead.push(day);}
    for(const day of late?[late,...ahead]:ahead)out.push({name:b.name,day,amount,overdue:day<now});}
  if(withPayLater)for(const p of plProviderList()){const bill=plBill(p,now),name=`${p.name} bill`;
    if(bill.day<until){if(bill.amount>0)out.push({name,day:bill.day,amount:bill.amount,overdue:bill.overdue>0});}
    else if(bill.overdue>0)out.push({name,day:bill.day,amount:bill.overdue,overdue:true});
    for(const x of bill.upcoming)if(x.day<until&&x.amount>0)out.push({name,day:x.day,amount:x.amount,overdue:false});}
  return out.sort((a,b)=>a.day.localeCompare(b.day));}
function comingBillsHtml(info){const n=info.coming.length,chosen=paydayDay();
  return `${n?`<details class="coming-bills"><summary>${n} bill${n!==1?'s':''} still to pay</summary>${info.coming.map(x=>`<div><span>${esc(x.name)}<small>${x.overdue?'Overdue':prettyDay(x.day)}</small></span><b>${money(x.amount)}</b></div>`).join('')}</details>`:''}<label class="payday-row" for="payday-select"><span>My payday (day of the month)</span><select class="form-input" id="payday-select">${Array.from({length:31},(_,i)=>i+1).map(d=>`<option value="${d}" ${d===chosen?'selected':''}>${d}</option>`).join('')}<option value="0" ${chosen===0?'selected':''}>Don't subtract bills</option></select></label>`;}
function dueText(next){return next.days<0?`Overdue by ${-next.days} day${next.days!==-1?'s':''}`:next.days===0?'Due today':next.days===1?'Due tomorrow':`Due in ${next.days} days`;}
function billReminderPanel(){const list=allReminders();if(!list.length)return '';
  return `<section class="panel bill-reminders" aria-label="Bills to pay"><div class="panel-head"><div><h2 class="panel-title">${icon('calendar','small-ico')} Bills to pay</h2><div class="panel-sub">Due soon or overdue · ${list.length} item${list.length!==1?'s':''}</div></div><button class="panel-link" data-nav="bills">All bills ${icon('chevron-right','small-ico')}</button></div>${list.map(b=>{const status=dueStatus(b.next),auto=!b.payLater&&willAutoLog(b,b.next.day);return `<div class="reminder-row"><div class="reminder-info"><strong>${esc(b.name)}</strong><span>${money(b.amount)} · ${prettyDay(b.next.day)}${auto?` · logs itself from ${esc(accName(b.accountId))}`:''}</span></div><span class="mini-status ${status[1]}">${dueText(b.next)}</span><div class="reminder-actions">${b.payLater?button('Pay bill','pay-paylater-bill','btn-primary btn-sm',`data-id="${esc(b.id)}"`):auto?`<span class="auto-chip">${icon('refresh','small-ico')} Automatic</span>`:`${button('Record payment','pay-bill','btn-primary btn-sm',`data-id="${esc(b.id)}"`)}${button('Skip','skip-bill','btn-light btn-sm',`data-id="${esc(b.id)}"`)}`}</div></div>`;}).join('')}</section>`;}

// Phone / desktop notifications. Permission is per device, so the choice is kept on this device only.
const notifyKey=()=>'wealthflow_bill_notify_v1_'+(userId()||'none');
const notifiedKey=()=>'wealthflow_bill_notified_v1_'+(userId()||'none');
const notifySupported=()=>typeof Notification!=='undefined';
const notifyOn=()=>notifySupported()&&Notification.permission==='granted'&&localStorage.getItem(notifyKey())==='true';
function billNotifySettings(){const supported=notifySupported(),on=notifyOn(),denied=supported&&Notification.permission==='denied';
  return `<section class="setting-block"><h3>Bill reminders</h3><p>Bills and Pay Later bills due soon show at the top of Overview. You can also get a notification on this device when a bill is due or logs itself. Notifications arrive when WealthFlow is opened or running; it does not wake a closed app.</p>${!supported?`<div class="info-strip">${icon('info')} This browser cannot show notifications.</div>`:denied?`<div class="info-strip">${icon('info')} Notifications are blocked for this site. Allow them in your browser's site settings.</div>`:on?`<div class="settings-actions"><span class="mini-status">On for this device</span>${button('Turn off','bill-notify-off','btn-light')}</div>`:button(icon('calendar')+' Turn on notifications','bill-notify-on','btn-ghost')}</section>`;}
async function enableBillNotify(){if(!notifySupported())return toast('This browser cannot show notifications.');const result=await Notification.requestPermission();if(result!=='granted'){render();return toast('Notifications were not allowed.');}localStorage.setItem(notifyKey(),'true');render();toast('Bill reminders will notify you on this device.');void notifyBills([]);}
function disableBillNotify(){localStorage.removeItem(notifyKey());render();toast('Bill notifications turned off on this device.');}
async function showNotice(title,body,tag){try{const reg=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration();if(reg){await reg.showNotification(title,{body,tag,icon:'icons/icon-192.png',badge:'icons/icon-192.png'});return;}new Notification(title,{body,tag,icon:'icons/icon-192.png'});}catch{}}
// Each reminder is sent once per device: once when it enters its window, once on the due date.
async function notifyBills(logged){if(!notifyOn())return;const seen=new Set(read(notifiedKey(),[])),fresh=[];
  for(const t of logged){const key='auto|'+t.id;if(!seen.has(key)){seen.add(key);fresh.push(['Bill logged: '+t.note.replace(/^Auto: /,''),`${money(t.amount)} recorded from ${accName(t.accountId)} for ${prettyDay(t.billDue)}.`,key]);}}
  for(const b of allReminders()){if(!b.payLater&&willAutoLog(b,b.next.day)&&b.next.days>0)continue;const key=`${b.id}|${b.next.day}|${b.next.days<=0?'due':'soon'}`;if(seen.has(key))continue;seen.add(key);fresh.push([`${b.name}: ${dueText(b.next).toLowerCase()}`,`${money(b.amount)} due ${prettyDay(b.next.day)}.`,key]);}
  localStorage.setItem(notifiedKey(),JSON.stringify([...seen].slice(-300)));
  for(const [title,body,tag] of fresh)await showNotice(title,body,tag);}
// Runs after each successful cloud load, so it only works from fresh, complete data.
function runBillChecks(){if(!auth?.access_token||booting||syncStatus!=='synced'||ops.length)return [];
  const used=new Set(),entries=[],matched=[];
  for(const e of autoBillEntries()){const hit=phonePaymentFor(e,billSchedules().find(b=>b.id===e.billId)?.name,used);if(hit){used.add(hit.id);matched.push({...hit,billId:e.billId,billDue:e.billDue,autoMatched:true});}else entries.push(e);}
  if(entries.length||matched.length)mutate([...matched,...entries].map(record=>({kind:'transactions',record})));
  if(matched.length)toast(`${matched.length} bill payment${matched.length===1?'':'s'} matched to ${matched.length===1?'an entry':'entries'} from your phone.`);
  if(entries.length){toast(entries.length===1?`Bill logged automatically: ${entries[0].note.replace(/^Auto: /,'')} ${money(entries[0].amount)}.`:`${entries.length} bill payments logged automatically.`);}
  void notifyBills(entries);return entries;}
