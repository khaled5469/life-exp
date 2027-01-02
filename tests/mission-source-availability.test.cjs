const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource(),section=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const today="2027-01-02",key="life_exp_cashflow_v1";
function fixture(){
 const storage=new Map(),localStorage={getItem:k=>storage.get(k)??null};let denied=false,diary={};
 const ctx=vm.createContext({cfToday:()=>today,lifeValidDate:v=>typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v),localStorage,window:{localStorage},LIFE_CALENDAR_KEY:"calendar",autoWatchLocalDiary:()=>{if(denied)throw Error("unreadable");return {data:diary}},healthManualFieldValid:(f,v)=>f==="target"?v===null||typeof v==="number"&&v>0:Array.isArray(v)&&v.every(e=>e&&e.id&&typeof e.kcal==="number")&&new Set(v.map(e=>e.id)).size===v.length});
 for(const [a,b] of [["/* CASH FLOW SYSTEM */","/* EVA"],["function cfToSen(","function cfDateKey("],["function cfTransferValid(","function cfAccountStats("],["function debtIsBill(","function debtOutstandingAmount("],["function missionFinanceOverview(","let missionWatchPastRendered="]]){
  if(a==="/* CASH FLOW SYSTEM */"){const fs=require("node:fs");vm.runInContext(fs.readFileSync(require.resolve("../assets/finance-state.js"),"utf8"),ctx)}else vm.runInContext(section(a,b),ctx);
 }
 const valid={personal:{accounts:[{id:"a",name:"Cash",opening:0}],transactions:[{id:"t",type:"income",date:today,amount:1,account:"Cash"},{id:"u",type:"expense",date:today,amount:1,account:"Cash"}],debts:[]},business:{accounts:[{id:"b",name:"Bank",opening:18}],transactions:[],debts:[]}};
 const run=s=>vm.runInContext(s,ctx),set=d=>storage.set(key,typeof d==="string"?d:JSON.stringify(d));
 return {run,set,valid,storage,diary:d=>diary=d,deny:()=>denied=true};
}
test("true zero is available, malformed storage is unavailable and no write occurs",()=>{
 const f=fixture();f.set(f.valid);assert.equal(f.run("missionFinanceOverview(cfLoad(),'personal','2027-01-02').ledger.netSen"),0n);
 f.set("{broken");assert.equal(f.run("missionFinanceOverview(cfLoad(),'personal','2027-01-02').ok"),false);assert.equal(f.storage.get(key),"{broken");assert.equal(f.run("missionDebtAvailable(cfLoad())"),false);
});
test("ambiguous or invalid finance records mark affected scope incomplete without hiding valid other scope",()=>{
 for(const change of [d=>d.personal.accounts.push({...d.personal.accounts[0],id:"x"}),d=>d.personal.transactions.push({...d.personal.transactions[0]}),d=>d.personal.transactions[0].date="bad",d=>d.personal.accounts[0].opening="bad",d=>d.personal.accounts[0].archived="yes",d=>d.personal.transactions.push({id:"x",type:"transfer",amount:5,date:today,account:"Cash",toAccount:"Missing"})]){
  const f=fixture();change(f.valid);f.set(f.valid);assert.equal(f.run("missionFinanceOverview(cfLoad(),'personal','2027-01-02').ok"),false);assert.equal(f.run("missionFinanceOverview(cfLoad(),'business','2027-01-02').ledger.netSen"),1800n);
 }
});
test("debt calendar unavailable rather than silently omitting invalid debt amounts or dates",()=>{
 const f=fixture();f.set(f.valid);assert.equal(f.run("missionDebtAvailable(cfLoad())"),true);
 f.valid.personal.debts=[{id:"d",name:"Rent",type:"postpaid",dueDate:today,billPastDue:0,billCurrentDue:20}];f.set(f.valid);assert.equal(f.run("missionDebtAvailable(cfLoad())"),true);
 f.valid.personal.debts[0].billCurrentDue="bad";f.set(f.valid);assert.equal(f.run("missionDebtAvailable(cfLoad())"),false);
});
test("calendar and nutrition distinguish absent from malformed; invalid target does not hide valid meals",()=>{
 const f=fixture();assert.equal(f.run("missionCalendarSource().length"),0);f.storage.set("calendar",'[{"id":"bad","date":"oops","title":"x"}]');assert.equal(f.run("missionCalendarSource()"),null);
 f.diary({entries:[{id:"zero",kcal:0}],target:"unknown"});assert.equal(f.run("missionNutritionSource().readable"),true);assert.equal(f.run("missionNutritionSource().entries[0].kcal"),0);assert.equal(f.run("missionNutritionSource().targetReadable"),false);
 f.diary({entries:[{id:"x",kcal:4},{id:"x",kcal:4}],target:100});assert.equal(f.run("missionNutritionSource().readable"),false);assert.equal(f.run("missionNutritionSource().targetReadable"),true);
 f.deny();assert.equal(f.run("missionNutritionSource().readable"),false);assert.equal(f.run("missionNutritionSource().targetReadable"),false);
});
