/* HEALTH DIARY */
const HEALTH_DIARY_KEY="life_exp_health_diary_v1";
let healthDiaryDay=lifeDateToday(),healthDayClock=healthDiaryDay,healthFollowToday=true;
let healthRenderedDay="",healthRenderedToday="",healthRenderedPastView=null;
// Selecting today follows the device's local calendar. An explicitly
// selected historical or future day stays pinned even after it becomes today.
function healthSetDiaryDay(value){
 if(!lifeValidDate(value))return false;
 healthDiaryDay=value;healthFollowToday=value===lifeDateToday();return true;
}
function healthUpdateCalendarClock(today=lifeDateToday()){
 if(!lifeValidDate(today)||today===healthDayClock)return false;
 if(healthFollowToday){
  if(healthDiaryDay===healthDayClock)healthDiaryDay=today;
  else if(healthDiaryDay!==today)healthFollowToday=false;
 }
 healthDayClock=today;return true;
}
function lifeCanRefreshLocalCalendar(){
 return storageGet(KEY_LOGIN)==="true"&&!document.hidden&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)
  &&!document.getElementById("lifeDialogOverlay")&&!document.getElementById("cfModal");
}
function healthRefreshSelectedView(){
 if(!lifeCanRefreshLocalCalendar())return false;
 const changed=healthUpdateCalendarClock();
 if(changed||healthRenderedDay!==healthDiaryDay||healthRenderedToday!==lifeDateToday()||(typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh("healthScreen"))||(healthRenderedPastView&&typeof watchPastViewChanged==="function"&&watchPastViewChanged(healthRenderedPastView,watchPastDisplay()))){
  renderHealthDiary();return true;
 }
 return false;
}
let healthEditingId=null,healthMealRevision=null,healthPlanSourceRevision=null;
function lifeValidDate(value){
 return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value;
}
/* LOCAL FOOD LIBRARY: user-defined calories per unit and immutable portions. */
function healthFoodDecimal(input,places,max){
 if(!["number","string"].includes(typeof input))return null;
 const raw=String(input).trim();
 if(raw.length>20||!new RegExp("^(?:[0-9]+(?:\\.[0-9]{1,"+places+"})?|\\.[0-9]{1,"+places+"})$").test(raw))return null;
 const [whole,fraction=""]=raw.split("."),scaled=BigInt(whole||"0")*10n**BigInt(places)+BigInt(fraction.padEnd(places,"0")||"0");
 if(scaled>BigInt(max)*10n**BigInt(places))return null;
 return Number(scaled);
}
function healthFoodValid(e){
 return !!e&&typeof e==="object"&&!Array.isArray(e)&&Object.keys(e).length===4&&typeof e.id==="string"&&/^food-[a-zA-Z0-9_-]{1,90}$/.test(e.id)&&typeof e.name==="string"&&e.name.trim()===e.name&&e.name.length>0&&e.name.length<=120&&typeof e.unit==="string"&&e.unit.trim()===e.unit&&e.unit.length>0&&e.unit.length<=30&&typeof e.perUnitKcal==="number"&&healthFoodDecimal(e.perUnitKcal,2,100000)!==null;
}
function healthFoodListValid(items){
 return Array.isArray(items)&&items.length<=500&&items.every(healthFoodValid)&&new Set(items.map(e=>e.id)).size===items.length;
}
function healthFoodCalories(perUnit,quantity){
 const a=healthFoodDecimal(perUnit,2,100000),b=healthFoodDecimal(quantity,3,1000);
 if(a===null||b===null||b<=0)return null;
 const total=(BigInt(a)*BigInt(b)+50000n)/100000n;
 return total<=100000n?Number(total):null;
}
function healthFoodPortionValid(p){
 return !!p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===5&&healthFoodValid({id:p.foodId,name:p.name,unit:p.unit,perUnitKcal:p.perUnitKcal})&&typeof p.quantity==="number"&&healthFoodCalories(p.perUnitKcal,p.quantity)!==null;
}
function healthFoodPortionMatches(record){
 return record.foodPortion===undefined||healthFoodPortionValid(record.foodPortion)&&record.food===record.foodPortion.name&&record.kcal===healthFoodCalories(record.foodPortion.perUnitKcal,record.foodPortion.quantity);
}
function healthFoodPortionLabel(p){return healthFoodPortionValid(p)?p.quantity+" × "+p.unit+" · "+p.perUnitKcal+" kcal per "+p.unit:""}
let healthFoodDraft=null;
function healthFoodPortionMarkup(prefix,diary,record){
 const foods=diary.foods||[],saved=healthFoodPortionValid(record?.foodPortion)?structuredClone(record.foodPortion):null;
 healthFoodDraft={prefix,foods:foods.map(e=>structuredClone(e)),saved,choice:saved?"snapshot":"",form:null};
 return '<div class="field"><label for="'+prefix+'SavedFood">Saved food or manual entry</label><select id="'+prefix+'SavedFood"><option value="">Manual entry</option>'+(saved?'<option value="snapshot" selected>Saved portion · '+lifeEscape(saved.name)+'</option>':"")+foods.map(e=>'<option value="'+lifeEscape(e.id)+'">'+lifeEscape(e.name+" · "+e.perUnitKcal+" kcal / "+e.unit)+'</option>').join("")+'</select><small class="small">'+(foods.length?"Choose a reusable food for automatic calorie calculation.":"Add foods in Nutrition → My foods, then choose them here.")+'</small></div><div class="field '+(saved?"":"hidden")+'" id="'+prefix+'PortionFields"><label for="'+prefix+'Quantity">Quantity <span id="'+prefix+'Unit">'+lifeEscape(saved?"("+saved.unit+")":"")+'</span></label><input id="'+prefix+'Quantity" type="number" min="0.001" max="1000" step="0.001" value="'+lifeEscape(saved?.quantity??1)+'"><small class="small" id="'+prefix+'PortionResult"></small></div>';
}
function healthFoodBindPortion(prefix){
 const draft=healthFoodDraft,form=document.getElementById(prefix+"Form"),select=document.getElementById(prefix+"SavedFood"),quantity=document.getElementById(prefix+"Quantity");
 if(!draft||draft.prefix!==prefix||!form||!select||!quantity)return;
 draft.form=form;select.addEventListener("change",()=>{draft.choice=select.value;quantity.value=draft.choice==="snapshot"?String(draft.saved.quantity):"1";healthFoodUpdatePortion(draft)});
 quantity.addEventListener("input",()=>healthFoodUpdatePortion(draft));
 healthFoodUpdatePortion(draft);
}
function healthFoodSelected(draft){
 if(draft.choice==="snapshot")return draft.saved?{id:draft.saved.foodId,name:draft.saved.name,unit:draft.saved.unit,perUnitKcal:draft.saved.perUnitKcal}:null;
 return draft.foods.find(e=>e.id===draft.choice)||null;
}
function healthFoodUpdatePortion(draft){
 if(healthFoodDraft!==draft||!draft.form?.isConnected)return;
 const prefix=draft.prefix,food=healthFoodSelected(draft),name=document.getElementById(prefix+"Food"),kcal=document.getElementById(prefix+"Kcal"),qty=document.getElementById(prefix+"Quantity"),fields=document.getElementById(prefix+"PortionFields");
 fields.classList.toggle("hidden",!food);qty.disabled=!food;name.readOnly=!!food;kcal.readOnly=!!food;
 if(!food)return;
 const total=healthFoodCalories(food.perUnitKcal,qty.value);
 name.value=food.name;kcal.value=total===null?"":String(total);
 document.getElementById(prefix+"Unit").textContent="("+food.unit+")";
 document.getElementById(prefix+"PortionResult").textContent=total===null?"Enter a valid positive quantity (up to 1000 units).":food.perUnitKcal+" kcal × "+qty.value+" = "+total+" kcal (nearest whole kcal).";
}
function healthFoodReadPortion(prefix){
 const draft=healthFoodDraft,select=document.getElementById(prefix+"SavedFood");
 // Older records and unit tests using the existing manual form have no saved-food selector.
 if(!select||!select.value)return {portion:null,source:null};
 if(!draft||draft.prefix!==prefix||!draft.form?.isConnected)return null;
 const food=healthFoodSelected(draft),qty=document.getElementById(prefix+"Quantity")?.value;
 if(!food||select.value!==draft.choice||healthFoodCalories(food.perUnitKcal,qty)===null)return null;
 const portion={foodId:food.id,name:food.name,unit:food.unit,perUnitKcal:food.perUnitKcal,quantity:Number(qty)};
 return {portion,source:draft.choice==="snapshot"?null:food};
}
function healthFoodSourceUnchanged(food,diary){
 return !food||JSON.stringify(diary.foods?.find(x=>x.id===food.id))===JSON.stringify(food);
}
function healthFoodApplySnapshot(record,portion){
 if(portion)record.foodPortion=portion;else delete record.foodPortion;
 return record;
}
function renderHealthFoodLibrary(){
 const list=document.getElementById("healthFoodLibraryList");if(!list)return;
 const search=document.getElementById("healthFoodLibrarySearch").value.trim().toLowerCase(),foods=(healthDiaryLoad().foods||[]).filter(e=>(e.name+" "+e.unit).toLowerCase().includes(search)).sort((a,b)=>a.name.localeCompare(b.name));
 list.innerHTML=foods.length?foods.map(e=>'<div class="health-plan-item"><div class="health-plan-copy"><strong>'+lifeEscape(e.name)+'</strong><small>'+lifeEscape(e.perUnitKcal+" kcal per "+e.unit)+'</small></div><button type="button" class="secondary" data-food-id="'+lifeEscape(e.id)+'" onclick="editHealthSavedFood(this.dataset.foodId)">Edit</button><button type="button" class="secondary" data-food-id="'+lifeEscape(e.id)+'" onclick="deleteHealthSavedFood(this.dataset.foodId)">Remove</button></div>').join(""):cfEmpty(search?"No matching foods.":"Add a food you eat often.");
}
function openHealthFoodLibrary(){
 healthFoodDraft=null;
 cfShowModal("My foods",'<p class="small">Your reusable calorie estimates, stored only on this device. Set the calories for one chosen unit (egg, cup, serving, etc.). Editing or deleting a saved food never changes older meals.</p><div class="field"><label for="healthFoodLibrarySearch">Find a food</label><input id="healthFoodLibrarySearch" oninput="renderHealthFoodLibrary()" placeholder="Search saved foods"></div><button type="button" class="primary full" onclick="editHealthSavedFood()">＋ Add food</button><div id="healthFoodLibraryList" class="cashflow-list"></div><button type="button" class="secondary full" onclick="cfCloseModal()">Done</button>');
 renderHealthFoodLibrary();
}
async function editHealthSavedFood(id=null){
 const old=id?healthDiaryLoad().foods.find(e=>e.id===String(id)):null;
 if(id&&!old)return lifeToast("Saved food is no longer available.");
 const values=await lifeAskForm(id?"Edit saved food":"Add saved food",[
  {label:"Food / drink name",required:true,value:old?.name||"",placeholder:"e.g. Boiled egg"},
  {label:"One unit",required:true,value:old?.unit||"",placeholder:"e.g. egg, cup, serving"},
  {label:"Calories per unit (kcal)",type:"number",min:0,step:"0.01",required:true,value:old?.perUnitKcal??"",placeholder:"e.g. 70"}
 ],"Save");
 if(!values||!document.getElementById("healthFoodLibraryList")?.isConnected)return;
 const n=healthFoodDecimal(values[2],2,100000),food={id:old?.id||("food-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2))),name:values[0].trim(),unit:values[1].trim(),perUnitKcal:n===null?null:n/100};
 if(!healthFoodValid(food))return lifeToast("Enter a name, serving unit and valid calorie amount.");
 if(healthManualMutation(["foods"],diary=>{
  if(old){const i=diary.foods.findIndex(e=>e.id===old.id);if(i<0||JSON.stringify(diary.foods[i])!==JSON.stringify(old)){lifeToast("Saved food changed. Reopen it to review.");return false}diary.foods[i]=food}
  else{if(diary.foods.length>=500){lifeToast("Food library is full. Remove an unused food first.");return false}diary.foods.push(food)}
 })){renderHealthFoodLibrary();lifeToast("Saved food updated.")}
}
async function deleteHealthSavedFood(id){
 const old=healthDiaryLoad().foods.find(e=>e.id===String(id));if(!old)return;
 if(!await lifeConfirm("Remove "+old.name+" from My foods? Your existing meal plans and logged portions will stay unchanged.","Remove saved food?"))return;
 if(!document.getElementById("healthFoodLibraryList")?.isConnected)return;
 if(healthManualMutation(["foods"],diary=>{const item=diary.foods.find(e=>e.id===old.id);if(!item||JSON.stringify(item)!==JSON.stringify(old)){lifeToast("Saved food changed. Reopen the library.");return false}diary.foods=diary.foods.filter(e=>e.id!==old.id)})){renderHealthFoodLibrary();lifeToast("Saved food removed.")}
}
function healthDiaryLoad(){
 try{
  const raw=JSON.parse(storageGet(HEALTH_DIARY_KEY)||"{}"),data=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{},entries=Array.isArray(data.entries)?data.entries:[];
  return {...data,target:Number.isFinite(data.target)&&data.target>0?data.target:null,entries:entries.filter(e=>e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&Number.isFinite(e.kcal)&&e.kcal>=0&&healthFoodPortionMatches(e)),foods:Array.isArray(data.foods)?data.foods.filter(healthFoodValid):[],plans:Array.isArray(data.plans)?data.plans.filter(healthPlanValid):[],workouts:Array.isArray(data.workouts)?data.workouts.filter(healthWorkoutValid):[],water:Array.isArray(data.water)?data.water.filter(healthWaterValid):[],waterTarget:healthWaterTargetValid(data.waterTarget)?data.waterTarget:null,weights:Array.isArray(data.weights)?data.weights.filter(healthWeightValid):[],steps:healthStepMerge([],Array.isArray(data.steps)?data.steps:[]),vitals:healthVitalMerge([],Array.isArray(data.vitals)?data.vitals:[]),sleep:healthSleepMerge([],Array.isArray(data.sleep)?data.sleep:[]),watchSports:healthSportsMerge([],Array.isArray(data.watchSports)?data.watchSports:[])};
 }catch(e){return {target:null,entries:[],foods:[],plans:[],workouts:[],water:[],waterTarget:null,weights:[],steps:[],vitals:[],sleep:[],watchSports:[]}}
}
function healthDiarySave(data){
 if(!storageSet(HEALTH_DIARY_KEY,JSON.stringify(data))){lifeToast("Could not save your diary. Check device storage.");return false}
 return true;
}
/* Manual health actions write only their declared fields. Display views
 * may filter damaged history for rendering; never persist that projection. */
function healthManualFieldValid(field,value){
 const validators={entries:e=>e&&typeof e.id==="string"&&e.id.length>0&&lifeValidDate(e.date)&&typeof e.food==="string"&&Number.isFinite(e.kcal)&&e.kcal>=0&&(e.meal==null||typeof e.meal==="string")&&(e.foodPortion===undefined||healthFoodPortionMatches(e)),foods:e=>healthFoodValid(e),plans:healthPlanValid,workouts:healthWorkoutValid,water:healthWaterValid,weights:healthWeightValid};
 if(field==="target")return value===null||Number.isFinite(value)&&value>0;
 if(field==="waterTarget")return value===null||healthWaterTargetValid(value);
 if(field==="foods")return healthFoodListValid(value);
 const valid=validators[field];
 return !!valid&&Array.isArray(value)&&value.every(valid)&&new Set(value.map(r=>r.id)).size===value.length&&(field!=="weights"||new Set(value.map(r=>r.date)).size===value.length);
}
function healthManualMutation(fields,mutate){
 if(storageGet(KEY_LOGIN)!=="true")return false;
 if(lifeSaveBusy){lifeToast("Finish the current save or backup first.");return false}
 lifeSaveBusy=true;
 try{
  const {raw,data}=autoWatchLocalDiary(),draft={},prior={};
  for(const field of new Set(fields)){
   const value=Object.hasOwn(data,field)?data[field]:["target","waterTarget"].includes(field)?null:[];
   if(!healthManualFieldValid(field,value)){lifeToast("Saved "+field+" records need review. No records changed.");return false}
   prior[field]=JSON.stringify(value);
   draft[field]=JSON.parse(prior[field]);
  }
  if(mutate(draft)===false)return false;
  let changed=false;
  for(const field of Object.keys(prior)){
   if(!healthManualFieldValid(field,draft[field])){lifeToast("The edited "+field+" records could not be validated. No records changed.");return false}
   if(JSON.stringify(draft[field])!==prior[field]){data[field]=draft[field];changed=true}
  }
  watchWriteVerified(raw,data,changed);
  return true;
 }catch(e){lifeToast("Could not confirm this diary save. Refresh and check your records.");return false}
 finally{lifeSaveBusy=false}
}
function healthDiaryChooseDate(){
 const input=document.getElementById("healthDiaryDate"),date=input.dataset.lifeDateValue??input.value;
 if(healthSetDiaryDay(date))renderHealthDiary()
}
function healthDiaryShift(days){
 if(lifeCanRefreshLocalCalendar())healthUpdateCalendarClock();
 if(healthSetDiaryDay(plannerPlusDays(healthDiaryDay,days)))renderHealthDiary();
}
function renderHealthDiary(){
 const input=document.getElementById("healthDiaryDate");if(!input)return;
 if(lifeCanRefreshLocalCalendar())healthUpdateCalendarClock();
 if(input.dataset.lifeDateReady==="true"){input.dataset.lifeDateValue=healthDiaryDay;input.value=healthDiaryDay.split("-").reverse().join("/")}else input.value=healthDiaryDay;
 const diary=healthDiaryLoad(),items=diary.entries.filter(e=>e.date===healthDiaryDay),total=items.reduce((sum,e)=>sum+e.kcal,0);
 const kcal=n=>Math.round(n).toLocaleString("en-MY")+" kcal";
 document.getElementById("healthDiaryTotal").textContent=kcal(total);
 document.getElementById("healthDiaryTarget").textContent=diary.target?kcal(diary.target)+" daily target":"No daily target set";
 const bar=document.getElementById("healthDiaryProgress");bar.classList.toggle("hidden",!diary.target);
 document.getElementById("healthDiaryProgressFill").style.width=(diary.target?Math.min(100,total/diary.target*100):0)+"%";
 document.getElementById("healthDiaryRemaining").textContent=diary.target?(total<=diary.target?kcal(diary.target-total)+" remaining":kcal(total-diary.target)+" above your target"):"";
 document.getElementById("healthDiaryList").innerHTML=items.length?items.map(e=>'<button type="button" class="health-diary-entry" data-entry-id="'+lifeEscape(e.id)+'" onclick="openHealthMealForm(this.dataset.entryId)"><span><strong>'+lifeEscape(e.food)+'</strong><small>'+lifeEscape(e.meal||"Other")+(e.foodPortion?" · "+lifeEscape(healthFoodPortionLabel(e.foodPortion)):"")+'</small></span><strong>'+kcal(e.kcal)+'</strong></button>').join(""):'<div class="calendar-empty">No meals recorded for this date.</div>';
 const watchRaw=watchDisplaySnapshot(),watchNow=new Date(),watchPast=watchPastDisplay(watchRaw,watchNow);
 renderHealthPlanning(diary,watchRaw,watchNow);
 renderWatchCard();
 renderStepTracker(watchPast);
 renderVitalTracker(watchPast);renderSleepTracker(watchPast);renderSportsTracker(watchPast);renderWatchReviewQueue(watchPast);renderWatchDaySummary(watchRaw,watchNow);renderWatchDetailDates(watchPast);
 healthRenderedPastView=watchPast;
 // Native results are refreshed with the diary, without changing healthTab.
 if(typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh("healthScreen")){
  renderWatchFunctions();watchViewRendered("healthScreen");
 }
 healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday();
}
function openHealthMealForm(id=null,planId=null){
 const diary=healthDiaryLoad(),old=id?diary.entries.find(e=>e.id===id):null,plan=planId?diary.plans.find(e=>e.id===String(planId)):null;
 if((id&&!old)||(planId&&!plan)){lifeToast("This meal or plan is no longer available. Refresh and try again.");return}
 if(plan&&healthPlanIsLogged(plan,diary)){lifeToast("This planned meal is already logged. Open its existing log.");return}
 healthEditingId=old?.id||null;healthPlanSourceId=plan?.id||null;
 healthMealRevision=old?JSON.stringify(old):null;healthPlanSourceRevision=plan?JSON.stringify(plan):null;
 const draft=old||plan,linkedPlan=plan||(old&&diary.plans.find(p=>p.loggedEntryId===old.id));
 const dateNote=linkedPlan?"Calories count on the actual diary date. The planned meal remains on "+healthPlanLoggedDate(linkedPlan.date)+".":"";
 const meals=["Breakfast","Lunch","Dinner","Snack","Other"];
 const body='<form id="healthMealForm" onsubmit="saveHealthMeal(event)">'+healthFoodPortionMarkup("healthMeal",diary,draft)+'<div class="field"><label for="healthMealFood">Food / drink</label><input id="healthMealFood" required maxlength="120" placeholder="e.g. Lunch" value="'+lifeEscape(draft?.food||"")+'"></div><div class="debt-form-grid"><div class="field"><label for="healthMealType">Meal</label><select id="healthMealType">'+meals.map(m=>'<option '+(m===(draft?.meal||"Other")?"selected":"")+'>'+m+'</option>').join("")+'</select></div><div class="field"><label for="healthMealKcal">Calories (kcal)</label><input id="healthMealKcal" type="number" min="0" max="100000" step="1" required placeholder="0" value="'+lifeEscape(draft?.kcal??"")+'"></div><div class="field full-width"><label for="healthMealDate">Date</label><input id="healthMealDate" type="date" value="'+lifeEscape(draft?.date||healthDiaryDay)+'"></div></div>'+(dateNote?'<p class="small">'+lifeEscape(dateNote)+'</p>':'')+'<div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthMeal()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit meal":"Log meal",body);healthFoodBindPortion("healthMeal");
}
function saveHealthMeal(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const food=document.getElementById("healthMealFood").value.trim(),raw=document.getElementById("healthMealKcal").value,kcal=Number(raw),dateInput=document.getElementById("healthMealDate"),date=dateInput.dataset.lifeDateValue??dateInput.value;
 if(!food||raw===""||!Number.isInteger(kcal)||kcal<0||kcal>100000||!lifeValidDate(date)){lifeToast("Enter a food, valid date and calorie amount.");return}
 const selected=healthFoodReadPortion("healthMeal");if(!selected)return lifeToast("Review the saved food and quantity.");
 const entry={id:healthEditingId||("meal-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food,meal:document.getElementById("healthMealType").value,kcal,date};
 healthFoodApplySnapshot(entry,selected.portion);if(!healthFoodPortionMatches(entry))return lifeToast("Review the calculated portion and calories.");
 const fields=healthPlanSourceId?["entries","plans"]:["entries"];if(selected.source)fields.push("foods");
 if(healthManualMutation(fields,diary=>{
  if(!healthFoodSourceUnchanged(selected.source,diary)){lifeToast("Saved food changed. Reopen this meal to review the latest calories.");return false}
  const plan=healthPlanSourceId?diary.plans.find(e=>e.id===healthPlanSourceId):null;
  if(healthPlanSourceId&&(!plan||healthPlanIsLogged(plan,diary))){lifeToast("This planned meal is already logged or no longer available.");return false}
  if(plan&&JSON.stringify(plan)!==healthPlanSourceRevision){lifeToast("The planned meal changed. Reopen it to review before logging.");return false}
  if(healthEditingId){const i=diary.entries.findIndex(e=>e.id===healthEditingId);if(i<0||JSON.stringify(diary.entries[i])!==healthMealRevision){lifeToast("The meal changed or was removed. Reopen it to review before saving.");return false}diary.entries[i]=healthFoodApplySnapshot({...diary.entries[i],...entry},selected.portion)}else diary.entries.push(entry);
  if(plan)plan.loggedEntryId=entry.id;
 })){healthEditingId=null;healthPlanSourceId=null;healthMealRevision=null;healthPlanSourceRevision=null;healthSetDiaryDay(date);cfCloseModal();renderHealthDiary();lifeToast("Meal saved.")}
}
async function deleteHealthMeal(){
 const id=healthEditingId,revision=healthMealRevision;if(!id||!await lifeConfirm("Delete this meal from your diary?","Delete meal?"))return;
 if(healthEditingId!==id||healthMealRevision!==revision)return;
 if(healthManualMutation(["entries","plans"],diary=>{const current=diary.entries.find(e=>e.id===id);if(!current||JSON.stringify(current)!==revision){lifeToast("The meal changed or was removed. Reopen it to review before deleting.");return false}diary.entries=diary.entries.filter(e=>e.id!==id);diary.plans.forEach(p=>{if(p.loggedEntryId===id)p.loggedEntryId=null})})){healthEditingId=null;healthMealRevision=null;healthPlanSourceId=null;healthPlanSourceRevision=null;cfCloseModal();renderHealthDiary();lifeToast("Meal deleted.")}
}
async function editHealthDiaryTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Daily calorie target",[{label:"Your chosen daily target (kcal). Leave blank to clear.",type:"number",min:1,step:1,value:diary.target??""}]);
 if(!values)return;
 const value=values[0].trim(),target=Number(value);
 if(value!==""&&(!Number.isInteger(target)||target<=0||target>100000)){lifeToast("Enter a valid positive calorie target or leave blank.");return}
 if(healthManualMutation(["target"],draft=>{if(draft.target!==diary.target){lifeToast("The target changed. Open it again before saving.");return false}draft.target=value===""?null:target})){renderHealthDiary();lifeToast("Target updated.")}
}
async function exportHealthDiary(){
 const diary=healthDiaryLoad();
 const rows=[["Date","Meal","Food","Calories (kcal)"],...diary.entries.map(e=>[e.date,e.meal,e.food,e.kcal])];
 const csv=rows.map(row=>row.map(v=>{let s=String(v??"");if(typeof v!=="number"&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 try{const mode=await lifeDownloadBlob(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),"life-exp-meals-"+lifeDateToday()+".csv");if(mode==="browser")lifeToast("Meal diary exported. Keep it private.")}catch(error){lifeToast("Could not export your meal diary.")}

}

/* HEALTH PLANNING */
let healthTab="overview",healthPlanEditingId=null,healthPlanEditingRevision=null,healthWorkoutEditingId=null,healthPlanSourceId=null;
const HEALTH_MEALS=["Breakfast","Lunch","Dinner","Snack","Other"];
const HEALTH_WORKOUT_TYPES=["Strength","Cardio","Mobility","Sport","Other"];
const HEALTH_LEVELS=["Any level","Beginner","Intermediate","Advanced"];
const HEALTH_EQUIPMENT=["None","Bodyweight","Dumbbells","Gym","Other"];
function healthPlanValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&e.food.trim()&&e.food.length<=120&&HEALTH_MEALS.includes(e.meal)&&(e.kcal===null||(Number.isInteger(e.kcal)&&e.kcal>=0&&e.kcal<=100000))&&(e.loggedEntryId==null||typeof e.loggedEntryId==="string")&&(e.foodPortion===undefined||healthFoodPortionMatches(e));
}
function healthWorkoutValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.title==="string"&&e.title.trim()&&e.title.length<=120&&HEALTH_WORKOUT_TYPES.includes(e.category)&&HEALTH_LEVELS.includes(e.difficulty)&&HEALTH_EQUIPMENT.includes(e.equipment)&&(e.minutes===null||(Number.isInteger(e.minutes)&&e.minutes>0&&e.minutes<=1440))&&typeof e.done==="boolean"&&(e.exercises===undefined||exerciseSelectedValid(e.exercises))&&(e.source===undefined||["manual","aolon","other"].includes(e.source))&&(e.distanceKm==null||(typeof e.distanceKm==="number"&&Number.isFinite(e.distanceKm)&&e.distanceKm>=0&&e.distanceKm<=1000))&&(e.steps==null||(Number.isInteger(e.steps)&&e.steps>=0&&e.steps<=200000))&&(e.burnedKcal==null||(Number.isInteger(e.burnedKcal)&&e.burnedKcal>=0&&e.burnedKcal<=100000))&&typeof e.notes==="string"&&e.notes.length<=1000;
}
function setHealthTab(tab){
 if(!["overview","nutrition","workouts","progress","watch"].includes(tab))return;
 healthTab=tab;
 if(tab==="overview")renderWatchCard();
 if(tab==="watch"){renderWatchFunctions();renderPersistentWatch();renderVitalTracker();renderSleepTracker();renderSportsTracker();renderWatchReviewQueue();renderWatchDaySummary();}
 document.querySelectorAll("[data-health-tab]").forEach(b=>{const active=b.dataset.healthTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active))});
 document.querySelectorAll("[data-health-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.healthPanel!==tab));
}
function healthWeekDays(date){
 const n=new Date(date+"T12:00:00Z").getUTCDay(),monday=plannerPlusDays(date,-((n+6)%7));
 return Array.from({length:7},(_,i)=>plannerPlusDays(monday,i));
}
function healthSelectDay(value){if(healthSetDiaryDay(value))renderHealthDiary()}
// The link prevents duplicate diary entries regardless of the actual date.
// Planning completion, however, belongs only to the plan's own date.
function healthPlanLinkedEntry(plan,diary){return plan.loggedEntryId?diary.entries.find(e=>e.id===plan.loggedEntryId)||null:null}
function healthPlanIsLogged(plan,diary){return !!healthPlanLinkedEntry(plan,diary)}
function healthPlanLogState(plan,diary){
 const entry=healthPlanLinkedEntry(plan,diary);
 return {entry,sameDay:!!entry&&entry.date===plan.date,otherDay:!!entry&&entry.date!==plan.date};
}
function healthPlanLoggedDate(date){return new Date(date+"T12:00:00Z").toLocaleDateString("en-MY",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})}
function healthPlanLogNote(plan,diary){
 const state=healthPlanLogState(plan,diary);
 return state.otherDay?"Logged on "+healthPlanLoggedDate(state.entry.date)+" · not counted for this date.":state.sameDay?"Logged on planned date.":"";
}
function healthDailySummary(diary,date){
 const entries=diary.entries.filter(e=>e.date===date),plans=diary.plans.filter(e=>e.date===date),workouts=diary.workouts.filter(e=>e.date===date),planStates=plans.map(p=>healthPlanLogState(p,diary));
 return {calories:entries.reduce((n,e)=>n+e.kcal,0),loggedMeals:entries.length,plans,plannedDone:planStates.filter(p=>p.sameDay).length,plannedOtherDay:planStates.filter(p=>p.otherDay).length,workouts,workoutDone:workouts.filter(w=>w.done).length,minutes:workouts.filter(w=>w.done).reduce((n,w)=>n+(w.minutes||0),0),burnedKcal:workouts.filter(w=>w.done&&w.burnedKcal!=null).reduce((n,w)=>n+w.burnedKcal,0),burnedCount:workouts.filter(w=>w.done&&w.burnedKcal!=null).length};
}
/* Saved watch sessions complement the manually logged planner, never add
 * to it. Distinguish reported zero from missing energy or duration. */
function healthWatchActivityDates(view,days,now=new Date()){
 const target=new Set(days.filter(d=>lifeValidDate(d)&&d<=view.today)),found=new Set(),window=watchRecentWindow(now);
 for(const field of ["steps","vitals","sleep","watchSports"]){
  if(!view.fields[field]?.readable)continue;
  for(const r of view.records[field]){
   const date=field==="watchSports"?r.start.slice(0,10):r.date;
   if(target.has(date)&&!found.has(date)&&watchRecordPast(field,r,window))found.add(date);
  }
 }
 return found;
}
function healthWatchWorkoutSummary(view,date,now=new Date()){
 const field=view.fields.watchSports,empty={count:null,energy:null,energyCount:0,seconds:null,durationCount:0,excludedFuture:0};
 if(!lifeValidDate(date)||date>view.today)return {...empty,status:"future"};
 if(!field?.readable)return {...empty,status:"unavailable",notice:field?watchDisplayNotice(field):"Saved history unavailable."};
 const window=watchRecentWindow(now),day=view.records.watchSports.filter(r=>r.start.slice(0,10)===date),rows=day.filter(r=>watchRecordPast("watchSports",r,window));
 const energy=rows.filter(r=>r.kcal!==null),duration=rows.filter(r=>r.durationSeconds!==null);
 return {status:rows.length?"recorded":"empty",count:rows.length,energy:energy.length?energy.reduce((n,r)=>n+r.kcal,0):null,energyCount:energy.length,seconds:duration.length?duration.reduce((n,r)=>n+r.durationSeconds,0):null,durationCount:duration.length,excludedFuture:day.length-rows.length,notice:watchDisplayNotice(field)};
}
function healthWatchWorkoutText(model){
 if(model.status==="future")return {value:"—",detail:"Watch history is only available for today or past dates."};
 if(model.status==="unavailable")return {value:"—",detail:model.notice||"Saved watch history unavailable."};
 const value=model.count?model.count+" saved "+(model.count===1?"session":"sessions"):"No saved sessions";
 const parts=model.count?[
  model.seconds===null?"Duration not reported":watchSportsDurationText(model.seconds)+" recorded duration · "+model.durationCount+"/"+model.count+" sessions",
  model.energy===null?"Energy not reported":model.energy.toLocaleString("en-MY")+" kcal watch-reported · "+model.energyCount+"/"+model.count+" sessions"
 ]:["No saved workout records for this date."];
 if(model.excludedFuture)parts.push("Future-time sessions excluded.");
 if(model.notice)parts.push(model.notice);
 return {value,detail:parts.join(" · ")};
}
function openHealthWatchWorkouts(){
 if(storageGet(KEY_LOGIN)!=="true"||activeScreenId!=="healthScreen")return;
 setHealthTab("watch");openWatchOverviewDetail("sports");
}
function renderHealthWatchWorkoutSummary(view,date,now){
 const text=healthWatchWorkoutText(healthWatchWorkoutSummary(view,date,now));
 for(const prefix of ["healthTodayWatchWorkout","healthPlannerWatchWorkout"]){
  watchSetText(document.getElementById(prefix+"Count"),text.value);
  watchSetText(document.getElementById(prefix+"Detail"),text.detail);
 }
}
function renderHealthPlanning(diary=healthDiaryLoad(),watchView=watchDisplaySnapshot(),now=new Date()){
 const host=document.getElementById("healthWeekStrip");if(!host)return;
 const summary=healthDailySummary(diary,healthDiaryDay),week=healthWeekDays(healthDiaryDay),watchDays=healthWatchActivityDates(watchView,week,now),fmt=n=>Math.round(n).toLocaleString("en-MY");
 renderHealthWatchWorkoutSummary(watchView,healthDiaryDay,now);
 host.innerHTML=week.map(day=>{
  const d=new Date(day+"T12:00:00Z"),label=d.toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"}),manualActivity=diary.plans.some(e=>e.date===day)||diary.workouts.some(e=>e.date===day)||diary.entries.some(e=>e.date===day)||diary.water.some(e=>e.date===day)||diary.weights.some(e=>e.date===day),watchActivity=watchDays.has(day),activity=manualActivity||watchActivity;
  return '<button type="button" class="health-week-day '+(day===healthDiaryDay?"active":"")+'" aria-pressed="'+(day===healthDiaryDay)+'" data-day="'+day+'" onclick="healthSelectDay(this.dataset.day)" aria-label="'+plannerDateText(day)+(manualActivity?" · planner or diary activity":"")+(watchActivity?" · saved watch activity":"")+'"><span>'+label+'</span><strong>'+d.getUTCDate()+'</strong><i class="'+(activity?"has-activity":"")+'"></i></button>';
 }).join("");
 document.getElementById("healthDateCaption").textContent=healthDiaryDay===lifeDateToday()?"Today":plannerDateText(healthDiaryDay);
 document.getElementById("healthTodayKcal").textContent=fmt(summary.calories)+" kcal";
 document.getElementById("healthTodayKcalNote").textContent=diary.target?"of "+fmt(diary.target)+" kcal chosen target":"No target set";
 const planCount=document.getElementById("healthTodayPlans");
 planCount.textContent=summary.plannedDone+" / "+summary.plans.length;
 if(planCount.previousElementSibling)planCount.previousElementSibling.textContent="Planned meals logged that day";
 if(planCount.nextElementSibling)planCount.nextElementSibling.textContent=summary.plannedOtherDay?summary.plannedOtherDay+" logged on another date · Meal planner ›":"Meal planner ›";
 document.getElementById("healthTodayWorkouts").textContent=summary.workoutDone+" / "+summary.workouts.length;
 document.getElementById("healthTodayEnergy").textContent=summary.burnedCount?fmt(summary.burnedKcal)+" kcal planner-reported":"Workout planner ›";
 const plans=summary.plans.slice().sort((a,b)=>HEALTH_MEALS.indexOf(a.meal)-HEALTH_MEALS.indexOf(b.meal));
 document.getElementById("healthPlanList").innerHTML=plans.length?plans.map(plan=>{
  const state=healthPlanLogState(plan,diary),note=healthPlanLogNote(plan,diary);
  return '<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(plan.meal)+'</span><strong>'+lifeEscape(plan.food)+'</strong><small>'+(plan.kcal===null?"Calories not estimated":fmt(plan.kcal)+" kcal planned")+ (plan.foodPortion?" · "+lifeEscape(healthFoodPortionLabel(plan.foodPortion)):"")+'</small>'+(note?'<small>'+lifeEscape(note)+'</small>':'')+'</div><div class="health-plan-actions"><button type="button" class="'+(state.entry?"secondary":"primary")+'" data-plan-id="'+lifeEscape(plan.id)+'" onclick="logHealthPlan(this.dataset.planId)">'+(state.otherDay?"Edit log":state.sameDay?"✓ Logged":"Log meal")+'</button><button type="button" class="secondary" data-plan-id="'+lifeEscape(plan.id)+'" onclick="openHealthPlanForm(this.dataset.planId)">Edit</button></div></div>';
 }).join(""):'<div class="calendar-empty">No meals planned. Add your own breakfast, lunch, dinner or snacks.</div>';
 document.getElementById("healthWorkoutSummary").textContent=summary.workoutDone+" of "+summary.workouts.length+" planner workouts completed"+(summary.minutes?" · "+summary.minutes+" min logged":"")+(summary.burnedCount?" · "+fmt(summary.burnedKcal)+" kcal planner-reported":"");
 renderHealthProgress(diary);
 document.getElementById("healthWorkoutList").innerHTML=summary.workouts.length?summary.workouts.map(w=>'<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(w.category)+" · "+lifeEscape(w.difficulty)+'</span><strong>'+lifeEscape(w.title)+'</strong><small>'+lifeEscape(w.equipment)+(w.minutes!==null?" · "+w.minutes+" min":"")+(w.burnedKcal!=null?(w.done?" · ":" · Not counted yet: ")+fmt(w.burnedKcal)+" kcal reported":"")+'</small>'+(w.source&&w.source!=="manual"?'<small>Manually logged from '+(w.source==="aolon"?"Aolon GT6 Pro":"wearable")+'</small>':"")+(w.distanceKm!=null||w.steps!=null?'<small>'+(w.distanceKm!=null?w.distanceKm.toLocaleString("en-MY")+" km":"")+(w.distanceKm!=null&&w.steps!=null?" · ":"")+(w.steps!=null?w.steps.toLocaleString("en-MY")+" steps":"")+'</small>':"")+(w.exercises?.length?'<ul class="workout-exercises-preview">'+w.exercises.map(e=>'<li>'+lifeEscape(exercisePreviewText(e))+'</li>').join("")+'</ul>':"")+(w.notes?'<p class="health-workout-notes">'+lifeEscape(w.notes)+'</p>':"")+'</div><div class="health-plan-actions"><button type="button" class="'+(w.done?"secondary":"primary")+'" data-workout-id="'+lifeEscape(w.id)+'" onclick="toggleHealthWorkout(this.dataset.workoutId)">'+(w.done?"✓ Done":"Complete")+'</button><button type="button" class="secondary" data-workout-id="'+lifeEscape(w.id)+'" onclick="openHealthWorkoutForm(this.dataset.workoutId)">Edit</button></div></div>').join(""):'<div class="calendar-empty">No workout planned for this date. Add your own session or activity.</div>';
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
 const item={id:"water-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),date:healthDiaryDay,ml};
 if(!healthWaterValid(item)||item.date>lifeDateToday())return lifeToast("Select today or a past day and a valid amount.");
 if(healthManualMutation(["water"],diary=>{diary.water.push(item)})){renderHealthDiary();lifeToast("Water logged.")}
}
async function editHealthWaterTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Personal water target",[{label:"Daily target (ml), blank to remove",type:"number",value:diary.waterTarget??"",placeholder:"Optional",step:"1",min:"1"}],"Save");if(!values)return;
 const value=values[0].trim()===""?null:Number(values[0]);if(value!==null&&!healthWaterTargetValid(value))return lifeToast("Enter a positive whole amount in ml, or leave it blank.");
 if(healthManualMutation(["waterTarget"],draft=>{if(draft.waterTarget!==diary.waterTarget){lifeToast("The target changed. Open it again before saving.");return false}draft.waterTarget=value}))renderHealthDiary();
}
function healthProgressEditDialog(kind,item){
 const isWater=kind==="water",field=isWater?"ml":"kg";
 lifeOpenDialog(isWater?"Edit water log":"Edit weight log",'<form id="healthProgressEdit"><div class="field"><label>Amount ('+field+')</label><input id="healthProgressValue" type="number" required min="1" max="'+(isWater?5000:500)+'" step="'+(isWater?1:.1)+'" value="'+item[field]+'"></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Cancel</button><button type="submit" class="save-button">Save</button><button type="button" class="danger" id="healthProgressDelete">Delete</button></div></form>');
 const key=isWater?"water":"weights",valid=isWater?healthWaterValid:healthWeightValid;
 document.getElementById("healthProgressEdit").addEventListener("submit",event=>{event.preventDefault();const amount=Number(document.getElementById("healthProgressValue").value);if(healthManualMutation([key],a=>{const i=a[key].findIndex(x=>x.id===item.id);if(i<0||JSON.stringify(a[key][i])!==JSON.stringify(item)){lifeToast("The reading changed. Open it again.");return false}const changed={...a[key][i],[field]:amount};if(!valid(changed)){lifeToast("Enter a valid measurement.");return false}a[key][i]=changed})){lifeCloseDialog(null);renderHealthDiary();lifeToast("Log updated.")}});
 document.getElementById("healthProgressDelete").addEventListener("click",async()=>{if(!await lifeConfirm("Delete this measurement?","Delete log?"))return;if(healthManualMutation([key],a=>{const current=a[key].find(x=>x.id===item.id);if(!current||JSON.stringify(current)!==JSON.stringify(item)){lifeToast("The reading changed. Open it again.");return false}a[key]=a[key].filter(x=>x.id!==item.id)})){lifeCloseDialog(null);renderHealthDiary();lifeToast("Log deleted.")}});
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
 if(healthManualMutation(["weights"],latest=>{if(latest.weights.some(w=>w.date===date)){lifeToast("A weight was already logged on this date. Edit that measurement instead.");return false}latest.weights.push(item)})){renderHealthDiary();lifeToast("Weight logged. Profile unchanged.")}
}
function healthDateInputValue(id){const el=document.getElementById(id);return el.dataset.lifeDateValue??el.value}
function healthOptions(options,selected){return options.map(v=>'<option '+(v===selected?"selected":"")+'>'+lifeEscape(v)+'</option>').join("")}
function openHealthPlanForm(id=null){
 const diary=healthDiaryLoad(),old=id?diary.plans.find(e=>e.id===String(id)):null;
 if(id&&!old){lifeToast("This planned meal is no longer available.");return}
 healthPlanEditingId=old?.id||null;healthPlanEditingRevision=old?JSON.stringify(old):null;
 const linked=old?healthPlanLinkedEntry(old,diary):null;
 const body='<form id="healthPlanForm" onsubmit="saveHealthPlan(event)">'+healthFoodPortionMarkup("healthPlan",diary,old)+'<div class="field"><label for="healthPlanFood">Planned meal / drink</label><input id="healthPlanFood" required maxlength="120" value="'+lifeEscape(old?.food||"")+'" placeholder="e.g. Breakfast"></div><div class="debt-form-grid"><div class="field"><label for="healthPlanType">Meal</label><select id="healthPlanType">'+healthOptions(HEALTH_MEALS,old?.meal||"Breakfast")+'</select></div><div class="field"><label for="healthPlanKcal">Estimated calories (optional)</label><input id="healthPlanKcal" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.kcal??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthPlanDate">Planned date</label><input id="healthPlanDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div><p class="small">A planned meal is not counted in your calorie diary until you log it.</p>'+(linked?'<p class="small">'+lifeEscape("The linked diary entry is logged on "+healthPlanLoggedDate(linked.date)+". Changing the plan date does not move that entry.")+'</p>':'')+'<div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthPlan()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit planned meal":"Plan a meal",body);healthFoodBindPortion("healthPlan");
}
function saveHealthPlan(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const raw=document.getElementById("healthPlanKcal").value,selected=healthFoodReadPortion("healthPlan");if(!selected)return lifeToast("Review the saved food and quantity.");let plan;
 if(healthManualMutation(selected.source?["plans","foods"]:["plans"],diary=>{
 if(!healthFoodSourceUnchanged(selected.source,diary)){lifeToast("Saved food changed. Reopen the plan before saving.");return false}
 const old=diary.plans.find(e=>e.id===healthPlanEditingId);
 if(healthPlanEditingId&&(!old||JSON.stringify(old)!==healthPlanEditingRevision)){lifeToast("This plan changed or was removed. Reopen it before saving.");return false}
 plan={...old,id:old?.id||("meal-plan-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food:document.getElementById("healthPlanFood").value.trim(),meal:document.getElementById("healthPlanType").value,date:healthDateInputValue("healthPlanDate"),kcal:raw===""?null:Number(raw),loggedEntryId:old?.loggedEntryId||null};
 healthFoodApplySnapshot(plan,selected.portion);
 if(!healthPlanValid(plan)){lifeToast("Check the meal name, date and optional calorie amount.");return false}
 if(old)diary.plans[diary.plans.findIndex(e=>e.id===old.id)]=plan;else diary.plans.push(plan);
 })){healthSetDiaryDay(plan.date);cfCloseModal();renderHealthDiary();lifeToast("Meal plan saved.")}
}
async function deleteHealthPlan(){
 const id=healthPlanEditingId,revision=healthPlanEditingRevision;if(!id||!await lifeConfirm("Delete this planned meal? Any logged diary entry will remain.","Delete planned meal?"))return;
 if(healthPlanEditingId!==id||healthPlanEditingRevision!==revision)return;
 if(healthManualMutation(["plans"],diary=>{const current=diary.plans.find(e=>e.id===id);if(!current||JSON.stringify(current)!==revision){lifeToast("The plan changed. Reopen it before deleting.");return false}diary.plans=diary.plans.filter(e=>e.id!==id)})){cfCloseModal();renderHealthDiary();lifeToast("Meal plan deleted.")}
}
function logHealthPlan(id){
 const diary=healthDiaryLoad(),plan=diary.plans.find(e=>e.id===String(id));if(!plan)return;
 if(healthPlanIsLogged(plan,diary))openHealthMealForm(plan.loggedEntryId);
 else openHealthMealForm(null,plan.id);
}
function openHealthWorkoutForm(id=null,presetExerciseId=null){
 const old=id?healthDiaryLoad().workouts.find(e=>e.id===String(id)):null;healthWorkoutEditingId=old?.id||null;exerciseBeginDraft(old,presetExerciseId);const preset=LIFE_EXERCISES.find(x=>x.id===presetExerciseId);
 const body='<form id="healthWorkoutForm" onsubmit="saveHealthWorkout(event)"><div class="field"><label for="healthWorkoutTitle">Workout / activity</label><input id="healthWorkoutTitle" required maxlength="120" value="'+lifeEscape(old?.title||preset?.name||"")+'" placeholder="e.g. Walking or strength session"></div><div class="debt-form-grid"><div class="field"><label for="healthWorkoutType">Type</label><select id="healthWorkoutType">'+healthOptions(HEALTH_WORKOUT_TYPES,old?.category||preset?.category||"Cardio")+'</select></div><div class="field"><label for="healthWorkoutDifficulty">Difficulty</label><select id="healthWorkoutDifficulty">'+healthOptions(HEALTH_LEVELS,old?.difficulty||"Any level")+'</select></div><div class="field"><label for="healthWorkoutEquipment">Equipment</label><select id="healthWorkoutEquipment">'+healthOptions(HEALTH_EQUIPMENT,old?.equipment||"None")+'</select></div><div class="field"><label for="healthWorkoutMinutes">Minutes (optional)</label><input id="healthWorkoutMinutes" type="number" min="1" max="1440" step="1" value="'+lifeEscape(old?.minutes??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutEnergy">Workout energy burned (optional kcal)</label><input id="healthWorkoutEnergy" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.burnedKcal??"")+'" placeholder="Enter your measured or estimated value"><small class="small">Counted only when completed; never deducted from food calories.</small></div><div class="field full-width"><label for="healthWorkoutSource">Activity data source</label><select id="healthWorkoutSource"><option value="manual" '+((old?.source||"manual")==="manual"?"selected":"")+'>Manual entry</option><option value="aolon" '+(old?.source==="aolon"?"selected":"")+'>Aolon GT6 Pro (manual)</option><option value="other" '+(old?.source==="other"?"selected":"")+'>Other wearable (manual)</option></select></div><div class="field"><label for="healthWorkoutDistance">Distance (km, optional)</label><input id="healthWorkoutDistance" type="number" min="0" max="1000" step="0.01" value="'+lifeEscape(old?.distanceKm??"")+'" placeholder="Unknown"></div><div class="field"><label for="healthWorkoutSteps">Steps (optional)</label><input id="healthWorkoutSteps" type="number" min="0" max="200000" step="1" value="'+lifeEscape(old?.steps??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutDate">Planned date</label><input id="healthWorkoutDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div>'+exerciseFormMarkup()+'<div class="field"><label for="healthWorkoutNotes">Exercise notes</label><textarea id="healthWorkoutNotes" maxlength="1000" rows="3" placeholder="Your chosen exercises, sets, repetitions or pace">'+lifeEscape(old?.notes||"")+'</textarea></div><div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthWorkout()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit workout":"Plan a workout",body);exerciseRenderDraft();
}
function saveHealthWorkout(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const raw=document.getElementById("healthWorkoutMinutes").value,energy=document.getElementById("healthWorkoutEnergy").value,distance=document.getElementById("healthWorkoutDistance").value,steps=document.getElementById("healthWorkoutSteps").value;
 let workout;
 if(healthManualMutation(["workouts"],diary=>{
 const old=diary.workouts.find(e=>e.id===healthWorkoutEditingId);
 if(healthWorkoutEditingId&&!old){lifeToast("This workout is no longer available.");return false}
 workout={...old,id:old?.id||("workout-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),title:document.getElementById("healthWorkoutTitle").value.trim(),category:document.getElementById("healthWorkoutType").value,difficulty:document.getElementById("healthWorkoutDifficulty").value,equipment:document.getElementById("healthWorkoutEquipment").value,minutes:raw===""?null:Number(raw),burnedKcal:energy===""?null:Number(energy),source:document.getElementById("healthWorkoutSource").value,distanceKm:distance===""?null:Number(distance),steps:steps===""?null:Number(steps),exercises:exerciseWorkoutSnapshot(),date:healthDateInputValue("healthWorkoutDate"),notes:document.getElementById("healthWorkoutNotes").value.trim(),done:old?.done||false};
 if(!healthWorkoutValid(workout)){lifeToast("Check the activity name, date, exercise values and optional reported metrics.");return false}
 if(old)diary.workouts[diary.workouts.findIndex(e=>e.id===old.id)]=workout;else diary.workouts.push(workout);
 })){healthSetDiaryDay(workout.date);cfCloseModal();renderHealthDiary();lifeToast("Workout plan saved.")}
}
function toggleHealthWorkout(id){
 let done;
 if(healthManualMutation(["workouts"],diary=>{const w=diary.workouts.find(e=>e.id===String(id));if(!w)return false;done=w.done=!w.done})){renderHealthDiary();lifeToast(done?"Workout completed.":"Marked as planned.")}
}
async function deleteHealthWorkout(){
 const id=healthWorkoutEditingId;if(!id||!await lifeConfirm("Delete this workout from your plan and history?","Delete workout?"))return;
 if(healthManualMutation(["workouts"],diary=>{if(!diary.workouts.some(e=>e.id===id))return false;diary.workouts=diary.workouts.filter(e=>e.id!==id)})){cfCloseModal();renderHealthDiary();lifeToast("Workout deleted.")}
}

