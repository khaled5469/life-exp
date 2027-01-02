/* Explicit single location check. Memory only; no network, location history,
 * model observation, persistent consent or background tracking. */
const LIFE_LOCATION_IDLE="No location requested.";
let lifeLocationPending=null,lifeLocationPreview=null,lifeLocationPreviewAccount=null,lifeLocationStatus=LIFE_LOCATION_IDLE;
function lifeLocationAccount(){
 try{
  if(storageGet(KEY_LOGIN)!=="true")return null;
  const raw=window.localStorage.getItem(KEY_ACCOUNT);
  if(!raw)return null;const account=JSON.parse(raw);
  return account&&typeof account==="object"&&!Array.isArray(account)?raw:null;
 }catch(error){return null}
}
function lifeLocationEligible(){
 return typeof activeScreenId!=="undefined"&&activeScreenId==="settingsScreen"&&!document.hidden&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)&&lifeLocationAccount()!==null;
}
function lifeLocationRender(){
 const status=document.getElementById("lifeLocationStatus"),preview=document.getElementById("lifeLocationPreview"),
 start=document.getElementById("lifeLocationStart"),discard=document.getElementById("lifeLocationDiscard");
 if(!status||!preview||!start||!discard)return;
 status.textContent=lifeLocationStatus;start.disabled=!!lifeLocationPending||!lifeLocationEligible();
 discard.disabled=!lifeLocationPending&&!lifeLocationPreview;
 discard.textContent=lifeLocationPending?"Cancel request":"Discard reading";
 preview.hidden=!lifeLocationPreview;
 preview.textContent=lifeLocationPreview?lifeLocationPreview.latitude.toFixed(6)+", "+lifeLocationPreview.longitude.toFixed(6)+" · estimated accuracy ±"+lifeLocationPreview.accuracy+" m":"";
 if(typeof lifeLocationDiaryRender==="function")lifeLocationDiaryRender();
 lifeExpenseLocationRender();
}
function lifeLocationClearPending(cancelNative){
 const pending=lifeLocationPending;lifeLocationPending=null;
 if(!pending)return;
 clearTimeout(pending.timer);
 if(cancelNative&&pending.source==="native")try{window.LifeExpAndroid.cancelLocationFix(pending.id)}catch(error){}
}
function lifeLocationReset(message=LIFE_LOCATION_IDLE){
 const pendingReview=lifeLocationPending?.review;lifeLocationClearPending(true);lifeLocationPreview=null;lifeLocationPreviewAccount=null;lifeLocationStatus=message;
 const review=lifeExpenseLocationReview();if(review?.locationChange&&(review.locationChange!=="keep"||pendingReview===review)){review.locationChange="keep";review.locationDraft=null;review.locationRevision++;review.locationStatus="Unsaved location changes discarded.";}
 if(typeof lifeLocationDiaryCloseReview==="function")lifeLocationDiaryCloseReview();
 lifeLocationRender();
}
function lifeLocationFinish(id,status,position){
 const pending=lifeLocationPending;
 if(!pending||pending.id!==id)return false;
 if(!(pending.review?lifeExpenseLocationEligible(pending.review):lifeLocationEligible())||lifeLocationAccount()!==pending.account){lifeLocationReset();return false}
 lifeLocationClearPending(false);
 const fix=status==="ok"?globalThis.LifeLocationCore?.normalizePosition(position,Date.now()):null;
 const message=fix?(fix.accuracy>50?"Approximate location received. Not saved.":"Location received. Not saved."):status==="ok"?"No valid fresh location received. Try again.":({
   denied:"Location access was not granted. You can retry or change device permissions.",
   timeout:"Location request timed out. Try again where reception is better.",
   cancelled:"Location request cancelled.",
   unavailable:"Location is unavailable. Check the device location service and try again."
 })[status]||"Location is unavailable. Try again.";
 if(pending.review){
  const review=pending.review;review.locationStatus=message;
  if(fix){review.locationDraft=fix;review.locationChange="replace";review.locationRevision++}
 }else{lifeLocationPreview=fix;lifeLocationPreviewAccount=fix?pending.account:null;lifeLocationStatus=message}
 lifeLocationRender();return !!fix;
}
function lifeLocationNativeResult(id,result){
 if(typeof lifeRouteNativeResult==="function"&&lifeRouteNativeResult(id,result))return true;
 if(lifeLocationPending?.source!=="native"||lifeLocationPending.id!==id)return false;
 if(!result||typeof result!=="object")return lifeLocationFinish(id,"unavailable",null);
 return lifeLocationFinish(id,result.status,result.status==="ok"?result:null);
}
function lifeLocationRequest(event,review=null){
 // The real control must be pressed; no automatic request on startup, restore,
 // navigation, permission grant, a timer or an E.V.A. review.
 if(!event?.isTrusted||!(review?lifeExpenseLocationEligible(review):lifeLocationEligible())||lifeLocationPending)return false;
 let id;
 try{id=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")}catch(error){lifeLocationReset("Could not start a secure location request.");return false}
 const account=lifeLocationAccount();if(account===null)return false;
 const native=typeof window.LifeExpAndroid?.requestLocationFix==="function"&&typeof window.LifeExpAndroid?.cancelLocationFix==="function";
 if(review){review.locationStatus="Waiting for a single location fix…";review.locationRevision++}else{lifeLocationPreview=null;lifeLocationPreviewAccount=null;lifeLocationStatus="Waiting for a single location fix…"}
 const pending={id,account,review,source:native?"native":"browser",timer:null};
 lifeLocationPending=pending;
 pending.timer=setTimeout(()=>{
  if(lifeLocationPending!==pending)return;
  lifeLocationClearPending(true);if(review){review.locationStatus="Location request timed out. No reading was saved."}else{lifeLocationPreview=null;lifeLocationStatus="Location request timed out. No reading was saved."}lifeLocationRender();
 },31000);
 lifeLocationRender();
 try{
  if(native){window.LifeExpAndroid.requestLocationFix(id);return true}
  if(!navigator.geolocation?.getCurrentPosition)return lifeLocationFinish(id,"unavailable",null);
  navigator.geolocation.getCurrentPosition(pos=>lifeLocationFinish(id,"ok",pos),error=>lifeLocationFinish(id,error?.code===1?"denied":error?.code===3?"timeout":"unavailable",null),{enableHighAccuracy:false,maximumAge:0,timeout:28000});
  return true;
 }catch(error){return lifeLocationFinish(id,"unavailable",null)}
}
function lifeLocationDiscard(){
 if(lifeLocationEligible())lifeLocationReset(lifeLocationPending?"Location request cancelled.":"Location reading discarded.");
}
function lifeLocationScreenChanged(id){
 const review=lifeExpenseLocationReview();if(id!=="settingsScreen"||lifeLocationPending?.review||review?.locationChange&&review.locationScreen!==id)lifeLocationReset();
 else lifeLocationRender();
}
document.addEventListener("visibilitychange",()=>{
 if(document.hidden)lifeLocationReset();
 else lifeLocationRender();
});
window.addEventListener("pagehide",()=>lifeLocationReset());
window.addEventListener("storage",event=>{
 if(typeof lifeIsLocalStorageEvent==="function"&&lifeIsLocalStorageEvent(event)&&[KEY_LOGIN,KEY_ACCOUNT,null].includes(event.key))lifeLocationReset();
});

// Expense tags are embedded on the exact transaction row in the existing
// finance write, not stored as a second map keyed by account or transaction ID.
function lifeExpenseLocationReview(){return typeof cfTransactionReview!=="undefined"&&cfTransactionReview?.kind==="regular"?cfTransactionReview:null}
function lifeExpenseLocationInit(review){
 review.locationAccount=lifeLocationAccount();review.locationChange="keep";review.locationDraft=null;review.locationRevision=0;review.locationStatus="";review.locationScreen=typeof activeScreenId!=="undefined"?activeScreenId:null;
 lifeExpenseLocationRender();
}
function lifeExpenseLocationMarkup(){
 return '<section class="location-expense field full-width" id="cfExpenseLocation"><label>Expense location (optional)</label><p class="small">Capture your current location only if you choose. It is not proof of where a past purchase occurred. The tag stays on this transaction and is saved only when you save the transaction.</p><p class="small" id="cfExpenseLocationStatus" role="status"></p><div id="cfExpenseLocationFix" class="small" hidden></div><div class="cashflow-form-actions"><button class="secondary" type="button" id="cfExpenseLocationStart" onclick="lifeExpenseLocationStart(event)">Check current location</button><button class="secondary" type="button" id="cfExpenseLocationRemove" onclick="lifeExpenseLocationRemove(event)">Remove tag</button></div></section>';
}
function lifeExpenseLocationEligible(review){
 return !!review&&review===lifeExpenseLocationReview()&&typeof cfReviewIsLive==="function"&&cfReviewIsLive(review)&&!review.blocked&&!document.hidden&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)&&!(typeof cfTransactionSaving!=="undefined"&&cfTransactionSaving)&&lifeLocationAccount()!==null&&review.locationAccount===lifeLocationAccount()&&review.locationScreen===activeScreenId&&document.getElementById("cfFormType")?.value==="expense";
}
function lifeExpenseLocationEffective(review){
 if(!review)return undefined;
 if(review.locationChange==="remove")return undefined;
 if(review.locationChange==="replace")return review.locationDraft;
 return review.old?.locationTag;
}
function lifeExpenseLocationRender(){
 const review=lifeExpenseLocationReview(),box=document.getElementById("cfExpenseLocation");if(!review?.locationChange||!box)return;
 const start=document.getElementById("cfExpenseLocationStart"),remove=document.getElementById("cfExpenseLocationRemove"),status=document.getElementById("cfExpenseLocationStatus"),display=document.getElementById("cfExpenseLocationFix");if(!start||!remove||!status||!display)return;
 const eligibleAccount=review.locationAccount!==null&&review.locationAccount===lifeLocationAccount()&&review.locationScreen===activeScreenId&&cfReviewIsLive(review)&&!document.hidden;const expense=document.getElementById("cfFormType")?.value==="expense",fix=eligibleAccount?lifeExpenseLocationEffective(review):undefined,hasTag=fix!==undefined,pending=lifeLocationPending?.review===review,valid=LifeLocationCore.validStoredFix(fix);
 box.hidden=!eligibleAccount||!expense&&!hasTag&&!pending;
 start.disabled=!lifeExpenseLocationEligible(review)||!!lifeLocationPending;
 remove.disabled=(!hasTag&&!pending)||!review.form?.isConnected||review.locationAccount!==lifeLocationAccount()||!!cfTransactionSaving;
 remove.textContent=pending?"Cancel location request":review.locationChange==="replace"?"Discard new location":"Remove tag";
 display.hidden=!valid;display.textContent=valid?fix.latitude.toFixed(6)+", "+fix.longitude.toFixed(6)+" · ±"+fix.accuracy+" m · captured "+new Date(fix.timestamp).toLocaleString():"";
 status.textContent=pending?"Waiting for a single location fix…":!expense&&hasTag?"Remove the location tag before changing to income.":hasTag&&!valid?"Stored tag cannot be verified. Remove it explicitly before saving.":review.locationStatus||(hasTag?"Saved location tag.":"No location attached.");
}
function lifeExpenseLocationStart(event){const review=lifeExpenseLocationReview();return review?lifeLocationRequest(event,review):false}
function lifeExpenseLocationRemove(event){
 const review=lifeExpenseLocationReview();if(!event?.isTrusted||!review||!cfReviewIsLive(review)||review.locationAccount!==lifeLocationAccount()||review.locationScreen!==activeScreenId||document.hidden||cfTransactionSaving||(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy))return;
 if(lifeLocationPending?.review===review){lifeLocationClearPending(true);review.locationStatus="Location request cancelled."}
 else if(review.locationChange==="replace"){review.locationChange="keep";review.locationDraft=null;review.locationStatus="New reading discarded."}
 else{review.locationChange="remove";review.locationDraft=null;review.locationStatus="Location tag will be removed when you save."}
 review.locationRevision++;lifeExpenseLocationRender();
}
function lifeExpenseLocationTypeChanged(){
 const review=lifeExpenseLocationReview();if(review?.locationChange){review.locationRevision++;if(lifeLocationPending?.review===review&&!lifeExpenseLocationEligible(review)){lifeLocationClearPending(true);review.locationStatus="Location request cancelled."}}
 lifeExpenseLocationRender();
}
function lifeExpenseLocationClose(){if(lifeLocationPending?.review)lifeLocationClearPending(true)}
function lifeExpenseLocationForSave(review,type){
 const fix=lifeExpenseLocationEffective(review);
 if(lifeLocationPending?.review===review)return {ok:false,message:"Wait for the location check or cancel it before saving."};
 if(fix!==undefined&&(type!=="expense"||!LifeLocationCore.validStoredFix(fix)))return {ok:false,message:"Remove the invalid or inapplicable location tag before saving."};
 if((fix!==undefined||review.locationChange==="remove")&&(!review.locationAccount||review.locationAccount!==lifeLocationAccount()||document.hidden||review.locationScreen!==activeScreenId))return {ok:false,message:"Location review expired. Reopen this transaction before saving."};
 return {ok:true,fix,revision:review.locationRevision};
}
function lifeExpenseLocationStillReviewed(review,revision){return review.locationRevision===revision&&(!review.locationAccount||review.locationAccount===lifeLocationAccount()&&review.locationScreen===activeScreenId&&!document.hidden)}
