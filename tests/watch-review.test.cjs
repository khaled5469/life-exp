const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({});
vm.runInContext(src.slice(src.indexOf("function watchReviewModel("),src.indexOf("function renderWatchReviewQueue(")),ctx);
const date="2027-01-01";
test("review queue distinguishes pending native imports from already saved day counts",()=>{
 ctx.diary={steps:[{date},{date:"2026-12-31"}],vitals:[{date,metric:"heart"},{date,metric:"oxygen"},{date:"2026-12-31",metric:"heart"}],sleep:[{date}],watchSports:[{start:date+"T10:00:00"}]};ctx.date=date;
 ctx.previews={steps:{records:[{date},{date:"2026-12-31"}]},heart:null,oxygen:{records:[{date}]},sleep:null,sports:null};
 const rows=JSON.parse(JSON.stringify(vm.runInContext("watchReviewModel(diary,date,previews)",ctx)));
 assert.deepEqual(rows.map(r=>[r.id,r.pending,r.saved,r.status]),[["steps",2,1,"Ready to review"],["heart",0,1,"Saved for selected day"],["oxygen",1,1,"Ready to review"],["sleep",0,1,"Saved for selected day"],["sports",0,1,"Saved for selected day"]]);
});
test("missing data is not zero and unrelated date records never count as selected date",()=>{
 ctx.diary={steps:[],vitals:[{date:"2026-12-31",metric:"heart"}],sleep:[],watchSports:[]};ctx.previews={};ctx.date=date;
 const rows=JSON.parse(JSON.stringify(vm.runInContext("watchReviewModel(diary,date,previews)",ctx)));
 assert.equal(rows.length,5);assert.ok(rows.every(r=>r.status==="No saved data"&&r.detail==="No records for selected day"&&r.pending===0));
});

test("preview counts and date spans follow selected day across all five types",()=>{
 ctx.diary={steps:[],vitals:[],sleep:[],watchSports:[]};
 const past="2026-12-27";ctx.date=date;
 ctx.previews={steps:{records:[{date},{date:past},{date:past}]},heart:{records:[{date:past}]},oxygen:{records:[{date}]},sleep:{records:[{date:past},{date}]},sports:{records:[{start:past+"T23:00:00"},{start:date+"T01:00:00"}]}};
 const read=()=>JSON.parse(JSON.stringify(vm.runInContext("watchReviewModel(diary,date,previews)",ctx)));
 let rows=read();assert.deepEqual(rows.map(r=>[r.pendingSelected,r.pendingOther,r.days,r.first,r.last]),[[1,2,2,past,date],[0,1,1,past,past],[1,0,1,date,date],[1,1,2,past,date],[1,1,2,past,date]]);
 assert.equal(rows[1].status,"Other dates pending");assert.match(rows[0].detail,/Received hours: 1 selected day · 2 other dates · 2 dates/);
 assert.match(rows[1].detail,/Readings: 0 selected day · 1 other dates · 1 date/);assert.doesNotMatch(rows[1].detail,/null/);
 ctx.date="2026-12-30";rows=read();assert.ok(rows.every(r=>r.pendingSelected===0&&r.status==="Other dates pending"));
 ctx.date=past;rows=read();assert.equal(rows[0].pendingSelected,2);assert.equal(rows[4].pendingSelected,1);
});
