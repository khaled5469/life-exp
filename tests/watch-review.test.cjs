const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({});
vm.runInContext(src.slice(src.indexOf("function watchReviewModel("),src.indexOf("function renderWatchReviewQueue(")),ctx);
const date="2027-01-01";
test("review queue distinguishes pending native imports from already saved day counts",()=>{
 ctx.diary={steps:[{date},{date:"2026-12-31"}],vitals:[{date,metric:"heart"},{date,metric:"oxygen"},{date:"2026-12-31",metric:"heart"}],sleep:[{date}],watchSports:[{start:date+"T10:00:00"}]};ctx.date=date;
 ctx.previews={steps:{records:[1,2]},heart:null,oxygen:{records:[1]},sleep:null,sports:null};
 const rows=JSON.parse(JSON.stringify(vm.runInContext("watchReviewModel(diary,date,previews)",ctx)));
 assert.deepEqual(rows.map(r=>[r.id,r.pending,r.saved,r.status]),[["steps",2,1,"Ready to review"],["heart",0,1,"Saved for selected day"],["oxygen",1,1,"Ready to review"],["sleep",0,1,"Saved for selected day"],["sports",0,1,"Saved for selected day"]]);
});
test("missing data is not zero and unrelated date records never count as selected date",()=>{
 ctx.diary={steps:[],vitals:[{date:"2026-12-31",metric:"heart"}],sleep:[],watchSports:[]};ctx.previews={};ctx.date=date;
 const rows=JSON.parse(JSON.stringify(vm.runInContext("watchReviewModel(diary,date,previews)",ctx)));
 assert.equal(rows.length,5);assert.ok(rows.every(r=>r.status==="No saved data"&&r.detail==="No records for selected day"&&r.pending===0));
});
