const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
let raw="{}",profile={};
const data={personal:{debts:[{id:"bill",name:"Test postpaid",type:"postpaid",billPastDue:80,billCurrentDue:120,billUnbilled:30,dueDate:"2027-01-15"},{id:"paid",name:"Paid loan",outstanding:0,minimumPayment:100,dueDate:"2027-01-15"}]},business:{debts:[{id:"loan",name:"Test loan",outstanding:500,minimumPayment:50,dueDate:"2027-01-20"}]}};
const context=vm.createContext({lifeDateToday:()=>"2027-01-01",cfToday:()=>"2027-01-01",cfLoad:()=>data,storageGet:()=>raw,cfMoney:v=>"RM "+v,getProfile:()=>profile});
vm.runInContext(section("/* HEALTH DIARY */","/* CASH FLOW SYSTEM */"),context);
vm.runInContext(section("/* DEBT TRACKER */","function cfToday()"),context);
vm.runInContext(section("function lifeModulePrefsValid(","/* NAVIGATION */"),context);
vm.runInContext(section("function calendarDebtEvents()","function openCalendarDebt("),context);
const run=code=>vm.runInContext(code,context);
test("dates reject invalid day and malformed input",()=>{
 assert.equal(run('lifeValidDate("2027-02-31")'),false);
 assert.equal(run('lifeValidDate("2028-02-29")'),true);
 assert.equal(run('lifeValidDate("1/1/2027")'),false);
});
test("health diary reads valid entries and does not fabricate missing calories",()=>{
 raw=JSON.stringify({target:2000,entries:[{id:"valid",date:"2027-01-01",food:"Meal",kcal:500},{id:"bad",date:"bad",food:"Invalid",kcal:400}]});
 assert.equal(run("healthDiaryLoad().target"),2000);
 assert.equal(run("healthDiaryLoad().entries.length"),1);
 assert.equal(run("healthDiaryLoad().entries[0].kcal"),500);
});
test("calendar derives unpaid obligations from both scopes on demand",()=>{
 assert.equal(run("calendarDebtEvents().length"),2);
 assert.equal(run("calendarDebtEvents()[0].notes"),"Personal debt · RM 120");
 assert.equal(run("calendarDebtEvents()[1].notes"),"Business debt · RM 50");
 data.personal.debts[0].billCurrentDue=0;
 assert.equal(run("calendarDebtEvents().length"),1);
 profile={modules:{finance:false,health:true}};assert.equal(run("calendarDebtEvents().length"),0);
 profile={};assert.equal(run("calendarDebtEvents().length"),1);
});
