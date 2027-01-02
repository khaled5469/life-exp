const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const day="2027-01-02",base={source:"ute-watch",date:day,observedAt:1000},step={...base,hour:0,steps:0},heart={...base,metric:"heart",time:"09:00",value:78},oxygen={...base,metric:"oxygen",time:"09:00",value:98},sleep={...base,deep:40,light:200,rem:60,awake:20};
function fixture(){
 let raw=JSON.stringify({steps:[step],vitals:[heart,oxygen],sleep:[sleep]}),today=day,fail=false,logged=true,confirm=true,change=null;
 const downloads=[],confirmations=[],messages=[],elements={};
 const localStorage={getItem(){if(fail)throw Error("storage");return raw}};
 const ctx=vm.createContext({window:{localStorage},localStorage,KEY_LOGIN:"login",lifeDateToday:()=>today,storageGet:k=>k==="login"?(logged?"true":null):raw,lifeSaveBusy:false,Blob,lifeToast:s=>messages.push(s),lifeConfirm:async(s)=>{confirmations.push(s);if(change)change();return confirm},lifeDownloadBlob:async(blob,name)=>{downloads.push({name,text:await blob.text()});return "browser"},plannerDateText:s=>s,plannerPlusDays:(date,n)=>new Date(Date.parse(date+"T12:00:00Z")+n*86400000).toISOString().slice(0,10),lifeEscape:s=>String(s),document:{getElementById(id){return elements[id]??= {innerHTML:"",textContent:"",dataset:{},disabled:false,classList:{toggle(){}}}}}});
 vm.runInContext(src,ctx);
 return {ctx,elements,downloads,confirmations,messages,get raw(){return raw},run:v=>vm.runInContext(v,ctx),seed:v=>raw=JSON.stringify(v),seedRaw:v=>raw=v,fail:v=>fail=v,today:v=>today=v,logout:()=>logged=false,confirm:v=>confirm=v,change:v=>change=v};
}
test("whole-field cache masks duplicates, invalid/future rows, refreshes after raw/day change and read failure",()=>{
 const f=fixture(),get=()=>f.run("watchDisplaySnapshot()");
 const first=get();assert.equal(first.records.steps[0].steps,0);assert.equal(get(),first);
 f.seed({steps:[step,{...step,steps:700}],vitals:[heart,oxygen],sleep:[sleep]});
 assert.equal(get().fields.steps.status,"damaged");assert.equal(get().records.steps.length,0);assert.equal(get().records.vitals.length,2);
 f.seed({steps:[step],vitals:[heart,{...oxygen,date:"2027-01-03"}],sleep:[sleep]});
 assert.equal(get().fields.vitals.status,"damaged");assert.equal(get().records.vitals.length,0);
 f.today("2027-01-03");assert.equal(get().fields.vitals.status,"verified");
 f.fail(true);assert.equal(get().fields.steps.status,"read-failed");assert.equal(get().records.steps.length,0);
 f.fail(false);assert.equal(get().records.steps.length,1);
 f.seedRaw("{broken");assert.equal(get().fields.steps.status,"unreadable");
 f.seedRaw(null);assert.equal(get().fields.steps.status,"empty");assert.equal(get().records.steps.length,0);
});
test("renderers hide damaged measures, leave valid zero and native preview actions visible",()=>{
 const f=fixture();
 f.seed({steps:[step,{...step,steps:777}],vitals:[heart,oxygen],sleep:[sleep,{...sleep,deep:50}],watchSports:"invalid"});
 f.ctx.window.LifeExpAndroid={getStepPreview:()=>JSON.stringify({token:"01234567-89ab-cdef-0123-456789abcdef",records:[step]})};
 const prior=f.raw;
 f.run("renderStepTracker();renderVitalTracker();renderSleepTracker();renderSportsTracker();renderWatchDaySummary();renderWatchReviewQueue()");
 assert.equal(f.elements.healthStepTotal.textContent,"Step history unavailable");assert.doesNotMatch(f.elements.watchHourlySteps.innerHTML,/777 steps/);
 assert.match(f.elements.watchVitalHistory.innerHTML,/78 bpm/);assert.match(f.elements.watchVitalHistory.innerHTML,/98%/);
 assert.match(f.elements.watchSleepHistory.innerHTML,/History unavailable/);assert.doesNotMatch(f.elements.watchSleepHistory.innerHTML,/Last 7 nights/);
 assert.match(f.elements.watchSportsHistory.innerHTML,/needs review/);assert.doesNotMatch(f.elements.watchSportsHistory.innerHTML,/Last 7 days/);
 assert.match(f.elements.watchDayCoverage.textContent,/2 verified data types.*3 unavailable/);
 assert.equal(f.elements.watchDayCsvExport.disabled,false);
 assert.match(f.elements.watchReviewQueue.innerHTML,/Received hours: 1 selected day · 0 other dates/);assert.match(f.elements.watchReviewQueue.innerHTML,/data-watch-review="steps"/);assert.match(f.elements.watchReviewQueue.innerHTML,/needs review/);assert.doesNotMatch(f.elements.watchReviewQueue.innerHTML,/777/);
 assert.equal(f.raw,prior);
 f.seed({steps:[step],vitals:[heart,oxygen,{...heart,value:80}],sleep:[sleep]});
 f.run("renderStepTracker();renderVitalTracker();renderWatchDaySummary()");
 assert.equal(f.elements.healthStepTotal.textContent,"0 steps");assert.doesNotMatch(f.elements.watchVitalHistory.innerHTML,/78 bpm|98%/);
 assert.match(f.elements.watchDayMetrics.innerHTML,/<strong>0<\/strong>/);assert.match(f.elements.watchDayCoverage.textContent,/2 unavailable/);
});
test("day CSV explicitly names wholly excluded fields, labels partial file, preserves zero; cancel and stale changes block download",async()=>{
 const f=fixture();f.seed({steps:[step],vitals:[heart,{...heart,value:80}],sleep:[sleep]});
 const saved=f.raw;await f.run("exportWatchDayCsv()");
 assert.equal(f.downloads.length,1);assert.match(f.downloads[0].name,/-partial\.csv$/);assert.match(f.confirmations[0],/Entire unavailable fields excluded: Heart rate \+ blood oxygen/);assert.match(f.downloads[0].text,/"steps","0","steps"/);assert.doesNotMatch(f.downloads[0].text,/heart_rate|blood_oxygen/);assert.equal(f.raw,saved);
 for(const mode of ["cancel","changed","logout","day","read"]){
  const x=fixture();x.seed({steps:[step],vitals:"broken"});
  if(mode==="cancel")x.confirm(false);
  else if(mode==="changed")x.change(()=>x.seed({steps:[{...step,steps:1}]}));
  else if(mode==="logout")x.change(()=>x.logout());
  else if(mode==="day")x.change(()=>x.today("2027-01-03"));
  else x.change(()=>x.fail(true));
  await x.run("exportWatchDayCsv()");assert.equal(x.downloads.length,0,mode);
 }
});
test("validated over-limit storage still shows accurate values with warning, never claims backup is complete",()=>{
 const f=fixture();f.run("WATCH_HISTORY_LIMITS.steps=1");f.seed({steps:[step,{...step,date:"2027-01-01",hour:1,steps:42}]});
 assert.equal(f.run("watchDisplaySnapshot().fields.steps.status"),"over-limit");
 f.run("renderStepTracker();renderWatchDaySummary()");
 assert.equal(f.elements.healthStepTotal.textContent,"0 steps");assert.match(f.elements.healthStepDetail.textContent,/portable backup limit/);assert.match(f.elements.watchDayMetrics.innerHTML,/portable backup limit/);assert.equal(f.elements.watchDayOlder.dataset.day,"2027-01-01");
 assert.equal(f.run("watchDayCsvSelection(watchDisplaySnapshot(),healthDiaryDay).rows.length"),1);
});
