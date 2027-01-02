const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const app=require('./source.cjs').readAppSource();
const section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
let today='2027-01-02',space;
const els=new Map(),el=id=>{if(!els.has(id))els.set(id,{textContent:'',innerHTML:'',value:id==='cfPeriod'?'month':''});return els.get(id)};
const ctx=vm.createContext({cfToday:()=>today,cfSpace:()=>space,document:{getElementById:el},cfAccountAmountsHidden:false,cfEscape:String,cfCategoryLabel:v=>v||'Uncategorized',cfApplyNetFlowMode(){},cfRenderTrendChart(){},renderCashFlowTransactions(){},renderCashFlowAccounts(){},renderCashFlowBudgets(){}});
for(const [s,e] of [['function cfDateOnly(','function cfShowTrendPoint('],['function cfAccountStats(','async function openCashFlowTransfer('],['function cfDisplayAccountMoney(','function cfToggleAccountAmounts('],['function cfBudgetKey(','function cfBudgetNavigate('],['function renderCashFlowReports(','async function exportCashFlowCSV('],['function renderCashFlow(){','function cfEmpty(']])vm.runInContext(section(s,e),ctx);
const run=code=>vm.runInContext(code,ctx);
const tx=(type,date,amount,account='',toAccount)=>({type,date,amount,account,toAccount,title:'Fixture',category:'Food'});
const base=()=>({accounts:[{id:'cash',name:'Cash',opening:100,type:'Cash'},{id:'old',name:'Old bank',opening:1000,archived:true}],transactions:[tx('income','2027-01-02',20,'Cash'),tx('expense','2027-01-03',50,'Cash'),tx('expense','2027-01-02',10,'')],budgets:[{id:'food',category:'Food',amount:100}]});
function set(v,t='2027-01-02'){space=v;today=t;ctx.space=v;els.clear()}
test('actual through today reconciles all-recorded, active, archived and unassigned scopes without changing history',()=>{
 set(base());const before=JSON.stringify(space),l=run('cfLedgerSnapshot(space)');
 assert.equal(l.recordedSen,111000n);assert.equal(l.netSen,12000n);assert.equal(l.archivedSen,100000n);assert.equal(l.unassignedSen,-1000n);assert.equal(l.futureCount,1);assert.equal(l.monthly.incomeSen,2000n);assert.equal(l.monthly.expenseSen,1000n);assert.equal(l.monthly.netSen,1000n);
 assert.equal(l.netSen+l.archivedSen+l.unassignedSen,l.recordedSen);assert.equal(run('cfAccountStats(space,space.accounts[0]).balanceSen'),12000n);
 const b=run('cfBuildTrendBuckets(space.transactions,"month",cfToday())');assert.equal(b.reduce((s,x)=>s+x.netSen,0n),1000n);
 const budget=run('cfBudgetModel(space,"2027-01")');assert.equal(budget.coveredSen,1000n);assert.equal(budget.expenseSen,1000n);assert.equal(JSON.stringify(space),before);
 run('renderCashFlow()');assert.equal(el('cfTotalBalance').textContent,'RM 1,110.00');assert.match(el('cfAccountCount').textContent,/Active today: RM 120\.00.*1 future excluded/);assert.equal(el('cfMonthIncome').textContent,'RM 20.00');assert.equal(el('cfMonthExpense').textContent,'RM 10.00');assert.equal(el('cfNetFlow').textContent,'RM 10.00');assert.match(el('cfReportSummary').innerHTML,/Monthly expenses · actual<\/small><strong>RM 10\.00/);assert.equal(JSON.stringify(space),before);
});
test('paired transfers preserve all-recorded total, move active vs archived balances, and never count as income/expense',()=>{
 set({accounts:[{id:'c',name:'Cash',opening:100},{id:'b',name:'Bank',opening:200},{id:'old',name:'Old',opening:500,archived:true}],transactions:[tx('transfer',today,20,'Bank','Cash'),tx('transfer',today,30,'Old','Bank'),tx('transfer',today,10,'Cash','Old'),tx('transfer','2027-01-03',50,'Bank','Cash'),tx('income',today,10,'')],budgets:[]});
 const l=run('cfLedgerSnapshot(space)');assert.equal(l.netSen,32000n);assert.equal(l.archivedSen,48000n);assert.equal(l.unassignedSen,1000n);assert.equal(l.recordedSen,81000n);assert.equal(l.monthly.incomeSen,1000n);assert.equal(l.monthly.expenseSen,0n);assert.equal(l.monthly.transferCount,3);assert.equal(l.all[0].balanceSen,11000n);assert.equal(l.all[1].balanceSen,21000n);assert.equal(l.futureCount,1);
});
test('historical actuals use inclusive cutoff and rollover promotes future dated entries without data edits',()=>{
 const original=base();original.transactions.push(tx('expense','2026-12-31',2,'Cash'));set(original);
 assert.equal(run('cfAccountStats(space,space.accounts[0],"2026-12-31").balanceSen'),9800n);
 assert.equal(run('cfBudgetModel(space,"2026-12").expenseSen'),200n);
 assert.equal(run('cfBudgetModel(space,"2027-01").expenseSen'),1000n);
 const before=JSON.stringify(space);today='2027-01-03';const next=run('cfLedgerSnapshot(space)');assert.equal(next.netSen,6800n);assert.equal(next.futureCount,0);assert.equal(next.monthly.expenseSen,6000n);assert.equal(run('cfBudgetModel(space,"2027-01").expenseSen'),6000n);assert.equal(JSON.stringify(space),before);
 // ISO years below 100 must not get remapped to 1900 by Date constructors.
 ctx.early=[tx('income','0099-01-15',2,'Cash')];const early=run('cfBuildTrendBuckets(early,"all","0099-02-01")');assert.equal(early[0].key,'0099-01');assert.equal(early[0].netSen,200n);
});
test('decimal rounding is exact sen, including legacy fractional-sen and large aggregate values',()=>{
 assert.equal(run('cfToSen(1.005)'),101n);assert.equal(run('cfToSen(-1.005)'),-101n);assert.equal(run('cfToSen(0.1)+cfToSen(0.2)'),30n);
 set({accounts:[{name:'Cash',opening:0}],transactions:[tx('income','2027-01-02',90000000000000,'Cash'),tx('income','2027-01-02',90000000000000,'Cash'),tx('income','2027-01-02',.01,'Cash')],budgets:[]});
 const l=run('cfLedgerSnapshot(space)');assert.equal(l.netSen,18000000000000001n);assert.equal(run('cfSenMoney(cfLedgerSnapshot(space).netSen)'),'RM 180,000,000,000,000.01');
 const b=run('cfBuildTrendBuckets(space.transactions,"month",cfToday()).at(-1)');assert.equal(b.netSen,18000000000000001n);
});
test('personal and business are independent; archive and unassigned amounts respect account privacy',()=>{
 set(base());ctx.business={accounts:[{name:'Shop',opening:200}],transactions:[tx('expense',today,5,'Shop'),tx('income','2027-01-03',100,'Shop')],budgets:[]};
 assert.equal(run('cfLedgerSnapshot(business).netSen'),19500n);assert.equal(run('cfLedgerSnapshot(space).netSen'),12000n);
 run('cfAccountAmountsHidden=true;renderCashFlow()');assert.equal(el('cfTotalBalance').textContent,'••••');assert.match(el('cfAccountCount').textContent,/Active today: ••••/);assert.doesNotMatch(el('cfAccountCount').textContent,/120\.00/);run('cfAccountAmountsHidden=false');
});
test('finance screens refresh actuals on local midnight or resume and do not navigate',()=>{
 const calls=[];let changed=true;const c=vm.createContext({lifeCanRefreshLocalCalendar:()=>true,healthUpdateCalendarClock:()=>changed,activeScreenId:'financeScreen',renderMcFinanceHub:()=>calls.push('hub'),renderCashFlow:()=>calls.push('flow'),renderCashFlowAccountManager:()=>calls.push('account'),renderCashFlowHistory:()=>calls.push('history')});
 vm.runInContext(section('function lifeRefreshLocalCalendar(','// A storage event comes from another document'),c);
 for(const screen of ['financeScreen','cashFlowScreen','cashFlowAccountManagerScreen','cashFlowHistoryScreen']){c.activeScreenId=screen;vm.runInContext('lifeRefreshLocalCalendar()',c)}
 assert.deepEqual(calls,['hub','flow','account','history']);changed=false;vm.runInContext('lifeRefreshLocalCalendar()',c);assert.equal(calls.length,4);vm.runInContext('lifeRefreshLocalCalendar(true)',c);assert.equal(calls.at(-1),'history');
});
