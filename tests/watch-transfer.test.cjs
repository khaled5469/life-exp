const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const ctx=vm.createContext({lifeDateToday:()=>"2027-01-01"});
for(const name of ["health","wearable","watch-transfer"]) vm.runInContext(fs.readFileSync(path.join(__dirname,"../assets",name+".js"),"utf8"),ctx);
const base={source:"ute-watch",date:"2027-01-01",hour:7,steps:100,observedAt:100};
function execute(fn,values){Object.assign(ctx,values);return JSON.parse(JSON.stringify(vm.runInContext(fn,ctx)))}
test("watch-only backup merges by natural key and preserves equal/older, new records and unrelated fields",()=>{
 const existing={steps:[base],entries:[{id:"meal",kcal:123}],unknown:{keep:true}};
 const incoming={steps:[{...base,steps:200,observedAt:200},{...base,hour:8,steps:50}]};
 let r=execute("watchTransferMerge(existing,incoming)",{existing,incoming});
 assert.deepEqual(r.summary,{added:1,newer:1,kept:0});assert.equal(r.data.steps[0].steps,200);assert.equal(r.data.entries[0].kcal,123);assert.deepEqual(r.data.unknown,{keep:true});
 r=execute("watchTransferMerge(existing,incoming)",{existing:r.data,incoming:{steps:[{...base,steps:999,observedAt:200}]}});
 assert.equal(r.data.steps[0].steps,200);assert.equal(r.summary.kept,1);
});
test("reject duplicate, future and invalid records; full backup imports only watch data",()=>{
 for(const rows of [[base,base],[{...base,date:"2027-01-02"}],[{...base,hour:24}]]){ctx.x={steps:rows};assert.throws(()=>vm.runInContext("watchTransferRecords(x)",ctx))}
 const result=execute("watchTransferParse(payload)",{payload:{format:"life-exp-save",version:1,data:{health:{steps:[base],entries:[{}]},profile:{name:"sample"}}}});
 assert.deepEqual(Object.keys(result),["steps","vitals","sleep","watchSports"]);assert.equal(result.steps.length,1);
});
