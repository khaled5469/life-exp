/* Portable watch-only history. Never import profile, other diary data, or BLE selection. */
const WATCH_HISTORY_FORMAT="life-exp-watch-history",WATCH_HISTORY_MAX_BYTES=32*1024*1024;
function watchTransferSpecs(){
 return {steps:[healthStepValid,healthStepKey,healthStepMerge,87600],vitals:[healthVitalValid,healthVitalKey,healthVitalMerge,20000],sleep:[healthSleepValid,r=>r.date,healthSleepMerge,3650],watchSports:[healthSportsValid,healthSportsKey,healthSportsMerge,5000]};
}
function watchTransferRecords(data,today=lifeDateToday()){
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid watch data");
 const rows={};
 for(const [key,[valid,id,merge,max]] of Object.entries(watchTransferSpecs())){
  const records=data[key]===undefined?[]:data[key];
  if(!Array.isArray(records)||records.length>max||!records.every(r=>valid(r)&&(r.date||r.start.slice(0,10))<=today)||new Set(records.map(id)).size!==records.length)throw Error("Invalid "+key+" records");
  rows[key]=merge([],records);
 }
 return rows;
}
function watchTransferParse(payload,today=lifeDateToday()){
 if(!payload||typeof payload!=="object"||payload.version!==1)throw Error("Unsupported watch backup");
 if(payload.format===WATCH_HISTORY_FORMAT)return watchTransferRecords(payload.data,today);
 if(payload.format==="life-exp-save"&&payload.data&&Object.hasOwn(payload.data,"health"))return watchTransferRecords(payload.data.health||{},today);
 throw Error("Unsupported watch backup");
}
function watchTransferMerge(existing,incoming,today=lifeDateToday()){
 const old=watchTransferRecords(existing,today),fresh=watchTransferRecords(incoming,today),data={...existing},summary={added:0,newer:0,kept:0};
 for(const [key,[valid,id,merge,max]] of Object.entries(watchTransferSpecs())){
  const before=new Map(old[key].map(r=>[id(r),r])),accepted=[];
  for(const r of fresh[key]){
   const prior=before.get(id(r));
   if(!prior){summary.added++;accepted.push(r)}
   else if(r.observedAt>prior.observedAt){summary.newer++;accepted.push(r)}
   else summary.kept++;
  }
  data[key]=merge(old[key],accepted);
  if(data[key].length>max)throw Error("Watch history storage limit");
 }
 return {data,summary};
}
function watchTransferReadLocal(){
 const raw=localStorage.getItem(HEALTH_DIARY_KEY),data=raw===null?{}:JSON.parse(raw);
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Local diary unreadable");
 return {raw,data,records:watchTransferRecords(data)};
}
function openWatchHistoryTransfer(){
 if(storageGet(KEY_LOGIN)!=="true")return;
 lifeOpenDialog("Watch history backup",'<p class="small">Export saved watch steps, heart and oxygen readings, sleep and workout sessions only. No profile, finances, meals, PIN or Bluetooth selection included. The JSON file is private and unencrypted.</p><div class="cashflow-form-actions"><button type="button" class="primary" onclick="exportWatchHistory()">Export watch history</button><button type="button" class="secondary" onclick="document.getElementById(\'watchTransferFile\').click()">Merge watch history</button></div><p class="small">Choose a watch-only backup or full LIFE EXP save from your own watch. New records are added; only newer observations replace matching records. Nothing is deleted or summed.</p><input id="watchTransferFile" class="hidden" type="file" accept=".json,application/json" onchange="importWatchHistory(event)">');
}
async function exportWatchHistory(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 try{autoWatchTick()}catch(e){}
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
  const incoming=watchTransferParse(JSON.parse(await file.text())),local=watchTransferReadLocal(),result=watchTransferMerge(local.data,incoming);
  const s=result.summary;
  if(!await lifeConfirm(s.added+" new records, "+s.newer+" newer observations, "+s.kept+" existing kept. Confirm this backup belongs to your own watch. Other diary data, profile, finance and connection stay unchanged.","Merge watch history?"))return;
  if(storageGet(KEY_LOGIN)!=="true"||localStorage.getItem(HEALTH_DIARY_KEY)!==local.raw)throw Error("Diary changed");
  if(s.added+s.newer===0){lifeToast("No changes needed. Existing records kept.");return}
  if(!healthDiarySave(result.data))return;
  try{renderHealthDiary();if(typeof renderMissionDashboard==="function")renderMissionDashboard()}catch(e){}
  lifeToast("Watch history merged. No duplicates added.");
 }catch(e){lifeToast("Could not merge watch history. Existing records were not replaced.")}
 finally{lifeSaveBusy=false}
}
