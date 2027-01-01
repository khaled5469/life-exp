const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const keys={KEY_PROFILE:"profile",KEY_CARDS:"cards",KEY_PROFILE_CARDS:"profileCards",KEY_FINANCE_CARDS:"financeCards",KEY_THEME:"theme",CF_STORAGE_KEY:"finance",LIFE_CALENDAR_KEY:"calendar",HEALTH_DIARY_KEY:"health"};
const storage=new Map([["profile",JSON.stringify({name:"Earlier"})],["account","local credential"],["login","true"]]);
const context=vm.createContext({...keys,Blob,Uint8Array,URL,atob,localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
vm.runInContext(section("function lifeValidDate(value)","function healthDiaryLoad("),context);
vm.runInContext(section("function cfValidateBackup(payload)","async function readFinanceBackup"),context);
vm.runInContext(section("/* EVA ACTION CENTER */","/* EVA LOCAL BRIEFING */"),context);
vm.runInContext(section("function cfTransactionLinked(","function cfAccountStats("),context);
vm.runInContext(section("/* HEALTH PROGRESS */","function healthDateInputValue("),context);
vm.runInContext(section("function healthStepValid(","function healthStepPreview(")+section("/* Reviewed watch-reported sleep","function watchCardModel("),context);
vm.runInContext(fs.readFileSync(path.join(__dirname,"..","assets","receipt.js"),"utf8"),context);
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
test("new task records are validated and legacy saves initialize them empty",()=>{
 context.payload=sample();const old=vm.runInContext("lifeValidateSaveData(payload)",context);
 assert.equal(old.local.life_exp_eva_tasks_v1,null);
 context.payload.data.tasks=[{id:"task-1",title:"Plan",date:"2027-01-01",priority:"High",area:"Finance",notes:"",completedAt:null}];
 const checked=vm.runInContext("lifeValidateSaveData(payload)",context);
 assert.equal(checked.preview.tasks,1);
 assert.equal(JSON.parse(checked.local.life_exp_eva_tasks_v1)[0].title,"Plan");
 context.payload.data.tasks.push(context.payload.data.tasks[0]);assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});
test("priority grouping and completion keep overdue and future tasks distinct",()=>{
 const item=(id,date,priority,completedAt=null)=>({id,title:id,date,priority,area:"Personal",notes:"",completedAt});
 context.tasks=[item("overdue","2026-12-30","Normal"),item("normal","2027-01-01","Normal"),item("high","2027-01-01","High"),item("upcoming","2027-01-03","Low"),item("later","2027-03-01","Normal"),item("done","2026-12-31","High","2027-01-01")];
 const g=vm.runInContext('evaTaskGroups(tasks,"2027-01-01","2027-01-07")',context);
 assert.equal(g.overdue.length,1); assert.equal(g.today[0].id,"high");
 assert.equal(g.upcoming.length,1);assert.equal(g.later.length,1);assert.equal(g.done.length,1);
 assert.ok(vm.runInContext("tasks.every(evaTaskValid)",context));
});
test("hydration and weight records validate without affecting old health backups",()=>{
 context.payload=sample();
 context.payload.data.health.water=[{id:"water",date:"2027-01-01",ml:250}];
 context.payload.data.health.waterTarget=1500;
 context.payload.data.health.weights=[{id:"weight",date:"2027-01-01",kg:91.2}];
 const res=vm.runInContext("lifeValidateSaveData(payload)",context);
 assert.equal(JSON.parse(res.local.health).weights[0].kg,91.2);
 context.payload.data.health.weights.push({id:"weight2",date:"2027-01-01",kg:90});
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.weights.pop();context.payload.data.health.water[0].ml=-1;
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});
test("hydration totals filter by exact date and weight change uses exact tenths",()=>{
 context.d={water:[{date:"2027-01-01",ml:250},{date:"2027-01-01",ml:500},{date:"2027-01-02",ml:100}]};
 assert.equal(vm.runInContext('healthWaterSum(d,"2027-01-01")',context),750);
 assert.equal(vm.runInContext('healthWeightDelta({kg:91.2},{kg:90.7})',context),-0.5);
});

test("hourly watch step snapshots survive backup validation and duplicate hours are rejected",()=>{
 context.payload=sample();const row={source:"ute-watch",date:"2027-01-01",hour:7,steps:100,observedAt:100};context.payload.data.health.steps=[row];
 const result=vm.runInContext("lifeValidateSaveData(payload)",context);assert.equal(JSON.parse(result.local.health).steps[0].steps,100);
 context.payload.data.health.steps.push({...row,observedAt:200});assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.steps=[{...row,hour:24}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});

test("portable backup validates reviewed watch vital records and rejects duplicates",()=>{
 context.payload=sample();const row={source:"ute-watch",metric:"heart",date:"2027-01-01",time:"08:00",value:80,observedAt:100};
 context.payload.data.health.vitals=[row,{...row,metric:"oxygen",value:98}];
 const result=vm.runInContext("lifeValidateSaveData(payload)",context);assert.equal(JSON.parse(result.local.health).vitals.length,2);
 context.payload.data.health.vitals.push({...row,observedAt:200});assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.vitals=[{...row,metric:"oxygen",value:101}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});

test("portable backup preserves reviewed sleep and rejects duplicate or impossible nights",()=>{
 context.payload=sample();const row={source:"ute-watch",date:"2027-01-01",deep:30,light:180,awake:10,rem:50,observedAt:100};
 context.payload.data.health.sleep=[row];
 assert.equal(JSON.parse(vm.runInContext("lifeValidateSaveData(payload)",context).local.health).sleep[0].deep,30);
 context.payload.data.health.sleep.push({...row,observedAt:200});assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.sleep=[{...row,light:1440}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.sleep=[{...row,deep:0,light:0,rem:0}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});

test("portable backup validates reviewed watch workouts, including unknown duration and duplicate rejection",()=>{
 context.payload=sample();const row={source:"ute-watch",start:"2027-01-01T08:00:00",mode:3,spanSeconds:null,durationSeconds:null,steps:0,kcal:150,distanceMeters:0,jumps:100,avgHr:90,minHr:70,maxHr:110,observedAt:100};
 context.payload.data.health.watchSports=[row];
 assert.equal(JSON.parse(vm.runInContext("lifeValidateSaveData(payload)",context).local.health).watchSports[0].durationSeconds,null);
 context.payload.data.health.watchSports.push({...row,observedAt:200});assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload.data.health.watchSports=[{...row,durationSeconds:100}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});
