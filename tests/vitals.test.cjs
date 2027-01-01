const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const ctx=vm.createContext({});vm.runInContext(section("function lifeValidDate(","function healthDiaryLoad(")+section("/* Reviewed UTE heart","function healthStepPreview("),ctx);
const row=(metric,date,time,value,observedAt=100)=>({source:"ute-watch",metric,date,time,value,observedAt});
const merge=(a,b)=>{Object.assign(ctx,{a,b});return JSON.parse(JSON.stringify(vm.runInContext("healthVitalMerge(a,b)",ctx)))};
test("vital snapshots deduplicate by metric and local timestamp, retaining missing intervals",()=>{
 const first=[row("heart","2027-01-01","08:00",80),row("heart","2027-01-01","08:10",91),row("oxygen","2027-01-01","08:00",98)];
 const next=[row("heart","2027-01-01","08:00",82,200),row("oxygen","2027-01-01","08:00",99,50)];
 const merged=merge(first,next);assert.equal(merged.length,3);assert.deepEqual(merged.map(r=>r.value),[82,91,98]);assert.deepEqual(merge(merged,next),merged);
 ctx.rows=merged;assert.equal(vm.runInContext('healthVitalDaily(rows,"heart","2027-01-01").mean',ctx),87);assert.equal(vm.runInContext('healthVitalDaily(rows,"oxygen","2027-01-02").count',ctx),0);
});
test("reject invalid metric, dates, times, values and provenance",()=>{
 assert.equal(merge([], [row("pulse","2027-01-01","08:00",80),row("heart","2027-02-30","08:00",80),row("heart","2027-01-01","24:00",80),row("heart","2027-01-01","08:00",200),row("oxygen","2027-01-01","08:00",101),{...row("oxygen","2027-01-01","08:00",98),source:"unknown"}]).length,0);
});
