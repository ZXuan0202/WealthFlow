// Month view, Monthly Report and recurring bills (reminders + automatic logging).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');

const {withHook}=require('./load-app.cjs');
const NOW=Date.parse('2026-12-10T04:00:00Z'); // 10 Dec 2026, 12:00 MYT
class FixedDate extends Date{constructor(...a){super(...(a.length?a:[NOW]));}static now(){return NOW;}}
function storage(){const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};}
const at=(day,time='12:00')=>new Date(`${day}T${time}:00+08:00`).toISOString();
const tx=(id,type,amount,category,day,extra={})=>({id,type,amount,accountId:'a1',toAccountId:null,category,note:id,occurredAt:at(day),debtId:null,...extra});
function app(initial={}){
  const asked=[];
  const context=vm.createContext({
    window:{WEALTHFLOW_CLOUD:{url:'https://test.supabase.co',key:'sb_publishable_test'},addEventListener(){},innerWidth:1200},
    document:{addEventListener(){},querySelector(){return null;},getElementById(id){return id==='modal-root'?{innerHTML:''}:null;},activeElement:null},
    localStorage:storage(),sessionStorage:storage(),fetch:async()=>{throw Error('no network in this test');},crypto:webcrypto,console,URL,URLSearchParams,Intl,Date:FixedDate,
    navigator:{onLine:true},location:{origin:'https://example.test',pathname:'/',hash:'',protocol:'https:'},
    history:{replaceState(){}},setTimeout,clearTimeout,setInterval(){return 1;},clearInterval(){},
    confirm:m=>{asked.push(m);return true;}
  });
  const instrumentation=`
    render=()=>{};toast=message=>{globalThis.lastToast=message;};pullCloud=()=>Promise.resolve(false);closeModal=()=>{};
    globalThis.api={
      monthReport,shiftMonth,monthLabel,billTxId,autoBillEntries,billReminders,runBillChecks,saveBill,handleDelete,handleAction,
      renderTransactions,renderReport,renderOverview,renderBills,setViewMonth,stepMonth,nextBillDue,
      reset(seed){changeIdentity({access_token:'t',refresh_token:'r',user:{id:'U',email:'u@example.test'}});data=cleanData(seed);ops=[];booting=false;syncStatus='synced';persist();},
      set(name,value){if(name==='view')view=value;if(name==='syncStatus')syncStatus=value;if(name==='editingId')editingId=value;},
      state(){return {data,ops,view,viewMonth,txMonth,syncStatus};},
      lastToast(){return globalThis.lastToast;}
    };return;
  `;
  vm.runInContext(withHook(instrumentation),context);
  context.api.reset({accounts:[{id:'a1',name:'Maybank',type:'bank',openingBalance:5000}],...initial});
  return Object.assign(context.api,{asked});
}
const plain=x=>JSON.parse(JSON.stringify(x));

test('month helpers step across years and label months in words',()=>{
  const api=app();
  assert.equal(api.shiftMonth('2026-01',-1),'2025-12');
  assert.equal(api.shiftMonth('2026-12',1),'2027-01');
  assert.equal(api.monthLabel('2026-12'),'December 2026');
  assert.equal(api.state().viewMonth,'2026-12');
});

test('Monthly Report compares spending by category with last month',()=>{
  const api=app({transactions:[
    tx('n1','expense',300,'Food & Drinks','2026-12-02'),tx('n2','expense',100,'Transport','2026-12-08'),
    tx('n3','income',4000,'Salary','2026-12-01'),tx('n4','transfer',999,'Transfer','2026-12-03'),
    tx('p1','expense',200,'Food & Drinks','2026-11-05'),tx('p2','expense',150,'Shopping','2026-11-20'),
    tx('p3','income',3800,'Salary','2026-11-01'),tx('old','expense',50,'Health','2026-07-15'),
    tx('b1','expense',80,'Bills & Utilities','2026-12-05',{billId:'bill-1',billDue:'2026-12-05'})
  ]});
  const r=plain(api.monthReport('2026-12','2026-12-10'));
  assert.equal(r.expense,480);assert.equal(r.prevExpense,350);assert.equal(r.income,4000);
  assert.equal(r.expenseChange,130);assert.equal(r.expensePct,37.14);
  const food=r.categories.find(c=>c.name==='Food & Drinks');
  assert.deepEqual([food.amount,food.prev,food.change,food.pct],[300,200,100,50]);
  const shopping=r.categories.find(c=>c.name==='Shopping');
  assert.deepEqual([shopping.amount,shopping.prev,shopping.change],[0,150,-150]);
  assert.equal(r.categories[0].name,'Food & Drinks');
  assert.equal(r.biggestRise.name,'Food & Drinks');assert.equal(r.biggestFall.name,'Shopping');
  // Running month: compare with the first 10 days of November (only p1 on the 5th).
  assert.equal(r.isCurrent,true);assert.equal(r.elapsed,10);assert.equal(r.prevToDate,200);assert.equal(r.dailyAvg,48);
  assert.deepEqual(r.bills,{count:1,amount:80});
  assert.deepEqual(r.trend.map(x=>x.month),['2026-07','2026-08','2026-09','2026-10','2026-11','2026-12']);
  assert.equal(r.trend[0].expense,50);
  assert.deepEqual(r.top.map(t=>t.id),['n1','n2','b1']);
  // A past month uses the full month for the daily average and no same-day comparison.
  const nov=plain(api.monthReport('2026-11','2026-12-10'));
  assert.equal(nov.isCurrent,false);assert.equal(nov.elapsed,30);assert.equal(nov.prevToDate,null);
  const html=api.renderReport();
  assert.match(html,/December 2026/);assert.match(html,/Food &amp; Drinks/);assert.match(html,/By day 10 of November 2026/);
});

test('Transactions show one month at a time, or every month grouped',()=>{
  const api=app({transactions:[tx('d1','expense',10,'Food & Drinks','2026-12-02'),tx('n1','expense',20,'Food & Drinks','2026-11-02'),tx('o1','income',30,'Salary','2026-10-02')]});
  api.set('view','transactions');
  let html=api.renderTransactions();
  assert.match(html,/data-id="d1"/);assert.doesNotMatch(html,/data-id="n1"/);
  api.stepMonth(-1);
  assert.equal(api.state().txMonth,'2026-11');
  html=api.renderTransactions();
  assert.match(html,/data-id="n1"/);assert.doesNotMatch(html,/data-id="d1"/);
  api.stepMonth(1);api.stepMonth(1); // never past this month
  assert.equal(api.state().txMonth,'2026-12');
  api.setViewMonth('all');
  html=api.renderTransactions();
  assert.equal((html.match(/class="month-group"/g)||[]).length,3);
  assert.ok(html.indexOf('December 2026')<html.indexOf('November 2026'));
  // Overview follows the chosen month.
  api.setViewMonth('2026-11');
  assert.match(api.renderOverview(),/Cash In · Nov 2026/);
});

test('bill transaction ids are stable UUIDs per bill and due date',()=>{
  const api=app();
  const a=api.billTxId('bill-1','2026-12-01');
  assert.equal(a,api.billTxId('bill-1','2026-12-01'));
  assert.notEqual(a,api.billTxId('bill-1','2027-01-01'));
  assert.notEqual(a,api.billTxId('bill-2','2026-12-01'));
  assert.match(a,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

const bill=(extra={})=>({id:'bill-1',name:'Unifi',type:'bill',amount:139,frequency:'monthly',firstDueDate:'2026-09-05',accountId:'a1',category:'Bills & Utilities',autoLog:true,autoLogFrom:'2026-10-20',...extra});

test('automatic bills log each due date from the day it was switched on, once',()=>{
  const api=app({settings:{billSchedules:[bill()]}});
  const entries=plain(api.autoBillEntries('2026-12-10'));
  // Sep 5 and Oct 5 are before auto-logging was switched on: they stay as reminders.
  assert.deepEqual(entries.map(e=>e.billDue),['2026-11-05','2026-12-05']);
  assert.equal(entries[0].id,api.billTxId('bill-1','2026-11-05'));
  assert.equal(entries[0].amount,139);assert.equal(entries[0].accountId,'a1');assert.equal(entries[0].autoLogged,true);
  assert.equal(entries[0].occurredAt,at('2026-11-05','09:00'));
  const logged=plain(api.runBillChecks());
  assert.equal(logged.length,2);
  assert.equal(api.state().ops.length,2);
  assert.match(api.lastToast(),/2 bill payments logged automatically/);
  // Already logged: nothing more to do, even before the cloud confirms.
  api.set('syncStatus','synced');
  assert.equal(plain(api.state().ops).length,2);
  assert.deepEqual(plain(api.autoBillEntries('2026-12-10')),[]);
  // Next month's due date is not logged early.
  assert.deepEqual(plain(api.autoBillEntries('2027-01-04')),[]);
  assert.deepEqual(plain(api.autoBillEntries('2027-01-05')).map(e=>e.billDue),['2027-01-05']);
});

test('automatic logging waits for fresh synced data and skips paused, manual, paid or skipped bills',()=>{
  const api=app({settings:{billSchedules:[bill()]}});
  api.set('syncStatus','pending');
  assert.deepEqual(plain(api.runBillChecks()),[]);
  for(const extra of [{paused:true},{autoLog:false},{accountId:'missing'}]){
    api.reset({accounts:[{id:'a1',name:'Maybank',type:'bank',openingBalance:1}],settings:{billSchedules:[bill(extra)]}});
    assert.deepEqual(plain(api.autoBillEntries('2026-12-10')),[],JSON.stringify(extra));
  }
  api.reset({accounts:[{id:'a1',name:'Maybank',type:'bank',openingBalance:1}],
    transactions:[tx('manual','expense',139,'Bills & Utilities','2026-11-06',{billId:'bill-1',billDue:'2026-11-05'})],
    settings:{billSchedules:[bill()],billSkippedOccurrences:{'bill-1':['2026-12-05']}}});
  assert.deepEqual(plain(api.autoBillEntries('2026-12-10')),[]);
});

test('deleting an automatic payment skips that due date so it is not logged again',()=>{
  const api=app({settings:{billSchedules:[bill({autoLogFrom:'2026-12-01'})]}});
  const [entry]=api.runBillChecks();
  api.handleDelete('transactions',entry.id);
  assert.match(api.asked.at(-1),/marked as skipped/);
  const {data}=api.state();
  assert.equal(data.transactions.length,0);
  assert.deepEqual(plain(data.settings.billSkippedOccurrences),{'bill-1':['2026-12-05']});
  assert.deepEqual(plain(api.autoBillEntries('2026-12-10')),[]);
});

test('saving a bill: auto-logging needs an account and starts today; resuming restarts it',async()=>{
  const api=app();
  const form={name:'Netflix',type:'subscription',amount:'54.90',frequency:'monthly',firstDueDate:'2026-11-15',accountId:'',category:'Subscriptions',autoLog:'on',remindDays:'1'};
  assert.throws(()=>api.saveBill(form),/default payment account/);
  api.saveBill({...form,accountId:'a1'});
  let [saved]=api.state().data.settings.billSchedules;
  assert.equal(saved.autoLog,true);assert.equal(saved.autoLogFrom,'2026-12-10');assert.equal(saved.remindDays,1);
  // Nov 15 was before today, so nothing is back-filled.
  assert.deepEqual(plain(api.autoBillEntries('2026-12-10')),[]);
  await api.handleAction('toggle-bill',saved.id,null);
  assert.equal(api.state().data.settings.billSchedules[0].paused,true);
  api.reset({accounts:[{id:'a1',name:'Maybank',type:'bank',openingBalance:1}],settings:{billSchedules:[{...saved,paused:true,autoLogFrom:'2026-01-01'}]}});
  await api.handleAction('toggle-bill',saved.id,null);
  saved=api.state().data.settings.billSchedules[0];
  assert.equal(saved.paused,false);assert.equal(saved.autoLogFrom,'2026-12-10');
  // Turning it off removes the start date.
  api.set('editingId',saved.id);
  api.saveBill({...form,accountId:'a1',autoLog:undefined});
  assert.equal(api.state().data.settings.billSchedules[0].autoLogFrom,undefined);
});

test('reminders show bills inside their reminder window, and Overview lists them',()=>{
  const api=app({settings:{billSchedules:[
    bill({id:'soon',name:'Insurance',autoLog:false,firstDueDate:'2026-12-12',remindDays:3}),
    bill({id:'later',name:'Gym',autoLog:false,firstDueDate:'2026-12-20',remindDays:3}),
    bill({id:'week',name:'Road tax',autoLog:false,firstDueDate:'2026-12-16',remindDays:7}),
    bill({id:'late',name:'Phone',autoLog:false,firstDueDate:'2026-12-01',frequency:'once'})
  ]}});
  assert.deepEqual(plain(api.billReminders()).map(b=>b.id),['late','soon','week']);
  const html=api.renderOverview().split('class="quick-entry"')[0]; // the Bills to pay panel only
  assert.match(html,/Bills to pay/);assert.match(html,/Overdue by 9 days/);assert.match(html,/Due in 2 days/);assert.doesNotMatch(html,/Gym/);
});
