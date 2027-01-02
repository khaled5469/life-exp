const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const app=require('./source.cjs').readAppSource(),section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
let today='2027-01-02',data,saved=0,closed=0,rendered=0,notices=[];
const el={};
const get=id=>el[id]||(el[id]={value:'',textContent:'',dataset:{},addEventListener(){},reportValidity:()=>true});
const snapshots=new WeakMap();
const ctx=vm.createContext({structuredClone,cfToday:()=>today,cfLoad:()=>{const d=structuredClone(data);snapshots.set(d,true);return d},cfReadSnapshots:snapshots,localStorage:{getItem:k=>k==="login"?"true":"synthetic account"},KEY_LOGIN:"login",KEY_ACCOUNT:"account",activeScreenId:"plannerScreen",lifeFeatureEnabled:()=>true,cfSave:d=>{saved++;data=structuredClone(d);return true},cfCloseModal:()=>{closed++;vm.runInContext("plannerContext=null",ctx)},document:{getElementById:get},lifeToast:v=>notices.push(v),cfEscape:String,cfShowModal(){},cfScope:'personal',cfSpace:()=>structuredClone(data.personal)});
for(const [s,e] of [['function lifeValidDate(value)','function healthDiaryLoad('],['/* FINANCIAL PLANNER */','/* DEBT TRACKER */'],['/* DEBT TRACKER */','function cfToday()'],['function cfToSen(','function cfDateKey('],['function cfValidateBackup(payload)','function cfDuplicateBackupFeedback(']])vm.runInContext(section(s,e),ctx);
vm.runInContext('renderPlanner=()=>{}',ctx);
const run=c=>vm.runInContext(c,ctx);
const tx=(id,type,date,amount,account,toAccount)=>({id,type,date,amount,account,toAccount,title:id});
const item=(id,type,date,amount)=>({id,name:id,type,date,amount,repeat:'once',endDate:''});
const base=(opening=0)=>({startDate:today,days:30,opening,includeDebt:true,items:[item('Today item','expense',today,5),item('Tomorrow item','income','2027-01-03',10)]});
const empty=()=>({accounts:[],transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}});
function fixture(){
 today='2027-01-02';data={personal:{...empty(),accounts:[{id:'cash',name:'Cash',opening:100},{id:'old',name:'Old',opening:1000,archived:true},{id:'debit',name:'Debit',opening:-10}],transactions:[tx('income','income',today,20.005,'Cash'),tx('future','expense','2027-01-03',50,'Cash'),tx('unassigned','expense',today,10,'')],planner:base(5)},business:{...empty(),accounts:[{id:'shop',name:'Shop',opening:-100}],transactions:[tx('sales','income',today,5.1,'Shop')],planner:base(1)}};
 saved=closed=0;notices=[];for(const k of Object.keys(el))delete el[k];ctx.cfScope='personal';
}
const copy=scope=>{
 ctx.cfScope=scope;run('openPlannerSettings()');get('plannerStartDate').dataset.lifeDateValue=data[scope].planner.startDate;get('plannerHorizon').value='30';get('plannerIncludeDebt').value='yes';run('plannerCopyLedgerOpening()');
};
const save=()=>run('savePlannerSettings({preventDefault(){},currentTarget:document.getElementById("plannerSettingsForm")})');
test('exact scope balance includes negative accounts but excludes archive, unassigned, and future entries',()=>{
 fixture();ctx.space=data.personal;assert.equal(run('plannerLedgerOpening(space).sen'),11001);
 ctx.space=data.business;assert.equal(run('plannerLedgerOpening(space).sen'),-9490);
 copy('personal');assert.equal(get('plannerOpeningInput').value,'110.01');assert.equal(saved,0);assert.match(get('plannerLiveOpening').textContent,/Archived, unassigned and future entries excluded/);
 assert.equal(get('plannerStartDate').dataset.lifeDateValue,today);
 save();assert.equal(saved,1);assert.equal(closed,1);assert.deepEqual(data.personal.planner.openingSnapshot,{date:today,sen:11001});assert.equal(data.business.planner.opening,1);
 copy('business');assert.equal(get('plannerOpeningInput').value,'-94.90');save();assert.equal(data.business.planner.opening,-94.9);
});
test('saved snapshot does not move date, count ledger rows again, or silently update if actual history changes',()=>{
 fixture();data.personal.planner.startDate='2027-01-01';const before=JSON.stringify(data.personal.transactions);copy('personal');assert.match(get('plannerSnapshotStatus').textContent,/different date/);save();
 assert.equal(data.personal.planner.startDate,'2027-01-01');assert.equal(JSON.stringify(data.personal.transactions),before);
 ctx.space=data.personal;let f=run('plannerForecast(space)');assert.equal(f.opening,11001);assert.equal(f.expense,500);assert.equal(f.income,1000);assert.equal(f.closing,11501);
 today='2027-01-03';assert.equal(run('plannerLedgerOpening(space).sen'),6001);assert.equal(run('plannerForecast(space).opening'),11001);
 assert.match(run('plannerSnapshotText(space.planner.openingSnapshot,space.planner.startDate)'),/Fixed amount, not updated automatically/);
});
test('copy is explicit, cancellation and manual replacement preserve old records and clear snapshot metadata',()=>{
 fixture();copy('personal');assert.equal(data.personal.planner.opening,5);assert.equal(saved,0);
 save();ctx.cfScope='personal';run('openPlannerSettings()');get('plannerStartDate').dataset.lifeDateValue='2027-01-04';get('plannerOpeningInput').value='110.01';get('plannerHorizon').value='30';get('plannerIncludeDebt').value='yes';save();
 assert.equal(data.personal.planner.startDate,'2027-01-04');assert.deepEqual(data.personal.planner.openingSnapshot,{date:'2027-01-02',sen:11001});
 run("openPlannerSettings()");get('plannerOpeningInput').value='21.25';save();assert.equal(data.personal.planner.opening,21.25);assert.equal(data.personal.planner.openingSnapshot,undefined);
});
test('empty, corrupt or overflowed source is not silently copied as zero; actual zero and negative are permitted',()=>{
 fixture();ctx.space=empty();assert.match(run('plannerLedgerOpening(space).reason'),/No active accounts/);
 ctx.space={...empty(),accounts:[{name:'Cash',opening:10000000.01}]};assert.match(run('plannerLedgerOpening(space).reason'),/exceeds/);
 ctx.space={...empty(),accounts:[{name:'Cash',opening:-10000000}]};assert.equal(run('plannerLedgerOpening(space).sen'),-1000000000);
 ctx.space={...empty(),accounts:[{name:'Cash',opening:0}]};assert.equal(run('plannerLedgerOpening(space).sen'),0);
 ctx.space.transactions=[tx('bad','income','bad-date',20,'Cash')];assert.match(run('plannerLedgerOpening(space).reason'),/could not be read/);
});
test('finance backup roundtrip accepts legacy plans and exact snapshot metadata; rejects malformed or inconsistent provenance',()=>{
 fixture();copy('personal');save();
 ctx.payload=JSON.parse(JSON.stringify({format:'life-exp-finance',version:1,data}));
 const result=run('cfValidateBackup(payload)');assert.deepEqual(JSON.parse(JSON.stringify(result.personal.planner.openingSnapshot)),{date:'2027-01-02',sen:11001});
 assert.equal(result.business.planner.openingSnapshot,undefined);assert.equal(run('plannerValid(payload.data.business.planner)'),true);
 ctx.payload.data.personal.planner.openingSnapshot.sen++;assert.throws(()=>run('cfValidateBackup(payload)'),/not a valid/);
 ctx.payload.data.personal.planner.openingSnapshot={date:'2027-02-30',sen:11001};assert.throws(()=>run('cfValidateBackup(payload)'),/not a valid/);
 delete ctx.payload.data.personal.planner.openingSnapshot;assert.equal(run('plannerValid(payload.data.personal.planner)'),true);
});
