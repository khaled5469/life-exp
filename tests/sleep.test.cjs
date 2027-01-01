const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const row=(date,observedAt=100)=>({source:"ute-watch",date,deep:30,light:180,awake:10,rem:50,observedAt});
function fixture(){
 const a=row("2026-12-30"),b=row("2027-01-01"),token="11111111-1111-1111-1111-111111111111";
 let payload={token,records:[a,b]},diary={sleep:[],vitals:[1],entries:[2]},logged=true,saves=0,allow=true,change=null;
 const ctx=vm.createContext({KEY_LOGIN:"login",HEALTH_DIARY_KEY:"diary",lifeSaveBusy:false,storageGet:()=>logged?"true":"false",lifeDateToday:()=>"2027-01-01",window:{localStorage:{getItem:()=>JSON.stringify(diary)},LifeExpAndroid:{getSleepPreview:()=>JSON.stringify(payload),clearSleepDay:(t,date)=>{if(t===payload.token)payload.records=payload.records.filter(r=>r.date!==date);return true}}},healthDiaryLoad:()=>JSON.parse(JSON.stringify(diary)),healthDiarySave:v=>{diary=JSON.parse(JSON.stringify(v));saves++;return true},lifeConfirm:async()=>{if(change)change();return allow},lifeToast:()=>{},renderHealthDiary:()=>{},setHealthTab:()=>{},healthDiaryDay:b.date});
 vm.runInContext(section("function lifeValidDate(","function healthDiaryLoad(")+section("/* Wearable integration:","function watchCardModel("),ctx);
 return {ctx,a,b,token,payload,get diary(){return diary},get saves(){return saves},set allow(v){allow=v},set change(v){change=v},set logged(v){logged=v},run:(code)=>vm.runInContext(code,ctx)};
}
test("sleep nights deduplicate by date; malformed or awake-only nights are rejected",()=>{
 const f=fixture();f.ctx.rows=[f.a,{...f.a,deep:50,observedAt:200},{...f.a,deep:999,observedAt:50},f.b,{...f.b,date:"2027-02-30"},{...f.b,date:"2026-12-29",deep:0,light:0,rem:0}];
 const result=JSON.parse(JSON.stringify(f.run("healthSleepMerge([],rows)")));
 assert.equal(result.length,2);assert.equal(result[0].deep,50);assert.equal(result[1].date,f.b.date);
});
test("local sleep confirmation saves just the selected night and preserves every other health record",async()=>{
 const f=fixture();f.allow=false;await f.run('reviewHealthSleep("2026-12-30")');assert.equal(f.saves,0);
 f.allow=true;await f.run('reviewHealthSleep("2026-12-30")');assert.equal(f.diary.sleep.length,1);assert.equal(f.diary.sleep[0].date,f.a.date);assert.deepEqual(f.diary.vitals,[1]);assert.deepEqual(f.diary.entries,[2]);assert.equal(f.payload.records.length,1);
 await f.run('reviewHealthSleep("2027-01-01")');assert.equal(f.diary.sleep.length,2);
 await f.run("removeHealthSleepDay()");assert.equal(f.diary.sleep.length,1);assert.equal(f.diary.sleep[0].date,f.a.date);
});
test("changed token, logout, future or duplicate preview cannot save",async()=>{
 const f=fixture();f.change=()=>f.payload.token="22222222-2222-2222-2222-222222222222";await f.run('reviewHealthSleep("2026-12-30")');assert.equal(f.saves,0);
 f.change=()=>{f.logged=false};await f.run('reviewHealthSleep("2026-12-30")');assert.equal(f.saves,0);
 f.logged=true;f.payload.records.push({...f.b,date:"2027-01-02"});assert.equal(f.run("healthSleepPreview()"),null);
 f.payload.records.pop();f.payload.records.push(f.b);assert.equal(f.run("healthSleepPreview()"),null);
});
