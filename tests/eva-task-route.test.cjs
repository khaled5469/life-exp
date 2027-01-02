const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../assets/calendar-eva.js"),"utf8");
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function make(){
 const calls=[],tasks=[{id:"open",title:"Same title",date:"2027-01-02",priority:"High",area:"Personal",completedAt:null},{id:"other",title:"Same title",completedAt:null},{id:"done",title:"Done",completedAt:"2027-01-02"}];
 const rows=tasks.map(t=>({dataset:{evaTaskRow:t.id},focus:()=>calls.push("focus:"+t.id),scrollIntoView:()=>calls.push("scroll:"+t.id)}));
 let login=true;
 const ctx=vm.createContext({storageGet:()=>login?"true":null,KEY_LOGIN:"login",evaTaskLoad:()=>tasks,document:{querySelectorAll:()=>rows},openEvaBriefing:()=>calls.push("briefing"),lifeToast:m=>calls.push(m),openCalendarDebt:s=>calls.push("debt:"+s),lifeValidDate:()=>true,openCalendarTab:()=>calls.push("calendar")});
 vm.runInContext("let evaShowCompleted=true,mainCalendarSelected='';"+section("function evaCalendarTasks(","function setEvaTaskFilter(")+section("function openEvaOpenTask(","function evaOpenPlanner(")+section("function missionOpenAction(","function missionOpenHealth("),ctx);
 const run=s=>vm.runInContext(s,ctx);
 return {run,calls,tasks,logout:()=>{login=false}};
}
test("specific open task from Dashboard opens current list, not Completed; focuses exact ID even with duplicate title",()=>{
 const {run,calls}=make();
 run("missionOpenAction({dataset:{missionKind:'task',missionTaskId:'open'}})");
 assert.equal(run("evaShowCompleted"),false);
 assert.deepEqual(calls,["briefing","focus:open","scroll:open"]);
});
test("calendar preserves original task id for route; stale completed or missing task has no misleading focus",()=>{
 const {run,calls}=make();
 assert.equal(run("evaCalendarTasks().find(x=>x.id==='task-open').taskId"),"open");
 assert.equal(run("evaCalendarTasks().some(x=>x.taskId==='done')"),false);
 run("openEvaOpenTask('done')");
 assert.equal(run("evaShowCompleted"),false);
 assert.deepEqual(calls,["briefing","Task already completed."]);
 calls.length=0;run("openEvaOpenTask('deleted')");
 assert.deepEqual(calls,["briefing","Task no longer available."]);
});
test("task-specific route requires login and other dashboard routes remain unchanged",()=>{
 const {run,calls,logout}=make();
 run("missionOpenAction({dataset:{missionKind:'debt',missionScope:'business'}});missionOpenAction({dataset:{missionKind:'event',missionDate:'2027-01-03'}})");
 assert.deepEqual(calls,["debt:business","calendar"]);assert.equal(run("mainCalendarSelected"),"2027-01-03");assert.equal(run("evaShowCompleted"),true);
 logout();run("openEvaOpenTask('open');missionOpenAction({dataset:{missionKind:'task',missionTaskId:'open'}})");
 assert.equal(calls.length,2);
});
