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
test("merge preserves retained records byte-for-byte, absent arrays and unrelated damaged history",()=>{
 const existing={steps:[{...base,extension:{keep:1}},{...base,hour:9,steps:90,extension:"keep"}],vitals:"damaged",entries:[{weird:true}],unknown:{value:1}};
 const incoming={steps:[{...base,steps:999},{...base,hour:8,steps:80,privateField:"not imported"}]};
 const r=execute("watchTransferMerge(existing,incoming)",{existing,incoming});
 assert.deepEqual(r.summary,{added:1,newer:0,kept:1});
 assert.deepEqual(r.data.steps[0],existing.steps[0]);assert.deepEqual(r.data.steps[2],existing.steps[1]);
 assert.equal(r.data.steps[1].privateField,undefined);assert.equal(r.data.vitals,"damaged");
 assert.deepEqual(r.data.entries,existing.entries);assert.deepEqual(r.data.unknown,existing.unknown);
 assert.deepEqual(Object.keys(r.data),Object.keys(existing));assert.deepEqual(existing.steps.length,2);
});
test("a damaged affected array or limit aborts the entire merge, but no-op does not create arrays",()=>{
 ctx.existing={steps:[base],vitals:[{bad:true}]};ctx.incoming={steps:[{...base,hour:8}],vitals:[{source:"ute-watch",metric:"heart",date:base.date,time:"09:00",value:80,observedAt:200}]};
 assert.throws(()=>vm.runInContext("watchTransferMerge(existing,incoming)",ctx),/needs review/);assert.equal(ctx.existing.steps.length,1);
 assert.deepEqual(execute("watchTransferMerge(existing,{})",{existing:{unrelated:1}}),{data:{unrelated:1},summary:{added:0,newer:0,kept:0},preview:[]});
 vm.runInContext("WATCH_HISTORY_LIMITS.steps=1",ctx);
 assert.throws(()=>vm.runInContext("watchTransferMerge({steps:[baseStep]},{steps:[{...baseStep,hour:8}]})",Object.assign(ctx,{baseStep:base})),/limit/);
 vm.runInContext("WATCH_HISTORY_LIMITS.steps=87600",ctx);
});
test("future sport cannot be disguised with a different date extension; invalid full health rejected",()=>{
 const sport={source:"ute-watch",start:"2027-01-02T12:30:01",date:"2027-01-01",mode:9,spanSeconds:1200,durationSeconds:null,steps:0,kcal:null,distanceMeters:0,jumps:null,avgHr:null,minHr:null,maxHr:null,observedAt:1000};
 ctx.sport=sport;
 assert.throws(()=>vm.runInContext("watchTransferRecords({watchSports:[sport]})",ctx),/Invalid watchSports/);
 assert.throws(()=>vm.runInContext("watchTransferMerge({watchSports:[sport]},{watchSports:[{...sport,start:'2027-01-01T12:30:01'}]})",ctx),/needs review/);
 assert.throws(()=>vm.runInContext("watchTransferParse({format:'life-exp-save',version:1,data:{health:false}})",ctx),/Invalid/);
 assert.equal(execute("watchTransferParse({format:'life-exp-save',version:1,data:{health:null}})",{}).steps.length,0);
});
const source=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
function importFixture(){
 let saved=JSON.stringify({steps:[{...base,extra:true}],entries:[{meal:"original"}],sleep:"damaged"}),logged=true,day=base.date,busyAtConfirm=false,confirm=true,change=null,writes=0,failRead=false,failWrite=false,unconfirmed=false,notices=[],refreshes=0,confirmations=[],dialogs=[];
 const localStorage={getItem(){if(failRead)throw Error("read failure");return saved}};
 const ctx=vm.createContext({window:{localStorage},localStorage,KEY_LOGIN:"login",lifeDateToday:()=>day,storageGet:k=>k==="login"?(logged?"true":null):saved,storageSet:(k,v)=>{writes++;if(failWrite)return false;if(!unconfirmed)saved=v;return true},lifeSaveBusy:false,lifeToast:s=>notices.push(s),lifeConfirm:async(message,title,multiline)=>{confirmations.push({message,title,multiline});busyAtConfirm=ctx.lifeSaveBusy;if(change)change();return confirm},lifeOpenDialog:(title,body)=>dialogs.push({title,body}),lifeEscape:s=>String(s),LIFE_SAVE_MAX_BYTES:128*1024*1024});
 vm.runInContext(source,ctx);ctx.renderHealthDiary=()=>refreshes++;
 const run=(data,size=500)=>{ctx.event={target:{files:[{size,text:async()=>JSON.stringify({format:"life-exp-watch-history",version:1,data})}],value:"chosen"}};return vm.runInContext("importWatchHistory(event)",ctx)};
 return {ctx,run,notices,confirmations,dialogs,get saved(){return JSON.parse(saved)},get writes(){return writes},get busyAtConfirm(){return busyAtConfirm},get refreshes(){return refreshes},change:v=>change=v,confirm:v=>confirm=v,seed:v=>saved=JSON.stringify(v),logout:()=>logged=false,day:v=>day=v,failRead:v=>failRead=v,failWrite:v=>failWrite=v,unconfirmed:v=>unconfirmed=v};
}
test("file import confirms exact write before announcing or rendering success; equal retry is no-op",async()=>{
 const f=importFixture();const incoming={steps:[{...base,hour:8,steps:24}]};
 await f.run(incoming);assert.equal(f.busyAtConfirm,true);assert.equal(f.writes,1);assert.equal(f.refreshes,1);
 assert.equal(f.saved.steps[0].extra,true);assert.equal(f.saved.sleep,"damaged");assert.deepEqual(f.saved.entries,[{meal:"original"}]);
 assert.match(f.notices.at(-1),/merged/);assert.equal(f.ctx.lifeSaveBusy,false);
 await f.run(incoming);assert.equal(f.writes,1);assert.equal(f.refreshes,1);assert.match(f.notices.at(-1),/No changes needed/);
});
test("import cancel, stale bytes, date rollover and logout never overwrite; failed read/write cannot report success",async()=>{
 for(const mode of ["cancel","stale","date","logout","read","write","unconfirmed","size"]){
  const f=importFixture(),incoming={steps:[{...base,hour:8,steps:24}]};
  if(mode==="cancel")f.confirm(false);
  if(mode==="stale")f.change(()=>f.seed({...f.saved,entries:[{meal:"edited"}]}));
  if(mode==="date")f.change(()=>f.day("2027-01-02"));
  if(mode==="logout")f.change(()=>f.logout());
  if(mode==="read")f.failRead(true);
  if(mode==="write")f.failWrite(true);
  if(mode==="unconfirmed")f.unconfirmed(true);
  await f.run(incoming,mode==="size"?33*1024*1024:500);
  assert.equal(f.writes,["write","unconfirmed"].includes(mode)?1:0,mode);
  assert.equal(f.saved.steps.length,1,mode);assert.equal(f.refreshes,0,mode);assert.equal(f.ctx.lifeSaveBusy,false,mode);
  assert.ok(!f.notices.some(n=>/history merged/.test(n)),mode);
 }
});

test("preview separates all five metrics, ranges, equal-time conflicts, older and identical records",()=>{
 const old="2026-12-30",v=(metric,date,time,value,observedAt)=>({source:"ute-watch",metric,date,time,value,observedAt});
 const d={source:"ute-watch",date:base.date,deep:30,light:100,awake:2,rem:25,observedAt:100};
 const w={source:"ute-watch",start:base.date+"T07:30:00",mode:3,spanSeconds:200,durationSeconds:null,steps:0,kcal:10,distanceMeters:0,jumps:15,avgHr:null,minHr:null,maxHr:null,observedAt:100};
 const existing={steps:[{...base,extension:true},{...base,hour:8},{...base,hour:9,observedAt:200}],vitals:[v("heart",base.date,"09:00",80,100),v("oxygen",base.date,"09:00",98,100)],sleep:[d],watchSports:[w],entries:[{secret:"not merged"}]};
 const incoming={steps:[{...base,extension:"ignored"},{...base,hour:8,steps:999},{...base,hour:9,steps:30},{...base,date:old,hour:10}],vitals:[v("heart",base.date,"09:00",81,101),v("oxygen",base.date,"09:00",97,100)],sleep:[{...d,deep:40}],watchSports:[{...w,jumps:16}]};
 const r=execute("watchTransferMerge(existing,incoming)",{existing,incoming});
 assert.deepEqual(r.summary,{added:1,newer:1,kept:6});
 assert.deepEqual(r.preview.map(x=>x.id),["steps","heart","oxygen","sleep","sports"]);
 assert.deepEqual(r.preview[0],{id:"steps",first:old,last:base.date,added:1,newer:0,identical:1,older:1,conflict:1});
 assert.equal(r.preview[1].newer,1);assert.equal(r.preview[2].conflict,1);assert.equal(r.preview[3].conflict,1);assert.equal(r.preview[4].conflict,1);
 assert.equal(r.data.steps.find(x=>x.hour===8).steps,100);assert.equal(r.data.sleep[0].deep,30);assert.equal(r.data.watchSports[0].jumps,15);assert.equal(r.data.vitals.find(x=>x.metric==="oxygen").value,98);assert.equal(r.data.vitals.find(x=>x.metric==="heart").value,81);assert.deepEqual(r.data.entries,existing.entries);
 const text=vm.runInContext("watchTransferReviewText(watchTransferMerge(existing,incoming))",ctx);
 assert.match(text,/Steps · 2026-12-30 to 2027-01-01/);assert.match(text,/1 identical kept · 1 older kept · 1 same-time conflict kept locally/);assert.doesNotMatch(text,/999|secret|extension/);
});
test("empty backup and conflict-only / duplicate-only preview never ask confirmation or write; mixed preview confirms once",async()=>{
 const f=importFixture();await f.run({});assert.equal(f.confirmations.length,0);assert.equal(f.writes,0);assert.match(f.notices.at(-1),/No watch history records/);
 await f.run({steps:[{...base,steps:999}]});assert.equal(f.confirmations.length,0);assert.equal(f.writes,0);assert.match(f.dialogs.at(-1).body,/1 same-time conflict kept locally/);assert.match(f.notices.at(-1),/same-time conflict/);assert.equal(f.saved.steps[0].steps,100);
 await f.run({steps:[base]});assert.equal(f.confirmations.length,0);assert.equal(f.writes,0);assert.match(f.dialogs.at(-1).body,/1 identical kept/);
 await f.run({steps:[{...base,steps:999},{...base,hour:8,steps:20}]});assert.equal(f.confirmations.length,1);assert.equal(f.confirmations[0].multiline,true);assert.match(f.confirmations[0].message,/1 new · 1 same-time conflict kept locally/);assert.equal(f.writes,1);assert.equal(f.saved.steps[0].steps,100);assert.match(f.notices.at(-1),/same-time conflict/);
});
