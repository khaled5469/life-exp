const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const health=fs.readFileSync(path.join(__dirname,"../assets/health.js"),"utf8");
const calendar=fs.readFileSync(path.join(__dirname,"../assets/calendar-eva.js"),"utf8");
function fixture(){
 let today="2027-01-02",login=true,hidden=false,busy=false,modal=false,healthRenders=0,dashboardRenders=0;
 const ctx=vm.createContext({
  lifeDateToday:()=>today,KEY_LOGIN:"login",storageGet:()=>login?"true":null,
  document:{get hidden(){return hidden},getElementById(id){return modal&&["lifeDialogOverlay","cfModal"].includes(id)?{}:null}},
  get lifeSaveBusy(){return busy},activeScreenId:"healthScreen",renderMissionDashboard(){dashboardRenders++},
  countedHealth(){healthRenders++}
 });
 vm.runInContext(health.slice(0,health.indexOf("function healthDiaryLoad(")),ctx);
 vm.runInContext("function renderHealthDiary(){countedHealth();healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday()}",ctx);
 vm.runInContext(calendar.slice(calendar.indexOf("function lifeRefreshLocalCalendar("),calendar.indexOf("// A storage event comes from another document")),ctx);
 return {run:s=>vm.runInContext(s,ctx),today:v=>today=v,hidden:v=>hidden=v,busy:v=>busy=v,modal:v=>modal=v,login:v=>login=v,get healthRenders(){return healthRenders},get dashboardRenders(){return dashboardRenders}};
}
test("today follows forward/backward local date changes; selected past and future dates remain pinned",()=>{
 const f=fixture();f.today("2027-01-03");assert.equal(f.run("healthUpdateCalendarClock()"),true);assert.equal(f.run("healthDiaryDay"),"2027-01-03");
 f.today("2027-01-02");f.run("healthUpdateCalendarClock()");assert.equal(f.run("healthDiaryDay"),"2027-01-02");
 f.run('healthSetDiaryDay("2027-01-01")');f.today("2027-01-04");f.run("healthUpdateCalendarClock()");assert.equal(f.run("healthDiaryDay"),"2027-01-01");
 f.run('healthSetDiaryDay("2027-01-06")');f.today("2027-01-06");f.run("healthUpdateCalendarClock()");f.today("2027-01-07");f.run("healthUpdateCalendarClock()");assert.equal(f.run("healthDiaryDay"),"2027-01-06");assert.equal(f.run("healthFollowToday"),false);
 f.run("healthSetDiaryDay(lifeDateToday())");f.today("2027-01-08");f.run("healthUpdateCalendarClock()");assert.equal(f.run("healthDiaryDay"),"2027-01-08");
 assert.equal(f.run('healthSetDiaryDay("2027-02-30")'),false);
});
test("rollover defers while hidden, signed out, form/dialog open or a save is busy and refreshes once allowed",()=>{
 const f=fixture();f.run("renderHealthDiary()");
 f.today("2027-01-03");f.hidden(true);assert.equal(f.run("lifeRefreshLocalCalendar(true)"),false);f.hidden(false);f.modal(true);assert.equal(f.run("lifeRefreshLocalCalendar()"),false);f.modal(false);
 f.busy(true);assert.equal(f.run("lifeRefreshLocalCalendar()"),false);f.busy(false);f.login(false);assert.equal(f.run("lifeRefreshLocalCalendar()"),false);
 assert.equal(f.run("healthDiaryDay"),"2027-01-02");assert.equal(f.healthRenders,1);
 f.login(true);assert.equal(f.run("lifeRefreshLocalCalendar()"),true);assert.equal(f.run("healthDiaryDay"),"2027-01-03");assert.equal(f.healthRenders,2);
 assert.equal(f.run("lifeRefreshLocalCalendar()"),false);assert.equal(f.healthRenders,2);
});
test("dashboard refreshes at local rollover and restored health screen renders the correct day",()=>{
 const f=fixture();f.run("renderHealthDiary();activeScreenId='dashboardScreen'");
 f.today("2027-01-03");assert.equal(f.run("lifeRefreshLocalCalendar()"),true);assert.equal(f.dashboardRenders,1);assert.equal(f.healthRenders,1);
 f.run("activeScreenId='healthScreen';healthRefreshSelectedView()");assert.equal(f.run("healthDiaryDay"),"2027-01-03");assert.equal(f.healthRenders,2);
 f.run("healthRefreshSelectedView()");assert.equal(f.healthRenders,2);
 f.run('healthSetDiaryDay("2027-01-01");renderHealthDiary()');f.today("2027-01-04");f.run("lifeRefreshLocalCalendar()");assert.equal(f.run("healthDiaryDay"),"2027-01-01");assert.equal(f.healthRenders,4);
});
