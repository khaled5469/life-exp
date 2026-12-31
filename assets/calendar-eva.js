/* Main calendar and locally saved events */
const LIFE_CALENDAR_KEY="life_exp_calendar_events";
let mainCalendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),mainCalendarSelected=lifeDateToday();
function calendarLoadEvents(){try{const a=JSON.parse(storageGet(LIFE_CALENDAR_KEY)||"[]");return Array.isArray(a)?a.filter(e=>e&&e.id&&e.date&&e.title):[]}catch(e){return []}}
function calendarSaveEvents(a){return storageSet(LIFE_CALENDAR_KEY,JSON.stringify(a))}
function openCalendarTab(){if(storageGet(KEY_LOGIN)!=="true")return;const d=new Date(mainCalendarSelected+"T12:00:00");mainCalendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderMainCalendar();showScreen("calendarScreen")}
function shiftMainCalendar(n){mainCalendarMonth=new Date(mainCalendarMonth.getFullYear(),mainCalendarMonth.getMonth()+n,1);renderMainCalendar()}
function selectMainCalendarDate(v){mainCalendarSelected=v;renderMainCalendar()}
function calendarDebtEvents(){
 const data=cfLoad(),events=[];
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
function openCalendarDebt(scope){showScreen("debtScreen");setDebtScope(scope)}
function renderMainCalendar(){
 const grid=document.getElementById("mainCalendarGrid");if(!grid)return;
 const y=mainCalendarMonth.getFullYear(),m=mainCalendarMonth.getMonth(),first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),today=lifeDateToday(),events=[...calendarLoadEvents(),...calendarDebtEvents(),...evaCalendarTasks()];
 document.getElementById("mainCalendarMonth").textContent=mainCalendarMonth.toLocaleDateString("en-MY",{month:"long",year:"numeric"});
 const heads=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>'<div class="calendar-weekday">'+d+'</div>').join("");let cells="";
 for(let i=0;i<first;i++)cells+='<div class="calendar-cell muted" aria-hidden="true"></div>';
 for(let d=1;d<=days;d++){const v=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),n=events.filter(e=>e.date===v).length;cells+='<button type="button" class="calendar-cell '+(v===today?"today ":"")+(v===mainCalendarSelected?"selected":"")+'" onclick="selectMainCalendarDate(\''+v+'\')" aria-label="'+v+(n?", "+n+" events":"")+'"><span>'+d+'</span><span class="calendar-dots">'+(n?"<i></i>".repeat(Math.min(n,3)):"")+'</span></button>'}
 grid.innerHTML=heads+cells;
 const dt=new Date(mainCalendarSelected+"T12:00:00");document.getElementById("calendarSelectedLabel").textContent=dt.toLocaleDateString("en-MY",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const list=document.getElementById("calendarEventList"),items=events.filter(e=>e.date===mainCalendarSelected).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
 list.innerHTML=items.length?items.map(e=>'<article class="calendar-event"><span class="calendar-event-mark"></span><div class="calendar-event-copy"><strong>'+lifeEscape(e.title)+'</strong><small>'+(e.time?lifeEscape(e.time)+" · ":"")+(e.notes?lifeEscape(e.notes):"Event")+'</small></div><div class="calendar-event-actions">'+(e.task?'<button type="button" class="secondary" onclick="openEvaBriefing()">View task</button>':e.generated?'<button type="button" class="secondary" data-scope="'+lifeEscape(e.scope)+'" onclick="openCalendarDebt(this.dataset.scope)">View debt</button>':'<button type="button" class="secondary" data-event-id="'+lifeEscape(e.id)+'" aria-label="Edit event" onclick="openCalendarEventForm(this.dataset.eventId)">✎</button><button type="button" class="secondary" data-event-id="'+lifeEscape(e.id)+'" aria-label="Delete event" onclick="deleteCalendarEvent(this.dataset.eventId)">×</button>')+'</div></article>').join(""):'<div class="calendar-empty">Nothing planned for this day yet.</div>';
}
async function openCalendarEventForm(eventId=null){
 const old=eventId?calendarLoadEvents().find(e=>e.id===eventId):null;
 const v=await lifeAskForm(old?"Edit event":"New event",[{label:"Event title",value:old?.title||"",required:true,placeholder:"e.g. Appointment"},{label:"Date",type:"date",value:old?.date||mainCalendarSelected,required:true},{label:"Time (optional)",type:"time",value:old?.time||""},{label:"Notes (optional)",value:old?.notes||"",placeholder:"Add a note"}],old?"Save changes":"Add event");
 if(!v)return;const title=v[0].trim();if(!title||!lifeValidDate(v[1])){lifeToast("Please enter an event title and valid date.");return}
 const a=calendarLoadEvents();if(old){const i=a.findIndex(e=>e.id===old.id);if(i>=0)a[i]={...old,title,date:v[1],time:v[2],notes:v[3]}}else a.push({id:"evt_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7),title,date:v[1],time:v[2],notes:v[3]});
 if(!calendarSaveEvents(a)){lifeToast("Could not save this event.");return}mainCalendarSelected=v[1];const d=new Date(v[1]+"T12:00:00");mainCalendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderMainCalendar();lifeToast(old?"Event updated":"Event added");
}
async function deleteCalendarEvent(id){const a=calendarLoadEvents(),e=a.find(x=>x.id===id);if(!e)return;const ok=await lifeConfirm('Delete "'+e.title+'"?',"Delete event");if(!ok)return;calendarSaveEvents(a.filter(x=>x.id!==id));renderMainCalendar();lifeToast("Event deleted")}


/* EVA ACTION CENTER */
const EVA_TASK_KEY="life_exp_eva_tasks_v1";
const EVA_TASK_PRIORITIES=["High","Normal","Low"],EVA_TASK_AREAS=["Personal","Finance","Health","Work","Other"];
let evaShowCompleted=false;
function evaTaskValid(t){
 return !!t&&typeof t.id==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(t.id)&&typeof t.title==="string"&&!!t.title.trim()&&t.title.length<=120&&lifeValidDate(t.date)&&EVA_TASK_PRIORITIES.includes(t.priority)&&EVA_TASK_AREAS.includes(t.area)&&typeof t.notes==="string"&&t.notes.length<=500&&(t.completedAt===null||lifeValidDate(t.completedAt));
}
function evaTaskLoad(){try{const a=JSON.parse(storageGet(EVA_TASK_KEY)||"[]");return Array.isArray(a)?a.filter(evaTaskValid):[]}catch{return []}}
function evaTaskSave(a){return storageSet(EVA_TASK_KEY,JSON.stringify(a))}
function evaTaskGroups(tasks,today,end){
 const sort=(a,b)=>a.date.localeCompare(b.date)||EVA_TASK_PRIORITIES.indexOf(a.priority)-EVA_TASK_PRIORITIES.indexOf(b.priority)||a.title.localeCompare(b.title);
 const open=tasks.filter(t=>!t.completedAt).sort(sort);
 return {overdue:open.filter(t=>t.date<today),today:open.filter(t=>t.date===today),upcoming:open.filter(t=>t.date>today&&t.date<=end),later:open.filter(t=>t.date>end),done:tasks.filter(t=>t.completedAt).sort((a,b)=>b.completedAt.localeCompare(a.completedAt)||sort(a,b))};
}
function evaCalendarTasks(){return evaTaskLoad().filter(t=>!t.completedAt).map(t=>({id:"task-"+t.id,date:t.date,title:t.title,notes:t.priority+" priority · "+t.area,task:true}))}
function setEvaTaskFilter(done){evaShowCompleted=!!done;renderEvaTasks()}
function renderEvaTasks(){
 const host=document.getElementById("evaTaskList");if(!host)return;
 const today=lifeDateToday(),end=plannerPlusDays(today,6),g=evaTaskGroups(evaTaskLoad(),today,end);
 for(const [id,active] of [["evaOpenTasksTab",!evaShowCompleted],["evaDoneTasksTab",evaShowCompleted]]){const b=document.getElementById(id);b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))}
 const row=t=>'<div class="account-row eva-task-row"><button type="button" class="secondary eva-task-check" data-task-id="'+lifeEscape(t.id)+'" onclick="toggleEvaTask(this.dataset.taskId)" aria-label="'+(t.completedAt?"Reopen task":"Complete task")+'">'+(t.completedAt?"✓":"○")+'</button><span class="account-row-name"><strong style="'+(t.completedAt?"text-decoration:line-through":"")+'">'+lifeEscape(t.title)+'</strong><small>'+plannerDateText(t.date)+' · '+lifeEscape(t.priority)+' · '+lifeEscape(t.area)+'</small>'+(t.notes?'<small>'+lifeEscape(t.notes)+'</small>':"")+'</span><button type="button" class="secondary" data-task-id="'+lifeEscape(t.id)+'" onclick="openEvaTaskActions(this.dataset.taskId)" aria-label="Task actions">⋯</button></div>';
 const group=(label,items)=>items.length?'<div class="small" style="font-weight:700;margin:12px 0 5px">'+label+' · '+items.length+'</div>'+items.map(row).join(""):"";
 const html=evaShowCompleted?group("Completed",g.done):group("Overdue",g.overdue)+group("Today",g.today)+group("Next 7 days",g.upcoming)+group("Later",g.later);
 host.innerHTML=html||cfEmpty(evaShowCompleted?"No completed tasks yet.":"No open tasks. Add a task to organize your day.");
}
async function openEvaTaskForm(id=null){
 const current=evaTaskLoad(),old=id?current.find(t=>t.id===id):null;if(id&&!old)return;
 const options=a=>a.map(x=>({value:x,label:x}));
 const values=await lifeAskForm(old?"Edit task":"New task",[{label:"Task title",value:old?.title||"",required:true},{label:"Due date",type:"date",value:old?.date||lifeDateToday(),required:true},{label:"Priority",type:"select",value:old?.priority||"Normal",options:options(EVA_TASK_PRIORITIES)},{label:"Area",type:"select",value:old?.area||"Personal",options:options(EVA_TASK_AREAS)},{label:"Notes (optional)",value:old?.notes||""}],old?"Save":"Add task");
 if(!values)return;
 const task={id:old?.id||"task-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:values[0].trim(),date:values[1],priority:values[2],area:values[3],notes:values[4].trim(),completedAt:old?.completedAt||null};
 if(!evaTaskValid(task))return lifeToast("Enter a task title (up to 120 characters), valid date and notes up to 500 characters.");
 const items=evaTaskLoad();
 if(old){const i=items.findIndex(t=>t.id===old.id);if(i<0)return;items[i]=task}else items.push(task);
 if(evaTaskSave(items)){if(!old)evaShowCompleted=false;renderEvaBriefing();lifeToast(old?"Task updated.":"Task added.")}else lifeToast("Could not save this task.");
}
function toggleEvaTask(id){
 const items=evaTaskLoad(),t=items.find(x=>x.id===id);if(!t)return;
 t.completedAt=t.completedAt?null:lifeDateToday();
 if(evaTaskSave(items)){renderEvaBriefing();lifeToast(t.completedAt?"Task completed. Reopen it from Completed if needed.":"Task reopened.")}else lifeToast("Could not save this task.");
}
async function deleteEvaTask(id){
 const items=evaTaskLoad(),t=items.find(x=>x.id===id);if(!t)return;
 if(!await lifeConfirm('Delete "'+t.title+'"?',"Delete task?"))return;
 if(evaTaskSave(evaTaskLoad().filter(x=>x.id!==id))){renderEvaBriefing();lifeToast("Task deleted.")}else lifeToast("Could not delete this task.");
}
function openEvaTaskActions(id){
 const t=evaTaskLoad().find(x=>x.id===id);if(!t)return;
 lifeOpenDialog("Task actions",'<p>'+lifeEscape(t.title)+'</p><div class="account-action-stack"><button type="button" class="secondary" data-task-id="'+lifeEscape(t.id)+'" onclick="lifeCloseDialog(null);openEvaTaskForm(this.dataset.taskId)">Edit task</button><button type="button" class="danger" data-task-id="'+lifeEscape(t.id)+'" onclick="lifeCloseDialog(null);deleteEvaTask(this.dataset.taskId)">Delete task</button></div>');
}
/* EVA LOCAL BRIEFING */
function evaBriefData(){
 const today=lifeDateToday(),end=plannerPlusDays(today,6),data=cfLoad();
 const scopes=["personal","business"].map(scope=>{
  const space=data[scope],debts=space.debts||[],p=space.planner;
  const outstanding=debts.reduce((sum,d)=>sum+Math.round(debtOutstandingAmount(d)*100),0);
  const overdue=debts.reduce((sum,d)=>sum+Math.round(debtOverdueAmount(d)*100),0);
  const forecast=plannerValid(p)?plannerForecast(space,p):null;
  return {scope,outstanding,overdue,forecast,stale:!!forecast&&forecast.end<today};
 });
 const events=[...calendarLoadEvents(),...calendarDebtEvents()].filter(e=>e.date>=today&&e.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||"").localeCompare(b.time||"")||String(a.title).localeCompare(String(b.title)));
 const diary=healthDiaryLoad(),calories=diary.entries.filter(e=>e.date===today).reduce((sum,e)=>sum+e.kcal,0);
 return {today,end,scopes,events,calories,target:diary.target,health:healthDailySummary(diary,today),tasks:evaTaskGroups(evaTaskLoad(),today,end)};
}
function openEvaBriefing(){renderEvaBriefing();showScreen("evaScreen")}
function evaOpenPlanner(scope){showScreen("plannerScreen");setPlannerScope(scope)}
function renderEvaBriefing(){
 const brief=evaBriefData(),money=c=>cfMoney(c/100),kcal=n=>Math.round(n).toLocaleString("en-MY")+" kcal";
 document.getElementById("evaBriefDate").textContent=plannerDateText(brief.today);
 document.getElementById("evaFocusSummary").innerHTML='<div class="account-overview-split"><div><span>Tasks due / overdue</span><strong>'+brief.tasks.today.length+' / '+brief.tasks.overdue.length+'</strong></div><div><span>Completed today</span><strong>'+brief.tasks.done.filter(t=>t.completedAt===brief.today).length+'</strong></div></div>';
 renderEvaTasks();
 document.getElementById("evaFinanceBrief").innerHTML=brief.scopes.map(s=>{
  const f=s.forecast,forecastText=f&&!s.stale?"Projected closing: "+money(f.closing)+(f.lowest<0?" · shortfall "+money(-f.lowest)+" on "+plannerDateText(f.lowestDate):"")+" ("+plannerDateText(f.start)+" – "+plannerDateText(f.end)+")":s.stale?"Your forecast period has ended. Update its dates.":"Set up a cash forecast for this space.";
  return '<div class="debt-item"><div class="debt-item-top"><strong>'+(s.scope==="personal"?"Personal":"Business")+'</strong><button type="button" class="secondary" data-scope="'+s.scope+'" onclick="evaOpenPlanner(this.dataset.scope)">View planner</button></div><div class="debt-item-meta"><span>Outstanding '+money(s.outstanding)+'</span><span class="'+(s.overdue>0?"planner-negative":"")+'">Overdue '+money(s.overdue)+'</span></div><p class="small" style="margin:0">'+cfEscape(forecastText)+'</p></div>';
 }).join("");
 document.getElementById("evaCalendarBrief").innerHTML=brief.events.length?brief.events.slice(0,5).map(e=>'<div class="planner-row"><div><span>'+cfEscape(e.title)+'</span><small>'+plannerDateText(e.date)+(e.generated?" · Debt":" · Event")+'</small></div></div>').join("")+(brief.events.length>5?'<p class="small">+'+(brief.events.length-5)+' more in Calendar</p>':''):cfEmpty("No saved events or debt due dates in the next 7 days.");
 document.getElementById("evaHealthBrief").textContent=kcal(brief.calories)+" logged today"+(brief.target?" · "+kcal(brief.target)+" chosen target":"")+" · "+brief.health.plannedDone+"/"+brief.health.plans.length+" planned meals logged · "+brief.health.workoutDone+"/"+brief.health.workouts.length+" workouts completed"+(brief.health.burnedCount?" · "+kcal(brief.health.burnedKcal)+" workout energy reported":"")+" · "+healthWaterSum(healthDiaryLoad(),brief.today).toLocaleString("en-MY")+" ml water logged.";
}

