/* Explicitly saved local visits only. No background capture, network, learning or automatic writes. */
let lifeLocationDiaryOverlay=null;
function lifeLocationDiaryCloseReview(){
 if(lifeLocationDiaryOverlay?.isConnected)lifeCloseDialog(null);
 lifeLocationDiaryOverlay=null;
}
function lifeLocationDiaryRender(){
 const save=document.getElementById("lifeLocationSaveVisit");
 if(save)save.disabled=!lifeLocationEligible()||!lifeLocationPreview||lifeLocationPreviewAccount!==lifeLocationAccount();
}
function lifeLocationDiaryRead(){
 try{
  const account=lifeLocationAccount();if(account===null||!lifeLocationEligible())return null;
  const raw=window.localStorage.getItem(LIFE_LOCATION_DIARY_KEY),records=raw===null?[]:JSON.parse(raw);
  if(!LifeLocationCore.validDiary(records))return null;
  return {account,raw,records};
 }catch{return null}
}
function lifeLocationDiaryWrite(state,records){
 try{
  if(!state||!LifeLocationCore.validDiary(records)||!lifeLocationEligible()||lifeLocationAccount()!==state.account||window.localStorage.getItem(LIFE_LOCATION_DIARY_KEY)!==state.raw)return false;
  const bytes=JSON.stringify(records);window.localStorage.setItem(LIFE_LOCATION_DIARY_KEY,bytes);
  return window.localStorage.getItem(LIFE_LOCATION_DIARY_KEY)===bytes&&lifeLocationAccount()===state.account;
 }catch{return false}
}
function lifeLocationDiaryDate(fix){
 const d=new Date(fix.timestamp);
 return String(d.getFullYear()).padStart(4,"0")+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function lifeLocationDiaryFilter(records,query){
 const q=String(query||"").trim().toLocaleLowerCase();
 return records.filter(v=>!q||v.label.toLocaleLowerCase().includes(q)||lifeLocationDiaryDate(v.fix).includes(q)).sort((a,b)=>b.fix.timestamp-a.fix.timestamp||a.id.localeCompare(b.id));
}
async function lifeLocationSaveVisit(event){
 if(!event?.isTrusted||!lifeLocationEligible()||!lifeLocationPreview||lifeLocationPreviewAccount!==lifeLocationAccount())return;
 const preview=lifeLocationPreview,account=lifeLocationPreviewAccount;
 const initial=lifeLocationDiaryRead();
 if(!initial){lifeToast("Saved visits could not be read safely. Nothing was changed.");return}
 if(initial.records.length>=LifeLocationCore.MAX_DIARY_VISITS){lifeToast("Location diary is full. Delete a saved visit before saving.");return}
 const form=lifeAskForm("Save reviewed location visit?",[{label:"Visit label (private)",value:"",required:true,placeholder:"e.g. Shopping"}],"Save visit");
 lifeLocationDiaryOverlay=document.getElementById("lifeDialogOverlay");
 const values=await form;
 if(!values)return;
 if(!lifeLocationEligible()||lifeLocationAccount()!==account||lifeLocationPreview!==preview){lifeToast("Location preview is no longer available. Check again.");return}
 let id;try{id=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")}catch{lifeToast("Could not prepare this visit.");return}
 const record={id,label:values[0].trim(),fix:{...preview}};
 if(!LifeLocationCore.validDiaryVisit(record)){lifeToast("Enter a visit label from 1 to 80 characters.");return}
 const state=lifeLocationDiaryRead();
 if(!state||state.account!==account||state.records.length>=LifeLocationCore.MAX_DIARY_VISITS||!lifeLocationDiaryWrite(state,[...state.records,record])){lifeToast("Visit could not be saved. Your reading remains available; review and try again.");return}
 lifeLocationReset("Visit saved on this device.");lifeToast("Location visit saved.");
}
function lifeLocationDiaryOpen(event){
 if(!event?.isTrusted||!lifeLocationEligible())return;
 lifeLocationDiaryShow();
}
function lifeLocationDiaryShow(){
 if(!lifeLocationEligible())return;
 const initial=lifeLocationDiaryRead();if(!initial){lifeToast("Saved visits could not be read safely. Nothing was changed.");return}
 const overlay=lifeOpenDialog("Saved location visits",'<p class="small">Private saved coordinates, labels and local date. Up to '+LifeLocationCore.MAX_DIARY_VISITS+' visits. No automatic history or uploads.</p><label for="lifeLocationDiarySearch" class="small">Search label or date (YYYY-MM-DD)</label><input id="lifeLocationDiarySearch" type="search" placeholder="Search visits" autocomplete="off"><p id="lifeLocationDiaryCount" class="small" role="status"></p><div id="lifeLocationDiaryList" class="cashflow-list"></div>','<div class="life-dialog-actions"><button type="button" class="secondary" id="lifeLocationDiaryClose">Close</button><button type="button" class="danger" id="lifeLocationDiaryClear">Clear all</button></div>');
 lifeLocationDiaryOverlay=overlay;
 const search=overlay.querySelector("#lifeLocationDiarySearch"),list=overlay.querySelector("#lifeLocationDiaryList"),count=overlay.querySelector("#lifeLocationDiaryCount"),clear=overlay.querySelector("#lifeLocationDiaryClear");
 const render=()=>{
  if(!overlay.isConnected)return;
  const current=lifeLocationDiaryRead();if(!current){list.textContent="Saved visits unavailable.";count.textContent="";clear.disabled=true;return}
  const matches=lifeLocationDiaryFilter(current.records,search.value);count.textContent=matches.length+" matching · "+current.records.length+" saved"+(matches.length>50?" · showing first 50; refine search":"");clear.disabled=!current.records.length;
  list.replaceChildren();
  if(!matches.length){list.textContent="No matching visits.";return}
  for(const visit of matches.slice(0,50)){
   const row=document.createElement("div");row.className="account-row";row.style.alignItems="flex-start";
   const copy=document.createElement("span");copy.className="account-row-name";copy.style.minWidth="0";copy.style.overflowWrap="anywhere";
   const title=document.createElement("strong");title.textContent=visit.label;
   const detail=document.createElement("small");detail.textContent=lifeLocationDiaryDate(visit.fix)+" "+new Date(visit.fix.timestamp).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})+" · "+visit.fix.latitude.toFixed(6)+", "+visit.fix.longitude.toFixed(6)+" · ±"+visit.fix.accuracy+" m";
   copy.append(title,detail);
   const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Delete";remove.setAttribute("aria-label","Delete visit "+visit.label);
   remove.addEventListener("click",event=>{if(event.isTrusted&&overlay.isConnected)lifeLocationDiaryDelete(current,visit)});
   row.append(copy,remove);list.append(row);
  }
 };
 search.addEventListener("input",render);overlay.querySelector("#lifeLocationDiaryClose").addEventListener("click",()=>lifeCloseDialog(null));
 clear.addEventListener("click",event=>{if(event.isTrusted&&overlay.isConnected){const state=lifeLocationDiaryRead();if(state?.records.length)lifeLocationDiaryClear(state)}});
 render();
}
async function lifeLocationDiaryDelete(review,visit){
 const confirmation=lifeConfirm("Delete the saved visit called "+visit.label+"?","Delete location visit?");lifeLocationDiaryOverlay=document.getElementById("lifeDialogOverlay");
 if(!await confirmation){if(lifeLocationAccount()===review.account)lifeLocationDiaryShow();return}
 const state=lifeLocationDiaryRead(),current=state?.records.find(v=>v.id===visit.id);
 if(!state||state.account!==review.account||!current||JSON.stringify(current)!==JSON.stringify(visit)||!lifeLocationDiaryWrite(state,state.records.filter(v=>v.id!==visit.id))){lifeToast("Visit changed or could not be deleted. Review again.");lifeLocationDiaryShow();return}
 lifeToast("Visit deleted.");lifeLocationDiaryShow();
}
async function lifeLocationDiaryClear(review){
 const confirmation=lifeConfirm("Clear all "+review.records.length+" saved location visits? This cannot be undone.","Clear location diary?");lifeLocationDiaryOverlay=document.getElementById("lifeDialogOverlay");
 if(!await confirmation){if(lifeLocationAccount()===review.account)lifeLocationDiaryShow();return}
 const state=lifeLocationDiaryRead();
 if(!state||state.account!==review.account||state.raw!==review.raw||!lifeLocationDiaryWrite(state,[])){lifeToast("Saved visits changed or could not be cleared. Review again.");lifeLocationDiaryShow();return}
 lifeToast("Location diary cleared.");lifeLocationDiaryShow();
}
