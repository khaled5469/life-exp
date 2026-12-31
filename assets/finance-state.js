/* CASH FLOW SYSTEM */
const CF_STORAGE_KEY="life_exp_cashflow_v1";
let cfScope="personal",cfTab="transactions",cfEditingId=null;
const CF_CATEGORIES={income:["Salary","Business income","Freelance","Investment","Gift"],expense:["Food & dining","Transport","Housing","Bills & utilities","Shopping","Health","Education","Entertainment","Travel","Business costs"]};
function cfNormalizeSpace(space){space=space&&typeof space==="object"?space:{};if(!Array.isArray(space.transactions))space.transactions=[];if(!Array.isArray(space.accounts))space.accounts=[];if(!Array.isArray(space.budgets))space.budgets=[];if(!Array.isArray(space.debts))space.debts=[];if(!space.categories||typeof space.categories!=="object")space.categories={};["income","expense"].forEach(type=>{if(!Array.isArray(space.categories[type]))space.categories[type]=[]});return space}
function cfLoad(){const defaults={personal:{transactions:[],accounts:[{id:"cash",name:"Cash",type:"Cash",opening:0}],budgets:[],categories:{income:[],expense:[]}},business:{transactions:[],accounts:[{id:"business-cash",name:"Business cash",type:"Cash",opening:0}],budgets:[],categories:{income:[],expense:[]}}};try{const data=JSON.parse(localStorage.getItem(CF_STORAGE_KEY)||"{}");return {personal:cfNormalizeSpace(data.personal||defaults.personal),business:cfNormalizeSpace(data.business||defaults.business)}}catch(e){return {personal:cfNormalizeSpace(defaults.personal),business:cfNormalizeSpace(defaults.business)}}}
function cfSave(data){try{localStorage.setItem(CF_STORAGE_KEY,JSON.stringify(data));return true}catch(e){lifeToast("Could not save your finance records. Device storage may be full.");return false}}
function cfSpace(){return cfLoad()[cfScope]}
function cfGetCategories(type,space=cfSpace()){const defaults=CF_CATEGORIES[type]||[],custom=(space.categories&&space.categories[type])||[];return [...defaults,...custom.filter(n=>typeof n==="string"&&n.trim()&&!defaults.some(d=>d.toLowerCase()===n.toLowerCase()))]}
function cfCategoryLabel(value){return value==null||value===""?"Uncategorized":String(value)}
function cfMoney(value){return "RM "+Number(value||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2})}
function cfDate(value){return new Date(value+"T12:00:00").toLocaleDateString("en-MY",{day:"numeric",month:"short",year:"numeric"})}

