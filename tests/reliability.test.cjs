// V5.7: double counting, offline start, bill date changes, settings merge, notification wording.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const parser=require('../wealthflow-app/capture-parser.js');
const {withHook}=require('./load-app.cjs');

const NOW=Date.parse('2026-12-10T04:00:00Z'); // 10 Dec 2026, 12:00 MYT
class FixedDate extends Date{constructor(...a){super(...(a.length?a:[NOW]));}static now(){return NOW;}}
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at=(day,time='12:00')=>new Date(`${day}T${time}:00+08:00`).toISOString();
const plain=x=>JSON.parse(JSON.stringify(x));
const json=(data,status=200,headers={})=>new Response(status===204?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
const never=()=>new Promise(()=>{});
const wait=()=>new Promise(r=>setTimeout(r,20));
function storage(){const v=new Map();return {values:v,getItem:k=>v.get(k)??null,setItem:(k,x)=>v.set(k,String(x)),removeItem:k=>v.delete(k)};}
function app(fetch=never,seed={}){
  const asked=[],answers={ok:true},local=storage(),modal={innerHTML:''};
  const context=vm.createContext({
    window:{WEALTHFLOW_CLOUD:{url:'https://test.supabase.co',key:'sb_publishable_test'},WealthFlowCapture:parser,addEventListener(){},innerWidth:1200},
    document:{addEventListener(){},querySelector(){return null;},getElementById(x){return x==='modal-root'?modal:null;},activeElement:null},
    localStorage:local,sessionStorage:storage(),fetch,crypto:webcrypto,console,URL,URLSearchParams,Intl,Date:FixedDate,
    navigator:{onLine:true},location:{origin:'https://example.test',pathname:'/',hash:'',protocol:'https:'},
    history:{replaceState(){}},setTimeout,clearTimeout,setInterval(){return 1;},clearInterval(){},confirm:m=>{asked.push(m);return answers.ok;}
  });
  vm.runInContext(withHook(`render=()=>{};toast=m=>{globalThis.lastToast=m;};globalThis.run=code=>eval(code);globalThis.give=(k,v)=>{globalThis[k]=v;};return;`),context);
  context.give('seed',seed);
  context.run(`changeIdentity({access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'U',email:'u@example.test'}});rememberSession=true;writeAuthStorage();data=cleanData(seed);booting=false;syncStatus='synced';persist();`);
  return {run:context.run,give:context.give,asked,answers,local,toast:()=>context.lastToast};
}
const bank={id:id(1),name:'Maybank',type:'bank',openingBalance:1000};
const item=(n,message,when=at('2026-12-10','11:00'))=>({id:id(n),source:'MAE',message,received_at:when});
const netflix={id:'b1',name:'Netflix',type:'subscription',amount:55,frequency:'monthly',firstDueDate:'2026-12-10',accountId:id(1),category:'Subscriptions',autoLog:true,autoLogFrom:'2026-12-01'};
const show=(a,...items)=>{a.give('items',items);a.run('captures=items');};

// ---- 1. The same payment recorded twice ----
test('a phone notification for a bill that logged itself is flagged, not added',async()=>{
  const a=app(never,{accounts:[bank],settings:{billSchedules:[netflix]}});
  a.run('runBillChecks()');
  show(a,item(9,'You have paid RM55.00 to Netflix'),item(10,'You have paid RM12.00 to KFC'));
  assert.match(a.run('phoneInbox()'),/Already recorded\?/);
  await a.run(`handleCaptureAction('capture-add-all')`);
  assert.deepEqual(plain(a.run('data.transactions.map(t=>t.amount)')),[55,12]);
  assert.equal(a.run('captures.length'),1,'the flagged item stays for the user to decide');
});
test('a phone notification for a Pay Later bill already paid is flagged',async()=>{
  const a=app(never,{accounts:[bank],debts:[{id:id(2),merchant:'Shopee SPayLater',total:300,installments:3,firstDueDate:'2026-12-10',paidBefore:0}]});
  a.run(`savePlBill({provider:'Shopee SPayLater',accountId:'${id(1)}',amount:100,occurredAt:mytInput()})`);
  show(a,item(9,'You have paid RM100.00 to Shopee'));
  await a.run(`handleCaptureAction('capture-add-all')`);
  assert.equal(a.run('data.transactions.length'),1);
});
test('different amounts, other days and other accounts are not flagged',()=>{
  const a=app(never,{accounts:[bank,{...bank,id:id(3),name:'TNG'}],transactions:[{id:id(20),type:'expense',amount:10,accountId:id(1),toAccountId:null,category:'Other',note:'Lunch',occurredAt:at('2026-12-10','10:00'),debtId:null}]});
  const hit=(amount,accountId,when)=>!!a.run(`recordedPayment({type:'expense',amount:${amount},accountId:'${accountId}',occurredAt:'${when}'},true)`);
  assert.equal(hit(10,id(1),at('2026-12-10','11:00')),true);
  assert.equal(hit(10.01,id(1),at('2026-12-10','11:00')),false);
  assert.equal(hit(10,id(3),at('2026-12-10','11:00')),false);
  assert.equal(hit(10,id(1),at('2026-12-11','11:00')),false);
});
test('when the phone recorded it first, the bill links to it instead of logging again',()=>{
  const phone={id:id(20),type:'expense',amount:55,accountId:id(1),toAccountId:null,category:'Subscriptions',note:'NETFLIX.COM',occurredAt:at('2026-12-09'),debtId:null,source:'phone',captureId:id(9)};
  const a=app(never,{accounts:[bank],transactions:[phone],settings:{billSchedules:[netflix]}});
  a.run('runBillChecks()');
  assert.equal(a.run('data.transactions.length'),1);
  assert.equal(a.run('data.transactions[0].billDue'),'2026-12-10');
  assert.equal(a.run(`nextBillDue(data.settings.billSchedules[0]).day`),'2027-01-10');
  // An unrelated payment of the same amount must not be mistaken for the bill.
  const b=app(never,{accounts:[bank],transactions:[{...phone,note:'Petronas'}],settings:{billSchedules:[netflix]}});
  b.run('runBillChecks()');
  assert.equal(b.run('data.transactions.length'),2);
});
test('paying a bill by hand warns if the phone already recorded it',()=>{
  const phone={id:id(20),type:'expense',amount:55,accountId:id(1),toAccountId:null,category:'Other',note:'Netflix',occurredAt:at('2026-12-09'),debtId:null,source:'phone'};
  const a=app(never,{accounts:[bank],transactions:[phone],settings:{billSchedules:[{...netflix,autoLog:false}]}});
  a.answers.ok=false;
  const pay=`saveBillPayment({billId:'b1',billDue:'2026-12-10',accountId:'${id(1)}',amount:'55',occurredAt:'2026-12-10T12:00'})`;
  a.run(pay);
  assert.match(a.asked[0],/already recorded/);assert.equal(a.run('data.transactions.length'),1);
  a.answers.ok=true;a.run(pay);
  assert.equal(a.run('data.transactions.length'),2);
});

// ---- 2. Starting without a connection ----
for(const [name,reply] of [['offline',async()=>{throw TypeError('offline');}],['during a server problem',async()=>json({message:'down'},503)]])
  test(`opening the app ${name} keeps the user signed in with the saved copy`,async()=>{
    let answer=reply;
    const a=app(async(url,o)=>answer(url,o),{accounts:[bank]});
    await a.run('resumeCloud()');
    assert.equal(a.run('userId()'),'U');
    assert.equal(a.run('data.accounts.length'),1);
    assert.equal(a.run('booting'),false);
    assert.equal(a.run('resumePending'),true);
    assert.ok(a.local.values.has('wealthflow_auth_v1'),'still remembered on this device');
    answer=async url=>url.endsWith('/auth/v1/user')?json({id:'U'}):/capture_inbox/.test(url)?json([]):json([{id:id(1),kind:'accounts',payload:bank}],200,{'Content-Range':'0-0/1'});
    a.give('WebSocket',class{close(){}});
    await a.run('resumeCloud()');
    assert.equal(a.run('syncStatus'),'synced');
    assert.equal(a.run('resumePending'),false);
  });
test('a session the server rejects still signs out, and keeps unsynced changes',async()=>{
  const a=app(async url=>/token\?/.test(url)?json({error_description:'Invalid Refresh Token'},400):json({msg:'bad jwt'},401),{accounts:[bank]});
  a.run(`ops=[{kind:'accounts',record:data.accounts[0],user_id:'U'}];storeQueue()`);
  await a.run('resumeCloud()');
  assert.equal(a.run('auth'),null);
  assert.equal(a.run('data.accounts.length'),0);
  assert.equal(JSON.parse(a.local.values.get('wealthflow_private_queue_v5_U')).length,1);
});
test('requests that need a new session share one refresh',async()=>{
  let refreshes=0;
  const a=app(async(url,o)=>{
    if(/token\?/.test(url)){refreshes++;await wait();return json({access_token:'t2',refresh_token:'r2',expires_in:3600,user:{id:'U'}});}
    return o.headers.Authorization==='Bearer t2'?json([]):json({msg:'expired'},401);
  });
  await Promise.all([a.run(`cloudFetch('/a')`),a.run(`cloudFetch('/b')`)]);
  assert.equal(refreshes,1);
});

// ---- 3. Changing a bill's date ----
const paid=['2026-09-05','2026-10-05','2026-11-05','2026-12-05'].map((day,i)=>({id:id(30+i),type:'expense',amount:50,accountId:id(1),toAccountId:null,category:'Bills & Utilities',note:'Phone',occurredAt:at(day),debtId:null,billId:'b1',billDue:day}));
const phoneBill={id:'b1',name:'Phone',type:'bill',amount:50,frequency:'monthly',firstDueDate:'2026-09-05',accountId:id(1),category:'Bills & Utilities',autoLog:true,autoLogFrom:'2026-09-01'};
const reschedule=(changes,autoLog='on')=>{
  const a=app(never,{accounts:[bank],transactions:paid,settings:{billSchedules:[{...phoneBill,autoLog:autoLog==='on'}]}});
  a.give('form',{...phoneBill,amount:'50',remindDays:'3',autoLog,...changes});
  a.run(`editingId='b1';saveBill(form);ops=[];syncStatus='synced';runBillChecks()`);
  return {a,count:a.run('data.transactions.length'),next:a.run('nextBillDue(data.settings.billSchedules[0])?.day')};
};
test('moving a bill from the 5th to the 7th does not log past payments again',()=>{
  const r=reschedule({firstDueDate:'2026-09-07'});
  assert.equal(r.count,4);assert.equal(r.next,'2027-01-07');
  assert.match(r.a.asked[0],/7 Jan 2027/);
});
test('a bill paid by hand is not shown as overdue after its date changes',()=>{
  assert.equal(reschedule({firstDueDate:'2026-09-07'},undefined).next,'2027-01-07');
});
test('an exact next due date is used as entered',()=>{
  assert.equal(reschedule({firstDueDate:'2026-12-12'}).next,'2026-12-12');
});
test('a later day that has not been paid yet stays due this month',()=>{
  assert.equal(reschedule({firstDueDate:'2026-09-25'}).next,'2026-12-25');
});

// ---- 4. Settings changed on two devices ----
function cloud(payload){
  const s={row:payload&&{id:id(50),kind:'settings',payload:{id:id(50),...payload},updated_at:'v1'},online:true,version:1,beforePatch:null,patches:0};
  s.fetch=async(url,o={})=>{
    if(!s.online)throw TypeError('offline');
    if(/capture_inbox/.test(url))return json([]);
    const q=new URL(url).searchParams;
    if(o.method==='POST'){s.row={...JSON.parse(o.body)[0],updated_at:'v'+(++s.version)};return json(null,204);}
    if(o.method==='PATCH'){
      s.patches++;if(s.beforePatch){const f=s.beforePatch;s.beforePatch=null;f();}
      if(q.get('updated_at')!=='eq.'+s.row.updated_at)return json([]);
      s.row={...s.row,payload:JSON.parse(o.body).payload,updated_at:'v'+(++s.version)};return json([{id:s.row.id}]);
    }
    const rows=s.row?[s.row]:[];
    return json(rows,200,{'Content-Range':rows.length?'0-0/1':'*/0'});
  };
  return s;
}
const change=(a,expr)=>a.run(`mutate([{kind:'settings',record:{...data.settings,${expr}}}])`);
test('a change made offline does not erase a bill added on another device',async()=>{
  const s=cloud({monthlyBudget:2000,billSchedules:[{id:'old',name:'Rent'}],payLaterProviders:[{name:'Atome',limit:100}]});
  const phone=app(s.fetch),pc=app(s.fetch);
  await phone.run('pullCloud()');await pc.run('pullCloud()');
  s.online=false;change(phone,`monthlyBudget:1800,billSchedules:[{id:'old',name:'Rent'},{id:'p',name:'Gym'}]`);await wait();
  s.online=true;change(pc,`billSchedules:[{id:'c',name:'Unifi'}],payLaterProviders:[{name:'Atome',limit:500}]`);await wait();
  await phone.run('pullCloud()');
  const saved=plain(s.row.payload);
  assert.equal(saved.monthlyBudget,1800);
  assert.deepEqual(saved.billSchedules.map(b=>b.id).sort(),['c','p'],'added on each device kept, deleted one stays deleted');
  assert.equal(saved.payLaterProviders[0].limit,500);
  assert.deepEqual(plain(phone.run('data.settings')),saved,'the phone shows the merged result');
});
test('a save that lands in between is merged, not overwritten',async()=>{
  const s=cloud({monthlyBudget:2000,billSchedules:[]});const a=app(s.fetch);await a.run('pullCloud()');
  s.beforePatch=()=>{s.row={...s.row,payload:{...s.row.payload,billSchedules:[{id:'x'}]},updated_at:'v'+(++s.version)};};
  change(a,'monthlyBudget:1500');await a.run('pullCloud()');
  assert.equal(s.patches,2);assert.equal(s.row.payload.monthlyBudget,1500);assert.equal(s.row.payload.billSchedules.length,1);
});
test('a first settings save is created, and a second device joins that record',async()=>{
  const s=cloud(null);const a=app(s.fetch),b=app(s.fetch);
  change(a,'monthlyBudget:900');change(b,`billSchedules:[{id:'x'}]`);await wait();
  await a.run('pullCloud()');await b.run('pullCloud()');
  assert.equal(s.row.payload.billSchedules.length,1);
  assert.equal(b.run('data.settings.id'),s.row.id);
});
test('merging ignores key order and unions skipped dates and labels',()=>{
  const a=app();
  const merge=(b,m,t)=>{a.give('m3',[b,m,t]);return plain(a.run('merge3(...m3)'));};
  assert.deepEqual(merge({x:{a:1,b:2}},{x:{a:1,b:2},y:1},{x:{b:2,a:1}}),{x:{b:2,a:1},y:1});
  assert.deepEqual(merge({s:{b:['1']}},{s:{b:['1','2']}},{s:{b:['1','3'],c:['9']}}),{s:{b:['1','3','2'],c:['9']}});
});

// ---- 5. Notification wording ----
test('failed payments and adverts are never ready to add',()=>{
  for(const m of ['Your payment of RM50.00 to Shell was declined','Payment of RM20 to Grab failed due to insufficient balance','Transaksi RM30 di KFC ditolak','Bayaran RM40.00 kepada TNB tidak berjaya','Spend RM50 and get RM5 cashback at Watsons'])
    assert.equal(parser.parseCapture({source:'MAE',message:m}).confident,false,m);
});
test('direction is right when "payment" comes before "received"',()=>{
  const cases=[['Payment received: RM50.00 from Ali','income'],['DuitNow payment of RM80 received from Ali','income'],
    ['Your payment of RM80.00 has been received by TNB','expense'],['We have received your payment of RM80.00','expense'],
    ['Terima kasih. Bayaran RM30.00 kepada TNB berjaya.','expense'],['RM30.00 ditolak daripada akaun anda','expense'],
    ['Transfer to Ali of RM20.00 was successful. Ali received it.','expense']];
  for(const [m,type] of cases){const got=parser.parseCapture({source:'MAE',message:m});assert.equal(got.type,type,m);assert.equal(got.confident,true,m);}
});
test('a failed payment is labelled and left out of Add all',async()=>{
  const a=app(never,{accounts:[bank]});
  show(a,item(9,'Your payment of RM50.00 to Shell was declined'));
  assert.match(a.run('phoneInbox()'),/May not have gone through/);
  await a.run(`handleCaptureAction('capture-add-all')`);
  assert.equal(a.run('data.transactions.length'),0);
});
