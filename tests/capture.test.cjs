const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const parser=require('../wealthflow-app/capture-parser.js');

// Sample wording below is illustrative, not copied from any bank. Real
// notifications vary, which is why every item is reviewed before it is added.
test('parses common ringgit payment and income wording',()=>{
  const cases=[
    ['MAE',"Payment successful. You've paid RM12.50 to KFC MID VALLEY on 10 Dec.",{amount:12.5,type:'expense',party:'KFC MID VALLEY',category:'Food & Drinks',sourceLabel:'Maybank'}],
    ['MAE','You have received RM250.00 from JOHN TAN via DuitNow.',{amount:250,type:'income',party:'JOHN TAN',sourceLabel:'Maybank'}],
    ["Touch 'n Go eWallet",'Payment of RM8.90 at ZUS COFFEE was successful.',{amount:8.9,type:'expense',party:'ZUS COFFEE',category:'Food & Drinks',sourceLabel:'TNG'}],
    ['CIMB OCTO',"Card transaction RM1,120.00 at LOTUS'S PUCHONG approved. Available balance RM1,234.56",{amount:1120,type:'expense',category:'Groceries',sourceLabel:'CIMB'}],
    ['Public Bank','Your account has been credited with RM3,500.00. Salary from ACME SDN BHD',{amount:3500,type:'income',category:'Salary'}],
    ['GXBank','Baki anda RM500.00. Bayaran RM30.00 kepada TNB berjaya.',{amount:30,type:'expense',party:'TNB',category:'Bills & Utilities'}]
  ];
  for(const [source,message,expected] of cases){
    const got=parser.parseCapture({source,message});
    for(const [key,value] of Object.entries(expected))assert.equal(got[key],value,`${key} for: ${message}`);
    assert.equal(got.confident,true,message);
  }
});

test('flags notifications it cannot read for manual checking',()=>{
  const got=parser.parseCapture({source:'Some App',message:'Your statement is ready.'});
  assert.equal(got.amount,null);
  assert.equal(got.confident,false);
});

const source=fs.readFileSync(path.join(__dirname,'../wealthflow-app/app.js'),'utf8');
const marker='  render();setInterval(';
function storage(){const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};}
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const json=(data,status=200,headers={})=>new Response(status===204?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
function app(fetch){
  const context=vm.createContext({
    window:{WEALTHFLOW_CLOUD:{url:'https://test.supabase.co',key:'sb_publishable_test'},WealthFlowCapture:parser,addEventListener(){}},
    document:{addEventListener(){},querySelector(){return null;},getElementById(id){return id==='modal-root'?{innerHTML:''}:null;},activeElement:null},
    localStorage:storage(),sessionStorage:storage(),fetch,crypto:webcrypto,console,URL,URLSearchParams,Intl,Date,
    navigator:{onLine:true},location:{origin:'https://example.test',pathname:'/',hash:'',protocol:'https:'},
    history:{replaceState(){}},setTimeout,clearTimeout,setInterval(){return 1;},clearInterval(){},confirm:()=>true
  });
  const instrumentation=`
    render=()=>{};toast=message=>globalThis.lastToast=message;
    globalThis.api={loadCaptures,handleCaptureAction,phoneInbox,
      reset(user,initial){changeIdentity({access_token:'token-'+user,refresh_token:'r',user:{id:user,email:user+'@example.test'}});data=cleanData(initial);ops=[];booting=false;},
      state(){return {captures,ops,data,newCaptureKey};},
      setKey(k){newCaptureKey=k;}
    };return;
  `;
  vm.runInContext(source.replace(marker,instrumentation+marker),context);
  return context.api;
}
const account={id:id(1),name:'Maybank Savings',type:'bank',openingBalance:100};
const item={id:id(50),source:'MAE',message:"You've paid RM12.50 to KFC MID VALLEY.",received_at:'2026-12-10T01:00:00Z'};

test('phone items are reviewed, added once with the item id, then cleared from the inbox',async()=>{
  const calls=[];
  const api=app(async(url,options={})=>{
    calls.push([options.method||'GET',url]);
    if(url.includes('/capture_inbox?select='))return json([item]);
    if(url.includes('/capture_inbox?id=eq.'))return json(null,204);
    if(url.includes('/finance_records')&&options.method==='POST')return json(null,201);
    return json([],200,{'Content-Range':'*/0'});
  });
  api.reset('A',{accounts:[account]});
  await api.loadCaptures(true);
  assert.equal(api.state().captures.length,1);
  assert.match(api.phoneInbox(),/KFC MID VALLEY/);
  await api.handleCaptureAction('capture-add-all',null,null);
  const tx=api.state().data.transactions[0];
  assert.equal(tx.amount,12.5);
  assert.equal(tx.type,'expense');
  assert.equal(tx.accountId,account.id,'Maybank notification matched the Maybank account');
  assert.equal(tx.captureId,item.id);
  assert.equal(api.state().captures.length,0);
  assert.equal(api.state().data.settings.phoneCapture.accounts.mae,account.id,'account choice remembered');
  assert.ok(api.state().ops.some(op=>op.kind==='transactions'&&op.record.captureId===item.id));
  await new Promise(r=>setTimeout(r,10));
  assert.ok(calls.some(([m,u])=>m==='DELETE'&&u.endsWith('/capture_inbox?id=eq.'+item.id)));
});

test('an item already added on another device is not shown again',async()=>{
  const calls=[];
  const api=app(async(url,options={})=>{calls.push([options.method||'GET',url]);return url.includes('select=')?json([item]):json(null,204);});
  api.reset('A',{accounts:[account],transactions:[{id:id(2),type:'expense',amount:12.5,accountId:account.id,category:'Food & Drinks',occurredAt:item.received_at,captureId:item.id}]});
  await api.loadCaptures(true);
  assert.equal(api.state().captures.length,0);
  await new Promise(r=>setTimeout(r,10));
  assert.ok(calls.some(([m,u])=>m==='DELETE'&&u.includes(item.id)));
});

test('switching account clears phone items and any unhidden key',async()=>{
  const api=app(async url=>url.includes('select=')?json([item]):json(null,204));
  api.reset('A',{accounts:[account]});
  await api.loadCaptures(true);
  api.setKey('wfk_secret');
  api.reset('B',{});
  assert.equal(api.state().captures.length,0);
  assert.equal(api.state().newCaptureKey,'');
});

test('a project without phone-capture.sql keeps working',async()=>{
  let n=0;
  const api=app(async()=>{n++;return json({code:'PGRST205',message:"Could not find the table 'public.capture_inbox' in the schema cache"},404);});
  api.reset('A',{accounts:[account]});
  await api.loadCaptures(true);
  await api.loadCaptures(true);
  assert.equal(n,1,'stops asking once the table is known to be missing');
  assert.equal(api.phoneInbox(),'');
});
