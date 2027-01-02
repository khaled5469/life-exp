/* Portable watch-only history. Never import profile, other diary data, or BLE selection. */
const WATCH_HISTORY_FORMAT="life-exp-watch-history",WATCH_HISTORY_MAX_BYTES=32*1024*1024;
function watchTransferSpecs(){
 return {steps:[healthStepValid,healthStepKey,healthStepMerge,WATCH_HISTORY_LIMITS.steps],vitals:[healthVitalValid,healthVitalKey,healthVitalMerge,WATCH_HISTORY_LIMITS.vitals],sleep:[healthSleepValid,r=>r.date,healthSleepMerge,WATCH_HISTORY_LIMITS.sleep],watchSports:[healthSportsValid,healthSportsKey,healthSportsMerge,WATCH_HISTORY_LIMITS.watchSports]};
}
function watchTransferValidate(data,today=lifeDateToday()){
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid watch data");
 const rows={};
 for(const [key,[valid,id,merge,max]] of Object.entries(watchTransferSpecs())){
  const records=Object.hasOwn(data,key)?data[key]:[];
  if(!Array.isArray(records)||records.length>max||!records.every(r=>valid(r)&&(key==="watchSports"?r.start.slice(0,10):r.date)<=today)||new Set(records.map(id)).size!==records.length)throw Error("Invalid "+key+" records");
  rows[key]=records;
 }
 return rows;
}
function watchTransferRecords(data,today=lifeDateToday()){
 const rows=watchTransferValidate(data,today);
 for(const [field,[valid,id,merge]] of Object.entries(watchTransferSpecs()))rows[field]=merge([],rows[field]);
 return rows;
}
function watchTransferParse(payload,today=lifeDateToday()){
 if(!payload||typeof payload!=="object"||payload.version!==1)throw Error("Unsupported watch backup");
 if(payload.format===WATCH_HISTORY_FORMAT)return watchTransferRecords(payload.data,today);
 if(payload.format==="life-exp-save"&&payload.data&&Object.hasOwn(payload.data,"health"))return watchTransferRecords(payload.data.health===null?{}:payload.data.health,today);
 throw Error("Unsupported watch backup");
}
/* Import normalizes only incoming watch records. The stored diary is not
 * normalized, including untouched extension fields and absent arrays. */
function watchTransferMerge(existing,incoming,today=lifeDateToday()){
 if(!existing||typeof existing!=="object"||Array.isArray(existing))throw Error("Local diary unreadable");
 const fresh=watchTransferRecords(incoming,today),data={...existing},summary={added:0,newer:0,kept:0},preview={};
 const metric=(field,r)=>field==="vitals"?r.metric:types[field];
 function previewRow(field,r){
  const id=metric(field,r),date=field==="watchSports"?r.start.slice(0,10):r.date;
  if(!preview[id])preview[id]={id,first:date,last:date,added:0,newer:0,identical:0,older:0,conflict:0};
  const row=preview[id];if(date<row.first)row.first=date;if(date>row.last)row.last=date;return row;
 }
 const types={steps:"steps",vitals:"heart",sleep:"sleep",watchSports:"sports"};
 for(const [field,records] of Object.entries(fresh)){
  if(!records.length)continue;
  const local=watchSavedField(existing,types[field],today);
  if(local.status==="storage-limit")throw Error("Watch history storage limit");
  if(local.status!=="valid")throw Error("Saved "+field+" history needs review");
  const {key,limit}=local,byKey=new Map(local.existing.map(r=>[key(r),r]));
  let changed=false;
  for(const r of records){
   const id=key(r),prior=byKey.get(id),row=previewRow(field,r);
   if(!prior){summary.added++;row.added++;byKey.set(id,r);changed=true}
   else if(r.observedAt>prior.observedAt){summary.newer++;row.newer++;byKey.set(id,r);changed=true}
   else{
    summary.kept++;
    // The incoming row is canonical; compare only its known fields, never
    // extensions or object key ordering. Equal-time conflicts do not win.
    if(r.observedAt<prior.observedAt)row.older++;
    else if(Object.keys(r).some(k=>r[k]!==prior[k]))row.conflict++;
    else row.identical++;
   }
  }
  if(byKey.size>limit)throw Error("Watch history storage limit");
  if(changed)data[field]=[...byKey.values()].sort((a,b)=>key(a).localeCompare(key(b)));
 }
 return {data,summary,preview:["steps","heart","oxygen","sleep","sports"].filter(id=>preview[id]).map(id=>preview[id])};
}
function watchTransferConflictCount(result){return result.preview.reduce((n,r)=>n+r.conflict,0)}
function watchTransferReviewText(result,readOnly=false){
 const labels={steps:"Steps",heart:"Heart rate",oxygen:"Blood oxygen",sleep:"Sleep",sports:"Workout sessions"},s=result.summary;
 const lines=[s.added+" new record"+(s.added===1?"":"s")+" · "+s.newer+" newer replacement"+(s.newer===1?"":"s")+" · "+s.kept+" existing kept."];
 for(const r of result.preview){
  lines.push("",labels[r.id]+" · "+r.first+(r.last===r.first?"":" to "+r.last),
   [[r.added,"new"],[r.newer,"newer"],[r.identical,"identical kept"],[r.older,"older kept"],[r.conflict,"same-time conflict"+(r.conflict===1?"":"s")+" kept locally"]].filter(([n])=>n>0).map(([n,label])=>n+" "+label).join(" · "));
 }
 if(watchTransferConflictCount(result))lines.push("","Same-time conflicts have different values at the same observation timestamp. The local version stays unchanged.");
 lines.push("",readOnly?"Nothing will be imported. Your saved records stay unchanged.":"Confirm this backup belongs to your own watch. Other diary data, profile, finance and connection stay unchanged.");
 return lines.join("\n");
}
function watchTransferReadLocal(){
 const {raw,data}=autoWatchLocalDiary();
 return {raw,data,records:watchTransferRecords(data)};
}
function openWatchHistoryTransfer(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 lifeOpenDialog("Watch history backup",'<p class="small">Export saved watch steps, heart and oxygen readings, sleep and workout sessions only. No profile, finances, meals, PIN or Bluetooth selection included. The JSON file is private and unencrypted.</p><div class="cashflow-form-actions"><button type="button" class="primary" onclick="exportWatchHistory()">Export watch history</button><button type="button" class="secondary" onclick="document.getElementById(\'watchTransferFile\').click()">Merge watch history</button></div><button type="button" class="secondary full" onclick="openWatchStorageReview()">Review saved storage / recovery</button><p class="small">Choose a watch-only backup or full LIFE EXP save from your own watch. New records are added; only newer observations replace matching records. Nothing is deleted or summed. Review affected metrics and dates before confirming. Same-time conflicts keep your saved value. Damaged affected records are kept and the merge is stopped.</p><input id="watchTransferFile" class="hidden" type="file" accept=".json,application/json" onchange="importWatchHistory(event)">');
}
async function exportWatchHistory(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  const {records}=watchTransferReadLocal(),file=new Blob([JSON.stringify({format:WATCH_HISTORY_FORMAT,version:1,exportedAt:new Date().toISOString(),data:records})],{type:"application/json"});
  if(file.size>WATCH_HISTORY_MAX_BYTES)throw Error("Too large");
  if(await lifeDownloadBlob(file,"life-exp-watch-history-"+lifeDateToday()+".json")==="browser")lifeToast("Watch history exported. Keep it private.");
 }catch(e){lifeToast("Watch history could not be exported. No records changed.")}
 finally{lifeSaveBusy=false}
}
async function importWatchHistory(event){
 const file=event.target.files?.[0];event.target.value="";
 if(!file||storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  if(file.size>LIFE_SAVE_MAX_BYTES)throw Error("Too large");
  const payload=JSON.parse(await file.text());
  if(storageGet(KEY_LOGIN)!=="true")return;
  if(payload?.format===WATCH_HISTORY_FORMAT&&file.size>WATCH_HISTORY_MAX_BYTES)throw Error("Too large");
  const today=lifeDateToday(),incoming=watchTransferParse(payload,today),local=autoWatchLocalDiary(),result=watchTransferMerge(local.data,incoming,today);
  const s=result.summary,conflicts=watchTransferConflictCount(result);
  if(!result.preview.length){lifeToast("No watch history records in this backup. No changes made.");return}
  if(s.added+s.newer===0){
   watchWriteVerified(local.raw,result.data,false);
   lifeOpenDialog("Watch history unchanged",'<p style="margin:0;white-space:pre-line">'+lifeEscape(watchTransferReviewText(result,true))+'</p>');
   lifeToast("No changes needed. Existing records kept."+(conflicts?" "+conflicts+" same-time conflict"+(conflicts===1?"":"s")+" kept locally.":""));return;
  }
  if(!await lifeConfirm(watchTransferReviewText(result),"Merge watch history?",true))return;
  // Recheck the exact preview after confirmation. Never acknowledge native
  // pending snapshots from a file import.
  if(lifeDateToday()!==today)throw Error("Date changed");
  watchWriteVerified(local.raw,result.data,s.added+s.newer>0);
  try{renderHealthDiary();if(typeof renderMissionDashboard==="function")renderMissionDashboard()}catch(e){}
  lifeToast("Watch history merged. No duplicates added."+(conflicts?" "+conflicts+" same-time conflict"+(conflicts===1?"":"s")+" kept locally.":""));
 }catch(e){lifeToast("Could not confirm watch history merge. Refresh and check saved history; keep the backup file.")}
 finally{lifeSaveBusy=false}
}

/* Read-only storage review and recovery. A damaged array is never silently
 * filtered into a seemingly complete backup; only whole verified fields
 * can be exported as a mergeable subset. */
const WATCH_INTEGRITY_FIELDS={steps:"Steps",vitals:"Heart rate + blood oxygen",sleep:"Sleep",watchSports:"Workout sessions"};
const WATCH_INTEGRITY_TYPES={steps:"steps",vitals:"heart",sleep:"sleep",watchSports:"sports"};
function watchIntegrityModel(data,today=lifeDateToday()){
 const fields={};
 for(const [field,type] of Object.entries(WATCH_INTEGRITY_TYPES)){
  const local=watchSavedField(data,type,today,true);
  if(local.status!=="valid"){fields[field]={status:"damaged",count:null,limit:WATCH_HISTORY_LIMITS[field]};continue}
  const count=local.existing.length,limit=local.limit;
  fields[field]={status:count>limit?"over-limit":count===0?"empty":"verified",count,limit};
 }
 return fields;
}
function watchIntegritySnapshot(){
 const today=lifeDateToday();let raw;
 try{raw=window.localStorage.getItem(HEALTH_DIARY_KEY)}catch(e){return {today,status:"read-failed",raw:null,data:null,fields:{}}}
 return watchIntegrityRead(raw,today);
}
function watchIntegrityRead(raw,today){
 try{
  const data=raw===null?{}:JSON.parse(raw);
  if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid diary");
  return {today,status:raw===null?"absent":"readable",raw,data,fields:watchIntegrityModel(data,today)};
 }catch(e){return {today,status:"unreadable",raw,data:null,fields:{}}}
}
/* Read-only projection for every watch display. Never use the normalized
 * health-diary projection to report a damaged or duplicate field as complete.
 * Raw bytes and local day are checked on each call; failed reads are not cached. */
let watchDisplayCache=null;
function watchDisplayFromSnapshot(snapshot){
 const records={},fields={};
 for(const field of Object.keys(WATCH_INTEGRITY_FIELDS)){
  const info=snapshot.fields?.[field],status=info?.status||snapshot.status;
  const readable=["verified","empty","over-limit"].includes(status);
  records[field]=readable&&Array.isArray(snapshot.data?.[field])?snapshot.data[field]:[];
  fields[field]={status,readable};
 }
 return {records,fields,raw:snapshot.raw,today:snapshot.today};
}
function watchDisplaySnapshot(){
 const today=lifeDateToday();let raw;
 try{raw=window.localStorage.getItem(HEALTH_DIARY_KEY)}catch(e){return watchDisplayFromSnapshot({status:"read-failed",today,raw:null})}
 const limits=JSON.stringify(WATCH_HISTORY_LIMITS);
 if(watchDisplayCache&&watchDisplayCache.raw===raw&&watchDisplayCache.today===today&&watchDisplayCache.limits===limits)return watchDisplayCache.view;
 const view=watchDisplayFromSnapshot(watchIntegrityRead(raw,today));
 watchDisplayCache={raw,today,limits,view};
 return view;
}
function watchDisplayNotice(field){
 return field.status==="damaged"?"Saved history needs review. Values are hidden to avoid partial totals.":field.status==="read-failed"||field.status==="unreadable"?"Saved history could not be read.":field.status==="over-limit"?"History exceeds the portable backup limit. Review Watch storage.":"";
}
function watchDisplayAppend(text,field){
 const note=watchDisplayNotice(field);
 return [text,note].filter(Boolean).join(" · ");
}
function watchIntegritySubset(snapshot){
 if(!snapshot.data)throw Error("Diary unreadable");
 const data={},excluded=[];
 for(const [field,label] of Object.entries(WATCH_INTEGRITY_FIELDS)){
  const info=snapshot.fields[field];
  if(info.status==="verified")data[field]=snapshot.data[field];
  else if(info.status==="damaged"||info.status==="over-limit")excluded.push(label);
 }
 const canonical=watchTransferRecords(data,snapshot.today);
 // Entire fields are included or excluded; no partial or guessed readings.
 const selected={};for(const field of Object.keys(data))selected[field]=canonical[field];
 return {data:selected,excluded,count:Object.values(selected).reduce((n,rows)=>n+rows.length,0)};
}
function watchIntegrityReport(snapshot){
 const root=["readable","absent","unreadable","read-failed"].includes(snapshot.status)?snapshot.status:"unknown";
 const lines=["LIFE EXP local watch storage check","Counts and storage status only. No dates, readings or device identifiers.","Health storage: "+root];
 for(const [field,label] of Object.entries(WATCH_INTEGRITY_FIELDS)){
  const info=snapshot.fields?.[field],status=["verified","empty","damaged","over-limit"].includes(info?.status)?info.status:"unknown";
  const count=info?.count;
  lines.push(label+": "+status+" · count "+(["verified","empty","over-limit"].includes(status)&&Number.isSafeInteger(count)&&count>=0?count:"unknown"));
 }
 return lines.join("\n");
}
function openWatchStorageReview(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const snapshot=watchIntegritySnapshot(),status=snapshot.status,fields=snapshot.fields;
 const title={readable:"Your saved health storage was readable.",absent:"No saved health diary yet.",unreadable:"Saved health storage could not be parsed. Its original contents are still kept.", "read-failed":"Could not read local storage. No records were changed."};
 const rows=Object.entries(WATCH_INTEGRITY_FIELDS).map(([field,label])=>{
  const info=fields[field],state=info?.status;
  const detail=state==="verified"?info.count+(info.count===1?" verified saved record":" verified saved records")+" · limit "+info.limit:state==="empty"?"No saved records (not a zero reading)":state==="over-limit"?info.count+" valid records · over limit "+info.limit:state==="damaged"?"Needs review · verified count unknown":"Unavailable · count unknown";
  return '<div class="watch-function-row"><div><strong>'+lifeEscape(label)+'</strong><small>'+lifeEscape(detail)+'</small></div></div>';
 }).join("");
 const hasVerified=Object.values(fields).some(r=>r.status==="verified"),canRecover=snapshot.raw!==null&&status!=="read-failed";
 lifeOpenDialog("Watch storage review",'<p class="small" role="status">'+lifeEscape(title[status])+'</p><p class="small">This checks saved record structure, dates and duplicates, not medical accuracy. No records or watch settings are changed. Heart and oxygen share one storage array.</p>'+rows+'<div class="cashflow-form-actions"><button type="button" class="secondary" onclick="openWatchStorageReview()">Refresh check</button><button type="button" class="secondary" onclick="copyWatchStorageReport()">Copy status report</button></div><p class="small">The status report contains counts only. Use the verified subset backup to move intact watch fields; damaged or over-limit fields are excluded and kept on this device.</p><button type="button" class="primary full" '+(hasVerified?'':'disabled ')+'onclick="exportVerifiedWatchSubset()">Export verified watch subset</button><p class="small">For damaged or over-limit history, keep a private recovery copy of the original full health diary before any repair or deletion. It is not an importable save file.</p><button type="button" class="secondary full" '+(canRecover?'':'disabled ')+'onclick="exportHealthRecoveryCopy()">Export private recovery copy</button><button type="button" class="secondary full" onclick="openWatchHistoryTransfer()">Open regular watch backup</button>');
}
function copyWatchStorageReport(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 const report=watchIntegrityReport(watchIntegritySnapshot());
 lifeOpenDialog("Watch storage status",'<p class="small">Only structural status and record counts. No personal readings, dates or device identifiers.</p><textarea id="autoWatchDiagnosticText" readonly rows="9" aria-label="Watch storage status report">'+lifeEscape(report)+'</textarea><div class="life-dialog-actions"><button type="button" class="secondary" onclick="openWatchStorageReview()">Back</button><button type="button" class="primary" onclick="copyAutoWatchDiagnostics()">Copy report</button></div>');
}
function watchRecoveryStillCurrent(snapshot){
 return storageGet(KEY_LOGIN)==="true"&&lifeDateToday()===snapshot.today&&window.localStorage.getItem(HEALTH_DIARY_KEY)===snapshot.raw;
}
async function exportVerifiedWatchSubset(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  const snapshot=watchIntegritySnapshot(),subset=watchIntegritySubset(snapshot);
  if(!subset.count){lifeToast("No whole verified watch fields to export.");return}
  const excluded=subset.excluded.length?" Excluded (kept locally): "+subset.excluded.join(", ")+".":"";
  if(!await lifeConfirm("Export "+subset.count+" saved watch records from whole verified fields?"+excluded+" This is a private, unencrypted mergeable subset, not a full backup. No other health, profile or finance records are included.","Export verified watch subset?"))return;
  if(!watchRecoveryStillCurrent(snapshot))throw Error("Storage changed");
  const file=new Blob([JSON.stringify({format:WATCH_HISTORY_FORMAT,version:1,exportedAt:new Date().toISOString(),data:subset.data})],{type:"application/json"});
  if(file.size>WATCH_HISTORY_MAX_BYTES)throw Error("Too large");
  if(await lifeDownloadBlob(file,"life-exp-watch-verified-subset-"+snapshot.today+".json")==="browser")lifeToast("Verified watch subset exported. Keep it private.");
 }catch(e){lifeToast("Could not export a verified watch subset. No local records changed.")}
 finally{lifeSaveBusy=false}
}
async function exportHealthRecoveryCopy(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  const snapshot=watchIntegritySnapshot();
  if(snapshot.raw===null){lifeToast("No readable original health storage to copy.");return}
  if(!await lifeConfirm("Export the original full local health diary, including watch readings, meals, workouts, water, weight and any damaged or unknown fields? This recovery file is private and unencrypted, contains exact original health data, and cannot be imported automatically. Keep it in trusted storage; do not share it as a diagnostic report.","Export private health recovery copy?"))return;
  if(!watchRecoveryStillCurrent(snapshot))throw Error("Storage changed");
  const file=new Blob([JSON.stringify({format:"life-exp-health-recovery",version:1,exportedAt:new Date().toISOString(),rawDiary:snapshot.raw})],{type:"application/json"});
  if(file.size>LIFE_SAVE_MAX_BYTES)throw Error("Too large");
  if(await lifeDownloadBlob(file,"life-exp-health-recovery-"+snapshot.today+".json")==="browser")lifeToast("Private recovery copy exported. Not an import file.");
 }catch(e){lifeToast("Could not export the recovery copy. No local records changed.")}
 finally{lifeSaveBusy=false}
}

/* One selected day, readable spreadsheet export. No device identifier,
 * profile or pending native data; only actual validated saved measurements. */
function watchDayCsvRows(data,date,today=lifeDateToday()){
 if(!lifeValidDate(date)||!lifeValidDate(today)||date>today)throw Error("Invalid selected date");
 const d=watchTransferRecords(data,today),rows=[];
 const add=(type,time,mode,metric,value,unit)=>{
  if(value!==null)rows.push(["ute-watch",type,date,time,mode,metric,value,unit]);
 };
 for(const r of d.steps.filter(r=>r.date===date))add("hourly_steps",String(r.hour).padStart(2,"0")+":00","","steps",r.steps,"steps");
 for(const r of d.vitals.filter(r=>r.date===date))add("vital",r.time,"",r.metric==="heart"?"heart_rate":"blood_oxygen",r.value,r.metric==="heart"?"bpm":"percent");
 for(const r of d.sleep.filter(r=>r.date===date))for(const stage of ["deep","light","rem","awake"])add("sleep_stage_total","","",stage,r[stage],"minutes");
 for(const r of d.watchSports.filter(r=>r.start.slice(0,10)===date)){
  const time=r.start.slice(11),mode=r.mode;
  add("workout",time,mode,"session",1,"session");
  for(const [key,metric,unit] of [["spanSeconds","clock_span","seconds"],["durationSeconds","recorded_duration","seconds"],["steps","steps","steps"],["kcal","reported_energy","kcal"],["distanceMeters","distance","metres"],["jumps","jumps","jumps"],["avgHr","average_heart_rate","bpm"],["minHr","minimum_heart_rate","bpm"],["maxHr","maximum_heart_rate","bpm"]])add("workout",time,mode,metric,r[key],unit);
 }
 return rows;
}
function watchDayCsv(rows){
 const header=["source","record_type","local_date","local_time","activity_code","metric","value","unit"];
 return "\ufeff"+[header,...rows].map(row=>row.map(value=>{
  let s=String(value??"");
  if(typeof value!=="number"&&/^\s*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }).join(",")).join("\r\n")+"\r\n";
}
function watchDayCsvSelection(view,date,now=new Date()){
 if(!lifeValidDate(date)||date>view.today)throw Error("Invalid selected date");
 const past=watchPastDisplay(view,now),data={},excluded=[],overLimit=[];
 for(const [field,label] of Object.entries(WATCH_INTEGRITY_FIELDS)){
  const info=view.fields[field];
  if(!info.readable){excluded.push(label);continue}
  if(info.status==="over-limit")overLimit.push(label);
  // The entire source field has already passed strict integrity validation.
  // Only selected-day rows enter the CSV; the backup limit is not a daily limit.
  data[field]=past.records[field].filter(r=>(field==="watchSports"?r.start.slice(0,10):r.date)===date);
 }
 return {rows:watchDayCsvRows(data,date,view.today),excluded,overLimit,futureOmitted:watchFutureCount(past,date)};
}
async function exportWatchDayCsv(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 const date=healthDiaryDay;
 lifeSaveBusy=true;
 try{
  const view=watchDisplaySnapshot(),now=new Date(),selection=watchDayCsvSelection(view,date,now),{rows,excluded,overLimit,futureOmitted}=selection,raw=view.raw;
  const partial=excluded.length>0||futureOmitted>0,asOf=watchRecentWindow(now).to.label+":"+String(now.getSeconds()).padStart(2,"0");
  if(!rows.length){lifeToast(excluded.length?"No verified readings available for this date. Review Watch storage.":futureOmitted?"Only future-time records are saved for this date. They remain in backup.":"No saved watch readings for this date.");return}
  if(!await lifeConfirm("Export "+rows.length+" saved measurement rows for "+date+" as a private, unencrypted CSV? As of "+asOf+" local time. It includes only watch history for that local day, not pending readings, your profile, finances or watch identifier. Missing measurements and future-time slots are omitted. Current-hour steps may be partial. Keep the file in trusted storage. Use Watch history backup for a restorable JSON file."+(futureOmitted?"\n\n"+futureOmitted+" future-time "+(futureOmitted===1?"record omitted":"records omitted")+" at preview. Kept in backup. This CSV is partial.":"")+(excluded.length?"\n\nEntire unavailable fields excluded: "+excluded.join(", ")+". This CSV is partial.":"")+(overLimit.length?"\n\nValidated fields above portable backup limit: "+overLimit.join(", ")+".":""),"Export saved watch day?"))return;
  if(storageGet(KEY_LOGIN)!=="true"||healthDiaryDay!==date||lifeDateToday()!==view.today||localStorage.getItem(HEALTH_DIARY_KEY)!==raw)throw Error("History or selection changed");
  // A clock correction or elapsed slot can change membership without a write.
  if(JSON.stringify(watchDayCsvSelection(watchDisplaySnapshot(),date,new Date()))!==JSON.stringify(selection))throw Error("Clock cutoff changed");
  if(await lifeDownloadBlob(new Blob([watchDayCsv(rows)],{type:"text/csv;charset=utf-8"}),"life-exp-watch-"+date+(partial?"-partial":"")+".csv")==="browser")lifeToast(partial?"Partial watch day exported. Omitted records remain saved.":"Saved watch day exported. Keep it private.");
 }catch(e){lifeToast("Watch day could not be exported. No records changed. Refresh and try again.")}
 finally{lifeSaveBusy=false}
}
