const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
function fixture(){
 const date="2027-01-02",elements={},localStorage={getItem:()=>null};let calls=0,writes=0;
 const ctx=vm.createContext({window:{localStorage},localStorage,document:{getElementById:id=>elements[id]??={textContent:"",dataset:{},innerHTML:"",disabled:false}},KEY_LOGIN:"login",lifeDateToday:()=>date,storageGet:k=>k==="login"?"true":null,storageSet:()=>writes++,lifeSaveBusy:false,lifeEscape:s=>String(s),lifeToast:()=>{}});
 vm.runInContext(src,ctx);
 let bridge={getPersistentWatchStatus:()=>JSON.stringify({active:true,state:"connected",name:"Fixture watch"}),getAutoWatchStatus:()=>JSON.stringify({enabled:true,state:"waiting"}),getWearableStatus:()=>JSON.stringify({}),getConnectedWatchDetection:()=>JSON.stringify({state:"remembered",enabled:false,remembered:true}),openWatchLinkPicker:()=>calls++,enableConnectedWatchDetection:()=>calls++,disconnectWatch:()=>calls++,requestAutoWatchSync:()=>calls++};
 return {ctx,elements,bridge,run:code=>vm.runInContext(code,ctx),native:v=>ctx.window.LifeExpAndroid=v,render:()=>vm.runInContext("renderWatchCard()",ctx),get calls(){return calls},get writes(){return writes}};
}
test("browser and partial APK status distinguish unavailable commands, preserve local viewing",()=>{
 const f=fixture(),e=f.elements;f.render();
 assert.match(e.healthWatchHint.textContent,/Saved history remains viewable/);
 assert.match(e.watchAutoSyncStatus.textContent,/requires the Android APK/);
 assert.equal(e.watchLinkConnect.disabled,true);assert.equal(e.watchAutoDetectEnable.disabled,true);assert.equal(e.watchSyncNow.disabled,true);
 f.native({getPersistentWatchStatus:()=>JSON.stringify({active:false,state:"off"}),getConnectedWatchDetection:()=>JSON.stringify({state:"permission"})});f.render();
 assert.match(e.watchConnectionRecovery.textContent,/Update the Android APK/);
 assert.match(e.watchDetectedStatus.textContent,/requires the updated Android APK/);
 assert.equal(e.watchAutoDetectEnable.disabled,true);assert.equal(e.watchLinkConnect.disabled,true);
 assert.equal(f.calls,0);assert.equal(f.writes,0);
});
test("data link alone never implies enabled history polling, malformed snapshots never report connected",()=>{
 const f=fixture(),e=f.elements;f.native(f.bridge);f.render();
 assert.equal(e.watchLinkState.textContent,"Connected");assert.match(e.watchAutoSyncStatus.textContent,/approximately every 10 minutes/);assert.equal(e.watchSyncNow.disabled,false);
 f.bridge.getAutoWatchStatus=()=>JSON.stringify({enabled:false,state:"waiting"});f.render();
 assert.match(e.watchAutoSyncStatus.textContent,/not enabled/);assert.equal(e.watchSyncNow.disabled,true);
 f.bridge.getAutoWatchStatus=()=>JSON.stringify({enabled:true,state:"unsupported"});f.render();
 assert.match(e.healthWatchHint.textContent,/route could not be verified/);assert.equal(e.watchSyncNow.disabled,true);
 f.bridge.getAutoWatchStatus=()=>JSON.stringify({enabled:true,state:"waiting"});f.bridge.getPersistentWatchStatus=()=>JSON.stringify({active:false,state:"connected"});f.render();
 assert.equal(e.watchLinkState.textContent,"Link status unknown");assert.equal(e.watchLinkState.dataset.tone,"neutral");assert.equal(e.watchSyncNow.disabled,true);
 f.bridge.getPersistentWatchStatus=()=>"{bad";f.render();assert.match(e.watchConnectionRecovery.textContent,/could not be confirmed/);
 assert.equal(f.calls,0);assert.equal(f.writes,0);
});
test("recovery status prioritizes Bluetooth, manual pause, reconnect, permission and explicit setup",()=>{
 const f=fixture(),e=f.elements;f.native(f.bridge);
 for(const [state,active,phrase] of [["bluetooth-off",true,/Turn Bluetooth on/],["paused",true,/manual watch test/],["reconnecting",true,/trying to connect/],["unavailable",false,/choose your watch again/]]){
  f.bridge.getPersistentWatchStatus=()=>JSON.stringify({state,active});f.render();
  assert.match(e.watchConnectionRecovery.textContent,phrase);assert.equal(e.watchSyncNow.disabled,true);
 }
 f.bridge.getPersistentWatchStatus=()=>JSON.stringify({active:false,state:"off"});f.bridge.getConnectedWatchDetection=()=>JSON.stringify({state:"permission"});f.render();
 assert.match(e.watchConnectionRecovery.textContent,/Allow Nearby devices/);assert.equal(e.watchAutoDetectEnable.disabled,false);
 f.bridge.getConnectedWatchDetection=()=>JSON.stringify({state:"bluetooth-off"});f.render();
 assert.match(e.watchConnectionRecovery.textContent,/Turn Bluetooth on/);assert.equal(e.watchAutoDetectEnable.disabled,true);assert.equal(e.watchLinkConnect.disabled,true);
 assert.equal(f.calls,0);assert.equal(f.writes,0);
});

test("per-metric evidence distinguishes current read, queue, prior session attempt and local history",()=>{
 const f=fixture(),e=f.elements;
 f.native(f.bridge);f.ctx.sampleAuto={enabled:true,state:"waiting",outcomes:{steps:"validated",heart:"incomplete",oxygen:"route-unverified",sleep:"storage-limit",sports:"storage-error",battery:"received",firmware:"received"},pending:{steps:2,heart:0,oxygen:-1,sleep:10000},results:{steps:"PRIVATE RAW",battery:"71%",firmware:"AB281JCCV001162"}};
 f.ctx.sampleSaved={readable:true,metrics:{steps:{count:5,latest:"2027-01-01 10:00"},heart:{count:0},oxygen:{count:null,invalid:true,status:"invalid-existing"},sleep:{count:0},sports:{count:0}}};
 f.ctx.sampleEvidence={steps:{status:"merged-acknowledged",added:1,replaced:0,kept:1}};
 const m=f.run("autoWatchActivityModel(sampleAuto,sampleSaved,sampleEvidence)"),row=t=>m.rows.find(r=>r.type===t);
 assert.equal(row("steps").read,"Validated history received");assert.equal(row("steps").pending,2);assert.match(row("steps").attemptText,/Saved locally.*1 new/);assert.match(row("steps").stored,/5 stored/);
 assert.equal(row("heart").pending,0);assert.match(row("heart").read,/Incomplete/);assert.equal(row("oxygen").pending,null);assert.match(row("oxygen").stored,/needs review/);assert.equal(row("sleep").pending,null);assert.equal(row("sports").pending,0);
 assert.match(row("battery").read,/71%/);assert.match(row("firmware").read,/AB281JCCV001162/);assert.match(m.recovery,/Review saved storage/);
 assert.doesNotMatch(JSON.stringify(m),/PRIVATE RAW/);
 f.bridge.getAutoWatchStatus=()=>JSON.stringify(f.ctx.sampleAuto);f.render();
 assert.match(e.watchAutoSyncResults.innerHTML,/Pending queue: 2 awaiting confirmation/);assert.match(e.watchAutoSyncResults.innerHTML,/Pending queue: None reported/);assert.match(e.watchAutoSyncResults.innerHTML,/Pending queue: Unknown/);
 assert.doesNotMatch(e.watchAutoSyncResults.innerHTML,/PRIVATE RAW/);
 assert.equal(f.calls,0);assert.equal(f.writes,0);
});
test("unknown queue is never zero; an actual empty queue is zero; diagnostic report omits private values",()=>{
 const f=fixture();
 assert.equal(f.run('autoWatchPendingCount({pending:{}}, "steps")'),0);
 assert.equal(f.run('autoWatchPendingCount({pending:{steps:0}}, "steps")'),0);
 for(const literal of ['{}','{pending:null}','{pending:[]}','{pending:{steps:"0"}}','{pending:{steps:2401}}'])assert.equal(f.run('autoWatchPendingCount('+literal+', "steps")'),null);
 f.ctx.sampleAuto={state:"syncing",lastCompleted:9999999999999,outcomes:{battery:"received",firmware:"received",heart:"PRIVATE RAW"},results:{battery:"999%",firmware:"<script>PRIVATE</script>"},pending:{steps:0,heart:"PRIVATE COUNT"}};
 f.ctx.sampleSaved={readable:true,metrics:{steps:{count:0},heart:{count:0}}};
 const m=f.run("autoWatchActivityModel(sampleAuto,sampleSaved,{})");
 assert.match(m.rows[0].read,/value unavailable/);assert.match(m.rows[1].read,/value unavailable/);
 assert.match(m.rows.find(r=>r.type==="heart").read,/No outcome reported yet/);
 const report=f.run('autoWatchDiagnosticText(sampleAuto,{available:true,state:"connected"},sampleSaved,"not-attempted")');
 assert.match(report,/Steps: unknown · pending 0 · stored 0/);
 assert.match(report,/Heart rate: unknown · pending unknown · stored 0/);
 assert.match(report,/Cycle ended in this session: no/);
 assert.doesNotMatch(report,/PRIVATE|999%|9999999999999/);
 assert.match(f.run('autoWatchActivityModel({}, {readable:true,metrics:{}},{}).recovery'),/queue status is unavailable/);
});

test("universal discovery is explicit, Android-only and independent of saved watch connection",()=>{
 const f=fixture();f.render();assert.equal(f.elements.watchDiscoverDevices.disabled,true);
 f.run("openWatchDeviceDiscovery()");assert.equal(f.calls,0);
 let launches=0;f.bridge.openWatchDeviceDiscovery=()=>launches++;f.native(f.bridge);f.render();
 assert.equal(f.elements.watchDiscoverDevices.disabled,false);assert.equal(launches,0);
 f.run("openWatchDeviceDiscovery()");assert.equal(launches,1);assert.equal(f.calls,0);assert.equal(f.writes,0);
 f.ctx.storageGet=()=>null;f.run("openWatchDeviceDiscovery()");assert.equal(launches,1);
 const java=fs.readFileSync(path.join(__dirname,"../android/src/com/aesterisk/lifeexp/WatchDiscoveryActivity.java"),"utf8");
 assert.match(java,/startScan\(/);assert.match(java,/getConnectedDevices\(BluetoothProfile.GATT\)/);assert.match(java,/getBondedDevices\(/);
 assert.match(java,/SCAN_MS=12000/);assert.match(java,/callback!=owner/);
 assert.doesNotMatch(java,/connectGatt\(|createBond\(|readCharacteristic\(|writeCharacteristic\(|WatchLinkService\.|getSharedPreferences\(|ClipboardManager/);
 const main=fs.readFileSync(path.join(__dirname,"../android/src/com/aesterisk/lifeexp/MainActivity.java"),"utf8");
 assert.match(main,/openWatchDeviceDiscovery\(\)/);assert.match(main,/WatchDiscoveryActivity.class/);
 const link=fs.readFileSync(path.join(__dirname,"../android/src/com/aesterisk/lifeexp/WatchLinkService.java"),"utf8");
 assert.match(link,/if\(device==null\|\|!WatchAutoDetect.matches\(name\)\)throw new IllegalArgumentException/);
});
