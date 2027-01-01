const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({});
for(const [a,b] of [["function healthStepDaily(","/* Reviewed UTE"],["function healthVitalDaily(","function healthStepPreview("],["function healthSleepDuration(","function healthSleepDetail("],["function watchDayModel(","function selectSavedWatchDay("]])vm.runInContext(src.slice(src.indexOf(a),src.indexOf(b)),ctx);
const date="2027-01-01",today=date;
const model=(diary,d=date)=>{Object.assign(ctx,{diary,date:d,today});return JSON.parse(JSON.stringify(vm.runInContext("watchDayModel(diary,date,today)",ctx)))};
const empty={steps:[],vitals:[],sleep:[],watchSports:[]};
test("watch day distinguishes missing readings from a reported zero and latest from mean",()=>{
 const diary={...empty,steps:[{date,hour:0,steps:0,observedAt:1}],vitals:[{date,metric:"heart",time:"09:00",value:72},{date,metric:"heart",time:"08:00",value:90}],sleep:[{date,deep:30,light:200,rem:60,awake:15}],watchSports:[{start:date+"T08:00:00"}]};
 const m=model(diary);assert.deepEqual(m.rows.map(r=>r.value),["0","72 bpm","—","4h 50m","1"]);assert.equal(m.count,4);assert.match(m.rows[0].detail,/1 of 24/);assert.match(m.rows[1].detail,/Latest 09:00/);
});
test("older/newer dates skip empty days, future records, and unrelated manual diary data",()=>{
 const d={...empty,steps:[{date:"2026-12-25",steps:5,observedAt:1},{date:"2027-01-02",steps:100,observedAt:1}],vitals:[{date:"2026-12-31",metric:"oxygen",time:"12:00",value:98}],sleep:[{date:"2026-12-29",deep:1,light:2,rem:3,awake:4}],watchSports:[{start:"2026-12-30T01:00:00"}],entries:[{date}]};
 let m=model(d,"2026-12-29");assert.equal(m.older,"2026-12-25");assert.equal(m.newer,"2026-12-30");
 m=model(d);assert.equal(m.older,"2026-12-31");assert.equal(m.newer,"");assert.equal(m.count,0);assert.ok(m.rows.every(r=>r.value==="—"&&!r.available));assert.equal(model(empty).older,"");
});
