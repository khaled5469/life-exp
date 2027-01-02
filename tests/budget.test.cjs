const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource();
const source=app.slice(app.indexOf("function cfBudgetKey("),app.indexOf("function cfBudgetNavigate("));
const ctx=vm.createContext({cfToday:()=>"2027-01-31"});vm.runInContext(app.slice(app.indexOf("function cfDateOnly("),app.indexOf("function cfBuildTrendBuckets(")),ctx);vm.runInContext(source,ctx);
const run=(space,month)=>{ctx.space=space;ctx.month=month;return vm.runInContext("cfBudgetModel(space,month)",ctx)};
const tx=(type,date,amount,category)=>({type,date,amount,category});
test("monthly budgets exclude income, transfers and other months, and use integer cents",()=>{
 const space={budgets:[{id:"food",category:"Food",amount:100},{id:"misc",category:null,amount:30}],transactions:[tx("expense","2027-01-01",35.1,"Food"),tx("expense","2027-01-02",75.2,"food"),tx("expense","2027-01-01",10,null),tx("income","2027-01-01",100,"Food"),tx("transfer","2027-01-01",50,"Food"),tx("expense","2026-12-01",99,"Food"),tx("expense","2027-01-30",20,"Travel")]};
 const m=run(space,"2027-01");assert.equal(m.coveredCents,12030);assert.equal(m.limitCents,13000);assert.equal(m.unbudgetedCents,2000);assert.equal(m.expenseCents,14030);assert.equal(m.overCount,1);assert.equal(m.rows[0].remaining,-1030);assert.equal(m.rows[0].percent,110);
 assert.equal(run(space,"2026-12").coveredCents,9900);
 assert.equal(space.budgets[0].amount,100);
});
test("legacy duplicate budget categories do not double-count spending or total limits",()=>{
 const m=run({budgets:[{id:"one",category:null,amount:20},{id:"two",category:"",amount:50}],transactions:[tx("expense","2027-01-04",23,null)]},"2027-01");
 assert.equal(m.duplicateCount,1);assert.equal(m.limitCents,2000);assert.equal(m.coveredCents,2300);assert.equal(m.rows[1].duplicate,true);
});
test("month navigation crosses years and rejects invalid month",()=>{
 assert.equal(vm.runInContext('cfBudgetMonthShift("2027-01",-1)',ctx),"2026-12");assert.equal(vm.runInContext('cfBudgetMonthShift("2026-12",1)',ctx),"2027-01");assert.equal(vm.runInContext('cfBudgetMonthShift("2027-13",1)',ctx),null);
});
