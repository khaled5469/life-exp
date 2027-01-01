const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({lifeDateToday:()=>"2027-01-02"});
const block=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
for(const [a,b] of [["function lifeValidDate(","function healthDiaryLoad("],["function healthStepValid(","function healthStepPreview("],["function healthSleepValid(","function healthSleepPreview("],["const WATCH_SPORT_NAMES=","function healthSportsPreview("],["const WATCH_HISTORY_LIMITS=","function autoWatchLocalDiary("],["function watchTransferSpecs(","function watchTransferParse("],["function watchDayCsvRows(","async function exportWatchDayCsv("]])vm.runInContext(block(a,b),ctx);
const base={source:"ute-watch",date:"2027-01-02",observedAt:1000},sport={source:"ute-watch",start:"2027-01-02T12:30:01",mode:9,spanSeconds:1200,durationSeconds:null,steps:0,kcal:null,distanceMeters:0,jumps:null,avgHr:null,minHr:null,maxHr:null,observedAt:1000};
const run=code=>JSON.parse(JSON.stringify(vm.runInContext(code,ctx)));
test("selected-day CSV emits committed source, exact numeric zero, actual dates and metrics only",()=>{
 ctx.data={steps:[{...base,hour:0,steps:0},{...base,date:"2027-01-01",hour:9,steps:999}],vitals:[{...base,metric:"heart",time:"08:37",value:79},{...base,metric:"oxygen",time:"09:00",value:98}],sleep:[{...base,deep:0,light:200,rem:60,awake:5}],watchSports:[sport],profile:{name:"PRIVATE"},entries:[{food:"PRIVATE"}]};
 const rows=run('watchDayCsvRows(data,"2027-01-02")');assert.equal(rows.length,11);
 assert.ok(rows.every(r=>r[0]==="ute-watch"&&r[2]==="2027-01-02"));
 assert.deepEqual(rows[0],["ute-watch","hourly_steps","2027-01-02","00:00","","steps",0,"steps"]);
 assert.ok(rows.some(r=>r[5]==="deep"&&r[6]===0));
 assert.ok(rows.some(r=>r[5]==="clock_span"&&r[6]===1200));
 assert.ok(rows.some(r=>r[5]==="distance"&&r[6]===0));assert.ok(!rows.some(r=>r[5]==="recorded_duration"||r[5]==="reported_energy"||r.includes(999)));
 const csv=vm.runInContext('watchDayCsv(watchDayCsvRows(data,"2027-01-02"))',ctx);
 assert.ok(csv.startsWith('\ufeff"source","record_type","local_date"'));assert.ok(csv.endsWith("\r\n"));assert.doesNotMatch(csv,/PRIVATE/);
});
test("export rejects future, invalid and duplicate source records, omits empty days",()=>{
 ctx.data={steps:[{...base,hour:0,steps:0}]};assert.equal(run('watchDayCsvRows(data,"2027-01-01")').length,0);
 assert.throws(()=>vm.runInContext('watchDayCsvRows(data,"2027-01-03")',ctx),/Invalid selected date/);
 ctx.data.steps.push({...base,hour:0,steps:1});assert.throws(()=>vm.runInContext('watchDayCsvRows(data,"2027-01-02")',ctx),/Invalid steps/);
 ctx.data.steps=[{...base,hour:25,steps:1}];assert.throws(()=>vm.runInContext('watchDayCsvRows(data,"2027-01-02")',ctx),/Invalid steps/);
});
