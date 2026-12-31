const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const ctx=vm.createContext({});vm.runInContext(section("function lifeValidDate(","function healthDiaryLoad(")+section("function healthStepValid(","function healthStepPreview("),ctx);
const row=(date,hour,steps,at=100)=>({source:"ute-watch",date,hour,steps,observedAt:at});
const merge=(a,b)=>{ctx.a=a;ctx.b=b;return JSON.parse(JSON.stringify(vm.runInContext("healthStepMerge(a,b)",ctx)))};
test("watch readings merge by hour instead of adding twice",()=>{
 const old=[row("2027-01-01",7,100),row("2027-01-01",8,200)],latest=[row("2027-01-01",8,210,200),row("2027-01-01",9,50,200)];
 const merged=merge(old,latest);assert.equal(merged.length,3);assert.equal(merged.reduce((sum,r)=>sum+r.steps,0),360);assert.deepEqual(merge(merged,latest),merged);
 assert.deepEqual(merge(merged,[row("2027-01-01",8,999,99)]),merged);
});
test("invalid readings are rejected; separate dates remain separate",()=>{
 const merged=merge([], [row("2027-01-01",7,10),row("2026-12-31",7,50),row("2027-02-30",7,70),row("2027-01-01",24,3),row("2027-01-01",8,-1)]);
 assert.equal(merged.length,2);ctx.rows=merged;assert.equal(vm.runInContext('healthStepDaily(rows,"2027-01-01").total',ctx),10);
});
