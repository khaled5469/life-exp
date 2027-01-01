const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({lifeDateToday:()=>"2027-01-02",lifeEscape:s=>String(s)});
const block=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
for(const [a,b] of [["function lifeValidDate(","function healthDiaryLoad("],["function healthSleepValid(","function healthSleepPreview("],["function watchSleepStageModel(","function renderSleepTracker("]])vm.runInContext(block(a,b),ctx);
vm.runInContext('function plannerPlusDays(date,days){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}',ctx);
const row=(date,over={})=>({source:"ute-watch",date,deep:40,light:200,rem:60,awake:10,observedAt:100,...over});
const run=code=>JSON.parse(JSON.stringify(vm.runInContext(code,ctx)));
test("sleep composition uses reported stages and awake separately, not a timeline",()=>{
 ctx.row=row("2027-01-02",{deep:0});
 const m=run("watchSleepStageModel(row)");
 assert.equal(m.asleep,260);assert.equal(m.total,270);assert.equal(m.stages[0].minutes,0);
 assert.match(vm.runInContext("watchSleepStageMarkup(watchSleepStageModel(row))",ctx),/Totals only, not a sleep timeline/);
 ctx.row={...ctx.row,light:0,rem:0};assert.equal(run("watchSleepStageModel(row)"),null);
});
test("seven-night history uses trailing dates, newer deduplicated night and explicit missing",()=>{
 ctx.rows=[row("2026-12-27"),row("2026-12-31"),row("2026-12-31",{deep:60,observedAt:200}),row("2027-01-03"),row("2026-12-28",{light:9999})];
 const m=run('watchSleepWeekModel(rows,"2027-01-03")');
 assert.equal(m.nights.length,7);assert.equal(m.nights[0].date,"2026-12-27");assert.equal(m.nights[6].date,"2027-01-02");
 assert.equal(m.reported,2);assert.equal(m.nights[1].model,null);assert.equal(m.nights[4].model.asleep,320);assert.equal(m.nights[6].model,null);
 assert.match(vm.runInContext('watchSleepWeekMarkup(rows,"2027-01-02")',ctx),/no saved sleep/);
});
