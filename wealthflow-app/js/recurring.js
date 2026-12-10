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
// Expenses to create now: every unpaid, unskipped due date from autoLogFrom up to today.
function autoBillEntries(now=today()){const out=[],skips=billSkips();
  for(const b of billSchedules()){if(!autoLogs(b)||!b.autoLogFrom)continue;const paid=paidBillOccurrences(b),skipped=new Set(skips[b.id]||[]);
    for(let i=0;i<2400;i++){const day=billDate(b,i);if(!day||day>now)break;if(day<b.autoLogFrom||paid.has(day)||skipped.has(day))continue;
      const id=billTxId(b.id,day);if(byId('transactions',id))continue;
      const at=Math.min(Date.now(),new Date(day+'T09:00:00+08:00').getTime());
      out.push({id,type:'expense',amount:round(Number(b.amount)||0),accountId:b.accountId,toAccountId:null,category:b.category||'Bills & Utilities',note:`Auto: ${b.name}`.slice(0,140),occurredAt:new Date(at).toISOString(),debtId:null,billId:b.id,billDue:day,autoLogged:true});}}
  return out.filter(t=>t.amount>0);}
// Bills inside their reminder window (or overdue), soonest first.
function billReminders(){return dueBills().filter(b=>b.next.days<=remindDays(b));}
function dueText(next){return next.days<0?`Overdue by ${-next.days} day${next.days!==-1?'s':''}`:next.days===0?'Due today':next.days===1?'Due tomorrow':`Due in ${next.days} days`;}
function billReminderPanel(){const list=billReminders();if(!list.length)return '';
  return `<section class="panel bill-reminders" aria-label="Bills to pay"><div class="panel-head"><div><h2 class="panel-title">${icon('calendar','small-ico')} Bills to pay</h2><div class="panel-sub">Due soon or overdue · ${list.length} item${list.length!==1?'s':''}</div></div><button class="panel-link" data-nav="bills">All bills ${icon('chevron-right','small-ico')}</button></div>${list.map(b=>{const status=dueStatus(b.next),auto=willAutoLog(b,b.next.day);return `<div class="reminder-row"><div class="reminder-info"><strong>${esc(b.name)}</strong><span>${money(b.amount)} · ${prettyDay(b.next.day)}${auto?` · logs itself from ${esc(accName(b.accountId))}`:''}</span></div><span class="mini-status ${status[1]}">${dueText(b.next)}</span><div class="reminder-actions">${auto?`<span class="auto-chip">${icon('refresh','small-ico')} Automatic</span>`:`${button('Record payment','pay-bill','btn-primary btn-sm',`data-id="${esc(b.id)}"`)}${button('Skip','skip-bill','btn-light btn-sm',`data-id="${esc(b.id)}"`)}`}</div></div>`;}).join('')}</section>`;}

// Phone / desktop notifications. Permission is per device, so the choice is kept on this device only.
const notifyKey=()=>'wealthflow_bill_notify_v1_'+(userId()||'none');
const notifiedKey=()=>'wealthflow_bill_notified_v1_'+(userId()||'none');
const notifySupported=()=>typeof Notification!=='undefined';
const notifyOn=()=>notifySupported()&&Notification.permission==='granted'&&localStorage.getItem(notifyKey())==='true';
function billNotifySettings(){const supported=notifySupported(),on=notifyOn(),denied=supported&&Notification.permission==='denied';
  return `<section class="setting-block"><h3>Bill reminders</h3><p>Bills due soon show at the top of Overview. You can also get a notification on this device when a bill is due or logs itself. Notifications arrive when WealthFlow is opened or running; it does not wake a closed app.</p>${!supported?`<div class="info-strip">${icon('info')} This browser cannot show notifications.</div>`:denied?`<div class="info-strip">${icon('info')} Notifications are blocked for this site. Allow them in your browser's site settings.</div>`:on?`<div class="settings-actions"><span class="mini-status">On for this device</span>${button('Turn off','bill-notify-off','btn-light')}</div>`:button(icon('calendar')+' Turn on notifications','bill-notify-on','btn-ghost')}</section>`;}
async function enableBillNotify(){if(!notifySupported())return toast('This browser cannot show notifications.');const result=await Notification.requestPermission();if(result!=='granted'){render();return toast('Notifications were not allowed.');}localStorage.setItem(notifyKey(),'true');render();toast('Bill reminders will notify you on this device.');void notifyBills([]);}
function disableBillNotify(){localStorage.removeItem(notifyKey());render();toast('Bill notifications turned off on this device.');}
async function showNotice(title,body,tag){try{const reg=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration();if(reg){await reg.showNotification(title,{body,tag,icon:'icons/icon-192.png',badge:'icons/icon-192.png'});return;}new Notification(title,{body,tag,icon:'icons/icon-192.png'});}catch{}}
// Each reminder is sent once per device: once when it enters its window, once on the due date.
async function notifyBills(logged){if(!notifyOn())return;const seen=new Set(read(notifiedKey(),[])),fresh=[];
  for(const t of logged){const key='auto|'+t.id;if(!seen.has(key)){seen.add(key);fresh.push(['Bill logged: '+t.note.replace(/^Auto: /,''),`${money(t.amount)} recorded from ${accName(t.accountId)} for ${prettyDay(t.billDue)}.`,key]);}}
  for(const b of billReminders()){if(willAutoLog(b,b.next.day)&&b.next.days>0)continue;const key=`${b.id}|${b.next.day}|${b.next.days<=0?'due':'soon'}`;if(seen.has(key))continue;seen.add(key);fresh.push([`${b.name}: ${dueText(b.next).toLowerCase()}`,`${money(b.amount)} due ${prettyDay(b.next.day)}.`,key]);}
  localStorage.setItem(notifiedKey(),JSON.stringify([...seen].slice(-300)));
  for(const [title,body,tag] of fresh)await showNotice(title,body,tag);}
// Runs after each successful cloud load, so it only works from fresh, complete data.
function runBillChecks(){if(!auth?.access_token||booting||syncStatus!=='synced'||ops.length)return [];
  const entries=autoBillEntries();
  if(entries.length){mutate(entries.map(record=>({kind:'transactions',record})));toast(entries.length===1?`Bill logged automatically: ${entries[0].note.replace(/^Auto: /,'')} ${money(entries[0].amount)}.`:`${entries.length} bill payments logged automatically.`);}
  void notifyBills(entries);return entries;}
