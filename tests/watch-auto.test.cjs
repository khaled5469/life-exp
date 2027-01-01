const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const health=fs.readFileSync(path.join(__dirname,"../assets/health.js"),"utf8");
const date="2027-01-01",token="01234567-89ab-cdef-0123-456789abcdef",base={source:"ute-watch",date,observedAt:1000};
const step=(hour,steps,at=1000)=>({...base,hour,steps,observedAt:at});
const payload=records=>JSON.stringify({token,records});
function fixture(){
 let login=true,hidden=false,busy=false,fail=false,restores=0,writes=0,acks=[],pending={},saved={target:1500,entries:[{id:"meal",date,food:"Fixture",kcal:200}],steps:[step(7,100)],vitals:[],sleep:[],watchSports:[]};
 const bridge={restoreWatchConnection(){restores++},getAutoWatchRecords(type){return pending[type]||""},acknowledgeAutoWatchRecords(type,t){assert.equal(t,token);acks.push(type);delete pending[type];return true}};
 const ctx=vm.createContext({window:{LifeExpAndroid:bridge},document:{get hidden(){return hidden}},lifeDateToday:()=>date,KEY_LOGIN:"login",storageGet:key=>key==="login"?(login?"true":null):JSON.stringify(saved),storageSet:(key,value)=>{writes++;if(fail)return false;saved=JSON.parse(value);return true},lifeToast(){},get lifeSaveBusy(){return busy}});
 vm.runInContext(health,ctx);
 return {ctx,pending,acks,run:()=>vm.runInContext("autoWatchTick()",ctx),get saved(){return saved},get restores(){return restores},get writes(){return writes},fail:v=>fail=v,login:v=>login=v,hidden:v=>hidden=v,busy:v=>busy=v};
}
test("automatic watch inbox saves each supported record once without altering unrelated diary data",()=>{
 const f=fixture();
 f.pending.steps=payload([step(7,120,2000),step(8,200,2000)]);
 f.pending.heart=payload([{...base,metric:"heart",time:"08:00",value:75}]);
 f.pending.oxygen=payload([{...base,metric:"oxygen",time:"08:00",value:98}]);
 f.pending.sleep=payload([{...base,deep:60,light:240,awake:10,rem:40}]);
 f.pending.sports=payload([{source:"ute-watch",start:date+"T08:00:00",mode:3,spanSeconds:null,durationSeconds:null,steps:0,kcal:20,distanceMeters:0,jumps:100,avgHr:null,minHr:null,maxHr:null,observedAt:1000}]);
 assert.equal(f.run(),true);assert.deepEqual(f.acks,["steps","heart","oxygen","sleep","sports"]);
 assert.equal(f.saved.steps.reduce((s,r)=>s+r.steps,0),320);assert.equal(f.saved.vitals.length,2);assert.equal(f.saved.sleep.length,1);assert.equal(f.saved.watchSports.length,1);assert.equal(f.saved.entries[0].food,"Fixture");
 assert.equal(f.writes,1);assert.equal(f.restores,1);
 f.pending.steps=payload([step(7,120,2000),step(8,200,2000)]);assert.equal(f.run(),true);assert.equal(f.saved.steps.length,2);assert.equal(f.saved.steps.reduce((s,r)=>s+r.steps,0),320);
 assert.equal(f.restores,1);
});
test("login, visibility, and backup operations block background diary changes",()=>{
 const f=fixture();f.pending.steps=payload([step(9,500)]);
 f.login(false);assert.equal(f.run(),false);f.login(true);f.hidden(true);assert.equal(f.run(),false);f.hidden(false);f.busy(true);assert.equal(f.run(),false);assert.equal(f.restores,0);assert.equal(f.writes,0);assert.equal(f.acks.length,0);
 f.busy(false);assert.equal(f.run(),true);
});
test("invalid, duplicate, future or wrong-metric pending rows are not consumed",()=>{
 const f=fixture();f.pending.steps=payload([step(8,5),step(8,10)]);f.pending.heart=payload([{...base,metric:"oxygen",time:"08:00",value:98}]);
 f.pending.sleep=payload([{...base,date:"2027-01-02",deep:30,light:100,rem:30,awake:0}]);
 assert.equal(f.run(),false);assert.equal(f.writes,0);assert.equal(f.acks.length,0);
});
test("storage failure retains pending records and does not acknowledge",()=>{
 const f=fixture();f.pending.steps=payload([step(9,1000)]);f.fail(true);
 assert.equal(f.run(),false);assert.equal(f.writes,1);assert.equal(f.acks.length,0);assert.ok(f.pending.steps);assert.equal(f.saved.steps.length,1);
});
test("native auto cycle allows only supported read routes and has no pairing or settings operation",()=>{
 const src=fs.readFileSync(path.join(__dirname,"../android/src/com/aesterisk/lifeexp/WatchAutoSync.java"),"utf8");
 assert.match(src,/IDS=\{"battery","firmware","steps","heart","oxygen","sleep","sports"\}/);
 assert.match(src,/INTERVAL_MS=10\*60\*1000L/);
 assert.match(src,/LegacyStepProbe.request\(\)/);assert.match(src,/UteReadProbe.plan\(id,first,second\)/);
 assert.match(src,/probe\.vital==null/);assert.match(src,/probe\.sleep==null/);assert.match(src,/probe\.sports==null/);
 assert.match(src,/phase==6&&writeAck/);assert.match(src,/client|g==link/);assert.doesNotMatch(src,/createBond|removeBond|setPin|setPairingConfirmation/);
});
