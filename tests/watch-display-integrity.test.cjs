const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const day="2027-01-02",base={source:"ute-watch",date:day,observedAt:1000},step={...base,hour:0,steps:0},heart={...base,metric:"heart",time:"09:00",value:78},oxygen={...base,metric:"oxygen",time:"09:00",value:98},sleep={...base,deep:40,light:200,rem:60,awake:20};
function fixture(){
 let raw=JSON.stringify({steps:[step],vitals:[heart,oxygen],sleep:[sleep]}),today=day,fail=false,logged=true,confirm=true,change=null;
 const downloads=[],confirmations=[],messages=[],elements={};
 const localStorage={getItem(){if(fail)throw Error("storage");return raw}};
 const ctx=vm.createContext({window:{localStorage},localStorage,KEY_LOGIN:"login",lifeDateToday:()=>today,storageGet:k=>k==="login"?(logged?"true":null):raw,lifeSaveBusy:false,Blob,lifeToast:s=>messages.push(s),lifeConfirm:async(s)=>{confirmations.push(s);if(change)change();return confirm},lifeDownloadBlob:async(blob,name)=>{downloads.push({name,text:await blob.text()});return "browser"},plannerDateText:s=>s,plannerPlusDays:(date,n)=>new Date(Date.parse(date+"T12:00:00Z")+n*86400000).toISOString().slice(0,10),lifeEscape:s=>String(s),document:{getElementById(id){return elements[id]??= {innerHTML:"",textContent:"",dataset:{},disabled:false,classList:{toggle(){}}}}}});
 vm.runInContext(src,ctx);
 vm.runInContext("const NativeDate=Date;let testClock=new NativeDate(2027,0,2,15,0,0).getTime();Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[testClock]))}static now(){return testClock}}",ctx);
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
 assert.match(f.elements.watchVitalHistory.innerHTML,/78 bpm/);assert.match(f.elements.watchOxygenHistory.innerHTML,/98%/);
 assert.match(f.elements.watchSleepHistory.innerHTML,/History unavailable/);assert.doesNotMatch(f.elements.watchSleepHistory.innerHTML,/Last 7 nights/);
 assert.match(f.elements.watchSportsHistory.innerHTML,/needs review/);assert.doesNotMatch(f.elements.watchSportsHistory.innerHTML,/Last 7 days/);
 assert.match(f.elements.watchDayCoverage.textContent,/2 verified data types.*3 unavailable/);
 assert.equal(f.elements.watchDayCsvExport.disabled,false);
 assert.match(f.elements.watchReviewQueue.innerHTML,/Received hours: 1 selected day · 0 other dates/);assert.match(f.elements.watchReviewQueue.innerHTML,/data-watch-review="steps"/);assert.match(f.elements.watchReviewQueue.innerHTML,/needs review/);assert.doesNotMatch(f.elements.watchReviewQueue.innerHTML,/777/);
 assert.equal(f.raw,prior);
 f.seed({steps:[step],vitals:[heart,oxygen,{...heart,value:80}],sleep:[sleep]});
 f.run("renderStepTracker();renderVitalTracker();renderWatchDaySummary()");
 assert.equal(f.elements.healthStepTotal.textContent,"0 steps");assert.doesNotMatch(f.elements.watchVitalHistory.innerHTML,/78 bpm|98%/);assert.doesNotMatch(f.elements.watchOxygenHistory.innerHTML,/78 bpm|98%/);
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
test("overview rings describe distinct reported hours, and workout totals only sum known selected-day watch sessions",()=>{
 const f=fixture(),old="2027-01-01",sport={source:"ute-watch",observedAt:1000,start:day+"T12:34:56",mode:5,spanSeconds:500,durationSeconds:450,steps:50,kcal:49,distanceMeters:1234,jumps:null,avgHr:78,minHr:71,maxHr:99};
 f.seed({steps:[step,{...step,hour:4,steps:450},{...step,date:old,hour:1,steps:900}],vitals:[heart,{...heart,time:"09:10",value:79},{...heart,time:"14:00",value:80},oxygen],sleep:[sleep],watchSports:[sport,{...sport,start:day+"T13:00:00",distanceMeters:null,kcal:0},{...sport,start:old+"T10:00:00",distanceMeters:9999,kcal:500}]});
 const m=f.run("watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,14,10))");
 assert.deepEqual(Array.from(m.coverage,r=>r.count),[2,2,1]);assert.equal(m.rows.steps.value,"450");assert.equal(m.distance.value,"1.23 km");assert.equal(m.distance.note,"1/2 sessions reported");assert.equal(m.energy.value,"49 kcal");assert.equal(m.energy.note,"2/2 sessions reported");assert.equal(m.plots.heart.points.length,3);assert.equal(m.sleep.total,320);
 const html=f.run("watchOverviewMarkup(watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,14,10)))");assert.match(html,/stroke-dasharray="2 24"/);assert.match(html,/No saved step readings within this window/);assert.match(html,/watch-overview-rings[\s\S]*watch-ring-legend[\s\S]*Step hours/);assert.match(html,/Rings and totals refer to the selected day, not goals/);assert.match(html,/Not verified · development tests only/);assert.doesNotMatch(html,/9999|500 kcal/);assert.match(html,/data-overview-detail="heart"/);
});
test("overview suppresses damaged/future values and never invents missing coverage or totals",()=>{
 const f=fixture();f.seed({steps:[step,{...step,steps:999}],vitals:[heart,{...heart,value:101}],sleep:"damaged",watchSports:[]});
 let m=f.run("watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay)");assert.equal(m.rows.steps.value,"—");assert.equal(m.coverage[0].label,"Unavailable");assert.equal(m.coverage[1].label,"Unavailable");assert.equal(m.distance.value,"—");assert.equal(m.distance.note,"Not recorded");assert.equal(m.plots.heart.points.length,0);assert.equal(m.sleep,null);
 f.run("renderWatchDaySummary()");assert.doesNotMatch(f.elements.watchDayMetrics.innerHTML,/stroke-dasharray|999|101 bpm/);
 f.seed({steps:[step],vitals:[heart],sleep:[sleep]});f.run('healthSetDiaryDay("2027-01-03");renderWatchDaySummary()');
 m=f.run("watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay)");assert.ok(Array.from(m.coverage,r=>r.label).every(r=>r==="—"));assert.equal(m.rows.steps.value,"—");assert.equal(m.energy.note,"Choose a saved day");assert.equal(m.plots.heart.points.length,0);assert.match(f.elements.watchDayCoverage.textContent,/today or past dates/);
});

test("recent step chart distinguishes a measured zero, missing hours and actual positive values; no fabricated readings for empty or unreadable history",()=>{
 const f=fixture();f.seed({steps:[step]});const model="watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,3,30))";let m=f.run(model);assert.equal(m.hours.reported,1);let html=f.run("watchOverviewMarkup("+model+")");assert.match(html,/Peak 0 steps/);assert.equal((html.match(/class="watch-step-zero"/g)||[]).length,1);assert.equal((html.match(/class="watch-step-missing"/g)||[]).length,5);assert.doesNotMatch(html,/class="watch-step-reported"/);
 f.seed({steps:[]});html=f.run("watchOverviewMarkup("+model+")");assert.match(html,/No saved step readings within this window/);assert.doesNotMatch(html,/class="watch-step-(reported|zero|missing)"/);
 f.seed({steps:[step,{...step,steps:999}]});html=f.run("watchOverviewMarkup("+model+")");assert.match(html,/Coverage unavailable/);assert.doesNotMatch(html,/class="watch-step-(reported|zero|missing)"|999/);
});
test("current six-hour chart crosses midnight, excludes future-minute and earlier samples, retains selected-day totals",()=>{
 const f=fixture(),old="2027-01-01",v=(date,time,value,metric="heart")=>({source:"ute-watch",date,time,value,metric,observedAt:1000}),h=(date,hour,steps)=>({source:"ute-watch",date,hour,steps,observedAt:1000});
 f.seed({steps:[h(old,19,999),h(old,20,0),h(old,22,300),h(old,23,200),h(day,0,100),h(day,1,50),h(day,2,888)],vitals:[v(old,"19:20",71),v(old,"19:25",72),v(old,"19:35",73),v(old,"23:50",74),v(day,"00:00",75),v(day,"01:25",76),v(day,"01:26",99),v(day,"01:25",98,"oxygen")]});
 f.run('healthSetDiaryDay("2027-01-01")');const model="watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,1,25))",m=f.run(model);
 assert.equal(m.window.from.label,"01/01/2027 19:25");assert.equal(m.window.to.label,"02/01/2027 01:25");
 assert.equal(m.rows.steps.value,"1,499");assert.equal(m.rows.heart.value,"74 bpm");
 assert.deepEqual(Array.from(m.hours.hours,r=>[r.time,r.steps]),[["20:00",0],["21:00",null],["22:00",300],["23:00",200],["00:00",100],["01:00",50]]);
 assert.deepEqual(Array.from(m.plots.heart.points,r=>r.value),[72,73,74,75,76]);assert.deepEqual(Array.from(m.plots.heart.segments,r=>r.length),[2,2,1]);assert.equal(m.plots.oxygen.points.length,1);
 const html=f.run("watchOverviewMarkup("+model+")");assert.match(html,/Latest 6h/);assert.match(html,/01\/01\/2027 19:25 – 02\/01\/2027 01:25/);assert.match(html,/Selected-day reading above/);assert.match(html,/Peak 300 steps/);
 const boundary=f.run("watchRecentStepHours(watchDisplaySnapshot().records.steps,watchRecentWindow(new Date(2027,0,2,1,0)))");assert.deepEqual(Array.from(boundary.hours,r=>r.time),["19:00","20:00","21:00","22:00","23:00","00:00"]);
});
test("freshness uses last actual saved slot, not observation/sync time; dated records and partial hours are honest",()=>{
 const f=fixture(),old="2027-01-01",sport={source:"ute-watch",observedAt:1000,start:old+"T20:15:30",mode:5,spanSeconds:500,durationSeconds:450,steps:50,kcal:49,distanceMeters:1234,jumps:null,avgHr:78,minHr:71,maxHr:99};
 f.seed({steps:[{...step,date:old,hour:17,steps:99},{...step,hour:1,steps:0}],vitals:[{...heart,date:old,time:"18:00",value:78,observedAt:999999},{...heart,time:"01:20",value:79},{...heart,time:"01:30",value:101,observedAt:999999},{...oxygen,date:old,time:"18:00",value:98}],sleep:[{...sleep,date:old}],watchSports:[sport,{...sport,start:day+"T01:25:50"}]});
 const m=f.run("watchFreshnessModel(watchDisplaySnapshot(),watchRecentWindow(new Date(2027,0,2,1,25,10)))");
 assert.equal(m.steps.value,"02/01/2027 01:00");assert.match(m.steps.note,/In latest 6h.*1 reported hour.*partial/);
 assert.equal(m.heart.value,"02/01/2027 01:20");assert.equal(m.heart.tone,"recent");assert.match(m.heart.note,/1 saved sample/);
 assert.equal(m.oxygen.value,"01/01/2027 18:00");assert.equal(m.oxygen.tone,"older");assert.match(m.oxygen.note,/Outside latest 6h/);
 assert.equal(m.sleep.value,"01/01/2027");assert.match(m.sleep.note,/recording time not stored/);
 assert.equal(m.sports.value,"01/01/2027 20:15:30");assert.match(m.sports.note,/not live sync/);
 const html=f.run("watchOverviewMarkup(watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,1,25,10)))");assert.match(html,/Latest saved sample · all saved days/);assert.match(html,/Outside latest 6h/);
});
test("future-time-only, absent and damaged freshness never claim a recent reading",()=>{
 const f=fixture();f.seed({vitals:[{...heart,time:"01:30"}]});
 let m=f.run("watchFreshnessModel(watchDisplaySnapshot(),watchRecentWindow(new Date(2027,0,2,1,25)))");
 assert.equal(m.heart.value,"No saved past record");assert.equal(m.heart.note,"Future-time records excluded");assert.equal(m.oxygen.note,"No comparable saved record");assert.equal(m.steps.tone,"unknown");
 f.seed({vitals:[heart,{...heart,value:101}]});m=f.run("watchFreshnessModel(watchDisplaySnapshot(),watchRecentWindow(new Date(2027,0,2,1,25)))");
 assert.equal(m.heart.value,"History unavailable");assert.equal(m.oxygen.value,"History unavailable");
});
test("metric-specific recorded-date navigation includes real zero, skips empty and unrelated dates, masks damaged history",()=>{
 const f=fixture(),old="2026-12-27",next="2026-12-30",older="2026-12-25";
 f.seed({steps:[{...step,date:older,steps:0},{...step,date:next,steps:123}],vitals:[{...heart,date:old},{...heart,date:next},{...oxygen,date:day}],sleep:[{...sleep,date:"2026-12-31"}]});
 let m=f.run('watchMetricSavedDates(watchDisplaySnapshot(),"heart","2026-12-29")');assert.deepEqual(Array.from(m.dates),[next,old]);assert.equal(m.older,old);assert.equal(m.newer,next);assert.match(m.note,/No saved readings/);
 m=f.run('watchMetricSavedDates(watchDisplaySnapshot(),"steps","2026-12-29")');assert.equal(m.older,older);assert.equal(m.newer,next);assert.equal(m.selected,false);
 m=f.run('watchMetricSavedDates(watchDisplaySnapshot(),"oxygen","2026-12-29")');assert.equal(m.older,"");assert.equal(m.newer,day);
 m=f.run('watchMetricSavedDates(watchDisplaySnapshot(),"heart","2026-12-30")');assert.equal(m.selected,true);assert.match(m.note,/this date has saved readings/);
 f.seed({steps:[{...step,date:older}],vitals:[{...heart,date:old},{...heart,date:old,value:79}]});m=f.run('watchMetricSavedDates(watchDisplaySnapshot(),"heart","2026-12-29")');assert.equal(m.readable,false);assert.equal(m.older,"");assert.equal(m.newer,"");assert.match(m.note,/unavailable/);
 assert.equal(f.run('watchMetricSavedDates(watchDisplaySnapshot(),"steps","2026-12-29").older'),older);
});

test("one clock-aware projection gives hub/detail/CSV the same past slots, including exact seconds and current hour",()=>{
 const f=fixture(),sport={source:"ute-watch",observedAt:1000,start:day+"T10:25:31",mode:5,spanSeconds:500,durationSeconds:450,steps:50,kcal:49,distanceMeters:1234,jumps:null,avgHr:78,minHr:71,maxHr:99};
 f.seed({steps:[{...step,hour:10},{...step,hour:11,steps:999}],vitals:[{...heart,time:"10:25"},{...heart,time:"10:26",value:111},{...oxygen,time:"10:25"}],sleep:[sleep],watchSports:[sport]});
 const raw=f.raw,expr='watchPastDisplay(watchDisplaySnapshot(),new Date(2027,0,2,10,25,30))',past=f.run(expr);
 assert.equal(past.records.steps.length,1);assert.equal(past.records.steps[0].steps,0);assert.equal(past.records.vitals.length,2);assert.equal(past.records.sleep.length,1);assert.equal(past.records.watchSports.length,0);
 assert.equal(f.run('watchFutureCount('+expr+',healthDiaryDay)'),3);
 assert.equal(f.run(expr),past);assert.equal(f.run('watchPastDisplay(watchDisplaySnapshot(),new Date(2027,0,2,10,25,31)).records.watchSports.length'),1);
 const back=f.run(expr);assert.equal(back.records.watchSports.length,0);assert.equal(f.run('watchPastDisplay(watchDisplaySnapshot(),new Date(2027,0,2,10,26,0)).records.vitals.length'),3);
 assert.equal(f.run("watchDisplaySnapshot().records.watchSports.length"),1);assert.equal(f.raw,raw);
 const model=f.run('watchOverviewModel(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,10,25,30))');
 assert.equal(model.rows.steps.value,"0");assert.equal(model.rows.heart.value,"78 bpm");assert.equal(model.rows.sports.value,"—");assert.match(model.rows.sports.detail,/1 future-time record omitted/);
 const csv=f.run('watchDayCsvSelection(watchDisplaySnapshot(),healthDiaryDay,new Date(2027,0,2,10,25,30))');
 assert.equal(csv.futureOmitted,3);assert.ok(csv.rows.some(r=>r[1]==="hourly_steps"&&r[6]===0));assert.ok(!csv.rows.some(r=>r[1]==="workout"||r[6]===999||r[6]===111));
 assert.equal(f.run("watchTransferRecords(JSON.parse(window.localStorage.getItem())).watchSports.length"),1);
});
test("future-only selected day hides summary, date index and CSV; local midnight includes date-only sleep and new hour",async()=>{
 const f=fixture(),old="2027-01-01";
 f.seed({steps:[{...step,date:old,hour:23,steps:25},{...step,hour:1,steps:100}],vitals:[{...heart,time:"00:01"}],sleep:[]});
 f.run("testClock=new NativeDate(2027,0,2,0,0,0).getTime();renderStepTracker();renderVitalTracker();renderWatchDaySummary()");
 assert.equal(f.elements.healthStepTotal.textContent,"No steps recorded");assert.doesNotMatch(f.elements.watchVitalHistory.innerHTML,/78 bpm/);assert.match(f.elements.watchDayCoverage.textContent,/2 future-time records omitted/);
 assert.equal(f.elements.watchDayCsvExport.disabled,true);assert.deepEqual(Array.from(f.run("watchSavedDateIndex(watchPastDisplay())"),r=>r.date),[old]);
 await f.run("exportWatchDayCsv()");assert.equal(f.downloads.length,0);assert.match(f.messages.at(-1),/future-time records/);
 f.seed({steps:[{...step,date:old,hour:23,steps:25},step,{...step,hour:1,steps:100}],vitals:[{...heart,time:"00:01"}],sleep:[sleep]});
 f.run("renderWatchDaySummary()");assert.equal(f.elements.watchDayCsvExport.disabled,false);
 assert.equal(f.run("watchPastDisplay().records.steps.length"),2);assert.equal(f.run("watchPastDisplay().records.sleep.length"),1);assert.equal(f.run("watchPastDisplay().records.vitals.length"),0);
 f.run("testClock+=60000;renderWatchDaySummary();renderVitalTracker()");assert.match(f.elements.watchVitalHistory.innerHTML,/78 bpm/);
});
test("CSV describes omitted future rows and exact local as-of scope; changed cutoff aborts confirmation",async()=>{
 const f=fixture();f.seed({steps:[step,{...step,hour:11,steps:999}],vitals:[{...heart,time:"10:26"}],sleep:[sleep]});
 f.run("testClock=new NativeDate(2027,0,2,10,25,30).getTime()");
 const prior=f.raw;await f.run("exportWatchDayCsv()");
 assert.match(f.confirmations[0],/As of 02\/01\/2027 10:25:30 local time/);assert.match(f.confirmations[0],/2 future-time records omitted.*partial/s);
 assert.match(f.downloads[0].name,/-partial\.csv$/);assert.doesNotMatch(f.downloads[0].text,/999|heart_rate/);assert.equal(f.raw,prior);
 f.change(()=>f.run("testClock+=60000"));await f.run("exportWatchDayCsv()");assert.equal(f.downloads.length,1);
 f.change(null);await f.run("exportWatchDayCsv()");assert.equal(f.downloads.length,2);assert.match(f.downloads[1].text,/heart_rate/);
 f.change(()=>f.run("testClock-=60000"));await f.run("exportWatchDayCsv()");assert.equal(f.downloads.length,2);assert.equal(f.raw,prior);
});
