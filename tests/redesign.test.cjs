const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const ctx=vm.createContext({cfToday:()=>"2027-01-01"});
vm.runInContext(section("function lifeValidDate(value)","function healthDiaryLoad("),ctx);
vm.runInContext(section("const HEALTH_MEALS=","/* CASH FLOW SYSTEM */"),ctx);
vm.runInContext(section("function cfDateOnly(","function cfBuildTrendBuckets("),ctx);
vm.runInContext(section("/* ACCOUNT MANAGEMENT */","function cfDisplayAccountMoney("),ctx);
const run=s=>vm.runInContext(s,ctx);
test("active balances use exact cents, keep archive and unassigned history separate",()=>{
 ctx.space={accounts:[{name:"Bank",type:"Bank",opening:10.1},{name:"Cash",type:"Cash",opening:0},{name:"Old",opening:500,archived:true}],transactions:[{account:"Bank",type:"income",amount:2.2,date:"2027-01-01"},{account:"Bank",type:"expense",amount:.3,date:"2026-12-31"},{account:"Cash",type:"expense",amount:4,date:"2027-01-01"},{account:"Old",type:"expense",amount:25,date:"2027-01-01"},{account:"",type:"expense",amount:9,date:"2027-01-01"}]};
 const o=run("cfAccountOverview(space)");
 assert.equal(o.net,8);assert.equal(o.positive,12);assert.equal(o.negative,4);
 assert.equal(o.archived[0].balance,475);assert.equal(o.archived[0].count,1);
 assert.equal(o.active[0].monthIncome,2.2);assert.equal(o.active[0].monthExpense,0);assert.equal(o.active[0].count,2);
});
test("meal plans do not count estimated calories as actual and completion follows linked diary record",()=>{
 ctx.plan={id:"p",date:"2027-01-01",food:"Lunch",meal:"Lunch",kcal:500,loggedEntryId:"entry"};
 ctx.diary={entries:[{id:"entry",date:"2027-01-01",kcal:450},{id:"other",date:"2027-01-02",kcal:900}],plans:[ctx.plan],workouts:[{date:"2027-01-01",done:true,minutes:20},{date:"2027-01-01",done:false,minutes:60}]};
 assert.ok(run("healthPlanValid(plan)"));
 const s=run('healthDailySummary(diary,"2027-01-01")');
 assert.equal(s.calories,450);assert.equal(s.plannedDone,1);assert.equal(s.workoutDone,1);assert.equal(s.minutes,20);
 ctx.diary.entries=[];assert.equal(run('healthDailySummary(diary,"2027-01-01").plannedDone'),0);
 ctx.plan.kcal=-1;assert.ok(!run("healthPlanValid(plan)"));
});
test("workout plan validates date, time and completion",()=>{
 ctx.work={id:"w",date:"2027-01-01",title:"Walk",category:"Cardio",difficulty:"Any level",equipment:"None",minutes:null,done:false,notes:""};
 assert.ok(run("healthWorkoutValid(work)"));
 ctx.work.minutes=0;assert.ok(!run("healthWorkoutValid(work)"));
 ctx.work.minutes=20;ctx.work.date="2027-02-30";assert.ok(!run("healthWorkoutValid(work)"));
});
test("transfers are atomic and neither income nor expenses",()=>{
 ctx.space={accounts:[{name:"Bank",opening:100},{name:"Cash",opening:0}],transactions:[{type:"transfer",account:"Bank",toAccount:"Cash",amount:42.25,date:"2027-01-01"}]};
 assert.equal(run("cfTransferValid(space.transactions[0],space)"),true);
 const o=run("cfAccountOverview(space)");
 assert.equal(o.net,100);assert.equal(o.active[0].balance,57.75);assert.equal(o.active[1].balance,42.25);
 assert.equal(o.active[0].monthExpense,0);assert.equal(o.active[1].monthIncome,0);
 assert.equal(run('cfAccountStats(space,space.accounts[0],"2026-12-31").balance'),100);
 ctx.space.transactions[0].toAccount="Bank";assert.equal(run("cfTransferValid(space.transactions[0],space)"),false);
 ctx.space.transactions[0].toAccount="Missing";assert.equal(run("cfTransferValid(space.transactions[0],space)"),false);
});
test("workout energy is reported only for completed workouts and never reduces food calories",()=>{
 ctx.diary={entries:[{date:"2027-01-01",kcal:500}],plans:[],workouts:[{date:"2027-01-01",done:true,minutes:20,burnedKcal:90},{date:"2027-01-01",done:false,minutes:30,burnedKcal:200},{date:"2027-01-01",done:true,minutes:10}]};
 const s=run('healthDailySummary(diary,"2027-01-01")');
 assert.equal(s.calories,500);assert.equal(s.burnedKcal,90);assert.equal(s.burnedCount,1);
 ctx.work={id:"w",date:"2027-01-01",title:"Walk",category:"Cardio",difficulty:"Any level",equipment:"None",minutes:20,done:true,notes:"",burnedKcal:-10};
 assert.ok(!run("healthWorkoutValid(work)"));
});
