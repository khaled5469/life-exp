const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const day="2027-01-02",step={source:"ute-watch",date:day,hour:7,steps:5150,observedAt:123456,extra:"private-extension"},vital={source:"ute-watch",date:day,metric:"heart",time:"09:00",value:77,observedAt:123456};
function fixture(){
 let raw=JSON.stringify({steps:[step],vitals:[vital],sleep:"damaged fixture",watchSports:[],entries:[{food:"private meal"}],unknown:{keep:true}}),logged=true,today=day,fail=false,confirm=true,change=null,writes=0,downloads=[],messages=[];
 const localStorage={getItem(){if(fail)throw Error("read failed");return raw}};
 const ctx=vm.createContext({window:{localStorage},localStorage,KEY_LOGIN:"login",lifeDateToday:()=>today,storageGet:k=>k==="login"?(logged?"true":null):raw,storageSet:()=>{writes++;return true},lifeSaveBusy:false,LIFE_SAVE_MAX_BYTES:128*1024*1024,Blob,lifeToast:s=>messages.push(s),lifeConfirm:async()=>{assert.equal(ctx.lifeSaveBusy,true);if(change)change();return confirm},lifeDownloadBlob:async(file,name)=>{downloads.push({name,payload:JSON.parse(await file.text())});return "browser"}});
 vm.runInContext(source,ctx);
 return {ctx,downloads,messages,get raw(){return raw},get writes(){return writes},run:v=>vm.runInContext(v,ctx),seed:v=>raw=JSON.stringify(v),seedRaw:v=>raw=v,confirm:v=>confirm=v,change:v=>change=v,logout:()=>logged=false,day:v=>today=v,fail:v=>fail=v};
}
test("storage review distinguishes verified, empty, damaged, over-limit and unreadable",()=>{
 const f=fixture(),s=()=>f.run("watchIntegritySnapshot()");
 assert.equal(s().fields.steps.status,"verified");assert.equal(s().fields.steps.count,1);assert.equal(s().fields.vitals.count,1);
 assert.equal(s().fields.sleep.status,"damaged");assert.equal(s().fields.sleep.count,null);assert.equal(s().fields.watchSports.status,"empty");
 f.run("WATCH_HISTORY_LIMITS.steps=1");f.seed({steps:[step,{...step,hour:8}]});assert.equal(s().fields.steps.status,"over-limit");assert.equal(s().fields.steps.count,2);
 f.seed({steps:[step,{...step,hour:99}]});assert.equal(s().fields.steps.status,"damaged");assert.equal(s().fields.steps.count,null);
 f.seedRaw("{bad");assert.equal(s().status,"unreadable");assert.equal(s().raw,"{bad");
 f.seedRaw(null);assert.equal(s().status,"absent");assert.equal(s().fields.steps.status,"empty");
 f.fail(true);assert.equal(s().status,"read-failed");assert.equal(s().raw,null);assert.equal(f.writes,0);
});
test("counts-only report never includes raw watch readings, dates, extensions or unrelated diary records",()=>{
 const f=fixture(),report=f.run("watchIntegrityReport(watchIntegritySnapshot())");
 assert.match(report,/Steps: verified · count 1/);assert.match(report,/Heart rate \+ blood oxygen: verified · count 1/);
 assert.match(report,/Sleep: damaged · count unknown/);assert.match(report,/Workout sessions: empty · count 0/);
 assert.doesNotMatch(report,/5150|2027-01-02|123456|77|private-extension|private meal|damaged fixture/);
 f.fail(true);assert.match(f.run("watchIntegrityReport(watchIntegritySnapshot())"),/Health storage: read-failed/);
});
test("verified subset includes only whole valid non-empty fields, never silently repairs damaged or over-limit source",async()=>{
 const f=fixture(),prior=f.raw;await f.run("exportVerifiedWatchSubset()");
 assert.equal(f.downloads.length,1);assert.equal(f.writes,0);assert.equal(f.raw,prior);
 const p=f.downloads[0].payload;assert.equal(p.format,"life-exp-watch-history");assert.deepEqual(Object.keys(p.data),["steps","vitals"]);assert.equal(p.data.steps[0].steps,5150);assert.equal(p.data.steps[0].extra,undefined);assert.equal(p.data.entries,undefined);
 f.ctx.p=p;assert.equal(f.run("watchTransferParse(p).steps.length"),1);
 f.run("WATCH_HISTORY_LIMITS.steps=1");f.seed({steps:[step,{...step,hour:8}],vitals:[vital,{...vital,value:80}],sleep:[],watchSports:[]});
 await f.run("exportVerifiedWatchSubset()");assert.equal(f.downloads.length,1);assert.equal(f.writes,0);
});
test("private recovery file preserves exact original including malformed JSON and is not importable",async()=>{
 const f=fixture();f.seedRaw(' { broken raw diary  \n ');
 const prior=f.raw;await f.run("exportHealthRecoveryCopy()");assert.equal(f.downloads.length,1);assert.equal(f.raw,prior);assert.equal(f.writes,0);
 const p=f.downloads[0].payload;assert.equal(p.format,"life-exp-health-recovery");assert.equal(p.rawDiary,prior);f.ctx.p=p;assert.throws(()=>f.run("watchTransferParse(p)"),/Unsupported/);
});
test("both recovery exports are explicitly confirmed and reject stale changes, logout, date change, failed read or busy state",async()=>{
 for(const fn of ["exportVerifiedWatchSubset()","exportHealthRecoveryCopy()"])for(const mode of ["cancel","changed","logout","date","read","busy"]){
  const f=fixture(),prior=f.raw;
  if(mode==="cancel")f.confirm(false);
  if(mode==="changed")f.change(()=>f.seed({steps:[{...step,steps:500}]}));
  if(mode==="logout")f.change(()=>f.logout());
  if(mode==="date")f.change(()=>f.day("2027-01-03"));
  if(mode==="read")f.fail(true);
  if(mode==="busy")f.ctx.lifeSaveBusy=true;
  await f.run(fn);assert.equal(f.downloads.length,0,fn+mode);assert.equal(f.writes,0,fn+mode);if(mode!=="changed")assert.equal(f.raw,prior);
 }
});
