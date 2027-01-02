/* FILE EXPORT (browser download or native Android save picker) */
async function lifeDownloadBlob(blob,filename){
 const native=window.LifeExpAndroid;
 if(native&&typeof native.beginExport==="function"){
  const mime=blob.type.split(";")[0],data=await blob.text();
  if(!native.beginExport(filename,mime))throw new Error("A file export is already open or unavailable.");
  try{
   for(let start=0;start<data.length;){
    let end=Math.min(data.length,start+32768);
    if(end<data.length&&data.charCodeAt(end-1)>=0xD800&&data.charCodeAt(end-1)<=0xDBFF)end--;
    if(!native.writeExportChunk(data.slice(start,end)))throw new Error("Could not write the file.");
    start=end;
   }
   if(!native.finishExport())throw new Error("Could not open the save picker.");
   return "native";
  }catch(error){native.abortExport();throw error}
 }
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 return "browser";
}

/* PORTABLE SAVE DATA */
const LIFE_SAVE_VERSION=1;
const LIFE_SAVE_MAX_BYTES=128*1024*1024;
const LIFE_SAVE_KEYS=[KEY_PROFILE,KEY_CARDS,KEY_PROFILE_CARDS,KEY_FINANCE_CARDS,KEY_THEME,CF_STORAGE_KEY,LIFE_CALENDAR_KEY,HEALTH_DIARY_KEY,EVA_TASK_KEY,"lifeExpCashFlowPanelMode"];
let lifeSaveBusy=false;

function lifeReadMediaPair(){
 return openCoverDatabase().then(db=>new Promise((resolve,reject)=>{
  const transaction=db.transaction(["avatar","cover"],"readonly");
  const avatar=transaction.objectStore("avatar").get("profile-avatar-image"),cover=transaction.objectStore("cover").get("profile-cover-gif");
  transaction.oncomplete=()=>{db.close();resolve({avatar:avatar.result??null,cover:cover.result??null})};
  transaction.onabort=transaction.onerror=()=>{const error=transaction.error;db.close();reject(error||new Error("Could not read profile images."))};
 }));
}
function lifeWriteMediaPair(media){
 return openCoverDatabase().then(db=>new Promise((resolve,reject)=>{
  let transaction;
  try{transaction=db.transaction(["avatar","cover","receipts"],"readwrite")}
  catch(error){db.close();reject(error);return}
  let queueError=null;
  // Wait for the transaction outcome rather than rejecting on a bubbled
  // request error before IndexedDB has finished aborting.
  transaction.oncomplete=()=>{db.close();if(queueError)reject(lifeRestoreIssue("Media restore outcome could not be confirmed","media-uncertain"));else resolve()};
  transaction.onabort=()=>{const error=queueError||transaction.error;db.close();reject(error||new Error("Could not restore profile images."))};
  try{
   receiptWriteSet(transaction.objectStore("receipts"),media.receipts||[]);
   for(const [store,key] of [["avatar","profile-avatar-image"],["cover","profile-cover-gif"]]){
    if(media[store]===null)transaction.objectStore(store).delete(key);else transaction.objectStore(store).put(media[store],key);
   }
  }catch(error){
   // A synchronous enqueue error must also abort earlier queued operations.
   queueError=error;
   try{transaction.abort()}catch(abortError){db.close();reject(lifeRestoreIssue("Media restore outcome could not be confirmed","media-uncertain"))}
  }
 }));
}
async function lifePackMedia(value){
 if(value===null)return null;
 if(typeof value==="string")return {kind:"link",url:value};
 if(!(value instanceof Blob)||!/^image\/[a-z0-9.+-]+$/i.test(value.type))throw new Error("Unsupported saved image.");
 if(value.size>LIFE_SAVE_MAX_BYTES*0.7)throw new Error("A profile image is too large.");
 const base64=await new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(value);
 });
 return {kind:"image",mime:value.type,base64};
}
function lifeUnpackMedia(value,allowLink=false){
 if(value===null)return null;
 if(!value||typeof value!=="object")throw new Error("Invalid image backup.");
 if(value.kind==="link"&&allowLink&&typeof value.url==="string"){
  const url=new URL(value.url);
  if(!["https:","http:"].includes(url.protocol)||url.username||url.password||! /\.gif(?:$|[?#])/i.test(url.href))throw new Error("Invalid cover link.");
  return value.url;
 }
 if(value.kind!=="image"||typeof value.mime!=="string"||!/^image\/[a-z0-9.+-]+$/i.test(value.mime)||typeof value.base64!=="string"||value.base64.length>LIFE_SAVE_MAX_BYTES||(value.base64.length%4!==0||! /^[A-Za-z0-9+/]*={0,2}$/.test(value.base64)))throw new Error("Invalid image backup.");
 const binary=atob(value.base64),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Blob([bytes],{type:value.mime});
}
function lifeCaptureSaveKeys(){
 const raw={};for(const key of LIFE_SAVE_KEYS)raw[key]=localStorage.getItem(key);
 return raw;
}
function lifeSaveKeysMatch(raw){return LIFE_SAVE_KEYS.every(key=>localStorage.getItem(key)===raw[key])}
/* Missing legacy finance fields may be initialized, but never use cfLoad's
 * display fallback to export a malformed present ledger as empty. */
function lifeFinanceSnapshot(raw){
 const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
 const source=raw===null?{}:JSON.parse(raw),data={};
 if(!obj(source))throw Error("Unreadable finance records");
 for(const [scope,accountId] of [["personal","cash"],["business","business-cash"]]){
  const space=Object.hasOwn(source,scope)?source[scope]:{accounts:[{id:accountId,name:"Cash",type:"Cash",opening:0}]};
  if(!obj(space))throw Error("Unreadable finance records");
  for(const field of ["transactions","accounts","budgets","debts"])if(Object.hasOwn(space,field)&&!Array.isArray(space[field]))throw Error("Unreadable finance records");
  if(Object.hasOwn(space,"categories")&&!obj(space.categories))throw Error("Unreadable finance records");
  if(space.categories)for(const field of ["income","expense"])if(Object.hasOwn(space.categories,field)&&!Array.isArray(space.categories[field]))throw Error("Unreadable finance categories");
  data[scope]=cfNormalizeSpace(space);
 }
 return cfValidateBackup({format:"life-exp-finance",version:1,data});
}
async function lifeBuildSaveData(){
 // Capture raw local records, not normalized display projections.
 const raw=lifeCaptureSaveKeys(),readJSON=key=>raw[key]===null?null:JSON.parse(raw[key]),finances=lifeFinanceSnapshot(raw[CF_STORAGE_KEY]),media=await lifeReadMediaPair();
 const payload={format:"life-exp-save",version:LIFE_SAVE_VERSION,exportedAt:new Date().toISOString(),data:{
  profile:readJSON(KEY_PROFILE),cards:readJSON(KEY_CARDS),profileCards:readJSON(KEY_PROFILE_CARDS),financeCards:readJSON(KEY_FINANCE_CARDS),
  finances,calendar:readJSON(LIFE_CALENDAR_KEY),health:readJSON(HEALTH_DIARY_KEY),tasks:readJSON(EVA_TASK_KEY),theme:raw[KEY_THEME],cashFlowMode:raw.lifeExpCashFlowPanelMode
 },media:{avatar:await lifePackMedia(media.avatar),cover:await lifePackMedia(media.cover),receipts:await receiptPackSet(finances)}};
 if(!lifeSaveKeysMatch(raw)||storageGet(KEY_LOGIN)!=="true")throw Error("Data changed during export");
 // Do not offer a full backup that this same version would refuse to restore.
 lifeValidateSaveData(payload);
 return payload;
}
function lifeValidateSaveData(payload){
 const fail=()=>{throw new Error("This is not a compatible LIFE EXP save-data file.")};
 const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
 const text=v=>typeof v==="string";
 const id=v=>text(v)||Number.isSafeInteger(v);
 const unique=(items)=>new Set(items.map(v=>String(v.id))).size===items.length;
 const fields=["profile","cards","profileCards","financeCards","finances","calendar","health","theme","cashFlowMode"];
 if(!obj(payload)||payload.format!=="life-exp-save"||payload.version!==LIFE_SAVE_VERSION||!obj(payload.data)||!obj(payload.media)||!fields.every(k=>Object.hasOwn(payload.data,k))||!Object.hasOwn(payload.media,"avatar")||!Object.hasOwn(payload.media,"cover"))fail();
 const d=payload.data;
 if(d.profile!==null){
  if(!obj(d.profile))fail();
  const strings=["name","headline","bio","location","dateOfBirth","interests","goals","achievements","avatar","gender"];
  if(!strings.every(k=>d.profile[k]===undefined||d.profile[k]===null||text(d.profile[k])))fail();
  if(d.profile.dateOfBirth&&!lifeValidDate(d.profile.dateOfBirth))fail();
  if(!["height","weight"].every(k=>d.profile[k]===undefined||d.profile[k]===null||text(d.profile[k])||Number.isFinite(d.profile[k])))fail();
 }
 for(const key of ["cards","profileCards","financeCards"]){
  const cards=d[key];
  if(cards!==null&&(!Array.isArray(cards)||!cards.every(c=>obj(c)&&id(c.id)&&text(c.title)&&(c.icon==null||text(c.icon))&&(c.description==null||text(c.description)))||!unique(cards)))fail();
 }
 const finances=cfValidateBackup({format:"life-exp-finance",version:1,data:d.finances});
 if(d.calendar!==null&&(!Array.isArray(d.calendar)||!d.calendar.every(e=>obj(e)&&text(e.id)&&lifeValidDate(e.date)&&text(e.title)&&(e.time==null||text(e.time))&&(e.notes==null||text(e.notes)))||!unique(d.calendar)))fail();
 if(d.health!==null){
  if(!obj(d.health))fail();
  if(d.health.foods!==undefined&&!healthFoodListValid(d.health.foods))fail();
  if(d.health.plans!==undefined&&(!Array.isArray(d.health.plans)||!d.health.plans.every(healthPlanValid)||!unique(d.health.plans)))fail();
  if(d.health.workouts!==undefined&&(!Array.isArray(d.health.workouts)||!d.health.workouts.every(healthWorkoutValid)||!unique(d.health.workouts)))fail();
  if(d.health.water!==undefined&&(!Array.isArray(d.health.water)||!d.health.water.every(healthWaterValid)||!unique(d.health.water)))fail();
  if(d.health.waterTarget!=null&&!healthWaterTargetValid(d.health.waterTarget))fail();
  try{watchTransferValidate(d.health)}catch(e){fail()}
  if(d.health.weights!==undefined&&(!Array.isArray(d.health.weights)||!d.health.weights.every(healthWeightValid)||!unique(d.health.weights)||new Set(d.health.weights.map(w=>w.date)).size!==d.health.weights.length))fail();
  if(!(d.health.target==null||(Number.isFinite(d.health.target)&&d.health.target>0)))fail();
  if(Object.hasOwn(d.health,"entries")&&(!Array.isArray(d.health.entries)||!d.health.entries.every(e=>obj(e)&&text(e.id)&&text(e.food)&&lifeValidDate(e.date)&&Number.isFinite(e.kcal)&&e.kcal>=0&&(e.meal==null||text(e.meal))&&(e.foodPortion===undefined||healthFoodPortionMatches(e)))||!unique(d.health.entries)))fail();
 }
 if(d.tasks!=null&&(!Array.isArray(d.tasks)||!d.tasks.every(evaTaskValid)||!unique(d.tasks)))fail();
 if(![null,"light","dark","system"].includes(d.theme)||![null,"small","big"].includes(d.cashFlowMode))fail();
 const local={
  [KEY_PROFILE]:d.profile,[KEY_CARDS]:d.cards,[KEY_PROFILE_CARDS]:d.profileCards,[KEY_FINANCE_CARDS]:d.financeCards,
  [CF_STORAGE_KEY]:finances,[LIFE_CALENDAR_KEY]:d.calendar,[HEALTH_DIARY_KEY]:d.health,[EVA_TASK_KEY]:d.tasks??null
 };
 for(const key of Object.keys(local))if(local[key]!==null)local[key]=JSON.stringify(local[key]);
 local[KEY_THEME]=d.theme;local.lifeExpCashFlowPanelMode=d.cashFlowMode;
 return {local,media:{avatar:lifeUnpackMedia(payload.media.avatar),cover:lifeUnpackMedia(payload.media.cover,true),receipts:receiptUnpackSet(payload.media.receipts,finances)},preview:{name:d.profile?.name||"No profile",transactions:finances.personal.transactions.length+finances.business.transactions.length,debts:finances.personal.debts.length+finances.business.debts.length,events:d.calendar?.length||0,meals:d.health?.entries?.length||0,tasks:d.tasks?.length||0,receipts:receiptReferences(finances).length,watchRecords:["steps","vitals","sleep","watchSports"].reduce((n,k)=>n+(d.health?.[k]?.length||0),0)}};
}
function lifeRestoreIssue(message,outcome){
 const error=new Error(message);error.restoreOutcome=outcome;return error;
}
function lifeWriteSaveKey(key,value){
 if(value===null)localStorage.removeItem(key);
 else localStorage.setItem(key,value);
}
function lifeReplaceSaveKeys(values,previous,written){
 // Remove explicitly absent records first to free quota. Recheck the
 // reviewed value immediately before each write; only record setters that
 // completed, then verify their bytes. Never touch auth or unknown keys.
 const ordered=[...LIFE_SAVE_KEYS.filter(key=>values[key]===null),...LIFE_SAVE_KEYS.filter(key=>values[key]!==null)];
 for(const key of ordered){
  if(localStorage.getItem(key)!==previous[key])throw lifeRestoreIssue("Local records changed during restore","conflict");
  if(previous[key]===values[key])continue;
  lifeWriteSaveKey(key,values[key]);
  written.add(key);
  if(localStorage.getItem(key)!==values[key])throw Error("Local restore write could not be confirmed");
 }
 if(!lifeSaveKeysMatch(values))throw lifeRestoreIssue("Local records changed during restore","conflict");
}
function lifeRollbackSaveKeys(previous,values,written){
 let conflict=false,incomplete=false;
 // Recover only setters completed by this restore. Remove our new keys
 // before reinstating records to free quota. Preserve divergent bytes even
 // on a touched key; never write anything to an untouched key.
 const own=[...written],ordered=[...own.filter(key=>previous[key]===null),...own.filter(key=>previous[key]!==null)];
 for(const key of ordered){
  try{
   const current=localStorage.getItem(key);
   if(current===previous[key])continue;
   if(current!==values[key]){conflict=true;continue}
   lifeWriteSaveKey(key,previous[key]);
   const actual=localStorage.getItem(key);
   if(actual!==previous[key]){
    if(actual===values[key])incomplete=true;
    else conflict=true;
   }
  }catch(error){incomplete=true}
 }
 // Detect divergent untouched keys too, without writing to them. Comparison
 // is best effort: Web Storage has no cross-document atomic compare-and-set.
 for(const key of LIFE_SAVE_KEYS){
  try{
   const current=localStorage.getItem(key);
   if(current!==previous[key]){
    if(written.has(key)&&current===values[key])incomplete=true;
    else conflict=true;
   }
  }catch(error){incomplete=true}
 }
 return {conflict,incomplete};
}
async function lifeRestoreSaveData(save,expected=null){
 const previous=lifeCaptureSaveKeys(),written=new Set();
 const values=Object.fromEntries(LIFE_SAVE_KEYS.map(key=>[key,save.local[key]]));
 if(!LIFE_SAVE_KEYS.every(key=>values[key]===null||typeof values[key]==="string"))throw lifeRestoreIssue("Restore records were not validated","review-changed");
 if(expected&&!LIFE_SAVE_KEYS.every(key=>previous[key]===expected[key]))throw lifeRestoreIssue("Local records changed during review. Import cancelled.","review-changed");
 try{
  lifeReplaceSaveKeys(values,previous,written);
  await lifeWriteMediaPair(save.media);
 }catch(error){
  const recovered=lifeRollbackSaveKeys(previous,values,written);
  if(recovered.incomplete||error?.restoreOutcome==="media-uncertain")throw lifeRestoreIssue("Restore failed and the previous data could not be fully recovered. Newer divergent records were not overwritten.","partial");
  if(recovered.conflict||error?.restoreOutcome==="conflict")throw lifeRestoreIssue("Restore failed; newer local changes were preserved. Previous data was recovered where safe.","conflict");
  // Preserve the original error for callers, but attach only a safe status
  // for user feedback. No profile, finance, health, credential or file bytes
  // are included in the status or public message.
  if(error&&typeof error==="object"&&Object.isExtensible(error)){error.restoreOutcome="recovered";throw error}
  throw lifeRestoreIssue("Restore failed; previous local data was recovered.","recovered");
 }
 // Media already committed. Never attempt to roll it back over a newer
 // document's work, or claim all records and images committed atomically.
 let confirmed=false;
 try{confirmed=lifeSaveKeysMatch(values)}catch(error){}
 if(!confirmed)throw lifeRestoreIssue("Local records changed during restore or could not be checked. Refresh and check your records before trying again.","media-committed");
}
function lifeRestoreFeedback(outcome){
 switch(outcome){
  case "review-changed":return "Your records changed. Review the file again before importing.";
  case "recovered":return "Import failed. Previous local records were recovered; your save file is unchanged.";
  case "conflict":return "Import cancelled. Newer local changes were preserved. Refresh and check records and images before retrying.";
  case "partial":return "Import failed. Recovery could not be fully verified. Keep your backup; refresh and check records and images before retrying.";
  case "media-committed":return "Import was interrupted by another change. Some records or images may have been imported. Refresh and check both before retrying.";
  default:return "Import could not be confirmed. Refresh and check your data. Keep your backup file.";
 }
}
/* Raw recovery is intentionally a different, non-importable format. It
 * keeps the exact stored strings (including ambiguous legacy references)
 * rather than normalizing or repairing them. Never include login or PIN.
 */
function lifeRawReceiptSpaces(raw){
 const source=raw===null?{}:JSON.parse(raw),obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
 if(!obj(source))throw Error("Unreadable finance records");
 const spaces={};
 for(const scope of ["personal","business"]){
  const space=Object.hasOwn(source,scope)?source[scope]:{};
  if(!obj(space)||Object.hasOwn(space,"transactions")&&!Array.isArray(space.transactions))throw Error("Unreadable finance transactions");
  spaces[scope]={transactions:space.transactions||[]};
 }
 return spaces;
}
async function lifeBuildRawRecoveryData(kind){
 if(!["full","finance"].includes(kind))throw Error("Invalid recovery scope");
 const full=kind==="full",records=full?lifeCaptureSaveKeys():{[CF_STORAGE_KEY]:localStorage.getItem(CF_STORAGE_KEY)};
 const media={},mediaStatus={receipts:"unavailable"};
 // Failure to read an image should not prevent recovery of the raw records.
 // Report omissions explicitly, never fabricate an empty successful set.
 if(full){
  mediaStatus.avatar=mediaStatus.cover="unavailable";
  let pair=null;try{pair=await lifeReadMediaPair()}catch(error){}
  if(pair)for(const name of ["avatar","cover"])try{
   media[name]=await lifePackMedia(pair[name]);mediaStatus[name]="captured";
  }catch(error){}
 }
 try{media.receipts=await receiptPackSet(lifeRawReceiptSpaces(records[CF_STORAGE_KEY]));mediaStatus.receipts="captured"}catch(error){}
 if(storageGet(KEY_LOGIN)!=="true"||Object.keys(records).some(key=>localStorage.getItem(key)!==records[key]))throw Error("Records changed during recovery export");
 return {format:"life-exp-raw-recovery",version:1,scope:kind,exportedAt:new Date().toISOString(),importable:false,
  note:"Private raw records for assisted recovery only. Not a normal LIFE EXP backup. Do not rename accounts or assume transaction ownership.",records,media,mediaStatus};
}
async function exportLifeRawRecovery(kind){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;lifeSaveBusy=true;
 try{
  const payload=await lifeBuildRawRecoveryData(kind);
  let file=new Blob([JSON.stringify(payload)],{type:"application/json"});
  if(file.size>LIFE_SAVE_MAX_BYTES){
   // Keep exact local records even if embedded images exceed the file limit.
   for(const key of Object.keys(payload.mediaStatus))if(payload.mediaStatus[key]==="captured")payload.mediaStatus[key]="omitted-size-limit";
   payload.media={};file=new Blob([JSON.stringify(payload)],{type:"application/json"});
  }
  if(file.size>LIFE_SAVE_MAX_BYTES){lifeToast("Raw recovery records exceed the export limit. Keep your current device data.");return}
  const missing=Object.values(payload.mediaStatus).some(status=>status!=="captured");
  await lifeDownloadBlob(file,"life-exp-"+kind+"-raw-recovery-NOT-IMPORTABLE-"+lifeDateToday()+".json");
  lifeToast("Raw recovery export prepared. Not importable."+ (missing?" Some images could not be included.":"")+" Keep your current records.");
 }catch(error){lifeToast("Raw recovery could not be verified. Nothing was changed. Keep your current device data.")}
 finally{lifeSaveBusy=false}
}
function openLifeSaveData(){
 lifeOpenDialog("Save Data",'<p class="small">Move your entire LIFE EXP profile and offline records between devices. The file includes profile details and images, Personal and Business finance, calendar, meal and workout plans, tasks, receipt images, cards and preferences. Your PIN and login session are not included.</p><div class="cashflow-form-actions"><button type="button" class="primary" onclick="exportLifeSaveData()">Export save data</button><button type="button" class="secondary" onclick="document.getElementById(\'lifeSaveFile\').click()">Import save data</button></div><p class="small" style="margin-top:12px">Your save file is private and not encrypted. Keep it somewhere safe. On a new device, create a local account first, then import here. Import replaces existing save data, not your login. External GIF covers remain links.</p><button type="button" class="secondary full" onclick="openWatchHistoryTransfer()">Watch history backup / merge</button><button type="button" class="secondary full" onclick="exportLifeRawRecovery(&quot;full&quot;)">Raw recovery export (not importable)</button><p class="small">Use only when normal backup validation fails. This separate private file keeps raw records for later repair, but ordinary import cannot read it.</p><input id="lifeSaveFile" class="hidden" type="file" accept=".json,application/json" onchange="readLifeSaveData(event)">');
}
async function exportLifeSaveData(){
 if(storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;lifeSaveBusy=true;
 try{
  const payload=await lifeBuildSaveData(),file=new Blob([JSON.stringify(payload)],{type:"application/json"});
  if(file.size>LIFE_SAVE_MAX_BYTES){lifeToast("Save data is too large to export. Use smaller profile images.");return}
  const mode=await lifeDownloadBlob(file,"life-exp-save-"+lifeDateToday()+".json");
  if(mode==="browser")lifeToast("Full save data exported. Keep the file private.");
 }catch(error){const duplicate=cfDuplicateBackupFeedback(error,"export");if(duplicate){lifeToast(duplicate)}else{console.warn("LIFE EXP save export failed");lifeToast("Full save could not be verified. Stored data was not changed. Check your records; try Watch history backup for compatible watch-only history.")}}
 finally{lifeSaveBusy=false}
}
async function readLifeSaveData(event){
 const file=event.target.files?.[0];event.target.value="";if(!file||storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  if(file.size>LIFE_SAVE_MAX_BYTES){lifeToast("This save-data file is too large.");return}
  let save;
  try{save=lifeValidateSaveData(JSON.parse(await file.text()))}catch(error){lifeToast(cfDuplicateBackupFeedback(error,"import")||"Invalid or unsupported LIFE EXP save data. Nothing was changed.");return}
  const expected=lifeCaptureSaveKeys(),p=save.preview;
  if(!await lifeConfirm(p.name+": "+p.transactions+" transactions, "+p.debts+" debts, "+p.events+" calendar events, "+p.meals+" meals and "+p.tasks+" tasks and "+p.receipts+" receipts, "+p.watchRecords+" watch records. Import replaces existing save data and images on this device, including newer watch history. For watch records only, cancel and use Watch history backup. Export your current data first if needed and close other LIFE EXP tabs. Your local login and PIN stay unchanged. This import clears this device’s E.V.A. learning summaries and turns learning off; learning is not part of your backup. If the import fails and prior data is safely recovered, we will try to recover its previous learning memory too.","Import full save data?"))return;
  if(storageGet(KEY_LOGIN)!=="true"||!lifeSaveKeysMatch(expected)){lifeToast("Your records changed. Review the file again before importing.");return}
  let learningRestore=null;
  try{if(typeof evaLearningPrepareRestore==="function")learningRestore=evaLearningPrepareRestore()}
  catch(error){lifeToast("Could not pause local learning safely. Import cancelled; review E.V.A. learning in Settings.");return}
  try{await lifeRestoreSaveData(save,expected)}catch(error){const outcome=["review-changed","recovered","conflict","partial","media-committed"].includes(error?.restoreOutcome)?error.restoreOutcome:"unconfirmed";console.warn("LIFE EXP save import failed:",outcome);const learningOk=typeof evaLearningFinishRestore!=="function"||evaLearningFinishRestore(learningRestore,outcome==="recovered"||outcome==="review-changed");lifeToast(lifeRestoreFeedback(outcome)+(learningOk?"":" Check learning in Settings."));return}
  const learningOk=typeof evaLearningFinishRestore!=="function"||evaLearningFinishRestore(learningRestore,false);
  // Only discard watch preparation after a confirmed restore; auto save was paused.
  try{window.LifeExpAndroid?.discardStepPreview?.()}catch(e){}
  lifeToast(learningOk?"Save data imported. Reloading LIFE EXP…":"Save data imported. Learning remains paused; check Settings after reload.");setTimeout(()=>location.reload(),700);
 }catch(e){lifeToast("Could not confirm local records. Refresh and check your data.")}
 finally{lifeSaveBusy=false}
}

