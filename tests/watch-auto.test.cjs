const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const health=fs.readFileSync(path.join(__dirname,"../assets/health.js"),"utf8")+"\n"+fs.readFileSync(path.join(__dirname,"../assets/wearable.js"),"utf8");
const date="2027-01-01",token="01234567-89ab-cdef-0123-456789abcdef",base={source:"ute-watch",date,observedAt:1000};
const step=(hour,steps,at=1000)=>({...base,hour,steps,observedAt:at});
const payload=records=>JSON.stringify({token,records});
function fixture(){
 let login=true,hidden=false,busy=false,fail=false,readFail=false,unconfirmed=false,restores=0,writes=0,acks=[],pending={},saved={target:1500,entries:[{id:"meal",date,food:"Fixture",kcal:200}],steps:[step(7,100)],vitals:[],sleep:[],watchSports:[]};
 const bridge={restoreWatchConnection(){restores++},getAutoWatchRecords(type){return pending[type]||""},acknowledgeAutoWatchRecords(type,t){assert.equal(t,token);acks.push(type);delete pending[type];return true}};
 const ctx=vm.createContext({window:{LifeExpAndroid:bridge,localStorage:{getItem(){if(readFail)throw Error("read failed");return JSON.stringify(saved)}}},document:{get hidden(){return hidden}},lifeDateToday:()=>date,KEY_LOGIN:"login",storageGet:key=>key==="login"?(login?"true":null):JSON.stringify(saved),storageSet:(key,value)=>{writes++;if(fail)return false;if(!unconfirmed)saved=JSON.parse(value);return true},lifeToast(){},get lifeSaveBusy(){return busy}});
 vm.runInContext(health,ctx);
 return {ctx,pending,acks,run:()=>vm.runInContext("autoWatchTick()",ctx),get saved(){return saved},get restores(){return restores},get writes(){return writes},fail:v=>fail=v,login:v=>login=v,hidden:v=>hidden=v,busy:v=>busy=v,readFail:v=>readFail=v,unconfirmed:v=>unconfirmed=v,seed:v=>saved=v};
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

test("remembered watch queue is private, generation scoped, and invalidated synchronously on disconnect",()=>{
 const folder=path.join(__dirname,"../android/src/com/aesterisk/lifeexp");
 const service=fs.readFileSync(path.join(folder,"WatchLinkService.java"),"utf8"),main=fs.readFileSync(path.join(folder,"MainActivity.java"),"utf8");
 const manifest=fs.readFileSync(path.join(__dirname,"../android/AndroidManifest.xml"),"utf8");
 const spool=fs.readFileSync(path.join(folder,"WatchAutoSpool.java"),"utf8"),inbox=fs.readFileSync(path.join(folder,"WatchAutoInbox.java"),"utf8");
 assert.match(service,/getNoBackupFilesDir\(\)/);assert.match(manifest,/android:allowBackup="false"/);
 assert.match(service,/generation.equals\(preferences.getString\("generation",""\)\)/);
 assert.match(service,/clear\(\).commit\(\);\s*WatchAutoInbox.disable\(spoolDirectory\(context\)\)/);
 assert.match(main,/disconnectWatch\(\)\{[\s\S]{0,400}forgetSelection\(MainActivity.this\)/);
 assert.match(spool,/StandardCopyOption.ATOMIC_MOVE/);assert.match(spool,/owner.equals\(body.optString\("owner",""\)\)/);
 assert.match(inbox,/spool.write\(type,p.token,p.rows\)[\s\S]{0,220}batches.put\(type,p\)/);
 assert.match(inbox,/spool.delete\(type\)[\s\S]{0,50}batches.remove\(type\)/);
});


test("Sync now requires a connected idle opted-in watch and no local save operation",()=>{
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;let requested=0,state="waiting",active=true,link="connected";
 bridge.getAutoWatchStatus=()=>JSON.stringify({enabled:true,state});
 bridge.getPersistentWatchStatus=()=>JSON.stringify({active,state:link});
 bridge.requestAutoWatchSync=()=>requested++;
 f.ctx.document.getElementById=()=>null;
 const can=()=>vm.runInContext("canSyncWatchNow()",f.ctx);
 const run=()=>vm.runInContext("syncWatchNow()",f.ctx);
 assert.equal(can(),true);state="syncing";run();assert.equal(requested,0);
 state="waiting";link="paused";assert.equal(can(),false);link="connected";
 f.busy(true);assert.equal(can(),false);f.busy(false);
 f.login(false);assert.equal(can(),false);f.login(true);f.hidden(true);assert.equal(can(),false);f.hidden(false);
 run();run();assert.equal(requested,1);assert.equal(can(),false);
});

test("saved history evidence reflects the diary, deduplication, and acknowledgement failure",()=>{
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;
 bridge.acknowledgeAutoWatchRecords=()=>false;
 f.pending.steps=payload([step(7,200,2000),step(8,300,2000)]);
 assert.equal(f.run(),true);
 assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"saved-pending-ack");
 const summary=vm.runInContext("autoWatchStoredSummary()",f.ctx);
 assert.equal(summary.metrics.steps.count,2);assert.equal(summary.metrics.steps.latest,date+" 08:00");
 assert.equal(summary.metrics.heart.count,0);assert.ok(f.pending.steps);
 vm.runInContext("autoWatchRetryAt=0",f.ctx);
 bridge.acknowledgeAutoWatchRecords=(type)=>{delete f.pending[type];return true};
 assert.equal(f.run(),true);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"saved");
 assert.equal(vm.runInContext("autoWatchStoredSummary().metrics.steps.count",f.ctx),2);
});
test("a failed write never becomes saved evidence, and an invalid parallel payload stays partial",()=>{
 const f=fixture();f.pending.steps=payload([step(8,300)]);f.fail(true);
 assert.equal(f.run(),false);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"save-failed");
 assert.equal(vm.runInContext("autoWatchStoredSummary().metrics.steps.count",f.ctx),1);
 f.fail(false);vm.runInContext("autoWatchRetryAt=0",f.ctx);f.pending.heart="invalid";
 assert.equal(f.run(),true);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"partially-saved");assert.equal(vm.runInContext("autoWatchStoredSummary().metrics.steps.count",f.ctx),2);
});
test("shareable auto-sync report only includes whitelisted status codes and counts, never values or identifiers",()=>{
 const f=fixture();
 f.ctx.data={state:"waiting",lastCompleted:1999999999999,results:{battery:"73%",firmware:"AB281JCCV001162",heart:"77 bpm",steps:"2027-01-01 5150 steps"},outcomes:{battery:"received",firmware:"received",steps:"validated",heart:"77 bpm",sleep:"incomplete"},pending:{steps:2,heart:-1,oxygen:"88%"}};
 f.ctx.link={available:true,state:"connected",name:"PRIVATE-WATCH-ID"};
 const report=vm.runInContext("autoWatchDiagnosticText(data,link,autoWatchStoredSummary(),'saved')",f.ctx);
 assert.match(report,/Battery: received/);assert.match(report,/Steps: validated · pending 2 · stored 1/);assert.match(report,/Heart rate: unknown · pending unknown · stored 0/);
 assert.doesNotMatch(report,/73%|AB281JCCV001162|77 bpm|2027-01-01|PRIVATE-WATCH-ID|5150|1999999999999|1000|88%/);
});
test("connected-watch recognition polls only while signed in, visible and not restoring data; permission is opt-in",()=>{
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;let polls=0,enabled=0;
 bridge.refreshConnectedWatchDetection=()=>polls++;
 bridge.enableConnectedWatchDetection=()=>enabled++;
 bridge.getConnectedWatchDetection=()=>JSON.stringify({state:"detected",remembered:false,enabled:false,address:"PRIVATE"});
 f.login(false);f.run();assert.equal(polls,0);
 f.login(true);f.hidden(true);f.run();assert.equal(polls,0);
 f.hidden(false);f.busy(true);f.run();assert.equal(polls,0);
 f.busy(false);f.run();f.run();assert.equal(polls,1);assert.equal(enabled,0);
 const state=vm.runInContext("connectedWatchDetection()",f.ctx);
 assert.equal(state.state,"detected");assert.equal(state.address,undefined);
 vm.runInContext("enableConnectedWatchDetection()",f.ctx);assert.equal(enabled,1);
 f.login(false);vm.runInContext("enableConnectedWatchDetection()",f.ctx);assert.equal(enabled,1);
});
test("native auto detection uses only connected GATT devices, exact model and explicit opt-in",()=>{
 const folder=path.join(__dirname,"../android/src/com/aesterisk/lifeexp");
 const service=fs.readFileSync(path.join(folder,"WatchLinkService.java"),"utf8"),main=fs.readFileSync(path.join(folder,"MainActivity.java"),"utf8");
 const part=service.slice(service.indexOf("static synchronized String refreshDetection"),service.indexOf("static synchronized String statusJson"));
 assert.match(part,/getConnectedDevices\(BluetoothProfile.GATT\)/);
 assert.match(part,/matches.size\(\)!=1\|\|!opted/);
 assert.match(part,/getConnectionState\(d,BluetoothProfile.GATT\)!=BluetoothProfile.STATE_CONNECTED/);
 assert.doesNotMatch(part,/getBondedDevices|startScan|createBond|removeBond|BLUETOOTH_SCAN/);
 assert.match(main,/watchDetectionEpoch.incrementAndGet\(\)/);
 assert.match(main,/requestPermissions\(new String\[\]\{android.Manifest.permission.BLUETOOTH_CONNECT\}/);
});
test("radio recovery checks real adapter state, pauses retries and removes receiver",()=>{
 const service=fs.readFileSync(path.join(__dirname,"../android/src/com/aesterisk/lifeexp/WatchLinkService.java"),"utf8");
 assert.match(service,/BluetoothAdapter.ACTION_STATE_CHANGED/);
 assert.match(service,/a.isEnabled\(\)\?1:0/);assert.match(service,/handler.postDelayed\(radioFallback,30000L\)/);
 assert.match(service,/if\(!wanted\|\|paused\|\|!readyRadio\(\)\)return;\s+long delay=retry.nextDelay/);
 assert.match(service,/unregisterReceiver\(radioReceiver\)/);assert.match(service,/if\(waitingRadio\)\{waitingRadio=false;handler.removeCallbacks\(radioFallback\);retry.reset\(\);openLink\(\);\}/);
 const f=fixture();f.ctx.link={available:true,active:true,state:"bluetooth-off"};f.ctx.data={state:"retry"};
 assert.equal(vm.runInContext("persistentWatchLabel(link.state)",f.ctx),"Bluetooth off");assert.equal(vm.runInContext("canSyncWatchNow(data,link)",f.ctx),false);
});
test("auto merge preserves raw unrelated diary fields and valid original records verbatim",()=>{
 const f=fixture(),raw={entries:[{food:"Legacy row, deliberately not normalized",kcal:0}],target:"legacy",water:[{unknown:true}],unknown:{keep:42},steps:[{...step(7,100),futureExtension:"preserve"}],vitals:[{...base,metric:"heart",time:"07:00",value:70,extension:"preserve"}]};
 f.seed(JSON.parse(JSON.stringify(raw)));
 f.pending.steps=payload([step(8,220,2000)]);
 assert.equal(f.run(),true);assert.equal(f.writes,1);
 assert.deepEqual(f.saved.entries,raw.entries);assert.equal(f.saved.target,raw.target);assert.deepEqual(f.saved.water,raw.water);assert.deepEqual(f.saved.unknown,raw.unknown);assert.deepEqual(f.saved.vitals,raw.vitals);
 assert.equal(f.saved.steps[0].futureExtension,"preserve");assert.equal(f.saved.steps[1].steps,220);assert.equal(Object.hasOwn(f.saved,"sleep"),false);
});
test("malformed affected history is never rewritten and valid parallel type can still save",()=>{
 const f=fixture(),damaged=[step(7,100),{...step(8,200),hour:99}];
 f.seed({steps:damaged,entries:[{old:true}],vitals:[]});
 f.pending.steps=payload([step(9,300)]);f.pending.heart=payload([{...base,metric:"heart",time:"08:00",value:90}]);
 assert.equal(f.run(),true);assert.deepEqual(f.acks,["heart"]);assert.deepEqual(f.saved.steps,damaged);assert.ok(f.pending.steps);assert.equal(f.saved.vitals.length,1);
 assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"partially-saved");
 vm.runInContext("autoWatchRetryAt=0",f.ctx);assert.equal(f.run(),false);assert.equal(f.writes,1);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"invalid-existing");
});
test("equal or older pending observations never replace existing values or rewrite storage",()=>{
 const f=fixture();f.pending.steps=payload([step(7,999,1000)]);
 assert.equal(f.run(),true);assert.equal(f.saved.steps[0].steps,100);assert.equal(f.writes,0);assert.deepEqual(f.acks,["steps"]);
 f.pending.steps=payload([step(7,333,900)]);assert.equal(f.run(),true);assert.equal(f.writes,0);assert.equal(f.saved.steps[0].steps,100);
});
test("failed raw read and unconfirmed write retain pending snapshots; never interpret a read failure as empty",()=>{
 const f=fixture();f.pending.steps=payload([step(9,300)]);f.readFail(true);
 assert.equal(f.run(),false);assert.equal(f.writes,0);assert.equal(f.acks.length,0);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"diary-unreadable");
 f.readFail(false);f.unconfirmed(true);vm.runInContext("autoWatchRetryAt=0",f.ctx);
 assert.equal(f.run(),false);assert.equal(f.writes,1);assert.equal(f.acks.length,0);assert.ok(f.pending.steps);
 assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"save-failed");
});
test("automatic history respects the same portable step limit without consuming excess snapshots",()=>{
 const f=fixture();vm.runInContext("WATCH_HISTORY_LIMITS.steps=1",f.ctx);
 f.pending.steps=payload([step(8,123)]);
 assert.equal(f.run(),false);assert.equal(f.writes,0);assert.equal(f.acks.length,0);assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"storage-limit");
});
test("stored diagnostics show unknown for corrupt or unverified counts instead of zero; read errors not cached as empty",()=>{
 const f=fixture();f.seed({steps:[step(7,100),{...step(8,200),hour:99}],vitals:[{...base,metric:"heart",time:"08:00",value:80}]});
 const summary=()=>vm.runInContext("autoWatchStoredSummary()",f.ctx);
 assert.equal(summary().metrics.steps.count,null);assert.equal(summary().metrics.steps.invalid,true);assert.equal(summary().metrics.heart.count,1);
 f.readFail(true);assert.equal(summary().readable,false);f.readFail(false);assert.equal(summary().metrics.heart.count,1);
 const report=vm.runInContext("autoWatchDiagnosticText({}, {}, autoWatchStoredSummary(), 'invalid-existing')",f.ctx);
 assert.match(report,/Steps: unknown · pending unknown · stored unknown/);assert.match(report,/Last local save attempt this session: invalid-existing/);
});

test("per-type auto-save evidence separates exact added/refreshed/kept counts and ack retries",()=>{
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;
 const evidence=type=>JSON.parse(JSON.stringify(vm.runInContext("autoWatchLocalEvidence("+JSON.stringify(type)+")",f.ctx)));
 assert.deepEqual(evidence("steps"),{status:"not-attempted",counts:null});
 f.pending.steps=payload([step(7,120,2000),step(8,0,2000)]);
 f.pending.heart=payload([{...base,metric:"heart",time:"08:00",value:75}]);
 bridge.acknowledgeAutoWatchRecords=(type)=>{if(type==="steps")return false;delete f.pending[type];return true};
 assert.equal(f.run(),true);
 assert.deepEqual(evidence("steps"),{status:"merged-pending-ack",counts:{added:1,replaced:1,kept:0}});
 assert.deepEqual(evidence("heart"),{status:"merged-acknowledged",counts:{added:1,replaced:0,kept:0}});
 assert.deepEqual(evidence("oxygen"),{status:"not-attempted",counts:null});
 assert.equal(f.writes,1);
 vm.runInContext("autoWatchRetryAt=0",f.ctx);
 bridge.acknowledgeAutoWatchRecords=(type)=>{delete f.pending[type];return true};
 assert.equal(f.run(),true);
 assert.deepEqual(evidence("steps"),{status:"unchanged-acknowledged",counts:{added:0,replaced:0,kept:2}});
 assert.equal(f.writes,1);
 f.run();assert.deepEqual(evidence("steps"),{status:"unchanged-acknowledged",counts:{added:0,replaced:0,kept:2}});
 assert.equal(f.saved.steps.find(x=>x.hour===8).steps,0);
});
test("per-type evidence preserves partial failure, malformed pending, getter failure and blocked existing history",()=>{
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;
 const prior={...f.saved,sleep:"damaged"};f.seed(prior);
 f.pending.steps=payload([step(8,500)]);
 f.pending.heart="malformed fixture";
 f.pending.sleep=payload([{...base,deep:30,light:100,rem:20,awake:0}]);
 const original=bridge.getAutoWatchRecords;
 bridge.getAutoWatchRecords=(type)=>{if(type==="oxygen")throw Error("read failed");return original(type)};
 assert.equal(f.run(),true);
 const get=type=>vm.runInContext("autoWatchLocalEvidence("+JSON.stringify(type)+").status",f.ctx);
 assert.equal(get("steps"),"merged-acknowledged");
 assert.equal(get("heart"),"invalid-pending");
 assert.equal(get("oxygen"),"bridge-read-failed");
 assert.equal(get("sleep"),"invalid-existing");
 assert.equal(get("sports"),"not-attempted");
 assert.deepEqual(f.acks,["steps"]);
 assert.equal(f.saved.sleep,"damaged");
 assert.equal(vm.runInContext("autoWatchSaveOutcome",f.ctx),"partially-saved");
});
test("unreadable or unconfirmed writes never emit accepted counts or ack; storage limits stay distinct",()=>{
 const f=fixture();f.pending.steps=payload([step(8,500)]);
 const e=()=>JSON.parse(JSON.stringify(vm.runInContext("autoWatchLocalEvidence('steps')",f.ctx)));
 f.readFail(true);assert.equal(f.run(),false);assert.deepEqual(e(),{status:"diary-unreadable",counts:null});assert.equal(f.acks.length,0);
 f.readFail(false);f.unconfirmed(true);vm.runInContext("autoWatchRetryAt=0",f.ctx);assert.equal(f.run(),false);assert.deepEqual(e(),{status:"save-unconfirmed",counts:null});assert.equal(f.acks.length,0);
 f.unconfirmed(false);vm.runInContext("autoWatchRetryAt=0;WATCH_HISTORY_LIMITS.steps=1",f.ctx);assert.equal(f.run(),false);assert.deepEqual(e(),{status:"storage-limit",counts:null});assert.equal(f.acks.length,0);
});
test("safe per-type evidence cannot expose payload or arbitrary native text and resets on session changes",()=>{
 const f=fixture();
 f.pending.steps=payload([step(8,5150)]);assert.equal(f.run(),true);
 const report=vm.runInContext("autoWatchDiagnosticText({}, {}, autoWatchStoredSummary(), autoWatchSaveOutcome)",f.ctx);
 assert.match(report,/Steps: unknown · pending unknown · stored 2 · local attempt merged-acknowledged · 1 new · 0 refreshed · 0 kept/);
 assert.doesNotMatch(report,/5150|01234567|2027-01-01|1000/);
 f.ctx.fake={steps:{status:"merged-acknowledged",added:0,replaced:0,kept:2,secret:"PRIVATE"},heart:{status:"PRIVATE",added:99999},oxygen:{status:"invalid-pending",added:5150}};
 const unsafe=vm.runInContext("autoWatchDiagnosticText({}, {}, autoWatchStoredSummary(), 'PRIVATE', fake)",f.ctx);
 assert.doesNotMatch(unsafe,/PRIVATE|5150|99999/);
 assert.match(unsafe,/local attempt not-attempted/);
 f.login(false);f.run();assert.equal(vm.runInContext("Object.keys(autoWatchSaveEvidence).length",f.ctx),0);
 f.login(true);f.pending.steps=payload([step(8,5150)]);f.run();vm.runInContext("autoWatchResetEvidence()",f.ctx);
 assert.equal(vm.runInContext("Object.keys(autoWatchSaveEvidence).length",f.ctx),0);
});

test("confirmed changed snapshot is distinct from ack-only retry and failed writes",()=>{
 const f=fixture(),changed=()=>vm.runInContext("autoWatchLastDidChange",f.ctx);
 f.pending.steps=payload([step(7,120,2000)]);
 assert.equal(f.run(),true);assert.equal(changed(),true);
 f.pending.steps=payload([step(7,120,2000)]);
 assert.equal(f.run(),true);assert.equal(changed(),false);assert.equal(f.writes,1);
 f.pending.steps=payload([step(7,125,3000)]);f.fail(true);
 assert.equal(f.run(),false);assert.equal(changed(),false);
 f.login(false);assert.equal(f.run(),false);assert.equal(changed(),false);
});

test("watch polling avoids equal text, button and markup writes; repairs replaced content",()=>{
 const f=fixture();const writes={text:0,disabled:0,markup:0,data:0};
 let text="same",disabled=true,markup="",tone="connected";
 const el={get textContent(){return text},set textContent(v){writes.text++;text=v},get disabled(){return disabled},set disabled(v){writes.disabled++;disabled=v},get innerHTML(){return markup},set innerHTML(v){writes.markup++;markup=v.replaceAll("'",'"')},dataset:{get tone(){return tone},set tone(v){writes.data++;tone=v}}};
 f.ctx.el=el;
 const run=source=>vm.runInContext(source,f.ctx);
 run(`watchSetText(el,"same");watchSetDisabled(el,true);watchSetData(el,"tone","connected");watchSetMarkup(el,"<span class='x'>Result</span>");`);
 run(`watchSetText(el,"same");watchSetDisabled(el,true);watchSetData(el,"tone","connected");watchSetMarkup(el,"<span class='x'>Result</span>");`);
 assert.deepEqual(writes,{text:0,disabled:0,markup:1,data:0});
 run(`watchSetText(el,"new");watchSetDisabled(el,false);watchSetData(el,"tone","pending");watchSetMarkup(el,"<span class='x'>Changed</span>");`);
 assert.deepEqual(writes,{text:1,disabled:1,markup:2,data:1});
 markup="external replacement";
 run(`watchSetMarkup(el,"<span class='x'>Changed</span>");`);
 assert.equal(writes.markup,3);
});

function viewFixture(){
 const f=fixture(),calls={health:0,dashboard:0,card:0,dashWatch:0,tab:0};
 let modal=false;
 f.ctx.document.getElementById=id=>modal&&["cfModal","lifeDialogOverlay"].includes(id)?{}:null;
 f.ctx.activeScreenId="healthScreen";
 f.ctx.renderHealthDiary=()=>{calls.health++;vm.runInContext('healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday();watchViewRendered("healthScreen")',f.ctx)};
 f.ctx.renderMissionDashboard=()=>{calls.dashboard++;vm.runInContext('watchViewRendered("dashboardScreen")',f.ctx)};
 f.ctx.renderWatchCard=()=>calls.card++;
 f.ctx.missionRefreshWatch=()=>calls.dashWatch++;
 f.ctx.setHealthTab=()=>calls.tab++;
 const run=s=>vm.runInContext(s,f.ctx);
 run('healthTab="nutrition";renderHealthDiary();renderMissionDashboard()');calls.health=0;calls.dashboard=0;
 return {...f,calls,run,modal:v=>modal=v};
}
test("automatic save while a form is open queues a repaint and never interrupts the form or selected health tab",()=>{
 const f=viewFixture();f.modal(true);f.pending.steps=payload([step(8,250,2000)]);
 assert.equal(f.run("autoWatchTick()"),true);assert.equal(f.run("watchRefreshVisibleUi()"),false);
 assert.equal(f.calls.health,0);assert.equal(f.calls.card,0);assert.equal(f.run("watchViewNeedsRefresh('healthScreen')"),true);
 assert.equal(f.run("autoWatchTick()"),false);f.modal(false);assert.equal(f.run("watchRefreshVisibleUi()"),true);
 assert.equal(f.calls.health,1);assert.equal(f.run("healthTab"),"nutrition");assert.equal(f.calls.tab,0);
 assert.equal(f.run("watchViewNeedsRefresh('healthScreen')"),false);f.run("watchRefreshVisibleUi()");
 assert.equal(f.calls.health,1);assert.equal(f.calls.card,1);
});
test("native return while hidden, saving or on another screen preserves pending UI refresh without tab navigation",()=>{
 const f=viewFixture();f.hidden(true);f.run("refreshWearableReturn()");assert.equal(f.calls.health,0);
 f.hidden(false);f.busy(true);f.run("watchRefreshVisibleUi()");assert.equal(f.calls.health,0);
 f.busy(false);f.ctx.activeScreenId="financeScreen";f.run("watchRefreshVisibleUi()");assert.equal(f.calls.health,0);
 f.ctx.activeScreenId="dashboardScreen";f.run("watchRefreshVisibleUi()");assert.equal(f.calls.dashboard,1);assert.equal(f.run("watchViewNeedsRefresh('healthScreen')"),true);
 f.ctx.activeScreenId="healthScreen";assert.equal(f.run("healthRefreshSelectedView()"),true);
 assert.equal(f.calls.health,1);assert.equal(f.calls.tab,0);assert.equal(f.run("healthTab"),"nutrition");
 assert.equal(f.run("healthRefreshSelectedView()"),false);
});
test("failed or acknowledgement-only sync does not invalidate a clean view",()=>{
 const f=viewFixture();f.pending.steps=payload([step(7,100)]);
 assert.equal(f.run("autoWatchTick()"),true);assert.equal(f.run("watchViewNeedsRefresh('healthScreen')"),false);
 f.pending.steps=payload([step(8,250)]);f.fail(true);assert.equal(f.run("autoWatchTick()"),false);
 assert.equal(f.run("watchViewNeedsRefresh('healthScreen')"),false);assert.equal(f.run("watchViewNeedsRefresh('dashboardScreen')"),false);
});

function pendingRetryFixture(){
 const f=fixture(),bridge=f.ctx.window.LifeExpAndroid;let detection=0,requests=0,reads=0,refreshes=0,modal=false,known=true;
 bridge.refreshConnectedWatchDetection=()=>detection++;bridge.requestAutoWatchSync=()=>requests++;
 bridge.getPersistentWatchStatus=()=>JSON.stringify({active:false,state:"unavailable"});
 bridge.getAutoWatchStatus=()=>JSON.stringify({enabled:true,state:"retry",pending:known?Object.fromEntries(Object.keys(f.pending).map(k=>[k,1])):undefined});
 const get=bridge.getAutoWatchRecords;bridge.getAutoWatchRecords=type=>{reads++;return get(type)};
 f.ctx.document.getElementById=id=>modal&&id==="lifeDialogOverlay"?{}:null;
 f.ctx.watchRefreshVisibleUi=()=>refreshes++;
 return {f,bridge,can:()=>vm.runInContext("canSavePendingWatchNow()",f.ctx),retry:()=>vm.runInContext("retryWatchPendingSave()",f.ctx),resetCooldown:()=>vm.runInContext("autoWatchPendingManualAt=0",f.ctx),known:v=>known=v,modal:v=>modal=v,get detection(){return detection},get requests(){return requests},get reads(){return reads},get refreshes(){return refreshes}};
}
test("explicit pending retry bypasses local backoff, works disconnected and never restores or requests BLE",()=>{
 const q=pendingRetryFixture(),f=q.f;
 f.pending.steps=payload([step(8,500)]);f.fail(true);assert.equal(f.run(),false);assert.equal(f.writes,1);assert.equal(f.acks.length,0);assert.equal(f.restores,1);assert.equal(q.detection,1);
 assert.ok(vm.runInContext("autoWatchRetryAt>Date.now()",f.ctx));
 f.fail(false);assert.equal(q.can(),true);
 assert.equal(q.retry(),true);assert.equal(f.writes,2);assert.deepEqual(f.acks,["steps"]);assert.equal(f.saved.steps.length,2);assert.equal(f.restores,1);assert.equal(q.detection,1);assert.equal(q.requests,0);assert.equal(q.refreshes,1);
 assert.equal(q.can(),false);const reads=q.reads;assert.equal(q.retry(),false);assert.equal(q.reads,reads);
 assert.equal(vm.runInContext("autoWatchRetryAt",f.ctx),0);
});
test("explicit local retry honors authentication, visibility, busy/modal, queue knowledge and bridge capabilities",()=>{
 const q=pendingRetryFixture(),f=q.f;f.pending.steps=payload([step(8,25)]);
 f.login(false);assert.equal(q.retry(),false);f.login(true);f.hidden(true);assert.equal(q.retry(),false);f.hidden(false);f.busy(true);assert.equal(q.retry(),false);f.busy(false);q.modal(true);assert.equal(q.retry(),false);q.modal(false);q.known(false);assert.equal(q.retry(),false);q.known(true);
 const ack=q.bridge.acknowledgeAutoWatchRecords;delete q.bridge.acknowledgeAutoWatchRecords;assert.equal(q.retry(),false);q.bridge.acknowledgeAutoWatchRecords=ack;
 assert.equal(q.reads,0);assert.equal(f.writes,0);assert.equal(f.acks.length,0);assert.equal(f.restores,0);assert.equal(q.detection,0);assert.equal(q.requests,0);
 assert.equal(q.retry(),true);f.pending.steps=payload([step(9,50)]);const reads=q.reads;assert.equal(q.retry(),false);assert.equal(q.reads,reads);q.resetCooldown();assert.equal(q.retry(),true);
});
test("retry never acknowledges unsaved invalid or blocked records; ack failure retries no-op safely",()=>{
 const q=pendingRetryFixture(),f=q.f,bridge=q.bridge;
 f.seed({...f.saved,sleep:"damaged"});f.pending.steps=payload([step(8,500)]);f.pending.heart="bad snapshot";f.pending.sleep=payload([{...base,deep:30,light:100,rem:20,awake:0}]);
 let ackAttempts=0;const ack=bridge.acknowledgeAutoWatchRecords;bridge.acknowledgeAutoWatchRecords=(type,token)=>{ackAttempts++;assert.equal(type,"steps");return false};
 assert.equal(q.retry(),true);assert.equal(f.writes,1);assert.equal(ackAttempts,1);assert.equal(f.acks.length,0);assert.equal(f.saved.sleep,"damaged");assert.ok(f.pending.steps&&f.pending.heart&&f.pending.sleep);
 bridge.acknowledgeAutoWatchRecords=ack;q.resetCooldown();assert.equal(q.retry(),true);assert.equal(f.writes,1);assert.deepEqual(f.acks,["steps"]);assert.ok(f.pending.heart&&f.pending.sleep);assert.equal(f.saved.steps.length,2);
 q.resetCooldown();assert.equal(q.retry(),false);assert.equal(f.writes,1);assert.deepEqual(f.acks,["steps"]);assert.equal(q.requests,0);assert.equal(f.restores,0);assert.equal(q.detection,0);
});
