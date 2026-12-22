// V5.8: Pay Later reminders, and bills due before payday subtracted from usable money.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {withHook}=require('./load-app.cjs');

const NOW=Date.parse('2026-12-10T04:00:00Z'); // 10 Dec 2026, 12:00 MYT
class FixedDate extends Date{constructor(...a){super(...(a.length?a:[NOW]));}static now(){return NOW;}}
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at=day=>new Date(day+'T12:00:00+08:00').toISOString();
const plain=x=>JSON.parse(JSON.stringify(x));
function app(seed){
  const v=new Map(),store={getItem:k=>v.get(k)??null,setItem:(k,x)=>v.set(k,String(x)),removeItem:k=>v.delete(k)};
  const context=vm.createContext({
    window:{WEALTHFLOW_CLOUD:{},addEventListener(){},innerWidth:1200},
    document:{addEventListener(){},querySelector(){return null;},getElementById(){return null;},activeElement:null},
    localStorage:store,sessionStorage:store,fetch:()=>new Promise(()=>{}),crypto:webcrypto,console,URL,URLSearchParams,Intl,Date:FixedDate,
    navigator:{onLine:true},location:{origin:'https://example.test',pathname:'/',hash:'',protocol:'https:'},
    history:{replaceState(){}},setTimeout,clearTimeout,setInterval(){return 1;},clearInterval(){},confirm:()=>true
  });
  vm.runInContext(withHook(`render=()=>{};toast=()=>{};globalThis.run=code=>eval(code);return;`),context);
  context.seed=seed;context.run('data={...blank(),...seed,settings:{...blank().settings,...seed.settings}}');
  return code=>plain(context.run(code));
}
const bank={id:id(1),name:'Maybank',type:'bank',openingBalance:1000};
const bill=o=>({id:'b',name:'Gym',type:'bill',amount:100,frequency:'monthly',firstDueDate:'2026-12-20',accountId:id(1),category:'Health',...o});
const phone={id:id(20),name:'x',merchant:'SPayLater',description:'Phone',total:300,installments:3,paidBefore:0,firstDueDate:'2026-12-12'};
const provider={name:'SPayLater',limit:1000,dueDay:12};
const usable=run=>run('(({net,comingTotal,payday})=>({net,comingTotal,payday}))(moneyAvailable())');

test('without a payday, bills to the end of this month are subtracted',()=>{
  const run=app({accounts:[bank],settings:{billSchedules:[bill(),bill({id:'n',name:'Rent',amount:500,firstDueDate:'2027-01-01'})]}});
  assert.deepEqual(usable(run),{net:900,comingTotal:100,payday:'2027-01-01'});
});
test('payday sets the cut-off, skips to next month once reached, and fits short months',()=>{
  const run=app({accounts:[bank],settings:{payday:20,billSchedules:[bill()]}});
  assert.deepEqual(usable(run),{net:1000,comingTotal:0,payday:'2026-12-20'},'a bill due on payday is not counted');
  run('data.settings.payday=10');assert.equal(run('nextPayday()'),'2027-01-10');
  assert.equal(run("data.settings.payday=31,nextPayday('2027-02-03')"),'2027-02-28');
});
test('turning it off leaves usable money as it was',()=>{
  assert.deepEqual(usable(app({accounts:[bank],settings:{payday:0,billSchedules:[bill()]}})),{net:1000,comingTotal:0,payday:''});
});
test('paid, skipped, paused and phone-recorded bills are not subtracted',()=>{
  const paid={id:id(2),type:'expense',amount:100,accountId:id(1),occurredAt:at('2026-12-09'),billId:'b',billDue:'2026-12-20'};
  const fromPhone={id:id(3),type:'expense',amount:55,accountId:id(1),occurredAt:at('2026-12-09'),source:'phone',note:'NETFLIX.COM'};
  const run=app({accounts:[bank],transactions:[paid,fromPhone],settings:{billSkippedOccurrences:{s:['2026-12-20']},billSchedules:[
    bill(),bill({id:'s'}),bill({id:'p',paused:true}),bill({id:'n',name:'Netflix',amount:55,firstDueDate:'2026-12-10'})]}});
  assert.equal(usable(run).comingTotal,0);
});
test('every weekly date counts, but only one overdue date',()=>{
  const run=app({accounts:[bank],settings:{billSchedules:[bill({frequency:'weekly',amount:10,firstDueDate:'2026-11-05'})]}});
  assert.deepEqual(run("comingBills('2027-01-01',true).map(x=>[x.day,x.overdue])"),[['2026-12-03',true],['2026-12-10',false],['2026-12-17',false],['2026-12-24',false],['2026-12-31',false]]);
});
test('a bill paid from an account outside usable money is not subtracted',()=>{
  const run=app({accounts:[bank,{id:id(5),name:'Bills',type:'bank',openingBalance:500,usable:false}],settings:{billSchedules:[bill({accountId:id(5)}),bill({id:'none',accountId:null,amount:30})]}});
  assert.deepEqual(usable(run),{net:970,comingTotal:30,payday:'2027-01-01'});
});
test('Pay Later is subtracted once: its next bill, or the whole debt',()=>{
  const run=app({accounts:[bank],debts:[phone],settings:{payLaterProviders:[provider]}});
  assert.deepEqual(usable(run),{net:900,comingTotal:100,payday:'2027-01-01'});
  run('data.settings.payday=15');assert.equal(usable(run).comingTotal,100);
  run('data.settings.payday=12');assert.equal(usable(run).comingTotal,0,'due on payday');
  run('data.settings.payday=1;data.settings.deductPayLaterFromUsable=true');
  assert.deepEqual(usable(run),{net:700,comingTotal:0,payday:'2027-01-01'});
});
test('Pay Later bills due within 3 days, or overdue, are in Bills to pay',()=>{
  const run=app({accounts:[bank],debts:[phone],settings:{payLaterProviders:[provider]}});
  assert.deepEqual(run('payLaterReminders()'),[{payLater:true,id:'SPayLater',name:'SPayLater bill',amount:100,next:{day:'2026-12-12',days:2}}]);
  assert.match(run('renderOverview()'),/Bills to pay[\s\S]*SPayLater bill[\s\S]*data-action="pay-paylater-bill"/);
  run("data.debts[0].firstDueDate='2026-12-20';data.settings.payLaterProviders[0].dueDay=20");
  assert.deepEqual(run('payLaterReminders()'),[]);
  run("data.debts[0].firstDueDate='2026-11-20'");
  assert.deepEqual(run('payLaterReminders()')[0].next,{day:'2026-11-20',days:-20});
  assert.equal(run('payLaterReminders()')[0].amount,100,'only the overdue part, as the next bill is not close');
  run('data.debts[0].paidBefore=300');assert.deepEqual(run('payLaterReminders()'),[]);
});
