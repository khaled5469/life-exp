const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"../assets",name+".js"),"utf8");
const cal=read("calendar-eva"),core=read("core"),health=read("health"),wearable=read("wearable");
const finance="life_exp_cashflow_v1",calendar="life_exp_calendar_events",tasks="life_exp_eva_tasks_v1",diary="life_exp_health_diary_v1";
function fixture(){
 let login=true,hidden=false,modal=false,busy=false,active="dashboardScreen",nextTimer=0;
 const counts={dashboardScreen:0,financeScreen:0,healthScreen:0,detail:0,logout:0},timers=new Map(),handlers={},localStorage={},sessionStorage={};
 const ctx=vm.createContext({KEY_LOGIN:"login",CF_STORAGE_KEY:finance,LIFE_CALENDAR_KEY:calendar,EVA_TASK_KEY:tasks,
  lifeDateToday:()=>"2027-01-02",storageGet:k=>k==="login"?(login?"true":null):null,
  window:{localStorage,setTimeout(cb){timers.set(++nextTimer,cb);return nextTimer},addEventListener(k,cb){(handlers[k]??=[]).push(cb)}},
  document:{get hidden(){return hidden},getElementById:k=>modal&&["cfModal","lifeDialogOverlay"].includes(k)?{}:null,addEventListener(k,cb){(handlers[k]??=[]).push(cb)}},
  get lifeSaveBusy(){return busy},get activeScreenId(){return active},count:k=>counts[k]++,
  renderCashFlow(){counts.detail++},renderCashFlowAccountManager(){counts.detail++},renderCashFlowHistory(){counts.detail++},
  watchVerificationReset(){},autoWatchResetEvidence(){},cfCloseModal(){},lifeCloseDialog(){},showLogin(){},showScreen(id){active=id;counts.logout++}
 });
 const run=s=>vm.runInContext(s,ctx);
 run(health.slice(0,health.indexOf("function healthDiaryLoad(")));
 run(wearable.slice(wearable.indexOf("const watchDirtyViews="),wearable.indexOf("function watchRefreshVisibleUi(")));
 run("function renderHealthDiary(){count('healthScreen');healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday();watchViewRendered('healthScreen')}function renderMissionDashboard(){count('dashboardScreen');watchViewRendered('dashboardScreen');lifeHubRendered('dashboardScreen')}function renderMcFinanceHub(){count('financeScreen');lifeHubRendered('financeScreen')}");
 run(core.slice(core.indexOf("function lifeIsLocalStorageEvent("),core.indexOf('window.addEventListener("popstate"')));
 run(cal.slice(cal.indexOf("function lifeRefreshLocalCalendar("),cal.indexOf("/* Finance hub")));
 const fire=(k,event)=>{for(const cb of handlers[k]||[])cb(event)},storage=(key,oldValue="old",newValue="new",area=localStorage)=>fire("storage",{key,oldValue,newValue,storageArea:area});
 const flush=()=>{for(const [id,cb] of [...timers]){timers.delete(id);cb()}};
 return {run,fire,storage,flush,counts,localStorage,sessionStorage,hidden:v=>hidden=v,modal:v=>modal=v,busy:v=>busy=v,login:v=>login=v,active:v=>active=v,get timers(){return timers.size}};
}
test("finance refreshes both hubs, calendar/tasks only Dashboard, shared timer coalesces and skips unrelated or equal events",()=>{
 const f=fixture();f.storage("unrelated");f.storage(finance,"same","same");f.storage(finance,"old","new",f.sessionStorage);assert.equal(f.timers,0);
 f.storage(finance);f.storage(calendar);f.storage(tasks);assert.equal(f.timers,1);f.flush();assert.equal(f.counts.dashboardScreen,1);assert.equal(f.counts.financeScreen,0);assert.equal(f.timers,0);
 assert.equal(f.run("lifeHubNeedsRefresh('financeScreen')"),true);
 f.active("financeScreen");f.run("renderMcFinanceHub()");f.storage(calendar);f.storage(tasks);assert.equal(f.timers,0);f.flush();assert.equal(f.counts.financeScreen,1);
 f.storage(finance);f.flush();assert.equal(f.counts.financeScreen,2);f.run("lifeRefreshLocalCalendar()");assert.equal(f.counts.financeScreen,2);
 f.active("dashboardScreen");f.storage(diary);f.storage(finance);assert.equal(f.timers,1);f.flush();assert.equal(f.counts.dashboardScreen,2);assert.equal(f.timers,0);
});
test("visible hub waits for dialog and busy save, inactive/hidden routes stop retries and resume refreshes once",()=>{
 const f=fixture();f.modal(true);f.storage(finance);f.flush();assert.equal(f.counts.dashboardScreen,0);assert.equal(f.timers,1);
 f.modal(false);f.busy(true);f.flush();assert.equal(f.counts.dashboardScreen,0);assert.equal(f.timers,1);
 f.busy(false);f.hidden(true);f.flush();assert.equal(f.timers,0);assert.equal(f.counts.dashboardScreen,0);f.storage(tasks);assert.equal(f.timers,0);
 f.hidden(false);f.fire("visibilitychange");assert.equal(f.counts.dashboardScreen,1);assert.equal(f.timers,0);
 f.storage(finance);f.active("cashFlowScreen");f.flush();assert.equal(f.counts.detail,0);assert.equal(f.timers,0);
 f.active("financeScreen");f.run("renderMcFinanceHub()");assert.equal(f.counts.financeScreen,1);f.run("lifeRefreshLocalCalendar()");assert.equal(f.counts.financeScreen,1);
 f.active("dashboardScreen");f.storage(tasks);f.run("renderMissionDashboard()");f.flush();assert.equal(f.counts.dashboardScreen,2);assert.equal(f.timers,0);
});
test("full clear without valid login signs out, never repaints; removal of relevant key remains refreshable",()=>{
 const f=fixture();f.storage(finance,"old",null);f.flush();assert.equal(f.counts.dashboardScreen,1);
 f.storage(finance);f.login(false);f.storage(null,null,null);f.flush();assert.equal(f.counts.logout,1);assert.equal(f.counts.dashboardScreen,1);assert.equal(f.timers,0);
 f.storage(tasks);f.fire("pageshow");assert.equal(f.counts.dashboardScreen,1);assert.equal(f.timers,0);
});
test("actual render functions clear relevant hub invalidation only after their rendering path",()=>{
 const dash=cal.slice(cal.indexOf("function renderMissionDashboard("),cal.indexOf("function missionOpenAction("));
 const money=cal.slice(cal.indexOf("function renderMcFinanceHub("),cal.indexOf("function mcToggleFinanceMask("));
 assert.match(dash,/if\(storageGet\(KEY_LOGIN\)!=="true"\|\|!document\.getElementById/);
 assert.match(dash,/lifeHubRendered\("dashboardScreen"\);\s*\}/);
 assert.match(money,/lifeHubRendered\("financeScreen"\);\s*\}/);
});
