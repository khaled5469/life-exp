const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const page=src.slice(src.indexOf('<div data-health-panel="watch"'),src.indexOf('<div data-health-panel="progress"'));
function groups(){
 const first=page.indexOf('id="watchFunctionsGroup"'),second=page.indexOf('id="watchDevelopmentGroup"');
 assert.ok(first>=0&&second>first);
 return [page.slice(first,second),page.slice(second)];
}
test("everyday watch controls and local history precede development; top sync remains the existing action",()=>{
 const [functions,dev]=groups();
 for(const id of ["watchLinkState","watchLinkDevice","watchDetectedStatus","watchAutoDetectEnable","watchLinkConnect","watchLinkDisconnect","watchAutoSyncStatus","watchLastAutoCycle","watchSyncNow","watchDayMetrics","watchReviewQueue","watchHourlySteps","watchVitalHistory","watchSleepHistory","watchSportsHistory","watchAutoSyncResults","watchStoredHistoryNote","watchBrowseDates","watchDayCsvExport"]){
  assert.ok(functions.includes('id="'+id+'"'),id);
  assert.ok(!dev.includes('id="'+id+'"'),id);
  assert.equal((src.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 }
 assert.match(functions,/<button id="watchSyncNow"[^>]*onclick="syncWatchNow\(\)" disabled>Sync now/);
 assert.match(functions,/onclick="openLifeWearableLab\(\)">Read &amp; save steps/);
 assert.match(functions,/onclick="openWatchHistoryTransfer\(\)">Watch history backup/);
 assert.match(functions,/onclick="openWatchStorageReview\(\)">Review saved storage \/ recovery/);
 assert.ok(functions.indexOf('id="watchSyncNow"')<functions.indexOf('id="watchDayMetrics"'));
 assert.ok(functions.indexOf('id="watchDayMetrics"')<functions.indexOf('id="watchReviewQueue"'));
 for(const id of ["watchVerificationSummary","watchFunctionPlatform","watchRunAll","watchFunctionList","watchLiveTest","watchLiveResult"]){
  assert.ok(dev.includes('id="'+id+'"'),id);assert.ok(!functions.includes('id="'+id+'"'),id);
  assert.equal((src.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 }
 assert.match(dev,/onclick="showAutoWatchDiagnostics\(\)">Sync diagnostics/);
 assert.match(dev,/onclick="openWatchVerification\(\)">Open verification checklist/);
 assert.match(dev,/onclick="testWatchFunction\('all'\)"/);assert.match(dev,/onclick="testWatchFunction\('live'\)"/);
 assert.match(dev,/Other watch features/);
 assert.match(functions,/aria-labelledby="watchFunctionsHeading"/);
 assert.match(dev,/aria-labelledby="watchDevelopmentHeading"/);
});
test("Development is a collapsed native disclosure; ordinary review and sync stay outside",()=>{
 const [functions,dev]=groups();
 assert.match(dev,/<details id="watchDevelopmentDisclosure" class="watch-development-disclosure" ontoggle="syncWatchDevelopmentDisclosure\(\)">/);
 assert.match(dev,/<summary id="watchDevelopmentSummary"[^>]*aria-controls="watchDevelopmentBody" aria-expanded="false"/);
 assert.match(dev,/<div id="watchDevelopmentBody">[\s\S]*id="watchRunAll"[\s\S]*id="watchLiveTest"[\s\S]*<\/details>/);
 assert.match(functions,/id="watchReviewQueue"/);assert.match(functions,/id="watchSyncNow"/);assert.match(functions,/onclick="openWatchHistoryTransfer\(\)"/);
});
test("explicit stress/development navigation expands and focuses the accessible summary, not a diagnostic command",()=>{
 const vm=require("node:vm"),source=fs.readFileSync(path.join(__dirname,"../assets/wearable.js"),"utf8"),events=[];
 let login=true,tab="watch",active=null;
 const disclosure={open:false},body={contains(el){return el===focusedInside}},focusedInside={};
 const summary={attributes:{},setAttribute(k,v){this.attributes[k]=v},focus(){active=this;events.push("focus")},scrollIntoView(){events.push("scroll")}};
 const nodes={watchDevelopmentDisclosure:disclosure,watchDevelopmentSummary:summary,watchDevelopmentBody:body};
 const ctx=vm.createContext({KEY_LOGIN:"login",storageGet:()=>login?"true":null,get healthTab(){return tab},document:{getElementById:id=>nodes[id]||null,get activeElement(){return active}}});
 vm.runInContext(source.slice(source.indexOf("function syncWatchDevelopmentDisclosure("),source.indexOf("function renderWatchDaySummary(")),ctx);
 const run=s=>vm.runInContext(s,ctx);
 run("syncWatchDevelopmentDisclosure()");assert.equal(summary.attributes["aria-expanded"],"false");
 login=false;run('openWatchOverviewDetail("stress")');assert.equal(disclosure.open,false);
 login=true;tab="nutrition";run('openWatchOverviewDetail("development")');assert.equal(disclosure.open,false);
 tab="watch";run('openWatchOverviewDetail("stress")');assert.equal(disclosure.open,true);assert.equal(summary.attributes["aria-expanded"],"true");assert.deepEqual(events,["focus","scroll"]);
 disclosure.open=false;active=focusedInside;run("syncWatchDevelopmentDisclosure()");assert.equal(summary.attributes["aria-expanded"],"false");assert.equal(active,summary);
 run('openWatchOverviewDetail("development")');assert.equal(disclosure.open,true);assert.equal(active,summary);
});
