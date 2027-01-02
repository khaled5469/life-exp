const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const page=src.slice(src.indexOf('<div data-health-panel="watch"'),src.indexOf('<!-- Dedicated local Watch metric and connection screens -->'));
function groups(){
 const first=page.indexOf('id="watchFunctionsGroup"'),second=page.indexOf('id="watchDevelopmentGroup"');
 assert.ok(first>=0&&second>first);
 return [page.slice(first,second),page.slice(second)];
}
test("everyday watch controls and local history precede development; top sync remains the existing action",()=>{
 const [functions,dev]=groups();
 for(const id of ["watchLinkState","watchLinkDevice","watchAutoSyncStatus","watchSyncNow","watchDayMetrics","watchReviewQueue","watchBrowseDates","watchDayCsvExport"]){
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
 let login=true,tab="watch",active=null,visible=true;
 const disclosure={open:false},body={contains(el){return el===focusedInside}},focusedInside={};
 const summary={attributes:{},setAttribute(k,v){this.attributes[k]=v},focus(){active=this;events.push("focus")},scrollIntoView(){events.push("scroll")}};
 const nodes={watchDevelopmentDisclosure:disclosure,watchDevelopmentSummary:summary,watchDevelopmentBody:body};
 const ctx=vm.createContext({KEY_LOGIN:"login",storageGet:()=>login?"true":null,lifeFeatureEnabled:()=>visible,get healthTab(){return tab},document:{getElementById:id=>nodes[id]||null,get activeElement(){return active}}});
 vm.runInContext(source.slice(source.indexOf("function syncWatchDevelopmentDisclosure("),source.indexOf("function renderWatchDaySummary(")),ctx);
 const run=s=>vm.runInContext(s,ctx);
 run("syncWatchDevelopmentDisclosure()");assert.equal(summary.attributes["aria-expanded"],"false");
 login=false;run('openWatchOverviewDetail("stress")');assert.equal(disclosure.open,false);
 login=true;tab="nutrition";run('openWatchOverviewDetail("development")');assert.equal(disclosure.open,false);
 tab="watch";visible=false;run('openWatchOverviewDetail("stress")');assert.equal(disclosure.open,false);visible=true;run('openWatchOverviewDetail("stress")');assert.equal(disclosure.open,true);assert.equal(summary.attributes["aria-expanded"],"true");assert.deepEqual(events,["focus","scroll"]);
 disclosure.open=false;active=focusedInside;run("syncWatchDevelopmentDisclosure()");assert.equal(summary.attributes["aria-expanded"],"false");assert.equal(active,summary);
 run('openWatchOverviewDetail("development")');assert.equal(disclosure.open,true);assert.equal(active,summary);
});

test("all actual Watch metric and operational pages are separate protected destinations; no duplicate detail panels in hub",()=>{
 const [functions,dev]=groups(),pages={watchStepsScreen:"watchHourlySteps",watchHeartScreen:"watchVitalHistory",watchOxygenScreen:"watchOxygenHistory",watchSleepScreen:"watchSleepHistory",watchSportsScreen:"watchSportsHistory",watchConnectionScreen:"watchAutoDetectEnable",watchSyncScreen:"watchAutoSyncResults"};
 for(const [screen,id] of Object.entries(pages)){
  const block=src.slice(src.indexOf('<section id="'+screen+'"'),src.indexOf('</section>',src.indexOf('<section id="'+screen+'"')));
  assert.match(block,/aria-label="Back to Watch"/);assert.ok(block.includes('id="'+id+'"'),screen);assert.ok(!functions.includes('id="'+id+'"'),id);assert.ok(!dev.includes('id="'+id+'"'),id);assert.equal((src.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 }
 assert.match(functions,/data-overview-detail="connection"/);assert.match(functions,/data-overview-detail="sync"/);
});
test("all five measured detail pages provide metric recorded-day arrows, calendar input and Today with Watch-only future guard",()=>{
 const ui=fs.readFileSync(path.join(__dirname,"../assets/ui.js"),"utf8");
 for(const [screen,id] of [["watchStepsScreen","steps"],["watchHeartScreen","heart"],["watchOxygenScreen","oxygen"],["watchSleepScreen","sleep"],["watchSportsScreen","sports"]]){
  const block=src.slice(src.indexOf('<section id="'+screen+'"'),src.indexOf('</section>',src.indexOf('<section id="'+screen+'"')));
  assert.match(block,/aria-label="Previous recorded date"/);assert.match(block,/aria-label="Next recorded date"/);assert.match(block,new RegExp('data-watch-detail-date-input="'+id+'"'));assert.match(block,/selectSavedWatchDay\(lifeDateToday\(\)\)/);assert.match(block,new RegExp('data-watch-detail-date-note="'+id+'"'));
 }
 assert.match(ui,/watchPastOnly=!!input\.dataset\.watchDetailDateInput/);assert.match(ui,/watchPastOnly&&v>today\?'disabled title="Future watch date unavailable"/);
});
