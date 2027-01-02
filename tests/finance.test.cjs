const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const data={personal:{accounts:[],transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}},business:{accounts:[],transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}}};
const values={};
const calls=[];let raw=null;
const form={reportValidity:()=>true};
const context=vm.createContext({
 cfToday:()=>"2027-01-01",cfScope:"personal",
 cfLoad:()=>data,
 cfSave:()=>true,
 CF_STORAGE_KEY:"finance",KEY_LOGIN:"login",localStorage:{getItem:()=>raw,setItem:(k,v)=>raw=v},storageGet:()=>"true",lifeConfirm:async()=>true,form,
 cfCloseModal:()=>{},
 renderDebts:()=>{},
 lifeToast:message=>calls.push(message),
 cfMoney:value=>String(value),
 document:{getElementById:id=>id==="debtPaymentForm"?form:values[id]===undefined?null:{value:String(values[id])}},
});
vm.runInContext(section("/* DEBT TRACKER */","function cfToday()"),context);
vm.runInContext(section("function cfReadTransactionState(scope)","function cfUniqueTransaction("),context);
vm.runInContext("renderDebts=()=>{}",context);
vm.runInContext(section("function cfValidateBackup(payload)","async function readFinanceBackup"),context);
const run=code=>vm.runInContext(code,context);
const loan=()=>({id:"l1",name:"Test loan",original:1500,outstanding:1000,minimumPayment:100,missedPayments:2});
const bill=()=>({id:"p1",name:"Test bill",type:"postpaid",billPastDue:80,billCurrentDue:120,billUnbilled:30,billPlan:150,billDigital:20,lateCharges:5,dueDate:"2027-01-15",outstanding:200});
async function pay(debt,amount,allocation){
 data.personal.debts=[debt];values.debtPaymentAmount=amount;values.debtPaymentArrears=allocation;values.debtPaymentMode="debt";context.debt=debt;raw=JSON.stringify(data);
 await run('debtPaymentContext={id:'+JSON.stringify(debt.id)+',scope:"personal",debt:JSON.stringify(debt),accounts:[]};saveDebtPayment({preventDefault(){},currentTarget:form})');
 const saved=JSON.parse(raw);Object.assign(debt,saved.personal.debts[0]);data.personal=saved.personal;
}
test("legacy loans use monthly minimum and missed months, capped by outstanding",()=>{
 context.debt=loan();assert.equal(run("debtOverdueAmount(debt)"),200);
 context.debt.outstanding=50;assert.equal(run("debtOverdueAmount(debt)"),50);
});
test("postpaid bills separate unbilled and included charges",()=>{
 context.debt=bill();assert.equal(run("debtOutstandingAmount(debt)"),200);
 assert.equal(run("debtOverdueAmount(debt)"),80);
 context.debt.dueDate="2026-12-31";assert.equal(run("debtOverdueAmount(debt)"),200);
});
test("partial loan payment reduces both outstanding and allocated arrears",async()=>{
 const debt=loan();await pay(debt,50,50);assert.equal(debt.outstanding,950);
 assert.equal(debt.missedPayments,2);assert.equal(debt.overdueCredit,50);
 context.debt=debt;assert.equal(run("debtOverdueAmount(debt)"),150);
});
test("postpaid payment never changes unbilled usage",async()=>{
 const debt=bill();await pay(debt,100,80);assert.equal(debt.billPastDue,0);
 assert.equal(debt.billCurrentDue,100);assert.equal(debt.billUnbilled,30);
});
test("invalid allocation leaves balances unchanged",async()=>{
 const debt=bill();await pay(debt,100,81);assert.equal(debt.outstanding,200);
 assert.equal(debt.billPastDue,80);assert(calls.at(-1).includes("Check the payment"));
});
test("backup validation rejects unknown formats, duplicates and bad dates",()=>{
 const fresh=structuredClone(data);fresh.personal.debts=[bill()];
 context.payload={format:"life-exp-finance",version:1,data:fresh};
 assert.equal(run("cfValidateBackup(payload).personal.debts[0].id"),"p1");
 context.payload.version=999;assert.throws(()=>run("cfValidateBackup(payload)"));
 context.payload.version=1;fresh.personal.debts.push(bill());assert.throws(()=>run("cfValidateBackup(payload)"));
 fresh.personal.debts.pop();fresh.personal.debts[0].dueDate="2027-02-31";
 assert.throws(()=>run("cfValidateBackup(payload)"));
});
