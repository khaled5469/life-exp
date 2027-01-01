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
 const fresh=watchTransferRecords(incoming,today),data={...existing},summary={added:0,newer:0,kept:0};
 const types={steps:"steps",vitals:"heart",sleep:"sleep",watchSports:"sports"};
 for(const [field,records] of Object.entries(fresh)){
  if(!records.length)continue;
  const local=watchSavedField(existing,types[field],today);
  if(local.status==="storage-limit")throw Error("Watch history storage limit");
  if(local.status!=="valid")throw Error("Saved "+field+" history needs review");
  const {key,limit}=local,byKey=new Map(local.existing.map(r=>[key(r),r]));
  let changed=false;
  for(const r of records){
   const id=key(r),prior=byKey.get(id);
   if(!prior){summary.added++;byKey.set(id,r);changed=true}
   else if(r.observedAt>prior.observedAt){summary.newer++;byKey.set(id,r);changed=true}
   else summary.kept++;
  }
  if(byKey.size>limit)throw Error("Watch history storage limit");
  if(changed)data[field]=[...byKey.values()].sort((a,b)=>key(a).localeCompare(key(b)));
 }
 return {data,summary};
}
function watchTransferReadLocal(){
 const {raw,data}=autoWatchLocalDiary();
 return {raw,data,records:watchTransferRecords(data)};
}
function openWatchHistoryTransfer(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 lifeOpenDialog("Watch history backup",'<p class="small">Export saved watch steps, heart and oxygen readings, sleep and workout sessions only. No profile, finances, meals, PIN or Bluetooth selection included. The JSON file is private and unencrypted.</p><div class="cashflow-form-actions"><button type="button" class="primary" onclick="exportWatchHistory()">Export watch history</button><button type="button" class="secondary" onclick="document.getElementById(\'watchTransferFile\').click()">Merge watch history</button></div><p class="small">Choose a watch-only backup or full LIFE EXP save from your own watch. New records are added; only newer observations replace matching records. Nothing is deleted or summed. Only affected history must reconcile; damaged affected records are kept and the merge is stopped.</p><input id="watchTransferFile" class="hidden" type="file" accept=".json,application/json" onchange="importWatchHistory(event)">');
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
  if(payload?.format===WATCH_HISTORY_FORMAT&&file.size>WATCH_HISTORY_MAX_BYTES)throw Error("Too large");
  const today=lifeDateToday(),incoming=watchTransferParse(payload,today),local=autoWatchLocalDiary(),result=watchTransferMerge(local.data,incoming,today);
  const s=result.summary;
  if(!await lifeConfirm(s.added+" new records, "+s.newer+" newer observations, "+s.kept+" existing kept. Confirm this backup belongs to your own watch. Other diary data, profile, finance and connection stay unchanged.","Merge watch history?"))return;
  // Always recheck, including no-op imports. Never acknowledge native
  // pending snapshots from a file import.
  if(lifeDateToday()!==today)throw Error("Date changed");
  watchWriteVerified(local.raw,result.data,s.added+s.newer>0);
  if(s.added+s.newer===0){lifeToast("No changes needed. Existing records kept.");return}
  try{renderHealthDiary();if(typeof renderMissionDashboard==="function")renderMissionDashboard()}catch(e){}
  lifeToast("Watch history merged. No duplicates added.");
 }catch(e){lifeToast("Could not confirm watch history merge. Refresh and check saved history; keep the backup file.")}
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
async function exportWatchDayCsv(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 const date=healthDiaryDay;
 lifeSaveBusy=true;
 try{
  const {raw,records}=watchTransferReadLocal(),rows=watchDayCsvRows(records,date);
  if(!rows.length){lifeToast("No saved watch readings for this date.");return}
  if(!await lifeConfirm("Export "+rows.length+" saved measurement rows for "+date+" as a private, unencrypted CSV? It includes only watch history for that local day, not pending readings, your profile, finances or watch identifier. Missing measurements are omitted. Keep the file in trusted storage. Use Watch history backup for a restorable JSON file.","Export saved watch day?"))return;
  if(storageGet(KEY_LOGIN)!=="true"||healthDiaryDay!==date||localStorage.getItem(HEALTH_DIARY_KEY)!==raw)throw Error("History or selection changed");
  if(await lifeDownloadBlob(new Blob([watchDayCsv(rows)],{type:"text/csv;charset=utf-8"}),"life-exp-watch-"+date+".csv")==="browser")lifeToast("Saved watch day exported. Keep it private.");
 }catch(e){lifeToast("Watch day could not be exported. No records changed. Refresh and try again.")}
 finally{lifeSaveBusy=false}
}
