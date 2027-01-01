/* HEALTH DIARY */
const HEALTH_DIARY_KEY="life_exp_health_diary_v1";
let healthDiaryDay=lifeDateToday();
let healthEditingId=null;
function lifeValidDate(value){
 return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value;
}
function healthDiaryLoad(){
 try{
  const raw=JSON.parse(storageGet(HEALTH_DIARY_KEY)||"{}"),data=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{},entries=Array.isArray(data.entries)?data.entries:[];
  return {...data,target:Number.isFinite(data.target)&&data.target>0?data.target:null,entries:entries.filter(e=>e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&Number.isFinite(e.kcal)&&e.kcal>=0),plans:Array.isArray(data.plans)?data.plans.filter(healthPlanValid):[],workouts:Array.isArray(data.workouts)?data.workouts.filter(healthWorkoutValid):[],water:Array.isArray(data.water)?data.water.filter(healthWaterValid):[],waterTarget:healthWaterTargetValid(data.waterTarget)?data.waterTarget:null,weights:Array.isArray(data.weights)?data.weights.filter(healthWeightValid):[],steps:healthStepMerge([],Array.isArray(data.steps)?data.steps:[]),vitals:healthVitalMerge([],Array.isArray(data.vitals)?data.vitals:[]),sleep:healthSleepMerge([],Array.isArray(data.sleep)?data.sleep:[]),watchSports:healthSportsMerge([],Array.isArray(data.watchSports)?data.watchSports:[])};
 }catch(e){return {target:null,entries:[],plans:[],workouts:[],water:[],waterTarget:null,weights:[],steps:[],vitals:[],sleep:[],watchSports:[]}}
}
function healthDiarySave(data){
 if(!storageSet(HEALTH_DIARY_KEY,JSON.stringify(data))){lifeToast("Could not save your diary. Check device storage.");return false}
 return true;
}
function healthDiaryChooseDate(){
 const input=document.getElementById("healthDiaryDate"),date=input.dataset.lifeDateValue??input.value;
 if(lifeValidDate(date)){healthDiaryDay=date;renderHealthDiary()}
}
function healthDiaryShift(days){
 const d=new Date(healthDiaryDay+"T12:00:00");d.setDate(d.getDate()+days);
 healthDiaryDay=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");renderHealthDiary();
}
function renderHealthDiary(){
 const input=document.getElementById("healthDiaryDate");if(!input)return;
 if(input.dataset.lifeDateReady==="true"){input.dataset.lifeDateValue=healthDiaryDay;input.value=healthDiaryDay.split("-").reverse().join("/")}else input.value=healthDiaryDay;
 const diary=healthDiaryLoad(),items=diary.entries.filter(e=>e.date===healthDiaryDay),total=items.reduce((sum,e)=>sum+e.kcal,0);
 const kcal=n=>Math.round(n).toLocaleString("en-MY")+" kcal";
 document.getElementById("healthDiaryTotal").textContent=kcal(total);
 document.getElementById("healthDiaryTarget").textContent=diary.target?kcal(diary.target)+" daily target":"No daily target set";
 const bar=document.getElementById("healthDiaryProgress");bar.classList.toggle("hidden",!diary.target);
 document.getElementById("healthDiaryProgressFill").style.width=(diary.target?Math.min(100,total/diary.target*100):0)+"%";
 document.getElementById("healthDiaryRemaining").textContent=diary.target?(total<=diary.target?kcal(diary.target-total)+" remaining":kcal(total-diary.target)+" above your target"):"";
 document.getElementById("healthDiaryList").innerHTML=items.length?items.map(e=>'<button type="button" class="health-diary-entry" data-entry-id="'+lifeEscape(e.id)+'" onclick="openHealthMealForm(this.dataset.entryId)"><span><strong>'+lifeEscape(e.food)+'</strong><small>'+lifeEscape(e.meal||"Other")+'</small></span><strong>'+kcal(e.kcal)+'</strong></button>').join(""):'<div class="calendar-empty">No meals recorded for this date.</div>';
 renderHealthPlanning(diary);
 renderWatchCard();
 renderStepTracker(diary);
 renderVitalTracker(diary);renderSleepTracker(diary);renderSportsTracker(diary);renderWatchReviewQueue(diary);
}
function openHealthMealForm(id=null,planId=null){
 const diary=healthDiaryLoad(),old=id?diary.entries.find(e=>e.id===id):null,plan=planId?diary.plans.find(e=>e.id===String(planId)):null;
 healthEditingId=old?.id||null;healthPlanSourceId=plan?.id||null;
 const draft=old||plan;
 const meals=["Breakfast","Lunch","Dinner","Snack","Other"];
 const body='<form id="healthMealForm" onsubmit="saveHealthMeal(event)"><div class="field"><label for="healthMealFood">Food / drink</label><input id="healthMealFood" required maxlength="120" placeholder="e.g. Lunch" value="'+lifeEscape(draft?.food||"")+'"></div><div class="debt-form-grid"><div class="field"><label for="healthMealType">Meal</label><select id="healthMealType">'+meals.map(m=>'<option '+(m===(draft?.meal||"Other")?"selected":"")+'>'+m+'</option>').join("")+'</select></div><div class="field"><label for="healthMealKcal">Calories (kcal)</label><input id="healthMealKcal" type="number" min="0" max="100000" step="1" required placeholder="0" value="'+lifeEscape(draft?.kcal??"")+'"></div><div class="field full-width"><label for="healthMealDate">Date</label><input id="healthMealDate" type="date" value="'+lifeEscape(draft?.date||healthDiaryDay)+'"></div></div><div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthMeal()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit meal":"Log meal",body);
}
function saveHealthMeal(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const food=document.getElementById("healthMealFood").value.trim(),raw=document.getElementById("healthMealKcal").value,kcal=Number(raw),dateInput=document.getElementById("healthMealDate"),date=dateInput.dataset.lifeDateValue??dateInput.value;
 if(!food||raw===""||!Number.isInteger(kcal)||kcal<0||kcal>100000||!lifeValidDate(date)){lifeToast("Enter a food, valid date and calorie amount.");return}
 const diary=healthDiaryLoad(),entry={id:healthEditingId||("meal-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food,meal:document.getElementById("healthMealType").value,kcal,date};
 const plan=healthPlanSourceId?diary.plans.find(e=>e.id===healthPlanSourceId):null;
 if(healthPlanSourceId&&(!plan||healthPlanIsLogged(plan,diary))){lifeToast("This planned meal is already logged or no longer available.");return}
 if(healthEditingId){const i=diary.entries.findIndex(e=>e.id===healthEditingId);if(i<0){lifeToast("Meal no longer exists.");return}diary.entries[i]=entry}else diary.entries.push(entry);
 if(plan)plan.loggedEntryId=entry.id;
 if(healthDiarySave(diary)){healthPlanSourceId=null;healthDiaryDay=date;cfCloseModal();renderHealthDiary();lifeToast("Meal saved.")}
}
async function deleteHealthMeal(){
 const id=healthEditingId;if(!id||!await lifeConfirm("Delete this meal from your diary?","Delete meal?"))return;
 const diary=healthDiaryLoad();diary.entries=diary.entries.filter(e=>e.id!==id);diary.plans.forEach(p=>{if(p.loggedEntryId===id)p.loggedEntryId=null});
 if(healthDiarySave(diary)){cfCloseModal();renderHealthDiary();lifeToast("Meal deleted.")}
}
async function editHealthDiaryTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Daily calorie target",[{label:"Your chosen daily target (kcal). Leave blank to clear.",type:"number",min:1,step:1,value:diary.target??""}]);
 if(!values)return;
 const value=values[0].trim(),target=Number(value);
 if(value!==""&&(!Number.isInteger(target)||target<=0||target>100000)){lifeToast("Enter a valid positive calorie target or leave blank.");return}
 diary.target=value===""?null:target;
 if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Target updated.")}
}
async function exportHealthDiary(){
 const diary=healthDiaryLoad();
 const rows=[["Date","Meal","Food","Calories (kcal)"],...diary.entries.map(e=>[e.date,e.meal,e.food,e.kcal])];
 const csv=rows.map(row=>row.map(v=>{let s=String(v??"");if(typeof v!=="number"&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 try{const mode=await lifeDownloadBlob(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),"life-exp-meals-"+lifeDateToday()+".csv");if(mode==="browser")lifeToast("Meal diary exported. Keep it private.")}catch(error){lifeToast("Could not export your meal diary.")}

}

/* HEALTH PLANNING */
let healthTab="overview",healthPlanEditingId=null,healthWorkoutEditingId=null,healthPlanSourceId=null;
const HEALTH_MEALS=["Breakfast","Lunch","Dinner","Snack","Other"];
const HEALTH_WORKOUT_TYPES=["Strength","Cardio","Mobility","Sport","Other"];
const HEALTH_LEVELS=["Any level","Beginner","Intermediate","Advanced"];
const HEALTH_EQUIPMENT=["None","Bodyweight","Dumbbells","Gym","Other"];
function healthPlanValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&e.food.trim()&&e.food.length<=120&&HEALTH_MEALS.includes(e.meal)&&(e.kcal===null||(Number.isInteger(e.kcal)&&e.kcal>=0&&e.kcal<=100000))&&(e.loggedEntryId==null||typeof e.loggedEntryId==="string");
}
function healthWorkoutValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.title==="string"&&e.title.trim()&&e.title.length<=120&&HEALTH_WORKOUT_TYPES.includes(e.category)&&HEALTH_LEVELS.includes(e.difficulty)&&HEALTH_EQUIPMENT.includes(e.equipment)&&(e.minutes===null||(Number.isInteger(e.minutes)&&e.minutes>0&&e.minutes<=1440))&&typeof e.done==="boolean"&&(e.exercises===undefined||exerciseSelectedValid(e.exercises))&&(e.source===undefined||["manual","aolon","other"].includes(e.source))&&(e.distanceKm==null||(typeof e.distanceKm==="number"&&Number.isFinite(e.distanceKm)&&e.distanceKm>=0&&e.distanceKm<=1000))&&(e.steps==null||(Number.isInteger(e.steps)&&e.steps>=0&&e.steps<=200000))&&(e.burnedKcal==null||(Number.isInteger(e.burnedKcal)&&e.burnedKcal>=0&&e.burnedKcal<=100000))&&typeof e.notes==="string"&&e.notes.length<=1000;
}
function setHealthTab(tab){
 if(!["overview","nutrition","workouts","progress","watch"].includes(tab))return;
 healthTab=tab;
 if(tab==="overview")renderWatchCard();
 if(tab==="watch"){renderWatchFunctions();renderPersistentWatch();renderVitalTracker();renderSleepTracker();renderSportsTracker();renderWatchReviewQueue();}
 document.querySelectorAll("[data-health-tab]").forEach(b=>{const active=b.dataset.healthTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active))});
 document.querySelectorAll("[data-health-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.healthPanel!==tab));
}
function healthWeekDays(date){
 const n=new Date(date+"T12:00:00Z").getUTCDay(),monday=plannerPlusDays(date,-((n+6)%7));
 return Array.from({length:7},(_,i)=>plannerPlusDays(monday,i));
}
function healthSelectDay(value){if(lifeValidDate(value)){healthDiaryDay=value;renderHealthDiary()}}
function healthPlanIsLogged(plan,diary){return !!plan.loggedEntryId&&diary.entries.some(e=>e.id===plan.loggedEntryId)}
function healthDailySummary(diary,date){
 const entries=diary.entries.filter(e=>e.date===date),plans=diary.plans.filter(e=>e.date===date),workouts=diary.workouts.filter(e=>e.date===date);
 return {calories:entries.reduce((n,e)=>n+e.kcal,0),loggedMeals:entries.length,plans,plannedDone:plans.filter(p=>healthPlanIsLogged(p,diary)).length,workouts,workoutDone:workouts.filter(w=>w.done).length,minutes:workouts.filter(w=>w.done).reduce((n,w)=>n+(w.minutes||0),0),burnedKcal:workouts.filter(w=>w.done&&w.burnedKcal!=null).reduce((n,w)=>n+w.burnedKcal,0),burnedCount:workouts.filter(w=>w.done&&w.burnedKcal!=null).length};
}
function renderHealthPlanning(diary=healthDiaryLoad()){
 const host=document.getElementById("healthWeekStrip");if(!host)return;
 const summary=healthDailySummary(diary,healthDiaryDay),week=healthWeekDays(healthDiaryDay),fmt=n=>Math.round(n).toLocaleString("en-MY");
 host.innerHTML=week.map(day=>{
  const d=new Date(day+"T12:00:00Z"),label=d.toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"}),activity=diary.plans.some(e=>e.date===day)||diary.workouts.some(e=>e.date===day)||diary.entries.some(e=>e.date===day)||diary.water.some(e=>e.date===day)||diary.weights.some(e=>e.date===day)||diary.steps.some(e=>e.date===day);
  return '<button type="button" class="health-week-day '+(day===healthDiaryDay?"active":"")+'" aria-pressed="'+(day===healthDiaryDay)+'" data-day="'+day+'" onclick="healthSelectDay(this.dataset.day)" aria-label="'+plannerDateText(day)+'"><span>'+label+'</span><strong>'+d.getUTCDate()+'</strong><i class="'+(activity?"has-activity":"")+'"></i></button>';
 }).join("");
 document.getElementById("healthDateCaption").textContent=healthDiaryDay===lifeDateToday()?"Today":plannerDateText(healthDiaryDay);
 document.getElementById("healthTodayKcal").textContent=fmt(summary.calories)+" kcal";
 document.getElementById("healthTodayKcalNote").textContent=diary.target?"of "+fmt(diary.target)+" kcal chosen target":"No target set";
 document.getElementById("healthTodayPlans").textContent=summary.plannedDone+" / "+summary.plans.length;
 document.getElementById("healthTodayWorkouts").textContent=summary.workoutDone+" / "+summary.workouts.length;
 document.getElementById("healthTodayEnergy").textContent=summary.burnedCount?fmt(summary.burnedKcal)+" kcal reported":"Workout planner ›";
 const plans=summary.plans.slice().sort((a,b)=>HEALTH_MEALS.indexOf(a.meal)-HEALTH_MEALS.indexOf(b.meal));
 document.getElementById("healthPlanList").innerHTML=plans.length?plans.map(plan=>{
  const logged=healthPlanIsLogged(plan,diary);
  return '<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(plan.meal)+'</span><strong>'+lifeEscape(plan.food)+'</strong><small>'+(plan.kcal===null?"Calories not estimated":fmt(plan.kcal)+" kcal planned")+'</small></div><div class="health-plan-actions"><button type="button" class="'+(logged?"secondary":"primary")+'" data-plan-id="'+lifeEscape(plan.id)+'" onclick="logHealthPlan(this.dataset.planId)">'+(logged?"✓ Logged":"Log meal")+'</button><button type="button" class="secondary" data-plan-id="'+lifeEscape(plan.id)+'" onclick="openHealthPlanForm(this.dataset.planId)">Edit</button></div></div>';
 }).join(""):'<div class="calendar-empty">No meals planned. Add your own breakfast, lunch, dinner or snacks.</div>';
 document.getElementById("healthWorkoutSummary").textContent=summary.workoutDone+" of "+summary.workouts.length+" completed"+(summary.minutes?" · "+summary.minutes+" min logged":"")+(summary.burnedCount?" · "+fmt(summary.burnedKcal)+" kcal reported":"");
 renderHealthProgress(diary);
 document.getElementById("healthWorkoutList").innerHTML=summary.workouts.length?summary.workouts.map(w=>'<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(w.category)+" · "+lifeEscape(w.difficulty)+'</span><strong>'+lifeEscape(w.title)+'</strong><small>'+lifeEscape(w.equipment)+(w.minutes!==null?" · "+w.minutes+" min":"")+(w.burnedKcal!=null?(w.done?" · ":" · Not counted yet: ")+fmt(w.burnedKcal)+" kcal reported":"")+'</small>'+(w.source&&w.source!=="manual"?'<small>Reported by '+(w.source==="aolon"?"Aolon GT6 Pro":"wearable")+'</small>':"")+(w.distanceKm!=null||w.steps!=null?'<small>'+(w.distanceKm!=null?w.distanceKm.toLocaleString("en-MY")+" km":"")+(w.distanceKm!=null&&w.steps!=null?" · ":"")+(w.steps!=null?w.steps.toLocaleString("en-MY")+" steps":"")+'</small>':"")+(w.exercises?.length?'<ul class="workout-exercises-preview">'+w.exercises.map(e=>'<li>'+lifeEscape(exercisePreviewText(e))+'</li>').join("")+'</ul>':"")+(w.notes?'<p class="health-workout-notes">'+lifeEscape(w.notes)+'</p>':"")+'</div><div class="health-plan-actions"><button type="button" class="'+(w.done?"secondary":"primary")+'" data-workout-id="'+lifeEscape(w.id)+'" onclick="toggleHealthWorkout(this.dataset.workoutId)">'+(w.done?"✓ Done":"Complete")+'</button><button type="button" class="secondary" data-workout-id="'+lifeEscape(w.id)+'" onclick="openHealthWorkoutForm(this.dataset.workoutId)">Edit</button></div></div>').join(""):'<div class="calendar-empty">No workout planned for this date. Add your own session or activity.</div>';
}
/* HEALTH PROGRESS */
function healthWaterTargetValid(v){return Number.isInteger(v)&&v>0&&v<=20000}
function healthWaterValid(e){return !!e&&typeof e.id==="string"&&lifeValidDate(e.date)&&Number.isInteger(e.ml)&&e.ml>0&&e.ml<=5000}
function healthWeightValid(e){return !!e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.kg==="number"&&Number.isFinite(e.kg)&&e.kg>=1&&e.kg<=500&&Math.abs(e.kg*10-Math.round(e.kg*10))<0.0001}
function healthWaterSum(diary,date){return (diary.water||[]).filter(e=>e.date===date).reduce((sum,e)=>sum+e.ml,0)}
function healthWeightPeriod(diary,date){return (diary.weights||[]).filter(e=>e.date<=date&&e.date>=plannerPlusDays(date,-29)).sort((a,b)=>a.date.localeCompare(b.date))}
function healthWeightDelta(a,b){return (Math.round(b.kg*10)-Math.round(a.kg*10))/10}
function renderHealthProgress(diary){
 const total=healthWaterSum(diary,healthDiaryDay),target=diary.waterTarget,fmt=n=>n.toLocaleString("en-MY");
 document.getElementById("healthTodayWater").textContent=fmt(total)+" ml";
 document.getElementById("healthTodayWaterNote").textContent=target?"of "+fmt(target)+" ml chosen target":"Water diary ›";
 document.getElementById("healthWaterTotal").textContent=fmt(total)+" ml";
 document.getElementById("healthWaterTargetNote").textContent=target?"Personal target: "+fmt(target)+" ml"+(total>=target?" · reached":""):"No target set";
 document.getElementById("healthWaterProgress").classList.toggle("hidden",!target);
 document.getElementById("healthWaterProgressFill").style.width=(target?Math.min(100,100*total/target):0)+"%";
 const water=diary.water.filter(e=>e.date===healthDiaryDay);
 document.getElementById("healthWaterList").innerHTML=water.length?water.map(e=>'<div class="health-plan-item"><div class="health-plan-copy"><strong>'+fmt(e.ml)+' ml</strong><small>Water</small></div><button type="button" class="secondary" data-progress-id="'+lifeEscape(e.id)+'" onclick="openHealthWaterForm(this.dataset.progressId)">Edit</button></div>').join(""):cfEmpty("No water logged for this date.");
 const weights=healthWeightPeriod(diary,healthDiaryDay);
 if(!weights.length){document.getElementById("healthWeightChart").innerHTML=cfEmpty("Log your actual weight to see progress.");document.getElementById("healthWeightList").innerHTML="";return}
 const last=weights.at(-1),first=weights[0],delta=healthWeightDelta(first,last),low=Math.min(...weights.map(w=>w.kg)),high=Math.max(...weights.map(w=>w.kg)),range=Math.max(1,high-low),mid=(low+high)/2,baseDate=plannerPlusDays(healthDiaryDay,-29);
 const points=weights.map(w=>{const days=(Date.parse(w.date+"T12:00:00Z")-Date.parse(baseDate+"T12:00:00Z"))/86400000;return [12+296*days/29,54-(w.kg-mid)*84/range]});
 const path=points.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
 const chart='<svg viewBox="0 0 320 108" role="img" aria-label="Weight measurements in the selected 30-day period"><path d="M12 12H308 M12 54H308 M12 96H308" stroke="var(--border)" stroke-width="1" fill="none"/><path d="'+path+'" stroke="currentColor" fill="none" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>'+points.map(p=>'<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3" fill="currentColor"/>').join("")+'</svg>';
 document.getElementById("healthWeightChart").innerHTML='<div class="weight-chart"><div class="weight-chart-stat"><div><span class="small">Latest logged</span><br><strong>'+last.kg.toFixed(1)+' kg</strong></div><span class="small">'+(weights.length>1?(delta>0?"+":"")+delta.toFixed(1)+" kg since "+plannerDateText(first.date):plannerDateText(last.date))+'</span></div>'+chart+'<div class="weight-labels"><span>'+plannerDateText(baseDate)+'</span><span>'+plannerDateText(healthDiaryDay)+'</span></div></div>';
 document.getElementById("healthWeightList").innerHTML=weights.slice().reverse().map(w=>'<div class="health-plan-item"><div class="health-plan-copy"><strong>'+w.kg.toFixed(1)+' kg</strong><small>'+plannerDateText(w.date)+'</small></div><button type="button" class="secondary" data-progress-id="'+lifeEscape(w.id)+'" onclick="openHealthWeightForm(this.dataset.progressId)">Edit</button></div>').join("");
}
function addHealthWater(ml){
 const diary=healthDiaryLoad(),item={id:"water-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),date:healthDiaryDay,ml};
 if(!healthWaterValid(item)||item.date>lifeDateToday())return lifeToast("Select today or a past day and a valid amount.");
 diary.water.push(item);if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Water logged.")}
}
async function editHealthWaterTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Personal water target",[{label:"Daily target (ml), blank to remove",type:"number",value:diary.waterTarget??"",placeholder:"Optional",step:"1",min:"1"}],"Save");if(!values)return;
 const value=values[0].trim()===""?null:Number(values[0]);if(value!==null&&!healthWaterTargetValid(value))return lifeToast("Enter a positive whole amount in ml, or leave it blank.");
 const latest=healthDiaryLoad();latest.waterTarget=value;if(healthDiarySave(latest))renderHealthDiary();
}
function healthProgressEditDialog(kind,item){
 const isWater=kind==="water",field=isWater?"ml":"kg";
 lifeOpenDialog(isWater?"Edit water log":"Edit weight log",'<form id="healthProgressEdit"><div class="field"><label>Amount ('+field+')</label><input id="healthProgressValue" type="number" required min="1" max="'+(isWater?5000:500)+'" step="'+(isWater?1:.1)+'" value="'+item[field]+'"></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Cancel</button><button type="submit" class="save-button">Save</button><button type="button" class="danger" id="healthProgressDelete">Delete</button></div></form>');
 const key=isWater?"water":"weights",valid=isWater?healthWaterValid:healthWeightValid;
 document.getElementById("healthProgressEdit").addEventListener("submit",event=>{event.preventDefault();const a=healthDiaryLoad(),i=a[key].findIndex(x=>x.id===item.id);if(i<0)return lifeCloseDialog(null);const changed={...a[key][i],[field]:Number(document.getElementById("healthProgressValue").value)};if(!valid(changed))return lifeToast("Enter a valid measurement.");a[key][i]=changed;if(healthDiarySave(a)){lifeCloseDialog(null);renderHealthDiary();lifeToast("Log updated.")}});
 document.getElementById("healthProgressDelete").addEventListener("click",async()=>{if(!await lifeConfirm("Delete this measurement?","Delete log?"))return;const a=healthDiaryLoad();a[key]=a[key].filter(x=>x.id!==item.id);if(healthDiarySave(a)){lifeCloseDialog(null);renderHealthDiary();lifeToast("Log deleted.")}});
}
async function openHealthWaterForm(id=null){
 if(id){const found=healthDiaryLoad().water.find(e=>e.id===id);if(found)healthProgressEditDialog("water",found);return}
 const values=await lifeAskForm("Log water",[{label:"Water amount (ml)",type:"number",min:"1",step:"1",required:true}],"Save");if(values)addHealthWater(Number(values[0]));
}
async function openHealthWeightForm(id=null){
 const diary=healthDiaryLoad(),old=id?diary.weights.find(e=>e.id===id):diary.weights.find(e=>e.date===healthDiaryDay);
 if(old){healthProgressEditDialog("weight",old);return}
 if(healthDiaryDay>lifeDateToday())return lifeToast("Choose today or a past day to log a measurement.");
 const date=healthDiaryDay,values=await lifeAskForm("Log actual weight",[{label:"Weight (kg)",type:"number",min:"1",step:"0.1",required:true}],"Save");if(!values)return;
 const item={id:"weight-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),date,kg:Number(values[0])};if(!healthWeightValid(item))return lifeToast("Enter a valid weight in kg, to one decimal place.");
 const latest=healthDiaryLoad();if(latest.weights.some(w=>w.date===date))return lifeToast("A weight was already logged on this date. Edit that measurement instead.");latest.weights.push(item);if(healthDiarySave(latest)){renderHealthDiary();lifeToast("Weight logged. Profile unchanged.")}
}
function healthDateInputValue(id){const el=document.getElementById(id);return el.dataset.lifeDateValue??el.value}
function healthOptions(options,selected){return options.map(v=>'<option '+(v===selected?"selected":"")+'>'+lifeEscape(v)+'</option>').join("")}
function openHealthPlanForm(id=null){
 const old=id?healthDiaryLoad().plans.find(e=>e.id===String(id)):null;healthPlanEditingId=old?.id||null;
 const body='<form id="healthPlanForm" onsubmit="saveHealthPlan(event)"><div class="field"><label for="healthPlanFood">Planned meal / drink</label><input id="healthPlanFood" required maxlength="120" value="'+lifeEscape(old?.food||"")+'" placeholder="e.g. Breakfast"></div><div class="debt-form-grid"><div class="field"><label for="healthPlanType">Meal</label><select id="healthPlanType">'+healthOptions(HEALTH_MEALS,old?.meal||"Breakfast")+'</select></div><div class="field"><label for="healthPlanKcal">Estimated calories (optional)</label><input id="healthPlanKcal" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.kcal??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthPlanDate">Planned date</label><input id="healthPlanDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div><p class="small">A planned meal is not counted in your calorie diary until you log it.</p><div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthPlan()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit planned meal":"Plan a meal",body);
}
function saveHealthPlan(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const diary=healthDiaryLoad(),old=diary.plans.find(e=>e.id===healthPlanEditingId),raw=document.getElementById("healthPlanKcal").value;
 if(healthPlanEditingId&&!old)return lifeToast("This plan is no longer available.");
 const plan={id:old?.id||("meal-plan-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food:document.getElementById("healthPlanFood").value.trim(),meal:document.getElementById("healthPlanType").value,date:healthDateInputValue("healthPlanDate"),kcal:raw===""?null:Number(raw),loggedEntryId:old?.loggedEntryId||null};
 if(!healthPlanValid(plan)){lifeToast("Check the meal name, date and optional calorie amount.");return}
 if(old)diary.plans[diary.plans.findIndex(e=>e.id===old.id)]=plan;else diary.plans.push(plan);
 if(healthDiarySave(diary)){healthDiaryDay=plan.date;cfCloseModal();renderHealthDiary();lifeToast("Meal plan saved.")}
}
async function deleteHealthPlan(){
 const id=healthPlanEditingId;if(!id||!await lifeConfirm("Delete this planned meal? Any logged diary entry will remain.","Delete planned meal?"))return;
 const diary=healthDiaryLoad();diary.plans=diary.plans.filter(e=>e.id!==id);
 if(healthDiarySave(diary)){cfCloseModal();renderHealthDiary();lifeToast("Meal plan deleted.")}
}
function logHealthPlan(id){
 const diary=healthDiaryLoad(),plan=diary.plans.find(e=>e.id===String(id));if(!plan)return;
 if(healthPlanIsLogged(plan,diary))openHealthMealForm(plan.loggedEntryId);
 else openHealthMealForm(null,plan.id);
}
/* Watch step snapshots: one UTE watch, deduplicated by local date and hour. */
function healthStepValid(r){
 return !!r&&r.source==="ute-watch"&&lifeValidDate(r.date)&&Number.isInteger(r.hour)&&r.hour>=0&&r.hour<=23&&Number.isInteger(r.steps)&&r.steps>=0&&r.steps<=65535&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=8640000000000000;
}
function healthStepKey(r){return r.date+":"+String(r.hour).padStart(2,"0")}
function healthStepMerge(existing,incoming){
 const byHour=new Map();
 for(const r of [...existing,...incoming]){
  if(!healthStepValid(r))continue;
  const k=healthStepKey(r),old=byHour.get(k);
  if(!old||r.observedAt>=old.observedAt)byHour.set(k,{source:"ute-watch",date:r.date,hour:r.hour,steps:r.steps,observedAt:r.observedAt});
 }
 return [...byHour.values()].sort((a,b)=>healthStepKey(a).localeCompare(healthStepKey(b)));
}
function healthStepDaily(rows,date){
 const hours=rows.filter(r=>r.date===date);
 return {count:hours.length,total:hours.reduce((a,r)=>a+r.steps,0),last:hours.reduce((a,r)=>Math.max(a,r.observedAt),0)};
}
/* Reviewed UTE heart and oxygen records (local only, one watch). */
function healthVitalValid(r){
 return !!r&&r.source==="ute-watch"&&["heart","oxygen"].includes(r.metric)&&lifeValidDate(r.date)&&typeof r.time==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)&&
  Number.isInteger(r.value)&&(r.metric==="heart"?r.value>40&&r.value<200:r.value>=70&&r.value<=100)&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=8640000000000000;
}
function healthVitalKey(r){return r.metric+":"+r.date+"T"+r.time}
function healthVitalMerge(existing,incoming){
 const byTime=new Map();
 for(const r of [...existing,...incoming]){
  if(!healthVitalValid(r))continue;
  const key=healthVitalKey(r),old=byTime.get(key);
  if(!old||r.observedAt>=old.observedAt)byTime.set(key,{source:"ute-watch",metric:r.metric,date:r.date,time:r.time,value:r.value,observedAt:r.observedAt});
 }
 return [...byTime.values()].sort((a,b)=>healthVitalKey(a).localeCompare(healthVitalKey(b)));
}
function healthVitalDaily(rows,metric,date){
 const items=rows.filter(r=>r.metric===metric&&r.date===date).sort((a,b)=>a.time.localeCompare(b.time));
 if(!items.length)return {count:0,items};
 return {count:items.length,items,min:Math.min(...items.map(r=>r.value)),max:Math.max(...items.map(r=>r.value)),mean:Math.round(items.reduce((a,r)=>a+r.value,0)/items.length),latest:items[items.length-1]};
}
function healthStepPreview(){
 if(storageGet(KEY_LOGIN)!=="true")return null;
 try{
  const raw=window.LifeExpAndroid?.getStepPreview?.();if(!raw)return null;
  const p=JSON.parse(raw);
  if(typeof p.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(p.records)||!p.records.length||p.records.length>2400||!p.records.every(healthStepValid)||p.records.some(r=>r.date>lifeDateToday())||new Set(p.records.map(healthStepKey)).size!==p.records.length)return null;
  return p;
 }catch(e){return null}
}
/* Automatic watch inbox is separate from manually reviewed diagnostic previews.
 * Each type is validated again before the offline diary is written. */
const AUTO_WATCH_TYPES=["steps","heart","oxygen","sleep","sports"];
function autoWatchPayload(type,raw){
 try{
  const p=JSON.parse(raw),rows=p?.records;
  const specs={steps:[2400,healthStepValid,healthStepKey],heart:[15000,r=>healthVitalValid(r)&&r.metric==="heart",healthVitalKey],oxygen:[15000,r=>healthVitalValid(r)&&r.metric==="oxygen",healthVitalKey],sleep:[92,healthSleepValid,r=>r.date],sports:[200,healthSportsValid,healthSportsKey]};
  const spec=specs[type];if(!spec||typeof p?.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(rows)||!rows.length||rows.length>spec[0]||!rows.every(spec[1])||rows.some(r=>(r.date||r.start.slice(0,10))>lifeDateToday())||new Set(rows.map(spec[2])).size!==rows.length)return null;
  return p;
 }catch(e){return null}
}
function mergeAutoWatchType(diary,type,records){
 const specs={steps:["steps",healthStepMerge,Infinity],heart:["vitals",healthVitalMerge,20000],oxygen:["vitals",healthVitalMerge,20000],sleep:["sleep",healthSleepMerge,3650],sports:["watchSports",healthSportsMerge,5000]};
 const spec=specs[type];if(!spec)return false;
 const merged=spec[1](diary[spec[0]],records);if(merged.length>spec[2])return false;
 diary[spec[0]]=merged;return true;
}
let autoWatchRestoreAt=0,autoWatchRetryAt=0,autoWatchSaveMessage="",autoWatchSaveOutcome="not-attempted";
function autoWatchTick(){
 if(storageGet(KEY_LOGIN)!=="true"){autoWatchRestoreAt=0;autoWatchRetryAt=0;autoWatchSaveMessage="";autoWatchSaveOutcome="not-attempted";return false}
 if(document.hidden||typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)return false;
 const bridge=window.LifeExpAndroid;
 if(typeof bridge?.getAutoWatchRecords!=="function")return false;
 if(Date.now()>=autoWatchRestoreAt){autoWatchRestoreAt=Date.now()+5*60*1000;try{bridge.restoreWatchConnection?.()}catch(e){}}
 if(Date.now()<autoWatchRetryAt)return false;
 let accepted=[],payloads=[],invalid=false;
 for(const type of AUTO_WATCH_TYPES){
  try{const raw=bridge.getAutoWatchRecords(type);if(raw){const p=autoWatchPayload(type,raw);if(p)payloads.push([type,p]);else{invalid=true;autoWatchSaveOutcome="invalid-pending";autoWatchSaveMessage="A pending snapshot could not be validated."}}}catch(e){}
 }
 if(!payloads.length){if(invalid)autoWatchRetryAt=Date.now()+30000;return false;}
 // A damaged diary must not be silently replaced by an empty fallback.
 try{const raw=storageGet(HEALTH_DIARY_KEY);if(raw!==null){const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("diary")}}
 catch(e){autoWatchSaveOutcome="diary-unreadable";autoWatchSaveMessage="Could not read local diary. Automatic save paused.";autoWatchRetryAt=Date.now()+30000;return false}
 const diary=healthDiaryLoad();
 for(const [type,p] of payloads){
  if(mergeAutoWatchType(diary,type,p.records))accepted.push([type,p.token]);
  else{autoWatchSaveOutcome="storage-limit";autoWatchSaveMessage="Storage limit reached. Back up and remove older history.";}
 }
 if(!accepted.length){autoWatchRetryAt=Date.now()+30000;return false}
 if(!healthDiarySave(diary)){autoWatchSaveOutcome="save-failed";autoWatchSaveMessage="Local save failed; pending readings retained.";autoWatchRetryAt=Date.now()+30000;return false}
 // Token only acknowledged AFTER the durable diary write. A newer native
 // snapshot is retained and has the same natural-key dedup on the next tick.
 let acked=0;
 for(const [type,token] of accepted){try{if(bridge.acknowledgeAutoWatchRecords(type,token)===true)acked++}catch(e){}}
 if(acked!==accepted.length){autoWatchSaveOutcome="saved-pending-ack";autoWatchSaveMessage="Saved locally; some snapshots await acknowledgement.";}
 else if(invalid||accepted.length!==payloads.length){autoWatchSaveOutcome="partially-saved";autoWatchSaveMessage="Some history saved; other pending snapshots need attention.";}
 else{autoWatchSaveOutcome="saved";autoWatchSaveMessage="Saved locally · "+new Date().toLocaleTimeString("en-MY");}
 if(acked!==accepted.length||accepted.length!==payloads.length||invalid)autoWatchRetryAt=Date.now()+30000;
 return true;
}
function autoWatchSyncStatus(){
 try{return JSON.parse(window.LifeExpAndroid?.getAutoWatchStatus?.()||"{}")||{}}catch(e){return {}}
}
let autoWatchManualRequestAt=0;
function canSyncWatchNow(data=autoWatchSyncStatus(),link=watchPersistentState()){
 return storageGet(KEY_LOGIN)==="true"&&!document.hidden&&!lifeSaveBusy&&
  data.enabled===true&&data.state==="waiting"&&link.active&&link.state==="connected"&&
  typeof window.LifeExpAndroid?.requestAutoWatchSync==="function"&&Date.now()>=autoWatchManualRequestAt;
}
function syncWatchNow(){
 if(!canSyncWatchNow())return;
 autoWatchManualRequestAt=Date.now()+2000;
 try{window.LifeExpAndroid.requestAutoWatchSync()}catch(e){autoWatchManualRequestAt=0;lifeToast("Could not request a sync. Try again.")}
 renderAutoWatchStatus();
}
const AUTO_WATCH_LABELS={battery:"Battery",firmware:"Firmware",steps:"Steps",heart:"Heart rate",oxygen:"Blood oxygen",sleep:"Sleep",sports:"Workouts"};
const AUTO_WATCH_OUTCOMES=["received","validated","no-verified-data","incomplete","route-unverified","storage-limit","storage-error"];
let autoWatchStoredCache={raw:undefined,summary:null};
function autoWatchStoredSummary(){
 const raw=storageGet(HEALTH_DIARY_KEY),today=lifeDateToday();
 if(autoWatchStoredCache.summary&&autoWatchStoredCache.raw===raw&&autoWatchStoredCache.day===today)return autoWatchStoredCache.summary;
 let readable=true;
 try{if(raw!==null){const data=JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data))throw Error("diary")}}catch(e){readable=false}
 const metrics={};
 if(readable){
  const d=healthDiaryLoad();
  const sets={steps:d.steps.filter(r=>r.date<=today).map(r=>r.date+" "+String(r.hour).padStart(2,"0")+":00"),
   heart:d.vitals.filter(r=>r.metric==="heart"&&r.date<=today).map(r=>r.date+" "+r.time),
   oxygen:d.vitals.filter(r=>r.metric==="oxygen"&&r.date<=today).map(r=>r.date+" "+r.time),
   sleep:d.sleep.filter(r=>r.date<=today).map(r=>r.date),
   sports:d.watchSports.filter(r=>r.start.slice(0,10)<=today).map(r=>r.start.replace("T"," ").slice(0,16))};
  for(const [type,records] of Object.entries(sets))metrics[type]={count:records.length,latest:records.reduce((last,r)=>r>last?r:last,"")};
 }
 return (autoWatchStoredCache={raw,day:today,summary:{readable,metrics}}).summary;
}
function autoWatchPendingCount(data,type){
 const n=data?.pending?.[type];return Number.isSafeInteger(n)&&n>=0&&n<=20000?n:0;
}
function autoWatchDiagnosticText(data,link,saved,saveOutcome){
 const states=["off","waiting","syncing","paused","retry","unsupported"],links=["off","connecting","connected","reconnecting","paused","unavailable"];
 const saves=["not-attempted","invalid-pending","diary-unreadable","storage-limit","save-failed","partially-saved","saved-pending-ack","saved"];
 const safe=(value,allowed)=>allowed.includes(value)?value:"unknown";
 const lines=["LIFE EXP automatic sync diagnostics","No readings, dates, device identifiers, battery levels or firmware text included.",
  "Link: "+(link.available?safe(link.state,links):"APK required"),"Auto sync: "+safe(data.state,states),"Cycle ended in this session: "+(Number.isSafeInteger(data.lastCompleted)&&data.lastCompleted>0?"yes":"no"),"Last local save attempt this session: "+safe(saveOutcome,saves),"Stored history counts may include earlier manual or imported records."];
 for(const [type,label] of Object.entries(AUTO_WATCH_LABELS)){
  const outcome=safe(data.outcomes?.[type],AUTO_WATCH_OUTCOMES),pending=autoWatchPendingCount(data,type);
  const count=saved?.metrics?.[type]?.count;
  lines.push(label+": "+outcome+(AUTO_WATCH_TYPES.includes(type)?" · pending "+pending+" · stored "+(saved?.readable&&Number.isSafeInteger(count)&&count>=0?count:"unknown"):""));
 }
 return lines.join("\n");
}
function showAutoWatchDiagnostics(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const text=autoWatchDiagnosticText(autoWatchSyncStatus(),watchPersistentState(),autoWatchStoredSummary(),autoWatchSaveOutcome);
 lifeOpenDialog("Sync diagnostics",'<p class="small">Preview and copy this report to troubleshoot sync. No readings or device identifiers are included.</p><textarea id="autoWatchDiagnosticText" readonly rows="13" aria-label="Sync diagnostics report">'+lifeEscape(text)+'</textarea><div class="life-dialog-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Close</button><button type="button" class="primary" onclick="copyAutoWatchDiagnostics()">Copy report</button></div>');
}
async function copyAutoWatchDiagnostics(){
 const text=document.getElementById("autoWatchDiagnosticText");if(!text||storageGet(KEY_LOGIN)!=="true")return;
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text.value);lifeToast("Diagnostics copied.");return}}catch(e){}
 text.focus();text.select();try{if(document.execCommand("copy")){lifeToast("Diagnostics copied.");return}}catch(e){}
 lifeToast("Report selected. Use your device’s Copy command.");
}
function renderAutoWatchStatus(){
 const host=document.getElementById("watchAutoSyncStatus"),list=document.getElementById("watchAutoSyncResults");if(!host||!list)return;
 const data=autoWatchSyncStatus();
 const labels={waiting:"Automatic sync enabled · approximately every 10 minutes",syncing:"Reading supported watch history…",paused:"Paused for manual test",retry:"Waiting for watch connection",unsupported:"This watch's automatic history route could not be verified",off:"Select your watch to enable auto reconnect and sync"};
 host.textContent=autoWatchSaveMessage?autoWatchSaveMessage+" · "+(labels[data.state]||labels.off):(labels[data.state]||labels.off);
 const button=document.getElementById("watchSyncNow"),last=document.getElementById("watchLastAutoCycle");
 if(button){button.disabled=!canSyncWatchNow(data);button.textContent=data.state==="syncing"?"Syncing…":Date.now()<autoWatchManualRequestAt?"Requested…":"Sync now"}
 if(last){const at=data.lastCompleted;last.textContent=Number.isSafeInteger(at)&&at>0&&at<=Date.now()?"Last cycle ended · "+new Date(at).toLocaleString("en-MY")+" (check individual results below)":"No completed cycle this session."}
 const saved=autoWatchStoredSummary();
 const summary=document.getElementById("watchStoredHistoryNote");if(summary)summary.textContent=saved.readable?"Stored history includes earlier manual and imported watch records.":"Local history could not be read.";
 list.innerHTML=Object.entries(AUTO_WATCH_LABELS).map(([type,label])=>{
  const count=autoWatchPendingCount(data,type),pending=count?count+" pending · ":"";
  const result=typeof data.results?.[type]==="string"?data.results[type]:"Not synced";
  const local=saved.metrics[type];
  const stored=AUTO_WATCH_TYPES.includes(type)?'<small>'+lifeEscape(!saved.readable?'Stored history unavailable':local?.count?local.count+' stored · Latest record '+local.latest:'No saved records')+'</small>':'';
  return '<div class="watch-function-row"><div><strong>'+lifeEscape(label)+'</strong><small>'+lifeEscape(pending+result)+'</small>'+stored+'</div></div>';
 }).join("");
}
function renderStepTracker(diary=healthDiaryLoad()){
 const host=document.getElementById("healthStepTotal");if(!host)return;
 const d=healthStepDaily(diary.steps||[],healthDiaryDay),fmt=n=>n.toLocaleString("en-MY"),dates=healthWeekDays(healthDiaryDay);
 host.textContent=d.count?fmt(d.total)+" steps":"No steps recorded";
 document.getElementById("healthStepDetail").textContent=d.count?d.count+" reported hours · UTE watch · last saved reading "+new Date(d.last).toLocaleDateString("en-MY"):"Import a step reading from your watch. Missing hours are not treated as zero.";
 const days=dates.map(date=>({...healthStepDaily(diary.steps||[],date),date})),max=Math.max(1,...days.map(x=>x.total));
 document.getElementById("healthStepWeek").innerHTML=days.map(x=>'<button type="button" class="step-day '+(x.date===healthDiaryDay?"active":"")+'" data-day="'+x.date+'" onclick="healthSelectDay(this.dataset.day)" aria-label="'+x.date+": "+(x.count?fmt(x.total)+" received steps":"no reading")+'"><span>'+new Date(x.date+"T12:00:00Z").toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"})+'</span><div class="step-bar"><i style="height:'+(x.count?Math.max(4,Math.round(100*x.total/max)):0)+'%"></i></div><small>'+ (x.count?fmt(x.total):"—")+'</small></button>').join("");
 const preview=healthStepPreview();
 document.getElementById("healthStepReview").classList.toggle("hidden",!preview);
 document.getElementById("healthStepReview").textContent=preview?"Review "+preview.records.length+" received hours":"Review readings";
 document.getElementById("healthStepRemove").classList.toggle("hidden",!d.count);
}
function refreshWearableReturn(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 autoWatchTick();
 renderWatchCard();renderStepTracker();renderWatchFunctions();renderPersistentWatch();renderVitalTracker();renderSleepTracker();renderSportsTracker();renderWatchReviewQueue();
 if(healthStepPreview()&&activeScreenId==="healthScreen"&&healthTab!=="watch")setHealthTab("overview");
}
async function reviewHealthSteps(){
 const p=healthStepPreview();if(!p)return lifeToast("No new step readings to review.");
 const days=[...new Set(p.records.map(r=>r.date))].sort().reverse(),detail=days.map(date=>{const d=healthStepDaily(p.records,date);return date+": "+d.total.toLocaleString("en-MY")+" steps ("+d.count+" hours)"}).join("\n");
 if(!await lifeConfirm("Save these watch readings locally? Matching date/hour readings are replaced only by newer readings, never added twice. Unreported hours stay unchanged. Use this tracker with one watch.\n\n"+detail,"Save watch steps?"))return;
 const current=healthStepPreview();if(!current||current.token!==p.token)return lifeToast("The step preview changed. Review again.");
 const diary=healthDiaryLoad();diary.steps=healthStepMerge(diary.steps,p.records);
 if(healthDiarySave(diary)){
  try{window.LifeExpAndroid?.clearStepPreview?.(p.token)}catch(e){}
  healthDiaryDay=days[0];renderHealthDiary();setHealthTab("overview");lifeToast("Watch step readings saved. No duplicate counting.");
 }
}
async function removeHealthStepsDay(){
 const date=healthDiaryDay;
 if(!await lifeConfirm("Remove saved watch steps for "+plannerDateText(date)+"? Other health records stay unchanged.","Remove step readings?"))return;
 const diary=healthDiaryLoad();diary.steps=diary.steps.filter(r=>r.date!==date);
 if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Step readings removed.")}
}
function healthVitalPreview(metric){
 if(storageGet(KEY_LOGIN)!=="true"||!["heart","oxygen"].includes(metric))return null;
 try{
  const raw=window.LifeExpAndroid?.getVitalPreview?.(metric);if(!raw)return null;
  const p=JSON.parse(raw);
  if(p.metric!==metric||typeof p.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(p.records)||!p.records.length||p.records.length>15000||!p.records.every(r=>healthVitalValid(r)&&r.metric===metric&&r.date<=lifeDateToday())||new Set(p.records.map(healthVitalKey)).size!==p.records.length)return null;
  return p;
 }catch(e){return null}
}
function healthVitalName(metric){return metric==="heart"?"Heart rate":"Blood oxygen"}
function healthVitalUnit(metric){return metric==="heart"?" bpm":"%"}
function renderVitalTracker(diary=healthDiaryLoad()){
 const host=document.getElementById("watchVitalHistory");if(!host)return;
 const rows=diary.vitals||[];
 host.innerHTML=["heart","oxygen"].map(metric=>{
  const day=healthVitalDaily(rows,metric,healthDiaryDay),p=healthVitalPreview(metric),unit=healthVitalUnit(metric);
  const text=day.count?day.latest.value+unit:"No saved readings";
  const detail=day.count?day.count+" readings · "+day.min+unit+" – "+day.max+unit+" · mean "+day.mean+unit+" · latest "+day.latest.time:"No readings saved for this day.";
  return '<div class="panel health-watch-card"><div class="section-heading"><h2>'+healthVitalName(metric)+'</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div><strong>'+lifeEscape(text)+'</strong><p class="small">'+lifeEscape(detail)+'</p>'+
   (p?'<button type="button" class="primary full" data-vital="'+metric+'" onclick="reviewHealthVitals(this.dataset.vital)">Compare &amp; save '+p.records.length+' readings</button><p class="small">Compare the displayed time/value with Aolon first.</p>':'')+
   (day.count?'<details><summary class="small">View saved readings</summary><div style="max-height:240px;overflow:auto">'+day.items.map(r=>'<div class="watch-function-row"><span>'+lifeEscape(r.time)+'</span><strong>'+r.value+unit+'</strong></div>').join("")+'</div></details><button type="button" class="secondary full" data-vital="'+metric+'" onclick="removeHealthVitalsDay(this.dataset.vital)">Remove this day’s readings</button>':'')+'</div>';
 }).join("");
}
async function reviewHealthVitals(metric){
 const p=healthVitalPreview(metric);if(!p)return lifeToast("No verified protocol preview to review.");
 const sorted=[...p.records].sort((a,b)=>healthVitalKey(a).localeCompare(healthVitalKey(b))),last=sorted[sorted.length-1],unit=healthVitalUnit(metric);
 const compare=last.date+" "+last.time+": "+last.value+unit;
 if(!await lifeConfirm("Compare this exact watch reading with the same date and time in Aolon: "+compare+". Confirm ONLY if it matches. Save "+sorted.length+" watch-reported readings locally? Duplicate time slots are replaced only by newer readings. No automatic upload; these estimates are not medical measurements.","Compare & save "+healthVitalName(metric)+"?"))return;
 const current=healthVitalPreview(metric);if(!current||current.token!==p.token)return lifeToast("Preview changed. Compare again.");
 const diary=healthDiaryLoad(),merged=healthVitalMerge(diary.vitals,p.records);
 if(merged.length>20000)return lifeToast("The watch history storage limit is reached. Export a backup and remove older readings before importing more.");
 diary.vitals=merged;
 if(healthDiarySave(diary)){
  try{window.LifeExpAndroid?.clearVitalPreview?.(metric,p.token)}catch(e){}
  healthDiaryDay=last.date;renderHealthDiary();setHealthTab("watch");lifeToast(healthVitalName(metric)+" readings saved locally.");
 }
}
async function removeHealthVitalsDay(metric){
 if(!["heart","oxygen"].includes(metric))return;
 const date=healthDiaryDay;
 if(!await lifeConfirm("Remove "+healthVitalName(metric)+" readings for "+date+"? Other health records stay unchanged.","Remove readings?"))return;
 const diary=healthDiaryLoad();diary.vitals=diary.vitals.filter(r=>r.metric!==metric||r.date!==date);
 if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Readings removed.")}
}
/* Reviewed watch-reported sleep totals, not a medical sleep assessment. */
function healthSleepValid(r){
 return !!r&&r.source==="ute-watch"&&lifeValidDate(r.date)&&["deep","light","awake","rem"].every(k=>Number.isInteger(r[k])&&r[k]>=0&&r[k]<=1440)&&r.deep+r.light+r.rem>0&&r.deep+r.light+r.awake+r.rem<=1440&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=8640000000000000;
}
function healthSleepMerge(existing,incoming){
 const byDate=new Map();
 for(const r of [...existing,...incoming]){
  if(!healthSleepValid(r))continue;
  const old=byDate.get(r.date);
  if(!old||r.observedAt>=old.observedAt)byDate.set(r.date,{source:"ute-watch",date:r.date,deep:r.deep,light:r.light,awake:r.awake,rem:r.rem,observedAt:r.observedAt});
 }
 return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function healthSleepPreview(){
 if(storageGet(KEY_LOGIN)!=="true")return null;
 try{
  const raw=window.LifeExpAndroid?.getSleepPreview?.();if(!raw)return null;
  const p=JSON.parse(raw);
  if(typeof p.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(p.records)||!p.records.length||p.records.length>92||!p.records.every(r=>healthSleepValid(r)&&r.date<=lifeDateToday())||new Set(p.records.map(r=>r.date)).size!==p.records.length)return null;
  return p;
 }catch(e){return null}
}
function healthSleepDuration(r){const n=r.deep+r.light+r.rem;return Math.floor(n/60)+"h "+n%60+"m"}
function healthSleepDetail(r){return "Deep "+r.deep+" min · Light "+r.light+" min · REM "+r.rem+" min · Awake "+r.awake+" min"}
function renderSleepTracker(diary=healthDiaryLoad()){
 const host=document.getElementById("watchSleepHistory");if(!host)return;
 const saved=diary.sleep.find(r=>r.date===healthDiaryDay),preview=healthSleepPreview();
 const pending=preview?[...preview.records].reverse():[];
 host.innerHTML='<div class="panel health-watch-card"><div class="section-heading"><h2>Sleep</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div><strong>'+(saved?healthSleepDuration(saved):"No saved sleep")+'</strong><p class="small">'+(saved?healthSleepDetail(saved):"No sleep saved for this date. Missing data is not zero sleep.")+'</p>'+
  (saved?'<button type="button" class="secondary full" onclick="removeHealthSleepDay()">Remove this night</button>':'')+
  (pending.length?'<p class="small">Review each night separately against Aolon. Incomplete nights are excluded.</p>'+pending.map(r=>'<div class="watch-function-row"><div><strong>'+lifeEscape(r.date)+' · '+healthSleepDuration(r)+'</strong><p class="small">'+healthSleepDetail(r)+'</p></div></div><button type="button" class="primary full" data-sleep-date="'+r.date+'" onclick="reviewHealthSleep(this.dataset.sleepDate)">Compare &amp; save '+r.date+'</button>').join(""):'')+
  '<p class="small">Watch-reported sleep stages are estimates, not medical measurements.</p></div>';
}
async function reviewHealthSleep(date){
 const p=healthSleepPreview(),r=p?.records.find(v=>v.date===date);if(!r)return lifeToast("No reviewable sleep night.");
 if(!await lifeConfirm("Compare "+date+" with Aolon: "+healthSleepDuration(r)+" asleep (excluding awake). "+healthSleepDetail(r)+". Confirm ONLY if all displayed totals match. Save this night locally? Newer records replace only the same date.","Compare & save sleep?"))return;
 const current=healthSleepPreview(),checked=current?.records.find(v=>v.date===date);
 if(!current||current.token!==p.token||!checked||JSON.stringify(checked)!==JSON.stringify(r))return lifeToast("Preview changed. Compare again.");
 const diary=healthDiaryLoad(),merged=healthSleepMerge(diary.sleep,[r]);
 if(merged.length>3650)return lifeToast("Sleep storage limit reached. Back up and remove older nights.");
 diary.sleep=merged;
 if(healthDiarySave(diary)){
  try{window.LifeExpAndroid?.clearSleepDay?.(p.token,date)}catch(e){}
  healthDiaryDay=date;renderHealthDiary();setHealthTab("watch");lifeToast("Watch sleep saved locally.");
 }
}
async function removeHealthSleepDay(){
 const date=healthDiaryDay;
 if(!await lifeConfirm("Remove the saved sleep night for "+date+"? All other health records stay unchanged.","Remove sleep?"))return;
 const diary=healthDiaryLoad();diary.sleep=diary.sleep.filter(r=>r.date!==date);
 if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Sleep removed.")}
}
/* Watch workout history stays separate from manual workout/energy totals. */
const WATCH_SPORT_NAMES=["","Running","Cycling","Jump rope","Swimming","Badminton","Table tennis","Tennis","Climbing","Walking","Basketball","Football","Baseball","Volleyball","Cricket","Rugby","Hockey","Dance","Spinning","Yoga","Sit-ups"];
function healthSportsName(mode){return WATCH_SPORT_NAMES[mode]||"Watch activity "+mode}
function healthSportsKey(r){return r.start+"|"+r.mode}
function healthSportsValid(r){
 const bounded=(v,lo,hi)=>v===null||Number.isInteger(v)&&v>=lo&&v<=hi;
 return !!r&&r.source==="ute-watch"&&typeof r.start==="string"&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(r.start)&&lifeValidDate(r.start.slice(0,10))&&Number.isInteger(r.mode)&&r.mode>=1&&r.mode<=254&&
  bounded(r.spanSeconds,1,86400)&&bounded(r.durationSeconds,1,86400)&&(r.durationSeconds===null||r.spanSeconds!==null&&r.durationSeconds<=r.spanSeconds)&&
  bounded(r.steps,0,16777214)&&bounded(r.kcal,0,65534)&&bounded(r.distanceMeters,0,254990)&&bounded(r.jumps,0,65534)&&(r.mode===3||r.jumps===null)&&
  bounded(r.avgHr,41,199)&&bounded(r.minHr,41,199)&&bounded(r.maxHr,41,199)&&((r.avgHr===null&&r.minHr===null&&r.maxHr===null)||(r.avgHr!==null&&r.minHr!==null&&r.maxHr!==null&&r.minHr<=r.avgHr&&r.avgHr<=r.maxHr))&&
  [r.spanSeconds,r.steps,r.kcal,r.distanceMeters,r.jumps,r.avgHr].some(v=>v!==null)&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=8640000000000000;
}
function healthSportsMerge(existing,incoming){
 const bySession=new Map();
 for(const r of [...existing,...incoming]){
  if(!healthSportsValid(r))continue;
  const key=healthSportsKey(r),old=bySession.get(key);
  if(!old||r.observedAt>=old.observedAt)bySession.set(key,{source:"ute-watch",start:r.start,mode:r.mode,spanSeconds:r.spanSeconds,durationSeconds:r.durationSeconds,steps:r.steps,kcal:r.kcal,distanceMeters:r.distanceMeters,jumps:r.jumps,avgHr:r.avgHr,minHr:r.minHr,maxHr:r.maxHr,observedAt:r.observedAt});
 }
 return [...bySession.values()].sort((a,b)=>healthSportsKey(a).localeCompare(healthSportsKey(b)));
}
function healthSportsPreview(){
 if(storageGet(KEY_LOGIN)!=="true")return null;
 try{
  const raw=window.LifeExpAndroid?.getSportsPreview?.();if(!raw)return null;
  const p=JSON.parse(raw);
  if(typeof p.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(p.records)||!p.records.length||p.records.length>200||!p.records.every(r=>healthSportsValid(r)&&r.start.slice(0,10)<=lifeDateToday())||new Set(p.records.map(healthSportsKey)).size!==p.records.length)return null;
  return p;
 }catch(e){return null}
}
function healthSportsDetail(r){
 const time=n=>Math.floor(n/60)+" min "+n%60+" sec";
 const fmt=(n,unit)=>n===null?"Unavailable":n.toLocaleString("en-MY")+" "+unit;
 let detail=r.durationSeconds!==null?"Recorded duration "+time(r.durationSeconds):r.spanSeconds!==null?"Clock span "+time(r.spanSeconds):"Duration unavailable";
 detail+=" · Steps "+fmt(r.steps,"steps")+" · Energy "+fmt(r.kcal,"kcal")+" · Distance "+(r.distanceMeters===null?"Unavailable":(r.distanceMeters/1000).toFixed(2)+" km");
 if(r.mode===3)detail+=" · Jumps "+fmt(r.jumps,"jumps");
 detail+=" · Heart rate "+(r.avgHr===null?"Unavailable":r.avgHr+" bpm avg ("+r.minHr+"–"+r.maxHr+")");
 return detail;
}
function renderSportsTracker(diary=healthDiaryLoad()){
 const host=document.getElementById("watchSportsHistory");if(!host)return;
 const saved=diary.watchSports.filter(r=>r.start.slice(0,10)===healthDiaryDay),preview=healthSportsPreview(),pending=preview?[...preview.records].reverse():[];
 const row=(r,action)=>'<div class="watch-function-row"><div><strong>'+lifeEscape(healthSportsName(r.mode))+' · '+lifeEscape(r.start.replace("T"," "))+'</strong><p class="small">'+lifeEscape(healthSportsDetail(r))+'</p></div></div><button type="button" class="'+(action==="review"?"primary":"secondary")+' full" data-sports-key="'+lifeEscape(healthSportsKey(r))+'" onclick="'+(action==="review"?"reviewHealthSports":"removeHealthSports")+'(this.dataset.sportsKey)">'+(action==="review"?"Compare &amp; save":"Remove session")+'</button>';
 host.innerHTML='<div class="panel health-watch-card"><div class="section-heading"><h2>Watch workouts</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div>'+
  (saved.length?saved.map(r=>row(r,"remove")).join(""):'<p class="small">No watch workouts saved for this date.</p>')+
  (pending.length?'<p class="small">Review each session against Aolon. Missing duration remains unavailable.</p>'+pending.map(r=>row(r,"review")).join(""):'')+
  '<p class="small">Watch estimates are stored separately to avoid counting the same workout or calories twice.</p></div>';
}
async function reviewHealthSports(key){
 const p=healthSportsPreview(),r=p?.records.find(v=>healthSportsKey(v)===key);if(!r)return lifeToast("No reviewable watch session.");
 if(!await lifeConfirm("Compare "+healthSportsName(r.mode)+" on "+r.start.replace("T"," ")+" against Aolon: "+healthSportsDetail(r)+". Confirm only if available values match. Missing values stay unavailable. Save this session locally, separate from manual workouts? A newer review replaces only the same session.","Compare & save watch workout?"))return;
 const current=healthSportsPreview(),checked=current?.records.find(v=>healthSportsKey(v)===key);
 if(!current||current.token!==p.token||!checked||JSON.stringify(checked)!==JSON.stringify(r))return lifeToast("Preview changed. Compare again.");
 const diary=healthDiaryLoad(),merged=healthSportsMerge(diary.watchSports,[r]);
 if(merged.length>5000)return lifeToast("Watch workout storage limit reached. Back up and remove older sessions.");
 diary.watchSports=merged;
 if(healthDiarySave(diary)){
  try{window.LifeExpAndroid?.clearSportsSession?.(p.token,key)}catch(e){}
  healthDiaryDay=r.start.slice(0,10);renderHealthDiary();setHealthTab("watch");lifeToast("Watch workout saved locally.");
 }
}
async function removeHealthSports(key){
 if(!await lifeConfirm("Remove this saved watch session? Manual workouts and other records stay unchanged.","Remove watch workout?"))return;
 const diary=healthDiaryLoad();diary.watchSports=diary.watchSports.filter(r=>healthSportsKey(r)!==key);
 if(healthDiarySave(diary)){renderHealthDiary();lifeToast("Watch workout removed.")}
}
function watchCardModel(nativeStatus,available){
 if(!available)return {status:"APK only",name:"Wearable connection",check:"Not available in browser",hint:"Install the Android APK to check your watch. No health data is synced.",time:"",tone:"neutral"};
 const v=nativeStatus||{},labels={none:"Not checked yet",checking:"Check in progress",inspected:"Services inspected successfully","ute-ready":"UTE services detected",capabilities:"UTE capabilities verified","steps-preview":"Experimental step records received","steps-empty":"Step query returned no verified records","function-preview":"Watch function response received",failed:"Could not complete check",cancelled:"Check stopped"};
 const connection=v.connection==="connected"?"Connected for check":v.connection==="connecting"?"Connecting…":"Disconnected";
 return {status:connection,name:typeof v.device==="string"&&v.device?v.device:"No watch checked",check:labels[v.outcome]||labels.none,hint:"Choose your watch in the Watch tab to enable automatic reconnect and supported history sync.",time:Number.isFinite(v.checkedAt)&&v.checkedAt>0?new Date(v.checkedAt).toLocaleString("en-MY"):"",tone:v.connection==="connected"?"connected":v.connection==="connecting"?"pending":"neutral"};
}
function watchPersistentState(){
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.getPersistentWatchStatus==="function";
 if(!available)return {available:false,active:false,state:"off",name:""};
 try{const v=JSON.parse(bridge.getPersistentWatchStatus());return {available:true,active:v.active===true,state:v.state,name:typeof v.name==="string"?v.name:""}}catch(e){return {available:true,active:false,state:"off",name:""}}
}
function persistentWatchLabel(state){
 return ({connected:"Connected",connecting:"Connecting…",reconnecting:"Reconnecting…",paused:"Paused for testing",unavailable:"Unavailable",off:"Disconnected"})[state]||"Disconnected";
}
function renderPersistentWatch(){
 const badge=document.getElementById("watchLinkState");if(!badge)return;
 const p=watchPersistentState();
 badge.textContent=p.available?persistentWatchLabel(p.state):"APK only";
 badge.dataset.tone=p.state==="connected"?"connected":p.active?"pending":"neutral";
 document.getElementById("watchLinkDevice").textContent=p.state==="unavailable"?"Connection ended. Select your watch again.":p.name||"No active watch link";
 const connect=document.getElementById("watchLinkConnect");connect.disabled=!p.available||p.active;connect.textContent=p.state==="unavailable"?"Try again":p.active?"Automatic connection enabled":"Select watch & enable auto sync";
 document.getElementById("watchLinkDisconnect").disabled=!p.available||(!p.active&&p.state!=="unavailable");
 renderAutoWatchStatus();
}
function keepWatchConnected(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const bridge=window.LifeExpAndroid;if(typeof bridge?.openWatchLinkPicker==="function")bridge.openWatchLinkPicker();
 else lifeToast("Keep connected requires the Android APK.");
}
async function disconnectPersistentWatch(){
 if(!await lifeConfirm("Disconnect and forget this watch? Automatic reconnection and sync stop. Saved readings and official watch pairing stay unchanged. Any pending unsaved readings are discarded.","Disconnect watch?"))return;
 autoWatchTick();
 try{window.LifeExpAndroid?.disconnectWatch?.()}catch(e){}
 autoWatchSaveMessage="";autoWatchSaveOutcome="not-attempted";
 renderPersistentWatch();renderWatchCard();
}
function renderWatchCard(){
 const badge=document.getElementById("healthWatchStatus");if(!badge)return;
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.getWearableStatus==="function";
 let raw=null;
 if(available)try{raw=JSON.parse(bridge.getWearableStatus())}catch(e){}
 const m=watchCardModel(raw,available),link=watchPersistentState();
 if(link.active){m.status=persistentWatchLabel(link.state);m.name=link.name||m.name;m.tone=link.state==="connected"?"connected":"pending";m.hint="Automatic reconnect and supported history sync enabled. Manual tests temporarily pause the link."}
 if(link.available&&link.state==="unavailable"){m.status="Link unavailable";m.name=link.name||m.name;m.tone="neutral";m.hint="Reconnect in the Watch tab when Bluetooth and your watch are available. Saved records are unchanged."}
 badge.textContent=m.status;badge.dataset.tone=m.tone;
 document.getElementById("healthWatchName").textContent=m.name;
 document.getElementById("healthWatchCheck").textContent=m.check;
 document.getElementById("healthWatchTime").textContent=m.time?m.time+" · this app session":"";
 document.getElementById("healthWatchHint").textContent=m.hint;
 document.getElementById("healthWatchInspect").disabled=!available;
 renderPersistentWatch();
}
/* Pending native previews and saved day counts are deliberately separate.
 * A response packet or test result string is not evidence of a usable import. */
function watchReviewModel(diary,date,previews){
 const specs=[
  ["steps","Steps","received hours",diary.steps.filter(r=>r.date===date).length,"saved hours"],
  ["heart","Heart rate","readings",diary.vitals.filter(r=>r.metric==="heart"&&r.date===date).length,"saved readings"],
  ["oxygen","Blood oxygen","readings",diary.vitals.filter(r=>r.metric==="oxygen"&&r.date===date).length,"saved readings"],
  ["sleep","Sleep","nights",diary.sleep.filter(r=>r.date===date).length,"saved nights"],
  ["sports","Watch workouts","sessions",diary.watchSports.filter(r=>r.start.slice(0,10)===date).length,"saved sessions"]
 ];
 return specs.map(([id,name,unit,saved,savedUnit])=>{
  const pending=previews[id]?.records?.length||0;
  return {id,name,pending,saved,status:pending?"Ready to review":saved?"Saved for selected day":"No saved data",detail:(pending?pending+" "+unit+" to compare · ":"")+(saved?saved+" "+savedUnit:"No records for selected day")};
 });
}
function renderWatchReviewQueue(diary=healthDiaryLoad()){
 const host=document.getElementById("watchReviewQueue");if(!host)return;
 const previews={steps:healthStepPreview(),heart:healthVitalPreview("heart"),oxygen:healthVitalPreview("oxygen"),sleep:healthSleepPreview(),sports:healthSportsPreview()};
 const rows=watchReviewModel(diary,healthDiaryDay,previews),count=rows.filter(r=>r.pending>0).length;
 document.getElementById("watchReviewSummary").textContent=count?count+" data types ready to review · "+healthDiaryDay:"Saved records for "+healthDiaryDay+" · no new previews";
 host.innerHTML=rows.map(r=>'<div class="watch-function-row watch-review-row"><div><strong>'+lifeEscape(r.name)+'</strong><small>'+lifeEscape(r.detail)+'</small><span class="health-watch-status" data-tone="'+(r.pending?"pending":r.saved?"connected":"neutral")+'">'+lifeEscape(r.status)+'</span></div>'+
  (r.pending?'<button class="primary" type="button" data-watch-review="'+r.id+'" onclick="openWatchReview(this.dataset.watchReview)">Review</button>':'')+'</div>').join("");
}
function openWatchReview(id){
 if(storageGet(KEY_LOGIN)!=="true")return;
 if(id==="steps")return reviewHealthSteps();
 if(id==="heart"||id==="oxygen")return reviewHealthVitals(id);
 if(id==="sleep"||id==="sports"){
  const preview=id==="sleep"?healthSleepPreview():healthSportsPreview();
  if(!preview)return lifeToast("No preview to review. Run the matching watch test first.");
  const host=document.getElementById(id==="sleep"?"watchSleepHistory":"watchSportsHistory");
  const button=host?.querySelector(id==="sleep"?"[data-sleep-date]":"[data-sports-key][onclick^=review]");
  if(!button)return lifeToast("No preview to review.");
  button.focus({preventScroll:true});button.scrollIntoView({block:"center",behavior:"auto"});
 }
}
const WATCH_TESTS=[
 ["battery","Battery","Battery percentage"],["firmware","Firmware","Device version (read only)"],
 ["heart","Heart rate","Provisional history readings"],["oxygen","Blood oxygen","Provisional history readings"],["pressure","Blood pressure","History response"],
 ["sleep","Sleep","History response"],["breathing","Breathing rate","No dedicated reading verified; optional diagnostic"],
 ["stress","Stress","History response"],["sports","Sports & workouts","Provisional workout summaries"]
];
function renderWatchFunctions(){
 const host=document.getElementById("watchFunctionList");if(!host)return;
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.openWatchFunction==="function";
 let data={};try{data=JSON.parse(bridge?.getWatchFunctionResults?.()||"{}")||{}}catch(e){}
 host.innerHTML=WATCH_TESTS.map(([id,name,detail])=>'<div class="watch-function-row"><div><strong>'+lifeEscape(name)+'</strong><small>'+lifeEscape(detail)+'</small><span class="small">'+lifeEscape(typeof data[id]==="string"?data[id]:"Not tested")+'</span></div><button type="button" class="secondary" data-watch-test="'+id+'" onclick="testWatchFunction(this.dataset.watchTest)" '+(available?"":"disabled")+'>Test</button></div>').join("");
 const batchButton=document.getElementById("watchRunAll");if(batchButton)batchButton.disabled=!available;
 const liveButton=document.getElementById("watchLiveTest");if(liveButton)liveButton.disabled=!available;
 const liveResult=document.getElementById("watchLiveResult");if(liveResult)liveResult.textContent=typeof data.live==="string"?data.live:"Not tested";
 document.getElementById("watchFunctionPlatform").textContent=available?"Select one function at a time. Reports stay in this session.":"The Android APK is required for direct Bluetooth tests.";
}
function testWatchFunction(id){
 if(storageGet(KEY_LOGIN)!=="true"||!(id==="all"||id==="live"||WATCH_TESTS.some(t=>t[0]===id)))return;
 const bridge=window.LifeExpAndroid;
 if(bridge&&typeof bridge.openWatchFunction==="function")bridge.openWatchFunction(id);else lifeToast("Watch tests require the Android APK.");
}
if(typeof window!=="undefined"&&typeof window.setInterval==="function"&&window.LifeExpAndroid)window.setInterval(()=>{
 if(document.hidden)return;
 const saved=autoWatchTick();
 if(typeof activeScreenId!=="undefined"&&activeScreenId==="healthScreen"&&storageGet(KEY_LOGIN)==="true"){
  if(saved)renderHealthDiary();else renderWatchCard();
 }else if(typeof activeScreenId!=="undefined"&&activeScreenId==="dashboardScreen"&&storageGet(KEY_LOGIN)==="true"){
  if(saved)renderMissionDashboard();else missionRefreshWatch();
 }
},2000);
function openLifeWearableLab(){
 const bridge=window.LifeExpAndroid;
 if(bridge&&typeof bridge.openWearableDiagnostics==="function"){bridge.openWearableDiagnostics();return}
 lifeToast("Wearable lab is available in the Android APK. No direct watch sync is enabled.");
}
function openHealthWorkoutForm(id=null,presetExerciseId=null){
 const old=id?healthDiaryLoad().workouts.find(e=>e.id===String(id)):null;healthWorkoutEditingId=old?.id||null;exerciseBeginDraft(old,presetExerciseId);const preset=LIFE_EXERCISES.find(x=>x.id===presetExerciseId);
 const body='<form id="healthWorkoutForm" onsubmit="saveHealthWorkout(event)"><div class="field"><label for="healthWorkoutTitle">Workout / activity</label><input id="healthWorkoutTitle" required maxlength="120" value="'+lifeEscape(old?.title||preset?.name||"")+'" placeholder="e.g. Walking or strength session"></div><div class="debt-form-grid"><div class="field"><label for="healthWorkoutType">Type</label><select id="healthWorkoutType">'+healthOptions(HEALTH_WORKOUT_TYPES,old?.category||preset?.category||"Cardio")+'</select></div><div class="field"><label for="healthWorkoutDifficulty">Difficulty</label><select id="healthWorkoutDifficulty">'+healthOptions(HEALTH_LEVELS,old?.difficulty||"Any level")+'</select></div><div class="field"><label for="healthWorkoutEquipment">Equipment</label><select id="healthWorkoutEquipment">'+healthOptions(HEALTH_EQUIPMENT,old?.equipment||"None")+'</select></div><div class="field"><label for="healthWorkoutMinutes">Minutes (optional)</label><input id="healthWorkoutMinutes" type="number" min="1" max="1440" step="1" value="'+lifeEscape(old?.minutes??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutEnergy">Workout energy burned (optional kcal)</label><input id="healthWorkoutEnergy" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.burnedKcal??"")+'" placeholder="Enter your measured or estimated value"><small class="small">Counted only when completed; never deducted from food calories.</small></div><div class="field full-width"><label for="healthWorkoutSource">Activity data source</label><select id="healthWorkoutSource"><option value="manual" '+((old?.source||"manual")==="manual"?"selected":"")+'>Manual entry</option><option value="aolon" '+(old?.source==="aolon"?"selected":"")+'>Aolon GT6 Pro (manual)</option><option value="other" '+(old?.source==="other"?"selected":"")+'>Other wearable (manual)</option></select></div><div class="field"><label for="healthWorkoutDistance">Distance (km, optional)</label><input id="healthWorkoutDistance" type="number" min="0" max="1000" step="0.01" value="'+lifeEscape(old?.distanceKm??"")+'" placeholder="Unknown"></div><div class="field"><label for="healthWorkoutSteps">Steps (optional)</label><input id="healthWorkoutSteps" type="number" min="0" max="200000" step="1" value="'+lifeEscape(old?.steps??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutDate">Planned date</label><input id="healthWorkoutDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div>'+exerciseFormMarkup()+'<div class="field"><label for="healthWorkoutNotes">Exercise notes</label><textarea id="healthWorkoutNotes" maxlength="1000" rows="3" placeholder="Your chosen exercises, sets, repetitions or pace">'+lifeEscape(old?.notes||"")+'</textarea></div><div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthWorkout()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit workout":"Plan a workout",body);exerciseRenderDraft();
}
function saveHealthWorkout(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const diary=healthDiaryLoad(),old=diary.workouts.find(e=>e.id===healthWorkoutEditingId),raw=document.getElementById("healthWorkoutMinutes").value,energy=document.getElementById("healthWorkoutEnergy").value,distance=document.getElementById("healthWorkoutDistance").value,steps=document.getElementById("healthWorkoutSteps").value;
 if(healthWorkoutEditingId&&!old)return lifeToast("This workout is no longer available.");
 const workout={id:old?.id||("workout-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),title:document.getElementById("healthWorkoutTitle").value.trim(),category:document.getElementById("healthWorkoutType").value,difficulty:document.getElementById("healthWorkoutDifficulty").value,equipment:document.getElementById("healthWorkoutEquipment").value,minutes:raw===""?null:Number(raw),burnedKcal:energy===""?null:Number(energy),source:document.getElementById("healthWorkoutSource").value,distanceKm:distance===""?null:Number(distance),steps:steps===""?null:Number(steps),exercises:exerciseWorkoutSnapshot(),date:healthDateInputValue("healthWorkoutDate"),notes:document.getElementById("healthWorkoutNotes").value.trim(),done:old?.done||false};
 if(!healthWorkoutValid(workout)){lifeToast("Check the activity name, date, exercise values and optional reported metrics.");return}
 if(old)diary.workouts[diary.workouts.findIndex(e=>e.id===old.id)]=workout;else diary.workouts.push(workout);
 if(healthDiarySave(diary)){healthDiaryDay=workout.date;cfCloseModal();renderHealthDiary();lifeToast("Workout plan saved.")}
}
function toggleHealthWorkout(id){
 const diary=healthDiaryLoad(),w=diary.workouts.find(e=>e.id===String(id));if(!w)return;
 w.done=!w.done;if(healthDiarySave(diary)){renderHealthDiary();lifeToast(w.done?"Workout completed.":"Marked as planned.")}
}
async function deleteHealthWorkout(){
 const id=healthWorkoutEditingId;if(!id||!await lifeConfirm("Delete this workout from your plan and history?","Delete workout?"))return;
 const diary=healthDiaryLoad();diary.workouts=diary.workouts.filter(e=>e.id!==id);
 if(healthDiarySave(diary)){cfCloseModal();renderHealthDiary();lifeToast("Workout deleted.")}
}

