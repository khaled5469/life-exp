const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const context=vm.createContext({cfToday:()=>"2027-01-01",structuredClone});
vm.runInContext(section("function lifeValidDate(value)","function healthDiaryLoad("),context);
vm.runInContext(section("/* FINANCIAL PLANNER */","/* DEBT TRACKER */"),context);
vm.runInContext(section("/* DEBT TRACKER */","function cfToday()"),context);
const run=code=>vm.runInContext(code,context);
const item=(id,name,type,amount,date,repeat="once",endDate="")=>({id,name,type,amount,date,repeat,endDate});
test("monthly recurrence clamps month-end and retains the original day",()=>{
 context.item=item("1","Bill","expense",100,"2027-01-31","monthly");
 assert.deepEqual(Array.from(run('plannerOccurrences(item,"2027-02-01","2027-04-30")')),["2027-02-28","2027-03-31","2027-04-30"]);
 context.item.date="2028-01-31";assert.deepEqual(Array.from(run('plannerOccurrences(item,"2028-02-01","2028-02-29")')),["2028-02-29"]);
});
test("weekly recurrence respects first date, forecast and end date",()=>{
 context.item=item("1","Weekly","income",100,"2027-01-04","weekly","2027-01-22");
 assert.deepEqual(Array.from(run('plannerOccurrences(item,"2027-01-10","2027-01-31")')),["2027-01-11","2027-01-18"]);
});
test("forecast projects paydays and known debt without deducting arrears twice",()=>{
 context.space={debts:[{id:"l1",name:"Loan",original:1000,outstanding:1000,minimumPayment:100,missedPayments:2,dueDate:"2027-01-10"}],planner:{startDate:"2027-01-01",days:30,opening:100,includeDebt:true,items:[item("p1","Payday","income",800,"2027-01-07","monthly"),item("r1","Rent","expense",300,"2027-01-05","monthly"),item("p2","Advance","income",200,"2027-01-21","monthly")]}};
 const f=run("plannerForecast(space)");
 assert.equal(f.income,100000);assert.equal(f.expense,40000);assert.equal(f.closing,70000);assert.equal(f.lowest,-20000);
 assert.equal(f.lowestDate,"2027-01-05");assert.equal(f.overdue,20000);
 assert.equal(context.space.debts[0].outstanding,1000);
 context.space.planner.includeDebt=false;assert.equal(run("plannerForecast(space).closing"),80000);
});
test("postpaid plan uses current billed balance only, not unbilled or old arrears",()=>{
 context.space={debts:[{id:"b1",type:"postpaid",name:"Phone",billPastDue:80,billCurrentDue:150,billUnbilled:20,dueDate:"2027-01-15"}],planner:{startDate:"2027-01-01",days:30,opening:0,includeDebt:true,items:[]}};
 const f=run("plannerForecast(space)");
 assert.equal(f.expense,15000);assert.equal(f.overdue,8000);
});
test("invalid plan is rejected before storage or projection",()=>{
 context.plan={startDate:"2027-01-01",days:30,opening:0,includeDebt:true,items:[item("1","Bill","expense",100,"2027-01-01","monthly","2026-01-01")]};
 assert.equal(run("plannerValid(plan)"),false);
 context.plan.items[0].endDate="";assert.equal(run("plannerValid(plan)"),true);
 context.plan.items.push(context.plan.items[0]);assert.equal(run("plannerValid(plan)"),false);
});
