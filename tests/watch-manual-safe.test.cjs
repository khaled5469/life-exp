const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const health=["health","wearable","watch-transfer"].map(name=>fs.readFileSync(path.join(__dirname,"../assets",name+".js"),"utf8")).join("\n");
const date="2027-01-02",token="01234567-89ab-cdef-0123-456789abcdef",base={source:"ute-watch",date,observedAt:1000};
const step=(hour,steps,at=1000)=>({...base,hour,steps,observedAt:at});
const vital=(metric,time,value,at=1000)=>({...base,metric,time,value,observedAt:at});
const fixture=()=>{
 let logged=true,allow=true,change=null,failRead=false,failWrite=false,unconfirmed=false,writes=0,clears=[],acks=[],messages=[],pending={};
 let data={entries:[{legacy:true}],target:"legacy",unknown:{keep:1},steps:[{...step(7,100),extra:"keep"}],vitals:[vital("heart","08:00",80),vital("oxygen","08:00",98)]};
 const steps={token,records:[step(7,120,2000),step(8,0,2000)]},heart={token,metric:"heart",records:[vital("heart","08:00",82,2000)]};
 const bridge={getStepPreview:()=>JSON.stringify(steps),getVitalPreview:()=>JSON.stringify(heart),clearStepPreview:t=>{clears.push(["steps",t]);return true},clearVitalPreview:(m,t)=>{clears.push([m,t]);return true},getAutoWatchRecords:t=>pending[t]||"",acknowledgeAutoWatchRecords:t=>{acks.push(t);return true}};
 const ctx=vm.createContext({window:{LifeExpAndroid:bridge,localStorage:{getItem(){if(failRead)throw Error("read failed");return JSON.stringify(data)}}},document:{hidden:false},KEY_LOGIN:"login",lifeDateToday:()=>date,storageGet:key=>key==="login"?(logged?"true":null):JSON.stringify(data),storageSet:(k,v)=>{writes++;if(failWrite)return false;if(!unconfirmed)data=JSON.parse(v);return true},lifeToast:s=>messages.push(s),lifeSaveBusy:false,lifeConfirm:async()=>{assert.equal(ctx.lifeSaveBusy,true);if(change)change();return allow},healthTab:"watch",setHealthTab(){},plannerDateText:d=>d});
 vm.runInContext(health,ctx);vm.runInContext("const NativeDate=Date;let testClock=new NativeDate(2027,0,2,15,0,0).getTime();Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[testClock]))}static now(){return testClock}}",ctx);ctx.renderHealthDiary=()=>{};
 return {ctx,bridge,steps,heart,clears,acks,pending,messages,run:code=>vm.runInContext(code,ctx),get data(){return data},get writes(){return writes},seed:v=>data=v,allow:v=>allow=v,change:v=>change=v,logout:()=>logged=false,failRead:v=>failRead=v,failWrite:v=>failWrite=v,unconfirmed:v=>unconfirmed=v};
};
test("manual step and vital reviews preserve every unrelated field and save only checked records",async()=>{
 const f=fixture(),raw=JSON.parse(JSON.stringify(f.data));
 await f.run("reviewHealthSteps()");assert.equal(f.writes,1);assert.deepEqual(f.clears,[["steps",token]]);
 assert.deepEqual(f.data.entries,raw.entries);assert.equal(f.data.target,raw.target);assert.deepEqual(f.data.unknown,raw.unknown);assert.deepEqual(f.data.vitals,raw.vitals);
 assert.deepEqual(f.data.steps.map(r=>r.steps),[120,0]);
 await f.run('reviewHealthVitals("heart")');assert.equal(f.writes,2);assert.equal(f.data.vitals.find(r=>r.metric==="heart").value,82);assert.equal(f.data.vitals.find(r=>r.metric==="oxygen").value,98);
 f.heart.records[0].value=99;await f.run('reviewHealthVitals("heart")');assert.equal(f.writes,2);assert.equal(f.data.vitals[0].value,82);
 assert.equal(f.ctx.lifeSaveBusy,false);
});
test("same-token changed payload, cancellation, logout and auto sync during manual review are guarded",async()=>{
 const f=fixture();f.pending.steps=JSON.stringify({token,records:[step(9,999)]});
 f.change(()=>{assert.equal(f.run("autoWatchTick()"),false);f.steps.records[0].steps=555});await f.run("reviewHealthSteps()");
 assert.equal(f.writes,0);assert.equal(f.clears.length,0);assert.equal(f.acks.length,0);
 f.change(null);f.allow(false);await f.run("reviewHealthSteps()");assert.equal(f.writes,0);
 f.allow(true);f.change(()=>f.logout());await f.run("reviewHealthSteps()");assert.equal(f.writes,0);assert.equal(f.clears.length,0);assert.equal(f.ctx.lifeSaveBusy,false);
});
test("corrupt affected history, failed raw read or unconfirmed write never clears manual native preview",async()=>{
 const f=fixture();f.seed({steps:[step(7,100),{...step(8,1),hour:30}]});
 await f.run("reviewHealthSteps()");assert.equal(f.writes,0);assert.equal(f.clears.length,0);assert.equal(f.data.steps.length,2);
 f.seed({steps:[step(7,100)]});f.failRead(true);await f.run("reviewHealthSteps()");assert.equal(f.writes,0);assert.equal(f.clears.length,0);
 f.failRead(false);f.unconfirmed(true);await f.run("reviewHealthSteps()");assert.equal(f.writes,1);assert.equal(f.clears.length,0);assert.equal(f.data.steps[0].steps,100);
});
test("manual deletion preserves other metrics and refuses newly changed target rows",async()=>{
 const f=fixture();
 f.change(()=>f.seed({...f.data,vitals:[...f.data.vitals,vital("heart","09:00",90)]}));
 await f.run('removeHealthVitalsDay("heart")');assert.equal(f.writes,0);assert.equal(f.data.vitals.length,3);
 f.change(()=>f.seed({...f.data,unknown:{newValue:1}}));
 await f.run('removeHealthVitalsDay("heart")');assert.equal(f.writes,1);assert.deepEqual(f.data.vitals.map(r=>r.metric),["oxygen"]);assert.deepEqual(f.data.unknown,{newValue:1});
 assert.equal(f.data.steps[0].extra,"keep");
});
test("valid over-limit history may be explicitly trimmed but corrupt target is never deleted",async()=>{
 const f=fixture();f.seed({...f.data,steps:[step(7,100),step(8,200)]});
 f.run("WATCH_HISTORY_LIMITS.steps=1");await f.run("removeHealthStepsDay()");assert.equal(f.writes,1);assert.equal(f.data.steps.length,0);
 f.seed({...f.data,steps:[{...step(7,100),hour:99}]});await f.run("removeHealthStepsDay()");assert.equal(f.writes,1);assert.equal(f.data.steps.length,1);
});

test("explicit removal leaves hidden future rows untouched even when time advances during confirmation",async()=>{
 const f=fixture();f.seed({...f.data,steps:[step(7,100),step(16,200)],vitals:[vital("heart","08:00",80),vital("heart","15:01",90),vital("oxygen","08:00",98)]});
 f.change(()=>f.run("testClock=new NativeDate(2027,0,2,16,0,0).getTime()"));
 await f.run("removeHealthStepsDay()");assert.equal(f.writes,1);assert.deepEqual(f.data.steps.map(r=>r.hour),[16]);
 f.run("testClock=new NativeDate(2027,0,2,15,0,0).getTime()");f.change(()=>f.run("testClock=new NativeDate(2027,0,2,15,2,0).getTime()"));
 await f.run('removeHealthVitalsDay("heart")');assert.equal(f.writes,2);assert.deepEqual(f.data.vitals.map(r=>r.time),["15:01","08:00"]);
});
test("clock rollback during confirmation never removes a newly hidden reading",async()=>{
 const f=fixture();f.seed({...f.data,steps:[step(7,100),step(14,200)]});f.change(()=>f.run("testClock=new NativeDate(2027,0,2,13,0,0).getTime()"));
 await f.run("removeHealthStepsDay()");assert.equal(f.writes,0);assert.equal(f.data.steps.length,2);assert.match(f.messages.at(-1),/Clock changed/);
});
