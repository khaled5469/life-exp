const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
function fixture(native=false){
 let screen="settingsScreen",hidden=false,auth="true",account='{"username":"synthetic"}',timer=0;
 const elements={},events={},calls=[],timers=new Map();let success,error;
 const ctx=vm.createContext({KEY_LOGIN:"login",KEY_ACCOUNT:"account",storageGet:k=>k==="login"?auth:null,get activeScreenId(){return screen},
 lifeIsLocalStorageEvent:()=>true,document:{get hidden(){return hidden},getElementById:id=>elements[id]??=( {disabled:false,hidden:true,textContent:""} ),addEventListener:(k,fn)=>events[k]=fn},
 window:{localStorage:{getItem:k=>k==="account"?account:null},crypto:{getRandomValues:a=>a.fill(1)},addEventListener:(k,fn)=>events[k]=fn},
 navigator:{geolocation:{getCurrentPosition:(ok,no,opts)=>{calls.push(["browser",opts]);success=ok;error=no}}},
 setTimeout:fn=>{timers.set(++timer,fn);return timer},clearTimeout:id=>timers.delete(id)});
 if(native)ctx.window.LifeExpAndroid={requestLocationFix:id=>calls.push(["native",id]),cancelLocationFix:id=>calls.push(["cancel",id])};
 vm.runInContext(read("assets/location-core.js")+"\n"+read("assets/location-capture.js"),ctx);
 return {run:s=>vm.runInContext(s,ctx),elements,calls,events,timers,fire:(p)=>success(p),fail:c=>error({code:c}),set screen(v){screen=v},set hidden(v){hidden=v},set auth(v){auth=v},set account(v){account=v}};
}
const fresh=()=>({coords:{latitude:1.23,longitude:45.67,accuracy:25,altitude:10,speed:3},timestamp:Date.now()});
test("No automatic capture on settings open, resume, scripted click or signed-out account",()=>{
 const f=fixture();f.run("lifeLocationScreenChanged('settingsScreen')");f.events.visibilitychange();
 assert.equal(f.run("lifeLocationRequest({isTrusted:false})"),false);assert.equal(f.calls.length,0);
 f.auth="false";assert.equal(f.run("lifeLocationRequest({isTrusted:true})"),false);assert.equal(f.calls.length,0);
});
test("Explicit browser capture obtains one fresh fix, discards it on navigation, ignores late callbacks and preserves no private fields",()=>{
 const f=fixture();assert.equal(f.run("lifeLocationRequest({isTrusted:true})"),true);assert.equal(f.calls.length,1);
 assert.equal(f.run("lifeLocationRequest({isTrusted:true})"),false);f.fire(fresh());
 assert.equal(f.run("lifeLocationPreview.accuracy"),25);assert.equal(f.run("Object.hasOwn(lifeLocationPreview,'altitude')"),false);
 assert.match(f.elements.lifeLocationStatus.textContent,/Not saved/);
 f.screen="dashboardScreen";f.run("lifeLocationScreenChanged('dashboardScreen')");assert.equal(f.run("lifeLocationPreview"),null);assert.equal(f.elements.lifeLocationPreview.textContent,"");
 f.fire(fresh());assert.equal(f.run("lifeLocationPreview"),null);
});
test("Browser denial, invalid fix, visibility and account changes are fail-closed",()=>{
 const f=fixture();f.run("lifeLocationRequest({isTrusted:true})");f.fail(1);assert.match(f.elements.lifeLocationStatus.textContent,/not granted/);
 f.run("lifeLocationRequest({isTrusted:true})");f.fire({...fresh(),timestamp:Date.now()-100000});assert.equal(f.run("lifeLocationPreview"),null);
 f.run("lifeLocationRequest({isTrusted:true})");f.hidden=true;f.events.visibilitychange();f.fire(fresh());assert.equal(f.run("lifeLocationPreview"),null);
 f.hidden=false;f.events.visibilitychange();f.run("lifeLocationRequest({isTrusted:true})");f.account='{"username":"different"}';f.fire(fresh());assert.equal(f.run("lifeLocationPreview"),null);
});
test("Native request is isolated from the browser; matching token only, cancelled and timed-out callbacks cannot show data",()=>{
 const f=fixture(true);f.run("lifeLocationRequest({isTrusted:true})");const token=f.calls[0][1];
 assert.match(token,/^[a-f0-9]{32}$/);assert.equal(f.calls[0][0],"native");
 assert.equal(f.run("lifeLocationNativeResult('wrong',{status:'ok'})"),false);
 f.run("lifeLocationDiscard()");assert.deepEqual(f.calls[1],["cancel",token]);assert.equal(f.run("lifeLocationPreview"),null);
 assert.equal(f.run("lifeLocationNativeResult('"+token+"',{status:'ok'})"),false);
 f.run("lifeLocationRequest({isTrusted:true})");const cb=[...f.timers.values()][0];cb();
 assert.equal(f.calls.at(-1)[0],"cancel");assert.match(f.elements.lifeLocationStatus.textContent,/timed out/);
});
test("Native permission denied and approximate fix have explicit safe states",()=>{
 const f=fixture(true);f.run("lifeLocationRequest({isTrusted:true})");const token=f.calls[0][1];
 f.run("lifeLocationNativeResult('"+token+"',{status:'denied'})");assert.match(f.elements.lifeLocationStatus.textContent,/not granted/);
 f.run("lifeLocationRequest({isTrusted:true})");const p=fresh();p.coords.accuracy=1200;
 assert.equal(f.run("lifeLocationNativeResult('"+token+"',"+JSON.stringify({...p,status:"ok"})+")"),true);
 assert.match(f.elements.lifeLocationStatus.textContent,/Approximate location received/);
 f.events.pagehide();assert.equal(f.run("lifeLocationPreview"),null);
});
test("Native geolocation disabled; explicit bridge, foreground permissions, no background permission or persistence",()=>{
 const m=read("android/AndroidManifest.xml"),java=read("android/src/com/aesterisk/lifeexp/MainActivity.java"),capture=read("android/src/com/aesterisk/lifeexp/ForegroundLocationCapture.java"),js=read("assets/location-capture.js");
 assert.match(m,/ACCESS_COARSE_LOCATION/);assert.match(m,/ACCESS_FINE_LOCATION/);assert.doesNotMatch(m,/ACCESS_BACKGROUND_LOCATION|FOREGROUND_SERVICE_LOCATION/);
 assert.match(java,/setGeolocationEnabled\(false\)/);assert.match(java,/foreground&&web!=null&&START_URL.equals\(web.getUrl\(\)\)/);
 assert.match(capture,/requestPermissions\(new String\[\]/);assert.match(capture,/removeUpdates\(listener\)/);
 assert.doesNotMatch(capture,/SharedPreferences|FileOutputStream|HttpURLConnection|Log\./);
 assert.doesNotMatch(js,/localStorage\.setItem|storageSet\(|fetch\(|XMLHttpRequest|watchPosition\(/);
});
function expenseFixture(native=false){
 const f=fixture(native);f.screen="cashFlowScreen";
 f.run('let cfTransactionSaving=false,cfTransactionReview={kind:"regular",scope:"personal",old:null,form:{isConnected:true},blocked:false};function cfReviewIsLive(r){return r===cfTransactionReview&&r.form.isConnected&&storageGet(KEY_LOGIN)==="true"}');
 f.elements.cfFormType={value:"expense"};f.run("lifeExpenseLocationInit(cfTransactionReview)");
 return f;
}
test("expense location is explicit and stays in this reviewed draft, not Settings or diary",()=>{
 const f=expenseFixture();assert.equal(f.run("lifeExpenseLocationStart({isTrusted:false})"),false);
 assert.equal(f.run("lifeExpenseLocationStart({isTrusted:true})"),true);
 assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').ok"),false);
 f.fire(fresh());assert.equal(f.run("lifeLocationPreview"),null);
 assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').fix.latitude"),1.23);
 assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'income').ok"),false);
 f.run("lifeExpenseLocationRemove({isTrusted:true})");assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').fix"),undefined);
});
test("old location persists until explicitly removed, new draft dropped on hidden and account mismatch",()=>{
 const f=expenseFixture();f.run("cfTransactionReview.old={locationTag:LifeLocationCore.normalizePosition("+JSON.stringify(fresh())+",Date.now())};lifeExpenseLocationInit(cfTransactionReview)");
 assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').fix.latitude"),1.23);
 f.run("lifeExpenseLocationRemove({isTrusted:true})");assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').fix"),undefined);
 f.hidden=true;f.events.visibilitychange();f.hidden=false;f.events.visibilitychange();assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').fix.latitude"),1.23);
 f.account='{"username":"different"}';assert.equal(f.run("lifeExpenseLocationForSave(cfTransactionReview,'expense').ok"),false);
});
test("changing transaction type, closing or losing account invalidates pending native request",()=>{
 const f=expenseFixture(true);f.run("lifeExpenseLocationStart({isTrusted:true})");const token=f.calls.at(-1)[1];
 f.elements.cfFormType.value="income";f.run("lifeExpenseLocationTypeChanged()");assert.equal(f.calls.at(-1)[0],"cancel");assert.equal(f.run("lifeLocationNativeResult('"+token+"',"+JSON.stringify({...fresh(),status:"ok"})+")"),false);
 f.elements.cfFormType.value="expense";f.run("lifeExpenseLocationStart({isTrusted:true})");f.run("lifeExpenseLocationClose()");assert.equal(f.calls.at(-1)[0],"cancel");
 f.run("lifeExpenseLocationStart({isTrusted:true})");f.account='{"username":"other"}';assert.equal(f.run("lifeLocationNativeResult('"+token+"',"+JSON.stringify({...fresh(),status:"ok"})+")"),false);
 assert.equal(f.run("lifeExpenseLocationEffective(cfTransactionReview)"),undefined);
});
test("navigating directly to Settings cancels an expense request and clears unsaved context",()=>{
 const f=expenseFixture(true);f.run("lifeExpenseLocationStart({isTrusted:true})");f.screen="settingsScreen";f.run("lifeLocationScreenChanged('settingsScreen')");assert.equal(f.calls.at(-1)[0],"cancel");assert.equal(f.run("lifeLocationPending"),null);assert.equal(f.run("lifeLocationPreview"),null);
});
