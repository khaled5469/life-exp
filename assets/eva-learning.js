/* Private, opt-in E.V.A. learning foundation. No conversational model,
 * transport, device commands, raw records, or external execution.
 * An opaque random scope belongs to the local account and is never derived
 * from its username, PIN, hash, profile identity or device identifiers. */
const EVA_LOCAL_LEARNING_KEY="life_exp_eva_learning_v1";
const EVA_LEARNING_VERSION=1,EVA_LEARNING_MAX_DAYS=90;
let evaLearningPausedHere=false,evaLearningReviewNote="";
function evaLearningExactKeys(value,keys){return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))}
function evaLearningScopeValid(scope){return typeof scope==="string"&&/^[a-f0-9]{32}$/.test(scope)}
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
function evaLearningRecordValid(record){
 return evaLearningExactKeys(record,["version","scope","enabled","restorePending","summaries"])&&record.version===EVA_LEARNING_VERSION&&evaLearningScopeValid(record.scope)&&typeof record.enabled==="boolean"&&typeof record.restorePending==="boolean"&&Array.isArray(record.summaries)&&record.summaries.length<=EVA_LEARNING_MAX_DAYS&&record.summaries.every(evaLearningSummaryValid)&&record.summaries.every((r,i,a)=>i===0||a[i-1].date<r.date)&&(!record.restorePending||!record.enabled&&record.summaries.length===0);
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
  if(!lifeValidDate(day)||record.summaries.some(r=>r.date>day))return {status:"clock",account,raw,record};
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
function evaLearningDerive(day,taskSource,healthSource){
 if(!lifeValidDate(day))return null;
 let tasks=null,meals=null,workouts=null;
 const taskRows=taskSource.readable?taskSource.value:null;
 if(Array.isArray(taskRows)&&taskRows.length<=10000&&taskRows.every(evaTaskValid)&&new Set(taskRows.map(r=>r.id)).size===taskRows.length){
  tasks=evaLearningPair(taskRows.filter(r=>r.date===day),r=>!!r.completedAt&&r.completedAt<=day);
 }
 const diary=healthSource.readable?healthSource.value:null;
 if(diary&&typeof diary==="object"&&!Array.isArray(diary)){
  if(Array.isArray(diary.workouts)&&diary.workouts.length<=10000&&healthManualFieldValid("workouts",diary.workouts))workouts=evaLearningPair(diary.workouts.filter(r=>r.date===day),r=>r.done===true);
  if(Array.isArray(diary.plans)&&diary.plans.length<=10000&&healthManualFieldValid("plans",diary.plans)){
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
 return {...record,summaries:rows.sort((a,b)=>a.date.localeCompare(b.date)).slice(-EVA_LEARNING_MAX_DAYS)};
}
function evaLearningForeground(){
 return !document.hidden&&storageGet(KEY_LOGIN)==="true"&&typeof activeScreenId!=="undefined"&&["dashboardScreen","healthScreen","evaScreen","settingsScreen"].includes(activeScreenId)&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)&&!document.getElementById("lifeDialogOverlay")&&!document.getElementById("cfModal");
}
function evaLearningReview(){
 if(evaLearningPausedHere||!evaLearningForeground())return false;
 const snapshot=evaLearningRead();
 if(snapshot.status!=="on")return false; // off means no source reads
 const day=lifeDateToday(),tasks=evaLearningReadLocalJson(EVA_TASK_KEY),health=evaLearningReadLocalJson(HEALTH_DIARY_KEY);
 // A temporary read or parse failure must not replace an earlier verified
 // daily summary. Wait for a subsequent foreground review.
 if(!tasks.readable||!health.readable){evaLearningReviewNote="Source records could not be read; no learning change saved.";return false}
 let summary,record;
 try{summary=evaLearningDerive(day,tasks,health);record=evaLearningMerge(snapshot.record,day,summary)}catch(error){evaLearningReviewNote="Source records could not be verified; no learning change saved.";return false}
 if(!record)return false;
 // Never persist a stale projection if a relevant source or day changed
 // while reading. Unreadable sources remain unknown, not zero.
 if(lifeDateToday()!==day||!evaLearningForeground())return false;
 try{
  if(tasks.readable&&window.localStorage.getItem(EVA_TASK_KEY)!==tasks.raw||health.readable&&window.localStorage.getItem(HEALTH_DIARY_KEY)!==health.raw)return false;
 }catch(error){return false}
 if(!evaLearningWrite(snapshot.account,snapshot.raw,record)){
  evaLearningPausedHere=true;
  evaLearningReviewNote="Learning paused here: local save could not be confirmed. Turn off or reset to recover.";
  return false;
 }
 evaLearningReviewNote=summary?"Daily summary reviewed.":"No eligible recorded plans or tasks for today; no activity inferred.";
 return true;
}
function evaLearningView(screen){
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
}
function evaLearningSettingsAllowed(){return activeScreenId==="settingsScreen"&&!document.hidden&&storageGet(KEY_LOGIN)==="true"&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)}
async function evaLearningEnable(){
 if(!evaLearningSettingsAllowed())return;
 const s=evaLearningRead();
 if(!["off","other-account"].includes(s.status)||evaLearningPausedHere)return;
 if(!await lifeConfirm("Allow E.V.A. to keep daily counts of recorded task completion, planned meals logged on their date, and completed planner workouts. It does not save names, calories, health readings or financial details, or send anything. E.V.A. remains locked and no AI model runs. Up to 90 daily summaries stay on this device. You can turn learning off or reset it at any time."+(s.status==="other-account"?" This creates a fresh memory for this local account.":""),"Enable local learning?"))return;
 if(!evaLearningSettingsAllowed()||!evaLearningMatches(s.account,s.raw)){lifeToast("Local learning settings changed. Review them and try again.");evaLearningRender();return}
 const account=evaLearningEnsureScope(s.account,s.raw);
 const record=account?(s.record?{...s.record,enabled:true}:evaLearningNewRecord(account.scope,true)):null;
 if(!account||!record||!evaLearningWrite(account,s.raw,record)){evaLearningPausedHere=true;lifeToast("Could not confirm learning consent. Paused here until you turn it off or reset.");evaLearningRender();return}
 evaLearningPausedHere=false;evaLearningReviewNote="";evaLearningReview();evaLearningRender();
}
function evaLearningDisable(){
 if(!evaLearningSettingsAllowed())return;
 const s=evaLearningRead();
 if(!s.account)return;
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
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&typeof activeScreenId!=="undefined")evaLearningView(activeScreenId)});
window.addEventListener("pageshow",()=>{if(!document.hidden&&typeof activeScreenId!=="undefined")evaLearningView(activeScreenId)});
window.addEventListener("storage",event=>{
 if(lifeIsLocalStorageEvent(event)&&(event.key===EVA_LOCAL_LEARNING_KEY||event.key===KEY_ACCOUNT||event.key===KEY_LOGIN||event.key===null)&&typeof activeScreenId!=="undefined"&&activeScreenId==="settingsScreen")evaLearningRender();
});
