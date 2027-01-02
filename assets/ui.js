/* CLOSE CARD EDITOR WITH ESCAPE */
document.addEventListener("keydown",event=>{
  if(event.key!=="Escape")return;
  const dashboardEdit=document.getElementById("dashboardEditOverlay");
  if(dashboardEdit&&!dashboardEdit.classList.contains("hidden")){closeDashboardCardEdit();return}
  const dashboardDelete=document.getElementById("dashboardDeleteOverlay");
  if(dashboardDelete&&!dashboardDelete.classList.contains("hidden")){
    cancelDashboardCardDelete();
    return;
  }
  const avatarActions=document.getElementById("avatarActionsOverlay");
  if(avatarActions&&!avatarActions.classList.contains("hidden")){closeAvatarActions();return}
  const coverActions=document.getElementById("coverActionsOverlay");
  if(coverActions&&!coverActions.classList.contains("hidden"))closeCoverActions();

});

function closeCustomizeTip(){
  const tip=document.getElementById("customizeTip");
  if(tip)tip.classList.add("hidden");
  document.body.style.overflow="";
}


let lifeDialogResolver=null,lifeCalendarInputId=null,lifeCalendarMonth=new Date();
function lifeEscape(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function lifeToast(message){let toast=document.getElementById("lifeToast");if(!toast){toast=document.createElement("div");toast.id="lifeToast";toast.className="life-toast";toast.setAttribute("role","status");toast.setAttribute("aria-live","polite");document.body.appendChild(toast)}toast.textContent=String(message||"");toast.classList.add("show");clearTimeout(toast._hideTimer);toast._hideTimer=setTimeout(()=>toast.classList.remove("show"),3200)}
function lifeCloseDialog(value=null){receiptCloseView();const overlay=document.getElementById("lifeDialogOverlay"),dateInput=overlay?.querySelector("#lifeDialogTitle")?.textContent==="Choose date"?document.getElementById(lifeCalendarInputId):null;if(overlay)overlay.remove();document.body.style.overflow=document.getElementById("cfModal")?"hidden":"";if(lifeDialogResolver){const resolve=lifeDialogResolver;lifeDialogResolver=null;resolve(value)}if(dateInput?.dataset.watchDetailDateInput&&dateInput.isConnected)dateInput.focus({preventScroll:true})}
function lifeOpenDialog(title,body,actionsHtml=""){lifeCloseDialog(null);const overlay=document.createElement("div");overlay.id="lifeDialogOverlay";overlay.className="life-dialog-overlay";overlay.innerHTML='<div class="life-dialog" role="dialog" aria-modal="true" aria-labelledby="lifeDialogTitle"><div class="life-dialog-head"><h2 id="lifeDialogTitle">'+lifeEscape(title)+'</h2><button type="button" class="popup-close-button life-dialog-close" aria-label="Close" onclick="lifeCloseDialog(null)">×</button></div><div class="life-dialog-body">'+body+'</div>'+actionsHtml+'</div>';overlay.addEventListener("click",e=>{if(e.target===overlay)lifeCloseDialog(null)});document.body.appendChild(overlay);document.body.style.overflow="hidden";const focus=overlay.querySelector("input,button,select,textarea");if(focus)setTimeout(()=>focus.focus(),30);return overlay}
function lifeConfirm(message,title="Please confirm",multiline=false){lifeOpenDialog(title,'<p style="margin:0'+(multiline?';white-space:pre-line':'')+'">'+lifeEscape(message)+'</p>','<div class="life-dialog-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(false)">Cancel</button><button type="button" class="danger" onclick="lifeCloseDialog(true)">Confirm</button></div>');return new Promise(resolve=>{lifeDialogResolver=resolve})}
function lifeAskForm(title,fields,submitLabel="Save"){const html=fields.map((f,i)=>{const id="lifeAskField"+i,label='<label for="'+id+'">'+lifeEscape(f.label)+'</label>';if(f.type==="select")return '<div class="life-dialog-field">'+label+'<select id="'+id+'">'+f.options.map(o=>'<option value="'+lifeEscape(o.value)+'" '+(String(o.value)===String(f.value)?"selected":"")+'>'+lifeEscape(o.label)+'</option>').join("")+'</select></div>';return '<div class="life-dialog-field">'+label+'<input id="'+id+'" type="'+(f.type||"text")+'" '+(f.min!==undefined?'min="'+f.min+'"':"")+' '+(f.step!==undefined?'step="'+f.step+'"':"")+' '+(f.required?"required":"")+' value="'+lifeEscape(f.value??"")+'" placeholder="'+lifeEscape(f.placeholder||"")+'"></div>'}).join("");const overlay=lifeOpenDialog(title,'<form id="lifeAskForm" novalidate>'+html+'<div class="life-dialog-actions"><button type="button" class="secondary" id="lifeAskCancel">Cancel</button><button type="submit" class="primary">'+lifeEscape(submitLabel)+'</button></div></form>');return new Promise(resolve=>{lifeDialogResolver=resolve;overlay.querySelector("#lifeAskCancel").addEventListener("click",()=>lifeCloseDialog(null));overlay.querySelector("#lifeAskForm").addEventListener("submit",e=>{e.preventDefault();const values=fields.map((f,i)=>overlay.querySelector("#lifeAskField"+i).value);lifeCloseDialog(values)})})}
function lifeSelectSync(select){if(!select||!select._lifeSelectButton)return;const option=select.options[select.selectedIndex];select._lifeSelectButton.textContent=option?option.textContent:"Choose";const menu=select._lifeSelectMenu;if(menu){menu.replaceChildren();Array.from(select.options).forEach((opt,index)=>{const item=document.createElement("button");item.type="button";item.className="life-select-option";item.textContent=opt.textContent;item.setAttribute("aria-selected",String(index===select.selectedIndex));item.addEventListener("click",()=>{select.selectedIndex=index;select.dispatchEvent(new Event("change",{bubbles:true}));lifeSelectSync(select);menu.classList.add("hidden");select._lifeSelectButton.setAttribute("aria-expanded","false")});menu.appendChild(item)})}}
function lifeUpgradeSelect(select){if(!select||select.dataset.lifeSelectReady==="true")return;select.dataset.lifeSelectReady="true";select.classList.add("life-native-select");select.tabIndex=-1;select.setAttribute("aria-hidden","true");const wrap=document.createElement("div");wrap.className="life-select-wrap";select.parentNode.insertBefore(wrap,select);wrap.appendChild(select);const button=document.createElement("button");button.type="button";button.className="life-select-button";button.setAttribute("aria-haspopup","listbox");button.setAttribute("aria-expanded","false");const menu=document.createElement("div");menu.className="life-select-menu hidden";menu.setAttribute("role","listbox");wrap.append(button,menu);select._lifeSelectButton=button;select._lifeSelectMenu=menu;button.addEventListener("click",()=>{const open=!menu.classList.contains("hidden");document.querySelectorAll(".life-select-menu").forEach(m=>m.classList.add("hidden"));document.querySelectorAll(".life-select-button").forEach(b=>b.setAttribute("aria-expanded","false"));if(!open){lifeSelectSync(select);menu.classList.remove("hidden");button.setAttribute("aria-expanded","true")}});select.addEventListener("change",()=>lifeSelectSync(select));lifeSelectSync(select);if(window.MutationObserver){const observer=new MutationObserver(()=>lifeSelectSync(select));observer.observe(select,{childList:true,subtree:true,characterData:true});select._lifeSelectObserver=observer}}
function lifeDateUsesDisplayValue(input){return !!input?.dataset?.watchDetailDateInput||["cfFormDate","debtDue","debtPaymentDate","debtScheduleStart","debtScheduleFirstDue","debtSchedulePaidThrough","debtScheduleHistoryDate","healthDiaryDate","healthMealDate","plannerStartDate","plannerItemDate","plannerItemEnd","healthPlanDate","healthWorkoutDate"].includes(input.id)}
function lifeUpgradeDate(input){if(!input||input.dataset.lifeDateReady==="true")return;input.dataset.lifeDateReady="true";input.type="text";input.readOnly=true;if(lifeDateUsesDisplayValue(input)){input.dataset.lifeDateValue=input.value||"";input.value=input.dataset.lifeDateValue?input.dataset.lifeDateValue.split("-").reverse().join("/"):"";}input.setAttribute("aria-haspopup","dialog");input.setAttribute("aria-label",input.getAttribute("aria-label")||"Choose date");const wrap=document.createElement("div");wrap.className="life-date-wrap";input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);const button=document.createElement("button");button.type="button";button.className="life-date-button";button.textContent="▦";button.setAttribute("aria-label","Open calendar");button.addEventListener("click",()=>lifeOpenCalendar(input.id));wrap.appendChild(button);input.addEventListener("click",()=>lifeOpenCalendar(input.id));if(input.dataset.watchDetailDateInput)input.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();lifeOpenCalendar(input.id)}})}
function lifeUpgradeControls(root=document){root.querySelectorAll("select").forEach(lifeUpgradeSelect);root.querySelectorAll('input[type="date"]').forEach(lifeUpgradeDate)}
function lifeOpenCalendar(inputId){const input=document.getElementById(inputId);if(!input)return;lifeCalendarInputId=inputId;const rawDate=lifeDateUsesDisplayValue(input)?(input.dataset.lifeDateValue||""):input.value;const base=rawDate?new Date(rawDate+"T12:00:00"):new Date();lifeCalendarMonth=new Date(base.getFullYear(),base.getMonth(),1);lifeRenderCalendar()}

function lifeRenderCalendar(){
 const input=document.getElementById(lifeCalendarInputId);if(!input)return;
 const y=lifeCalendarMonth.getFullYear(),m=lifeCalendarMonth.getMonth(),first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),selected=lifeDateUsesDisplayValue(input)?(input.dataset.lifeDateValue||""):input.value,today=lifeDateToday(),watchPastOnly=!!input.dataset.watchDetailDateInput;
 const weekdays=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>'<div class="life-calendar-weekday">'+d+'</div>').join("");let cells="";
 for(let i=0;i<first;i++)cells+='<div class="life-calendar-day empty" aria-hidden="true"></div>';
 for(let d=1;d<=days;d++){const v=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),isToday=v===today;cells+='<button type="button" class="life-calendar-day '+(v===selected?"selected ":"")+(isToday?"today":"")+'" aria-pressed="'+(v===selected)+'" '+(watchPastOnly&&v>today?'disabled title="Future watch date unavailable"':'')+' onclick="lifeChooseCalendarDate(\''+v+'\')">'+d+'</button>'}
 const body='<div class="life-calendar-head"><button type="button" class="secondary life-calendar-year-button" onclick="lifeShiftCalendarYear(-1)" aria-label="Previous year">«</button><button type="button" class="secondary" onclick="lifeShiftCalendar(-1)" aria-label="Previous month">‹</button><strong>'+lifeCalendarMonth.toLocaleDateString("en-MY",{month:"long",year:"numeric"})+'</strong><button type="button" class="secondary" onclick="lifeShiftCalendar(1)" aria-label="Next month">›</button><button type="button" class="secondary life-calendar-year-button" onclick="lifeShiftCalendarYear(1)" aria-label="Next year">»</button></div><div class="life-calendar-grid">'+weekdays+cells+'</div><div class="life-calendar-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Cancel</button><div style="display:flex;gap:7px"><button type="button" class="secondary" onclick="lifeChooseCalendarDate(\''+today+'\')">Today</button><button type="button" class="primary" onclick="lifeChooseCalendarDate(\''+(selected||today)+'\')">Select</button></div></div>';
 const existing=document.getElementById("lifeDialogOverlay");if(existing){const content=existing.querySelector(".life-dialog-body");if(content)content.innerHTML=body}else lifeOpenDialog("Choose date",body);
}
function lifeShiftCalendar(amount){lifeCalendarMonth.setMonth(lifeCalendarMonth.getMonth()+amount);lifeRenderCalendar()}
function lifeShiftCalendarYear(amount){lifeCalendarMonth.setFullYear(lifeCalendarMonth.getFullYear()+amount);lifeRenderCalendar()}
function lifeChooseCalendarDate(value){const input=document.getElementById(lifeCalendarInputId);if(input){if(lifeDateUsesDisplayValue(input)){input.dataset.lifeDateValue=value;input.value=value.split("-").reverse().join("/")}else input.value=value;input.dispatchEvent(new Event("change",{bubbles:true}))}lifeCloseDialog(value)}
document.addEventListener("click",e=>{if(!e.target.closest(".life-select-wrap"))document.querySelectorAll(".life-select-menu").forEach(m=>m.classList.add("hidden"));document.querySelectorAll(".life-select-button").forEach(b=>b.setAttribute("aria-expanded",String(!b.nextElementSibling?.classList.contains("hidden"))))});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){const dialog=document.getElementById("lifeDialogOverlay");if(dialog){lifeCloseDialog(null);return}document.querySelectorAll(".life-select-menu").forEach(m=>m.classList.add("hidden"));document.querySelectorAll(".life-select-button").forEach(b=>b.setAttribute("aria-expanded","false"))}});
if(window.MutationObserver){const lifeControlObserver=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)lifeUpgradeControls(node)})));lifeControlObserver.observe(document.body,{childList:true,subtree:true})}
document.addEventListener("DOMContentLoaded",()=>lifeUpgradeControls());

/* APP STARTUP */
function startApp(){
  loadTheme();
  loadAvatarImage();
  const loggedIn=storageGet(KEY_LOGIN)==="true";
  if(loggedIn){
    if(storageGet(KEY_PROFILE))showDashboard();
    else showProfileSetup();
  }else{
    showLogin();
    showScreen("loginScreen");
  }
}
startApp();
let lifePwaRegistration=null,lifePwaApplying=false;
function lifePwaUpdateLabel(){
 const el=document.getElementById("lifePwaUpdate");
 if(!el||!lifePwaRegistration)return;
 el.classList.remove("hidden");
 const ready=!!lifePwaRegistration.waiting;
 document.getElementById("lifePwaUpdateTitle").textContent=ready?"Update ready":"Check for update";
 document.getElementById("lifePwaUpdateStatus").textContent=ready?"A complete offline update is ready to apply.":"Keep your offline app current.";
}
function lifePwaWatchWorker(worker){
 if(worker)worker.addEventListener("statechange",()=>{if(worker.state==="installed"||worker.state==="activated")lifePwaUpdateLabel()});
}
async function lifePwaCheckUpdate(){
 const reg=lifePwaRegistration;
 if(!reg||lifePwaApplying)return;
 if(!reg.waiting){
  try{await reg.update();lifePwaUpdateLabel();if(!reg.waiting)lifeToast(reg.installing?"Downloading the offline update…":"No new update is ready.")}
  catch(error){lifeToast("Could not check for updates. Your offline app still works.")}
  return;
 }
 if(!await lifeConfirm("Close other LIFE EXP tabs and finish any edits first. Apply the new update and reload now? Your saved records stay on this device.","Apply update?"))return;
 if(!reg.waiting){location.reload();return;}
 lifePwaApplying=true;
 reg.waiting.postMessage({type:"LIFE_EXP_ACTIVATE_UPDATE"});
}
if(!window.LifeExpAndroid&&"serviceWorker" in navigator&&window.isSecureContext){
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(lifePwaApplying)location.reload();else lifePwaUpdateLabel()});
 navigator.serviceWorker.register("./service-worker.js").then(reg=>{
  lifePwaRegistration=reg;lifePwaUpdateLabel();lifePwaWatchWorker(reg.installing);
  reg.addEventListener("updatefound",()=>lifePwaWatchWorker(reg.installing));
 }).catch(error=>console.warn("Offline setup unavailable:",error));
}
