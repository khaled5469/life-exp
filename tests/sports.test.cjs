const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource(),section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
const row=(start,mode=3,observedAt=100)=>({source:"ute-watch",start,mode,spanSeconds:null,durationSeconds:null,steps:0,kcal:100,distanceMeters:0,jumps:mode===3?120:null,avgHr:85,minHr:70,maxHr:110,observedAt});
function fixture(){
 const a=row("2026-12-30T09:10:00"),b=row("2027-01-01T08:00:00",5),token="11111111-1111-1111-1111-111111111111";
 let payload={token,records:[a,b]},diary={watchSports:[],workouts:[{id:"manual"}],entries:[2],steps:[3]},logged=true,saves=0,allow=true,change=null;
 const ctx=vm.createContext({KEY_LOGIN:"login",HEALTH_DIARY_KEY:"diary",lifeSaveBusy:false,storageGet:()=>logged?"true":"false",lifeDateToday:()=>"2027-01-01",window:{localStorage:{getItem:()=>JSON.stringify(diary)},LifeExpAndroid:{getSportsPreview:()=>JSON.stringify(payload),clearSportsSession:(t,key)=>{if(t===payload.token)payload.records=payload.records.filter(r=>r.start+"|"+r.mode!==key);return true}}},healthDiaryLoad:()=>JSON.parse(JSON.stringify(diary)),healthDiarySave:v=>{diary=JSON.parse(JSON.stringify(v));saves++;return true},lifeConfirm:async()=>{if(change)change();return allow},lifeToast:()=>{},renderHealthDiary:()=>{},setHealthTab:()=>{},healthDiaryDay:"2027-01-01"});
 vm.runInContext(section("function lifeValidDate(","function healthDiaryLoad(")+section("/* Wearable integration:","function watchCardModel("),ctx);
 return {ctx,a,b,payload,get diary(){return diary},get saves(){return saves},set allow(v){allow=v},set change(v){change=v},set logged(v){logged=v},run:(code)=>vm.runInContext(code,ctx)};
}
test("watch sessions merge by start and mode; optional duration never invented",()=>{
 const f=fixture();f.ctx.rows=[f.a,{...f.a,kcal:120,observedAt:200},{...f.a,kcal:999,observedAt:50},f.b,{...f.a,mode:254,jumps:null},{...f.a,start:"2027-02-30T09:00:00"},{...f.b,start:"2027-01-01T09:00:00",minHr:99},{...f.b,durationSeconds:60}];
 const a=JSON.parse(JSON.stringify(f.run("healthSportsMerge([],rows)")));
 assert.equal(a.length,3);assert.equal(a.find(v=>v.mode===3).kcal,120);assert.equal(a[0].durationSeconds,null);
 assert.equal(f.run('healthSportsName(3)'),"Jump rope");assert.equal(f.run('healthSportsName(5)'),"Badminton");assert.equal(f.run('healthSportsName(254)'),"Watch activity 254");
});
test("selected workout save requires confirmation, preserves other health records and consumes only session",async()=>{
 const f=fixture(),key=f.a.start+"|"+f.a.mode;f.ctx.key=key;f.allow=false;await f.run("reviewHealthSports(key)");assert.equal(f.saves,0);
 f.allow=true;await f.run("reviewHealthSports(key)");assert.equal(f.saves,1);assert.equal(f.diary.watchSports.length,1);assert.equal(f.payload.records.length,1);assert.deepEqual(f.diary.workouts,[{id:"manual"}]);assert.deepEqual(f.diary.steps,[3]);
 f.ctx.key2=f.b.start+"|"+f.b.mode;await f.run("reviewHealthSports(key2)");assert.equal(f.diary.watchSports.length,2);
 await f.run("removeHealthSports(key)");assert.equal(f.diary.watchSports.length,1);assert.equal(f.diary.watchSports[0].mode,5);
});
test("preview token change or logout blocks save; future and duplicate preview rejected",async()=>{
 const f=fixture();f.ctx.key=f.a.start+"|"+f.a.mode;f.change=()=>f.payload.token="22222222-2222-2222-2222-222222222222";await f.run("reviewHealthSports(key)");assert.equal(f.saves,0);
 f.change=()=>{f.logged=false};await f.run("reviewHealthSports(key)");assert.equal(f.saves,0);
 f.logged=true;f.payload.records.push({...f.b,start:"2027-01-02T09:00:00"});assert.equal(f.run("healthSportsPreview()"),null);
 f.payload.records.pop();f.payload.records.push(f.b);assert.equal(f.run("healthSportsPreview()"),null);
});
