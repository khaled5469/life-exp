const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path"),L=require("../assets/location-core.js");
const js=fs.readFileSync(path.join(__dirname,"../assets/location-route.js"),"utf8");
function fixture(native=false){
 let now=Date.UTC(2027,0,2,12),screen="healthRouteScreen",hidden=false,account="synthetic",feature=true,id=0,seq=0,success,failed;
 const timers=new Map(),events={},calls=[],store=new Map(),runTimer=(ms)=>{now+=ms;for(const [key,t] of [...timers])if(t.ms===ms){if(!t.repeat)timers.delete(key);t.fn()}};
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 const geo={watchPosition(ok,no,options){success=ok;failed=no;calls.push(["watch",options]);return 0},clearWatch(id){calls.push(["clear",id])}};
 const android={requestRouteLocationFix:id=>calls.push(["native",id]),cancelLocationFix:id=>calls.push(["cancel",id])};
 const ctx=vm.createContext({Date:class extends Date{static now(){return now}},LifeLocationCore:L,LIFE_LOCATION_ROUTES_KEY:"routes",KEY_LOGIN:"login",KEY_ACCOUNT:"account",KEY_PROFILE:"profile",lifeLocationPending:null,lifeSaveBusy:false,lifeLocationAccount:()=>account,lifeFeatureEnabled:()=>feature,lifeIsLocalStorageEvent:()=>true,get activeScreenId(){return screen},localStorage:storage,crypto:{getRandomValues:arr=>arr.fill(++seq)},navigator:{geolocation:geo},window:{LifeExpAndroid:native?android:undefined,addEventListener:(k,f)=>events[k]=f},document:{get hidden(){return hidden},getElementById:()=>null,addEventListener:(k,f)=>events[k]=f},setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id},clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>{timers.set(++id,{fn,ms,repeat:true});return id},clearInterval:id=>timers.delete(id),lifeToast:()=>{}});
 vm.runInContext(js,ctx);const run=s=>vm.runInContext(s,ctx);
 return {run,timers,events,calls,store,runTimer,advance:ms=>now+=ms,fix:(lat=0,lon=0,accuracy=5)=>({status:"ok",coords:{latitude:lat,longitude:lon,accuracy,altitude:200},timestamp:now}),browserFix:(lat,lon)=>success({coords:{latitude:lat,longitude:lon,accuracy:5},timestamp:now}),fail:code=>failed({code}),nativeFix:(token,f)=>{ctx.fix=f;return run("lifeRouteNativeResult("+JSON.stringify(token)+",fix)")},set screen(v){screen=v},set hidden(v){hidden=v},set account(v){account=v},set feature(v){feature=v}};
}
const trusted="{isTrusted:true}";
test("browser route requires trusted start, saves strictly after stop, clears browser watch 0 and no auto writes",()=>{
 const f=fixture();f.run('lifeRouteScreenChanged("healthRouteScreen");lifeRouteStart({isTrusted:false})');assert.equal(f.calls.length,0);f.run("lifeRouteStart("+trusted+")");assert.equal(f.calls.length,1);
 f.browserFix(0,0);f.advance(5000);f.browserFix(0,.0001);assert.equal(f.store.size,0);
 f.run("lifeRouteSave("+trusted+")");assert.equal(f.store.size,0);f.run("lifeRouteStop("+trusted+")");assert.deepEqual(f.calls.at(-1),["clear",0]);
 f.browserFix(0,.0002);f.run("lifeRouteSave("+trusted+")");const rows=JSON.parse(f.store.get("routes"));assert.equal(rows[0].points.length,2);assert.equal(L.validSavedRoutes(rows),true);assert.equal(Object.hasOwn(rows[0].points[0],"altitude"),false);
});
test("native sequential precise bridge uses unique tokens, cancels on pause, ignores late callbacks and never restarts",()=>{
 const f=fixture(true);f.run("lifeRouteStart("+trusted+")");const token=f.calls[0][1];assert.equal(f.calls[0][0],"native");assert.equal(f.nativeFix("wrong",f.fix()),false);
 assert.equal(f.nativeFix(token,f.fix()),true);assert.equal(f.calls.length,1);f.runTimer(10000);const second=f.calls[1][1];assert.notEqual(second,token);
 f.run("lifeRouteNativePaused()");assert.deepEqual(f.calls.at(-1),["cancel",second]);assert.equal(f.nativeFix(second,f.fix(0,.0001)),false);
 f.runTimer(10000);assert.equal(f.calls.length,3);assert.equal(f.run("lifeRouteSession"),null);assert.equal(f.store.size,0);
});
test("native denial clears timers; browser hidden, account switch and loss of eligibility discard without writes",()=>{
 const n=fixture(true);n.run("lifeRouteStart("+trusted+")");assert.equal(n.nativeFix(n.calls[0][1],{status:"denied"}),true);assert.equal(n.timers.size,0);assert.match(n.run("lifeRouteMessage"),/Precise foreground/);assert.equal(n.store.size,0);
 const b=fixture();b.run("lifeRouteStart("+trusted+")");b.hidden=true;b.events.visibilitychange();b.browserFix(0,0);assert.equal(b.run("lifeRouteSession"),null);assert.deepEqual(b.calls.at(-1),["clear",0]);b.hidden=false;b.run("lifeRouteStart("+trusted+")");b.account="different";b.browserFix(0,0);assert.equal(b.run("lifeRouteSession"),null);
 b.run("lifeRouteStart("+trusted+")");b.feature=false;b.runTimer(1000);assert.equal(b.run("lifeRouteSession"),null);assert.equal(b.store.size,0);
});
test("route session stops at time cap without further tracking, late point cannot revive stopped route",()=>{
 const f=fixture();f.run("lifeRouteStart("+trusted+")");f.browserFix(0,0);f.advance(5000);f.browserFix(0,.0001);f.advance(L.MAX_ROUTE_MS);f.runTimer(1000);
 assert.equal(f.run("lifeRouteSession.route.endedAt-lifeRouteSession.route.startedAt"),L.MAX_ROUTE_MS);assert.equal(f.timers.size,0);f.browserFix(0,.0002);assert.equal(f.run("lifeRouteSession.route.points.length"),2);
});
test("transient PWA error does not fabricate points or restart; terminal denial stops capture",()=>{
 const f=fixture();f.run("lifeRouteStart("+trusted+")");f.fail(2);assert.match(f.run("lifeRouteMessage"),/temporarily unavailable/);assert.equal(f.calls.length,1);f.browserFix(0,0);assert.equal(f.run("lifeRouteSession.route.points.length"),1);f.fail(1);assert.deepEqual(f.calls.at(-1),["clear",0]);assert.equal(f.timers.size,0);assert.equal(f.store.size,0);
});
test("route store fails closed on changed bytes and invalid records",()=>{
 const f=fixture();f.run("let captured=lifeRouteRead()");f.store.set("routes","[]");assert.equal(f.run("lifeRouteWrite(captured,[])"),false);f.store.set("routes","bad json");assert.equal(f.run("lifeRouteRead()"),null);f.run("lifeRouteStart("+trusted+")");assert.equal(f.calls.length,0);assert.equal(f.store.get("routes"),"bad json");
});
