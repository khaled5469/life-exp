const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const today="2027-01-02",old="2027-01-01";
const metric=(id,count,latest,days,extra={})=>({id,count,latest,days,missing:0,invalid:0,duplicate:0,conflict:0,future:0,old:0,...extra});
const specimen={interval:10,quality:"partial",metrics:[
 metric("mood",9,{date:today,time:"00:00",value:0},[{date:old,count:8,negative:2,peaceful:3,positive:3},{date:today,count:1,negative:1,peaceful:0,positive:0}],{missing:2,invalid:1}),
 metric("stress",8,{date:today,time:"00:00",value:40},[{date:old,count:7,min:1,max:100,mean:49},{date:today,count:1,min:40,max:40,mean:40}],{missing:3,invalid:1}),
 metric("fatigue",8,{date:today,time:"00:00",value:50},[{date:old,count:7,min:1,max:100,mean:55},{date:today,count:1,min:50,max:50,mean:50}],{missing:3,invalid:1})
]};
function fixture(){
 let login=true,raw=JSON.stringify(specimen),calls=0,writes=0;const elements={},dialogs=[];
 const ctx=vm.createContext({window:{LifeExpAndroid:{getStressHistoryPreview:()=>raw,openWatchFunction:()=>calls++}},KEY_LOGIN:"login",lifeDateToday:()=>today,storageGet:k=>k==="login"&&login?"true":null,storageSet:()=>writes++,lifeEscape:s=>String(s).replace(/[<>]/g,""),lifeOpenDialog:(title,body)=>dialogs.push({title,body}),lifeToast:()=>{},document:{getElementById:id=>elements[id]??={textContent:"",disabled:false}}});
 vm.runInContext(src,ctx);
 vm.runInContext("const NativeDate=Date;Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[new NativeDate(2027,0,2,12,0).getTime()]))}}",ctx);
 return {ctx,elements,dialogs,run:s=>vm.runInContext(s,ctx),seed:v=>raw=JSON.stringify(v),logout:()=>login=false,pwa:()=>delete ctx.window.LifeExpAndroid,get calls(){return calls},get writes(){return writes}};
}
test("private watch stress preview renders category zero, numeric samples and daily summaries without saving",()=>{
 const f=fixture(),p=f.run("watchStressPreview()");assert.equal(p.metrics[0].latest.value,0);assert.equal(p.metrics[1].latest.value,40);
 f.run("renderStressHistoryPreviewStatus();openStressHistoryPreview()");
 assert.equal(f.elements.watchStressCompare.disabled,false);assert.match(f.elements.watchStressPreviewStatus.textContent,/Stress score: 8/);assert.doesNotMatch(f.elements.watchStressPreviewStatus.textContent,/2027-01-02|40/);
 const body=f.dialogs[0].body;assert.match(body,/Latest · 2027-01-02 00:00 · Negative/);assert.match(body,/Latest · 2027-01-02 00:00 · 40/);assert.match(body,/Peaceful 3/);assert.match(body,/Partial or incomplete samples/);assert.match(body,/Nothing is saved or uploaded/);assert.doesNotMatch(body,/onclick=.*[Ss]ave|Copy report/);
 assert.equal(f.calls,0);assert.equal(f.writes,0);
});
test("malformed summaries, unsupported cadence/codes, impossible counts and future slots are withheld",()=>{
 for(const mutate of [
  p=>p.interval=15,p=>p.quality="checked",p=>p.metrics[0].latest.value=3,p=>p.metrics[1].latest.value=0,
  p=>p.metrics[2].latest.time="12:05",p=>p.metrics[2].latest.time="00:01",p=>p.metrics[0].days[1].negative=0,
  p=>p.metrics[1].days[1].mean=101,p=>p.metrics[1].count=7,p=>p.metrics[2].days[0].date=today,
  p=>p.metrics[0].latest.date="2027-01-03",p=>p.metrics[0].latest.value=2,p=>p.metrics[1].future=-1
 ]){
  const f=fixture(),v=JSON.parse(JSON.stringify(specimen));mutate(v);f.seed(v);assert.equal(f.run("watchStressPreview()"),null);f.run("renderStressHistoryPreviewStatus();openStressHistoryPreview()");assert.equal(f.elements.watchStressCompare.disabled,true);assert.equal(f.dialogs.length,0);assert.equal(f.writes,0);
 }
});
test("PWA and signed-out users cannot view private stress history",()=>{
 const f=fixture();f.pwa();f.run("renderStressHistoryPreviewStatus();openStressHistoryPreview()");assert.equal(f.elements.watchStressCompare.disabled,true);assert.match(f.elements.watchStressPreviewStatus.textContent,/updated Android APK/);assert.equal(f.dialogs.length,0);
 const g=fixture();g.logout();g.run("openStressHistoryPreview()");assert.equal(g.dialogs.length,0);assert.equal(g.calls,0);
});
