const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource();
const section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
const ctx=vm.createContext({cfToday:()=>"2027-01-01",EVA_TASK_PRIORITIES:["High","Normal","Low"]});
for(const [s,e] of [["function lifeValidDate(value)","function healthDiaryLoad("],["function plannerPlusDays(","function plannerDateText("],["function cfDateOnly(","function cfBuildTrendBuckets("],["function cfTransactionLinked(","function cfAccountOverview("],["function healthStepDaily(","/* Reviewed UTE"],["function evaTaskGroups(","function evaCalendarTasks("],["function missionDashboardData(","function missionSet("]])vm.runInContext(section(s,e),ctx);
const today="2027-01-01",base={source:"ute-watch",date:today,observedAt:1000};
const build=()=>vm.runInContext("missionDashboardData(space,diary,tasks,events,'2027-01-01')",ctx);
test("Mission summary distinguishes missing data and excludes future, transfer, archived and unrelated records",()=>{
 ctx.space={accounts:[{name:"Cash",opening:100},{name:"Bank",opening:300},{name:"Old",opening:999,archived:true}],transactions:[
  {type:"income",amount:20,date:today,account:"Cash"},{type:"expense",amount:11,date:today,account:"Cash"},{type:"income",amount:999,date:"2027-01-02",account:"Cash"},{type:"transfer",amount:40,date:today,account:"Bank",toAccount:"Cash"},{type:"expense",amount:5,date:"2026-12-31",account:"Cash"}]};
 ctx.diary={entries:[],steps:[],vitals:[],sleep:[],target:null};ctx.tasks=[];ctx.events=[];
 let d=build();assert.equal(d.balance,404);assert.equal(d.monthNet,9);assert.equal(d.netSeries.at(-1),4);assert.equal(d.step.count,0);assert.equal(d.heart,null);assert.equal(d.sleep,null);assert.equal(d.mealCount,0);
});
test("Mission uses valid saved records, not goals or fabricated totals, and keeps dates on stale history",()=>{
 ctx.space={accounts:[],transactions:[]};ctx.diary={entries:[{date:today,kcal:250},{date:"2027-01-02",kcal:800}],steps:[{...base,hour:8,steps:50},{...base,hour:9,steps:100}],vitals:[{...base,date:"2026-12-31",time:"12:00",metric:"heart",value:75},{...base,date:"2027-01-02",time:"00:00",metric:"heart",value:180}],sleep:[{...base,date:"2026-12-30",deep:60,light:120,awake:10,rem:40}],target:1600};
 ctx.tasks=[{title:"Overdue",date:"2026-12-31",priority:"High",area:"Finance",completedAt:null},{title:"Done",date:today,priority:"High",area:"Health",completedAt:today}];ctx.events=[{title:"Bill",date:"2027-01-05",generated:true,scope:"personal",notes:"Personal debt · RM48"}];
 let d=build();assert.equal(d.step.total,150);assert.equal(d.step.count,2);assert.equal(d.calories,250);assert.equal(d.mealCount,1);assert.equal(d.heart.value,75);assert.equal(d.heart.date,"2026-12-31");assert.equal(d.sleep.date,"2026-12-30");assert.equal(d.overdueCount,1);assert.equal(d.agenda.length,2);assert.equal(d.agenda[0].title,"Overdue");assert.equal(d.accountCount,0);assert.equal(d.netSeries.length,0);
});
