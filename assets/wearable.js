/* Wearable integration: validated records, Android bridge, sync and watch UI. */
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
  const spec=specs[type];if(!spec||typeof p?.token!=="string"||!/^[-a-f0-9]{36}$/i.test(p.token)||!Array.isArray(rows)||!rows.length||rows.length>spec[0]||!rows.every(spec[1])||rows.some(r=>(type==="sports"?r.start.slice(0,10):r.date)>lifeDateToday())||new Set(rows.map(spec[2])).size!==rows.length)return null;
  return p;
 }catch(e){return null}
}
/* Match portable history limits and never normalize unrelated diary fields
 * during an unattended sync. Existing invalid or future rows are preserved;
 * affected native snapshots remain pending until the data can be reviewed. */
const WATCH_HISTORY_LIMITS={steps:87600,vitals:20000,sleep:3650,watchSports:5000};
function autoWatchLocalDiary(){
 const raw=window.localStorage.getItem(HEALTH_DIARY_KEY),data=raw===null?{}:JSON.parse(raw);
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("diary");
 return {raw,data};
}
function watchSavedFieldSpec(type){
 const specs={steps:["steps",healthStepValid,healthStepKey,healthStepMerge],heart:["vitals",healthVitalValid,healthVitalKey,healthVitalMerge],oxygen:["vitals",healthVitalValid,healthVitalKey,healthVitalMerge],sleep:["sleep",healthSleepValid,r=>r.date,healthSleepMerge],sports:["watchSports",healthSportsValid,healthSportsKey,healthSportsMerge]};
 return specs[type];
}
function watchSavedField(diary,type,today,allowOverLimit=false){
 const spec=watchSavedFieldSpec(type);if(!spec)return {status:"invalid-existing"};
 const [field,valid,key,normalize]=spec,limit=WATCH_HISTORY_LIMITS[field],existing=Object.hasOwn(diary,field)?diary[field]:[];
 if(!Array.isArray(existing)||!existing.every(r=>valid(r)&&(field==="watchSports"?r.start.slice(0,10):r.date)<=today)||new Set(existing.map(key)).size!==existing.length)return {status:"invalid-existing"};
 if(existing.length>limit&&!allowOverLimit)return {status:"storage-limit"};
 return {status:"valid",field,key,normalize,limit,existing};
}
function mergeAutoWatchType(diary,type,records,today=lifeDateToday(),counts=null){
 const local=watchSavedField(diary,type,today);
 if(local.status!=="valid")return local.status;
 const {field,key,normalize,limit,existing}=local;
 const byKey=new Map(existing.map(r=>[key(r),r]));
 let changed=false,added=0,replaced=0,kept=0;
 for(const r of normalize([],records)){
  const id=key(r),prior=byKey.get(id);
  // Newer observations only; an equal or older native retry cannot revise
  // the user's already stored observation or cause another storage write.
  if(!prior||r.observedAt>prior.observedAt){byKey.set(id,r);changed=true;if(prior)replaced++;else added++;}else kept++;
 }
 if(byKey.size>limit)return "storage-limit";
 if(counts)Object.assign(counts,{added,replaced,kept});
 if(!changed)return "unchanged";
 diary[field]=[...byKey.values()].sort((a,b)=>key(a).localeCompare(key(b)));
 return "merged";
}
/* The same checked write is used by automatic and manual watch actions. */
function watchWriteVerified(raw,diary,changed){
 if(storageGet(KEY_LOGIN)!=="true"||window.localStorage.getItem(HEALTH_DIARY_KEY)!==raw)throw Error("diary changed");
 if(changed&&!healthDiarySave(diary))throw Error("write failed");
 if(window.localStorage.getItem(HEALTH_DIARY_KEY)!==(changed?JSON.stringify(diary):raw))throw Error("write not confirmed");
}
async function watchManualAction(work){
 if(storageGet(KEY_LOGIN)!=="true")return;
 if(lifeSaveBusy)return lifeToast("Finish the current save or backup first.");
 lifeSaveBusy=true;
 try{return await work()}
 catch(e){lifeToast("Could not confirm local watch storage. Refresh and try again.")}
 finally{lifeSaveBusy=false}
}
function saveReviewedWatchRecords(type,records){
 const spec=watchSavedFieldSpec(type),today=lifeDateToday();
 if(!spec||!Array.isArray(records)||!records.length||!records.every(r=>spec[1](r)&&(type==="sports"?r.start.slice(0,10):r.date)<=today&&(!["heart","oxygen"].includes(type)||r.metric===type))||new Set(records.map(spec[2])).size!==records.length){lifeToast("Preview could not be validated. Review again.");return null}
 const {raw,data}=autoWatchLocalDiary(),result=mergeAutoWatchType(data,type,records,today);
 if(result==="invalid-existing"){lifeToast("Saved watch history needs review. Existing data and the preview were kept.");return null}
 if(result==="storage-limit"){lifeToast("Watch history limit reached. Back up and remove older readings.");return null}
 watchWriteVerified(raw,data,result==="merged");return result;
}
function finishReviewedWatch(result,clear,message){
 let cleared=false;
 try{cleared=clear()===true}catch(e){}
 if(!cleared)return lifeToast("Local readings verified; the preview may remain. Reviewing again will not add duplicates.");
 lifeToast(result==="unchanged"?"Existing newer or matching watch readings kept.":message);
}
async function removeReviewedWatchRecords(type,predicate,title,description,stillVisible=null){
 return watchManualAction(async()=>{
  const today=lifeDateToday(),first=autoWatchLocalDiary(),local=watchSavedField(first.data,type,today,true);
  if(local.status!=="valid")return lifeToast("Saved watch history needs review. No records removed.");
  const prior=local.existing.filter(predicate);
  if(!prior.length)return lifeToast("No matching saved watch records.");
  const before=JSON.stringify(prior);
  if(!await lifeConfirm(description+" ("+prior.length+" saved "+(prior.length===1?"record":"records")+"). This removes local data only. Export a watch backup first if needed. Future sync may bring back recordings still on the watch.",title))return;
  if(storageGet(KEY_LOGIN)!=="true")return;
  if(stillVisible&&!prior.every(stillVisible))return lifeToast("Clock changed. Review the visible readings again before removing.");
  const {raw,data}=autoWatchLocalDiary(),current=watchSavedField(data,type,lifeDateToday(),true);
  if(current.status!=="valid"||JSON.stringify(current.existing.filter(predicate))!==before)return lifeToast("The selected watch readings changed. Review them again before removing.");
  data[current.field]=current.existing.filter(r=>!predicate(r));
  watchWriteVerified(raw,data,true);
  renderHealthDiary();lifeToast("Selected watch records removed locally.");
 });
}
let autoWatchDetectAt=0,autoWatchRestoreAt=0,autoWatchRetryAt=0,autoWatchSaveMessage="",autoWatchSaveOutcome="not-attempted";
/* Last local attempt per history type, in this app session only.
 * Native "validated" is a transport result, never proof of a local write.
 * Counts become evidence only after the exact storage bytes are confirmed;
 * acknowledgement status is separate. No payload, token or timestamp kept. */
const AUTO_WATCH_LOCAL_LABELS={
 "not-attempted":"No automatic save checked this session",
 "invalid-pending":"Pending snapshot did not validate",
 "bridge-read-failed":"Pending snapshot could not be read",
 "diary-unreadable":"Local diary unreadable",
 "invalid-existing":"Stored history needs review",
 "storage-limit":"Storage limit reached",
 "save-unconfirmed":"Local write not confirmed; retry pending",
 "merged-acknowledged":"Saved locally · queue acknowledged",
 "merged-pending-ack":"Saved locally · acknowledgement pending",
 "unchanged-acknowledged":"Matching or newer readings kept · queue acknowledged",
 "unchanged-pending-ack":"Matching or newer readings kept · acknowledgement pending"
};
let autoWatchSaveEvidence={},autoWatchLastDidChange=false,autoWatchPendingManualAt=0;
// A confirmed diary change or a native return invalidates both local views.
// Keep the invalidation until that view is actually rendered, including when
// another screen, a modal or an in-progress save temporarily blocks repainting.
const watchDirtyViews={healthScreen:false,dashboardScreen:false};
const WATCH_DETAIL_ROUTES={steps:"watchStepsScreen",heart:"watchHeartScreen",oxygen:"watchOxygenScreen",sleep:"watchSleepScreen",sports:"watchSportsScreen",connection:"watchConnectionScreen",sync:"watchSyncScreen"};
function watchIsDetailScreen(id){return Object.values(WATCH_DETAIL_ROUTES).includes(id)}
function watchMarkViewsDirty(){watchDirtyViews.healthScreen=true;watchDirtyViews.dashboardScreen=true}
function watchViewNeedsRefresh(screen){return watchDirtyViews[watchIsDetailScreen(screen)?"healthScreen":screen]===true}
function watchViewRendered(screen){const key=watchIsDetailScreen(screen)?"healthScreen":screen;if(Object.hasOwn(watchDirtyViews,key))watchDirtyViews[key]=false}
function watchRefreshVisibleUi(){
 if(!lifeCanRefreshLocalCalendar()||typeof activeScreenId==="undefined")return false;
 if(healthUpdateCalendarClock())watchMarkViewsDirty();
 if(activeScreenId==="healthScreen"||watchIsDetailScreen(activeScreenId)){
  if(!healthRefreshSelectedView())renderWatchCard();
 }else if(activeScreenId==="dashboardScreen"){
  if(watchViewNeedsRefresh(activeScreenId)||typeof missionWatchPastRendered!=="undefined"&&watchPastViewChanged(missionWatchPastRendered,watchPastDisplay()))renderMissionDashboard();else missionRefreshWatch();
 }else return false;
 return true;
}

// Avoid replacing identical live-region text or rebuilding result rows on
// every polling tick. Compare actual DOM values, not merely model identity.
function watchSetText(el,value){if(el&&el.textContent!==String(value))el.textContent=String(value)}
function watchSetDisabled(el,value){if(el&&el.disabled!==!!value)el.disabled=!!value}
function watchSetData(el,key,value){if(el&&el.dataset[key]!==String(value))el.dataset[key]=String(value)}
const watchMarkupCache=new WeakMap();
function watchSetMarkup(el,source){
 if(!el)return;
 const prior=watchMarkupCache.get(el);
 // Read the browser's normalized markup so externally replaced content is
 // repaired even if the generated source has not changed.
 if(prior?.source===source&&prior.normalized===el.innerHTML)return;
 el.innerHTML=source;
 watchMarkupCache.set(el,{source,normalized:el.innerHTML});
}
function autoWatchResetEvidence(){
 autoWatchSaveEvidence={};autoWatchLastDidChange=false;autoWatchSaveMessage="";autoWatchSaveOutcome="not-attempted";
 autoWatchRetryAt=0;autoWatchPendingManualAt=0;
}
function autoWatchLocalEvidence(type,evidence=autoWatchSaveEvidence){
 const item=evidence?.[type],status=Object.hasOwn(AUTO_WATCH_LOCAL_LABELS,item?.status)?item.status:"not-attempted";
 const confirmed=["merged-acknowledged","merged-pending-ack","unchanged-acknowledged","unchanged-pending-ack"].includes(status);
 const values=[item?.added,item?.replaced,item?.kept],valid=confirmed&&values.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=15000)&&values.reduce((a,b)=>a+b,0)>0&&values.reduce((a,b)=>a+b,0)<=15000&&((status.startsWith("merged")&&values[0]+values[1]>0)||(status.startsWith("unchanged")&&values[0]+values[1]===0));
 if(confirmed&&!valid)return {status:"not-attempted",counts:null};
 return {status,counts:valid?{added:values[0],replaced:values[1],kept:values[2]}:null};
}
function autoWatchSetEvidence(type,status,counts=null){
 if(!AUTO_WATCH_TYPES.includes(type)||!Object.hasOwn(AUTO_WATCH_LOCAL_LABELS,status))return;
 autoWatchSaveEvidence[type]={status,...(counts||{})};
}
function autoWatchEvidenceText(type,evidence=autoWatchSaveEvidence,diagnostic=false){
 const item=autoWatchLocalEvidence(type,evidence);
 const count=item.counts;
 return (diagnostic?item.status:AUTO_WATCH_LOCAL_LABELS[item.status])+(count?" · "+count.added+" new · "+count.replaced+" refreshed · "+count.kept+" kept":"");
}
function autoWatchTick(){
 autoWatchLastDidChange=false;
 if(storageGet(KEY_LOGIN)!=="true"){autoWatchDetectAt=0;autoWatchRestoreAt=0;autoWatchResetEvidence();return false}
 if(document.hidden||typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)return false;
 const bridge=window.LifeExpAndroid;
 if(typeof bridge?.getAutoWatchRecords!=="function")return false;
 if(Date.now()>=autoWatchDetectAt&&typeof bridge.refreshConnectedWatchDetection==="function"){autoWatchDetectAt=Date.now()+15000;try{bridge.refreshConnectedWatchDetection()}catch(e){}}
 if(Date.now()>=autoWatchRestoreAt){autoWatchRestoreAt=Date.now()+5*60*1000;try{bridge.restoreWatchConnection?.()}catch(e){}}
 return autoWatchDrainPending();
}
/* Only the already-buffered native snapshots are read here. This is also
 * the local-only user retry, independent of connection or new BLE queries. */
function autoWatchDrainPending(explicitRetry=false){
 autoWatchLastDidChange=false;
 if(storageGet(KEY_LOGIN)!=="true"||document.hidden||typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)return false;
 const bridge=window.LifeExpAndroid;
 if(typeof bridge?.getAutoWatchRecords!=="function")return false;
 if(!explicitRetry&&Date.now()<autoWatchRetryAt)return false;
 let accepted=[],payloads=[],invalid=false;
 for(const type of AUTO_WATCH_TYPES){
  try{
   const raw=bridge.getAutoWatchRecords(type);
   if(raw!==null&&raw!==undefined&&raw!==""){
    const p=autoWatchPayload(type,raw);
    if(p)payloads.push([type,p]);else{invalid=true;autoWatchSetEvidence(type,"invalid-pending");autoWatchSaveOutcome="invalid-pending";autoWatchSaveMessage="A pending snapshot could not be validated."}
   }
  }catch(e){invalid=true;autoWatchSetEvidence(type,"bridge-read-failed");autoWatchSaveOutcome="bridge-read-failed";autoWatchSaveMessage="Could not check a pending watch snapshot."}
 }
 if(!payloads.length){if(invalid)autoWatchRetryAt=Date.now()+30000;return false;}
 // Read raw storage directly: storageGet() returning null on read failure
 // is not evidence of an empty diary. Only the affected arrays may change.
 let raw,diary,changed=false,blocked=false;
 try{({raw,data:diary}=autoWatchLocalDiary())}
 catch(e){for(const [type] of payloads)autoWatchSetEvidence(type,"diary-unreadable");autoWatchSaveOutcome="diary-unreadable";autoWatchSaveMessage="Could not read local diary. Automatic save paused.";autoWatchRetryAt=Date.now()+30000;return false}
 for(const [type,p] of payloads){
  const counts={},result=mergeAutoWatchType(diary,type,p.records,lifeDateToday(),counts);
  if(result==="merged"||result==="unchanged"){accepted.push([type,p.token,result,counts]);changed||=result==="merged";}
  else{
   blocked=true;
   autoWatchSetEvidence(type,result);
   autoWatchSaveOutcome=result;
   autoWatchSaveMessage=result==="invalid-existing"?"Stored watch history needs review. Affected pending readings were kept.":"Storage limit reached. Back up and remove older history.";
  }
 }
 if(!accepted.length){autoWatchRetryAt=Date.now()+30000;return false}
 try{
  // Recheck the original bytes before saving: if another app action/tab
  // changed the diary, keep every native token and retry on a fresh read.
  watchWriteVerified(raw,diary,changed);
 }catch(e){for(const [type] of accepted)autoWatchSetEvidence(type,"save-unconfirmed");autoWatchSaveOutcome="save-failed";autoWatchSaveMessage="Local save could not be confirmed; pending readings retained.";autoWatchRetryAt=Date.now()+30000;return false}
 autoWatchLastDidChange=changed;
 if(changed)watchMarkViewsDirty();
 // Token only acknowledged AFTER the durable diary write. A newer native
 // snapshot is retained and has the same natural-key dedup on the next tick.
 let acked=0;
 for(const [type,token,result,counts] of accepted){
  let acknowledged=false;
  try{acknowledged=bridge.acknowledgeAutoWatchRecords(type,token)===true}catch(e){}
  if(acknowledged)acked++;
  autoWatchSetEvidence(type,result+(acknowledged?"-acknowledged":"-pending-ack"),counts);
 }
 if(acked!==accepted.length){autoWatchSaveOutcome="saved-pending-ack";autoWatchSaveMessage="Local history verified; some snapshots await acknowledgement.";}
 else if(invalid||blocked||accepted.length!==payloads.length){autoWatchSaveOutcome="partially-saved";autoWatchSaveMessage="Some history verified; other pending snapshots need attention.";}
 else{autoWatchSaveOutcome="saved";autoWatchSaveMessage=(changed?"Saved locally":"Existing matching or newer readings kept")+" · "+new Date().toLocaleTimeString("en-MY");}
 if(acked!==accepted.length||accepted.length!==payloads.length||invalid||blocked)autoWatchRetryAt=Date.now()+30000;
 else autoWatchRetryAt=0;
 return true;
}
function autoWatchSyncStatus(){
 try{const v=JSON.parse(window.LifeExpAndroid?.getAutoWatchStatus?.()||"{}");return v&&typeof v==="object"&&!Array.isArray(v)?v:{}}catch(e){return {}}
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
function canSavePendingWatchNow(data=autoWatchSyncStatus()){
 const bridge=window.LifeExpAndroid;
 return storageGet(KEY_LOGIN)==="true"&&!document.hidden&&!lifeSaveBusy&&!document.getElementById?.("lifeDialogOverlay")&&!document.getElementById?.("cfModal")&&
  data.enabled===true&&AUTO_WATCH_TYPES.some(type=>autoWatchPendingCount(data,type)>0)&&
  typeof bridge?.getAutoWatchRecords==="function"&&typeof bridge?.acknowledgeAutoWatchRecords==="function"&&Date.now()>=autoWatchPendingManualAt;
}
function retryWatchPendingSave(){
 if(!canSavePendingWatchNow())return false;
 autoWatchPendingManualAt=Date.now()+2000;
 const checked=autoWatchDrainPending(true);
 // A blocked or raced snapshot remains queued. Never request a new read
 // or claim a write succeeded merely because the button was pressed.
 if(autoWatchLastDidChange)watchRefreshVisibleUi();
 renderAutoWatchStatus();
 lifeToast(checked?"Pending records checked. Review the local save results.":"No pending records confirmed saved. Review the queue and storage status.");
 return checked;
}
const AUTO_WATCH_LABELS={battery:"Battery",firmware:"Firmware",steps:"Steps",heart:"Heart rate",oxygen:"Blood oxygen",sleep:"Sleep",sports:"Workouts"};
const AUTO_WATCH_OUTCOMES=["received","validated","no-verified-data","incomplete","route-unverified","storage-limit","storage-error"];
let autoWatchStoredCache={raw:undefined,summary:null};
function autoWatchStoredSummary(){
 let raw;
 const today=lifeDateToday();
 try{raw=window.localStorage.getItem(HEALTH_DIARY_KEY)}catch(e){return {readable:false,metrics:{}}}
 if(autoWatchStoredCache.summary&&autoWatchStoredCache.raw===raw&&autoWatchStoredCache.day===today)return autoWatchStoredCache.summary;
 let readable=true,data=null;
 try{data=raw===null?{}:JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data))throw Error("diary")}catch(e){readable=false}
 const metrics={};
 if(readable){
  for(const type of AUTO_WATCH_TYPES){
   const local=watchSavedField(data,type,today);
   if(local.status!=="valid"){metrics[type]={count:null,latest:"",invalid:true,status:local.status};continue}
   const rows=type==="heart"||type==="oxygen"?local.existing.filter(r=>r.metric===type):local.existing;
   const dates=rows.map(r=>type==="steps"?r.date+" "+String(r.hour).padStart(2,"0")+":00":type==="sleep"?r.date:type==="sports"?r.start.replace("T"," ").slice(0,16):r.date+" "+r.time);
   metrics[type]={count:rows.length,latest:dates.reduce((last,r)=>r>last?r:last,""),status:rows.length?"verified":"empty"};
  }
 }
 return (autoWatchStoredCache={raw,day:today,summary:{readable,metrics}}).summary;
}
function autoWatchPendingCount(data,type){
 const pending=data?.pending;
 if(!AUTO_WATCH_TYPES.includes(type)||!pending||typeof pending!=="object"||Array.isArray(pending))return null;
 if(!Object.hasOwn(pending,type))return 0;
 const n=pending[type],max={steps:2400,heart:15000,oxygen:15000,sleep:92,sports:200}[type];
 return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
}
const AUTO_WATCH_READ_LABELS={received:"Device value received",validated:"Validated history received", "no-verified-data":"No verified records returned",incomplete:"Incomplete response · nothing accepted", "route-unverified":"Read route unverified", "storage-limit":"Pending storage limit reached", "storage-error":"Could not store pending snapshot"};
function autoWatchActivityModel(data,saved,evidence=autoWatchSaveEvidence){
 const rows=Object.entries(AUTO_WATCH_LABELS).map(([type,label])=>{
  const history=AUTO_WATCH_TYPES.includes(type),outcome=Object.hasOwn(AUTO_WATCH_READ_LABELS,data?.outcomes?.[type])?data.outcomes[type]:null;
  const pending=history?autoWatchPendingCount(data,type):null,local=saved?.metrics?.[type],attempt=history?autoWatchLocalEvidence(type,evidence):null;
  const result=data?.results?.[type],value=outcome==="received"&&typeof result==="string"&&((type==="battery"&&/^(?:100|[1-9]?[0-9])%$/.test(result))||(type==="firmware"&&/^[A-Za-z0-9._ -]{2,40}$/.test(result)))?result:"";
  let read=outcome?AUTO_WATCH_READ_LABELS[outcome]:data?.state==="syncing"?"No outcome reported yet":"No read outcome available";
  if(value)read+=" · "+value;
  if(outcome==="received"&& !value)read="Device response reported · value unavailable";
  if(!history)return {type,label,read,history};
  const stored=!saved?.readable?"Local history unreadable":local?.status==="storage-limit"?"Storage limit reached · count unknown":local?.invalid?"Stored history needs review · count unknown":!Number.isSafeInteger(local?.count)||local.count<0?"Stored count unknown":local.count?local.count+" stored · Latest record "+local.latest:"No saved records";
  return {type,label,read,history,pending,stored,attemptText:autoWatchEvidenceText(type,evidence),storageIssue:!saved?.readable||local?.invalid===true||["diary-unreadable","invalid-existing","storage-limit"].includes(attempt.status),queueIssue:["storage-limit","storage-error"].includes(outcome),readIssue:["invalid-pending","bridge-read-failed","save-unconfirmed"].includes(attempt.status),ackIssue:attempt.status.endsWith("pending-ack")};
 });
 let recovery="";
 if(rows.some(r=>r.storageIssue))recovery="Local history needs attention. Review saved storage and make a private backup before removing or repairing records.";
 else if(rows.some(r=>r.queueIssue||r.readIssue||r.ackIssue))recovery="Some pending records could not be confirmed. Keep LIFE EXP open so automatic saving can retry; copy diagnostics if the issue continues.";
 else if(rows.some(r=>r.pending>0))recovery="Pending history is not yet confirmed saved. Keep the signed-in app open for automatic saving.";
 else if(rows.some(r=>r.history&&r.pending===null))recovery="Pending queue status is unavailable. Saved history remains accessible separately.";
 else recovery="No pending records reported. Check last local save separately from the latest read.";
 return {rows,recovery};
}

function autoWatchDiagnosticText(data,link,saved,saveOutcome,evidence=autoWatchSaveEvidence){
 const states=["off","waiting","syncing","paused","retry","unsupported"],links=["off","connecting","connected","reconnecting","paused","unavailable","bluetooth-off"];
 const saves=["not-attempted","invalid-pending","bridge-read-failed","diary-unreadable","invalid-existing","storage-limit","save-failed","partially-saved","saved-pending-ack","saved"];
 const safe=(value,allowed)=>allowed.includes(value)?value:"unknown";
 const lines=["LIFE EXP automatic sync diagnostics","No readings, dates, device identifiers, battery levels or firmware text included.",
  "Link: "+(link.available?safe(link.state,links):"APK required"),"Auto sync: "+safe(data.state,states),"Cycle ended in this session: "+(Number.isSafeInteger(data.lastCompleted)&&data.lastCompleted>0&&data.lastCompleted<=Date.now()?"yes":"no"),"Last local save attempt this session: "+safe(saveOutcome,saves),"Stored history counts may include earlier manual or imported records. Per-type local attempt is session-only, not proof of current coverage or medical accuracy."];
 for(const [type,label] of Object.entries(AUTO_WATCH_LABELS)){
  const outcome=safe(data.outcomes?.[type],AUTO_WATCH_OUTCOMES),pending=autoWatchPendingCount(data,type);
  const count=saved?.metrics?.[type]?.count;
  lines.push(label+": "+outcome+(AUTO_WATCH_TYPES.includes(type)? " · pending "+(pending===null?"unknown":pending)+" · stored "+(saved?.readable&&Number.isSafeInteger(count)&&count>=0?count:"unknown")+" · local attempt "+autoWatchEvidenceText(type,evidence,true):""));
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
 const data=autoWatchSyncStatus(),link=watchPersistentState(),model=watchOperationalModel(link,data,connectedWatchDetection());
 const status=autoWatchSaveMessage&&link.available?autoWatchSaveMessage+" · "+model.sync:model.sync;
 watchSetText(host,status);watchSetText(document.getElementById("watchDetailAutoSyncStatus"),status);
 const last=document.getElementById("watchLastAutoCycle");
 watchSetDisabled(document.getElementById("watchSavePendingNow"),!canSavePendingWatchNow(data));
 for(const id of ["watchSyncNow","watchDetailSyncNow"]){const button=document.getElementById(id);if(button){watchSetDisabled(button,!canSyncWatchNow(data,link));watchSetText(button,link.active&&link.state==="connected"&&data.enabled===true&&data.state==="syncing"?"Syncing…":link.active&&link.state==="connected"&&Date.now()<autoWatchManualRequestAt?"Requested…":"Sync now")}}
 if(last){const at=data.lastCompleted;watchSetText(last,Number.isSafeInteger(at)&&at>0&&at<=Date.now()?"Last cycle ended · "+new Date(at).toLocaleString("en-MY")+" (check individual results below)":"No completed cycle this session.")}
 const saved=autoWatchStoredSummary();
 const summary=document.getElementById("watchStoredHistoryNote");if(summary)watchSetText(summary,saved.readable?(Object.values(saved.metrics).some(r=>r.invalid)?"Some stored watch history needs review; affected counts are unknown.":"Stored history includes earlier manual and imported watch records."):"Local history could not be read.");
 const activity=autoWatchActivityModel(data,saved);
 watchSetText(document.getElementById("watchAutoRecovery"),activity.recovery);
 watchSetMarkup(list,activity.rows.map(r=>'<div class="watch-function-row"><div><strong>'+lifeEscape(r.label)+'</strong><small>Latest read: '+lifeEscape(r.read)+'</small>'+
  (r.history?'<small>Pending queue: '+(r.pending===null?'Unknown':r.pending===0?'None reported':r.pending+' awaiting confirmation')+'</small><small>Last local save: '+lifeEscape(r.attemptText)+'</small><small>Saved history: '+lifeEscape(r.stored)+'</small>':'')+'</div></div>').join(""));

}
/* Physical comparison is a separate, explicit self-report, never a
 * protocol pass or permission to save unverified data. Memory-only: no
 * readings, timestamps, device identifiers or new diary fields are stored. */
const WATCH_VERIFY_TASKS=[
 {id:"link",name:"Automatic connection",check:"In the Android APK, turn on Bluetooth with your watch nearby. Enable automatic detection or choose your watch once. LIFE EXP should show Connected with its own data link, not just Android audio pairing.",kind:"connection"},
 {id:"reconnect",name:"Automatic reconnection",check:"When safe, briefly move the watch out of range and return it nearby, or turn Bluetooth off and back on. Keep LIFE EXP open. Check that it reconnects without selecting the watch again.",kind:"connection"},
 {id:"sync",name:"Automatic history save",check:"With the data link connected, use Sync now once and wait for the cycle to end. Confirm one newly received record appears in Local history. Repeating sync must not add the same time slot twice. A completed cycle alone does not prove data was saved.",kind:"connection"},
 {id:"steps",name:"Steps",check:"Choose the same local date and hour in Aolon and LIFE EXP. Compare reported hours; compare daily totals only when both cover the same hours. If you cannot compare equivalent coverage, choose No comparable record.",kind:"history"},
 {id:"heart",name:"Heart rate",check:"Compare a saved heart reading at the same local date and time to the Aolon history (not a new live reading). Check the units in bpm.",kind:"history"},
 {id:"oxygen",name:"Blood oxygen",check:"Compare a saved oxygen reading at the same local date and time to Aolon history. Check that both display percent.",kind:"history"},
 {id:"sleep",name:"Sleep",check:"Compare the same night, reported asleep minutes excluding awake, and deep, light, REM and awake stage totals. A missing night is not zero sleep.",kind:"history"},
 {id:"sports",name:"Watch workouts",check:"Compare the same saved session by local start date/time. Check activity, steps, distance, recorded duration and reported energy only where both sources show them. A clock span is not measured workout duration.",kind:"history"}
];
const WATCH_VERIFY_CHOICES={unreviewed:"Not checked",match:"Matches / works as expected",different:"Differs / did not work",unavailable:"No comparable record / cannot test"};
let watchVerificationAnswers={},watchVerificationDate=null,watchVerificationAnswerKeys={},watchVerificationShown=null,watchVerificationRecheck=new Set();
const WATCH_VERIFY_HISTORY=WATCH_VERIFY_TASKS.filter(t=>t.kind==="history");
function watchVerificationKey(compare,id){return JSON.stringify([compare.date,compare.details[id]])}
function watchVerificationNotice(){
 const names=WATCH_VERIFY_HISTORY.filter(t=>watchVerificationRecheck.has(t.id)).map(t=>t.name);
 return names.length?"Saved comparison changed. Recheck: "+names.join(", ")+".":"";
}
/* Bind observations to the exact date and private comparison displayed, not
 * transport status or mutable totals. Session memory only; never exported. */
function watchVerificationReconcile(compare){
 let changed=false;
 for(const {id} of WATCH_VERIFY_HISTORY){
  if(watchVerificationChoice(watchVerificationAnswers[id])!=="unreviewed"&&watchVerificationAnswerKeys[id]!==watchVerificationKey(compare,id)){
   delete watchVerificationAnswers[id];delete watchVerificationAnswerKeys[id];watchVerificationRecheck.add(id);changed=true;
  }
 }
 return changed;
}
function watchVerificationChoice(value){return Object.hasOwn(WATCH_VERIFY_CHOICES,value)?value:"unreviewed"}
function watchVerificationReset(){watchVerificationAnswers={};watchVerificationDate=null;watchVerificationAnswerKeys={};watchVerificationShown=null;watchVerificationRecheck.clear();renderWatchVerificationSummary()}
function watchVerificationModel(link,auto,view,answers,now=Date.now(),evidence=autoWatchSaveEvidence){
 const native=link?.available===true,states=["connected","connecting","reconnecting","paused","bluetooth-off","unavailable","off"],autoStates=["waiting","syncing","paused","retry","unsupported","off"];
 const connection=!native?"APK required":states.includes(link.state)?(link.state==="connected"&&link.active!==true?"unknown":link.state):"unknown";
 const sync=!native?"APK required":auto?.enabled===true?(autoStates.includes(auto.state)?auto.state:"unknown"):"not enabled";
 const cycle=native&&Number.isSafeInteger(auto?.lastCompleted)&&auto.lastCompleted>0&&auto.lastCompleted<=now;
 const map={steps:"steps",heart:"vitals",oxygen:"vitals",sleep:"sleep",sports:"watchSports"};
 const rows=WATCH_VERIFY_TASKS.map(task=>{
  const answer=watchVerificationChoice(answers?.[task.id]);
  if(task.kind!=="history")return {...task,answer,detail:task.id==="sync"?"Sync status: "+sync+" · cycle ended: "+(cycle?"yes":"no"):"Data link: "+connection};
  const field=map[task.id],status=view?.fields?.[field]?.status;
  const local=["verified","empty","over-limit","damaged","unreadable","read-failed"].includes(status)?status:"unknown";
  let count=null;
  if(["verified","empty","over-limit"].includes(local)&&Array.isArray(view.records?.[field])){
   const records=view.records[field];
   count=field==="vitals"?records.filter(r=>r.metric===task.id).length:records.length;
  }
  const protocol=native&&AUTO_WATCH_OUTCOMES.includes(auto?.outcomes?.[task.id])?auto.outcomes[task.id]:"not established";
  const pending=native?autoWatchPendingCount(auto,task.id):null;
  return {...task,answer,protocol,local,count,pending,attempt:autoWatchEvidenceText(task.id,evidence,true),detail:"Protocol: "+protocol+" · local "+local+" · "+(count===null?"count unknown":count+" stored")+(pending===null?" · pending unknown":pending?" · "+pending+" pending":"")+" · Last auto save: "+autoWatchEvidenceText(task.id,evidence)};
 });
 return {native,connection,sync,cycle,rows,checked:rows.filter(r=>r.answer!=="unreviewed").length};
}
function watchVerificationCurrent(){
 const view=watchDisplaySnapshot(),compare=watchVerificationComparison(view,watchVerificationDate||healthDiaryDay);
 watchVerificationReconcile(compare);
 return {...watchVerificationModel(watchPersistentState(),autoWatchSyncStatus(),view,watchVerificationAnswers),notice:watchVerificationNotice()};
}
function watchVerificationReport(model){
 const lines=["LIFE EXP physical watch verification","Self-reported observations for this app session only. No medical accuracy claim.","No readings, dates, device identifiers, firmware, battery values or personal data included.","Data link: "+model.connection,"Auto sync: "+model.sync,"Cycle ended in this session: "+(model.cycle?"yes":"no")];
 for(const r of model.rows)lines.push(r.name+": "+WATCH_VERIFY_CHOICES[r.answer]+(r.kind==="history"?" · protocol "+r.protocol+" · local "+r.local+" · stored "+(r.count===null?"unknown":r.count)+" · pending "+(r.pending===null?"unknown":r.pending)+" · local attempt "+r.attempt:""));
 if(model.notice)lines.push(model.notice);
 lines.push("Protocol validation and stored counts do not establish a comparison or confirm automatic saving. Blood pressure, stress and breathing remain unverified diagnostics; temperature display is weather.");
 return lines.join("\n");
}
function renderWatchVerificationSummary(){
 const host=typeof document!=="undefined"?document.getElementById?.("watchVerificationSummary"):null;if(!host)return;
 if(Object.keys(watchVerificationAnswerKeys).length)watchVerificationReconcile(watchVerificationComparison(watchDisplaySnapshot(),watchVerificationDate||healthDiaryDay));
 const count=WATCH_VERIFY_TASKS.filter(t=>watchVerificationChoice(watchVerificationAnswers[t.id])!=="unreviewed").length;
 watchSetText(host,count+" of "+WATCH_VERIFY_TASKS.length+" observations recorded this session. "+(watchVerificationNotice()||"Compare results are not inferred."));
}
function chooseWatchVerification(id,value){
 if(storageGet(KEY_LOGIN)!=="true"||!watchPersistentState().available||!WATCH_VERIFY_TASKS.some(t=>t.id===id)||!Object.hasOwn(WATCH_VERIFY_CHOICES,value))return;
 const history=WATCH_VERIFY_HISTORY.some(t=>t.id===id),compare=watchVerificationComparison(watchDisplaySnapshot(),watchVerificationDate||healthDiaryDay);
 const changed=watchVerificationReconcile(compare);
 const stale=history&&value!=="unreviewed"&&watchVerificationShown&&watchVerificationKey(watchVerificationShown,id)!==watchVerificationKey(compare,id);
 if(stale){
  delete watchVerificationAnswers[id];delete watchVerificationAnswerKeys[id];watchVerificationRecheck.add(id);
 }else if(value==="unreviewed"){
  delete watchVerificationAnswers[id];delete watchVerificationAnswerKeys[id];watchVerificationRecheck.delete(id);
 }else{
  watchVerificationAnswers[id]=value;
  if(history){watchVerificationAnswerKeys[id]=watchVerificationKey(compare,id);watchVerificationRecheck.delete(id);}
 }
 renderWatchVerificationSummary();
 if(stale||changed){
  openWatchVerification();
  if(stale)lifeToast("Saved comparison changed. Compare this reading again.");
  if(typeof window.setTimeout==="function")window.setTimeout(()=>document.getElementById("watchVerify-"+id)?.focus(),50);
  return;
 }
 const status=document.getElementById("watchVerificationProgress"),notice=document.getElementById("watchVerificationNotice");
 const count=WATCH_VERIFY_TASKS.filter(t=>watchVerificationChoice(watchVerificationAnswers[t.id])!=="unreviewed").length;
 watchSetText(status,count+" of "+WATCH_VERIFY_TASKS.length+" observations recorded.");
 watchSetText(notice,watchVerificationNotice());
 watchSetText(document.getElementById("watchVerifyChanged-"+id),watchVerificationRecheck.has(id)?"Saved comparison changed · recheck this reading.":"");
 const clear=document.getElementById("watchVerificationClear");if(clear)clear.disabled=!count;
}
/* Private on-device comparison only. This model is never passed to the
 * shared verification report. Show equivalent local slots and samples, not
 * fresh live measurements or predictions from missing/invalid history. */
function watchVerificationComparison(view,date,now=new Date()){
 view=watchPastDisplay(view,now);
 const dates=watchSavedDateIndex(view).map(r=>r.date),records=view.records,fields=view.fields;
 const first=date<=view.today&&lifeValidDate(date)?date:view.today;
 const fmt=n=>n.toLocaleString("en-MY"),details={};
 const older=dates.find(d=>d<first)||"",newer=dates.filter(d=>d>first).at(-1)||"";
 for(const [id,field] of Object.entries({steps:"steps",heart:"vitals",oxygen:"vitals",sleep:"sleep",sports:"watchSports"})){
  if(!fields[field].readable){details[id]=watchDisplayNotice(fields[field]);continue}
  let detail="No saved record for this date.";
  if(id==="steps"){
   const m=watchStepHourModel(records.steps,first),latest=m.hours.filter(r=>r.steps!==null).at(-1);
   if(latest)detail=fmt(m.total)+" received steps · "+m.reported+"/24 reported hours · latest reported hour "+String(latest.hour).padStart(2,"0")+":00: "+fmt(latest.steps)+" steps";
  }else if(id==="heart"||id==="oxygen"){
   const m=healthVitalDaily(records.vitals,id,first);
   if(m.latest)detail=m.latest.time+" · "+m.latest.value+healthVitalUnit(id)+" · "+m.count+" saved "+(m.count===1?"reading":"readings")+" (latest sample)";
  }else if(id==="sleep"){
   const row=records.sleep.find(r=>r.date===first);
   if(row)detail=healthSleepDuration(row)+" reported asleep · "+healthSleepDetail(row);
  }else{
   const sessions=records.watchSports.filter(r=>r.start.slice(0,10)===first).sort((a,b)=>a.start.localeCompare(b.start)),row=sessions.at(-1);
   if(row)detail=sessions.length+" saved "+(sessions.length===1?"session":"sessions")+" · latest "+row.start.slice(11)+" · "+healthSportsName(row.mode)+" · "+healthSportsDetail(row);
  }
  details[id]=watchAppendFuture(watchDisplayAppend(detail,fields[field]),view,first,id);
 }
 return {date:first,today:view.today,older,newer,details};
}
function watchVerificationClearHistoryAnswers(){
 for(const {id} of WATCH_VERIFY_HISTORY){delete watchVerificationAnswers[id];delete watchVerificationAnswerKeys[id]}
 watchVerificationRecheck.clear();watchVerificationShown=null;
 renderWatchVerificationSummary();
}
function chooseWatchVerificationDate(date,control){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const view=watchPastDisplay();
 if(date!==view.today&&!watchSavedDateIndex(view).some(r=>r.date===date))return lifeToast("That saved date is no longer available. Refresh current status.");
 if(date===watchVerificationDate)return;
 watchVerificationDate=date;
 // Date-specific comparison must be reported afresh. Connection/sync
 // observations are independent of date and stay as explicitly recorded.
 watchVerificationClearHistoryAnswers();
 openWatchVerification();
 if(typeof window.setTimeout==="function")window.setTimeout(()=>{const button=document.getElementById(control);if(button&&!button.disabled)button.focus();else document.getElementById("watchVerifyDate")?.focus()},50);
}
function openWatchVerification(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const view=watchDisplaySnapshot(),compare=watchVerificationComparison(view,watchVerificationDate||healthDiaryDay);
 if(watchVerificationDate&&watchVerificationDate!==compare.date)watchVerificationClearHistoryAnswers();
 watchVerificationDate=compare.date;
 watchVerificationReconcile(compare);watchVerificationShown=compare;renderWatchVerificationSummary();
 const nav=(id,label,date)=>'<button type="button" id="'+id+'" class="secondary" data-verify-date="'+lifeEscape(date)+'" onclick="chooseWatchVerificationDate(this.dataset.verifyDate,this.id)" '+(!date||date===compare.date?"disabled":"")+'>'+label+'</button>';
 const dateMarkup='<div class="watch-verify-date"><strong id="watchVerifyDate" tabindex="-1">Private comparison · '+lifeEscape(compare.date)+'</strong><p class="small">Selected saved-day examples below stay on this device, and are excluded from the copied report. Changing date clears only the five history comparison choices. If displayed readings change, affected observations need rechecking.</p><div class="watch-verify-date-nav">'+nav("watchVerifyOlder","Older saved",compare.older)+nav("watchVerifyToday","Today",compare.today)+nav("watchVerifyNewer","Newer saved",compare.newer)+'</div></div>';
 const m=watchVerificationCurrent(),rows=m.rows.map(r=>'<div class="watch-verify-row"><label for="watchVerify-'+r.id+'"><strong>'+lifeEscape(r.name)+'</strong></label><p class="small">'+lifeEscape(r.check)+'</p><p class="small">'+lifeEscape(r.detail)+'</p>'+(r.kind==="history"?'<p class="watch-verify-sample"><strong>Saved comparison</strong><span>'+lifeEscape(compare.details[r.id])+'</span></p><p class="small watch-verify-changed" id="watchVerifyChanged-'+r.id+'" role="status">'+(watchVerificationRecheck.has(r.id)?'Saved comparison changed · recheck this reading.':'')+'</p>':'')+'<select id="watchVerify-'+r.id+'" data-verify-task="'+r.id+'" onchange="chooseWatchVerification(this.dataset.verifyTask,this.value)" '+(m.native?"":"disabled")+'>'+Object.entries(WATCH_VERIFY_CHOICES).map(([value,label])=>'<option value="'+value+'" '+(value===r.answer?"selected":"")+'>'+lifeEscape(label)+'</option>').join("")+'</select></div>').join("");
 lifeOpenDialog("Verify your watch",'<p class="small">Use this guide on your Aolon GT6 Pro. Record only what you personally observe. No readings are entered, and no watch commands are sent. Observations reset on reload, sign out or watch selection changes.</p>'+(m.native?'':'<p class="small">Browser guide only. Open the updated Android APK to record observations.</p>')+'<p id="watchVerificationProgress" role="status" class="small">'+m.checked+' of '+m.rows.length+' observations recorded.</p><p id="watchVerificationNotice" role="status" class="small">'+lifeEscape(watchVerificationNotice())+'</p>'+dateMarkup+'<div class="watch-verify-list">'+rows+'</div><p class="small">These checks are not medical validation. Blood pressure, stress and breathing remain unverified; the displayed temperature is weather.</p><button class="secondary full" type="button" onclick="openWatchVerification()">Refresh current status</button><button id="watchVerificationClear" class="secondary full" type="button" '+(!m.native||!m.checked?"disabled":"")+' onclick="watchVerificationReset();openWatchVerification()">Clear checklist</button>','<div class="life-dialog-actions"><button class="secondary" type="button" onclick="lifeCloseDialog(null)">Close</button><button class="primary" type="button" onclick="openWatchVerificationReport()">Preview report</button></div>');
}
function openWatchVerificationReport(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const report=watchVerificationReport(watchVerificationCurrent());renderWatchVerificationSummary();
 lifeOpenDialog("Watch verification report",'<p class="small">Compare outcomes are your own observations. The report includes safe status labels and counts only.</p><textarea id="autoWatchDiagnosticText" readonly rows="16" aria-label="Watch verification report">'+lifeEscape(report)+'</textarea>','<div class="life-dialog-actions"><button type="button" class="secondary" onclick="openWatchVerification()">Back</button><button type="button" class="primary" onclick="copyWatchVerificationReport()">Copy report</button></div>');
}
async function copyWatchVerificationReport(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const field=document.getElementById("autoWatchDiagnosticText");if(!field)return;
 const report=watchVerificationReport(watchVerificationCurrent());renderWatchVerificationSummary();
 if(field.value!==report){openWatchVerificationReport();lifeToast("Status changed. Review the refreshed report before copying.");return;}
 await copyAutoWatchDiagnostics();
}
/* A complete local-day step reading view. Missing and measured zero
 * remain distinguishable; no interpolation, no totals across days. */
function watchStepHourModel(rows,date){
 const byHour=new Map(healthStepMerge([],rows.filter(r=>r?.date===date)).map(r=>[r.hour,r.steps]));
 const hours=Array.from({length:24},(_,hour)=>({hour,steps:byHour.has(hour)?byHour.get(hour):null}));
 const reported=hours.filter(r=>r.steps!==null),max=Math.max(1,...reported.map(r=>r.steps));
 return {hours,reported:reported.length,total:reported.reduce((n,r)=>n+r.steps,0),max};
}
function renderWatchStepHours(view=watchPastDisplay()){
 const host=document.getElementById("watchHourlySteps");if(!host)return;
 const field=view.fields.steps,readable=field.readable,model=watchStepHourModel(view.records.steps,healthDiaryDay),fmt=n=>n.toLocaleString("en-MY");
 const summary=document.getElementById("watchHourlyStepNote");
 summary.textContent=!readable?watchDisplayNotice(field):watchAppendFuture(watchDisplayAppend(model.reported?fmt(model.total)+" received steps · "+model.reported+" of 24 hours reported. A started current hour may be partial.":"No saved hourly readings for this date.",field),view,healthDiaryDay,"steps");
 host.innerHTML=model.hours.map(r=>{
  const label=String(r.hour).padStart(2,"0")+":00",value=readable?r.steps:null,missing=value===null;
  const bar=missing?0:Math.round(100*value/model.max);
  return '<div role="listitem" class="watch-hour'+(missing?' missing':'')+'" aria-label="'+label+', '+(missing?(readable?'not reported':'history unavailable'):fmt(value)+' steps')+'"><span>'+label+'</span><div class="watch-hour-track" aria-hidden="true"><i style="width:'+bar+'%"></i></div><strong>'+(missing?'—':fmt(value))+'</strong></div>';
 }).join("");
}
let watchStepRenderedSelection=null,watchVitalRenderedSelection={};
function watchRemovalSelection(view,date,metric){
 const rows=metric==="steps"?view.records.steps:view.records.vitals.filter(r=>r.metric===metric);
 return JSON.stringify([date,rows.filter(r=>r.date===date)]);
}
function renderStepTracker(view=watchPastDisplay()){
 const field=view.fields.steps;
 watchStepRenderedSelection=watchRemovalSelection(view,healthDiaryDay,"steps");
 renderWatchStepHours(view);
 const host=document.getElementById("healthStepTotal");if(!host)return;
 const d=healthStepDaily(view.records.steps,healthDiaryDay),fmt=n=>n.toLocaleString("en-MY"),dates=healthWeekDays(healthDiaryDay);
 host.textContent=!field.readable?"Step history unavailable":d.count?fmt(d.total)+" steps":"No steps recorded";
 document.getElementById("healthStepDetail").textContent=!field.readable?watchDisplayNotice(field):watchAppendFuture(watchDisplayAppend(d.count?d.count+" reported hours · UTE watch · last saved reading "+new Date(d.last).toLocaleDateString("en-MY"):"Import a step reading from your watch. Missing hours are not treated as zero.",field),view,healthDiaryDay,"steps");
 const days=dates.map(date=>({...healthStepDaily(view.records.steps,date),date})),max=Math.max(1,...days.map(x=>x.total));
 document.getElementById("healthStepWeek").innerHTML=days.map(x=>'<button type="button" class="step-day '+(x.date===healthDiaryDay?"active":"")+'" data-day="'+x.date+'" onclick="healthSelectDay(this.dataset.day)" aria-label="'+x.date+": "+(!field.readable?"history unavailable":x.count?fmt(x.total)+" received steps":"no reading")+'"><span>'+new Date(x.date+"T12:00:00Z").toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"})+'</span><div class="step-bar"><i style="height:'+(x.count?Math.max(4,Math.round(100*x.total/max)):0)+'%"></i></div><small>'+ (x.count?fmt(x.total):"—")+'</small></button>').join("");
 const preview=healthStepPreview();
 document.getElementById("healthStepReview").classList.toggle("hidden",!preview);
 document.getElementById("healthStepReview").textContent=preview?"Review "+preview.records.length+" received hours":"Review readings";
 document.getElementById("healthStepRemove").classList.toggle("hidden",!d.count);
 watchSetText(document.getElementById("watchDetailStepTotal"),host.textContent);
 const detailReview=document.getElementById("watchDetailStepReview"),detailRemove=document.getElementById("watchDetailStepRemove");
 detailReview?.classList.toggle("hidden",!preview);watchSetText(detailReview,preview?"Review "+preview.records.length+" received hours":"Review readings");
 detailRemove?.classList.toggle("hidden",!d.count);
}
function refreshWearableReturn(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 autoWatchTick();
 watchMarkViewsDirty();
 // A native test can finish while an unrelated tab or form is in use.
 // Never navigate on behalf of the user; the preview waits in Watch.
 watchRefreshVisibleUi();
}
async function reviewHealthSteps(){
 return watchManualAction(async()=>{
  const fromWatch=healthTab==="watch",p=healthStepPreview();if(!p)return lifeToast("No new step readings to review.");
  const days=[...new Set(p.records.map(r=>r.date))].sort().reverse(),detail=days.map(date=>{const d=healthStepDaily(p.records,date);return date+": "+d.total.toLocaleString("en-MY")+" steps ("+d.count+" hours)"}).join("\n");
  if(!await lifeConfirm("Save these watch readings locally? Matching date/hour readings are replaced only by newer readings, never added twice. Unreported hours stay unchanged. Use this tracker with one watch.\n\n"+detail,"Save watch steps?"))return;
  const current=healthStepPreview();if(!current||current.token!==p.token||JSON.stringify(current.records)!==JSON.stringify(p.records))return lifeToast("The step preview changed. Review again.");
  const result=saveReviewedWatchRecords("steps",p.records);if(!result)return;
  finishReviewedWatch(result,()=>window.LifeExpAndroid?.clearStepPreview?.(p.token),"Watch step readings saved. No duplicate counting.");
  healthSetDiaryDay(days[0]);renderHealthDiary();setHealthTab(fromWatch?"watch":"overview");
 });
}
async function removeHealthStepsDay(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 const date=healthDiaryDay,now=new Date(),window=watchRecentWindow(now),current=watchPastDisplay(watchDisplaySnapshot(),now);
 if(watchStepRenderedSelection!==null&&watchStepRenderedSelection!==watchRemovalSelection(current,date,"steps")){renderStepTracker(current);return lifeToast("Visible step readings changed. Review before removing.")}
 return removeReviewedWatchRecords("steps",r=>r.date===date&&watchRecordPast("steps",r,window),"Remove step readings?","Remove saved watch steps for "+plannerDateText(date)+"? Hidden future-time steps and other health records stay unchanged.",r=>watchRecordPast("steps",r,watchRecentWindow()));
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
/* Preserve every actual saved sample at its local minute. Adjacent
 * readings may be connected only within the existing 10-minute history
 * interval; an absent interval breaks the line. No resampling or smoothing. */
function watchVitalPlotModel(rows,metric,date,today=lifeDateToday()){
 if(!["heart","oxygen"].includes(metric)||!lifeValidDate(date)||date>today)return {points:[],segments:[],min:null,max:null};
 const samples=healthVitalMerge([],rows.filter(r=>r?.metric===metric&&r.date===date));
 if(!samples.length)return {points:[],segments:[],min:null,max:null};
 const min=Math.min(...samples.map(r=>r.value)),max=Math.max(...samples.map(r=>r.value));
 const low=min===max?min-1:min,high=min===max?max+1:max;
 const points=samples.map(r=>{
  const minute=Number(r.time.slice(0,2))*60+Number(r.time.slice(3));
  return {time:r.time,value:r.value,minute,x:8+284*minute/1440,y:8+80*(high-r.value)/(high-low)};
 });
 const segments=[];
 for(const p of points){
  const last=segments.at(-1);
  if(!last||p.minute-last.at(-1).minute>10)segments.push([p]);else last.push(p);
 }
 return {points,segments,min,max,low,high};
}
function watchVitalLineMarkup(model){
 // A lone reading has no connecting segment; use a small tick at its
 // actual minute rather than an invented line to a distant reading.
 return '<g class="watch-vital-lines" aria-hidden="true">'+model.segments.map(points=>points.length===1?
  '<line class="watch-vital-isolated" x1="'+points[0].x.toFixed(2)+'" x2="'+points[0].x.toFixed(2)+'" y1="'+(points[0].y-2.6).toFixed(2)+'" y2="'+(points[0].y+2.6).toFixed(2)+'"/>':
  '<polyline points="'+points.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ')+'"/>').join('')+'</g>';
}
function watchVitalSampleTime(minute){return String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0")}
function watchVitalSampleText(minute,value,metric){return watchVitalSampleTime(minute)+" · "+value+healthVitalUnit(metric)}
function watchVitalNearestIndex(points,minute){
 if(!points.length)return -1;
 let lo=0,hi=points.length-1;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(points[mid].minute<minute)lo=mid+1;else hi=mid}
 return lo>0&&Math.abs(points[lo-1].minute-minute)<=Math.abs(points[lo].minute-minute)?lo-1:lo;
}
const watchVitalInspectCache=new WeakMap();
function watchVitalInspectState(el){
 let state=watchVitalInspectCache.get(el);if(state)return state;
 const metric=el.dataset.vitalMetric,low=Number(el.dataset.low),high=Number(el.dataset.high);
 const points=(el.dataset.samples||"").split(",").filter(Boolean).map(pair=>{const [minute,value]=pair.split(":").map(Number);return {minute,value,x:8+284*minute/1440,y:8+80*(high-value)/(high-low)}});
 state={metric,points,index:points.length-1,pointer:null,visible:false};watchVitalInspectCache.set(el,state);return state;
}
function watchVitalInspectSelect(el,index){
 const state=watchVitalInspectState(el),p=state.points[index];if(!p)return;
 state.index=index;state.visible=true;
 const text=watchVitalSampleText(p.minute,p.value,state.metric),marker=el.querySelector(".watch-vital-inspection-marker"),guide=marker?.querySelector("line"),dot=marker?.querySelector("circle"),output=el.parentElement.querySelector(".watch-vital-inspection-value");
 if(marker&&guide&&dot){guide.setAttribute("x1",p.x);guide.setAttribute("x2",p.x);dot.setAttribute("cx",p.x);dot.setAttribute("cy",p.y);marker.setAttribute("visibility","visible")}
 el.setAttribute("aria-valuenow",String(index+1));el.setAttribute("aria-valuetext",text);
 if(output)output.textContent=text+" · saved sample "+(index+1)+" of "+state.points.length;
}
function watchVitalInspectClear(el){
 const state=watchVitalInspectState(el);state.pointer=null;state.visible=false;
 el.querySelector(".watch-vital-inspection-marker")?.setAttribute("visibility","hidden");
 const output=el.parentElement.querySelector(".watch-vital-inspection-value");if(output)output.textContent="Select an actual saved sample";
}
function watchVitalInspectFocus(el){const state=watchVitalInspectState(el);watchVitalInspectSelect(el,state.index)}
function watchVitalInspectPointer(el,event){
 const state=watchVitalInspectState(el),svg=el.querySelector("svg"),rect=svg?.getBoundingClientRect();if(!rect||!rect.width)return;
 const minute=Math.max(0,Math.min(1439,((event.clientX-rect.left)/rect.width*300-8)/284*1440));
 watchVitalInspectSelect(el,watchVitalNearestIndex(state.points,minute));
}
function watchVitalInspectStart(el,event){
 if(event.isPrimary===false||(event.pointerType==="mouse"&&event.button!==0))return;
 const state=watchVitalInspectState(el);state.pointer=event.pointerId;el.focus({preventScroll:true});
 try{el.setPointerCapture(event.pointerId)}catch(e){}
 watchVitalInspectPointer(el,event);
}
function watchVitalInspectMove(el,event){if(watchVitalInspectState(el).pointer===event.pointerId)watchVitalInspectPointer(el,event)}
function watchVitalInspectEnd(el,event){const state=watchVitalInspectState(el);if(state.pointer===event.pointerId)state.pointer=null}
function watchVitalInspectKey(el,event){
 const state=watchVitalInspectState(el);let index=state.index;
 if(event.key==="ArrowLeft"||event.key==="ArrowDown")index--;
 else if(event.key==="ArrowRight"||event.key==="ArrowUp")index++;
 else if(event.key==="Home")index=0;
 else if(event.key==="End")index=state.points.length-1;
 else if(event.key==="Enter"||event.key===" ")index=state.index;
 else if(event.key==="Escape"){event.preventDefault();watchVitalInspectClear(el);return}
 else return;
 event.preventDefault();watchVitalInspectSelect(el,Math.max(0,Math.min(state.points.length-1,index)));
}
function watchVitalPlotMarkup(rows,metric,date){
 const m=watchVitalPlotModel(rows,metric,date),unit=healthVitalUnit(metric);
 if(!m.points.length)return "";
 const label=healthVitalName(metric)+", "+m.points.length+" saved readings, "+m.min+unit+" to "+m.max+unit+". Select a saved sample; gaps are missing data.";
 const latest=m.points.at(-1),samples=m.points.map(p=>p.minute+":"+p.value).join(",");
 return '<div class="watch-vital-plot watch-vital-plot-'+metric+'"><div class="watch-vital-plot-scale"><span>'+m.high+unit+'</span><span>'+m.low+unit+'</span></div>'+
  '<div class="watch-vital-inspector" role="slider" tabindex="0" aria-label="'+lifeEscape(label)+'" aria-valuemin="1" aria-valuemax="'+m.points.length+'" aria-valuenow="'+m.points.length+'" aria-valuetext="'+lifeEscape(watchVitalSampleText(latest.minute,latest.value,metric))+'" aria-describedby="watchVitalHint-'+metric+'" data-vital-metric="'+metric+'" data-vital-date="'+lifeEscape(date)+'" data-low="'+m.low+'" data-high="'+m.high+'" data-samples="'+samples+'" onfocus="watchVitalInspectFocus(this)" onblur="watchVitalInspectClear(this)" onkeydown="watchVitalInspectKey(this,event)" onpointerdown="watchVitalInspectStart(this,event)" onpointermove="watchVitalInspectMove(this,event)" onpointerup="watchVitalInspectEnd(this,event)" onpointercancel="watchVitalInspectEnd(this,event)" onlostpointercapture="watchVitalInspectEnd(this,event)">'+
  '<svg viewBox="0 0 300 96" aria-hidden="true"><g class="watch-vital-grid">'+
  [0,6,12,18,24].map(h=>'<line x1="'+(8+284*h/24)+'" x2="'+(8+284*h/24)+'" y1="8" y2="88"/>').join("")+
  [8,48,88].map(y=>'<line x1="8" x2="292" y1="'+y+'" y2="'+y+'"/>').join("")+
  '</g>'+watchVitalLineMarkup(m)+'<g class="watch-vital-inspection-marker" visibility="hidden"><line x1="0" x2="0" y1="8" y2="88"/><circle cx="0" cy="0" r="3.8"/></g></svg></div>'+
  '<div class="watch-vital-plot-times" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>'+
  '<p class="watch-vital-inspection-value" role="status">Select an actual saved sample</p><p id="watchVitalHint-'+metric+'" class="small">Tap or drag to inspect; keyboard arrows move between saved samples. Lines connect readings no more than 10 minutes apart; ticks mark isolated readings. Gaps are missing data, not interpolated.</p></div>';
}
function renderVitalTracker(view=watchPastDisplay()){
 const field=view.fields.vitals,readable=field.readable,rows=readable&&healthDiaryDay<=view.today?view.records.vitals:[];
 for(const metric of ["heart","oxygen"]){
  const host=document.getElementById(metric==="heart"?"watchVitalHistory":"watchOxygenHistory");if(!host)continue;
  watchVitalRenderedSelection[metric]=watchRemovalSelection(view,healthDiaryDay,metric);
  const markup=(()=>{
  const day=healthVitalDaily(rows,metric,healthDiaryDay),p=healthVitalPreview(metric),unit=healthVitalUnit(metric);
  const text=!readable?"History unavailable":day.count?day.latest.value+unit:"No saved readings";
  const detail=!readable?watchDisplayNotice(field):watchAppendFuture(watchDisplayAppend(day.count?day.count+" readings · "+day.min+unit+" – "+day.max+unit+" · mean "+day.mean+unit+" · latest "+day.latest.time:"No readings saved for this day.",field),view,healthDiaryDay,metric);
  return '<div class="panel health-watch-card" id="watch'+(metric==="heart"?"Heart":"Oxygen")+'Detail"><div class="section-heading"><h2>'+healthVitalName(metric)+'</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div><strong>'+lifeEscape(text)+'</strong><p class="small">'+lifeEscape(detail)+'</p>'+
   watchVitalPlotMarkup(rows,metric,healthDiaryDay)+
   (p?'<button type="button" class="primary full" data-vital="'+metric+'" onclick="reviewHealthVitals(this.dataset.vital)">Compare &amp; save '+p.records.length+' readings</button><p class="small">Compare the displayed time/value with Aolon first.</p>':'')+
   (day.count?'<details><summary class="small">View saved readings</summary><div style="max-height:240px;overflow:auto">'+day.items.map(r=>'<div class="watch-function-row"><span>'+lifeEscape(r.time)+'</span><strong>'+r.value+unit+'</strong></div>').join("")+'</div></details><button type="button" class="secondary full" data-vital="'+metric+'" onclick="removeHealthVitalsDay(this.dataset.vital)">Remove this day’s readings</button>':'')+'</div>';
 })();
 // A status poll with identical saved readings must not interrupt a drag
 // or discard the one active marker. On a real change, restore focus only
 // to the same metric/date and exact saved minute if it still exists.
 if(host.watchVitalRenderedMarkup===markup)continue;
 const focus=document.activeElement,prior=focus?.classList?.contains("watch-vital-inspector")&&host.contains?.(focus)?{metric:focus.dataset.vitalMetric,date:focus.dataset.vitalDate,state:{...watchVitalInspectState(focus)}}:null;
 host.innerHTML=markup;host.watchVitalRenderedMarkup=markup;
 if(prior&&prior.date===healthDiaryDay){
  const next=host.querySelector?.('.watch-vital-inspector[data-vital-metric="'+prior.metric+'"]');
  if(next){
   next.focus({preventScroll:true});
   const selected=prior.state.points[prior.state.index],index=watchVitalInspectState(next).points.findIndex(p=>p.minute===selected?.minute);
   if(index>=0&&prior.state.visible)watchVitalInspectSelect(next,index);else watchVitalInspectClear(next);
  }
 }
 }
}
async function reviewHealthVitals(metric){
 return watchManualAction(async()=>{
  const p=healthVitalPreview(metric);if(!p)return lifeToast("No verified protocol preview to review.");
  const sorted=[...p.records].sort((a,b)=>healthVitalKey(a).localeCompare(healthVitalKey(b))),last=sorted[sorted.length-1],unit=healthVitalUnit(metric),compare=last.date+" "+last.time+": "+last.value+unit;
  if(!await lifeConfirm("Compare this exact watch reading with the same date and time in Aolon: "+compare+". Confirm ONLY if it matches. Save "+sorted.length+" watch-reported readings locally? Duplicate time slots are replaced only by newer readings. No automatic upload; these estimates are not medical measurements.","Compare & save "+healthVitalName(metric)+"?"))return;
  const current=healthVitalPreview(metric);if(!current||current.token!==p.token||JSON.stringify(current.records)!==JSON.stringify(p.records))return lifeToast("Preview changed. Compare again.");
  const result=saveReviewedWatchRecords(metric,p.records);if(!result)return;
  finishReviewedWatch(result,()=>window.LifeExpAndroid?.clearVitalPreview?.(metric,p.token),healthVitalName(metric)+" readings saved locally.");
  healthSetDiaryDay(last.date);renderHealthDiary();setHealthTab("watch");
 });
}
async function removeHealthVitalsDay(metric){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy||!["heart","oxygen"].includes(metric))return;
 const date=healthDiaryDay,now=new Date(),window=watchRecentWindow(now),current=watchPastDisplay(watchDisplaySnapshot(),now);
 if(watchVitalRenderedSelection[metric]!==undefined&&watchVitalRenderedSelection[metric]!==watchRemovalSelection(current,date,metric)){renderVitalTracker(current);return lifeToast("Visible readings changed. Review before removing.")}
 return removeReviewedWatchRecords(metric,r=>r.metric===metric&&r.date===date&&watchRecordPast("vitals",r,window),"Remove readings?","Remove "+healthVitalName(metric)+" readings for "+date+"? Future-time readings hidden from this day and other health records stay unchanged.",r=>watchRecordPast("vitals",r,watchRecentWindow()));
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
/* Watch-reported stage totals only; a proportional composition is not a
 * timeline. The seven-night record set distinguishes missing nights. */
function watchSleepStageModel(row){
 if(!healthSleepValid(row))return null;
 const stages=[["deep","Deep"],["light","Light"],["rem","REM"],["awake","Awake"]].map(([key,label])=>({key,label,minutes:row[key]}));
 return {stages,asleep:row.deep+row.light+row.rem,total:stages.reduce((n,r)=>n+r.minutes,0)};
}
function watchSleepWeekModel(rows,date,today=lifeDateToday()){
 if(!lifeValidDate(date)||!lifeValidDate(today))return {nights:[],reported:0,max:1};
 const end=date>today?today:date,byDate=new Map(healthSleepMerge([],rows).map(r=>[r.date,r]));
 const nights=Array.from({length:7},(_,i)=>{const day=plannerPlusDays(end,i-6),model=watchSleepStageModel(byDate.get(day));return {date:day,model}});
 return {nights,reported:nights.filter(n=>n.model).length,max:Math.max(1,...nights.map(n=>n.model?.asleep||0))};
}
function watchSleepStageMarkup(model){
 if(!model)return "";
 return '<div class="watch-sleep-share" role="img" aria-label="'+lifeEscape(model.stages.map(s=>s.label+" "+s.minutes+" minutes").join(", "))+'">'+
  '<div class="watch-sleep-stack" aria-hidden="true">'+model.stages.filter(s=>s.minutes>0).map(s=>'<i class="stage-'+s.key+'" style="flex-grow:'+s.minutes+'"></i>').join("")+'</div>'+
  '<div class="watch-sleep-legend" aria-hidden="true">'+model.stages.map(s=>'<div><i class="stage-'+s.key+'"></i><span>'+s.label+'</span><strong>'+s.minutes+' min</strong></div>').join("")+'</div></div>'+
  '<p class="small">Stage share of '+model.total+' reported minutes, including awake. Totals only, not a sleep timeline.</p>';
}
function watchSleepWeekMarkup(rows,date){
 const week=watchSleepWeekModel(rows,date);
 return '<div class="watch-sleep-week"><div class="section-heading"><h3>Last 7 nights</h3><small>'+week.reported+' reported</small></div><div class="watch-sleep-grid">'+week.nights.map(n=>{
  const d=new Date(n.date+"T12:00:00Z"),label=d.toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"})+" "+n.date.slice(8),m=n.model,minutes=m?.asleep;
  return '<button type="button" data-sleep-day="'+n.date+'" onclick="healthSelectDay(this.dataset.sleepDay)" class="watch-sleep-night'+(n.date===date?' active':'')+(m?'':' missing')+'" aria-pressed="'+(n.date===date)+'" aria-label="'+n.date+', '+(m?Math.floor(minutes/60)+' hours '+minutes%60+' minutes asleep':'no saved sleep')+'"><span>'+label+'</span><div class="watch-sleep-night-track" aria-hidden="true"><i style="width:'+(m?100*minutes/week.max:0)+'%"></i></div><strong>'+(m?Math.floor(minutes/60)+'h '+minutes%60+'m':'—')+'</strong></button>';
 }).join("")+'</div><p class="small">Asleep only · missing nights are not zero sleep. Select a night for stage totals.</p></div>';
}
function renderSleepTracker(view=watchPastDisplay()){
 const host=document.getElementById("watchSleepHistory");if(!host)return;
 const field=view.fields.sleep,readable=field.readable,saved=readable&&healthDiaryDay<=view.today?view.records.sleep.find(r=>r.date===healthDiaryDay):null,preview=healthSleepPreview();
 const pending=preview?[...preview.records].reverse():[];
 host.innerHTML='<div class="panel health-watch-card"><div class="section-heading"><h2>Sleep</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div><strong>'+(!readable?"History unavailable":saved?healthSleepDuration(saved):"No saved sleep")+'</strong><p class="small">'+lifeEscape(!readable?watchDisplayNotice(field):watchDisplayAppend(saved?healthSleepDetail(saved):"No sleep saved for this date. Missing data is not zero sleep.",field))+'</p>'+
  (saved?watchSleepStageMarkup(watchSleepStageModel(saved)):"")+(readable?watchSleepWeekMarkup(view.records.sleep,healthDiaryDay):"")+
  (saved?'<button type="button" class="secondary full" onclick="removeHealthSleepDay()">Remove this night</button>':'')+
  (pending.length?'<p class="small">Review each night separately against Aolon. Incomplete nights are excluded.</p>'+pending.map(r=>'<div class="watch-function-row"><div><strong>'+lifeEscape(r.date)+' · '+healthSleepDuration(r)+'</strong><p class="small">'+healthSleepDetail(r)+'</p></div></div><button type="button" class="primary full" data-sleep-date="'+r.date+'" onclick="reviewHealthSleep(this.dataset.sleepDate)">Compare &amp; save '+r.date+'</button>').join(""):'')+
  '<p class="small">Watch-reported sleep stages are estimates, not medical measurements.</p></div>';
}
async function reviewHealthSleep(date){
 return watchManualAction(async()=>{
  const p=healthSleepPreview(),r=p?.records.find(v=>v.date===date);if(!r)return lifeToast("No reviewable sleep night.");
  if(!await lifeConfirm("Compare "+date+" with Aolon: "+healthSleepDuration(r)+" asleep (excluding awake). "+healthSleepDetail(r)+". Confirm ONLY if all displayed totals match. Save this night locally? Newer records replace only the same date.","Compare & save sleep?"))return;
  const current=healthSleepPreview(),checked=current?.records.find(v=>v.date===date);
  if(!current||current.token!==p.token||!checked||JSON.stringify(checked)!==JSON.stringify(r))return lifeToast("Preview changed. Compare again.");
  const result=saveReviewedWatchRecords("sleep",[r]);if(!result)return;
  finishReviewedWatch(result,()=>window.LifeExpAndroid?.clearSleepDay?.(p.token,date),"Watch sleep saved locally.");
  healthSetDiaryDay(date);renderHealthDiary();setHealthTab("watch");
 });
}
async function removeHealthSleepDay(){
 const date=healthDiaryDay;
 return removeReviewedWatchRecords("sleep",r=>r.date===date,"Remove sleep?","Remove the saved sleep night for "+date+"? All other health records stay unchanged.");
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
/* Saved watch sessions, grouped by local start date. Only explicitly
 * recorded duration contributes; clock spans and absent durations do not. */
function watchSportsWeekModel(rows,date,today=lifeDateToday()){
 if(!lifeValidDate(date)||!lifeValidDate(today))return {days:[],sessions:0,durationCount:0,seconds:0};
 const end=date>today?today:date,dates=Array.from({length:7},(_,i)=>plannerPlusDays(end,i-6)),byDate=new Map(dates.map(date=>[date,[]]));
 for(const r of healthSportsMerge([],rows)){
  const day=r.start.slice(0,10);
  if(byDate.has(day))byDate.get(day).push(r);
 }
 const days=dates.map(date=>{
  const items=byDate.get(date),recorded=items.filter(r=>r.durationSeconds!==null);
  return {date,items,count:items.length,durationCount:recorded.length,seconds:recorded.reduce((n,r)=>n+r.durationSeconds,0)};
 });
 return {days,sessions:days.reduce((n,d)=>n+d.count,0),durationCount:days.reduce((n,d)=>n+d.durationCount,0),seconds:days.reduce((n,d)=>n+d.seconds,0)};
}
function watchSportsDurationText(seconds){
 const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
 return [h?h+"h":"",m?m+"m":"",s?s+"s":""].filter(Boolean).join(" ")||"0s";
}
function watchSportsWeekMarkup(rows,date){
 const m=watchSportsWeekModel(rows,date),max=Math.max(1,...m.days.map(d=>d.count));
 if(!m.days.length)return "";
 const duration=m.durationCount?watchSportsDurationText(m.seconds)+" recorded duration · "+m.durationCount+" of "+m.sessions+" sessions":"No saved recorded durations";
 return '<div class="watch-sports-week"><div class="section-heading"><h3>Last 7 days</h3><small>'+m.sessions+' saved sessions</small></div>'+
  '<p class="small">'+lifeEscape(duration)+'</p><div class="watch-sports-grid">'+m.days.map(d=>{
   const label=new Date(d.date+"T12:00:00Z").toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"})+" "+d.date.slice(8),summary=d.count?d.count+" saved "+(d.count===1?"session":"sessions"):"No saved session";
   return '<button type="button" data-sports-day="'+d.date+'" onclick="selectSavedWatchDay(this.dataset.sportsDay)" class="watch-sports-day'+(d.date===date?' active':'')+(d.count?'':' missing')+'" aria-pressed="'+(d.date===date)+'" aria-label="'+d.date+', '+summary+'"><span>'+label+'</span><div class="watch-sports-day-track" aria-hidden="true"><i style="width:'+(100*d.count/max)+'%"></i></div><strong>'+(d.count?d.count:"—")+'</strong></button>';
  }).join("")+'</div><p class="small">Select a day for its sessions. Missing days are not confirmed rest days. Clock spans are not recorded duration.</p></div>';
}
function renderSportsTracker(view=watchPastDisplay()){
 const host=document.getElementById("watchSportsHistory");if(!host)return;
 const field=view.fields.watchSports,readable=field.readable,rows=view.records.watchSports,saved=healthDiaryDay<=view.today?healthSportsMerge([],rows).filter(r=>r.start.slice(0,10)===healthDiaryDay):[],preview=healthSportsPreview(),pending=preview?[...preview.records].reverse():[];
 const row=(r,action)=>'<div class="watch-function-row"><div><strong>'+lifeEscape(healthSportsName(r.mode))+' · '+lifeEscape(r.start.replace("T"," "))+'</strong><p class="small">'+lifeEscape(healthSportsDetail(r))+'</p></div></div><button type="button" class="'+(action==="review"?"primary":"secondary")+' full" data-sports-key="'+lifeEscape(healthSportsKey(r))+'" onclick="'+(action==="review"?"reviewHealthSports":"removeHealthSports")+'(this.dataset.sportsKey)">'+(action==="review"?"Compare &amp; save":"Remove session")+'</button>';
 host.innerHTML='<div class="panel health-watch-card"><div class="section-heading"><h2>Watch workouts</h2><span class="small">'+lifeEscape(healthDiaryDay)+'</span></div>'+
  (readable?watchSportsWeekMarkup(rows,healthDiaryDay):'')+
  (field.status==="over-limit"?'<p class="small">'+lifeEscape(watchDisplayNotice(field))+'</p>':'')+
  (watchFutureNote(view,healthDiaryDay,"sports")?'<p class="small">'+lifeEscape(watchFutureNote(view,healthDiaryDay,"sports"))+'</p>':'')+
  (saved.length?saved.map(r=>row(r,"remove")).join(""):'<p class="small">'+lifeEscape(readable?"No watch workouts saved for this date.":watchDisplayNotice(field))+'</p>')+
  (pending.length?'<p class="small">Review each session against Aolon. Missing duration remains unavailable.</p>'+pending.map(r=>row(r,"review")).join(""):'')+
  '<p class="small">Watch estimates are stored separately to avoid counting the same workout or calories twice.</p></div>';
}
async function reviewHealthSports(key){
 return watchManualAction(async()=>{
  const p=healthSportsPreview(),r=p?.records.find(v=>healthSportsKey(v)===key);if(!r)return lifeToast("No reviewable watch session.");
  if(!await lifeConfirm("Compare "+healthSportsName(r.mode)+" on "+r.start.replace("T"," ")+" against Aolon: "+healthSportsDetail(r)+". Confirm only if available values match. Missing values stay unavailable. Save this session locally, separate from manual workouts? A newer review replaces only the same session.","Compare & save watch workout?"))return;
  const current=healthSportsPreview(),checked=current?.records.find(v=>healthSportsKey(v)===key);
  if(!current||current.token!==p.token||!checked||JSON.stringify(checked)!==JSON.stringify(r))return lifeToast("Preview changed. Compare again.");
  const result=saveReviewedWatchRecords("sports",[r]);if(!result)return;
  finishReviewedWatch(result,()=>window.LifeExpAndroid?.clearSportsSession?.(p.token,key),"Watch workout saved locally.");
  healthSetDiaryDay(r.start.slice(0,10));renderHealthDiary();setHealthTab("watch");
 });
}
async function removeHealthSports(key){
 return removeReviewedWatchRecords("sports",r=>healthSportsKey(r)===key,"Remove watch workout?","Remove this saved watch session? Manual workouts and other records stay unchanged.");
}
function watchCardModel(nativeStatus,available){
 if(!available)return {status:"APK only",name:"Wearable connection",check:"Not available in browser",hint:"Install the Android APK for direct Bluetooth and supported history sync. Saved history remains viewable here.",time:"",tone:"neutral"};
 const v=nativeStatus||{},labels={none:"Not checked yet",checking:"Check in progress",inspected:"Services inspected successfully","ute-ready":"UTE services detected",capabilities:"UTE capabilities verified","steps-preview":"Experimental step records received","steps-empty":"Step query returned no verified records","function-preview":"Watch function response received",failed:"Could not complete check",cancelled:"Check stopped"};
 const connection=v.connection==="connected"?"Connected for check":v.connection==="connecting"?"Connecting…":"Disconnected";
 return {status:connection,name:typeof v.device==="string"&&v.device?v.device:"No watch checked",check:labels[v.outcome]||labels.none,hint:"Choose your watch in the Watch tab to enable automatic reconnect and supported history sync.",time:Number.isFinite(v.checkedAt)&&v.checkedAt>0?new Date(v.checkedAt).toLocaleString("en-MY"):"",tone:v.connection==="connected"?"connected":v.connection==="connecting"?"pending":"neutral"};
}
function watchPersistentState(){
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.getPersistentWatchStatus==="function";
 if(!available)return {available:false,active:false,state:"off",name:""};
 try{
  const v=JSON.parse(bridge.getPersistentWatchStatus()),active=v.active===true,state=v.state;
  const valid=active?["connected","connecting","reconnecting","paused","bluetooth-off"]:["off","unavailable"];
  return {available:true,active,state:valid.includes(state)?state:"unknown",name:typeof v.name==="string"?v.name:""};
 }catch(e){return {available:true,active:false,state:"unknown",name:""}}

}
function persistentWatchLabel(state){
 return ({connected:"Connected",connecting:"Connecting…",reconnecting:"Reconnecting…",paused:"Paused for testing","bluetooth-off":"Bluetooth off",unavailable:"Unavailable",off:"Disconnected",unknown:"Link status unknown"})[state]||"Link status unknown";
}
function connectedWatchDetection(){
 const bridge=window.LifeExpAndroid;
 if(typeof bridge?.getConnectedWatchDetection!=="function")return {available:false,state:"unavailable",enabled:false,remembered:false};
 try{const v=JSON.parse(bridge.getConnectedWatchDetection());return {available:true,state:["unknown","permission","none","detected","ambiguous","remembered","bluetooth-off","unavailable"].includes(v.state)?v.state:"unknown",enabled:v.enabled===true,remembered:v.remembered===true}}catch(e){return {available:true,state:"unknown",enabled:false,remembered:false}}
}
/* The Android pairing, app-owned GATT link and history cycle are separate.
 * Unknown or inconsistent native snapshots never imply a working connection. */
function watchOperationalModel(link,auto,detection){
 const native=link.available===true,connected=native&&link.active===true&&link.state==="connected";
 const capable=typeof window.LifeExpAndroid?.getAutoWatchStatus==="function";
 const canChoose=typeof window.LifeExpAndroid?.openWatchLinkPicker==="function";
 const canDetect=detection.available===true&&typeof window.LifeExpAndroid?.enableConnectedWatchDetection==="function";
 const setup=canChoose||canDetect?"Open Connection settings to choose or detect your watch.":"Update the Android APK for connection controls.";
 let recovery="",sync="";
 if(!native){recovery="Install the Android APK for direct Bluetooth. Saved history remains viewable here.";sync="Automatic history sync requires the Android APK."}
 else if(link.state==="unknown"){recovery="Link status could not be confirmed. Reopen LIFE EXP and check Bluetooth.";sync="Waiting for confirmed data link; history sync status is unverified."}
 else if(link.state==="bluetooth-off"){recovery="Turn Bluetooth on; the remembered watch can reconnect automatically.";sync="History sync is waiting for Bluetooth."}
 else if(link.state==="paused"){recovery="Finish or close the manual watch test to allow reconnection.";sync="History sync is paused for manual testing."}
 else if(link.state==="connecting"||link.state==="reconnecting"){recovery="Keep the watch nearby with Bluetooth on; LIFE EXP is trying to connect.";sync="History sync is waiting for the data link."}
 else if(link.state==="unavailable"){recovery=canChoose?"Connection ended. Check Bluetooth and choose your watch again.":"Connection ended. Reopen the app or update the APK if needed.";sync="History sync is waiting for a new connection."}
 else if(!connected){
  recovery=detection.state==="permission"&&canDetect?"Allow Nearby devices in Connection settings to detect your watch.":detection.state==="bluetooth-off"?"Turn Bluetooth on, then check Connection settings.":detection.state==="detected"&&canDetect?"Android detected a watch. Enable automatic detection to open LIFE EXP’s data link.":detection.state==="ambiguous"&&canChoose?"Multiple compatible watches detected. Choose your watch manually.":detection.remembered?"Watch remembered. Reopen LIFE EXP with Bluetooth on and the watch nearby.":setup;
  sync="History sync is not running without the app’s data link.";
 }else{
  recovery="LIFE EXP data link connected. Manual tests can pause the connection.";
  if(!capable||typeof auto.enabled!=="boolean")sync="Automatic history sync status unavailable. Update or reopen the Android APK.";
  else if(auto.enabled===false)sync="Data link connected · automatic history sync is not enabled.";
  else sync=({waiting:"Automatic history sync enabled · approximately every 10 minutes",syncing:"Reading supported watch history…",paused:"History sync paused for manual testing.",retry:"History sync waiting to retry; check the data link.",unsupported:"Automatic history route could not be verified."})[auto.state]||"Automatic history sync status is unknown.";
 }
 return {connected,recovery,sync,canChoose,canDetect};
}
function renderConnectedWatchDetection(link=watchPersistentState()){
 const host=document.getElementById("watchDetectedStatus"),button=document.getElementById("watchAutoDetectEnable");if(!host||!button)return;
 const d=connectedWatchDetection();
 const labels={unknown:"Checking Android's connected devices…",permission:"Allow Nearby devices to detect a connected watch.",none:"No matching connected GATT device. Audio pairing alone is not a data connection.",detected:"Aolon GT6 Pro detected by Android. LIFE EXP has not opened its own data link yet.",ambiguous:"More than one compatible device detected. Choose your watch manually.",remembered:"Your watch is remembered privately.",unavailable:"Automatic detection is unavailable on this device.", "bluetooth-off":"Turn on Bluetooth to detect your watch."};
 watchSetText(host,!d.available||typeof window.LifeExpAndroid?.enableConnectedWatchDetection!=="function"?"Automatic detection requires the updated Android APK.":(d.enabled&&!d.remembered?"Automatic detection enabled · ":"")+(labels[d.state]||labels.unknown));
 watchSetDisabled(button,!d.available||typeof window.LifeExpAndroid?.enableConnectedWatchDetection!=="function"||d.remembered||link.active||d.enabled&&d.state!=="permission"||d.state==="bluetooth-off"||d.state==="unavailable");
 watchSetText(button,d.remembered?"Watch remembered":d.enabled&&d.state!=="permission"?"Automatic detection enabled":d.state==="permission"?"Allow automatic detection":"Enable automatic detection");
}
function enableConnectedWatchDetection(){
 if(storageGet(KEY_LOGIN)!=="true"||document.hidden||lifeSaveBusy)return;
 const bridge=window.LifeExpAndroid;if(typeof bridge?.enableConnectedWatchDetection!=="function")return lifeToast("Requires the Android APK.");
 try{watchVerificationReset();autoWatchResetEvidence();bridge.enableConnectedWatchDetection();autoWatchDetectAt=0;lifeToast("Checking your connected watch…")}catch(e){lifeToast("Could not enable automatic detection.")}
}
/* Local battery telemetry from the existing exact A2 automatic read. No
 * additional Bluetooth query or localStorage/health data change. */
const WATCH_BATTERY_MAX=4320,WATCH_BATTERY_GAP=2*60*60*1000,WATCH_BATTERY_STALE=45*60*1000;
let watchBatteryCache=null;
function watchBatteryHistory(){
 if(storageGet(KEY_LOGIN)!=="true"){watchBatteryCache=null;return null}
 const bridge=window.LifeExpAndroid;if(typeof bridge?.getWatchBatteryHistory!=="function"){watchBatteryCache=null;return null}
 try{
  const revision=bridge.getWatchBatteryHistoryRevision?.();
  if(Number.isSafeInteger(revision)&&watchBatteryCache?.bridge===bridge&&watchBatteryCache.revision===revision)return watchBatteryCache.data;
  const raw=bridge.getWatchBatteryHistory();
  if(typeof raw!=="string"||raw.length>768*1024){watchBatteryCache=null;return null}
  const data=JSON.parse(raw);
  if(!data||!["ready","storage-error","unavailable"].includes(data.status)||!Array.isArray(data.samples)||data.samples.length>WATCH_BATTERY_MAX){watchBatteryCache=null;return null}
  let last=null;const samples=[];
  for(const r of data.samples){
   if(!r||!Number.isSafeInteger(r.at)||r.at<=0||r.at>8640000000000000||!Number.isInteger(r.percent)||r.percent<0||r.percent>100||!Number.isSafeInteger(r.segment)||r.segment<1)return null;
   if(last&&(r.segment<last.segment||r.segment>last.segment+1||r.segment===last.segment&&(r.at<=last.at||r.at-last.at>WATCH_BATTERY_GAP)))return null;
   samples.push({at:r.at,percent:r.percent,segment:r.segment});last=r;
  }
  const result={status:data.status,samples};
  watchBatteryCache={bridge,revision,data:result};return result;
 }catch(e){watchBatteryCache=null;return null}
}
function watchBatteryDuration(ms,estimated=false){
 if(!Number.isFinite(ms)||ms<0)return "—";
 let mins=estimated?Math.round(ms/60000):Math.floor(ms/60000);
 if(estimated&&mins>=120)mins=Math.round(mins/60)*60;
 if(estimated&&mins<1&&ms>0)return "<1 min";
 const days=Math.floor(mins/1440),hours=Math.floor(mins%1440/60),minutes=mins%60;
 return [days?days+"d":"",hours?hours+"h":"",minutes?minutes+"m":""].filter(Boolean).join(" ")||"0 min";
}
function watchBatteryEstimate(data,link,now=Date.now()){
 const samples=data?.samples||[],last=samples.at(-1),base={last:null,rate:null,remaining:null,span:null,rise:null,count:0,drop:0,recent:[],reason:"Battery learning requires the updated Android APK."};
 if(!data)return base;
 if(!last)return {...base,reason:data.status==="storage-error"?"Battery history could not be verified. Reconnect or review the watch connection.":"No verified battery readings yet. Learning starts during automatic sync."};
 const current=samples.filter(r=>r.segment===last.segment),recent=current.slice(-8).reverse();
 let start=0,rise=null,lastDrop=null;
 for(let i=1;i<current.length;i++){
  const prev=current[i-1],r=current[i];
  if(r.at-prev.at>WATCH_BATTERY_GAP||r.at<=prev.at){start=i;rise=null;lastDrop=null;}
  else if(r.percent>prev.percent){start=i;rise=r;lastDrop=null;}
  else if(r.percent<prev.percent)lastDrop=r;
 }
 const first=current[start],span=last.at-first.at,count=current.length-start,drop=first.percent-last.percent;
 const common={...base,last,recent,span,rise,count,drop};
 if(data.status!=="ready")return {...common,reason:"Battery history storage is unavailable. No estimate."};
 if(!Number.isFinite(now)||now<last.at)return {...common,reason:"Device clock changed; waiting for new battery observations."};
 if(!link?.available||!link.active||link.state!=="connected")return {...common,reason:"Watch data link disconnected. Last recorded battery only."};
 if(now-last.at>WATCH_BATTERY_STALE)return {...common,reason:"Battery reading is stale. Waiting for a new automatic reading."};
 if(last.percent===0)return {...common,reason:"Watch reported 0%; no remaining estimate."};
 if(rise&&!lastDrop)return {...common,reason:"Observed battery increase (possible charging). Learning again after the increase."};
 if(lastDrop&&last.at-lastDrop.at>WATCH_BATTERY_GAP)return {...common,reason:"No recent measured battery decline. Estimate paused until usage is observed."};
 if(count<6||span<2*60*60*1000||drop<3||!lastDrop)return {...common,reason:(current.length<samples.length?"New observation period after a gap or clock change. ":"")+"Learning from usage: need at least 6 readings, 2 hours and a 3-point battery decrease without a long gap or increase."};
 const rate=drop/(span/3600000),remaining=last.percent/rate*3600000;
 if(!Number.isFinite(rate)||rate<=0||!Number.isFinite(remaining)||remaining<0)return {...common,reason:"Insufficient reliable observations for an estimate."};
 return {...common,rate,remaining,reason:"Rough time to 0% from observed average usage. Charge earlier; actual drain can change."};
}
function renderWatchBatteryStatus(link=watchPersistentState()){
 const model=watchBatteryEstimate(watchBatteryHistory(),link),value=model.remaining===null?"—":"≈ "+watchBatteryDuration(model.remaining,true);
 const at=model.last?new Date(model.last.at).toLocaleString("en-MY"):"",percent=model.last?model.last.percent+"%":"—";
 const timeNote=model.rise?"Since last observed increase: "+watchBatteryDuration(model.last.at-model.rise.at)+" (not a confirmed charge).":model.span===null?"No observed operating span.":"Observed span: "+watchBatteryDuration(model.span)+" (not exact time since charge).";
 const rate=model.rate===null?"Average drain: learning / unavailable":"Average drain: "+Number(model.rate.toPrecision(2))+" percentage points/hour";
 for(const [id,text] of Object.entries({watchBatteryRemaining:value,watchBatteryCurrent:percent,watchBatteryAt:at?"Last recorded · "+at:"No recorded battery reading",watchBatteryReason:model.reason,watchBatteryAverage:rate,watchBatterySpan:timeNote,watchBatteryCoverage:model.last?model.count+" observations · "+model.drop+" percentage-point decline in latest usable stretch.":"No observations yet.",watchBatteryHubValue:value,watchBatteryHubNote:percent+" · "+model.reason})){
  watchSetText(document.getElementById(id),text);
 }
 const host=document.getElementById("watchBatteryRecent");
 if(host)watchSetMarkup(host,model.recent.length?model.recent.map(r=>'<div class="watch-function-row"><span>'+lifeEscape(new Date(r.at).toLocaleString("en-MY"))+'</span><strong>'+r.percent+'%</strong></div>').join(""):'<p class="small">No recent verified battery observations.</p>');
}
function renderPersistentWatch(){
 const badge=document.getElementById("watchLinkState");if(!badge)return;
 const p=watchPersistentState(),d=connectedWatchDetection(),model=watchOperationalModel(p,autoWatchSyncStatus(),d);
 watchSetText(badge,p.available?persistentWatchLabel(p.state):"APK only");
 watchSetText(document.getElementById("watchConnectionLinkStatus"),p.available?"Data link: "+persistentWatchLabel(p.state)+(p.name?" · "+p.name:""):"Android APK required for direct Bluetooth.");
 watchSetData(badge,"tone",model.connected?"connected":p.active&&p.state!=="unknown"?"pending":"neutral");
 watchSetText(document.getElementById("watchConnectionRecovery"),model.recovery);
 watchSetText(document.getElementById("watchHubRecovery"),model.recovery);
 watchSetDisabled(document.getElementById("watchHubReadSteps"),typeof window.LifeExpAndroid?.openWearableDiagnostics!=="function");
 watchSetText(document.getElementById("watchLinkDevice"),p.name||"No active watch link");
 watchSetDisabled(document.getElementById("watchDiscoverDevices"),typeof window.LifeExpAndroid?.openWatchDeviceDiscovery!=="function");
 const connect=document.getElementById("watchLinkConnect");watchSetDisabled(connect,!p.available||!model.canChoose||p.active||p.state==="unknown"||d.state==="bluetooth-off");watchSetText(connect,p.state==="unavailable"?"Try again":p.active?"Automatic connection enabled":"Choose watch manually");
 watchSetDisabled(document.getElementById("watchLinkDisconnect"),!p.available||typeof window.LifeExpAndroid?.disconnectWatch!=="function"||(!p.active&&p.state!=="unavailable"&&!d.enabled&&!d.remembered));
 renderConnectedWatchDetection(p);
 renderWatchBatteryStatus(p);
 renderAutoWatchStatus();renderWatchVerificationSummary();
}
function openWatchDeviceDiscovery(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const bridge=window.LifeExpAndroid;
 if(typeof bridge?.openWatchDeviceDiscovery==="function")try{bridge.openWatchDeviceDiscovery();return}catch(e){}
 lifeToast("Bluetooth device discovery requires the updated Android APK.");
}
function keepWatchConnected(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 watchVerificationReset();autoWatchResetEvidence();
 const bridge=window.LifeExpAndroid;if(typeof bridge?.openWatchLinkPicker==="function")bridge.openWatchLinkPicker();
 else lifeToast("Keep connected requires the Android APK.");
}
async function disconnectPersistentWatch(){
 if(!await lifeConfirm("Disconnect and forget this watch? Automatic reconnection and sync stop. Saved readings and official watch pairing stay unchanged. Any pending unsaved readings are discarded.","Disconnect watch?"))return;
 autoWatchTick();
 try{window.LifeExpAndroid?.disconnectWatch?.()}catch(e){}
 autoWatchResetEvidence();watchVerificationReset();
 renderPersistentWatch();renderWatchCard();
}
function renderWatchCard(){
 const badge=document.getElementById("healthWatchStatus");if(!badge)return;
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.getWearableStatus==="function";
 let raw=null;
 if(available)try{raw=JSON.parse(bridge.getWearableStatus())}catch(e){}
 const m=watchCardModel(raw,available),link=watchPersistentState();
 const detection=connectedWatchDetection(),model=watchOperationalModel(link,autoWatchSyncStatus(),detection);
 if(link.available&&(link.active||link.state!=="off")){
  m.status=persistentWatchLabel(link.state);m.name=link.name||m.name;
  m.tone=model.connected?"connected":link.active&&link.state!=="unknown"?"pending":"neutral";
 }
 if(!link.active&&link.state==="off"&&detection.state==="detected"){m.status="Detected by Android";m.tone="pending"}
 m.hint=model.recovery+" "+model.sync;
 watchSetText(badge,m.status);watchSetData(badge,"tone",m.tone);
 watchSetText(document.getElementById("healthWatchName"),m.name);
 watchSetText(document.getElementById("healthWatchCheck"),m.check);
 watchSetText(document.getElementById("healthWatchTime"),m.time?m.time+" · this app session":"");
 watchSetText(document.getElementById("healthWatchHint"),m.hint);
 watchSetDisabled(document.getElementById("healthWatchInspect"),typeof bridge?.openWearableDiagnostics!=="function");
 renderPersistentWatch();
}
/* Read-only daily summary, independent from pending watch previews. */
function watchDayModel(diary,date,today){
 const dates=[...new Set([...diary.steps.map(r=>r.date),...diary.vitals.map(r=>r.date),...diary.sleep.map(r=>r.date),...diary.watchSports.map(r=>r.start.slice(0,10))])].filter(d=>d<=today).sort();
 const step=healthStepDaily(diary.steps,date),heart=healthVitalDaily(diary.vitals,"heart",date),oxygen=healthVitalDaily(diary.vitals,"oxygen",date),sleep=diary.sleep.find(r=>r.date===date),sports=diary.watchSports.filter(r=>r.start.slice(0,10)===date);
 const fmt=n=>n.toLocaleString("en-MY"),missing="Not recorded";
 const vital=(name,day,unit)=>({name,value:day.count?day.latest.value+unit:"—",detail:day.count?"Latest "+day.latest.time+" · "+day.count+" readings":missing,available:day.count>0});
 const rows=[
  {name:"Steps",value:step.count?fmt(step.total):"—",detail:step.count?step.count+" of 24 reported hours":missing,available:step.count>0},
  vital("Heart rate",heart," bpm"),vital("Blood oxygen",oxygen,"%"),
  {name:"Sleep",value:sleep?healthSleepDuration(sleep):"—",detail:sleep?"Reported asleep · excludes awake":missing,available:!!sleep},
  {name:"Watch workouts",value:sports.length?fmt(sports.length):"—",detail:sports.length?(sports.length===1?"Saved session":"Saved sessions"):missing,available:sports.length>0}
 ];
 return {date,rows,older:dates.filter(d=>d<date).pop()||"",newer:dates.find(d=>d>date)||"",count:rows.filter(r=>r.available).length};
}
/* A saved-date index is built from whole-field validated display data only.
 * Zero readings count as present, unavailable fields never create a day,
 * and manual food/workout entries are not watch history. */
const WATCH_DATE_TYPES=[["steps","Steps"],["heart","Heart rate"],["oxygen","Blood oxygen"],["sleep","Sleep"],["sports","Watch workouts"]];
let watchSavedDateCache=null;
function watchSavedDateIndex(view){
 if(watchSavedDateCache?.view===view)return watchSavedDateCache.rows;
 const days=new Map();
 function add(date,type){
  if(!lifeValidDate(date)||date>view.today)return;
  if(!days.has(date))days.set(date,new Set());
  days.get(date).add(type);
 }
 for(const r of view.records.steps)add(r.date,"steps");
 for(const r of view.records.vitals)if(r.metric==="heart"||r.metric==="oxygen")add(r.date,r.metric);
 for(const r of view.records.sleep)add(r.date,"sleep");
 for(const r of view.records.watchSports)add(r.start.slice(0,10),"sports");
 const rows=[...days.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([date,types])=>({date,types:WATCH_DATE_TYPES.filter(([key])=>types.has(key)).map(([,label])=>label)}));
 watchSavedDateCache={view,rows};return rows;
}
function watchSavedDateMatches(rows,query){
 const tokens=String(query||"").toLowerCase().trim().split(/\s+/).filter(Boolean);
 return rows.filter(r=>{
  const text=[r.date,plannerDateText(r.date),...r.types].join(" ").toLowerCase();
  return tokens.every(token=>text.includes(token));
 });
}
const WATCH_DATE_PAGE=25;
let watchSavedDateLimit=WATCH_DATE_PAGE;
function openWatchSavedDates(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 watchSavedDateLimit=WATCH_DATE_PAGE;
 const overlay=lifeOpenDialog("Browse saved watch dates",'<p class="small">Choose an existing local watch day. Search a date or metric, such as 01/2027 or heart. Missing readings are never treated as zero.</p><div class="life-dialog-field"><label for="watchSavedDateSearch">Search saved dates or metrics</label><input id="watchSavedDateSearch" type="search" maxlength="100" placeholder="e.g. 01/2027 steps" oninput="watchSavedDateFilter()"></div><p id="watchSavedDateNote" class="small" role="status"></p><div id="watchSavedDateList" class="watch-saved-dates"></div><button id="watchSavedDateMore" class="secondary full" type="button" onclick="watchSavedDateMore()">Show more dates</button>','<div class="life-dialog-actions"><button type="button" class="secondary" onclick="closeWatchSavedDates()">Close</button></div>');
 renderWatchSavedDates();
 const close=overlay?.querySelector(".life-dialog-close");if(close)close.onclick=closeWatchSavedDates;
 overlay?.addEventListener("click",e=>{if(e.target===overlay)document.getElementById("watchBrowseDates")?.focus()});
 overlay?.addEventListener("keydown",e=>{
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeWatchSavedDates();return}
  if(e.key!=="Tab")return;
  const controls=[...overlay.querySelectorAll("button:not([disabled]):not([hidden]),input:not([disabled])")];
  if(!controls.length)return;
  if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus()}
  else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus()}
 });
}
function watchSavedDateFilter(){watchSavedDateLimit=WATCH_DATE_PAGE;renderWatchSavedDates()}
function watchSavedDateMore(){
 const previous=watchSavedDateLimit;watchSavedDateLimit+=WATCH_DATE_PAGE;renderWatchSavedDates();
 document.getElementById("watchSavedDateList")?.querySelectorAll("[data-saved-watch-date]")[previous]?.focus();
}
function renderWatchSavedDates(){
 const host=document.getElementById("watchSavedDateList"),input=document.getElementById("watchSavedDateSearch");
 if(!host||!input||storageGet(KEY_LOGIN)!=="true")return;
 const view=watchPastDisplay(),all=watchSavedDateIndex(view),rows=watchSavedDateMatches(all,input.value),shown=rows.slice(0,watchSavedDateLimit);
 const unavailable=Object.values(view.fields).some(field=>!field.readable),overLimit=Object.values(view.fields).some(field=>field.status==="over-limit");
 const notice=(unavailable?" Some history is unavailable; affected fields are omitted.":overLimit?" Some history exceeds the portable backup limit.":"")+(watchFutureCount(view,view.today)?" "+watchFutureNote(view,view.today):"");
 watchSetText(document.getElementById("watchSavedDateNote"),(rows.length?shown.length+" of "+rows.length+" matching saved dates.":all.length?"No matching dates. Clear or change your search.":unavailable?"Saved dates cannot be fully established.":"No saved watch days yet.")+notice);
 watchSetMarkup(host,shown.map(row=>'<button type="button" class="watch-saved-date-row" data-saved-watch-date="'+lifeEscape(row.date)+'" onclick="chooseWatchSavedDate(this.dataset.savedWatchDate)" '+(row.date===healthDiaryDay?'aria-current="date"':'')+'><span><strong>'+lifeEscape(plannerDateText(row.date))+(row.date===view.today?' · Today':'')+'</strong><small>'+lifeEscape(row.types.join(" · "))+'</small></span><span class="watch-saved-date-count">'+row.types.length+'/5'+(row.date===healthDiaryDay?' · Selected':'')+'</span></button>').join(""));
 const more=document.getElementById("watchSavedDateMore");
 if(more){more.hidden=shown.length>=rows.length;watchSetDisabled(more,more.hidden)}
}
function closeWatchSavedDates(){
 lifeCloseDialog(null);
 document.getElementById("watchBrowseDates")?.focus();
}
function chooseWatchSavedDate(date){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeValidDate(date)||date>lifeDateToday())return;
 // A read-only dialog can outlive a sync, deletion or import. The day must
 // still exist in the current validated projection before navigation.
 const view=watchPastDisplay();
 if(!watchSavedDateIndex(view).some(row=>row.date===date)){renderWatchSavedDates();document.getElementById("watchSavedDateSearch")?.focus();return lifeToast("That saved day is no longer available. Choose another date.")}
 closeWatchSavedDates();selectSavedWatchDay(date);
}
function selectSavedWatchDay(date){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeValidDate(date)||date>lifeDateToday())return;
 healthSelectDay(date);
}
/* Local wall-clock minutes are used for a six-hour displayed window,
 * including the previous date when midnight is crossed. No sampling or
 * request cadence changes; bounds apply only to the compact hub charts. */
function watchRecentMinute(date,time){
 return Date.parse(date+"T00:00:00Z")/60000+Number(time.slice(0,2))*60+Number(time.slice(3,5));
}
function watchRecentStamp(minute){
 const iso=new Date(minute*60000).toISOString();
 return {date:iso.slice(0,10),time:iso.slice(11,16),label:iso.slice(0,10).split("-").reverse().join("/")+" "+iso.slice(11,16)};
}
function watchRecentWindow(now=new Date()){
 const end=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate(),now.getHours(),now.getMinutes())/60000,start=end-360;
 return {start,end,endSecond:end+now.getSeconds()/60,from:watchRecentStamp(start),to:watchRecentStamp(end)};
}
/* A display-only clock projection. Validated raw history stays untouched for
 * backups and storage recovery. Reuse it until a saved slot becomes current,
 * or the local wall clock moves backward. */
let watchPastCache=null;
function watchRecordSecond(field,r){
 const date=field==="watchSports"?r.start.slice(0,10):r.date;
 const time=field==="steps"?String(r.hour).padStart(2,"0")+":00":field==="vitals"?r.time:field==="watchSports"?r.start.slice(11,16):"00:00";
 return watchRecentMinute(date,time)*60+(field==="watchSports"?Number(r.start.slice(17,19)):0);
}
function watchRecordPast(field,r,window){
 return watchRecordSecond(field,r)<=Math.round(window.endSecond*60);
}
function watchPastDisplay(view=watchDisplaySnapshot(),now=new Date()){
 const window=watchRecentWindow(now),cutoff=window.end*60+now.getSeconds();
 if(watchPastCache?.view===view&&cutoff>=watchPastCache.cutoff&&cutoff<watchPastCache.next)return watchPastCache.projection;
 const records={},omitted={};let next=Infinity;
 for(const field of ["steps","vitals","sleep","watchSports"]){
  const source=view.records[field],past=[];
  for(const r of source){
   const date=field==="watchSports"?r.start.slice(0,10):r.date;
   if(date<window.to.date){past.push(r);continue}
   const at=watchRecordSecond(field,r);
   if(at<=cutoff){past.push(r);continue}
   next=Math.min(next,at);
   const id=field==="vitals"?r.metric:field==="watchSports"?"sports":field;
   omitted[date]??={};omitted[date][id]=(omitted[date][id]||0)+1;
  }
  records[field]=past.length===source.length?source:past;
 }
 const projection={...view,records,omitted};
 // Do not churn identity if a clock correction did not change any rows.
 if(watchPastCache?.view===view&&Object.keys(records).every(k=>records[k].length===watchPastCache.projection.records[k].length)){
  watchPastCache={view,cutoff,next,projection:watchPastCache.projection};return watchPastCache.projection;
 }
 watchPastCache={view,cutoff,next,projection};return projection;
}
function watchPastViewChanged(previous,current){
 return !!previous&&(previous.raw!==current.raw||previous.today!==current.today||
  Object.keys(current.records).some(k=>previous.fields[k]?.status!==current.fields[k]?.status||previous.records[k]?.length!==current.records[k]?.length));
}
function watchFutureCount(view,date,metric){
 const omitted=view.omitted?.[date]||{};
 return metric?omitted[metric]||0:Object.values(omitted).reduce((n,count)=>n+count,0);
}
function watchFutureNote(view,date,metric){
 const count=watchFutureCount(view,date,metric);
 return count?count+" future-time "+(count===1?"record":"records")+" omitted; kept in backup.":"";
}
function watchAppendFuture(text,view,date,metric){return [text,watchFutureNote(view,date,metric)].filter(Boolean).join(" · ")}
function watchRecentVitalPlot(rows,metric,window){
 const samples=rows.filter(r=>r.metric===metric).map(r=>({minute:watchRecentMinute(r.date,r.time),value:r.value})).filter(r=>r.minute>=window.start&&r.minute<=window.end).sort((a,b)=>a.minute-b.minute);
 if(!samples.length)return {points:[],segments:[],min:null,max:null};
 const min=Math.min(...samples.map(r=>r.value)),max=Math.max(...samples.map(r=>r.value)),low=min===max?min-1:min,high=min===max?max+1:max;
 const points=samples.map(p=>({...p,x:8+284*(p.minute-window.start)/360,y:8+80*(high-p.value)/(high-low)})),segments=[];
 for(const p of points){const last=segments.at(-1);if(!last||p.minute-last.at(-1).minute>10)segments.push([p]);else last.push(p)}
 return {points,segments,min,max};
}
function watchRecentStepHours(rows,window){
 // Each saved value represents an hour bucket. Include only hour starts
 // inside the interval (excluding its end); a started current hour may
 // still be partial. Don't assign the earlier partial hour to this window.
 const byStart=new Map(rows.map(r=>[watchRecentMinute(r.date,String(r.hour).padStart(2,"0")+":00"),r.steps]));
 const hours=[];for(let minute=Math.ceil(window.start/60)*60;minute<window.end;minute+=60)hours.push({minute,time:watchRecentStamp(minute).time,steps:byStart.has(minute)?byStart.get(minute):null});
 const reported=hours.filter(r=>r.steps!==null).length;
 return {hours,reported,max:Math.max(1,...hours.filter(r=>r.steps!==null).map(r=>r.steps))};
}
/* Recency is based on the real saved measurement slot, not the fetch
 * observedAt time, current connection, or successful transport status.
 * "In latest 6h" refers only to the user's display window, not health. */
function watchFreshnessModel(view,window){
 const {records,fields}=view;
 const unavailable=(title)=>({title,value:"History unavailable",note:"Saved values need review",tone:"unknown"});
 const absent=(title,future=false)=>({title,value:"No saved past record",note:future?"Future-time records excluded":"No comparable saved record",tone:"unknown"});
 const out={};
 for(const [id,field,title] of [["steps","steps","Latest reported hour"],["heart","vitals","Latest saved sample"],["oxygen","vitals","Latest saved sample"],["sleep","sleep","Latest saved night"],["sports","watchSports","Latest saved session start"]]){
  if(!fields[field].readable){out[id]=unavailable(title);continue}
  let latest=null,future=false,count=0;
  for(const r of records[field]){
   if(field==="vitals"&&r.metric!==id)continue;
   const time=id==="steps"?String(r.hour).padStart(2,"0")+":00":id==="sports"?r.start.slice(11,16):id==="sleep"?"00:00":r.time;
   const date=id==="sports"?r.start.slice(0,10):r.date;
   const minute=watchRecentMinute(date,time),exact=id==="sports"?minute+Number(r.start.slice(17,19))/60:minute;
   if(exact>(id==="sports"?window.endSecond:window.end)){future=true;continue}
   if(id==="steps"?minute>=window.start&&minute<window.end:minute>=window.start)count++;
   if(!latest||exact>latest.exact)latest={minute,exact,date,time,seconds:id==="sports"?r.start.slice(17,19):""};
  }
  if(!latest){out[id]=absent(title,future);continue}
  if(id==="sleep")out[id]={title,value:latest.date.split("-").reverse().join("/"),note:"Saved night · recording time not stored",tone:"dated"};
  else if(id==="sports")out[id]={title,value:watchRecentStamp(latest.minute).label+":"+latest.seconds,note:"Session start · not live sync",tone:"dated"};
  else{
   const currentBoundary=id==="steps"&&latest.minute===window.end,inWindow=latest.minute>=window.start&&!currentBoundary,kind=id==="steps"?(count===1?"reported hour":"reported hours"):(count===1?"saved sample":"saved samples"),partial=id==="steps"&&Math.floor(window.end/60)===Math.floor(latest.minute/60);
   out[id]={title,value:watchRecentStamp(latest.minute).label,note:(currentBoundary?"Current hour just started":inWindow?"In latest 6h":"Outside latest 6h")+" · "+count+" "+kind+" in window"+(partial?" · current hour may be partial":""),tone:currentBoundary?"dated":inWindow?"recent":"older"};
  }
 }
 return out;
}
function watchFreshnessMarkup(item){
 return '<span class="watch-source-status" data-freshness-tone="'+item.tone+'"><small>'+lifeEscape(item.title)+' · all saved days</small><b>'+lifeEscape(item.value)+'</b><small>'+lifeEscape(item.note)+'</small></span>';
}
let watchFreshnessRenderedMinute=null;
function renderWatchFreshnessDetails(items,window){
 document.querySelectorAll?.("[data-watch-detail-freshness]").forEach(el=>{const item=items[el.dataset.watchDetailFreshness];if(item)watchSetMarkup(el,watchFreshnessMarkup(item))});
 watchFreshnessRenderedMinute=window.end;
}
/* A compact selected-day overview from the same strict saved projection.
 * Rings represent daily reported hourly coverage, never fitness goals.
 * Recent charts are independently labeled current local six-hour windows. */
function watchOverviewModel(view,date,now=new Date()){
 const past=watchPastDisplay(view,now),valid=lifeValidDate(date)&&date<=view.today,all=past.records,fields=view.fields,model=watchDayModel(all,date,view.today);
 const rows=Object.fromEntries(["steps","heart","oxygen","sleep","sports"].map((id,i)=>[id,{...model.rows[i],field:fields[{steps:"steps",heart:"vitals",oxygen:"vitals",sleep:"sleep",sports:"watchSports"}[id]]}]));
 const steps=valid&&fields.steps.readable?all.steps.filter(r=>r.date===date):[];
 const vitals=valid&&fields.vitals.readable?all.vitals.filter(r=>r.date===date):[];
 const sleep=valid&&fields.sleep.readable?all.sleep.find(r=>r.date===date):null;
 const sessions=valid&&fields.watchSports.readable?all.watchSports.filter(r=>r.start.slice(0,10)===date):[];
 const coverage=[{id:"steps",name:"Step hours",field:fields.steps,count:steps.length},{id:"heart",name:"Heart hours",field:fields.vitals,count:new Set(vitals.filter(r=>r.metric==="heart").map(r=>r.time.slice(0,2))).size},{id:"oxygen",name:"Oxygen hours",field:fields.vitals,count:new Set(vitals.filter(r=>r.metric==="oxygen").map(r=>r.time.slice(0,2))).size}].map(r=>({...r,label:!valid?"—":!r.field.readable?"Unavailable":r.count?r.count+"/24":"Not recorded"}));
 const total=(key,format)=>{
  const reported=sessions.filter(r=>r[key]!==null);
  const note=!valid?"Choose a saved day":!fields.watchSports.readable?"History unavailable":reported.length?reported.length+"/"+sessions.length+" sessions reported":"Not recorded";
  return {value:reported.length?format(reported.reduce((n,r)=>n+r[key],0)):"—",note};
 };
 const window=watchRecentWindow(now),recentVital=valid&&fields.vitals.readable?all.vitals:[],recentSteps=valid&&fields.steps.readable?all.steps:[];
 const plots=Object.fromEntries(["heart","oxygen"].map(id=>[id,watchRecentVitalPlot(recentVital,id,window)]));
 const detail=id=>!valid?"Choose today or a saved date.":!rows[id].field.readable?watchDisplayNotice(rows[id].field):watchAppendFuture(watchDisplayAppend(rows[id].detail,rows[id].field),past,date,id);
 for(const id of Object.keys(rows)){rows[id].detail=detail(id);if(!valid||!rows[id].field.readable)rows[id].value="—"}
 return {rows,coverage,plots,hours:watchRecentStepHours(recentSteps,window),window,freshness:watchFreshnessModel(view,window),valid,selectedDate:date,sleep:sleep?watchSleepStageModel(sleep):null,distance:total("distanceMeters",n=>(n/1000).toFixed(2)+" km"),energy:total("kcal",n=>n.toLocaleString("en-MY")+" kcal")};
}
function watchOverviewStepChart(hours,window,available=true){
 const label='<div class="watch-step-chart-title"><strong>Steps · latest 6h</strong><small>'+(available?hours.reported+"/"+hours.hours.length+' hours reported':'Coverage unavailable')+'</small></div><small class="watch-recent-range">'+lifeEscape(window.from.label+" – "+window.to.label)+'</small>';
 if(!available)return '<div class="watch-overview-step-chart">'+label+'<small>Recent step history unavailable.</small></div>';
 if(!hours.reported)return '<div class="watch-overview-step-chart">'+label+'<small>No saved step readings within this window.</small></div>';
 const peak=Math.max(...hours.hours.filter(r=>r.steps!==null).map(r=>r.steps));
 const bars=hours.hours.map(({steps},i)=>{
  const x=12+i*46;
  if(steps===null)return '<line class="watch-step-missing" x1="'+x+'" x2="'+(x+24)+'" y1="59" y2="59"/>';
  if(steps===0)return '<circle class="watch-step-zero" cx="'+(x+12)+'" cy="59" r="2.4"/>';
  const h=Math.max(1,53*steps/hours.max);
  return '<rect class="watch-step-reported" x="'+x+'" y="'+(60-h).toFixed(2)+'" width="24" height="'+h.toFixed(2)+'" rx="2.5"/>';
 }).join("");
 return '<div class="watch-overview-step-chart">'+label+'<svg viewBox="0 0 288 65" role="img" aria-label="'+hours.reported+' reported hours of '+hours.hours.length+' in the latest 6 hours; maximum reported hour '+peak+' steps; dashes are missing, dots are reported zero.">'+bars+'</svg><div class="watch-step-chart-times" aria-hidden="true">'+hours.hours.map(r=>'<span>'+r.time+'</span>').join("")+'</div><small>Peak '+peak.toLocaleString("en-MY")+' steps · actual hourly values. Dash: missing; dot: reported zero. Current hour may be partial.</small></div>';
}
function watchOverviewMarkup(m){
 const val=v=>lifeEscape(v),rings=m.coverage.map((r,i)=>{
  const radius=[47,36,25][i],shape=' cx="56" cy="56" r="'+radius+'" pathLength="24"';
  return '<circle class="watch-ring-track"'+shape+'/>'+(r.count?'<circle class="watch-ring-fill ring-'+r.id+'"'+shape+' stroke-dasharray="'+r.count+' 24" transform="rotate(-90 56 56)"/>':'');
 }).join("");
 const legend=m.coverage.map(r=>'<span><i class="ring-'+r.id+'" aria-hidden="true"></i><span class="watch-ring-legend-copy">'+val(r.name)+'<b>'+val(r.label)+'</b></span></span>').join("");
 const metric=(label,item)=>'<span class="watch-overview-workout-total"><small>'+label+'</small><b>'+val(item.value)+'</b><small>'+val(item.note)+'</small></span>';
 const hero='<div class="watch-day-metric watch-activity-overview"><div class="watch-overview-activity-main"><div class="watch-overview-activity-copy"><span class="watch-overview-label">SELECTED DAY / STEPS</span><strong>'+val(m.rows.steps.value)+'</strong><small>'+val(m.rows.steps.detail)+'</small>'+metric("Workout distance",m.distance)+metric("Workout energy",m.energy)+'</div><div class="watch-overview-rings"><svg viewBox="0 0 112 112" aria-hidden="true">'+rings+'</svg><small>Reported hours</small><div class="watch-ring-legend">'+legend+'</div></div></div>'+(m.valid?watchOverviewStepChart(m.hours,m.window,m.rows.steps.field.readable):'')+watchFreshnessMarkup(m.freshness.steps)+'<small>Rings and totals refer to the selected day, not goals. Charts use the current local 6-hour window. Workout values are saved session totals only.</small><button class="secondary full" type="button" data-overview-detail="steps" onclick="openWatchOverviewDetail(this.dataset.overviewDetail)">Hourly steps ›</button></div>';
 const points=id=>{
  const p=m.plots[id];if(!m.valid)return "";
  const title='<small class="watch-recent-caption">Latest 6h · '+(m.rows[id].field.readable?p.points.length+' saved':'unavailable')+'</small>';
  if(!p.points.length)return '<span class="watch-overview-mini">'+title+'<small>'+(!m.rows[id].field.readable?"History unavailable":"No recent samples")+'</small></span>';
  return '<span class="watch-overview-mini watch-overview-mini-'+id+'">'+title+'<svg viewBox="0 0 300 96" role="img" aria-label="'+val("Current local window "+m.window.from.label+" to "+m.window.to.label+", "+p.points.length+" actual readings")+'"><g class="watch-vital-grid"><line x1="8" x2="292" y1="48" y2="48"/></g>'+watchVitalLineMarkup(p)+'</svg><small>'+val(p.min+healthVitalUnit(id)+" – "+p.max+healthVitalUnit(id))+'</small></span>';
 };
 const sleep=m.sleep&&m.sleep.total>0?'<span class="watch-overview-sleep" aria-hidden="true">'+m.sleep.stages.filter(r=>r.minutes>0).map(r=>'<i class="stage-'+r.key+'" style="flex-grow:'+r.minutes+'"></i>').join("")+'</span>':"";
 const card=(id,chart="")=>'<button class="watch-day-metric watch-overview-card" type="button" data-overview-detail="'+id+'" onclick="openWatchOverviewDetail(this.dataset.overviewDetail)"><span>'+val(m.rows[id].name)+' <b aria-hidden="true">›</b></span><strong>'+val(m.rows[id].value)+'</strong><small>'+val(m.rows[id].detail)+'</small>'+((id==="heart"||id==="oxygen")?'<small class="watch-recent-selected">Selected-day reading above</small>':'')+chart+(id==="sleep"&&m.sleep?'<small>Selected-night stage totals</small>':'')+watchFreshnessMarkup(m.freshness[id])+'</button>';
 const stress='<button class="watch-day-metric watch-overview-card watch-overview-stress" type="button" data-overview-detail="stress" onclick="openWatchOverviewDetail(this.dataset.overviewDetail)"><span>Stress <b aria-hidden="true">›</b></span><strong>—</strong><small>Not verified · development tests only</small></button>';
 return hero+card("sleep",sleep)+card("heart",points("heart"))+card("oxygen",points("oxygen"))+stress+card("sports");
}
function syncWatchDevelopmentDisclosure(){
 const disclosure=document.getElementById("watchDevelopmentDisclosure"),summary=document.getElementById("watchDevelopmentSummary");
 if(!disclosure||!summary)return;
 summary.setAttribute("aria-expanded",String(disclosure.open));
 // Native details excludes collapsed content from keyboard traversal. If
 // code closes it with a focused descendant, return focus to its summary.
 if(!disclosure.open&&document.getElementById("watchDevelopmentBody")?.contains(document.activeElement))summary.focus();
}
function openWatchDevelopment(){
 if(storageGet(KEY_LOGIN)!=="true"||healthTab!=="watch")return;
 const disclosure=document.getElementById("watchDevelopmentDisclosure"),summary=document.getElementById("watchDevelopmentSummary");
 if(!disclosure||!summary)return;
 disclosure.open=true;syncWatchDevelopmentDisclosure();
 summary.focus({preventScroll:true});summary.scrollIntoView({block:"start",behavior:"auto"});
}
function openWatchOverviewDetail(id){
 if(storageGet(KEY_LOGIN)!=="true"||healthTab!=="watch"||!lifeFeatureEnabled("watch"))return;
 if(id==="stress"||id==="development")return openWatchDevelopment();
 if(!Object.hasOwn(WATCH_DETAIL_ROUTES,id))return;
 showScreen(WATCH_DETAIL_ROUTES[id]);
}
function returnToWatchHub(){
 if(storageGet(KEY_LOGIN)!=="true"||!watchIsDetailScreen(activeScreenId))return;
 setHealthTab("watch");
 if(history.state?.watchReturnHub===true&&history.length>1){history.back();return}
 showScreen("healthScreen");document.getElementById("watchFunctionsHeading")?.focus({preventScroll:true});
}
function watchMetricSavedDates(view,metric,date){
 const label=WATCH_DATE_TYPES.find(([id])=>id===metric)?.[1],field=view.fields[{steps:"steps",heart:"vitals",oxygen:"vitals",sleep:"sleep",sports:"watchSports"}[metric]];
 if(!label||!field?.readable)return {readable:false,dates:[],older:"",newer:"",selected:false,note:"Saved dates unavailable for this metric."};
 const dates=watchSavedDateIndex(view).filter(r=>r.types.includes(label)).map(r=>r.date),selected=dates.includes(date);
 const note=date>view.today?"Choose today or any past date.":!dates.length?"No recorded dates yet. You can choose any past date.":selected?dates.length+" recorded "+(dates.length===1?"date":"dates")+" · this date has saved readings": "No saved readings for this date · use arrows for recorded dates";
 return {readable:true,dates,older:dates.find(d=>d<date)||"",newer:dates.filter(d=>d>date).at(-1)||"",selected,note};
}
function chooseWatchMetricSavedDate(button){
 if(storageGet(KEY_LOGIN)!=="true"||!watchIsDetailScreen(activeScreenId))return;
 const {watchDateMetric:metric,watchDateDirection:direction,watchDateTarget:date}=button.dataset;
 if(WATCH_DETAIL_ROUTES[metric]!==activeScreenId||!["older","newer"].includes(direction))return;
 const current=watchMetricSavedDates(watchPastDisplay(),metric,healthDiaryDay);
 if(!date||date!==current[direction]){renderWatchDetailDates();return lifeToast("Recorded dates changed. Choose again.")}
 healthSelectDay(date);
 if(button.disabled)document.querySelector('[data-watch-detail-date-input="'+metric+'"]')?.focus({preventScroll:true});
}
function chooseWatchMetricCalendarDate(input){
 if(storageGet(KEY_LOGIN)!=="true"||WATCH_DETAIL_ROUTES[input.dataset.watchDetailDateInput]!==activeScreenId)return;
 const date=input.dataset.lifeDateValue??input.value;
 if(!lifeValidDate(date)||date>lifeDateToday()){renderWatchDetailDates();return lifeToast("Choose today or any past date.")}
 healthSelectDay(date);
}
function renderWatchDetailDates(view=watchPastDisplay()){
 const date=healthDiaryDay;
 const models=Object.fromEntries(WATCH_DATE_TYPES.map(([id])=>[id,watchMetricSavedDates(view,id,date)]));
 document.querySelectorAll("[data-watch-detail-date-input]").forEach(input=>{
  if(input.dataset.lifeDateReady==="true"){input.dataset.lifeDateValue=date;input.value=date.split("-").reverse().join("/")}else input.value=date;
 });
 document.querySelectorAll("[data-watch-date-direction]").forEach(button=>{
  const model=models[button.dataset.watchDateMetric],direction=button.dataset.watchDateDirection,target=model?.[direction]||"";
  watchSetData(button,"watchDateTarget",target);watchSetDisabled(button,!target);
  button.title=target?plannerDateText(target):model?.readable?"No "+(direction==="older"?"earlier":"later")+" recorded date":"History unavailable";
 });
 document.querySelectorAll("[data-watch-detail-date-note]").forEach(el=>watchSetText(el,watchAppendFuture(models[el.dataset.watchDetailDateNote]?.note||"",view,date,el.dataset.watchDetailDateNote)));
 document.querySelectorAll("[data-watch-detail-future]").forEach(el=>el.classList.toggle("hidden",date<=view.today));
}
let watchRecentRenderedMinute=null;
function refreshWatchRecentCharts(){
 if(typeof activeScreenId==="undefined"||healthTab!=="watch"||!lifeCanRefreshLocalCalendar())return;
 const window=watchRecentWindow();
 if(activeScreenId==="healthScreen"&&watchRecentRenderedMinute!==window.end)renderWatchDaySummary();
 else if(watchIsDetailScreen(activeScreenId)&&watchFreshnessRenderedMinute!==window.end)renderWatchFreshnessDetails(watchFreshnessModel(watchDisplaySnapshot(),window),window);
}
function renderWatchDaySummary(raw=watchDisplaySnapshot(),now=new Date()){
 const host=document.getElementById("watchDayMetrics");if(!host)return;
 const view=watchPastDisplay(raw,now),today=view.today,model=watchDayModel(view.records,healthDiaryDay,today),fields=[view.fields.steps,view.fields.vitals,view.fields.vitals,view.fields.sleep,view.fields.watchSports];
 const unavailable=fields.filter(r=>!r.readable).length;
 watchSetText(document.getElementById("watchDayDate"),plannerDateText(healthDiaryDay));
 const overview=watchOverviewModel(raw,healthDiaryDay,now),focused=document.activeElement,detailId=host.contains?.(focused)?focused?.dataset?.overviewDetail:null;
 watchSetMarkup(host,watchOverviewMarkup(overview));watchRecentRenderedMinute=overview.window.end;renderWatchFreshnessDetails(overview.freshness,overview.window);
 if(detailId&&focused&&!focused.isConnected)host.querySelector?.('[data-overview-detail="'+detailId+'"]')?.focus({preventScroll:true});
 watchSetText(document.getElementById("watchDayCoverage"),watchAppendFuture(healthDiaryDay>today?"Watch history is only available for today or past dates. Choose a saved date.":unavailable?model.count+" verified data types for this day · "+unavailable+" unavailable. Review Watch storage.":model.count?model.count+" of 5 data types saved for this day." :"No saved watch readings for this day.",view,healthDiaryDay));
 for(const [id,date] of [["watchDayOlder",model.older],["watchDayNewer",model.newer]]){
  const b=document.getElementById(id);b.dataset.day=date;b.disabled=!date;b.title=date?plannerDateText(date):"No verified saved day";
 }
 document.getElementById("watchDayToday").disabled=healthDiaryDay===today&&healthFollowToday;
 const exportButton=document.getElementById("watchDayCsvExport");if(exportButton)exportButton.disabled=healthDiaryDay>today||!model.count;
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
  // Preview readers validate the complete snapshot before returning records.
  const dates=(previews[id]?.records||[]).map(r=>id==="sports"?r.start.slice(0,10):r.date).sort();
  const pending=dates.length,pendingSelected=dates.filter(d=>d===date).length,pendingOther=pending-pendingSelected;
  const first=dates[0]||null,last=dates[dates.length-1]||null,days=new Set(dates).size;
  const dateRange=first===last?first:first+" to "+last;
  const pendingDetail=pending?unit[0].toUpperCase()+unit.slice(1)+": "+pendingSelected+" selected day · "+pendingOther+" other dates · "+days+" "+(days===1?"date":"dates")+" ("+dateRange+")":"";
  const savedDetail=saved?saved+" "+savedUnit:"No records for selected day";
  const pendingStatus=pendingSelected?"Ready to review":"Other dates pending";
  return {id,name,pending,pendingSelected,pendingOther,first,last,days,saved,pendingDetail,pendingStatus,status:pending?pendingStatus:saved?"Saved for selected day":"No saved data",detail:[pendingDetail,savedDetail].filter(Boolean).join(" · ")};
 });
}
function renderWatchReviewQueue(view=watchPastDisplay()){
 const host=document.getElementById("watchReviewQueue");if(!host)return;
 const previews={steps:healthStepPreview(),heart:healthVitalPreview("heart"),oxygen:healthVitalPreview("oxygen"),sleep:healthSleepPreview(),sports:healthSportsPreview()};
 const types={steps:"steps",heart:"vitals",oxygen:"vitals",sleep:"sleep",sports:"watchSports"};
 const rows=watchReviewModel(view.records,healthDiaryDay,previews).map(r=>{const field=view.fields[types[r.id]];return field.readable?{...r,detail:watchAppendFuture(watchDisplayAppend(r.detail,field),view,healthDiaryDay,r.id)}:{...r,saved:null,status:r.pending?r.pendingStatus:"History unavailable",detail:[r.pendingDetail,watchDisplayNotice(field)].filter(Boolean).join(" · ")};});
 const count=rows.filter(r=>r.pending>0).length,selected=rows.filter(r=>r.pendingSelected>0).length,other=rows.filter(r=>r.pendingOther>0).length;
 const summary=document.getElementById("watchReviewSummary"),message=count?count+" data types pending · "+selected+" types for "+healthDiaryDay+" · "+other+" types for other dates":"Watch history for "+healthDiaryDay+" · no new previews";
 if(summary.textContent!==message)summary.textContent=message;
 watchSetMarkup(host,rows.map(r=>'<div class="watch-function-row watch-review-row"><div><strong>'+lifeEscape(r.name)+'</strong><small>'+lifeEscape(r.detail)+'</small><span class="health-watch-status" data-tone="'+(r.pending?"pending":r.saved?"connected":"neutral")+'">'+lifeEscape(r.status)+'</span></div>'+
  (r.pending?'<button class="primary" type="button" data-watch-review="'+r.id+'" onclick="openWatchReview(this.dataset.watchReview)" aria-label="Review '+lifeEscape(r.name)+' preview">Review</button>':'')+'</div>').join(""));
}
function openWatchReview(id){
 if(storageGet(KEY_LOGIN)!=="true")return;
 if(id==="steps")return reviewHealthSteps();
 if(id==="heart"||id==="oxygen")return reviewHealthVitals(id);
 if(id==="sleep"||id==="sports"){
  const preview=id==="sleep"?healthSleepPreview():healthSportsPreview();
  if(!preview)return lifeToast("No preview to review. Run the matching watch test first.");
  openWatchOverviewDetail(id);
  const host=document.getElementById(id==="sleep"?"watchSleepHistory":"watchSportsHistory");
  const button=host?.querySelector(id==="sleep"?"[data-sleep-date]":"[data-sports-key][onclick^=review]");
  if(!button)return lifeToast("No preview to review.");
  button.focus({preventScroll:true});button.scrollIntoView({block:"center",behavior:"auto"});
 }
}
/* Manual 44 FA compatibility preview; never a diary record or auto-sync
 * type. Native summaries are validated again before display, and no values
 * are copied to shareable reports or retained in local storage. */
const WATCH_STRESS_IDS=["mood","stress","fatigue"],WATCH_STRESS_LABELS={mood:"Watch-estimated mood",stress:"Stress score",fatigue:"Fatigue score"},WATCH_MOOD_LABELS=["Negative","Peaceful","Positive"];
function watchStressPreview(){
 if(storageGet(KEY_LOGIN)!=="true")return null;
 try{
  const raw=window.LifeExpAndroid?.getStressHistoryPreview?.();if(typeof raw!=="string"||!raw||raw.length>200000)return null;
  const p=JSON.parse(raw),today=lifeDateToday(),clockWindow=watchRecentWindow(),bounded=n=>Number.isSafeInteger(n)&&n>=0&&n<=49152;
  if(!p||![5,10].includes(p.interval)||!["checked","partial"].includes(p.quality)||!Array.isArray(p.metrics)||p.metrics.length!==3)return null;
  const metrics=[];
  for(const id of WATCH_STRESS_IDS){
   const m=p.metrics.find(r=>r?.id===id),numeric=id!=="mood",value=n=>Number.isInteger(n)&&(numeric?n>=1&&n<=100:n>=0&&n<=2);
   if(!m||!["count","missing","invalid","duplicate","conflict","future","old"].every(k=>bounded(m[k]))||!Array.isArray(m.days)||m.days.length>92)return null;
   if(p.quality==="checked"&&(m.invalid||m.conflict||m.future||m.old))return null;
   const dates=new Set(),days=[];
   for(const day of m.days){
    if(!day||!lifeValidDate(day.date)||day.date>today||dates.has(day.date)||!Number.isInteger(day.count)||day.count<1||day.count>1440/p.interval)return null;
    dates.add(day.date);
    if(numeric){if(![day.min,day.max,day.mean].every(value)||day.min>day.mean||day.mean>day.max)return null}
    else if(!["negative","peaceful","positive"].every(k=>bounded(day[k]))||day.negative+day.peaceful+day.positive!==day.count)return null;
    days.push(day);
   }
   days.sort((a,b)=>a.date.localeCompare(b.date));
   if(days.reduce((n,d)=>n+d.count,0)!==m.count)return null;
   if(m.count===0){if(m.latest!==null)return null}
   else{
    const last=m.latest,day=days.at(-1);
    if(!last||last.date!==day.date||typeof last.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(last.time)||Number(last.time.slice(3))%p.interval!==0||watchRecentMinute(last.date,last.time)>clockWindow.end||!value(last.value))return null;
    if(numeric?(last.value<day.min||last.value>day.max):day[["negative","peaceful","positive"][last.value]]===0)return null;
   }
   metrics.push({...m,days});
  }
  return metrics.some(m=>m.count)?{interval:p.interval,quality:p.quality,metrics}:null;
 }catch(e){return null;}
}
function renderStressHistoryPreviewStatus(){
 const button=document.getElementById("watchStressCompare"),status=document.getElementById("watchStressPreviewStatus");if(!button||!status)return;
 const preview=watchStressPreview();
 watchSetDisabled(button,!preview);
 watchSetText(status,preview?preview.metrics.map(m=>WATCH_STRESS_LABELS[m.id]+": "+m.count).join(" · ")+" provisional samples":typeof window.LifeExpAndroid?.getStressHistoryPreview==="function"?"Run the Stress history test, then compare checksum-verified preview values here.":"Private stress history preview requires the updated Android APK.");
}
function openStressHistoryPreview(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const p=watchStressPreview();if(!p)return lifeToast("No valid private stress history preview. Run the Stress history test first.");
 const rows=p.metrics.map(m=>{
  const mood=m.id==="mood",latest=m.latest?lifeEscape(m.latest.date+" "+m.latest.time+" · "+(mood?WATCH_MOOD_LABELS[m.latest.value]:m.latest.value)):"No valid sample";
  const days=m.days.slice().reverse().map(d=>'<div class="watch-function-row"><div><strong>'+lifeEscape(d.date)+'</strong><small>'+lifeEscape(d.count+" valid "+(d.count===1?"sample":"samples")+" · "+(mood?"Negative "+d.negative+" · Peaceful "+d.peaceful+" · Positive "+d.positive:"Min "+d.min+" · Max "+d.max+" · Mean "+d.mean))+'</small></div></div>').join("");
  return '<div class="watch-verify-row"><strong>'+lifeEscape(WATCH_STRESS_LABELS[m.id])+'</strong><p class="small">Latest · '+latest+'</p><p class="small">'+lifeEscape(m.count+" valid · "+m.missing+" missing · "+m.invalid+" invalid · "+m.duplicate+" repeated · "+m.conflict+" conflicting · "+m.future+" future omitted · "+m.old+" older omitted")+'</p>'+(days?'<details><summary class="small">Daily summaries</summary>'+days+'</details>':'')+'</div>';
 }).join("");
 lifeOpenDialog("Private watch history preview",'<p class="small">Provisional watch-estimated mood, stress and fatigue only. No medical interpretation or claim of actual emotion. Compare the same local date and time on your watch. Vendor mood category labels may differ from the watch interface. Nothing is saved or uploaded.</p><p class="small">'+lifeEscape(p.interval+" min sample interval · "+(p.quality==="checked"?"Frame/integrity checks passed; coverage not established":"Partial or incomplete samples; compare carefully."))+'</p><div class="watch-verify-list">'+rows+'</div><p class="small">Shared diagnostics contain counts only. This private comparison remains in this app session.</p>');
}
const WATCH_TESTS=[
 ["battery","Battery","Battery percentage"],["firmware","Firmware","Device version (read only)"],
 ["heart","Heart rate","Provisional history readings"],["oxygen","Blood oxygen","Provisional history readings"],["pressure","Blood pressure","History response"],
 ["sleep","Sleep","History response"],["breathing","Breathing rate","No dedicated reading verified; optional diagnostic"],
 ["stress","Stress, mood & fatigue","Private provisional history preview"],["sports","Sports & workouts","Provisional workout summaries"]
];
function renderWatchFunctions(){
 const host=document.getElementById("watchFunctionList");if(!host)return;
 const bridge=window.LifeExpAndroid,available=!!bridge&&typeof bridge.openWatchFunction==="function";
 let data={};try{data=JSON.parse(bridge?.getWatchFunctionResults?.()||"{}")||{}}catch(e){}
 watchSetMarkup(host,WATCH_TESTS.map(([id,name,detail])=>'<div class="watch-function-row"><div><strong>'+lifeEscape(name)+'</strong><small>'+lifeEscape(detail)+'</small><span class="small">'+lifeEscape(typeof data[id]==="string"?data[id]:"Not tested")+'</span></div><button type="button" class="secondary" data-watch-test="'+id+'" onclick="testWatchFunction(this.dataset.watchTest)" '+(available?"":"disabled")+'>Test</button></div>').join(""));
 renderStressHistoryPreviewStatus();
 const batchButton=document.getElementById("watchRunAll");watchSetDisabled(batchButton,!available);
 const liveButton=document.getElementById("watchLiveTest");watchSetDisabled(liveButton,!available);
 const liveResult=document.getElementById("watchLiveResult");watchSetText(liveResult,typeof data.live==="string"?data.live:"Not tested");
 document.getElementById("watchFunctionPlatform").textContent=available?"Select one function at a time. Reports stay in this session.":"The Android APK is required for direct Bluetooth tests.";
}
function testWatchFunction(id){
 if(storageGet(KEY_LOGIN)!=="true"||!(id==="all"||id==="live"||WATCH_TESTS.some(t=>t[0]===id)))return;
 const bridge=window.LifeExpAndroid;
 if(bridge&&typeof bridge.openWatchFunction==="function")bridge.openWatchFunction(id);else lifeToast("Watch tests require the Android APK.");
}
if(typeof window!=="undefined"&&typeof window.setInterval==="function"&&window.LifeExpAndroid)window.setInterval(()=>{
 if(document.hidden)return;
 autoWatchTick();
 watchRefreshVisibleUi();
},2000);
function openLifeWearableLab(){
 const bridge=window.LifeExpAndroid;
 if(bridge&&typeof bridge.openWearableDiagnostics==="function"){bridge.openWearableDiagnostics();return}
 lifeToast("Wearable lab requires a compatible Android APK.");
}
