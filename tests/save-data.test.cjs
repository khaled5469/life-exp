const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const keys={KEY_PROFILE:"profile",KEY_CARDS:"cards",KEY_PROFILE_CARDS:"profileCards",KEY_FINANCE_CARDS:"financeCards",KEY_THEME:"theme",CF_STORAGE_KEY:"finance",LIFE_CALENDAR_KEY:"calendar",HEALTH_DIARY_KEY:"health"};
const storage=new Map([["profile",JSON.stringify({name:"Earlier"})],["account","local credential"],["login","true"]]);
const context=vm.createContext({...keys,Blob,Uint8Array,URL,atob,localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
vm.runInContext(section("function lifeValidDate(value)","function healthDiaryLoad("),context);
vm.runInContext(section("function cfValidateBackup(payload)","async function readFinanceBackup"),context);
vm.runInContext(section("/* PORTABLE SAVE DATA */","/* LOGIN AND REGISTRATION */"),context);
const space=()=>({transactions:[],accounts:[],debts:[],budgets:[],categories:{income:[],expense:[]}});
const sample=()=>({format:"life-exp-save",version:1,data:{profile:{name:"Portable",dateOfBirth:"1999-09-03"},cards:[],profileCards:null,financeCards:null,finances:{personal:space(),business:space()},calendar:[],health:{target:2000,entries:[]},theme:"dark",cashFlowMode:"small"},media:{avatar:{kind:"image",mime:"image/png",base64:"AQID"},cover:null}});
test("full save validates data and media without touching local credentials",()=>{
 context.payload=sample();
 const result=vm.runInContext("lifeValidateSaveData(payload)",context);
 assert.equal(result.preview.name,"Portable");assert.equal(result.media.avatar.size,3);
 assert.equal(result.local.account,undefined);assert.equal(result.local.login,undefined);
 assert.equal(storage.get("account"),"local credential");
});
test("malformed file, missing keys, and non-image media are rejected",()=>{
 context.payload=sample();delete context.payload.data.health;
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload=sample();context.payload.media.avatar.mime="text/html";
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload=sample();context.payload.data.profile.dateOfBirth="1999-09-99";
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});
test("failed media restore rolls back local records and keeps account",async()=>{
 context.payload=sample();vm.runInContext("lifeWriteMediaPair=async()=>{throw new Error('mock failure')}",context);
 await assert.rejects(vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context),/mock failure/);
 assert.equal(JSON.parse(storage.get("profile")).name,"Earlier");assert.equal(storage.get("account"),"local credential");
});
