const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const today="2027-01-02",base={source:"ute-watch",date:today,observedAt:1000};
const sports=(start,extra={})=>({source:"ute-watch",start,mode:3,spanSeconds:300,durationSeconds:null,steps:0,kcal:null,distanceMeters:0,jumps:20,avgHr:null,minHr:null,maxHr:null,observedAt:1000,...extra});
const step=(date,hour,steps)=>({...base,date,hour,steps}),vital=(date,metric,time,value)=>({...base,date,metric,time,value}),sleep=date=>({...base,date,deep:30,light:120,rem:40,awake:5});
function runFixture(diary){
 let raw=JSON.stringify(diary),writes=0,commands=0;
 const ctx=vm.createContext({window:{localStorage:{getItem:()=>raw},LifeExpAndroid:{requestAutoWatchSync(){commands++}}},lifeDateToday:()=>today,storageGet:()=>raw,storageSet:()=>writes++});
 vm.runInContext(src,ctx);vm.runInContext("const testNow=new Date(2027,0,2,10,25,30)",ctx);
 return {run:code=>vm.runInContext(code,ctx),seed:d=>raw=JSON.stringify(d),get raw(){return raw},get writes(){return writes},get commands(){return commands}};
}
test("watch session summary is separate from planner, shows only reported duration and energy with coverage and genuine zero",()=>{
 const diary={entries:[{date:today,kcal:500}],plans:[],workouts:[{date:today,done:true,minutes:5,burnedKcal:80}],watchSports:[
  sports(today+"T08:00:00",{durationSeconds:300,kcal:80}),sports(today+"T09:00:00",{spanSeconds:600,kcal:0}),
  sports(today+"T09:30:00"),sports(today+"T10:25:31",{durationSeconds:300,kcal:90}),
  sports("2027-01-01T09:00:00",{durationSeconds:300,kcal:100})
 ]};
 const f=runFixture(diary),prior=f.raw,m=f.run("healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)");
 assert.equal(m.count,3);assert.equal(m.energy,80);assert.equal(m.energyCount,2);assert.equal(m.seconds,300);assert.equal(m.durationCount,1);assert.equal(m.excludedFuture,1);
 const text=f.run("healthWatchWorkoutText(healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow))");
 assert.match(text.detail,/5m recorded duration · 1\/3 sessions/);assert.match(text.detail,/80 kcal watch-reported · 2\/3 sessions/);assert.match(text.detail,/Future-time sessions excluded/);
 const manual=f.run("healthDailySummary(JSON.parse(window.localStorage.getItem()),lifeDateToday())");
 assert.equal(manual.workoutDone,1);assert.equal(manual.burnedKcal,80);assert.equal(manual.calories,500);
 f.seed({watchSports:[sports(today+"T09:00:00",{kcal:0})]});
 assert.match(f.run("healthWatchWorkoutText(healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)).detail"),/0 kcal watch-reported · 1\/1 sessions/);
 assert.match(f.run("healthWatchWorkoutText(healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)).detail"),/Duration not reported/);
 f.seed(diary);assert.equal(f.raw,prior);assert.equal(f.writes,0);assert.equal(f.commands,0);
});
test("week markers recognize actual validated watch-only days; damaged, missing and future rows do not count",()=>{
 const diary={steps:[step("2026-12-27",0,0)],vitals:[vital("2026-12-28","heart","08:00",80),vital("2026-12-29","oxygen","08:00",98),vital(today,"heart","10:26",80)],sleep:[sleep("2026-12-30")],watchSports:[sports("2026-12-31T09:00:00"),sports(today+"T10:25:31")]};
 const f=runFixture(diary),days='["2026-12-27","2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02","2027-01-03"]';
 const get=()=>Array.from(f.run("healthWatchActivityDates(watchDisplaySnapshot(),"+days+",testNow)")).sort();
 assert.deepEqual(get(),["2026-12-27","2026-12-28","2026-12-29","2026-12-30","2026-12-31"]);
 f.seed({...diary,steps:[diary.steps[0],diary.steps[0]],vitals:"damaged"});
 assert.deepEqual(get(),["2026-12-30","2026-12-31"]);
 f.seed({...diary,watchSports:[sports(today+"T10:25:30",{kcal:0})],steps:[],vitals:[],sleep:[]});assert.deepEqual(get(),[today]);
 assert.equal(f.writes,0);assert.equal(f.commands,0);
});
test("missing, damaged and future dates remain distinguished from zero reported energy",()=>{
 const f=runFixture({watchSports:[sports(today+"T10:25:31")]});
 let m=f.run("healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)");assert.equal(m.count,0);assert.equal(m.energy,null);assert.equal(m.excludedFuture,1);
 assert.equal(f.run("healthWatchWorkoutSummary(watchDisplaySnapshot(),'2027-01-03',testNow).status"),"future");
 f.seed({watchSports:[sports(today+"T09:00:00"),sports(today+"T09:00:00")]});
 m=f.run("healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)");assert.equal(m.status,"unavailable");assert.equal(m.count,null);assert.equal(m.energy,null);
 f.seed({watchSports:[sports(today+"T09:00:00")]});
 assert.match(f.run("healthWatchWorkoutText(healthWatchWorkoutSummary(watchDisplaySnapshot(),lifeDateToday(),testNow)).detail"),/Energy not reported/);
});
