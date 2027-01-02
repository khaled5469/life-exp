const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const T=1798884000000,MIN=60000,link={available:true,active:true,state:"connected"};
const series=(values,spacing=24*MIN,segment=1,from=T)=>values.map((percent,i)=>({at:from+i*spacing,percent,segment}));
function fixture(){
 let login=true,revision=0,data={status:"ready",samples:series([100,99,99,98,98,96])},reads=0,writes=0,commands=0;
 const elements={},bridge={getWatchBatteryHistoryRevision:()=>revision,getWatchBatteryHistory:()=>{reads++;return JSON.stringify(data)},requestAutoWatchSync:()=>commands++};
 const ctx=vm.createContext({window:{LifeExpAndroid:bridge},KEY_LOGIN:"login",storageGet:k=>k==="login"&&login?"true":null,lifeDateToday:()=>"2027-01-02",storageSet:()=>writes++,lifeEscape:s=>String(s),document:{getElementById:id=>elements[id]??={textContent:"",innerHTML:""}}});
 vm.runInContext(src,ctx);ctx.link=link;ctx.T=T;ctx.MIN=MIN;
 return {ctx,elements,bridge,run:code=>vm.runInContext(code,ctx),seed:v=>{data=v;revision++},get reads(){return reads},get writes(){return writes},get commands(){return commands},logout:()=>login=false,pwa:()=>delete ctx.window.LifeExpAndroid};
}
test("observed decline learns average and rough remaining time without a fixed rating; actual zero preserved",()=>{
 const f=fixture(),samples=series([100,99,99,98,98,96]);f.ctx.data={status:"ready",samples};f.ctx.now=samples.at(-1).at;
 const m=f.run("watchBatteryEstimate(data,link,now)");
 assert.equal(m.count,6);assert.equal(m.span,2*60*MIN);assert.equal(m.drop,4);assert.equal(m.rate,2);assert.equal(m.remaining,48*60*MIN);assert.match(m.reason,/time to 0%.*Charge earlier/);
 f.ctx.data={status:"ready",samples:series([4,4,3,2,1,0])};assert.equal(f.run("watchBatteryEstimate(data,link,now).last.percent"),0);assert.equal(f.run("watchBatteryEstimate(data,link,now).remaining"),null);assert.match(f.run("watchBatteryEstimate(data,link,now).reason"),/reported 0%/);
});
test("insufficient, flat, charge increase, long gap, stale, disconnected and clock rollback never invent forecast",()=>{
 const f=fixture();
 for(const values of [[100,100,100,100,100,100],[100,99,98],[100,99,98,97,96,100],[100,99,99,99,99,99],[100,99,99,99,98,98]]){
  const samples=series(values);f.ctx.data={status:"ready",samples};f.ctx.now=samples.at(-1).at;
  assert.equal(f.run("watchBatteryEstimate(data,link,now).remaining"),null,values.join(","));
 }
 let samples=series([100,99,99,98,98,96]);f.ctx.data={status:"ready",samples};f.ctx.now=samples.at(-1).at+46*MIN;assert.match(f.run("watchBatteryEstimate(data,link,now).reason"),/stale/);
 f.ctx.now=samples.at(-1).at-1;assert.match(f.run("watchBatteryEstimate(data,link,now).reason"),/clock changed/);
 f.ctx.now=samples.at(-1).at;assert.equal(f.run("watchBatteryEstimate(data,{available:true,active:false,state:'unavailable'},now).remaining"),null);
 samples=[...samples,...series([95,94],24*MIN,2,samples.at(-1).at+3*60*MIN)];f.ctx.data={status:"ready",samples};f.ctx.now=samples.at(-1).at;assert.match(f.run("watchBatteryEstimate(data,link,now).reason"),/gap or clock change/);
 assert.equal(f.run("watchBatteryEstimate(data,link,now).remaining"),null);
 f.ctx.data={status:"storage-error",samples};assert.match(f.run("watchBatteryEstimate(data,link,now).reason"),/storage is unavailable/);
});
test("battery history bridge validates schema, caches only revision, PWA/logout unavailable, no writes/commands",()=>{
 const f=fixture();assert.equal(f.run("watchBatteryHistory().samples.length"),6);assert.equal(f.reads,1);f.run("watchBatteryHistory()");assert.equal(f.reads,1);
 f.seed({status:"ready",samples:series([81,80,79])});assert.equal(f.run("watchBatteryHistory().samples.length"),3);assert.equal(f.reads,2);
 for(const data of [
  {status:"unknown",samples:[]},{status:"ready",samples:[{at:T,percent:101,segment:1}]},
  {status:"ready",samples:[{at:T,percent:"80",segment:1}]},{status:"ready",samples:[{at:T,percent:0,segment:1},{at:T,percent:1,segment:1}]},
  {status:"ready",samples:[{at:T,percent:0,segment:2},{at:T-1,percent:1,segment:1}]},
  {status:"ready",samples:series([80,79],3*60*MIN)}
 ]){f.seed(data);assert.equal(f.run("watchBatteryHistory()"),null)}
 f.seed({status:"ready",samples:[{at:T,percent:0,segment:1},{at:T-1,percent:1,segment:2}]});assert.equal(f.run("watchBatteryHistory().samples.length"),2);
 f.pwa();assert.equal(f.run("watchBatteryHistory()"),null);f.ctx.window.LifeExpAndroid=f.bridge;f.logout();assert.equal(f.run("watchBatteryHistory()"),null);
 assert.equal(f.commands,0);assert.equal(f.writes,0);
});
