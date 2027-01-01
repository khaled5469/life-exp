const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const src=require("./source.cjs").readAppSource(),ctx=vm.createContext({lifeDateToday:()=>"2027-01-02",lifeEscape:s=>String(s)});
const block=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
for(const [a,b] of [["function lifeValidDate(","function healthDiaryLoad("],["const WATCH_SPORT_NAMES=","function healthSportsPreview("],["function watchSportsWeekModel(","function renderSportsTracker("]])vm.runInContext(block(a,b),ctx);
vm.runInContext('function plannerPlusDays(date,days){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}',ctx);
const row=(start,over={})=>({source:"ute-watch",start,mode:9,spanSeconds:1200,durationSeconds:600,steps:123,kcal:null,distanceMeters:null,jumps:null,avgHr:null,minHr:null,maxHr:null,observedAt:100,...over});
const run=code=>JSON.parse(JSON.stringify(vm.runInContext(code,ctx)));
test("saved watch workout week counts local-start dates and only explicitly known durations",()=>{
 ctx.rows=[row("2026-12-27T10:00:00"),row("2026-12-27T10:00:00",{durationSeconds:700,observedAt:101}),row("2027-01-01T23:59:00",{durationSeconds:null}),row("2027-01-02T09:00:00",{durationSeconds:1200}),row("2027-01-03T10:00:00"),row("2026-12-26T10:00:00"),row("2027-01-02T11:00:00",{durationSeconds:1300})];
 const m=run('watchSportsWeekModel(rows,"2027-01-03")');
 assert.equal(m.days.length,7);assert.equal(m.days[0].date,"2026-12-27");assert.equal(m.days[6].date,"2027-01-02");assert.equal(m.sessions,3);assert.equal(m.durationCount,2);assert.equal(m.seconds,1900);assert.equal(m.days[5].durationCount,0);assert.equal(m.days[1].count,0);
 const markup=vm.runInContext('watchSportsWeekMarkup(rows,"2027-01-02")',ctx);
 assert.match(markup,/2 of 3 sessions/);assert.match(markup,/Missing days are not confirmed rest days/);assert.match(markup,/2026-12-28, No saved session/);
});
test("empty and clock-span-only weeks do not imply zero duration",()=>{
 ctx.rows=[];assert.equal(run('watchSportsWeekModel(rows,"2027-01-02")').durationCount,0);assert.match(vm.runInContext('watchSportsWeekMarkup(rows,"2027-01-02")',ctx),/No saved recorded durations/);
 ctx.rows=[row("2027-01-02T10:00:00",{durationSeconds:null})];const m=run('watchSportsWeekModel(rows,"2027-01-02")');assert.equal(m.sessions,1);assert.equal(m.durationCount,0);assert.match(vm.runInContext('watchSportsWeekMarkup(rows,"2027-01-02")',ctx),/No saved recorded durations/);
});
