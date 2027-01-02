/* Private, opt-in E.V.A. learning foundation. No conversational model,
 * transport, device commands, raw records, or external execution.
 * An opaque random scope belongs to the local account and is never derived
 * from its username, PIN, hash, profile identity or device identifiers. */
const EVA_LOCAL_LEARNING_KEY="life_exp_eva_learning_v1";
const EVA_LEARNING_VERSION=1,EVA_LEARNING_MAX_DAYS=90;
let evaLearningPausedHere=false,evaLearningReviewNote="",evaLearningRoutineDraft=null;
function evaLearningExactKeys(value,keys){return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))}
function evaLearningScopeValid(scope){return typeof scope==="string"&&/^[a-f0-9]{32}$/.test(scope)}
const EVA_LEARNING_SOURCES=["tasks","meals","workouts"];
function evaLearningAccessValid(value){return evaLearningExactKeys(value,EVA_LEARNING_SOURCES)&&EVA_LEARNING_SOURCES.every(k=>typeof value[k]==="boolean")}
function evaLearningAccessPrefs(account){
 if(!Object.hasOwn(account,"evaLearningAccess"))return {tasks:true,meals:true,workouts:true}; // original consent already covered these counts
 return evaLearningAccessValid(account.evaLearningAccess)?{...account.evaLearningAccess}:{tasks:false,meals:false,workouts:false};
}
function evaLearningPolicy(account){
 try{
  const raw=window.localStorage.getItem(KEY_PROFILE),profile=raw===null?{}:JSON.parse(raw);
  if(!profile||typeof profile!=="object"||Array.isArray(profile)||Object.hasOwn(profile,"modules")&&!lifeModulePrefsValid(profile.modules)||Object.hasOwn(profile,"features")&&!lifeFeaturePrefsValid(profile.features))return null;
  const modules=lifeModulePrefsFromProfile(profile),features=lifeFeaturePrefsFromProfile(profile),access=evaLearningAccessPrefs(account.account);
  return {raw,access,tasks:access.tasks,meals:access.meals&&lifeFeatureVisible("nutrition",modules,features),workouts:access.workouts&&lifeFeatureVisible("workouts",modules,features),financeTasks:modules.finance,healthTasks:modules.health};
 }catch(error){return null}
}
function evaLearningAccount(){
 const storage=window.localStorage;
 if(storage.getItem(KEY_LOGIN)!=="true")return null;
 const raw=storage.getItem(KEY_ACCOUNT),account=JSON.parse(raw||"null");
 if(!account||typeof account!=="object"||Array.isArray(account)||typeof account.username!=="string"||typeof account.pinHash!=="string")return null;
 const scope=evaLearningScopeValid(account.evaLearningScope)?account.evaLearningScope:null;
 return {raw,account,scope};
}
function evaLearningCountValid(v){return v===null||evaLearningExactKeys(v,["planned","completed"])&&Number.isSafeInteger(v.planned)&&v.planned>=1&&v.planned<=10000&&Number.isSafeInteger(v.completed)&&v.completed>=0&&v.completed<=v.planned}
function evaLearningSummaryValid(row){return evaLearningExactKeys(row,["date","tasks","meals","workouts"])&&lifeValidDate(row.date)&&["tasks","meals","workouts"].every(k=>evaLearningCountValid(row[k]))&&["tasks","meals","workouts"].some(k=>row[k]!==null)}
// Optional extension of v1; existing summaries and consent are preserved.
 // Routine memory accepts only explicit broad categories and a calendar day.
const EVA_ROUTINE_CATEGORIES=Object.freeze(["work","errands","exercise","personal"]),EVA_ROUTINE_MAX_COUNT=20;
function evaLearningRoutineValid(r){
 return evaLearningExactKeys(r,["enabled","days"])&&typeof r.enabled==="boolean"&&Array.isArray(r.days)&&r.days.length<=EVA_LEARNING_MAX_DAYS&&r.days.every((row,i,a)=>{
  if(!evaLearningExactKeys(row,["date","counts"])||!lifeValidDate(row.date)||i>0&&a[i-1].date>=row.date||!row.counts||typeof row.counts!=="object"||Array.isArray(row.counts))return false;
  const keys=Object.keys(row.counts);return keys.length>0&&keys.every(k=>EVA_ROUTINE_CATEGORIES.includes(k)&&Number.isSafeInteger(row.counts[k])&&row.counts[k]>0&&row.counts[k]<=EVA_ROUTINE_MAX_COUNT);
 });
}
function evaLearningRecordValid(record){
 const base=["version","scope","enabled","restorePending","summaries"],hasRoutine=!!record&&Object.hasOwn(record,"routines");
 return evaLearningExactKeys(record,hasRoutine?[...base,"routines"]:base)&&(!hasRoutine||evaLearningRoutineValid(record.routines))&&record.version===EVA_LEARNING_VERSION&&evaLearningScopeValid(record.scope)&&typeof record.enabled==="boolean"&&typeof record.restorePending==="boolean"&&Array.isArray(record.summaries)&&record.summaries.length<=EVA_LEARNING_MAX_DAYS&&record.summaries.every(evaLearningSummaryValid)&&record.summaries.every((r,i,a)=>i===0||a[i-1].date<r.date)&&(!record.restorePending||!record.enabled&&record.summaries.length===0&&(!hasRoutine||!record.routines.enabled&&record.routines.days.length===0));
}
function evaLearningRead(){
 try{
  const account=evaLearningAccount();
  if(!account)return {status:"signed-out"};
  const raw=window.localStorage.getItem(EVA_LOCAL_LEARNING_KEY);
  if(raw===null)return {status:"off",account,raw,record:null};
  let record;try{record=JSON.parse(raw)}catch(error){return {status:"unavailable",account,raw}}
  if(!evaLearningRecordValid(record))return {status:"unavailable",account,raw};
  if(!account.scope||record.scope!==account.scope)return {status:"other-account",account,raw,record:null};
  if(record.restorePending)return {status:"restore-paused",account,raw,record};
  const day=lifeDateToday();
  if(!lifeValidDate(day)||(record.summaries.some(r=>r.date>day)||record.routines?.days.some(r=>r.date>day)))return {status:"clock",account,raw,record};
  return {status:record.enabled?"on":"off",account,raw,record};
 }catch(error){return {status:"unavailable"}}
}
function evaLearningNewRecord(scope,enabled){return {version:EVA_LEARNING_VERSION,scope,enabled,restorePending:false,summaries:[]}}
function evaLearningMatches(account,raw){
 try{return !!account&&window.localStorage.getItem(KEY_LOGIN)==="true"&&window.localStorage.getItem(KEY_ACCOUNT)===account.raw&&window.localStorage.getItem(EVA_LOCAL_LEARNING_KEY)===raw}catch(error){return false}
}
function evaLearningWrite(account,raw,record){
 // Check exact current bytes so a stale dialog/another tab cannot overwrite
 // an already observed newer record. LocalStorage provides no cross-tab CAS.
 if(!evaLearningRecordValid(record)||record.scope!==account?.scope||!evaLearningMatches(account,raw))return false;
 const next=JSON.stringify(record);
 try{
  if(next!==raw)window.localStorage.setItem(EVA_LOCAL_LEARNING_KEY,next);
  return evaLearningMatches(account,next);
 }catch(error){return false}
}
function evaLearningRemove(account,raw){
 if(!evaLearningMatches(account,raw))return false;
 try{if(raw!==null)window.localStorage.removeItem(EVA_LOCAL_LEARNING_KEY);return evaLearningMatches(account,null)}catch(error){return false}
}
function evaLearningEnsureScope(account,raw){
 if(account.scope)return evaLearningMatches(account,raw)?account:null;
 if(!evaLearningMatches(account,raw)||!window.crypto?.getRandomValues)return null;
 try{
  const scope=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  const next=JSON.stringify({...account.account,evaLearningScope:scope});
  // Only explicit consent may add the random binding to the auth record.
  window.localStorage.setItem(KEY_ACCOUNT,next);
  const saved=evaLearningAccount();
  return saved&&saved.raw===next&&saved.scope===scope&&evaLearningMatches(saved,raw)?saved:null;
 }catch(error){return null}
}
// The new profile form explicitly discloses its selected-by-default learning
// choice. Existing accounts, explicit off/reset choices, imports and corrupt
// or other-account memory cannot be silently re-enabled by an app update.
function evaLearningInitializeFromSetup(expectedProfile){
 if(typeof editorReturn==="undefined"||editorReturn!=="setup"||activeScreenId!=="profileEditorScreen"||storageGet(KEY_LOGIN)!=="true"||typeof expectedProfile!=="string")return false;
 const s=evaLearningRead();
 if(s.status!=="off"||s.raw!==null||!s.account||s.account.scope||evaLearningPausedHere)return false;
 try{if(window.localStorage.getItem(KEY_PROFILE)!==expectedProfile)return false}catch(error){return false}
 const account=evaLearningEnsureScope(s.account,s.raw);
 if(!account||!evaLearningWrite(account,s.raw,evaLearningNewRecord(account.scope,true))){
  evaLearningPausedHere=true;
  lifeToast("Profile saved, but learning could not be confirmed. You can review it in Settings.");
  return false;
 }
 evaLearningReviewNote="";
 return true;
}
function evaLearningReadLocalJson(key){
 try{const raw=window.localStorage.getItem(key);return {readable:true,raw,value:raw===null?null:JSON.parse(raw)}}catch(error){return {readable:false,raw:null,value:null}}
}
function evaLearningPair(items,completed){
 if(!items.length||items.length>10000)return null;
 return {planned:items.length,completed:items.filter(completed).length};
}
// Source records are read from existing local app storage. Validation is
// field-specific; malformed sources stay unknown. Only these daily COUNT
// pairs survive. No task/meal names, source IDs, calories, times, amounts,
// note text or device/health values are copied into learning memory.
function evaLearningDerive(day,taskSource,healthSource,policy={tasks:true,meals:true,workouts:true,financeTasks:true,healthTasks:true}){
 if(!lifeValidDate(day))return null;
 let tasks=null,meals=null,workouts=null;
 const taskRows=taskSource.readable?taskSource.value:null;
 if(policy.tasks&&Array.isArray(taskRows)&&taskRows.length<=10000&&taskRows.every(evaTaskValid)&&new Set(taskRows.map(r=>r.id)).size===taskRows.length){
  tasks=evaLearningPair(taskRows.filter(r=>r.date===day&&(r.area!=="Finance"||policy.financeTasks)&&(r.area!=="Health"||policy.healthTasks)),r=>!!r.completedAt&&r.completedAt<=day);
 }
 const diary=healthSource.readable?healthSource.value:null;
 if(diary&&typeof diary==="object"&&!Array.isArray(diary)){
  if(policy.workouts&&Array.isArray(diary.workouts)&&diary.workouts.length<=10000&&healthManualFieldValid("workouts",diary.workouts))workouts=evaLearningPair(diary.workouts.filter(r=>r.date===day),r=>r.done===true);
  if(policy.meals&&Array.isArray(diary.plans)&&diary.plans.length<=10000&&healthManualFieldValid("plans",diary.plans)){
   const planned=diary.plans.filter(r=>r.date===day);
   // Missing entries are not zero if any planned meal carries a link.
   const entries=diary.entries===undefined&&!planned.some(p=>p.loggedEntryId)?[]:diary.entries;
   if(Array.isArray(entries)&&entries.length<=10000&&healthManualFieldValid("entries",entries)){
    const dates=new Map(entries.map(e=>[e.id,e.date]));
    meals=evaLearningPair(planned,p=>!!p.loggedEntryId&&dates.get(p.loggedEntryId)===day);
   }
  }
 }
 return tasks!==null||meals!==null||workouts!==null?{date:day,tasks,meals,workouts}:null;
}
function evaLearningCutoff(day){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-(EVA_LEARNING_MAX_DAYS-1));return d.toISOString().slice(0,10)}
function evaLearningMerge(record,day,summary){
 if(!evaLearningRecordValid(record)||!record.enabled||record.restorePending||!lifeValidDate(day)||record.summaries.some(r=>r.date>day)||summary!==null&&(!evaLearningSummaryValid(summary)||summary.date!==day))return null;
 const rows=record.summaries.filter(r=>r.date>=evaLearningCutoff(day)&&r.date!==day);
 if(summary!==null)rows.push(summary);
 return evaLearningRoutinePrune({...record,summaries:rows.sort((a,b)=>a.date.localeCompare(b.date)).slice(-EVA_LEARNING_MAX_DAYS)},day);
}
function evaLearningForeground(){
 return !document.hidden&&storageGet(KEY_LOGIN)==="true"&&typeof activeScreenId!=="undefined"&&["dashboardScreen","healthScreen","evaScreen","settingsScreen"].includes(activeScreenId)&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)&&!document.getElementById("lifeDialogOverlay")&&!document.getElementById("cfModal");
}
function evaLearningReview(){
 if(evaLearningPausedHere||!evaLearningForeground())return false;
 const snapshot=evaLearningRead();
 if(snapshot.status!=="on")return false; // off means no source reads
 const policy=evaLearningPolicy(snapshot.account);
 if(!policy){evaLearningReviewNote="Source preferences could not be verified; nothing reviewed.";return false}
 if(!EVA_LEARNING_SOURCES.some(k=>policy[k])){
  evaLearningReviewNote="No permitted visible automatic sources; existing memory is retained.";
  if(!snapshot.record.routines?.enabled)return false;
  const day=lifeDateToday(),record=evaLearningRoutinePrune(snapshot.record,day);
  if(record===snapshot.record)return false;
  if(!evaLearningForeground()||lifeDateToday()!==day||!evaLearningWrite(snapshot.account,snapshot.raw,record)){evaLearningPausedHere=true;return false}
  return true;
 }
 const day=lifeDateToday(),noRead={readable:true,raw:null,value:null};
 const tasks=policy.tasks?evaLearningReadLocalJson(EVA_TASK_KEY):noRead,health=policy.meals||policy.workouts?evaLearningReadLocalJson(HEALTH_DIARY_KEY):noRead;
 // A temporary read or parse failure must not replace an earlier verified
 // daily summary. Wait for a subsequent foreground review.
 if(!tasks.readable||!health.readable){evaLearningReviewNote="Source records could not be read; no learning change saved.";return false}
 let summary,record;
 try{
  summary=evaLearningDerive(day,tasks,health,policy);
  // Pausing a category stops future reads, not prior summary retention.
  const prior=snapshot.record.summaries.find(r=>r.date===day);
  if(prior){
   const combined={date:day};
   for(const key of EVA_LEARNING_SOURCES)combined[key]=policy[key]?summary?.[key]??null:prior[key];
   summary=EVA_LEARNING_SOURCES.some(k=>combined[k]!==null)?combined:null;
  }
  record=evaLearningMerge(snapshot.record,day,summary);
 }catch(error){evaLearningReviewNote="Source records could not be verified; no learning change saved.";return false}
 if(!record)return false;
 // Recheck source and profile-visibility bytes, plus consent in the account
 // (evaLearningWrite), so an observed permission change invalidates the review.
 if(lifeDateToday()!==day||!evaLearningForeground())return false;
 try{
  const storage=window.localStorage;
  if(storage.getItem(KEY_PROFILE)!==policy.raw||policy.tasks&&storage.getItem(EVA_TASK_KEY)!==tasks.raw||(policy.meals||policy.workouts)&&storage.getItem(HEALTH_DIARY_KEY)!==health.raw)return false;
 }catch(error){return false}
 if(!evaLearningWrite(snapshot.account,snapshot.raw,record)){
  evaLearningPausedHere=true;
  evaLearningReviewNote="Learning paused here: local save could not be confirmed. Turn off or reset to recover.";
  return false;
 }
 evaLearningReviewNote=summary?(EVA_LEARNING_SOURCES.every(k=>policy[k])?"Daily summary reviewed.":"Permitted sources reviewed; paused sources retain existing counts."):"No eligible recorded plans or tasks for today; no activity inferred.";
 return true;
}
function evaLearningView(screen){
 if(screen!=="settingsScreen")evaLearningRoutineDraft=null;
 if(screen==="dashboardScreen"||screen==="healthScreen"||screen==="evaScreen"||screen==="settingsScreen")evaLearningReview();
 if(screen==="settingsScreen")evaLearningRender();
}
function evaLearningRender(){
 const status=document.getElementById("evaLearningStatus");
 if(!status)return;
 const s=evaLearningRead(),rows=s.record?.summaries||[],last=rows.at(-1)?.date;
 let text=s.status==="signed-out"?"Sign in to manage learning.":s.status==="on"?"Learning on.":s.status==="restore-paused"?"Paused for profile restore. Reset learning to start fresh.":s.status==="clock"?"Learning paused: the device date is earlier than stored summaries. Correct the date or reset.":s.status==="unavailable"?"Learning memory could not be verified. Nothing is collected. Reset to recover.":s.status==="other-account"?"Off for this local account. Old learning is not used.":"Learning off.";
 if(evaLearningPausedHere)text="Learning paused in this app session. A storage change could not be confirmed; try Turn off or Reset.";
 if(last&&(s.status==="on"||s.status==="off"||s.status==="clock"))text+=" "+rows.length+" daily "+(rows.length===1?"summary":"summaries")+" · Last learned "+last.split("-").reverse().join("/")+".";
 if(s.status==="on"&&evaLearningReviewNote&&!evaLearningPausedHere)text+=" "+evaLearningReviewNote;
 if(status.textContent!==text)status.textContent=text;
 const enable=document.getElementById("evaLearningEnable"),disable=document.getElementById("evaLearningDisable"),review=document.getElementById("evaLearningReview"),reset=document.getElementById("evaLearningReset");
 enable.disabled=!["off","other-account"].includes(s.status)||evaLearningPausedHere;
 disable.disabled=!s.account||(!evaLearningPausedHere&&!s.record?.enabled);
 review.disabled=s.status!=="on"||evaLearningPausedHere;
 reset.disabled=!s.account||s.raw===null&&!evaLearningPausedHere;
 const policy=s.account?evaLearningPolicy(s.account):null;
 for(const key of EVA_LEARNING_SOURCES){
  const suffix=key[0].toUpperCase()+key.slice(1),button=document.getElementById("evaLearningSource"+suffix),label=document.getElementById("evaLearningSource"+suffix+"State");
  if(button){
   button.disabled=s.status!=="on"||evaLearningPausedHere||!policy;
   button.setAttribute("aria-pressed",String(!!policy?.access[key]));
  }
  if(label)label.textContent=!policy?"Unavailable":s.status!=="on"||evaLearningPausedHere?"Learning off":!policy.access[key]?"Paused":policy[key]?"Allowed":"Feature hidden";
 }
 evaLearningRoutineRender(s);
}
// Routine categories are manually reviewed observations, not inferred from
// a location fix, saved visit, expense, GPS route, private label or sensor.
// There is deliberately no entry point accepting these source records.
function evaLearningRoutinePrune(record,day){
 if(!record.routines||!lifeValidDate(day))return record;
 const days=record.routines.days.filter(r=>r.date>=evaLearningCutoff(day));
 return days.length===record.routines.days.length?record:{...record,routines:{...record.routines,days}};
}
function evaLearningRoutineEdit(record,day,category,count){
 if(!evaLearningRecordValid(record)||!record.enabled||record.restorePending||!record.routines?.enabled||!lifeValidDate(day)||record.routines.days.some(r=>r.date>day)||!EVA_ROUTINE_CATEGORIES.includes(category)||!Number.isSafeInteger(count)||count<0||count>EVA_ROUTINE_MAX_COUNT)return null;
 const days=record.routines.days.filter(r=>r.date>=evaLearningCutoff(day)&&r.date!==day);
 const counts={...(record.routines.days.find(r=>r.date===day)?.counts||{})};
 if(count===0)delete counts[category];else counts[category]=count;
 if(Object.keys(counts).length)days.push({date:day,counts:Object.fromEntries(EVA_ROUTINE_CATEGORIES.filter(k=>Object.hasOwn(counts,k)).map(k=>[k,counts[k]]))});
 return {...record,routines:{enabled:true,days:days.sort((a,b)=>a.date.localeCompare(b.date)).slice(-EVA_LEARNING_MAX_DAYS)}};
}
function evaLearningRoutineRender(s=evaLearningRead()){
 const status=document.getElementById("evaLearningRoutineStatus"),toggle=document.getElementById("evaLearningRoutineToggle"),clear=document.getElementById("evaLearningRoutineClear"),select=document.getElementById("evaLearningRoutineCategory"),input=document.getElementById("evaLearningRoutineCount"),save=document.getElementById("evaLearningRoutineSave"),history=document.getElementById("evaLearningRoutineHistory");
 if(!status||!toggle||!clear||!select||!input||!save||!history)return;
 const routine=s.record?.routines,day=lifeDateToday(),editable=evaLearningSettingsAllowed()&&s.status==="on"&&!evaLearningPausedHere,allowed=editable&&routine?.enabled===true,category=EVA_ROUTINE_CATEGORIES.includes(select.value)?select.value:"work";
 status.textContent=s.status!=="on"||evaLearningPausedHere?"Local learning must be on.":routine?.enabled?"Routine observations allowed.":"Routine observations off. Optional separate permission.";
 toggle.textContent=routine?.enabled?"Pause routine observations":"Enable routine observations";toggle.disabled=!editable;
 toggle.setAttribute("aria-pressed",String(!!routine?.enabled));
 clear.disabled=!s.account||!routine||!["on","off","clock"].includes(s.status)||!evaLearningSettingsAllowed();
 select.disabled=input.disabled=save.disabled=!allowed;
 const counts=routine?.days.find(r=>r.date===day)?.counts||{},prior=evaLearningRoutineDraft;
 if(!prior||prior.raw!==s.raw||prior.account!==s.account?.raw||prior.day!==day||prior.category!==category||!allowed){
  input.value=Object.hasOwn(counts,category)?String(counts[category]):"";
  evaLearningRoutineDraft=allowed?{raw:s.raw,account:s.account.raw,day,category}:null;
 }
 const days=routine?.days||[],totals=Object.fromEntries(EVA_ROUTINE_CATEGORIES.map(k=>[k,days.reduce((n,d)=>n+(d.counts[k]||0),0)]));
 const labels={work:"Work",errands:"Errands",exercise:"Exercise",personal:"Personal"};
 history.textContent=days.length?days.length+" recorded day"+(days.length===1?"":"s")+" · "+EVA_ROUTINE_CATEGORIES.filter(k=>totals[k]>0).map(k=>labels[k]+": "+totals[k]).join(" · "):"No routine observations saved.";
}
function evaLearningRoutineSelect(event){if(event?.isTrusted&&evaLearningSettingsAllowed()){evaLearningRoutineDraft=null;evaLearningRoutineRender()}}
function evaLearningRoutineCommit(s,record){
 if(!evaLearningWrite(s.account,s.raw,record)){evaLearningPausedHere=true;lifeToast("Routine memory change could not be confirmed. Learning paused here.");evaLearningRender();return false}
 evaLearningRoutineDraft=null;evaLearningRender();return true;
}
async function evaLearningRoutineToggle(event){
 if(!event?.isTrusted||!evaLearningSettingsAllowed()||!evaLearningForeground())return false;
 const s=evaLearningRead();if(s.status!=="on"||evaLearningPausedHere)return false;
 const enable=!s.record.routines?.enabled;
 if(!await lifeConfirm(enable?"Allow only self-reported daily totals in four broad categories: Work, Errands, Exercise and Personal. No GPS data, location labels, addresses, routes, source IDs or times are read. Nothing is inferred or uploaded. You can pause or clear these observations separately.":"Pause new routine observations? Existing counts remain until cleared or expired.",enable?"Enable routine observations?":"Pause routine observations?"))return false;
 if(!evaLearningSettingsAllowed()||!evaLearningForeground()||!evaLearningMatches(s.account,s.raw)||evaLearningPausedHere)return false;
 const current=evaLearningRead(),day=lifeDateToday();if(current.status!=="on")return false;
 return evaLearningRoutineCommit(s,evaLearningRoutinePrune({...s.record,routines:{enabled:enable,days:s.record.routines?.days||[]}},day));
}
function evaLearningRoutineSave(event){
 if(!event?.isTrusted||!evaLearningSettingsAllowed()||!evaLearningForeground()||evaLearningPausedHere)return false;
 const s=evaLearningRead(),day=lifeDateToday(),category=document.getElementById("evaLearningRoutineCategory")?.value,value=document.getElementById("evaLearningRoutineCount")?.value,draft=evaLearningRoutineDraft;
 if(s.status!=="on"||!s.record.routines?.enabled||!draft||draft.raw!==s.raw||draft.account!==s.account.raw||draft.day!==day||draft.category!==category){lifeToast("Routine review changed. Review the current count and try again.");evaLearningRoutineDraft=null;evaLearningRoutineRender(s);return false}
 if(typeof value!=="string"||!/^([0-9]|1[0-9]|20)$/.test(value)){lifeToast("Enter a whole number from 0 to 20. Zero clears the category for today.");return false}
 const record=evaLearningRoutineEdit(s.record,day,category,Number(value));
 if(!record)return false;
 const ok=evaLearningRoutineCommit(s,record);if(ok)lifeToast("Today's routine count saved.");return ok;
}
async function evaLearningRoutineClear(event){
 if(!event?.isTrusted||!evaLearningSettingsAllowed()||!evaLearningForeground())return false;
 const s=evaLearningRead();if(!s.record?.routines||!["on","off","clock"].includes(s.status))return false;
 if(!await lifeConfirm("Erase all E.V.A. routine category counts and turn routine observation off? Your saved visits, GPS routes and other learning summaries stay unchanged.","Clear routine memory?"))return false;
 if(!evaLearningSettingsAllowed()||!evaLearningForeground()||!evaLearningMatches(s.account,s.raw))return false;
 const {routines,...record}=s.record;return evaLearningRoutineCommit(s,record);
}
function evaLearningSettingsAllowed(){return activeScreenId==="settingsScreen"&&!document.hidden&&storageGet(KEY_LOGIN)==="true"&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)}
function evaLearningToggleSource(key){
 if(!EVA_LEARNING_SOURCES.includes(key)||!evaLearningSettingsAllowed())return false;
 const s=evaLearningRead(),policy=s.account?evaLearningPolicy(s.account):null;
 if(s.status!=="on"||evaLearningPausedHere||!policy||!evaLearningMatches(s.account,s.raw))return false;
 try{
  const access={...policy.access,[key]:!policy.access[key]},next=JSON.stringify({...s.account.account,evaLearningAccess:access});
  if(window.localStorage.getItem(KEY_PROFILE)!==policy.raw||!evaLearningMatches(s.account,s.raw))throw Error("Consent changed");
  window.localStorage.setItem(KEY_ACCOUNT,next);
  const current=evaLearningAccount();
  if(!current||current.raw!==next||!evaLearningMatches(current,s.raw))throw Error("Save not confirmed");
  evaLearningReviewNote="Learning sources updated. Existing summaries are retained.";
  evaLearningRender();return true;
 }catch(error){evaLearningPausedHere=true;lifeToast("Learning source change could not be confirmed. Learning paused in this session.");evaLearningRender();return false}
}
async function evaLearningEnable(){
 if(!evaLearningSettingsAllowed())return;
 const s=evaLearningRead();
 if(!["off","other-account"].includes(s.status)||evaLearningPausedHere)return;
 if(!await lifeConfirm("Allow E.V.A. to keep daily counts of permitted visible sources: recorded task completion, planned meals logged on their date, and completed planner workouts. It does not save names, calories, health readings or financial details, or send anything. E.V.A. remains locked and no AI model runs. Up to 90 daily summaries stay on this device. You can turn learning off or reset it at any time."+(s.status==="other-account"?" This creates a fresh memory for this local account.":""),"Enable local learning?"))return;
 if(!evaLearningSettingsAllowed()||!evaLearningMatches(s.account,s.raw)){lifeToast("Local learning settings changed. Review them and try again.");evaLearningRender();return}
 const account=evaLearningEnsureScope(s.account,s.raw);
 const record=account?(s.record?{...s.record,enabled:true}:evaLearningNewRecord(account.scope,true)):null;
 if(!account||!record||!evaLearningWrite(account,s.raw,record)){evaLearningPausedHere=true;lifeToast("Could not confirm learning consent. Paused here until you turn it off or reset.");evaLearningRender();return}
 evaLearningPausedHere=false;evaLearningReviewNote="";evaLearningReview();evaLearningRender();
}
async function evaLearningDisable(){
 if(!evaLearningSettingsAllowed())return;
 const s=evaLearningRead();
 if(!s.account)return;
 if(!await lifeConfirm("Pause E.V.A. local learning? Existing summaries will be kept, and you can enable learning again later.","Turn off learning?"))return;
 if(!evaLearningSettingsAllowed()||!evaLearningMatches(s.account,s.raw)){lifeToast("Local learning settings changed. Review them and try again.");evaLearningRender();return}
 evaLearningPausedHere=true;
 const ok=s.raw===null?evaLearningMatches(s.account,null):s.record&&!s.record.restorePending&&evaLearningWrite(s.account,s.raw,{...s.record,enabled:false});
 if(ok){evaLearningPausedHere=false;evaLearningReviewNote="";lifeToast("Local learning turned off. Existing summaries are retained.")}
 else lifeToast("Could not confirm learning is off on this device. Paused here; retry Turn off or Reset.");
 evaLearningRender();
}
async function evaLearningReset(){
 if(!evaLearningSettingsAllowed())return;
 const s=evaLearningRead();
 if(!s.account)return;
 if(!await lifeConfirm("Erase E.V.A.'s local learning summaries and turn learning off? Your original health, task, finance and profile records will not be changed.","Reset learning memory?"))return;
 if(!evaLearningSettingsAllowed()||!evaLearningMatches(s.account,s.raw)){lifeToast("Learning memory changed. Review and retry the reset.");evaLearningRender();return}
 evaLearningPausedHere=true;
 if(evaLearningRemove(s.account,s.raw)){evaLearningPausedHere=false;evaLearningReviewNote="";lifeToast("Learning memory cleared and learning turned off.")}
 else lifeToast("Could not confirm the reset. Learning is paused in this app session.");
 evaLearningRender();
}
function evaLearningReviewNow(){
 if(!evaLearningSettingsAllowed())return;
 evaLearningReview();evaLearningRender();
}
// Full-profile import may replace the identity associated with local records.
// Called only after the user confirms the import and its explicit learning
// reset notice. Suspend before writing profile records, so another open
// document cannot keep learning from an incoming profile. A safely recovered
// failed import restores the prior bytes only when the scope/marker still
// match; a successful or uncertain import leaves learning off.
function evaLearningPrepareRestore(){
 const s=evaLearningRead();
 if(!s.account)throw new Error("Could not verify learning account");
 if(s.raw===null&&!s.account.scope)return {account:s.account,prior:null,marker:null,touched:false};
 let marker=null;
 if(s.account.scope){
  const paused={...evaLearningNewRecord(s.account.scope,false),restorePending:true};
  if(!evaLearningWrite(s.account,s.raw,paused))throw new Error("Could not pause local learning");
  marker=JSON.stringify(paused);
 }else if(!evaLearningRemove(s.account,s.raw))throw new Error("Could not pause local learning");
 evaLearningPausedHere=true;
 return {account:s.account,prior:s.raw,marker,touched:true};
}
function evaLearningFinishRestore(transaction,recovered){
 if(!transaction?.touched)return true;
 // If the user explicitly changed learning elsewhere during import, never
 // overwrite that newer setting. The isolated marker still prevents collection
 // until reset if the old account/memory bytes cannot be verified.
 const {account,prior,marker}=transaction;
 if(!evaLearningMatches(account,marker))return false;
 try{
  if(recovered&&prior!==null){
   window.localStorage.setItem(EVA_LOCAL_LEARNING_KEY,prior);
   if(!evaLearningMatches(account,prior))return false;
  }else if(!evaLearningRemove(account,marker))return false;
  evaLearningPausedHere=false;evaLearningReviewNote="";return true;
 }catch(error){return false}
}
document.addEventListener("visibilitychange",()=>{if(document.hidden)evaLearningRoutineDraft=null;else if(typeof activeScreenId!=="undefined")evaLearningView(activeScreenId)});
window.addEventListener("pagehide",()=>{evaLearningRoutineDraft=null});
window.addEventListener("pageshow",()=>{if(!document.hidden&&typeof activeScreenId!=="undefined")evaLearningView(activeScreenId)});
window.addEventListener("storage",event=>{
 if(lifeIsLocalStorageEvent(event)&&(event.key===EVA_LOCAL_LEARNING_KEY||event.key===KEY_ACCOUNT||event.key===KEY_LOGIN||event.key===null)&&typeof activeScreenId!=="undefined"&&activeScreenId==="settingsScreen")evaLearningRender();
});
