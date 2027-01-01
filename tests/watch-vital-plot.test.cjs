const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({lifeDateToday:()=>"2027-01-02",lifeEscape:s=>String(s)});
const block=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
for(const [a,b] of [["function lifeValidDate(","function healthDiaryLoad("],["function healthVitalValid(","function healthStepPreview("],["function healthVitalName(","function renderVitalTracker("]])vm.runInContext(block(a,b),ctx);
const row=(time,value,over={})=>({source:"ute-watch",metric:"heart",date:"2027-01-02",time,value,observedAt:100,...over});
const run=(code)=>JSON.parse(JSON.stringify(vm.runInContext(code,ctx)));
test("vital plot validates and deduplicates actual local minutes without filling gaps",()=>{
 ctx.rows=[row("00:00",81),row("07:13",82),row("07:13",85,{observedAt:101}),row("23:59",90),row("12:00",999),row("03:00",87,{date:"2027-01-01"}),row("24:00",80),row("10:00",98,{metric:"oxygen"})];
 const m=run('watchVitalPlotModel(rows,"heart","2027-01-02")');
 assert.deepEqual(m.points.map(p=>[p.minute,p.value]),[[0,81],[433,85],[1439,90]]);
 assert.equal(m.min,81);assert.equal(m.max,90);assert.equal(m.points[0].x,8);assert.ok(m.points[2].x<292);
 const markup=vm.runInContext('watchVitalPlotMarkup(rows,"heart","2027-01-02")',ctx);
 assert.equal((markup.match(/<circle /g)||[]).length,3);assert.doesNotMatch(markup,/<polyline|<path/);assert.match(markup,/gaps are missing data/);
});
test("vital plot handles a flat day, empty day, future date, and distinct units",()=>{
 ctx.rows=[row("10:00",99,{metric:"oxygen"}),row("16:00",99,{metric:"oxygen"}),row("10:00",89,{date:"2027-01-03"})];
 const m=run('watchVitalPlotModel(rows,"oxygen","2027-01-02")');assert.equal(m.min,99);assert.equal(m.max,99);assert.equal(m.low,98);assert.equal(m.high,100);assert.ok(m.points.every(p=>p.y===48));
 assert.equal(run('watchVitalPlotModel(rows,"heart","2027-01-03")').points.length,0);
 assert.equal(vm.runInContext('watchVitalPlotMarkup(rows,"heart","2027-01-02")',ctx),"");
 assert.match(vm.runInContext('watchVitalPlotMarkup(rows,"oxygen","2027-01-02")',ctx),/99% to 99%/);
});
