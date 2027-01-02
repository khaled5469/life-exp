/* Main calendar and locally saved events */
const LIFE_CALENDAR_KEY="life_exp_calendar_events";
let mainCalendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),mainCalendarSelected=lifeDateToday();
function calendarLoadEvents(){try{const a=JSON.parse(storageGet(LIFE_CALENDAR_KEY)||"[]");return Array.isArray(a)?a.filter(e=>e&&e.id&&e.date&&e.title):[]}catch(e){return []}}
let calendarRenderedState=null;
// A filtered display fallback never authorizes replacing saved calendar records.
function calendarMutationRead(){
 try{
  const storage=window.localStorage;
  if(storage.getItem(KEY_LOGIN)!=="true")return null;
  const account=storage.getItem(KEY_ACCOUNT),raw=storage.getItem(LIFE_CALENDAR_KEY),items=missionCalendarSource(raw);
  return items?{account,raw,items}:null;
 }catch{return null}
}
function calendarSameReview(review,current){
 return !!review&&!!current&&review.account===current.account&&review.raw===current.raw;
}
function calendarMutationSave(review,items){
 try{
  const storage=window.localStorage,bytes=JSON.stringify(items);
  if(activeScreenId!=="calendarScreen"||!calendarSameReview(review,calendarMutationRead()))return "stale";
  if(!missionCalendarSource(bytes))return "failed";
  try{storage.setItem(LIFE_CALENDAR_KEY,bytes)}catch{return "failed"}
  return storage.getItem(LIFE_CALENDAR_KEY)===bytes?"saved":"stale";
 }catch{return "failed"}
}
function calendarMutationNotice(state){
 if(activeScreenId==="calendarScreen"&&storageGet(KEY_LOGIN)==="true")renderMainCalendar();
 lifeToast(state?"Calendar changed. Review your current events before trying again.":"Calendar records unavailable. Nothing was changed.");
}
function openCalendarTab(){if(storageGet(KEY_LOGIN)!=="true")return;const d=new Date(mainCalendarSelected+"T12:00:00");mainCalendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderMainCalendar();showScreen("calendarScreen")}
function shiftMainCalendar(n){mainCalendarMonth=new Date(mainCalendarMonth.getFullYear(),mainCalendarMonth.getMonth()+n,1);renderMainCalendar()}
function selectMainCalendarDate(v){mainCalendarSelected=v;renderMainCalendar()}
function calendarDebtEvents(){
 if(!lifeFeatureEnabled("debt"))return [];
 return calendarDebtEventsFrom(cfLoad());
}
function calendarDebtEventsFrom(data){
 const events=[];
 for(const scope of ["personal","business"]){
  for(const debt of data[scope].debts){
   if(!lifeValidDate(debt.dueDate)||debtOutstandingAmount(debt)<=0)continue;
   const amount=debtIsBill(debt)?debtAmount(debt.billCurrentDue):Math.min(debtOutstandingAmount(debt),debtAmount(debt.minimumPayment));
   if(debtIsBill(debt)&&!amount)continue;
   events.push({id:"debt-"+scope+"-"+debt.id,date:debt.dueDate,title:debt.name+" due",scope,generated:true,notes:(scope==="personal"?"Personal":"Business")+" debt · "+(amount?cfMoney(amount):"Amount not set")});
  }
 }
 return events;
}
function openCalendarDebt(scope){if(!lifeFeatureEnabled("debt"))return;showScreen("debtScreen");setDebtScope(scope)}
function renderMainCalendar(){
 const grid=document.getElementById("mainCalendarGrid");if(!grid)return;
 const y=mainCalendarMonth.getFullYear(),m=mainCalendarMonth.getMonth(),first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),today=lifeDateToday();
 const state=calendarMutationRead(),taskState=evaTaskMutationRead(),debtEnabled=lifeFeatureEnabled("debt"),data=debtEnabled?cfLoad():null,debtReady=!debtEnabled||missionDebtAvailable(data);
 calendarRenderedState=state;
 const events=[...(state?.items||[]).map(e=>({...e,task:false,generated:false})),...(debtEnabled&&debtReady?calendarDebtEventsFrom(data):[]),...(taskState?taskState.items.filter(t=>!t.completedAt).map(t=>({id:"task-"+t.id,date:t.date,title:t.title,notes:t.priority+" priority · "+t.area,task:true,taskId:t.id})):[])];
 const unavailable=[!state?"Calendar records unavailable":null,!taskState?"Tasks unavailable":null,!debtReady?"Debt dates unavailable":null].filter(Boolean);
 const add=document.getElementById("calendarAddEvent");if(add)add.disabled=!state;
 document.getElementById("mainCalendarMonth").textContent=mainCalendarMonth.toLocaleDateString("en-MY",{month:"long",year:"numeric"});
 const heads=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>'<div class="calendar-weekday">'+d+'</div>').join("");let cells="";
 for(let i=0;i<first;i++)cells+='<div class="calendar-cell muted" aria-hidden="true"></div>';
 for(let d=1;d<=days;d++){const v=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),n=events.filter(e=>e.date===v).length;cells+='<button type="button" class="calendar-cell '+(v===today?"today ":"")+(v===mainCalendarSelected?"selected":"")+'" onclick="selectMainCalendarDate(\''+v+'\')" aria-label="'+v+(n?", "+n+" events":"")+'"><span>'+d+'</span><span class="calendar-dots">'+(n?"<i></i>".repeat(Math.min(n,3)):"")+'</span></button>'}
 grid.innerHTML=heads+cells;
 const dt=new Date(mainCalendarSelected+"T12:00:00");document.getElementById("calendarSelectedLabel").textContent=dt.toLocaleDateString("en-MY",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const list=document.getElementById("calendarEventList"),items=events.filter(e=>e.date===mainCalendarSelected).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
 list.innerHTML=(unavailable.length?'<p class="calendar-empty" role="status">'+lifeEscape(unavailable.join(" · ")+". Schedule may be incomplete.")+'</p>':"")+(items.length?items.map(e=>'<article class="calendar-event"><span class="calendar-event-mark"></span><div class="calendar-event-copy"><strong>'+lifeEscape(e.title)+'</strong><small>'+(e.time?lifeEscape(e.time)+" · ":"")+(e.notes?lifeEscape(e.notes):"Event")+'</small></div><div class="calendar-event-actions">'+(e.task?'<button type="button" class="secondary" data-task-id="'+lifeEscape(e.taskId)+'" onclick="openEvaOpenTask(this.dataset.taskId)">View task</button>':e.generated?'<button type="button" class="secondary" data-scope="'+lifeEscape(e.scope)+'" onclick="openCalendarDebt(this.dataset.scope)">View debt</button>':'<button type="button" class="secondary" data-event-id="'+lifeEscape(e.id)+'" aria-label="Edit event" onclick="openCalendarEventForm(this.dataset.eventId)">✎</button><button type="button" class="secondary" data-event-id="'+lifeEscape(e.id)+'" aria-label="Delete event" onclick="deleteCalendarEvent(this.dataset.eventId)">×</button>')+'</div></article>').join(""):unavailable.length?'':'<div class="calendar-empty">Nothing planned for this day yet.</div>');
}
async function openCalendarEventForm(eventId=null){
 const state=calendarMutationRead(),old=eventId?state?.items.find(e=>e.id===eventId):null;
 if(activeScreenId!=="calendarScreen"||!calendarSameReview(calendarRenderedState,state)||eventId&&!old){calendarMutationNotice(state);return}
 const v=await lifeAskForm(old?"Edit event":"New event",[{label:"Event title",value:old?.title||"",required:true,placeholder:"e.g. Appointment"},{label:"Date",type:"date",value:old?.date||mainCalendarSelected,required:true},{label:"Time (optional)",type:"time",value:old?.time||""},{label:"Notes (optional)",value:old?.notes||"",placeholder:"Add a note"}],old?"Save":"Add event");
 if(!v)return;const title=v[0].trim();if(!title||!lifeValidDate(v[1])){lifeToast("Please enter an event title and valid date.");return}
 const a=state.items.slice(),event={...(old||{}),id:old?.id||"evt_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7),title,date:v[1],time:v[2],notes:v[3]};
 if(old)a[a.findIndex(e=>e.id===old.id)]=event;else a.push(event);
 const saved=calendarMutationSave(state,a);
 if(saved!=="saved"){if(saved==="stale")calendarMutationNotice(calendarMutationRead());else lifeToast("Could not save this event. Nothing was confirmed saved.");return}
 mainCalendarSelected=v[1];const d=new Date(v[1]+"T12:00:00");mainCalendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderMainCalendar();lifeToast(old?"Event updated":"Event added");
}
async function deleteCalendarEvent(id){
 const state=calendarMutationRead(),e=state?.items.find(x=>x.id===id);
 if(activeScreenId!=="calendarScreen"||!calendarSameReview(calendarRenderedState,state)||!e){calendarMutationNotice(state);return}
 if(!await lifeConfirm('Delete "'+e.title+'"?',"Delete event"))return;
 const saved=calendarMutationSave(state,state.items.filter(x=>x.id!==id));
 if(saved==="saved"){renderMainCalendar();lifeToast("Event deleted")}
 else if(saved==="stale")calendarMutationNotice(calendarMutationRead());
 else lifeToast("Could not delete this event.");
}

/* EVA ACTION CENTER */
const EVA_TASK_KEY="life_exp_eva_tasks_v1";
const EVA_TASK_PRIORITIES=["High","Normal","Low"],EVA_TASK_AREAS=["Personal","Finance","Health","Work","Other"];
let evaShowCompleted=false;
let evaTaskRowReviews=new Map();
function evaTaskValid(t){
 return !!t&&typeof t.id==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(t.id)&&typeof t.title==="string"&&!!t.title.trim()&&t.title.length<=120&&lifeValidDate(t.date)&&EVA_TASK_PRIORITIES.includes(t.priority)&&EVA_TASK_AREAS.includes(t.area)&&typeof t.notes==="string"&&t.notes.length<=500&&(t.completedAt===null||lifeValidDate(t.completedAt));
}
function evaTaskLoad(){try{const a=JSON.parse(storageGet(EVA_TASK_KEY)||"[]");return Array.isArray(a)?a.filter(evaTaskValid):[]}catch{return []}}
// Mutation reads must not turn invalid or unavailable storage into an empty list.
function evaTaskMutationRead(){
 try{
  const storage=window.localStorage;
  if(storage.getItem(KEY_LOGIN)!=="true")return null;
  const account=storage.getItem(KEY_ACCOUNT),raw=storage.getItem(EVA_TASK_KEY),items=raw===null?[]:JSON.parse(raw);
  if(!Array.isArray(items)||!items.every(evaTaskValid)||new Set(items.map(t=>t.id)).size!==items.length)return null;
  return {account,raw,items};
 }catch{return null}
}
function evaTaskReview(state,t){return {account:state.account,record:JSON.stringify(t)}}
function evaTaskReviewedTarget(state,id,review){
 if(!state||!review||state.account!==review.account)return null;
 const t=state.items.find(x=>x.id===id);
 return t&&JSON.stringify(t)===review.record?t:null;
}
function evaTaskMutationSave(state,items){
 try{
  const storage=window.localStorage,bytes=JSON.stringify(items);
  // Compare the last observed list/account immediately before writing. LocalStorage is not a cross-tab CAS.
  if(storage.getItem(KEY_LOGIN)!=="true"||storage.getItem(KEY_ACCOUNT)!==state.account||storage.getItem(EVA_TASK_KEY)!==state.raw)return "stale";
  try{storage.setItem(EVA_TASK_KEY,bytes)}catch{return "failed"}
  return storage.getItem(EVA_TASK_KEY)===bytes?"saved":"stale";
 }catch{return "failed"}
}
function evaTaskMutationNotice(state){
 if(storageGet(KEY_LOGIN)==="true"&&activeScreenId==="evaScreen")renderEvaBriefing();
 lifeToast(state?"Task changed. Review the current task before trying again.":"Task data is unavailable. Nothing was changed.");
}
function evaTaskGroups(tasks,today,end){
 const sort=(a,b)=>a.date.localeCompare(b.date)||EVA_TASK_PRIORITIES.indexOf(a.priority)-EVA_TASK_PRIORITIES.indexOf(b.priority)||a.title.localeCompare(b.title);
 const open=tasks.filter(t=>!t.completedAt).sort(sort);
 return {overdue:open.filter(t=>t.date<today),today:open.filter(t=>t.date===today),upcoming:open.filter(t=>t.date>today&&t.date<=end),later:open.filter(t=>t.date>end),done:tasks.filter(t=>t.completedAt).sort((a,b)=>b.completedAt.localeCompare(a.completedAt)||sort(a,b))};
}
function evaCalendarTasks(){return evaTaskLoad().filter(t=>!t.completedAt).map(t=>({id:"task-"+t.id,date:t.date,title:t.title,notes:t.priority+" priority · "+t.area,task:true,taskId:t.id}))}
function setEvaTaskFilter(done){evaShowCompleted=!!done;renderEvaTasks()}
function renderEvaTasks(){
 const host=document.getElementById("evaTaskList");if(!host)return;
 const state=evaTaskMutationRead(),items=state?state.items:evaTaskLoad(),today=lifeDateToday(),end=plannerPlusDays(today,6),g=evaTaskGroups(items,today,end);
 evaTaskRowReviews=new Map(state?items.map(t=>[t.id,evaTaskReview(state,t)]):[]);
 for(const [id,active] of [["evaOpenTasksTab",!evaShowCompleted],["evaDoneTasksTab",evaShowCompleted]]){const b=document.getElementById(id);b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))}
 const row=t=>'<div class="account-row eva-task-row" data-eva-task-row="'+lifeEscape(t.id)+'" tabindex="-1" role="group" aria-label="'+lifeEscape(t.title)+'"><button type="button" class="secondary eva-task-check" data-task-id="'+lifeEscape(t.id)+'" onclick="toggleEvaTask(this.dataset.taskId)" aria-label="'+(t.completedAt?"Reopen task":"Complete task")+'">'+(t.completedAt?"✓":"○")+'</button><span class="account-row-name"><strong style="'+(t.completedAt?"text-decoration:line-through":"")+'">'+lifeEscape(t.title)+'</strong><small>'+plannerDateText(t.date)+' · '+lifeEscape(t.priority)+' · '+lifeEscape(t.area)+'</small>'+(t.notes?'<small>'+lifeEscape(t.notes)+'</small>':"")+'</span><button type="button" class="secondary" data-task-id="'+lifeEscape(t.id)+'" onclick="openEvaTaskActions(this.dataset.taskId)" aria-label="Task actions">⋯</button></div>';
 const group=(label,items)=>items.length?'<div class="small" style="font-weight:700;margin:12px 0 5px">'+label+' · '+items.length+'</div>'+items.map(row).join(""):"";
 const html=evaShowCompleted?group("Completed",g.done):group("Overdue",g.overdue)+group("Today",g.today)+group("Next 7 days",g.upcoming)+group("Later",g.later);
 host.innerHTML=html||cfEmpty(evaShowCompleted?"No completed tasks yet.":"No open tasks. Add a task to organize your day.");
}
async function openEvaTaskForm(id=null,review=null){
 const initial=evaTaskMutationRead(),old=id?evaTaskReviewedTarget(initial,id,review||evaTaskRowReviews.get(id)):null;
 if(!initial||id&&!old){evaTaskMutationNotice(initial);return}
 const reviewed=old?evaTaskReview(initial,old):null,account=initial.account;
 const options=a=>a.map(x=>({value:x,label:x}));
 let draft=[old?.title||"",old?.date||lifeDateToday(),old?.priority||"Normal",old?.area||"Personal",old?.notes||""];
 while(true){
  const values=await lifeAskForm(old?"Edit task":"New task",[{label:"Task title",value:draft[0],required:true},{label:"Due date",type:"date",value:draft[1],required:true},{label:"Priority",type:"select",value:draft[2],options:options(EVA_TASK_PRIORITIES)},{label:"Area",type:"select",value:draft[3],options:options(EVA_TASK_AREAS)},{label:"Notes (optional)",value:draft[4]}],old?"Save":"Add task");
  if(!values)return;
  draft=values;
  const task={...(old||{}),id:old?.id||"task-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:values[0].trim(),date:values[1],priority:values[2],area:values[3],notes:values[4].trim(),completedAt:old?.completedAt||null};
  if(!evaTaskValid(task)){lifeToast("Enter a task title (up to 120 characters), valid date and notes up to 500 characters.");continue}
  const state=evaTaskMutationRead();
  if(!state||state.account!==account||old&&!evaTaskReviewedTarget(state,id,reviewed)){evaTaskMutationNotice(state);return}
  const items=state.items.slice();
  if(old)items[items.findIndex(t=>t.id===id)]=task;
  else {if(items.some(t=>t.id===task.id)){evaTaskMutationNotice(state);return}items.push(task)}
  const result=evaTaskMutationSave(state,items);
  if(result==="saved"){if(!old)evaShowCompleted=false;renderEvaBriefing();lifeToast(old?"Task updated.":"Task added.");return}
  if(result==="stale"){evaTaskMutationNotice(state);return}
  // Keep the draft visible; saving again is a separate, explicit action.
  lifeToast("Could not save this task. Your draft is still here.");
 }
}
function toggleEvaTask(id){
 const state=evaTaskMutationRead(),t=evaTaskReviewedTarget(state,id,evaTaskRowReviews.get(id));
 if(!t){evaTaskMutationNotice(state);return}
 const updated={...t,completedAt:t.completedAt?null:lifeDateToday()},result=evaTaskMutationSave(state,state.items.map(x=>x.id===id?updated:x));
 if(result==="saved"){renderEvaBriefing();lifeToast(updated.completedAt?"Task completed. Reopen it from Completed if needed.":"Task reopened.")}
 else if(result==="stale")evaTaskMutationNotice(state);
 else lifeToast("Could not save this task.");
}
async function deleteEvaTask(id,review){
 const initial=evaTaskMutationRead(),t=evaTaskReviewedTarget(initial,id,review);
 if(!t){evaTaskMutationNotice(initial);return}
 if(!await lifeConfirm('Delete "'+t.title+'"?',"Delete task?"))return;
 const state=evaTaskMutationRead();
 if(!evaTaskReviewedTarget(state,id,review)){evaTaskMutationNotice(state);return}
 const result=evaTaskMutationSave(state,state.items.filter(x=>x.id!==id));
 if(result==="saved"){renderEvaBriefing();lifeToast("Task deleted.")}
 else if(result==="stale")evaTaskMutationNotice(state);
 else lifeToast("Could not delete this task.");
}
function openEvaTaskActions(id){
 const state=evaTaskMutationRead(),review=evaTaskRowReviews.get(id),t=evaTaskReviewedTarget(state,id,review);
 if(!t){evaTaskMutationNotice(state);return}
 const overlay=lifeOpenDialog("Task actions",'<p>'+lifeEscape(t.title)+'</p><div class="account-action-stack"><button type="button" class="secondary" id="evaEditReviewedTask">Edit task</button><button type="button" class="danger" id="evaDeleteReviewedTask">Delete task</button></div>');
 overlay.querySelector("#evaEditReviewedTask").addEventListener("click",()=>{lifeCloseDialog(null);openEvaTaskForm(id,review)});
 overlay.querySelector("#evaDeleteReviewedTask").addEventListener("click",()=>{lifeCloseDialog(null);deleteEvaTask(id,review)});
}
/* EVA LOCAL BRIEFING */
function evaBriefData(){
 const today=lifeDateToday(),end=plannerPlusDays(today,6),showDebt=lifeFeatureEnabled("debt"),showPlanner=lifeFeatureEnabled("planner"),showNutrition=lifeFeatureEnabled("nutrition"),showWorkouts=lifeFeatureEnabled("workouts"),data=showDebt||showPlanner?cfLoad():null;
 const scopes=data?["personal","business"].map(scope=>{
  const space=data[scope],debts=space.debts||[],p=space.planner;
  const outstanding=showDebt?debts.reduce((sum,d)=>sum+Math.round(debtOutstandingAmount(d)*100),0):null;
  const overdue=showDebt?debts.reduce((sum,d)=>sum+Math.round(debtOverdueAmount(d)*100),0):null;
  const forecast=showPlanner&&plannerValid(p)?plannerForecast(space,p):null;
  return {scope,outstanding,overdue,forecast,stale:!!forecast&&forecast.end<today};
 }):[];
 const events=[...calendarLoadEvents(),...calendarDebtEvents()].filter(e=>e.date>=today&&e.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||"").localeCompare(b.time||"")||String(a.title).localeCompare(String(b.title)));
 const diary=showNutrition||showWorkouts?healthDiaryLoad():null,calories=showNutrition?diary.entries.filter(e=>e.date===today).reduce((sum,e)=>sum+e.kcal,0):null;
 return {today,end,scopes,events,calories,target:showNutrition?diary.target:null,health:diary?healthDailySummary(diary,today):null,water:showNutrition?healthWaterSum(diary,today):null,showDebt,showPlanner,showNutrition,showWorkouts,tasks:evaTaskGroups(evaTaskLoad(),today,end)};
}
function openEvaBriefing(){renderEvaBriefing();showScreen("evaScreen")}
// A task-specific link always opens the open-task list, not a previously selected Completed filter.
function openEvaOpenTask(id){
 if(storageGet(KEY_LOGIN)!=="true")return;
 evaShowCompleted=false;openEvaBriefing();
 const task=evaTaskLoad().find(t=>t.id===id);
 if(!task){lifeToast("Task no longer available.");return}
 if(task.completedAt){lifeToast("Task already completed.");return}
 const row=Array.from(document.querySelectorAll("#evaTaskList [data-eva-task-row]")).find(el=>el.dataset.evaTaskRow===id);
 if(row){row.focus({preventScroll:true});row.scrollIntoView({block:"center",behavior:"instant"})}
}
function evaOpenPlanner(scope){if(!lifeFeatureEnabled("planner"))return;showScreen("plannerScreen");setPlannerScope(scope)}
function renderEvaBriefing(){
 const brief=evaBriefData(),money=c=>cfMoney(c/100),kcal=n=>Math.round(n).toLocaleString("en-MY")+" kcal";
 document.getElementById("evaBriefDate").textContent=plannerDateText(brief.today);
 document.getElementById("evaFocusSummary").innerHTML='<div class="account-overview-split"><div><span>Tasks due / overdue</span><strong>'+brief.tasks.today.length+' / '+brief.tasks.overdue.length+'</strong></div><div><span>Completed today</span><strong>'+brief.tasks.done.filter(t=>t.completedAt===brief.today).length+'</strong></div></div>';
 renderEvaTasks();
 document.getElementById("evaFinanceBrief").innerHTML=brief.scopes.map(s=>{
  const f=s.forecast,forecastText=f&&!s.stale?"Projected closing: "+money(f.closing)+(f.lowest<0?" · shortfall "+money(-f.lowest)+" on "+plannerDateText(f.lowestDate):"")+" ("+plannerDateText(f.start)+" – "+plannerDateText(f.end)+")":s.stale?"Your forecast period has ended. Update its dates.":"Set up a cash forecast for this space.";
  return '<div class="debt-item"><div class="debt-item-top"><strong>'+(s.scope==="personal"?"Personal":"Business")+'</strong>'+(brief.showPlanner?'<button type="button" class="secondary" data-scope="'+s.scope+'" onclick="evaOpenPlanner(this.dataset.scope)">View planner</button>':'')+'</div>'+(brief.showDebt?'<div class="debt-item-meta"><span>Outstanding '+money(s.outstanding)+'</span><span class="'+(s.overdue>0?"planner-negative":"")+'">Overdue '+money(s.overdue)+'</span></div>':'')+(brief.showPlanner?'<p class="small" style="margin:0">'+cfEscape(forecastText)+'</p>':'')+'</div>';
 }).join("");
 document.getElementById("evaCalendarBrief").innerHTML=brief.events.length?brief.events.slice(0,5).map(e=>'<div class="planner-row"><div><span>'+cfEscape(e.title)+'</span><small>'+plannerDateText(e.date)+(e.generated?" · Debt":" · Event")+'</small></div></div>').join("")+(brief.events.length>5?'<p class="small">+'+(brief.events.length-5)+' more in Calendar</p>':''):cfEmpty("No saved events or debt due dates in the next 7 days.");
 const healthParts=[];
 if(brief.showNutrition)healthParts.push(kcal(brief.calories)+" logged today"+(brief.target?" · "+kcal(brief.target)+" chosen target":""),brief.health.plannedDone+"/"+brief.health.plans.length+" planned meals logged",brief.water.toLocaleString("en-MY")+" ml water logged");
 if(brief.showWorkouts)healthParts.push(brief.health.workoutDone+"/"+brief.health.workouts.length+" workouts completed"+(brief.health.burnedCount?" · "+kcal(brief.health.burnedKcal)+" workout energy reported":""));
 document.getElementById("evaHealthBrief").textContent=healthParts.join(" · ");
}


/* Mission Control, read-only real-data summary. Missing watch readings stay unknown. */
function missionDashboardData(space,diary,tasks,events,today){
 const ledger=cfLedgerSnapshot(space,today),month=ledger.monthly;
 const week=Array.from({length:7},(_,i)=>plannerPlusDays(today,i-6)),daily=new Map();
 for(const {t,sen} of ledger.actual)if(["income","expense"].includes(t.type)&&t.date>=week[0]&&t.date<=today)daily.set(t.date,(daily.get(t.date)||0n)+(t.type==="income"?sen:-sen));
 let running=0n;const netSeries=week.map(date=>{running+=daily.get(date)||0n;return cfSenNumber(running)});
 const todayMeals=diary.entries.filter(e=>e.date===today);
 const heart=diary.vitals.filter(r=>r.metric==="heart"&&r.date<=today&&(r.date<today||r.time<=new Date().toTimeString().slice(0,5))).sort((a,b)=>(a.date+"T"+a.time).localeCompare(b.date+"T"+b.time));
 const latestHeart=heart.at(-1)||null;
 const lastSleep=diary.sleep.filter(r=>r.date<=today).sort((a,b)=>a.date.localeCompare(b.date)).at(-1)||null;
 const step=healthStepDaily(diary.steps,today);
 const end=plannerPlusDays(today,6),taskGroups=evaTaskGroups(tasks,today,end);
 const due=[...taskGroups.overdue,...taskGroups.today,...taskGroups.upcoming].map(t=>({kind:"task",taskId:t.id,date:t.date,title:t.title,detail:t.priority+" priority · "+t.area}));
 const schedule=events.filter(e=>lifeValidDate(e.date)&&e.date>=today&&e.date<=end).map(e=>({kind:e.generated?"debt":"event",date:e.date,title:String(e.title),detail:String(e.notes||e.time||"Calendar event"),scope:e.scope}));
 const agenda=[...due,...schedule].sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));

 return {today,step,heart:latestHeart,heartSeries:latestHeart?heart.filter(r=>r.date===latestHeart.date).slice(-24).map(r=>r.value):[],sleep:lastSleep,calories:todayMeals.reduce((sum,e)=>sum+e.kcal,0),mealCount:todayMeals.length,target:diary.target,accountCount:ledger.active.length,balance:ledger.net,balanceSen:ledger.netSen,monthNet:cfSenNumber(month.netSen),monthNetSen:month.netSen,monthCount:month.incomeCount+month.expenseCount,futureCount:ledger.futureCount,netSeries:daily.size?netSeries:[],agenda,taskCount:taskGroups.overdue.length+taskGroups.today.length,overdueCount:taskGroups.overdue.length,eventCount:schedule.length};
}
function missionSet(id,value){const e=document.getElementById(id);if(e&&e.textContent!==String(value))e.textContent=value}
function missionChart(id,series,height){
 const svg=document.getElementById(id);if(!svg)return;
 const values=series.filter(Number.isFinite);
 if(values.length<2){svg.replaceChildren();return}
 const min=Math.min(...values),max=Math.max(...values),span=max-min;
 const points=values.map((v,i)=>(2+i*116/(values.length-1)).toFixed(2)+","+(span?height-3-(v-min)/span*(height-6):height/2).toFixed(2)).join(" ");
 if(svg.firstElementChild?.getAttribute("points")===points)return;
 const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");line.setAttribute("points",points);svg.replaceChildren(line);
}
function missionBar(id,parts){
 const el=document.getElementById(id);if(!el)return;
 el.hidden=!parts?.length;
 if(!el.hidden)el.querySelectorAll("i").forEach((i,n)=>i.style.width=Math.min(100,Math.max(0,parts[n]||0))+"%");
}
function missionRefreshWatch(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const link=watchPersistentState(),auto=autoWatchSyncStatus(),connected=link.active&&link.state==="connected";
 const battery=connected&&typeof auto.results?.battery==="string"&&/^\d{1,3}%$/.test(auto.results.battery)&&Number(auto.results.battery.slice(0,-1))<=100?"Last battery "+auto.results.battery:"";
 const detection=connectedWatchDetection();
 const state=link.available?(!link.active&&detection.state==="detected"?"Detected by Android":persistentWatchLabel(link.state)):"APK only";
 missionSet("missionWatchName",link.name||"Aolon GT6 Pro");missionSet("missionWatchState",state);
 const badge=document.getElementById("missionWatchState");if(badge&&badge.dataset.connected!==String(connected))badge.dataset.connected=String(connected);
 const detail=connected?[battery,auto.state==="syncing"?"Reading history":auto.state==="waiting"?"Auto sync enabled":auto.state==="unsupported"?"History route unverified":"Open watch controls"].filter(Boolean).join(" · "):link.state==="bluetooth-off"?"Turn Bluetooth on to reconnect":link.available?"Open the watch hub":"Android APK required";
 missionSet("missionWatchDetail",detail);
}
// Dashboard figures must be based on readable records, not display fallbacks.
function missionFinanceOverview(data,scope,today){
 if(!cfReadSnapshots.has(data))return {ok:false,reason:"Finance records unavailable"};
 const space=data[scope],ledger=cfLedgerSnapshot(space,today),accounts=space.accounts,transactions=space.transactions;
 const missingId=rows=>rows.some(r=>!((typeof r.id==="string"&&r.id.trim())||Number.isSafeInteger(r.id)))||new Set(rows.map(r=>String(r.id))).size!==rows.length;
 if(ledger.invalidCount||missingId(accounts)||missingId(transactions)||accounts.some(a=>typeof a.name!=="string"||!a.name.trim()||(a.archived!==undefined&&typeof a.archived!=="boolean")||(a.opening!=null&&(typeof a.opening!=="number"||!Number.isFinite(a.opening))))||new Set(accounts.map(a=>a.name)).size!==accounts.length||transactions.some(t=>t.type==="transfer"&&!cfTransferValid(t,space)))return {ok:false,reason:"Finance records need review"};
 return {ok:true,ledger};
}
function missionDebtAvailable(data){
 if(!cfReadSnapshots.has(data))return false;
 const amount=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
 return ["personal","business"].every(scope=>{
  const rows=data[scope].debts;
  return rows.every(d=>((typeof d.id==="string"&&d.id.trim())||Number.isSafeInteger(d.id))&&(d.type===undefined||["instalment","postpaid"].includes(d.type))&&typeof d.name==="string"&&d.name.trim()&&(d.dueDate==null||d.dueDate===""||lifeValidDate(d.dueDate))&&(debtIsBill(d)?amount(d.billPastDue)&&amount(d.billCurrentDue):amount(d.outstanding)&&(d.minimumPayment==null||amount(d.minimumPayment))))&&new Set(rows.map(d=>String(d.id))).size===rows.length;
 });
}
function missionCalendarSource(raw=undefined){
 try{
  if(raw===undefined)raw=window.localStorage.getItem(LIFE_CALENDAR_KEY);
  const events=raw===null?[]:JSON.parse(raw);
  if(!Array.isArray(events)||new Set(events.map(e=>e?.id)).size!==events.length||!events.every(e=>e&&typeof e.id==="string"&&e.id&&lifeValidDate(e.date)&&typeof e.title==="string"&&e.title.trim()&&(e.time==null||typeof e.time==="string")&&(e.notes==null||typeof e.notes==="string")))return null;
  return events;
 }catch{return null}
}
function missionNutritionSource(){
 try{
  const {data}=autoWatchLocalDiary(),entries=Object.hasOwn(data,"entries")?data.entries:[],target=Object.hasOwn(data,"target")?data.target:null;
  const readable=healthManualFieldValid("entries",entries),targetReadable=healthManualFieldValid("target",target);
  return {readable,entries:readable?entries:[],targetReadable,target:targetReadable?target:null};
 }catch{return {readable:false,entries:[],targetReadable:false,target:null}}
}
let missionWatchPastRendered=null;
function renderMissionDashboard(){
 if(storageGet(KEY_LOGIN)!=="true"||!document.getElementById("missionDate"))return;
 const view=watchPastDisplay(),today=view.today,data=cfLoad(),finance=missionFinanceOverview(data,"personal",today),nutrition=missionNutritionSource();
 const taskState=evaTaskMutationRead(),calendar=missionCalendarSource(),debtEnabled=lifeFeatureEnabled("debt"),debtReady=!debtEnabled||missionDebtAvailable(data);
 const agendaIncomplete=!taskState||!calendar||!debtReady;
 const d=missionDashboardData(finance.ok?data.personal:{accounts:[],transactions:[]},{entries:nutrition.entries,target:nutrition.target,...view.records},taskState?.items||[],[...(calendar||[]),...(debtEnabled&&debtReady?calendarDebtEventsFrom(data):[])],today);
 const fmt=n=>Number(n).toLocaleString("en-MY"),date=v=>new Date(v+"T12:00:00").toLocaleDateString("en-MY",{day:"numeric",month:"short"});
 missionSet("missionDate","SYSTEM / "+new Date(today+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}).toUpperCase());
 missionSet("missionHeadline",d.overdueCount?"Attention needed.":agendaIncomplete?"Some records need review.":d.taskCount?"Ready for today.":"Your day, organized.");
 missionSet("missionBrief",(taskState?d.taskCount+" task"+(d.taskCount===1?"":"s")+" due or overdue":"Tasks unavailable")+" · "+(calendar&&debtReady?d.eventCount+" event"+(d.eventCount===1?"":"s")+" in the next 7 days.":"Schedule incomplete."));
 missionSet("missionSteps",d.step.count?fmt(d.step.total):"—");missionSet("missionStepsNote",!view.fields.steps.readable?watchDisplayNotice(view.fields.steps):watchAppendFuture(watchDisplayAppend(d.step.count?d.step.count+"/24 hours reported today":"No saved steps today",view.fields.steps),view,today,"steps"));
 missionBar("missionStepsBar",d.step.count?[d.step.count/24*100]:[]); // coverage, not a step goal
 missionSet("missionHeart",d.heart?d.heart.value+" bpm":"—");missionSet("missionHeartNote",!view.fields.vitals.readable?watchDisplayNotice(view.fields.vitals):watchAppendFuture(watchDisplayAppend(d.heart?"Saved · "+date(d.heart.date)+" "+d.heart.time:"No saved reading",view.fields.vitals),view,today,"heart"));missionChart("missionHeartChart",d.heartSeries,26);
 missionSet("missionKcal",nutrition.readable&&d.mealCount?fmt(Math.round(d.calories))+" kcal":"—");
 missionSet("missionKcalNote",!nutrition.readable?"Meal records unavailable":!nutrition.targetReadable?(d.mealCount?"Logged today · Target unavailable":"No meals logged · Target unavailable"):d.target?(d.mealCount?fmt(d.target)+" kcal target":"No meals · "+fmt(d.target)+" kcal target"):(d.mealCount?"Logged today · No target":"No meals logged today"));
 missionBar("missionKcalBar",nutrition.readable&&nutrition.targetReadable&&d.target&&d.mealCount?[d.calories/d.target*100]:[]);
 missionSet("missionSleep",d.sleep?healthSleepDuration(d.sleep):"—");missionSet("missionSleepNote",!view.fields.sleep.readable?watchDisplayNotice(view.fields.sleep):watchDisplayAppend(d.sleep?"Watch-reported · "+date(d.sleep.date):"No saved sleep",view.fields.sleep));
 const asleep=d.sleep?d.sleep.deep+d.sleep.light+d.sleep.rem:0;
 missionBar("missionSleepBar",asleep?[d.sleep.deep/asleep*100,d.sleep.light/asleep*100,d.sleep.rem/asleep*100]:[]);
 const masked=cfAccountAmountsHidden;
 missionSet("missionBalance",finance.ok&&d.accountCount?cfDisplaySen(d.balanceSen):"—");
 missionSet("missionCashflow",!finance.ok?finance.reason:masked?"Balances hidden":d.monthCount?"Month actual net "+(d.monthNetSen>=0n?"+":"−")+cfSenMoney(d.monthNetSen<0n?-d.monthNetSen:d.monthNetSen)+(d.netSeries.length?" · 7-day net trend":""):"No actual transactions this month");
 missionChart("missionFinanceChart",masked||!finance.ok?[]:d.netSeries,45);
 const agenda=document.getElementById("missionAgenda");
 if(agenda){
  const rows=d.agenda.slice(0,3).map(item=>{
   const debt=item.kind==="debt",task=item.kind==="task",when=item.date<today?"Overdue · "+date(item.date):item.date===today?"Today":date(item.date);
   const detail=debt&&masked?(item.scope==="business"?"Business":"Personal")+" debt · Balance hidden":item.detail;
   return '<button type="button" data-mission-kind="'+item.kind+'" data-mission-task-id="'+lifeEscape(item.taskId||"")+'" data-mission-date="'+item.date+'" data-mission-scope="'+(item.scope==="business"?"business":"personal")+'" onclick="missionOpenAction(this)"><span aria-hidden="true">'+(task?"✓":debt?"$":"▦")+'</span><span><strong>'+lifeEscape(item.title)+'</strong><small>'+lifeEscape(when+" · "+detail)+'</small></span></button>';
  }).join("");
  const incomplete=agendaIncomplete?'<p class="mission-empty" role="status">'+lifeEscape([!taskState?"Tasks unavailable":null,!calendar?"Calendar unavailable":null,!debtReady?"Debt dates unavailable":null].filter(Boolean).join(" · ")+". Next actions may be incomplete.")+'</p>':"";
  const content=incomplete+(rows||(!agendaIncomplete?'<p class="mission-empty">No tasks, bills or events due in the next 7 days. Open EVA to plan your day.</p>':""));
  if(agenda.innerHTML!==content)agenda.innerHTML=content;
 }
 missionWatchPastRendered=view;missionRefreshWatch();
 if(typeof watchViewRendered==="function")watchViewRendered("dashboardScreen");
 lifeHubRendered("dashboardScreen");
}
function missionOpenAction(button){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const {missionKind:kind,missionDate:date,missionScope:scope,missionTaskId:taskId}=button.dataset;
 if(kind==="task")openEvaOpenTask(taskId);
 else if(kind==="debt")openCalendarDebt(scope);
 else if(lifeValidDate(date)){mainCalendarSelected=date;openCalendarTab()}
}
function missionOpenHealth(tab){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeModuleEnabled("health")||(tab!=="overview"&&!lifeFeatureEnabled(tab)))return;
 healthSetDiaryDay(lifeDateToday());healthTab=tab;openHealthTab();
}
function missionOpenFinance(){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeModuleEnabled("finance"))return;
 cfScope="personal";openCashFlow();setCashFlowTab("accounts");
}
function missionQuickExpense(receipt){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeModuleEnabled("finance"))return;
 cfScope="personal";openCashFlow();openCashFlowTransactionForm(null,"expense");
 if(receipt)document.querySelector(".receipt-form-card")?.scrollIntoView({block:"nearest"});
}
function missionQuickMeal(){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeFeatureEnabled("nutrition"))return;
 missionOpenHealth("nutrition");openHealthMealForm();
}
// Local-calendar and saved-diary refresh only: no extra watch commands.
 // Defer while a form/confirmation or save is open so its date stays stable.
function lifeRefreshLocalCalendar(resume=false){
 if(!lifeCanRefreshLocalCalendar())return false;
 const changed=healthUpdateCalendarClock();
 if(typeof activeScreenId==="undefined")return changed;
 const dirty=typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh(activeScreenId);
 const hubDirty=typeof lifeHubNeedsRefresh==="function"&&lifeHubNeedsRefresh(activeScreenId);
 if((activeScreenId==="healthScreen"||(typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(activeScreenId)))&&(changed||resume||dirty||typeof healthRenderedPastView!=="undefined"&&healthRenderedPastView&&typeof watchPastViewChanged==="function"&&watchPastViewChanged(healthRenderedPastView,watchPastDisplay())))healthRefreshSelectedView();
 else if(activeScreenId==="healthMealHistoryScreen"&&(changed||resume||hubDirty))renderHealthMealHistory();
 else if(activeScreenId==="dashboardScreen"&&(changed||resume||dirty||hubDirty||typeof missionWatchPastRendered!=="undefined"&&missionWatchPastRendered&&watchPastViewChanged(missionWatchPastRendered,watchPastDisplay())))renderMissionDashboard();
 else if(activeScreenId==="financeScreen"&&(changed||resume||hubDirty))renderMcFinanceHub();
 else if(activeScreenId==="debtScreen"&&(changed||resume||hubDirty))renderDebts();
 else if(changed||resume){
  if(activeScreenId==="cashFlowScreen")renderCashFlow();
  else if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();
  else if(activeScreenId==="cashFlowHistoryScreen")renderCashFlowHistory();
 }
 if(typeof refreshWatchRecentCharts==="function")refreshWatchRecentCharts();
 if(changed&&typeof evaLearningView==="function")evaLearningView(activeScreenId);
 return changed;
}
// A storage event comes from another document; reload current local bytes,
// never trust event contents or persist a display projection. A finance edit
// invalidates both hubs; task and calendar edits affect only the Dashboard.
// Keep inactive views dirty until they render naturally on navigation.
const lifeExternalHubDirty={dashboardScreen:false,financeScreen:false,debtScreen:false,healthMealHistoryScreen:false};
function lifeHubNeedsRefresh(screen){return lifeExternalHubDirty[screen]===true}
function lifeHubRendered(screen){if(Object.hasOwn(lifeExternalHubDirty,screen))lifeExternalHubDirty[screen]=false}
function lifeExternalVisibleViewDirty(){
 if(document.hidden||storageGet(KEY_LOGIN)!=="true"||typeof activeScreenId==="undefined")return false;
 return lifeHubNeedsRefresh(activeScreenId)||
  (typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh(activeScreenId));
}
// One timer for both diary and hub updates; recheck whether the current view
// still needs a refresh before work (navigation or a regular tick may already
// have handled it). Retry only while the relevant signed-in view is visible.
let lifeExternalViewTimer=null;
function lifeQueueExternalViewRefresh(){
 if(lifeExternalViewTimer!==null||!lifeExternalVisibleViewDirty())return;
 lifeExternalViewTimer=window.setTimeout(()=>{
  lifeExternalViewTimer=null;
  if(!lifeExternalVisibleViewDirty())return;
  lifeRefreshLocalCalendar();
  lifeQueueExternalViewRefresh();
 },500);
}
function lifeHandleExternalViewChange(event){
 if(!lifeIsLocalStorageEvent(event)||(event.key!==null&&event.oldValue===event.newValue)||
    storageGet(KEY_LOGIN)!=="true")return;
 const all=event.key===null,diary=all||event.key===HEALTH_DIARY_KEY;
 const finance=all||(typeof CF_STORAGE_KEY!=="undefined"&&event.key===CF_STORAGE_KEY);
 const agenda=all||(typeof LIFE_CALENDAR_KEY!=="undefined"&&event.key===LIFE_CALENDAR_KEY)||
    (typeof EVA_TASK_KEY!=="undefined"&&event.key===EVA_TASK_KEY);
 if(!diary&&!finance&&!agenda)return;
 if(diary){watchMarkViewsDirty();lifeExternalHubDirty.healthMealHistoryScreen=true;}
 if(finance||agenda)lifeExternalHubDirty.dashboardScreen=true;
 if(finance){lifeExternalHubDirty.financeScreen=true;lifeExternalHubDirty.debtScreen=true;}
 lifeQueueExternalViewRefresh();
}
function lifeResumeLocalViews(){
 if(document.hidden)return;
 lifeRefreshLocalCalendar(true);
 lifeQueueExternalViewRefresh();
}
document.addEventListener("visibilitychange",lifeResumeLocalViews);
window.addEventListener("pageshow",lifeResumeLocalViews);
window.addEventListener("storage",lifeHandleExternalViewChange);
if(typeof window.setInterval==="function")window.setInterval(()=>lifeRefreshLocalCalendar(),30000);

/* Finance hub displays local records only, with the same privacy toggle as Accounts. */
function renderMcFinanceHub(){
 if(storageGet(KEY_LOGIN)!=="true"||!document.getElementById("mcPersonalBalance"))return;
 const data=cfLoad(),asOf=cfToday();
 for(const [scope,label] of [["personal","Personal"],["business","Business"]]){
  const state=missionFinanceOverview(data,scope,asOf),overview=state.ledger;
  missionSet("mc"+label+"Balance",state.ok&&overview.active.length?cfDisplaySen(overview.netSen):"—");
  missionSet("mc"+label+"Accounts",state.ok?overview.active.length+" active today · "+overview.futureCount+" future excluded":state.reason);
 }
 const button=document.getElementById("mcFinanceMask");
 if(button){button.textContent=cfAccountAmountsHidden?"Show balances":"Hide balances";button.setAttribute("aria-pressed",String(cfAccountAmountsHidden))}
 lifeHubRendered("financeScreen");
}
function mcToggleFinanceMask(){cfToggleAccountAmounts();renderMcFinanceHub()}
function mcFinanceAccounts(scope){
 if(storageGet(KEY_LOGIN)!=="true"||!["personal","business"].includes(scope))return;
 cfScope=scope;openCashFlow();setCashFlowTab("accounts");
}
