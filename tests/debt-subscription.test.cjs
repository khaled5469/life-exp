const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource(),section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
const empty=()=>({accounts:[],transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}});
const schedule=()=>({version:1,enabled:true,startDate:"2026-09-15",firstDueDate:"2026-10-15",paidThrough:"2026-11-15",payments:[]});
const fixture=()=>({personal:{...empty(),accounts:[{id:"cash",name:"Cash",opening:300}],debts:[{id:"phone",name:"Phone",type:"postpaid",billPastDue:80,billCurrentDue:120,billUnbilled:30,billPlan:150,billSchedule:schedule(),dueDate:"2027-01-10"}]},business:{...empty(),accounts:[{id:"shop",name:"Shop",opening:200}]}});
let raw,quota=false,answer=true,mutate=null,notices=[],review="",values={},form,historyView={isConnected:true};
const ctx=vm.createContext({CF_STORAGE_KEY:"finance",KEY_LOGIN:"login",cfToday:()=>"2027-01-02",lifeValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v,cfLoad:()=>JSON.parse(raw),localStorage:{getItem:()=>raw,setItem:(k,v)=>{if(quota)throw Error("quota");raw=v}},storageGet:()=> "true",lifeConfirm:async message=>{review=message;if(mutate)mutate();return answer},lifeToast:m=>notices.push(m),cfCloseModal(){},cfMoney:v=>"RM "+Number(v).toFixed(2),cfSenMoney:v=>"RM "+(Number(v)/100).toFixed(2),plannerDateText:v=>v.split("-").reverse().join("/"),renderCashFlow(){},activeScreenId:"debtScreen",cfScope:"personal",document:{getElementById:id=>id==="debtPaymentForm"||id==="debtScheduleHistoryForm"?form:id==="debtScheduleHistoryView"||id==="cfModal"?historyView:values[id]===undefined?null:{value:String(values[id]),dataset:{}}}});
vm.runInContext(section("/* DEBT TRACKER */","function cfToday()"),ctx);
vm.runInContext(section("function cfReadTransactionState(scope)","function cfUniqueTransaction("),ctx);
vm.runInContext(section("function cfValidateBackup(payload)","function cfDuplicateBackupFeedback("),ctx);
vm.runInContext("renderDebts=()=>{};openDebtScheduleHistory=()=>{}",ctx);
const run=s=>vm.runInContext(s,ctx),read=()=>JSON.parse(raw);
function init(){raw=JSON.stringify(fixture());quota=false;answer=true;mutate=null;notices=[];review="";values={};form={reportValidity:()=>true};ctx.form=form;ctx.cfScope="personal";historyView={isConnected:true}}
const estimate=()=>{ctx.space=read().personal;ctx.debt=ctx.space.debts[0];return JSON.parse(run("JSON.stringify(debtScheduleEstimate(debt,space),(k,v)=>typeof v==='bigint'?String(v):v)"))};
const backup=()=>{ctx.payload={format:"life-exp-finance",version:1,data:read()};return run("cfValidateBackup(payload)")};
async function pay(mode,amount,allocated,plan="",date="2027-01-02"){
 const space=read().personal;ctx.debt=space.debts[0];values={debtPaymentMode:mode,debtPaymentAmount:amount,debtPaymentArrears:allocated,debtPaymentPlan:plan,debtPaymentAccount:"cash",debtPaymentDate:date};
 await run('debtPaymentContext={id:"phone",scope:"personal",debt:JSON.stringify(debt),accounts:[{id:"cash",name:"Cash"}]};saveDebtPayment({preventDefault(){},currentTarget:form})');
}
async function tracker(amount,date){
 ctx.debt=read().personal.debts[0];values={debtScheduleHistoryAmount:amount,debtScheduleHistoryDate:date};
 await run('debtScheduleReview={id:"phone",scope:"personal",snapshot:JSON.stringify(debt)};recordDebtScheduleHistory({preventDefault(){},currentTarget:form})');
}
test("first due date anchors monthly cycles including leap years and due today is not overdue",()=>{
 init();assert.equal(run("debtScheduleDue('2024-01-31',1)"),"2024-02-29");assert.equal(run("debtScheduleDue('2026-01-31',1)"),"2026-02-28");assert.equal(run("debtScheduleDue('2026-01-31',2)"),"2026-03-31");
 const e=estimate();assert.equal(e.count,1);assert.equal(e.expected,"15000");assert.equal(e.unpaid,"15000");assert.equal(e.missed,1);assert.equal(e.nextDue,"2027-01-15");
 assert.equal(run("debtScheduleEstimate(debt,space,'2026-12-15').count"),0);assert.equal(run("debtScheduleEstimate(debt,space,'2026-12-16').count"),1);
 assert.equal(run("debtOutstandingAmount(debt)"),200);assert.equal(run("debtOverdueAmount(debt)"),80);
});
test("dated debt-only and linked payments reduce estimate once; actual billed balances and Cash Flow reconcile; linked undo removes only its coverage",async()=>{
 init();await pay("debt","80","80","80");let d=read();assert.equal(d.personal.debts[0].billPastDue,0);assert.equal(d.personal.transactions.length,0);assert.equal(estimate().unpaid,"7000");
 await pay("cash","70","0","70");d=read();assert.equal(d.personal.transactions.length,1);assert.equal(d.personal.transactions[0].amount,70);assert.equal(d.personal.debts[0].billCurrentDue,50);assert.equal(estimate().unpaid,"0");assert.equal(d.personal.debts[0].billSchedule.payments.length,2);assert.equal(d.personal.debts[0].billUnbilled,30);assert.doesNotThrow(backup);
 ctx.txid=d.personal.transactions[0].id;await run("undoLinkedDebtPayment(txid)");d=read();assert.equal(d.personal.transactions.length,0);assert.equal(d.personal.debts[0].billSchedule.payments.length,1);assert.equal(estimate().unpaid,"7000");assert.equal(d.personal.debts[0].billCurrentDue,120);assert.doesNotThrow(backup);
});
test("tracker-only history never changes actual bills, linked transactions or other scope; covered and future dates handled",async()=>{
 init();await tracker("50.50","2026-11-15");assert.equal(estimate().unpaid,"15000");await tracker("70","2027-01-02");assert.equal(estimate().unpaid,"8000");let d=read();assert.equal(d.personal.debts[0].billPastDue,80);assert.equal(d.personal.debts[0].billCurrentDue,120);assert.equal(d.personal.transactions.length,0);assert.deepEqual(d.business,fixture().business);
 const before=raw;await tracker("70","2027-01-03");assert.equal(raw,before);quota=true;await tracker("40","2027-01-02");assert.equal(raw,before);quota=false;
 ctx.debt=d.personal.debts[0];ctx.pid=ctx.debt.billSchedule.payments[1].id;await run('debtScheduleReview={id:"phone",scope:"personal",snapshot:JSON.stringify(debt)};deleteDebtSchedulePayment(pid)');assert.equal(estimate().unpaid,"15000");assert.equal(read().personal.debts[0].billCurrentDue,120);
});
test("plan allocation invalid, cancellation, stale records, paused tracker and corrupted backup fail closed",async()=>{
 init();let before=raw;await pay("cash","30","0","31");assert.equal(raw,before);await pay("debt","30","0","20","2026-01-01");assert.equal(raw,before);answer=false;await pay("cash","30","0","30");assert.equal(raw,before);answer=true;await pay("cash","30","0","0");assert.equal(read().personal.debts[0].billSchedule.payments.length,0);assert.equal(estimate().unpaid,"15000");
 init();mutate=()=>{const d=read();d.business.accounts[0].opening=201;raw=JSON.stringify(d)};await pay("debt","30","0","30");assert.deepEqual(read().personal,fixture().personal);assert.equal(read().business.accounts[0].opening,201);mutate=null;
 init();const d=read();d.personal.debts[0].billSchedule.enabled=false;raw=JSON.stringify(d);ctx.debt=d.personal.debts[0];assert.equal(run("debtScheduleEstimate(debt,null)"),null);assert.doesNotThrow(backup);
 d.personal.debts[0].billSchedule.startDate="2027-02-30";raw=JSON.stringify(d);assert.throws(backup);
 init();await pay("cash","30","0","30");const linked=read();linked.personal.debts[0].billSchedule.payments[0].sen=3100;raw=JSON.stringify(linked);assert.throws(backup);
});
