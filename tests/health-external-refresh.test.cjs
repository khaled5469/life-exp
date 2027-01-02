const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"../assets",name+".js"),"utf8");
const core=read("core"),cal=read("calendar-eva"),health=read("health"),wearable=read("wearable");
function fixture(){
 let login=true,hidden=false,modal=false,busy=false,active="healthScreen",healthCount=0,dashboardCount=0,logout=0;
 const localStorage={},sessionStorage={},timers=new Map(),handlers={};let nextTimer=0;
 const ctx=vm.createContext({KEY_LOGIN:"login",lifeDateToday:()=>"2027-01-02",storageGet:k=>k==="login"?(login?"true":null):null,
  window:{localStorage,setTimeout(cb){timers.set(++nextTimer,cb);return nextTimer},addEventListener(k,cb){(handlers[k]??=[]).push(cb)}},
  document:{get hidden(){return hidden},getElementById:k=>modal&&["cfModal","lifeDialogOverlay"].includes(k)?{}:null,addEventListener(k,cb){(handlers[k]??=[]).push(cb)}},
  get lifeSaveBusy(){return busy},get activeScreenId(){return active},countHealth(){healthCount++},countDashboard(){dashboardCount++},watchVerificationReset(){},autoWatchResetEvidence(){},cfCloseModal(){},lifeCloseDialog(){},showLogin(){},showScreen(id){active=id;logout++}
 });
 const run=s=>vm.runInContext(s,ctx);
 run(health.slice(0,health.indexOf("function healthDiaryLoad(")));
 run(wearable.slice(wearable.indexOf("const watchDirtyViews="),wearable.indexOf("function watchRefreshVisibleUi(")));
 run("function renderHealthDiary(){countHealth();healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday();watchViewRendered('healthScreen')}function renderMissionDashboard(){countDashboard();watchViewRendered('dashboardScreen')}");
 run(core.slice(core.indexOf("function lifeIsLocalStorageEvent("),core.indexOf('window.addEventListener("popstate"')));
 run(cal.slice(cal.indexOf("function lifeRefreshLocalCalendar("),cal.indexOf("/* Finance hub")));
 const fire=(k,event)=>{for(const cb of handlers[k]||[])cb(event)},storage=(key="life_exp_health_diary_v1",oldValue="old",newValue="new",area=localStorage)=>fire("storage",{key,oldValue,newValue,storageArea:area});
 const flush=()=>{for(const [id,cb] of [...timers]){timers.delete(id);cb()}};
 run("renderHealthDiary()");
 return {run,fire,storage,flush,localStorage,sessionStorage,hidden:v=>hidden=v,modal:v=>modal=v,busy:v=>busy=v,login:v=>login=v,active:v=>active=v,get timers(){return timers.size},get healthCount(){return healthCount},get dashboardCount(){return dashboardCount},get logout(){return logout}};
}
test("local diary events coalesce, ignore unrelated/session storage and unchanged events, retain selected date",()=>{
 const f=fixture();f.run('healthSetDiaryDay("2027-01-01");renderHealthDiary()');
 f.storage("other");f.storage(undefined,"same","same");f.storage(undefined,"old","new",f.sessionStorage);assert.equal(f.timers,0);
 f.storage();f.storage();assert.equal(f.timers,1);assert.equal(f.healthCount,2);
 f.flush();assert.equal(f.healthCount,3);assert.equal(f.timers,0);assert.equal(f.run("healthDiaryDay"),"2027-01-01");
 assert.equal(f.run("watchViewNeedsRefresh('dashboardScreen')"),true);
 f.active("dashboardScreen");f.run("lifeRefreshLocalCalendar()");assert.equal(f.dashboardCount,1);
 f.run("lifeRefreshLocalCalendar()");assert.equal(f.dashboardCount,1);
});
test("dirty local refresh defers until modal/save closes and hidden resume, preserves inactive views",()=>{
 const f=fixture();f.modal(true);f.storage();f.flush();assert.equal(f.healthCount,1);assert.equal(f.timers,1);
 f.modal(false);f.busy(true);f.flush();assert.equal(f.healthCount,1);assert.equal(f.timers,1);
 f.busy(false);f.hidden(true);f.flush();assert.equal(f.healthCount,1);assert.equal(f.timers,0);
 f.storage();assert.equal(f.timers,0);f.hidden(false);f.fire("visibilitychange");
 assert.equal(f.healthCount,2);assert.equal(f.timers,0);
 f.active("financeScreen");f.storage();assert.equal(f.timers,0);
 f.active("healthScreen");f.run("healthRefreshSelectedView()");assert.equal(f.healthCount,3);
});
test("diary-only removal keeps navigation while full storage clear logs out; signed out events never repaint",()=>{
 const f=fixture();f.storage(undefined,"data",null);f.flush();assert.equal(f.healthCount,2);assert.equal(f.logout,0);
 f.login(false);f.storage(null,null,null);assert.equal(f.logout,1);assert.equal(f.timers,0);
 f.storage();f.fire("pageshow");f.flush();assert.equal(f.healthCount,2);
});
test("dedicated Watch pages share Health dirty refresh, preserve selected local day and do not navigate",()=>{
 const f=fixture();f.run('healthSetDiaryDay("2027-01-01");renderHealthDiary()');
 f.active("watchHeartScreen");f.storage();assert.equal(f.timers,1);assert.equal(f.run("watchViewNeedsRefresh('watchHeartScreen')"),true);
 f.modal(true);f.flush();assert.equal(f.healthCount,2);assert.equal(f.timers,1);
 f.modal(false);f.flush();assert.equal(f.healthCount,3);assert.equal(f.run("watchViewNeedsRefresh('watchHeartScreen')"),false);
 assert.equal(f.run("healthDiaryDay"),"2027-01-01");assert.equal(f.run("activeScreenId"),"watchHeartScreen");
});
