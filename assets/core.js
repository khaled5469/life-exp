function lifeDateToday(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}

/* STORAGE KEYS */
const KEY_ACCOUNT="life_exp_account";
const KEY_PROFILE="life_exp_profile_data";
const KEY_CARDS="life_exp_custom_cards";
const KEY_PROFILE_CARDS="life_exp_profile_custom_cards";
const KEY_FINANCE_CARDS="life_exp_finance_custom_cards";
const KEY_LOGIN="life_exp_logged_in";
const KEY_THEME="life_exp_theme";

/* SAFE LOCAL STORAGE ACCESS */
function storageGet(key){
  try{return window.localStorage.getItem(key)}
  catch(error){console.warn("LIFE EXP could not read local storage:",error);return null}
}
function storageSet(key,value){
  try{window.localStorage.setItem(key,value);return true}
  catch(error){console.error("LIFE EXP could not save local data:",error);return false}
}
function storageRemove(key){
  try{window.localStorage.removeItem(key);return true}
  catch(error){console.error("LIFE EXP could not remove local data:",error);return false}
}

let selectedAvatar="male";
let editorReturn="dashboard";

const defaultProfile={
  name:"My Profile",headline:"",bio:"",location:"Malaysia",
  height:"",weight:"",bloodType:"",dateOfBirth:"",interests:"",goals:"",achievements:"",
  avatar:"male"
};

const PROFILE_BLOOD_TYPES=["","A+","A-","B+","B-","AB+","AB-","O+","O-"];
function profileBloodTypeValue(value){return PROFILE_BLOOD_TYPES.includes(value)?value:""}

/* STORAGE */
function getProfile(){
  try{
    const saved=JSON.parse(storageGet(KEY_PROFILE)||"{}");
    return {...defaultProfile,...saved};
  }catch(e){return {...defaultProfile}}
}
function saveProfileData(p){
  try{
    const bytes=JSON.stringify(p);
    if(typeof bytes!=="string"||!storageSet(KEY_PROFILE,bytes)||window.localStorage.getItem(KEY_PROFILE)!==bytes)return false;
  }catch(error){return false}
  if(activeScreenId==="healthScreen")loadHealthMeasurements();
  return true;
}
function getCards(scope="dashboard"){
  const key=scope==="profile"?KEY_PROFILE_CARDS:scope==="finance"?KEY_FINANCE_CARDS:KEY_CARDS;
  try{
    const cards=JSON.parse(storageGet(key)||"[]");
    return Array.isArray(cards)?cards:[];
  }catch(e){return []}
}
function saveCards(cards,scope="dashboard"){
  const key=scope==="profile"?KEY_PROFILE_CARDS:scope==="finance"?KEY_FINANCE_CARDS:KEY_CARDS;
  storageSet(key,JSON.stringify(cards));
}
function initializeProfileCards(){
  if(storageGet(KEY_PROFILE_CARDS)!==null)return;
  saveCards(getCards("dashboard"),"profile");
}
/* Reversible profile presentation preferences. They never delete records,
 * change watch connection settings or grant E.V.A. access. Old profiles show both. */
function lifeModulePrefsValid(value){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===2&&Object.hasOwn(value,"finance")&&Object.hasOwn(value,"health")&&typeof value.finance==="boolean"&&typeof value.health==="boolean";
}
function lifeModulePrefsFromProfile(profile){
 const value=profile?.modules;
 return lifeModulePrefsValid(value)?{finance:value.finance,health:value.health}:{finance:true,health:true};
}
function lifeModulePrefs(){return lifeModulePrefsFromProfile(getProfile())}
function lifeModuleEnabled(module){return lifeModulePrefs()[module]!==false}
const LIFE_FEATURE_PARENT=Object.freeze({debt:"finance",planner:"finance",nutrition:"health",workouts:"health",watch:"health"});
const LIFE_FEATURE_LABELS=Object.freeze({debt:"Debt",planner:"Financial planner",nutrition:"Nutrition",workouts:"Workouts",watch:"Smartwatch"});
function lifeFeaturePrefsValid(value){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(LIFE_FEATURE_PARENT).length&&Object.keys(LIFE_FEATURE_PARENT).every(key=>Object.hasOwn(value,key)&&typeof value[key]==="boolean");
}
function lifeFeaturePrefsFromProfile(profile){
 const value=profile?.features;
 return lifeFeaturePrefsValid(value)?{...value}:Object.fromEntries(Object.keys(LIFE_FEATURE_PARENT).map(key=>[key,true]));
}
function lifeFeatureVisible(feature,modules,features){
 return Object.hasOwn(LIFE_FEATURE_PARENT,feature)&&modules[LIFE_FEATURE_PARENT[feature]]!==false&&features[feature]!==false;
}
function lifeFeatureEnabled(feature){
 const profile=getProfile();return lifeFeatureVisible(feature,lifeModulePrefsFromProfile(profile),lifeFeaturePrefsFromProfile(profile));
}
function lifeScreenFeature(id){
 if(id==="debtScreen")return "debt";
 if(id==="plannerScreen")return "planner";
 if(id==="healthMealHistoryScreen")return "nutrition";
 if(id==="healthRouteScreen")return "workouts";
 if(typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(id))return "watch";
 return null;
}
function lifeScreenModule(id){
 if(["financeScreen","cashFlowScreen","cashFlowAccountManagerScreen","cashFlowHistoryScreen","debtScreen","plannerScreen"].includes(id))return "finance";
 if(["healthScreen","healthMealHistoryScreen","healthRouteScreen"].includes(id)||(typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(id)))return "health";
 return null;
}
function lifeRenderModuleVisibility(){
 const profile=getProfile(),prefs=lifeModulePrefsFromProfile(profile),features=lifeFeaturePrefsFromProfile(profile),visible=key=>lifeFeatureVisible(key,prefs,features);
 document.querySelectorAll("[data-life-module]").forEach(el=>el.classList.toggle("life-module-hidden",prefs[el.dataset.lifeModule]===false));
 for(const module of ["finance","health"]){
  const button=document.getElementById("lifeModule"+(module==="finance"?"Finance":"Health"));
  if(button){
   button.setAttribute("aria-pressed",String(prefs[module]));
   button.querySelector(".life-module-state").textContent=prefs[module]?"Visible":"Hidden";
  }
 }
 document.querySelectorAll("[data-life-feature]").forEach(el=>el.classList.toggle("life-feature-hidden",!visible(el.dataset.lifeFeature)));
 document.querySelectorAll("[data-life-any-features]").forEach(el=>el.classList.toggle("life-feature-hidden",!el.dataset.lifeAnyFeatures.split(",").some(visible)));
 for(const feature of Object.keys(LIFE_FEATURE_PARENT)){
  const button=document.getElementById("lifeFeature"+feature[0].toUpperCase()+feature.slice(1));
  if(button){button.setAttribute("aria-pressed",String(features[feature]));button.querySelector(".life-module-state").textContent=features[feature]?"Visible":"Hidden"}
 }
 const healthTabs=document.querySelector("#healthScreen .health-tab-strip");
 if(healthTabs)healthTabs.dataset.visibleTabs=String(1+["nutrition","workouts","watch"].filter(visible).length);
 const telemetry=document.querySelector(".mission-grid");
 if(telemetry)telemetry.dataset.moduleColumns=String((visible("watch")?3:0)+(visible("nutrition")?1:0));
 const actions=document.querySelector(".mission-actions");
 if(actions){const count=(prefs.finance?2:0)+(visible("nutrition")?1:0);actions.classList.toggle("life-module-hidden",count===0);actions.dataset.moduleColumns=String(count)}
}
function lifeToggleModule(module){
 if(!["finance","health"].includes(module)||activeScreenId!=="settingsScreen"||storageGet(KEY_LOGIN)!=="true")return false;
 try{
  const storage=window.localStorage,raw=storage.getItem(KEY_PROFILE),account=storage.getItem(KEY_ACCOUNT);
  const profile=raw===null?null:JSON.parse(raw);
  if(!profile||typeof profile!=="object"||Array.isArray(profile)||!account)throw Error("Profile unavailable");
  if(Object.hasOwn(profile,"modules")&&!lifeModulePrefsValid(profile.modules))throw Error("Invalid preferences");
  const modules=lifeModulePrefsFromProfile(profile);modules[module]=!modules[module];
  const next=JSON.stringify({...profile,modules});
  if(storage.getItem(KEY_PROFILE)!==raw||storage.getItem(KEY_ACCOUNT)!==account||storage.getItem(KEY_LOGIN)!=="true")throw Error("Profile changed");
  if(!storageSet(KEY_PROFILE,next)||storage.getItem(KEY_PROFILE)!==next)throw Error("Save not confirmed");
  lifeRenderModuleVisibility();
  if(typeof evaLearningRender==="function")evaLearningRender();
  lifeToast((module==="finance"?"Finance":"Health")+(modules[module]?" is visible.":" is hidden. Your records are kept."));
  return true;
 }catch(error){lifeToast("Could not confirm the module preference. Your finance and health records were not changed.");lifeRenderModuleVisibility();return false}
}

function lifeToggleFeature(feature){
 if(!Object.hasOwn(LIFE_FEATURE_PARENT,feature)||activeScreenId!=="settingsScreen"||storageGet(KEY_LOGIN)!=="true")return false;
 try{
  const storage=window.localStorage,raw=storage.getItem(KEY_PROFILE),account=storage.getItem(KEY_ACCOUNT),profile=raw===null?null:JSON.parse(raw);
  if(!profile||typeof profile!=="object"||Array.isArray(profile)||!account)throw Error("Profile unavailable");
  if(Object.hasOwn(profile,"features")&&!lifeFeaturePrefsValid(profile.features)||Object.hasOwn(profile,"modules")&&!lifeModulePrefsValid(profile.modules))throw Error("Invalid preferences");
  if(lifeModulePrefsFromProfile(profile)[LIFE_FEATURE_PARENT[feature]]===false)return false;
  const features=lifeFeaturePrefsFromProfile(profile);features[feature]=!features[feature];
  const next=JSON.stringify({...profile,features});
  if(storage.getItem(KEY_PROFILE)!==raw||storage.getItem(KEY_ACCOUNT)!==account||storage.getItem(KEY_LOGIN)!=="true")throw Error("Profile changed");
  if(!storageSet(KEY_PROFILE,next)||storage.getItem(KEY_PROFILE)!==next)throw Error("Save not confirmed");
  lifeRenderModuleVisibility();if(typeof evaLearningRender==="function")evaLearningRender();lifeToast(LIFE_FEATURE_LABELS[feature]+(features[feature]?" is visible.":" is hidden. Your records are kept."));return true;
 }catch(error){lifeToast("Could not confirm the feature preference. Your finance and health records were not changed.");lifeRenderModuleVisibility();return false}
}

/* NAVIGATION */
let activeScreenId=null;
let screenHistoryInitialized=false;

function showScreen(id,options={}){
  if(id!=="loginScreen"&&storageGet(KEY_LOGIN)!=="true")id="loginScreen";
  const module=lifeScreenModule(id);
  if(module&&!lifeModuleEnabled(module))id="dashboardScreen";
  else{const feature=lifeScreenFeature(id);if(feature&&!lifeFeatureEnabled(feature))id=module==="finance"?"financeScreen":"healthScreen"}
  const target=document.getElementById(id);
  if(!target){
    console.error("Screen not found:",id);
    return;
  }

  const watchDetail=typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(id);
  if(!options.fromHistory&&id!==activeScreenId){
    const state={lifeExpScreen:id};
    if(id==="healthMealHistoryScreen"&&activeScreenId==="healthScreen")state.mealHistoryReturn=true;
    if(watchDetail&&activeScreenId==="healthScreen"&&typeof healthTab!=="undefined"&&healthTab==="watch")state.watchReturnHub=true;
    if(!screenHistoryInitialized){
      history.replaceState(state,"",location.href);
      screenHistoryInitialized=true;
    }else{
      history.pushState(state,"",location.href);
    }
  }

  document.querySelectorAll(".screen").forEach(screen=>{
    screen.classList.remove(
      "active",
      "nav-exit-left",
      "nav-exit-right",
      "nav-enter-from-left",
      "nav-enter-from-right"
    );
  });

  target.classList.add("active");
  activeScreenId=id;
  lifeRenderModuleVisibility();
  if(id==="healthScreen"&&typeof healthTab!=="undefined"&&healthTab!=="overview"&&!lifeFeatureEnabled(healthTab))setHealthTab("overview");
  if(watchDetail&&typeof setHealthTab==="function")setHealthTab("watch");
  if((id==="healthScreen"||watchDetail)&&typeof healthRefreshSelectedView==="function")healthRefreshSelectedView();
  if(id==="healthMealHistoryScreen"&&typeof renderHealthMealHistory==="function"){renderHealthMealHistory();document.getElementById("healthMealHistoryTitle")?.focus({preventScroll:true});}
  if(id==="dashboardScreen"&&typeof renderMissionDashboard==="function")renderMissionDashboard();
  if(id==="financeScreen"&&typeof renderMcFinanceHub==="function")renderMcFinanceHub();
  if(id==="debtScreen"&&typeof renderDebts==="function")renderDebts();
  updateBottomNavigation(id);
  if(typeof evaLearningView==="function")evaLearningView(id);
  if(typeof lifeLocationScreenChanged==="function")lifeLocationScreenChanged(id);
  if(typeof lifeRouteScreenChanged==="function")lifeRouteScreenChanged(id);
  window.scrollTo(0,0);
  if(watchDetail)document.getElementById(id+"Title")?.focus({preventScroll:true});
}

function lifeIsLocalStorageEvent(event){
 try{return event.storageArea===window.localStorage}catch(e){return false}
}
window.addEventListener("storage",event=>{
 if(lifeIsLocalStorageEvent(event)&&(event.key===KEY_LOGIN||event.key===null)&&storageGet(KEY_LOGIN)!=="true"){
  if(typeof healthWaterDraftReset==="function")healthWaterDraftReset();watchVerificationReset();autoWatchResetEvidence();cfCloseModal();lifeCloseDialog(null);showLogin();showScreen("loginScreen");
 }
});
window.addEventListener("popstate",event=>{
  /* Keep Back on the dashboard from navigating into an older LIFE EXP screen.
     Android users can use the Home gesture/button to leave the installed app. */
  if(activeScreenId==="dashboardScreen"&&storageGet(KEY_LOGIN)==="true"){
    history.pushState({lifeExpScreen:"dashboardScreen"},"",location.href);
    return;
  }
  let previousScreen=event.state&&event.state.lifeExpScreen;
  if(!previousScreen||!document.getElementById(previousScreen)){
    previousScreen=storageGet(KEY_LOGIN)==="true"?"dashboardScreen":"loginScreen";
  }
  const returnFromMeals=activeScreenId==="healthMealHistoryScreen"&&previousScreen==="healthScreen";
  if(returnFromMeals&&typeof setHealthTab==="function")setHealthTab("nutrition");
  const returnFromWatch=typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(activeScreenId)&&previousScreen==="healthScreen";
  if(returnFromWatch&&typeof setHealthTab==="function")setHealthTab("watch");
  showScreen(previousScreen,{fromHistory:true});
  if(returnFromMeals&&activeScreenId==="healthScreen")document.getElementById("healthDiaryHistoryButton")?.focus({preventScroll:true});
  if(returnFromWatch&&activeScreenId==="healthScreen")document.getElementById("watchFunctionsHeading")?.focus({preventScroll:true});
});

window.addEventListener("storage",event=>{
 if(!lifeIsLocalStorageEvent(event)||event.key!==KEY_PROFILE||storageGet(KEY_LOGIN)!=="true")return;
 let before,after,beforeFeatures,afterFeatures;
 try{
  const oldProfile=JSON.parse(event.oldValue||"null"),newProfile=JSON.parse(event.newValue||"null");
  before=lifeModulePrefsFromProfile(oldProfile);after=lifeModulePrefsFromProfile(newProfile);
  beforeFeatures=lifeFeaturePrefsFromProfile(oldProfile);afterFeatures=lifeFeaturePrefsFromProfile(newProfile);
 }catch(error){return}
 if(before.finance===after.finance&&before.health===after.health&&Object.keys(LIFE_FEATURE_PARENT).every(k=>beforeFeatures[k]===afterFeatures[k]))return;
 lifeRenderModuleVisibility();
 const module=lifeScreenModule(activeScreenId),feature=lifeScreenFeature(activeScreenId),noModal=!document.getElementById("lifeDialogOverlay")&&!document.getElementById("cfModal");
 if(module&&!after[module]&&noModal)showScreen("dashboardScreen");
 else if(feature&&!lifeFeatureVisible(feature,after,afterFeatures)&&noModal)showScreen(module==="finance"?"financeScreen":"healthScreen");
 else if(activeScreenId==="healthScreen"&&healthTab!=="overview"&&!lifeFeatureVisible(healthTab,after,afterFeatures)&&noModal){setHealthTab("overview");healthRefreshSelectedView()}
 else if(activeScreenId==="dashboardScreen")renderMissionDashboard();
 else if(activeScreenId==="evaScreen")renderEvaBriefing();
 else if(activeScreenId==="calendarScreen")renderMainCalendar();
 else if(activeScreenId==="settingsScreen"&&typeof evaLearningRender==="function")evaLearningRender();
});

function updateBottomNavigation(screenId){
  const nav=document.getElementById("bottomNav");
  if(!nav)return;
  const loggedIn=storageGet(KEY_LOGIN)==="true";
  const show=loggedIn&&screenId!=="loginScreen"&&!((screenId==="profileScreen"||screenId==="profileEditorScreen")&&editorReturn==="setup");
  nav.classList.toggle("hidden",!show);
  const profileActive=screenId==="profileScreen";
  const settingsActive=screenId==="settingsScreen"||(screenId==="profileEditorScreen"&&editorReturn==="settings");
  const financeActive=screenId==="financeScreen"||screenId==="cashFlowScreen"||screenId==="cashFlowHistoryScreen"||screenId==="cashFlowAccountManagerScreen"||screenId==="debtScreen"||screenId==="plannerScreen";
  const healthActive=screenId==="healthScreen"||screenId==="healthMealHistoryScreen"||screenId==="healthRouteScreen"||(typeof watchIsDetailScreen==="function"&&watchIsDetailScreen(screenId));
  const evaActive=screenId==="evaHomeScreen";
  const dashboard=document.getElementById("navDashboard");
  const finance=document.getElementById("navFinance");
  const health=document.getElementById("navHealth");
  const eva=document.getElementById("navEva");
  const profile=document.getElementById("navProfile");
  const settings=document.getElementById("navSettings");
  const dashboardActive=!profileActive&&!settingsActive&&!financeActive&&!healthActive&&!evaActive;
  dashboard.classList.toggle("active",dashboardActive);
  finance.classList.toggle("active",financeActive);
  health.classList.toggle("active",healthActive);
  eva.classList.toggle("active",evaActive);
  profile.classList.toggle("active",profileActive);
  settings.classList.toggle("active",settingsActive);
  [dashboard,finance,health,eva,profile,settings].forEach(button=>button.removeAttribute("aria-current"));
  const activeButton=financeActive?finance:healthActive?health:evaActive?eva:profileActive?profile:settingsActive?settings:dashboard;
  activeButton.setAttribute("aria-current","page");
}
function openEvaTab(){
  if(storageGet(KEY_LOGIN)!=="true")return;
  showScreen("evaHomeScreen");
}
function openProfileTab(){
  if(storageGet(KEY_LOGIN)!=="true")return;
  showProfilePage();
}
function openSettingsTab(){
  if(storageGet(KEY_LOGIN)!=="true")return;
  showScreen("settingsScreen");
}
function openFinanceTab(){
  if(storageGet(KEY_LOGIN)!=="true")return;
  showScreen("financeScreen");
}
function openHealthTab(){
  if(storageGet(KEY_LOGIN)!=="true"||!lifeModuleEnabled("health"))return;
  loadHealthMeasurements();
  renderHealthDiary();
  setHealthTab(healthTab);
  showScreen("healthScreen");
}
function healthBmiPoint(value){
  const angle=Math.PI-(Math.max(15,Math.min(45,value))-15)/30*Math.PI;
  return {x:160+128*Math.cos(angle),y:150-128*Math.sin(angle)};
}
function healthBmiColor(value){
  const stops=[{v:15,c:[57,136,232]},{v:18.5,c:[57,136,232]},{v:25,c:[38,162,105]},{v:35,c:[229,181,45]},{v:40,c:[224,82,82]},{v:45,c:[142,37,37]}];
  for(let i=0;i<stops.length-1;i++){
    const a=stops[i],b=stops[i+1];
    if(value<=b.v){const t=Math.max(0,Math.min(1,(value-a.v)/(b.v-a.v)));const rgb=a.c.map((n,j)=>Math.round(n+(b.c[j]-n)*t));return "rgb("+rgb.join(",")+")";}
  }
  return "rgb(142,37,37)";
}
function healthBmiCategory(bmi){
  if(bmi<16)return "Severe underweight";
  if(bmi<17)return "Moderate underweight";
  if(bmi<18.5)return "Mild underweight";
  if(bmi<25)return "Normal";
  if(bmi<30)return "Overweight";
  if(bmi<35)return "Obesity Class I";
  if(bmi<40)return "Obesity Class II";
  return "Obesity Class III";
}
function renderHealthBmi(height,weight){
  const host=document.getElementById("healthBmiContent");
  if(!host)return;
  if(!(height>0&&weight>0)){
    host.innerHTML='<div class="health-bmi-empty">Add your height and weight in Profile to calculate your BMI.</div>';
    return;
  }
  const bmi=weight/Math.pow(height/100,2);
  if(!Number.isFinite(bmi)||bmi<=0){
    host.innerHTML='<div class="health-bmi-empty">Your profile measurements are not valid yet.</div>';
    return;
  }
  const colors={blue:"#3988E8",green:"#26A269",yellow:"#E5B52D",red:"#E05252",darkred:"#8E2525"};
  const marker=healthBmiPoint(Math.max(15,Math.min(45,bmi)));
  const gradientStops=[15,18.5,25,35,40,45].map((value,index)=>{
    const x=healthBmiPoint(value).x;
    const pct=((x-32)/256*100).toFixed(2);
    const color=[colors.blue,colors.blue,colors.green,colors.yellow,colors.red,colors.darkred][index];
    return '<stop offset="'+pct+'%" stop-color="'+color+'"/>';
  }).join("");
  const categories=[
    ["Severe underweight","Below 16.0",colors.blue],["Moderate underweight","16.0–16.9",colors.blue],
    ["Mild underweight","17.0–18.4",colors.blue],["Normal","18.5–24.9",colors.green],
    ["Overweight","25.0–29.9",colors.yellow],["Obesity Class I","30.0–34.9",colors.yellow],
    ["Obesity Class II","35.0–39.9",colors.red],["Obesity Class III","40.0+",colors.darkred]
  ];
  const markerColor=healthBmiColor(bmi);
  host.innerHTML='<svg class="health-bmi-gauge" viewBox="0 0 320 174" role="img" aria-label="Semi-circle BMI gauge, '+bmi.toFixed(1)+' BMI"><defs><linearGradient id="healthBmiGradient" x1="32" y1="150" x2="288" y2="150" gradientUnits="userSpaceOnUse">'+gradientStops+'</linearGradient><filter id="healthBmiGlow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="5"/></filter></defs><path d="M 32 150 A 128 128 0 0 1 288 150" fill="none" stroke="var(--border)" stroke-width="20"/><path d="M 32 150 A 128 128 0 0 1 288 150" fill="none" stroke="url(#healthBmiGradient)" stroke-width="20" stroke-linecap="butt"/><circle cx="'+marker.x.toFixed(2)+'" cy="'+marker.y.toFixed(2)+'" r="13" fill="'+markerColor+'" opacity=".55" filter="url(#healthBmiGlow)"/><circle cx="'+marker.x.toFixed(2)+'" cy="'+marker.y.toFixed(2)+'" r="8" fill="'+markerColor+'" stroke="var(--panel)" stroke-width="3"/><circle cx="'+marker.x.toFixed(2)+'" cy="'+marker.y.toFixed(2)+'" r="3" fill="#FFFFFF"/><text x="25" y="172" fill="var(--muted)" font-size="10">15</text><text x="295" y="172" text-anchor="end" fill="var(--muted)" font-size="10">45+</text></svg><div class="health-bmi-value"><strong>'+bmi.toFixed(1)+'</strong><span>BMI</span></div><div class="health-bmi-status">'+healthBmiCategory(bmi)+'</div><button type="button" class="health-bmi-toggle" aria-expanded="false" onclick="toggleHealthBmiClassification(this)"><span>BMI Classification</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="health-bmi-classification" hidden>'+categories.map(c=>'<div class="health-bmi-class-row"><span class="health-bmi-class-name"><i class="health-bmi-class-dot" style="background:'+c[2]+'"></i>'+c[0]+'</span><span class="health-bmi-class-range">'+c[1]+'</span></div>').join("")+'</div><p class="small" style="margin:14px 0 0;color:var(--muted)">Standard adult BMI ranges are a screening guide, not a diagnosis.</p>';
}
function toggleHealthBmiClassification(button){
  const list=button.nextElementSibling;
  const expanded=button.getAttribute("aria-expanded")==="true";
  button.setAttribute("aria-expanded",String(!expanded));
  list.hidden=expanded;
  button.querySelector("svg").style.transform=expanded?"rotate(0deg)":"rotate(180deg)";
}
function loadHealthMeasurements(){
  const profile=getProfile();
  const height=Number.parseFloat(profile.height);
  const weight=Number.parseFloat(profile.weight);
  const heightEl=document.getElementById("healthHeight");
  const weightEl=document.getElementById("healthWeight");
  if(heightEl)heightEl.textContent=height>0?String(profile.height):"—";
  if(weightEl)weightEl.textContent=weight>0?String(profile.weight):"—";
  renderHealthBmi(height,weight);
}


