const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const keys={KEY_PROFILE:"profile",KEY_CARDS:"cards",KEY_PROFILE_CARDS:"profileCards",KEY_FINANCE_CARDS:"financeCards",KEY_THEME:"theme",CF_STORAGE_KEY:"finance",LIFE_CALENDAR_KEY:"calendar",HEALTH_DIARY_KEY:"health"};
const storage=new Map([["profile",JSON.stringify({name:"Earlier"})],["account","local credential"],["login","true"]]);
const context=vm.createContext({console,...keys,KEY_LOGIN:"login",lifeDateToday:()=>"2027-01-02",storageGet:key=>storage.get(key)??null,Blob,Uint8Array,URL,atob,localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
vm.runInContext(section("function lifeValidDate(value)","function healthDiaryLoad("),context);
vm.runInContext(section("function cfValidateBackup(payload)","async function readFinanceBackup"),context);
vm.runInContext(section("/* EVA ACTION CENTER */","/* EVA LOCAL BRIEFING */"),context);
vm.runInContext(section("function cfTransactionLinked(","function cfAccountStats("),context);
vm.runInContext(section("/* HEALTH PROGRESS */","function healthDateInputValue("),context);
vm.runInContext(section("function healthStepValid(","function healthStepPreview(")+section("/* Reviewed watch-reported sleep","function watchCardModel("),context);
vm.runInContext(fs.readFileSync(path.join(__dirname,"..","assets","receipt.js"),"utf8"),context);
vm.runInContext(section("const WATCH_HISTORY_LIMITS=","function autoWatchLocalDiary(")+section("function watchTransferSpecs(","function watchTransferParse("),context);
vm.runInContext(section("function cfNormalizeSpace(","function cfLoad("),context);
vm.runInContext(section("/* PORTABLE SAVE DATA */","/* LOGIN AND REGISTRATION */"),context);
const space=()=>({transactions:[],accounts:[],debts:[],budgets:[],categories:{income:[],expense:[]}});
const sample=()=>({format:"life-exp-save",version:1,data:{profile:{name:"Portable",dateOfBirth:"1999-09-03"},cards:[],profileCards:null,financeCards:null,finances:{personal:space(),business:space()},calendar:[],health:{target:2000,entries:[]},theme:"dark",cashFlowMode:"small"},media:{avatar:{kind:"image",mime:"image/png",base64:"AQID"},cover:null}});
const account=(id,name,archived=false)=>({id,name,archived,opening:0,type:"Cash"});
const transfer=(from,to)=>({id:"transfer-1",type:"transfer",account:from,toAccount:to,title:"Fictional transfer",amount:15,date:"2027-01-01"});
const direct=(data)=>({format:"life-exp-finance",version:1,data});
const run=source=>vm.runInContext(source,context);
const fixture=()=>{
 const payload=sample();
 payload.data.finances.personal.accounts=[account("p1","Cash"),account("p2","Savings")];
 payload.data.finances.personal.transactions=[transfer("Cash","Savings"),{id:"t2",type:"expense",account:null,title:"Unassigned fixture",amount:1,date:"2027-01-02"}];
 payload.data.finances.business.accounts=[account("b1","Cash",true),account("b2","cash"),account("b3"," Cash ")];
 payload.data.finances.business.transactions=[transfer("Cash","cash")];
 return payload;
};
vm.runInContext(section("function cfBackupSnapshot()","function openFinanceBackup()"),context);

test("both normal import validators reject exact duplicate account names in each scope, including archived history",()=>{
 for(const scope of ["personal","business"]){
  const payload=fixture();
  payload.data.finances[scope].accounts.push(account("different-id","Cash",scope==="personal"));
  context.payload=payload;context.finance=direct(payload.data.finances);
  const before=JSON.stringify(payload);
  for(const call of ["cfValidateBackup(finance)","lifeValidateSaveData(payload)"])assert.throws(()=>run(call),e=>e.financeBackupIssue==="duplicate-account-name"&&e.financeBackupScope===scope);
  assert.equal(JSON.stringify(payload),before);
 }
 assert.equal(storage.get("account"),"local credential");
});
test("do not collapse case, whitespace, archived state, transfers, or cross-scope matching names",()=>{
 const payload=fixture();context.payload=payload;context.finance=direct(payload.data.finances);
 const normal=run("cfValidateBackup(finance)");
 assert.deepEqual(JSON.parse(JSON.stringify(normal)),payload.data.finances);
 const full=run("lifeValidateSaveData(payload)");
 assert.deepEqual(JSON.parse(full.local.finance),payload.data.finances);
});
test("normal full/finance exports reject ambiguous records, with scope-specific raw-recovery guidance and without a write",async()=>{
 const payload=fixture();
 payload.data.finances.business.accounts.push(account("duplicate-b","Cash"));
 const raw=JSON.stringify(payload.data.finances,null,2)+"\n";storage.set("finance",raw);
 context.financeData=payload.data.finances;context.cfLoad=()=>context.financeData;
 assert.throws(()=>run("cfBackupSnapshot()"),e=>e.financeBackupIssue==="duplicate-account-name"&&e.financeBackupScope==="business");
 await assert.rejects(run("lifeBuildSaveData()"),e=>e.financeBackupIssue==="duplicate-account-name"&&e.financeBackupScope==="business");
 const err=(()=>{try{run("cfBackupSnapshot()")}catch(e){return e}})();
 context.err=err;
 assert.match(run("cfDuplicateBackupFeedback(err,'export')"),/Business finance.*Raw recovery/);
 assert.match(run("cfDuplicateBackupFeedback(err,'import')"),/Business finance.*No data changed/);
 assert.equal(storage.get("finance"),raw);
});
test("raw recovery retains exact allowed strings and available media but is explicitly not importable",async()=>{
 storage.clear();storage.set("login","true");storage.set("account","synthetic-login-secret");storage.set("unknown","unexpected secret");
 const payload=fixture();payload.data.finances.personal.accounts.push(account("duplicate","Cash"));
 const raw=JSON.stringify(payload.data.finances,null,2)+"\n";
 storage.set("finance",raw);storage.set("profile",'{"name":"Fictional","future":{"keep":1}}\n');storage.set("health",'{"entries":[],"future":{"keep":2}}');
 context.lifeReadMediaPair=async()=>({avatar:new Blob([new Uint8Array([1,2,3])],{type:"image/png"}),cover:null});
 // Test media packing through a synthetic deterministic packer; actual browser tests use IDB.
 context.lifePackMedia=async v=>v===null?null:{kind:"image",mime:v.type,base64:"AQID"};
 context.receiptPackSet=async spaces=>{assert.equal(spaces.personal.transactions.length,2);return []};
 const full=await run("lifeBuildRawRecoveryData('full')");
 assert.equal(full.importable,false);assert.equal(full.format,"life-exp-raw-recovery");
 assert.equal(full.records.finance,raw);assert.equal(full.records.profile,storage.get("profile"));assert.equal(full.records.health,storage.get("health"));
 assert.equal(full.media.avatar.base64,"AQID");assert.equal(full.mediaStatus.avatar,"captured");assert.equal(full.mediaStatus.receipts,"captured");
 assert.ok(!JSON.stringify(full).includes("synthetic-login-secret"));assert.ok(!JSON.stringify(full).includes("unexpected secret"));assert.ok(!Object.hasOwn(full.records,"login"));
 context.rawRecovery=full;
 assert.throws(()=>run("lifeValidateSaveData(rawRecovery)"));assert.throws(()=>run("cfValidateBackup(rawRecovery)"));
 const finance=await run("lifeBuildRawRecoveryData('finance')");
 assert.deepEqual(JSON.parse(JSON.stringify(finance.records)),{finance:raw});
 assert.ok(!Object.hasOwn(finance.media,"avatar"));assert.equal(finance.mediaStatus.receipts,"captured");
 assert.equal(storage.get("finance"),raw);assert.equal(storage.get("account"),"synthetic-login-secret");
});
test("raw recovery still preserves record strings when images cannot be read, and rejects changed records",async()=>{
 storage.clear();storage.set("login","true");storage.set("finance","{ damaged raw but recoverable");
 storage.set("profile",'{"name":"Fictional old"}');
 context.lifeReadMediaPair=async()=>{throw Error("synthetic IDB unavailable")};
 context.receiptPackSet=async()=>{throw Error("synthetic missing receipt")};
 const data=await run("lifeBuildRawRecoveryData('full')");
 assert.equal(data.records.finance,"{ damaged raw but recoverable");assert.equal(data.mediaStatus.avatar,"unavailable");assert.equal(data.mediaStatus.cover,"unavailable");assert.equal(data.mediaStatus.receipts,"unavailable");
 const payload=fixture();storage.set("finance",JSON.stringify(payload.data.finances));
 context.receiptPackSet=async()=>{storage.set("finance","new operation from another tab");return []};
 await assert.rejects(run("lifeBuildRawRecoveryData('finance')"),/Records changed/);
 assert.equal(storage.get("finance"),"new operation from another tab");
});
