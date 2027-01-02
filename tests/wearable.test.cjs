const {test}=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const activity=read("android/src/com/aesterisk/lifeexp/WearableDiagnosticsActivity.java"),manifest=read("android/AndroidManifest.xml"),page=read("index.html");
test("wearable lab is opt-in non-exported and Bluetooth LE optional",()=>{
 assert.match(activity,/scanButton\.setOnClickListener/);assert.match(activity,/requestPermissions/);
 assert.match(manifest,/WearableDiagnosticsActivity" android:exported="false"/);
 assert.match(manifest,/android\.hardware\.bluetooth_le" android:required="false"/);
 assert.match(manifest,/BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/);
 assert.match(page,/onclick="openLifeWearableLab\(\)"/);
});
test("diagnostic discovery does not send writes or change pairing; step query is separately gated",()=>{
 assert.match(activity,/\.discoverServices\(/);
 for(const prohibited of ["createBond","removeBond","readDescriptor"])assert.ok(!activity.includes("."+prohibited+"("));
 assert.match(activity,/onStop\(\).*cancelCheck/);
 assert.match(activity,/getAddress\(\); \/\/ in-memory deduplication only/);
 assert.ok(!activity.includes("HttpURLConnection"));
 assert.match(activity,/if\(!stepMode\|\|!legacyVerified\|\|stepPhase!=1\|\|gatt!=activeGatt\)return/);
 assert.match(activity,/connect\(candidate,true,true\)/);
 assert.match(activity,/if\(bulkStep\)\{legacyVerified=false;failed/);
 assert.match(activity,/LegacyStepProbe\.request\(\)/);
 assert.equal((activity.match(/\.writeCharacteristic\(/g)||[]).length,4);
 assert.equal((activity.match(/\.writeDescriptor\(/g)||[]).length,4);
 assert.equal((activity.match(/\.setCharacteristicNotification\(/g)||[]).length,2);
 assert.match(activity,/handler\.removeCallbacks\(stepQuietTimeout\)/);
});

test("only explicit capability read is allowed on matching UTE characteristic",()=>{
 assert.match(activity,/confirmCapabilityRead/);
 assert.match(activity,/UTE_BULK_FEATURES/);
 assert.match(activity,/gatt\.readCharacteristic\(features\)/);
 assert.match(activity,/value\.length!=20/);
 assert.match(activity,/list8&0x20/);
 assert.equal((activity.match(/\.readCharacteristic\(/g)||[]).length,3);
});
test("watch card distinguishes app connection from service check, and browser from APK",()=>{
 const vm=require("node:vm"),health=read("assets/wearable.js"),source=health.slice(health.indexOf("function watchCardModel("),health.indexOf("function renderWatchCard("));
 const model=vm.runInNewContext(source+"; watchCardModel");
 assert.equal(model(null,false).status,"APK only");
 assert.equal(model({connection:"disconnected",outcome:"ute-ready",device:"GT6 Pro",checkedAt:Date.now()},true).status,"Disconnected");
 assert.equal(model({connection:"disconnected",outcome:"ute-ready"},true).check,"UTE services detected");
 assert.equal(model({connection:"connected",outcome:"checking"},true).status,"Connected for check");
 assert.equal(model({connection:"connecting",outcome:"checking"},true).status,"Connecting…");
 assert.equal(model(null,true).check,"Not checked yet");
 assert.match(activity,/recordLink\("connected"\)/);
 assert.match(activity,/activeGatt=null;recordLink\("disconnected"\)/);
 assert.match(read("android/src/com/aesterisk/lifeexp/MainActivity.java"),/getWearableStatus\(\).*\{/);
 assert.match(page,/id="healthWatchStatus"/);
});

test("additional watch queries are explicitly chosen and gated on both feature bitmaps",()=>{
 assert.match(activity,/connect\(c,false,false,true\)/);assert.match(activity,/UteReadProbe\.plan\(requestedFunction,firstFeatures,value\)/);assert.match(activity,/if\(!functionMode\|\|gatt!=activeGatt\|\|functionPhase!=3/);assert.match(page,/data-health-panel="watch"/);
});
test("run-all has a single explicit opt-in and cancels queued next connections",()=>{
 assert.match(page,/id="watchRunAll"/);
 assert.match(activity,/setPositiveButton\("Run all tests"/);
 assert.match(activity,/if\(batchActive\)return/);
 assert.match(activity,/handler\.postDelayed\(nextBatchTest,700L\)/);
 assert.match(activity,/handler\.removeCallbacks\(nextBatchTest\)/);
 assert.match(activity,/if\(batchActive\)\{stopBatch\(text\);resumePersistentLink\(\);return;\}/);
 assert.match(activity,/FLAG_KEEP_SCREEN_ON/);
});

test("persistent link has a private connected-device foreground service and only delegated verified read queries",()=>{
 const service=read("android/src/com/aesterisk/lifeexp/WatchLinkService.java");
 assert.match(manifest,/FOREGROUND_SERVICE_CONNECTED_DEVICE/);assert.match(manifest,/WatchLinkService" android:exported="false" android:foregroundServiceType="connectedDevice"/);
 assert.match(service,/startForeground\(NOTICE/);assert.match(service,/BluetoothProfile.STATE_CONNECTED/);assert.match(read("android/src/com/aesterisk/lifeexp/WatchLinkRetry.java"),/RETRIES=\{5000L,15000L,30000L\}/);assert.match(service,/START_NOT_STICKY/);
 for(const method of ["writeCharacteristic","readCharacteristic","writeDescriptor","setCharacteristicNotification","createBond","removeBond"])assert.ok(!service.includes("."+method+"("));
 assert.match(service,/getSharedPreferences\(PREF,MODE_PRIVATE\)/);assert.match(service,/WatchAutoInbox.disable\(\);forget\(context\)/);
 assert.match(activity,/WatchLinkService.pauseForDiagnostics\(\)/);assert.match(activity,/WatchLinkService.resumeAfterDiagnostics\(\)/);assert.match(page,/id="watchLinkConnect"/);
});

test("watch clipboard defaults to structured diagnostics, full copy is separately confirmed and marked sensitive",()=>{
 assert.match(activity,/copyButton = button\("Copy diagnostics only"\)/);
 assert.match(activity,/copyReport\(false\)/);
 assert.match(activity,/fullCopyButton=button\("Copy full preview \(contains personal data\)"\)/);
 assert.match(activity,/confirmFullCopy\(\)/);
 assert.match(activity,/setPositiveButton\("Copy full preview"[\s\S]*copyReport\(true\)/);
 assert.match(activity,/String content=full\?reportText:diagnosticText/);
 assert.match(activity,/extras\.putBoolean\("android\.content\.extra\.IS_SENSITIVE",true\)/);
 assert.match(activity,/batch\.finishCurrent\(requestedFunction,single,safe\)/);
 assert.match(activity,/diagnosticText=batch\.diagnostics\(\)/);
 assert.match(page,/Copy diagnostics only in the lab/);
});

test("vitals are offered for local review only after protocol checks; logout clears pending previews",()=>{
 const main=read("android/src/com/aesterisk/lifeexp/MainActivity.java"),health=read("assets/wearable.js");
 assert.match(activity,/preview\.size\(\)==0\|\|!preview\.integrityVerified\(\)/);
 assert.match(main,/discardVitalPreviews\(\)/);
 assert.match(health,/Confirm ONLY if it matches/);
 assert.match(health,/current\.token!==p\.token/);
 assert.match(health,/watchWriteVerified\(raw,data,result==="merged"\);return result/);assert.match(health,/saveReviewedWatchRecords\(metric,p.records\)[\s\S]*clearVitalPreview/);
 assert.match(page,/id="watchVitalHistory"/);
});

test("legacy sleep subscribes both verified notification channels before sending its sole read request",()=>{
 const probe=read("android/src/com/aesterisk/lifeexp/UteReadProbe.java");
 assert.match(probe,/boolean dualNotify\(\)\{return passive\(\)\|\|\("sleep"\.equals\(id\)/);
 assert.match(activity,/functionExtraNotify=bulk==null\?null:bulk\.getCharacteristic\(UTE_BULK_NOTIFY\)/);
 assert.match(activity,/functionPendingNotify==functionNotify\)subscribeFunctionNotify\(gatt,functionExtraNotify\);\s*else sendFunctionRequest/);
 assert.match(activity,/functionExtraNotify\.getUuid\(\)\.equals\(characteristic\.getUuid\(\)\)/);
 assert.match(activity,/functionExtraNotify=null;functionPendingNotify=null/);
});

test("live manual test exposes checklist, listens only and stops with safe counts",()=>{
 const probe=read("android/src/com/aesterisk/lifeexp/UteReadProbe.java"),health=read("assets/wearable.js");
 assert.match(probe,/case "live":return new Plan\(id,"Live watch notification test",false,new byte\[0\]/);
 assert.match(activity,/MANUAL_ACTIONS=\{"Heart rate","Blood oxygen","Blood pressure","Stress"/);
 assert.match(activity,/if\(plan\.passive\(\)\)\{[\s\S]*postDelayed\(connectionTimeout,75000L\);[\s\S]*return;[\s\S]*writeCharacteristic\(/);
 assert.match(activity,/Passive listening stopped; partial diagnostics/);
 assert.match(page,/id="watchLiveTest"/);
 assert.match(health,/id==="all"\|\|id==="live"/);
});

test("My Watch card is the first Health overview card",()=>{
 const overview=page.slice(page.indexOf('<div data-health-panel="overview">'),page.indexOf('<div data-health-panel="nutrition"'));
 assert.match(overview,/^<div data-health-panel="overview">\s*<div class="panel health-watch-card" data-life-feature="watch">/);
 assert.equal((overview.match(/id="healthWatchStatus"/g)||[]).length,1);
 assert.ok(overview.indexOf('health-watch-card')<overview.indexOf('health-focus-card'));
 assert.match(overview,/onclick="setHealthTab\('watch'\)">Watch functions/);
});

test("persistent watch link resumes after individual checks and batch terminals, preserves failure until retry",()=>{
 const service=read("android/src/com/aesterisk/lifeexp/WatchLinkService.java");
 assert.match(service,/retry.connected\(SystemClock.elapsedRealtime\(\)\)/);
 assert.match(service,/retry.nextDelay\(SystemClock.elapsedRealtime\(\)\)/);
 assert.match(service,/unavailable\?"unavailable":"off"/);
 assert.match(activity,/resumePersistentLink\(\);status.setText\("Disconnected · "\+reason\)/);
 assert.match(activity,/closeGatt\(\);resumePersistentLink\(\);status.setText\(reason\+" Copy partial report/);
 assert.match(activity,/closeGatt\(\);resumePersistentLink\(\);capabilityMode=false;status.setText\(reviewReady/);
});
