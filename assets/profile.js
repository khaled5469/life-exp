/* LOGIN AND REGISTRATION */
function showRegister(){
  document.getElementById("loginForm").classList.add("hidden");
  document.getElementById("registerForm").classList.remove("hidden");
  message("");
}
function showLogin(){
  document.getElementById("registerForm").classList.add("hidden");
  document.getElementById("loginForm").classList.remove("hidden");
  message("");
}
function message(text){document.getElementById("authMessage").textContent=text}
function pinHex(bytes){return Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,"0")).join("")}
function pinBytes(hex){return Uint8Array.from(hex.match(/../g).map(x=>parseInt(x,16)))}
async function hashPin(pin,saltHex=null){
 if(!window.crypto?.subtle)throw new Error("Secure local PIN hashing is unavailable.");
 const salt=saltHex?pinBytes(saltHex):crypto.getRandomValues(new Uint8Array(16));
 const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:250000,hash:"SHA-256"},material,256);
 return "pbkdf2-v1:"+pinHex(salt)+":"+pinHex(bits);
}
async function verifyLocalPin(pin,saved){
 if(typeof saved!=="string")return false;
 if(/^pbkdf2-v1:[0-9a-f]{32}:[0-9a-f]{64}$/.test(saved))return (await hashPin(pin,saved.split(":")[1]))===saved;
 if(saved.startsWith("plain:"))return saved==="plain:"+pin;
 if(/^[0-9a-f]{64}$/.test(saved)&&window.crypto?.subtle){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pin));return pinHex(digest)===saved}
 return false;
}
let localAuthBusy=false;
async function register(){
  if(localAuthBusy)return;
  const username=document.getElementById("newUsername").value.trim();
  const pin=document.getElementById("newPin").value;
  const confirm=document.getElementById("confirmPin").value;
  if(!username||!/^\d{4,6}$/.test(pin))return message("Enter a username and a 4–6 digit PIN.");
  if(pin!==confirm)return message("PIN confirmation does not match.");
  if(storageGet(KEY_ACCOUNT))return message("An account already exists on this device.");
  let pinHash;localAuthBusy=true;
  try{pinHash=await hashPin(pin)}
  catch(error){return message("Secure account creation is unavailable. Open LIFE EXP in HTTPS or the Android app.")}
  finally{localAuthBusy=false}
  if(storageGet(KEY_ACCOUNT))return message("An account already exists on this device.")
  if(!storageSet(KEY_ACCOUNT,JSON.stringify({username,pinHash}))){
    return message("Your browser could not save account data. Check device storage settings and try again.");
  }
  if(!storageSet(KEY_LOGIN,"true")){
    return message("Your account was created, but the session could not start. Please switch to Login and try again.");
  }
  showProfileSetup();
}
async function login(){
  if(localAuthBusy)return;
  let account;
  try{account=JSON.parse(storageGet(KEY_ACCOUNT)||"null")}
  catch(e){return message("Account data could not be read.")}
  if(!account)return message("No account found. Please create an account.");
  const username=document.getElementById("loginUsername").value.trim();
  const pin=document.getElementById("loginPin").value;
  if(username!==account.username)return message("Incorrect username or PIN.");
  localAuthBusy=true;
  try{
    if(!await verifyLocalPin(pin,account.pinHash))return message("Incorrect username or PIN.");
    if(!account.pinHash.startsWith("pbkdf2-v1:")&&window.crypto?.subtle){
      try{const upgraded=await hashPin(pin);storageSet(KEY_ACCOUNT,JSON.stringify({...account,pinHash:upgraded}))}catch(error){console.warn("Legacy PIN upgrade deferred.")}
    }
  }catch(error){return message("Login security check failed. Please try again.")}
  finally{localAuthBusy=false}
  if(!storageSet(KEY_LOGIN,"true"))return message("Your browser could not save the login session. Check device storage settings and try again.");
  if(!storageGet(KEY_PROFILE))showProfileSetup();
  else showDashboard();
}
function logout(){
  if(typeof healthWaterDraftReset==="function")healthWaterDraftReset();
  watchVerificationReset();autoWatchResetEvidence();
  try{window.LifeExpAndroid?.discardStepPreview?.()}catch(e){}
  cfCloseModal();lifeCloseDialog(null);storageRemove(KEY_LOGIN);
  document.getElementById("loginUsername").value="";
  document.getElementById("loginPin").value="";
  showLogin();
  showScreen("loginScreen");
}

/* PROFILE CREATION AND EDITING */
function showProfileSetup(){
  editorReturn="setup";
  document.getElementById("profileSetupImport").classList.remove("hidden");
  document.getElementById("editorTitle").textContent="Create Your Profile";
  loadEditor();
  updateIdentityHeaders();
  showScreen("profileEditorScreen");
}
function showProfilePage(){
  editorReturn="profile";
  renderProfile();
  showScreen("profileScreen");
  loadCoverGif();
  loadAvatarImage();
}
function editProfile(returnTo="profile"){
  editorReturn=returnTo;
  document.getElementById("profileSetupImport").classList.add("hidden");
  document.getElementById("editorTitle").textContent="Edit Your Profile";
  loadEditor();
  updateIdentityHeaders();
  showScreen("profileEditorScreen");
}
function editProfileFromSettings(){editProfile("settings")}
function profileSaveAlert(){
  let alert=document.getElementById("profileSaveAlert");
  if(!alert){
    const save=document.querySelector('#profileEditorScreen button[onclick="saveProfile()"]');
    if(!save)return null;
    alert=document.createElement("div");
    alert.id="profileSaveAlert";
    alert.setAttribute("role","alert");
    alert.setAttribute("aria-atomic","true");
    alert.className="small";
    alert.style.color="var(--danger)";
    alert.style.overflowWrap="anywhere";
    save.before(alert);
  }
  return alert;
}
function showProfileSaveError(text){
  const alert=profileSaveAlert();
  if(!alert){if(text)lifeToast(text);return}
  alert.style.marginBottom=text?"12px":"0";
  alert.textContent=text;
  if(text)alert.scrollIntoView({block:"nearest"});
}
let profileSetupModuleDraft={finance:true,health:true},profileSetupLearningDraft=true;
function profileRenderSetupModules(){
 const setup=editorReturn==="setup";
 document.getElementById("profileSetupModules")?.classList.toggle("hidden",!setup);
 if(!setup)return;
 for(const module of ["finance","health"]){
  const suffix=module==="finance"?"Finance":"Health";
  document.getElementById("profileSetup"+suffix)?.setAttribute("aria-pressed",String(profileSetupModuleDraft[module]));
  const state=document.getElementById("profileSetup"+suffix+"State");
  if(state)state.textContent=profileSetupModuleDraft[module]?"Visible":"Hidden";
 }
 document.getElementById("profileSetupLearning")?.setAttribute("aria-pressed",String(profileSetupLearningDraft));
 const learningState=document.getElementById("profileSetupLearningState");
 if(learningState)learningState.textContent=profileSetupLearningDraft?"On":"Off";
}
function profileChooseSetupModule(module){
 if(editorReturn!=="setup"||activeScreenId!=="profileEditorScreen"||storageGet(KEY_LOGIN)!=="true"||!["finance","health"].includes(module))return;
 profileSetupModuleDraft={...profileSetupModuleDraft,[module]:!profileSetupModuleDraft[module]};
 profileRenderSetupModules();
}
function profileChooseSetupLearning(){
 if(editorReturn!=="setup"||activeScreenId!=="profileEditorScreen"||storageGet(KEY_LOGIN)!=="true")return;
 profileSetupLearningDraft=!profileSetupLearningDraft;profileRenderSetupModules();
}
let profileEditorBaseline,profileEditorAttempt=null;
function profileEditorRead(){
  const raw=window.localStorage.getItem(KEY_PROFILE);
  const saved=raw===null?{}:JSON.parse(raw);
  if(!saved||typeof saved!=="object"||Array.isArray(saved))throw new Error("Invalid profile");
  return {raw,profile:{...defaultProfile,...saved}};
}
function loadEditor(){
  profileEditorBaseline=undefined;
  profileEditorAttempt=null;
  let p={...defaultProfile};
  try{
    const saved=profileEditorRead();
    profileEditorBaseline=saved.raw;
    p=saved.profile;
    showProfileSaveError("");
  }catch(error){
    showProfileSaveError("Could not load your existing profile. Nothing will be replaced. Check device storage, then reopen this editor.");
  }
  profileSetupModuleDraft=lifeModulePrefsFromProfile(p);
  profileSetupLearningDraft=true;
  profileRenderSetupModules();
  selectedAvatar=p.gender||p.avatar||"male";
  document.getElementById("profileName").value=p.name==="My Profile"?"":p.name;
  document.getElementById("profileHeadline").value=p.headline||"";
  document.getElementById("profileLocation").value=p.location||"";
  document.getElementById("profileDateOfBirth").value=p.dateOfBirth||"";
  document.getElementById("profileDateOfBirth").max=new Date().toISOString().slice(0,10);
  updateProfileAgePreview();
  document.getElementById("profileHeight").value=p.height||"";
  document.getElementById("profileWeight").value=p.weight||"";
  const blood=document.getElementById("profileBloodType");
  blood.value=profileBloodTypeValue(p.bloodType);
  if(blood._lifeSelectButton)lifeSelectSync(blood);
  document.getElementById("profileInterests").value=p.interests||"";
  document.getElementById("profileGoals").value=p.goals||"";
  document.getElementById("profileAchievements").value=p.achievements||"";
  updateAvatarChoices();
}
function calculateProfileAge(dateOfBirth){
  if(!dateOfBirth)return null;
  const parts=dateOfBirth.split("-").map(Number);
  if(parts.length!==3||parts.some(n=>!Number.isFinite(n)))return null;
  const [year,month,day]=parts;
  const today=new Date();
  let age=today.getFullYear()-year;
  if(today.getMonth()+1<month||(today.getMonth()+1===month&&today.getDate()<day))age--;
  return age>=0?age:null;
}
function updateProfileAgePreview(){
  const input=document.getElementById("profileDateOfBirth");
  const output=document.getElementById("profileAgePreview");
  if(!input||!output)return;
  const age=calculateProfileAge(input.value);
  output.textContent="Age: "+(age===null?"—":age+" years");
}
function chooseAvatar(value){selectedAvatar=value;updateAvatarChoices()}
function updateAvatarChoices(){
  document.getElementById("maleChoice").classList.toggle("selected",selectedAvatar==="male");
  document.getElementById("femaleChoice").classList.toggle("selected",selectedAvatar==="female");
  document.getElementById("maleChoice").setAttribute("aria-pressed",String(selectedAvatar==="male"));
  document.getElementById("femaleChoice").setAttribute("aria-pressed",String(selectedAvatar==="female"));
}
function saveProfile(){
  if(activeScreenId!=="profileEditorScreen"||storageGet(KEY_LOGIN)!=="true")return false;
  let old;
  try{
    const saved=profileEditorRead();
    if(profileEditorBaseline===undefined){
      showProfileSaveError("Your original profile could not be loaded. Copy any edits you need, then reopen the editor before saving.");
      return false;
    }
    if(saved.raw!==profileEditorBaseline&&(profileEditorAttempt===null||saved.raw!==profileEditorAttempt)){
      showProfileSaveError("Your saved profile changed while you were editing. Copy any edits you need, then reopen the editor to review the newer profile.");
      return false;
    }
    old=saved.profile;
  }catch(error){
    showProfileSaveError("Could not read your existing profile. No changes were saved. Check device storage and try again; your edits are still here.");
    return false;
  }
  const bloodType=document.getElementById("profileBloodType").value;
  if(!PROFILE_BLOOD_TYPES.includes(bloodType)){showProfileSaveError("Choose a listed blood type or Unknown.");return false}
  const p={
    ...old,
    name:document.getElementById("profileName").value.trim()||"My Profile",
    headline:document.getElementById("profileHeadline").value.trim(),
    location:document.getElementById("profileLocation").value.trim(),
    dateOfBirth:document.getElementById("profileDateOfBirth").value,
    height:document.getElementById("profileHeight").value,
    weight:document.getElementById("profileWeight").value,
    bloodType,
    interests:document.getElementById("profileInterests").value.trim(),
    goals:document.getElementById("profileGoals").value.trim(),
    achievements:document.getElementById("profileAchievements").value.trim(),
    gender:selectedAvatar,avatar:selectedAvatar,columns:5
  };
  if(editorReturn==="setup")p.modules={...profileSetupModuleDraft};
  profileEditorAttempt=JSON.stringify(p);
  if(!saveProfileData(p)){
    showProfileSaveError("Could not confirm your profile was saved. Your edits are still here. Check device storage and try again.");
    return false;
  }
  // New-account learning starts only after the user's visible selection and
  // the exact profile save are confirmed; an old preference is never overwritten.
  if(editorReturn==="setup"&&profileEditorBaseline===null&&profileSetupLearningDraft&&typeof evaLearningInitializeFromSetup==="function")evaLearningInitializeFromSetup(profileEditorAttempt);
  profileEditorBaseline=profileEditorAttempt;
  profileEditorAttempt=null;
  showProfileSaveError("");
  if(editorReturn==="setup")showDashboard();
  else if(editorReturn==="settings"){updateIdentityHeaders();showScreen("settingsScreen")}
  else showProfilePage();
  return true;
}
function backFromEditor(){
  if(editorReturn==="setup")logout();
  else if(editorReturn==="settings")showScreen("settingsScreen");
  else showProfilePage();
}
function avatarEmoji(value){return value==="female"?"👩🏻":"👨🏻"}

/* OPEN PROFILE */
/* ADD PROFILE CARDS */
function renderProfile(){
  updateIdentityHeaders();
  const p=getProfile(),age=lifeValidDate(p.dateOfBirth)?calculateProfileAge(p.dateOfBirth):null;
  const values={mcProfileAge:age??"—",mcProfileLocation:p.location||"—",mcProfileHeight:Number(p.height)>0?p.height:"—",mcProfileWeight:Number(p.weight)>0?p.weight:"—",mcProfileBloodType:profileBloodTypeValue(p.bloodType)||"Unknown",mcProfileGoals:p.goals||"No goals recorded.",mcProfileAchievements:p.achievements||"No achievements recorded."};
  for(const [id,value] of Object.entries(values)){const el=document.getElementById(id);if(el)el.textContent=value}
  initializeProfileCards();
  renderCustomCards();
}

/* PROFILE COVER GIF STORAGE */
let activeCoverGifUrl=null;
function openCoverActions(){
  const overlay=document.getElementById("coverActionsOverlay");
  if(!overlay)return;
  const deleteButton=document.getElementById("deleteCoverGifButton");
  if(deleteButton)deleteButton.disabled=!activeCoverGifUrl;
  overlay.classList.remove("hidden");
  document.body.style.overflow="hidden";
}
function closeCoverActions(){
  const overlay=document.getElementById("coverActionsOverlay");
  if(overlay)overlay.classList.add("hidden");
  document.body.style.overflow="";
}
function handleCoverActionsBackdrop(event){
  if(event.target.id==="coverActionsOverlay")closeCoverActions();
}
function openCoverGifPicker(){
  const picker=document.getElementById("profileCoverGifInput");
  closeCoverActions();
  if(picker)picker.click();
}
function openCoverGifPaste(){
  const panel=document.getElementById("coverGifPastePanel");
  if(panel)panel.classList.remove("hidden");
  const input=document.getElementById("coverGifLinkInput");
  if(input){input.focus();input.select()}
}
async function pasteCoverGifFromClipboard(){
  try{
    if(navigator.clipboard&&navigator.clipboard.readText){
      const value=await navigator.clipboard.readText();
      const input=document.getElementById("coverGifLinkInput");
      if(input){input.value=value.trim();input.focus()}
      if(value.trim())return;
    }
    lifeToast("No link was found in your clipboard. Copy a direct GIF link and paste it into the field.");
  }catch(error){
    const input=document.getElementById("coverGifLinkInput");
    if(input)input.focus();
    lifeToast("Clipboard access was blocked. Tap the field, then use your keyboard's Paste option.");
  }
}
async function handleCoverGifPaste(event){
  const items=event.clipboardData&&event.clipboardData.items;
  if(!items)return;
  for(const item of items){
    if(item.type==="image/gif"){
      event.preventDefault();
      const blob=item.getAsFile();
      if(!blob)return;
      try{
        await saveCoverGifBlob(blob);
        applyCoverGif(blob);
        closeCoverActions();
      }catch(error){lifeToast("The pasted GIF could not be saved on this device.")}
      return;
    }
  }
}
async function useCoverGifLink(){
  const input=document.getElementById("coverGifLinkInput");
  const value=(input&&input.value||"").trim();
  let url;
  try{url=new URL(value)}catch(error){lifeToast("Please paste a valid direct GIF link.");return}
  if(url.protocol!=="https:"&&url.protocol!=="http:"){lifeToast("Please use a web link beginning with https:// or http://.");return}
  if(!/\.gif(?:$|[?#])/i.test(url.href)){
    lifeToast("Please use a direct GIF image link ending in .gif. A GIF page or share page may not work.");
    return;
  }
  try{
    await saveCoverGifBlob(value);
    applyCoverGif(value);
    closeCoverActions();
  }catch(error){
    console.error("LIFE EXP could not save the cover GIF link:",error);
    lifeToast("The GIF link could not be saved. Please try again.");
  }
}
function openCoverDatabase(){
  return new Promise((resolve,reject)=>{
    if(!window.indexedDB)return reject(new Error("This browser does not support persistent cover storage."));
    const request=indexedDB.open("life_exp_media",3);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains("cover"))db.createObjectStore("cover");
      if(!db.objectStoreNames.contains("avatar"))db.createObjectStore("avatar");
      if(!db.objectStoreNames.contains("receipts"))db.createObjectStore("receipts");
    };
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db)};
    request.onblocked=()=>reject(new Error("Close other LIFE EXP tabs and try again."));
    request.onerror=()=>reject(request.error||new Error("Could not open cover storage."));
  });
}
async function saveCoverGifBlob(blob){
  const db=await openCoverDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("cover","readwrite");
    transaction.objectStore("cover").put(blob,"profile-cover-gif");
    transaction.oncomplete=()=>{db.close();resolve()};
    transaction.onerror=()=>{const error=transaction.error;db.close();reject(error||new Error("Could not save the GIF."))};
    transaction.onabort=()=>{const error=transaction.error;db.close();reject(error||new Error("Saving the GIF was cancelled."))};
  });
}
async function readCoverGifBlob(){
  const db=await openCoverDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("cover","readonly");
    const request=transaction.objectStore("cover").get("profile-cover-gif");
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error||new Error("Could not read the saved GIF."));
    transaction.oncomplete=()=>db.close();
    transaction.onerror=()=>db.close();
  });
}
async function deleteCoverGif(){
  if(!activeCoverGifUrl)return;
  try{
    const db=await openCoverDatabase();
    await new Promise((resolve,reject)=>{
      const transaction=db.transaction("cover","readwrite");
      transaction.objectStore("cover").delete("profile-cover-gif");
      transaction.oncomplete=()=>{db.close();resolve()};
      transaction.onerror=()=>{const error=transaction.error;db.close();reject(error||new Error("Could not delete the GIF."))};
      transaction.onabort=()=>{const error=transaction.error;db.close();reject(error||new Error("Deleting the GIF was cancelled."))};
    });
    applyCoverGif(null);
    closeCoverActions();
  }catch(error){
    console.error("LIFE EXP could not delete the profile cover GIF:",error);
    lifeToast("The cover GIF could not be deleted. Please try again.");
  }
}
function applyCoverGif(blob){
  const image=document.getElementById("profileCoverGif");
  if(!image)return;
  if(activeCoverGifUrl&&activeCoverGifUrl.startsWith("blob:"))URL.revokeObjectURL(activeCoverGifUrl);
  activeCoverGifUrl=null;
  if(blob){
    if(typeof blob==="string"){
      activeCoverGifUrl=blob;
    }else{
      activeCoverGifUrl=URL.createObjectURL(blob);
    }
    image.src=activeCoverGifUrl;
    image.classList.remove("hidden");
  }else{
    image.removeAttribute("src");
    image.classList.add("hidden");
  }
}
async function loadCoverGif(){
  try{applyCoverGif(await readCoverGifBlob())}
  catch(error){console.warn("LIFE EXP could not load the profile cover GIF:",error)}
}
async function handleCoverGifChange(event){
  const picker=event.target;
  const file=picker.files&&picker.files[0];
  if(!file)return;
  const isImage=(file.type||"").startsWith("image/");
  if(!isImage){lifeToast("Please choose an image file, such as JPG, PNG, WEBP or GIF.");picker.value="";return}
  try{
    await saveCoverGifBlob(file);
    applyCoverGif(file);
  }catch(error){
    console.error("LIFE EXP could not save the profile cover image:",error);
    lifeToast("The image could not be saved on this device. Please try a smaller image or check your browser storage settings.");
  }finally{picker.value=""}
}


/* PROFILE AVATAR IMAGE STORAGE */
let activeAvatarImageUrl=null;
function openAvatarActions(){
  const overlay=document.getElementById("avatarActionsOverlay");
  if(!overlay)return;
  const deleteButton=document.getElementById("deleteAvatarButton");
  if(deleteButton)deleteButton.disabled=!activeAvatarImageUrl;
  overlay.classList.remove("hidden");
  document.body.style.overflow="hidden";
}
function closeAvatarActions(){
  const overlay=document.getElementById("avatarActionsOverlay");
  if(overlay)overlay.classList.add("hidden");
  document.body.style.overflow="";
}
function handleAvatarActionsBackdrop(event){
  if(event.target.id==="avatarActionsOverlay")closeAvatarActions();
}
function openAvatarCamera(){
  closeAvatarActions();
  const camera=document.getElementById("profileCameraInput");
  if(camera){camera.value="";camera.click();}
}
function openAvatarImagePicker(){
  const picker=document.getElementById("profileAvatarInput");
  closeAvatarActions();
  if(picker)picker.click();
}
async function saveAvatarImageBlob(blob){
  const db=await openCoverDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("avatar","readwrite");
    transaction.objectStore("avatar").put(blob,"profile-avatar-image");
    transaction.oncomplete=()=>{db.close();resolve()};
    transaction.onerror=()=>{const error=transaction.error;db.close();reject(error||new Error("Could not save the avatar image."))};
    transaction.onabort=()=>{const error=transaction.error;db.close();reject(error||new Error("Saving the avatar image was cancelled."))};
  });
}
async function readAvatarImageBlob(){
  const db=await openCoverDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("avatar","readonly");
    const request=transaction.objectStore("avatar").get("profile-avatar-image");
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error||new Error("Could not read the saved avatar image."));
    transaction.oncomplete=()=>db.close();
    transaction.onerror=()=>db.close();
  });
}
function applyAvatarImage(blob){
  if(activeAvatarImageUrl&&activeAvatarImageUrl.startsWith("blob:"))URL.revokeObjectURL(activeAvatarImageUrl);
  activeAvatarImageUrl=null;
  if(blob)activeAvatarImageUrl=URL.createObjectURL(blob);
  updateIdentityHeaders();
}
let avatarImageLoaded=false;
async function loadAvatarImage(){
  if(avatarImageLoaded)return;
  try{
    applyAvatarImage(await readAvatarImageBlob());
    avatarImageLoaded=true;
  }catch(error){console.warn("LIFE EXP could not load the profile avatar image:",error)}
}
async function handleAvatarImageChange(event){
  const picker=event.target;
  const file=picker.files&&picker.files[0];
  if(!file)return;
  if(!(file.type||"").startsWith("image/")){
    lifeToast("Please choose an image file, such as JPG, PNG or WEBP.");
    picker.value="";
    return;
  }
  try{
    await saveAvatarImageBlob(file);
    applyAvatarImage(file);
  }catch(error){
    console.error("LIFE EXP could not save the profile avatar:",error);
    lifeToast("The avatar could not be saved on this device. Please try a smaller image or check your browser storage settings.");
  }finally{picker.value=""}
}
async function deleteAvatarImage(){
  try{
    const db=await openCoverDatabase();
    await new Promise((resolve,reject)=>{
      const transaction=db.transaction("avatar","readwrite");
      transaction.objectStore("avatar").delete("profile-avatar-image");
      transaction.oncomplete=()=>{db.close();resolve()};
      transaction.onerror=()=>{const error=transaction.error;db.close();reject(error||new Error("Could not delete the avatar image."))};
      transaction.onabort=()=>{const error=transaction.error;db.close();reject(error||new Error("Deleting the avatar image was cancelled."))};
    });
    applyAvatarImage(null);
    closeAvatarActions();
  }catch(error){
    console.error("LIFE EXP could not delete the profile avatar:",error);
    lifeToast("The avatar could not be deleted. Please try again.");
  }
}
function setAvatarElement(element,emoji){
  if(!element)return;
  element.replaceChildren();
  if(activeAvatarImageUrl){
    const image=document.createElement("img");
    image.src=activeAvatarImageUrl;
    image.alt="Profile avatar";
    image.className=element.id==="dashAvatar"?"avatar-image":"profile-avatar-image";
    element.appendChild(image);
  }else{
    element.textContent=emoji;
  }
}


/* DASHBOARD AND THEME */
function updateIdentityHeaders(){
  const p=getProfile();
  const name=p.name||"My Profile";
  const avatar=avatarEmoji(p.avatar);
  const dashName=document.getElementById("dashName");
  const dashAvatar=document.getElementById("dashAvatar");
  const coverName=document.getElementById("profileCoverName");
  const coverAboutMe=document.getElementById("profileCoverAboutMe");
  const coverAvatar=document.getElementById("profileCoverAvatar");
  const editorName=document.getElementById("editorHeaderName");
  const editorAvatar=document.getElementById("editorHeaderAvatar");
  if(dashName)dashName.textContent=name;
  setAvatarElement(dashAvatar,avatar);
  if(coverName)coverName.textContent=name;
  if(coverAboutMe){
    const aboutMe=(p.headline||"").trim();
    coverAboutMe.textContent=aboutMe;
    coverAboutMe.classList.toggle("hidden",!aboutMe);
  }
  setAvatarElement(coverAvatar,avatar);
  if(editorName)editorName.textContent=name;
  setAvatarElement(editorAvatar,avatar);
}
function showDashboard(){
  updateIdentityHeaders();
  renderCustomCards();
  showScreen("dashboardScreen");
}
function updateThemeIcon(){
  const isLight=document.body.classList.contains("light");
  const label=isLight?"Switch to dark mode":"Switch to light mode";
  document.querySelectorAll(".theme-toggle").forEach(toggle=>{
    toggle.setAttribute("aria-label",label);
    toggle.setAttribute("title",label);
  });
}
function updateThemeColor(){
  const light=document.body.classList.contains("light");
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute("content",light?"#eef3f8":"#0b1220");
  try{if(window.LifeExpAndroid&&typeof window.LifeExpAndroid.setSystemBars==="function")window.LifeExpAndroid.setSystemBars(light)}catch(error){console.warn("Android theme update unavailable",error)}
}
function applyThemeAppearance(light){
  document.body.classList.toggle("light",light);
  updateThemeColor();
  updateThemeIcon();
  updateThemeChoices();
}
function toggleTheme(){
  const light=document.body.classList.toggle("light");
  storageSet(KEY_THEME,light?"light":"dark");
  updateThemeColor();
  updateThemeIcon();
  updateThemeChoices();
}
function setThemeChoice(theme){
  if(!["light","dark","system"].includes(theme))return;
  storageSet(KEY_THEME,theme);
  if(theme==="system"){
    const prefersLight=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches;
    applyThemeAppearance(!!prefersLight);
  }else{
    applyThemeAppearance(theme==="light");
  }
}
function updateThemeChoices(){
  const selected=storageGet(KEY_THEME)||"dark";
  [["light","lightThemeChoice"],["dark","darkThemeChoice"],["system","systemThemeChoice"]].forEach(([mode,id])=>{
    const choice=document.getElementById(id);
    if(choice)choice.setAttribute("aria-pressed",String(selected===mode));
  });
}
function loadTheme(){
  const mode=storageGet(KEY_THEME)||"dark";
  const prefersLight=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches;
  applyThemeAppearance(mode==="system"?!!prefersLight:mode==="light");
  if(window.matchMedia){
    const media=window.matchMedia("(prefers-color-scheme: light)");
    if(media.addEventListener){
      media.addEventListener("change",event=>{
        if(storageGet(KEY_THEME)==="system")applyThemeAppearance(event.matches);
      });
    }else if(media.addListener){
      media.addListener(event=>{
        if(storageGet(KEY_THEME)==="system")applyThemeAppearance(event.matches);
      });
    }
  }
}

/* DASHBOARD CARD MANAGEMENT */
let dashboardCustomizing=false,profileCustomizing=false,financeCustomizing=false,editingDashboardCardId=null,editingDashboardCardScope="dashboard",dashboardDragState=null;
let cardDetailReturnScreen="dashboardScreen";
function returnFromCardDetail(){showScreen(cardDetailReturnScreen)}
function openSection(identifier,scope="dashboard"){
  const card=getCards(scope).find(item=>String(item.id)===String(identifier)||item.title===identifier);if(!card)return;
  cardDetailReturnScreen=scope==="finance"?"financeScreen":scope==="profile"?"profileScreen":"dashboardScreen";
  document.getElementById("dashboardDetailIcon").textContent=card.icon||"⭐";
  document.getElementById("dashboardDetailTitle").textContent=card.title||"Untitled";
  document.getElementById("dashboardDetailDescription").textContent=card.description||"Your personal tracker.";
  showScreen("dashboardCardDetailScreen");
}
function toggleDashboardCustomize(scope="dashboard"){
  const isProfile=scope==="profile",isFinance=scope==="finance";
  if(isProfile)profileCustomizing=!profileCustomizing;
  else if(isFinance)financeCustomizing=!financeCustomizing;
  else dashboardCustomizing=!dashboardCustomizing;
  const active=isProfile?profileCustomizing:isFinance?financeCustomizing:dashboardCustomizing;
  const button=document.getElementById(isProfile?"profileCustomizeButton":isFinance?"financeCustomizeButton":"dashboardCustomizeButton");
  if(button){
    button.classList.toggle("active",active);
    button.title=active?"Finish customizing":"Customize cards";
    button.setAttribute("aria-label",button.title);
  }
  renderCustomCards();
}
function openDashboardCardEdit(id,scope="dashboard"){
  const c=getCards(scope).find(x=>String(x.id)===String(id));if(!c)return;
  editingDashboardCardId=id;
  editingDashboardCardScope=scope;
  document.getElementById("dashboardEditIcon").value=c.icon||"";
  document.getElementById("dashboardEditTitle").value=c.title||"";
  document.getElementById("dashboardEditDescription").value=c.description||"";
  document.getElementById("dashboardEditOverlay").classList.remove("hidden");document.body.style.overflow="hidden";
}
function closeDashboardCardEdit(){document.getElementById("dashboardEditOverlay").classList.add("hidden");document.body.style.overflow="";editingDashboardCardId=null}
function deleteEditingDashboardCard(){
  if(editingDashboardCardId===null)return;
  const id=editingDashboardCardId;
  const scope=editingDashboardCardScope;
  closeDashboardCardEdit();
  deleteCustomCard(id,scope);
}
function saveDashboardCardEdit(){
  if(editingDashboardCardId===null)return;
  const title=document.getElementById("dashboardEditTitle").value.trim();if(!title){lifeToast("Please enter a card name.");return}
  const cards=getCards(editingDashboardCardScope),c=cards.find(x=>String(x.id)===String(editingDashboardCardId));if(!c)return;
  c.icon=document.getElementById("dashboardEditIcon").value.trim()||"⭐";c.title=title;c.description=document.getElementById("dashboardEditDescription").value.trim();
  saveCards(cards,editingDashboardCardScope);closeDashboardCardEdit();renderCustomCards();
}
function saveDashboardCardOrder(host){
  const scope=host.id==="customCardsProfile"?"profile":host.id==="customCardsFinance"?"finance":"dashboard";
  const ids=Array.from(host.children).map(el=>el.dataset.cardId),cards=getCards(scope);
  cards.sort((a,b)=>ids.indexOf(String(a.id))-ids.indexOf(String(b.id)));
  saveCards(cards,scope);
}
function beginDashboardCardDrag(event,el){
  const hostId=el.parentElement&&el.parentElement.id;
  const scope=hostId==="customCardsProfile"?"profile":hostId==="customCardsFinance"?"finance":"dashboard";
  const customizing=scope==="profile"?profileCustomizing:scope==="finance"?financeCustomizing:dashboardCustomizing;
  if(!customizing||event.target.closest("button")||dashboardDragState)return;
  if(event.button!==undefined&&event.button!==0)return;
  event.preventDefault();
  const rect=el.getBoundingClientRect();
  const preview=el.cloneNode(true);
  preview.classList.add("dashboard-drag-preview");
  preview.classList.remove("custom-dragging");
  const previewTools=preview.querySelector(".dashboard-card-tools");
  if(previewTools)previewTools.remove();
  preview.style.width=rect.width+"px";
  preview.style.height=rect.height+"px";
  preview.style.left=rect.left+"px";
  preview.style.top=rect.top+"px";
  document.body.appendChild(preview);
  const host=el.parentElement;
  dashboardDragState={
    card:el,preview,host,pointerId:event.pointerId,
    offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,
    startX:event.clientX,startY:event.clientY,moved:false
  };
  host.classList.add("drag-active");
}
function moveDashboardCardDrag(event){
  const state=dashboardDragState;
  if(!state||event.pointerId!==state.pointerId)return;
  event.preventDefault();
  if(Math.hypot(event.clientX-state.startX,event.clientY-state.startY)>5)state.moved=true;
  state.preview.style.left=(event.clientX-state.offsetX)+"px";
  state.preview.style.top=(event.clientY-state.offsetY)+"px";
}
function finishDashboardCardDrag(event){
  const state=dashboardDragState;
  if(!state||event.pointerId!==state.pointerId)return;
  const host=state.host;
  const elements=document.elementsFromPoint(event.clientX,event.clientY);
  const target=elements
    .map(node=>node.closest&&node.closest(".dashboard-card"))
    .find(card=>card&&card!==state.card&&host.contains(card));
  if(state.moved&&target){
    const cards=Array.from(host.children);
    const from=cards.indexOf(state.card),to=cards.indexOf(target);
    if(from!==-1&&to!==-1){
      const reordered=cards.slice();
      reordered[from]=target;
      reordered[to]=state.card;
      reordered.forEach(card=>host.appendChild(card));
      saveDashboardCardOrder(host);
    }
  }
  state.preview.remove();
  host.classList.remove("drag-active");
  dashboardDragState=null;
}
document.addEventListener("pointermove",moveDashboardCardDrag,{passive:false});
document.addEventListener("pointerup",finishDashboardCardDrag);
document.addEventListener("pointercancel",finishDashboardCardDrag);
let cardReturnScreen="dashboard";
function openAddCard(from="dashboard"){
  cardReturnScreen=["profile","finance"].includes(from)?from:"dashboard";
  document.getElementById("cardIcon").value="";
  document.getElementById("cardTitle").value="";
  document.getElementById("cardDescription").value="";
  showScreen("addCardScreen");
}
function cancelAddCard(){
  if(cardReturnScreen==="profile")showProfilePage();
  else if(cardReturnScreen==="finance")openFinanceTab();
  else showDashboard();
}
function addCustomCard(){
  const icon=document.getElementById("cardIcon").value.trim()||"⭐";
  const title=document.getElementById("cardTitle").value.trim();
  const description=document.getElementById("cardDescription").value.trim();
  if(!title)return lifeToast("Please enter a card title.");
  const scope=cardReturnScreen;
  const cards=getCards(scope);
  cards.push({id:Date.now(),icon,title,description});
  saveCards(cards,scope);
  renderCustomCards();
  if(cardReturnScreen==="profile")showProfilePage();
  else if(cardReturnScreen==="finance")openFinanceTab();
  else showDashboard();
}
let pendingDashboardCardDeleteId=null,pendingDashboardCardDeleteScope="dashboard";

function deleteCustomCard(id,scope="dashboard"){
  pendingDashboardCardDeleteId=id;
  pendingDashboardCardDeleteScope=scope;
  const popup=document.getElementById("dashboardDeleteOverlay");
  popup.classList.remove("hidden");
  document.body.style.overflow="hidden";
  const cancel=popup.querySelector("button");
  if(cancel)cancel.focus();
}
function cancelDashboardCardDelete(){
  pendingDashboardCardDeleteId=null;
  document.getElementById("dashboardDeleteOverlay").classList.add("hidden");
  document.body.style.overflow="";
}
function confirmDashboardCardDelete(){
  if(pendingDashboardCardDeleteId===null)return;
  const id=pendingDashboardCardDeleteId;
  const cards=getCards(pendingDashboardCardDeleteScope).filter(card=>String(card.id)!==String(id));
  saveCards(cards,pendingDashboardCardDeleteScope);
  cancelDashboardCardDelete();
  renderCustomCards();
}
function handleDashboardDeleteBackdrop(event){
  if(event.target.id==="dashboardDeleteOverlay")cancelDashboardCardDelete();
}
const cardHostsWithEvents=new WeakSet();
function bindCustomCardHost(host,scope){
  if(cardHostsWithEvents.has(host))return;
  cardHostsWithEvents.add(host);
  host.addEventListener("click",event=>{
    const card=event.target.closest(".dashboard-card");
    if(!card||!host.contains(card))return;
    const editButton=event.target.closest(".dashboard-card-tools button");
    if(editButton){
      event.preventDefault();
      event.stopPropagation();
      openDashboardCardEdit(card.dataset.cardId,scope);
      return;
    }
    const customizing=scope==="profile"?profileCustomizing:scope==="finance"?financeCustomizing:dashboardCustomizing;
    if(!customizing)openSection(card.dataset.cardId,scope);
  });
  host.addEventListener("pointerdown",event=>{
    const card=event.target.closest(".dashboard-card");
    if(card&&host.contains(card))beginDashboardCardDrag(event,card);
  });
}
function renderCustomCards(){
  [
    {hostId:"customCards",scope:"dashboard"},
    {hostId:"customCardsProfile",scope:"profile"},
    {hostId:"customCardsFinance",scope:"finance"}
  ].forEach(({hostId,scope})=>{
    const host=document.getElementById(hostId);
    if(!host)return;
    bindCustomCardHost(host,scope);
    const cards=getCards(scope);
    host.replaceChildren();
    const customizing=scope==="profile"?profileCustomizing:scope==="finance"?financeCustomizing:dashboardCustomizing;
    host.classList.toggle("customizing",customizing);
    cards.forEach(card=>{
      const wrapper=document.createElement("div");wrapper.className="dashboard-card";wrapper.dataset.cardId=String(card.id);
      const icon=document.createElement("div");icon.className="card-icon";icon.textContent=card.icon||"⭐";
      const title=document.createElement("h3");title.textContent=card.title||"Untitled";
      const description=document.createElement("p");description.textContent=card.description||"Your personal tracker.";
      const tools=document.createElement("div");tools.className="dashboard-card-tools";
      const edit=document.createElement("button");edit.type="button";edit.title="Edit card";edit.setAttribute("aria-label","Edit card");
      edit.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
      tools.append(edit);wrapper.append(icon,title,description,tools);
      host.appendChild(wrapper);
    });
  });
  const empty=document.getElementById("emptyProfileCards");
  if(empty)empty.classList.toggle("hidden",getCards("profile").length>0);
  const financeEmpty=document.getElementById("emptyFinanceCards");
  if(financeEmpty)financeEmpty.classList.toggle("hidden",getCards("finance").length>0);
}

