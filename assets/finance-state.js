/* CASH FLOW SYSTEM */
const CF_STORAGE_KEY="life_exp_cashflow_v1";
let cfScope="personal",cfTab="transactions",cfEditingId=null;
const CF_CATEGORIES={income:["Salary","Business income","Freelance","Investment","Gift"],expense:["Food & dining","Transport","Housing","Bills & utilities","Shopping","Health","Education","Entertainment","Travel","Business costs"]};
function cfNormalizeSpace(space){space=space&&typeof space==="object"?space:{};if(!Array.isArray(space.transactions))space.transactions=[];if(!Array.isArray(space.accounts))space.accounts=[];if(!Array.isArray(space.budgets))space.budgets=[];if(!Array.isArray(space.debts))space.debts=[];if(!space.categories||typeof space.categories!=="object")space.categories={};["income","expense"].forEach(type=>{if(!Array.isArray(space.categories[type]))space.categories[type]=[]});return space}
// Display defaults are never authority to overwrite unreadable saved records.
const cfReadSnapshots=new WeakMap();
function cfDefaultData(){return {personal:{transactions:[],accounts:[{id:"cash",name:"Cash",type:"Cash",opening:0}],budgets:[],categories:{income:[],expense:[]}},business:{transactions:[],accounts:[{id:"business-cash",name:"Business cash",type:"Cash",opening:0}],budgets:[],categories:{income:[],expense:[]}}}}
function cfStorageObject(v){return !!v&&typeof v==="object"&&!Array.isArray(v)}
function cfReadDisplayData(raw){
 const data=raw===null?{}:JSON.parse(raw),defaults=cfDefaultData();
 if(!cfStorageObject(data))throw Error("Unreadable finance records");
 for(const scope of ["personal","business"]){
  if(!Object.hasOwn(data,scope))data[scope]=defaults[scope];
  const space=data[scope];
  if(!cfStorageObject(space))throw Error("Unreadable finance space");
  for(const field of ["transactions","accounts","budgets","debts"]){
   if(Object.hasOwn(space,field)&&(!Array.isArray(space[field])||space[field].some(v=>!cfStorageObject(v))))throw Error("Unreadable finance records");
  }
  if(Object.hasOwn(space,"categories")){
   if(!cfStorageObject(space.categories))throw Error("Unreadable finance categories");
   for(const field of ["income","expense"])if(Object.hasOwn(space.categories,field)&&(!Array.isArray(space.categories[field])||space.categories[field].some(v=>typeof v!=="string")))throw Error("Unreadable finance categories");
  }
  cfNormalizeSpace(space);
 }
 return data;
}
function cfShowReadWarning(unavailable){
 if(typeof document==="undefined"||typeof document.querySelectorAll!=="function")return;
 for(const warning of document.querySelectorAll("[data-cf-storage-warning]"))warning.hidden=!unavailable;
}
function cfLoad(){
 try{
  const raw=localStorage.getItem(CF_STORAGE_KEY),data=cfReadDisplayData(raw);
  cfReadSnapshots.set(data,raw);cfShowReadWarning(false);return data;
 }catch(error){
  cfShowReadWarning(true);
  return Object.fromEntries(Object.entries(cfDefaultData()).map(([scope,space])=>[scope,cfNormalizeSpace(space)]));
 }
}
function cfSave(data){
 if(!cfReadSnapshots.has(data)){lifeToast("Finance records could not be read. Nothing was changed. Restore a known-good backup if needed.");return false}
 const raw=cfReadSnapshots.get(data);
 let intended;
 try{intended=JSON.stringify(data);cfReadDisplayData(intended);if(localStorage.getItem(CF_STORAGE_KEY)!==raw){lifeToast("Finance records changed. Review the latest records before saving.");return false}}
 catch(error){lifeToast("Could not check finance records. Nothing was changed.");return false}
 try{localStorage.setItem(CF_STORAGE_KEY,intended)}catch(error){
  let unchanged=false;try{unchanged=localStorage.getItem(CF_STORAGE_KEY)===raw}catch(readError){}
  lifeToast(unchanged?"Could not save your finance records. Device storage may be full.":"Finance save could not be confirmed. Review records before retrying.");return false;
 }
 try{if(localStorage.getItem(CF_STORAGE_KEY)===intended){cfReadSnapshots.set(data,intended);return true}}catch(error){}
 lifeToast("Finance save could not be confirmed. Review records before retrying.");return false;
}
function cfSpace(){return cfLoad()[cfScope]}
function cfGetCategories(type,space=cfSpace()){const defaults=CF_CATEGORIES[type]||[],custom=(space.categories&&space.categories[type])||[];return [...defaults,...custom.filter(n=>typeof n==="string"&&n.trim()&&!defaults.some(d=>d.toLowerCase()===n.toLowerCase()))]}
function cfCategoryLabel(value){return value==null||value===""?"Uncategorized":String(value)}
function cfMoney(value){return "RM "+Number(value||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2})}
function cfDate(value){return new Date(value+"T12:00:00").toLocaleDateString("en-MY",{day:"numeric",month:"short",year:"numeric"})}

