const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({lifeDateToday:()=>"2027-01-02"});
const ranges=[["function lifeValidDate(","function healthDiaryLoad("],["function healthStepValid(","function healthStepDaily("],["function watchStepHourModel(","function renderWatchStepHours("]];
for(const [a,b] of ranges)vm.runInContext(src.slice(src.indexOf(a),src.indexOf(b)),ctx);
const day="2027-01-01",base={source:"ute-watch",date:day,observedAt:1000};
const run=rows=>{ctx.rows=rows;ctx.day=day;return JSON.parse(JSON.stringify(vm.runInContext("watchStepHourModel(rows,day)",ctx)))}
test("hourly step view distinguishes measured zero, missing, and other days",()=>{
 const m=run([{...base,hour:0,steps:0},{...base,hour:6,steps:210},{...base,hour:6,steps:300,observedAt:2000},{...base,hour:23,steps:100},{...base,date:"2026-12-31",hour:1,steps:999},{...base,hour:24,steps:999}]);
 assert.equal(m.hours.length,24);assert.equal(m.reported,3);assert.equal(m.total,400);assert.equal(m.max,300);
 assert.equal(m.hours[0].steps,0);assert.equal(m.hours[1].steps,null);assert.equal(m.hours[6].steps,300);assert.equal(m.hours[23].steps,100);
});
test("missing entire day and explicitly reported all-zero day use safe scales",()=>{
 const missing=run([]);assert.equal(missing.reported,0);assert.equal(missing.total,0);assert.equal(missing.max,1);assert.ok(missing.hours.every(h=>h.steps===null));
 const zero=run([{...base,hour:4,steps:0}]);assert.equal(zero.reported,1);assert.equal(zero.total,0);assert.equal(zero.max,1);assert.equal(zero.hours[4].steps,0);
});
