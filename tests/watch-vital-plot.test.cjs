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
 assert.equal((markup.match(/<circle /g)||[]).length,1);assert.match(markup,/watch-vital-inspection-marker" visibility="hidden"/);assert.equal((markup.match(/class="watch-vital-isolated"/g)||[]).length,3);assert.doesNotMatch(markup,/<polyline|<path/);assert.match(markup,/Gaps are missing data/);
});
test("vital plot handles a flat day, empty day, future date, and distinct units",()=>{
 ctx.rows=[row("10:00",99,{metric:"oxygen"}),row("16:00",99,{metric:"oxygen"}),row("10:00",89,{date:"2027-01-03"})];
 const m=run('watchVitalPlotModel(rows,"oxygen","2027-01-02")');assert.equal(m.min,99);assert.equal(m.max,99);assert.equal(m.low,98);assert.equal(m.high,100);assert.ok(m.points.every(p=>p.y===48));
 assert.equal(run('watchVitalPlotModel(rows,"heart","2027-01-03")').points.length,0);
 assert.equal(vm.runInContext('watchVitalPlotMarkup(rows,"heart","2027-01-02")',ctx),"");
 assert.match(vm.runInContext('watchVitalPlotMarkup(rows,"oxygen","2027-01-02")',ctx),/99% to 99%/);
});

test("dense 10-minute history keeps all exact samples, splits missing intervals, and renders one hidden active marker",()=>{
 ctx.rows=Array.from({length:144},(_,i)=>row(String(Math.floor(i/6)).padStart(2,"0")+":"+String(i%6*10).padStart(2,"0"),70+(i%15))).filter(r=>r.time!=="12:00"&&r.time!=="12:10");
 let m=run('watchVitalPlotModel(rows,"heart","2027-01-02")');assert.equal(m.points.length,142);assert.deepEqual(m.segments.map(r=>r.length),[72,70]);assert.equal(m.segments[0].at(-1).time,"11:50");assert.equal(m.segments[1][0].time,"12:20");
 const markup=vm.runInContext('watchVitalPlotMarkup(rows,"heart","2027-01-02")',ctx);assert.equal((markup.match(/<polyline/g)||[]).length,2);assert.equal((markup.match(/<circle /g)||[]).length,1);assert.match(markup,/aria-valuemax="142"/);assert.match(markup,/visibility="hidden"/);
 assert.equal(run('watchVitalNearestIndex(watchVitalPlotModel(rows,"heart","2027-01-02").points,725)'),71);
 assert.equal(run('watchVitalNearestIndex(watchVitalPlotModel(rows,"heart","2027-01-02").points,737)'),72);
});
test("keyboard inspection selects exact saved samples with only one marker and no made-up gap values",()=>{
 const attrs={},output={textContent:""},guide={setAttribute(k,v){this[k]=v}},dot={setAttribute(k,v){this[k]=v}},marker={setAttribute(k,v){this[k]=v},querySelector:k=>k==="line"?guide:dot};
 ctx.el={dataset:{vitalMetric:"oxygen",low:"96",high:"99",samples:"0:97,10:98,720:99"},querySelector:k=>k===".watch-vital-inspection-marker"?marker:null,parentElement:{querySelector:()=>output},setAttribute(k,v){attrs[k]=v}};
 ctx.event={key:"Home",preventDefault(){}};vm.runInContext("watchVitalInspectKey(el,event)",ctx);assert.equal(output.textContent,"00:00 · 97% · saved sample 1 of 3");assert.equal(attrs["aria-valuenow"],"1");assert.equal(marker.visibility,"visible");
 ctx.event.key="ArrowRight";vm.runInContext("watchVitalInspectKey(el,event)",ctx);assert.equal(output.textContent,"00:10 · 98% · saved sample 2 of 3");
 vm.runInContext("watchVitalInspectKey(el,event)",ctx);assert.equal(output.textContent,"12:00 · 99% · saved sample 3 of 3");
 ctx.event.key="Escape";vm.runInContext("watchVitalInspectKey(el,event)",ctx);assert.equal(marker.visibility,"hidden");assert.equal(output.textContent,"Select an actual saved sample");
});
