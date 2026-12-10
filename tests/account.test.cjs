const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');

const {withHook}=require('./load-app.cjs');
function storage(){const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};}
const json=(data,status=200)=>new Response(status===204?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
function app(fetch,{typed='DELETE',ok=true,online=true}={}){
  const local=storage();
  const asked=[];
  const context=vm.createContext({
    window:{WEALTHFLOW_CLOUD:{url:'https://test.supabase.co',key:'sb_publishable_test'},addEventListener(){}},
    document:{addEventListener(){},querySelector(){return null;},getElementById(id){return id==='modal-root'?{innerHTML:''}:null;},activeElement:null},
    localStorage:local,sessionStorage:storage(),fetch,crypto:webcrypto,console,URL,URLSearchParams,Intl,Date,
    navigator:{onLine:online},location:{origin:'https://example.test',pathname:'/',hash:'',protocol:'https:'},
    history:{replaceState(){}},setTimeout,clearTimeout,setInterval(){return 1;},clearInterval(){},
    confirm:m=>{asked.push(m);return ok;},prompt:m=>{asked.push(m);return typed;}
  });
  const instrumentation=`
    render=()=>{};toast=message=>{globalThis.lastToast=message;};
    globalThis.api={
      run(){return handleAction('close-my-account',null,null);},
      resume(){return resumeCloud();},
      settings(){return renderSettings();},
      reset(user){changeIdentity({access_token:'token-'+user,refresh_token:'r',user:{id:user,email:user+'@example.test'}});data=cleanData({accounts:[{id:'a1',name:'Cash',type:'cash',openingBalance:5}]});ops=[{kind:'accounts',record:data.accounts[0]}];persist();booting=false;},
      state(){return {auth,data,ops,authMessage};},
      lastToast(){return globalThis.lastToast;}
    };return;
  `;
  vm.runInContext(withHook(instrumentation),context);
  return Object.assign(context.api,{local,asked});
}
const userKeys=(local,user)=>[...local.values.keys()].filter(k=>k.includes(user));

test('Settings offers Delete my account only when signed in',()=>{
  const api=app(async()=>json([]));
  assert.doesNotMatch(api.settings(),/data-action="close-my-account"/);
  api.reset('A');
  assert.match(api.settings(),/data-action="close-my-account"/);
  assert.match(api.settings(),/privacy\.html#closing-your-account/);
});

test('deleting the account calls the server once, then clears this device',async()=>{
  const calls=[];
  const api=app(async(url,options={})=>{calls.push([options.method||'GET',url,options.headers?.Authorization]);return url.endsWith('/rpc/delete_my_account')?json({deleted:true,records:1,phone_items:0,phone_keys:0}):json([]);});
  api.reset('A');
  assert.ok(userKeys(api.local,'A').length>0,'cache exists before');
  await api.run();
  const rpc=calls.filter(([m,u])=>m==='POST'&&u==='https://test.supabase.co/rest/v1/rpc/delete_my_account');
  assert.equal(rpc.length,1);
  assert.equal(rpc[0][2],'Bearer token-A','runs as the signed-in user');
  assert.equal(api.state().auth,null);
  assert.equal(api.state().ops.length,0,'unsynced changes are dropped');
  assert.equal(api.state().data.accounts.length,0);
  assert.deepEqual(userKeys(api.local,'A').filter(k=>!k.includes('logout')),[],'device cache cleared');
  assert.match(api.state().authMessage,/deleted/);
});

test('nothing is deleted unless DELETE is typed',async()=>{
  for(const opts of [{typed:'delete'},{typed:null},{ok:false}]){
    let n=0;
    const api=app(async url=>{if(url.includes('delete_my_account'))n++;return json([]);},opts);
    api.reset('A');
    await api.run();
    assert.equal(n,0,JSON.stringify(opts));
    assert.ok(api.state().auth,'still signed in');
  }
});

test('a failed delete keeps the user signed in and says so',async()=>{
  const api=app(async url=>url.includes('delete_my_account')?json({code:'PGRST202',message:'Could not find the function public.delete_my_account without parameters in the schema cache'},404):json([]));
  api.reset('A');
  await assert.rejects(api.run(),/account-deletion\.sql/);
  assert.ok(api.state().auth);
  assert.equal(api.state().ops.length,1,'unsynced changes kept');
});

test('offline delete is refused before asking',async()=>{
  const api=app(async()=>json([]),{online:false});
  api.reset('A');
  await assert.rejects(api.run(),/offline/);
  assert.equal(api.asked.length,0);
});

test('another device clears its saved copy once the account is gone',async()=>{
  const api=app(async url=>url.endsWith('/auth/v1/user')?json({code:403,error_code:'user_not_found',msg:'User from sub claim in JWT does not exist'},403):json([]));
  api.reset('A');
  await api.resume();
  assert.equal(api.state().auth,null);
  assert.deepEqual(userKeys(api.local,'A'),[]);
  assert.match(api.state().authMessage,/deleted/);
});

test('a network failure on another device keeps its saved copy',async()=>{
  const api=app(async()=>{throw TypeError('offline');});
  api.reset('A');
  await api.resume();
  assert.ok(userKeys(api.local,'A').length>0,'unsynced work is not thrown away');
});
