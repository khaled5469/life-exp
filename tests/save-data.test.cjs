const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const keys={KEY_PROFILE:"profile",KEY_CARDS:"cards",KEY_PROFILE_CARDS:"profileCards",KEY_FINANCE_CARDS:"financeCards",KEY_THEME:"theme",CF_STORAGE_KEY:"finance",LIFE_CALENDAR_KEY:"calendar",HEALTH_DIARY_KEY:"health"};
const storage=new Map([["profile",JSON.stringify({name:"Earlier"})],["account","local credential"],["login","true"]]);
const context=vm.createContext({...keys,LifeLocationCore:require("../assets/location-core.js"),KEY_LOGIN:"login",lifeDateToday:()=>"2027-01-02",storageGet:key=>storage.get(key)??null,Blob,Uint8Array,URL,atob,localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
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
test("full backup accepts watch-only and progress-only health without inventing meals or losing extension fields",()=>{
 const watch={steps:[{source:"ute-watch",date:"2027-01-01",hour:7,steps:100,observedAt:100,extra:{keep:true}}],unknown:{keep:true}};
 for(const health of [watch,{water:[{id:"w",date:"2027-01-01",ml:250}]},{target:1700},{}]){
  context.payload=sample();context.payload.data.health=health;
  const r=vm.runInContext("lifeValidateSaveData(payload)",context);
  assert.equal(r.preview.meals,0);assert.deepEqual(JSON.parse(r.local.health),health);
  assert.equal(Object.hasOwn(JSON.parse(r.local.health),"entries"),false);
 }
 for(const entries of [null,"invalid",[{bad:true}]]){context.payload=sample();context.payload.data.health={entries};assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context))}
});
test("full save validates same watch limits and actual workout date, even with misleading extension date",()=>{
 const row={source:"ute-watch",date:"2027-01-01",hour:7,steps:100,observedAt:100};
 context.payload=sample();context.payload.data.health={steps:[row,{...row,hour:8}]};
 vm.runInContext("WATCH_HISTORY_LIMITS.steps=1",context);
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));vm.runInContext("WATCH_HISTORY_LIMITS.steps=87600",context);
 context.payload.data.health={watchSports:[{source:"ute-watch",start:"2027-01-03T08:00:00",date:"2027-01-01",mode:3,spanSeconds:null,durationSeconds:null,steps:0,kcal:150,distanceMeters:0,jumps:100,avgHr:90,minHr:70,maxHr:110,observedAt:100}]};
 assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
});
test("verified full export preserves raw partial health and refuses malformed finance or health instead of fake empty backup",async()=>{
 storage.clear();storage.set("login","true");storage.set("account","local credential");storage.set("profile",JSON.stringify({name:"Sample"}));
 const health={steps:[{source:"ute-watch",date:"2027-01-02",hour:8,steps:50,observedAt:200,extra:"keep"}]};
 storage.set("health",JSON.stringify(health));
 vm.runInContext("lifeReadMediaPair=async()=>({avatar:null,cover:null});receiptPackSet=async()=>[];",context);
 const payload=await vm.runInContext("lifeBuildSaveData()",context);
 assert.deepEqual(JSON.parse(JSON.stringify(payload.data.health)),health);assert.equal(payload.data.finances.personal.accounts[0].name,"Cash");
 assert.ok(!JSON.stringify(payload).includes("local credential"));
 storage.set("finance",JSON.stringify({personal:{transactions:"damaged"}}));
 await assert.rejects(vm.runInContext("lifeBuildSaveData()",context),/Unreadable finance/);
 storage.set("finance","not JSON");await assert.rejects(vm.runInContext("lifeBuildSaveData()",context));
 storage.delete("finance");storage.set("health",JSON.stringify({steps:"damaged"}));await assert.rejects(vm.runInContext("lifeBuildSaveData()",context));
 assert.equal(storage.get("health"),JSON.stringify({steps:"damaged"}));
});
test("full export detects stale local records during media packing",async()=>{
 storage.set("health",JSON.stringify({water:[{id:"sample",date:"2027-01-02",ml:200}]}));
 context.mutate=()=>storage.set("health",JSON.stringify({water:[{id:"sample",date:"2027-01-02",ml:300}]}));
 vm.runInContext("lifeReadMediaPair=async()=>{mutate();return {avatar:null,cover:null}}",context);
 await assert.rejects(vm.runInContext("lifeBuildSaveData()",context),/Data changed during export/);
 assert.equal(JSON.parse(storage.get("health")).water[0].ml,300);
});
test("full restore rechecks confirmation snapshot and exact local bytes before writing media",async()=>{
 storage.clear();storage.set("profile",JSON.stringify({name:"Earlier"}));storage.set("account","local credential");storage.set("login","true");
 context.payload=sample();context.expected=vm.runInContext("lifeCaptureSaveKeys()",context);
 storage.set("profile",JSON.stringify({name:"Newer"}));
 let mediaWrites=0;context.mediaWrite=async()=>{mediaWrites++};vm.runInContext("lifeWriteMediaPair=mediaWrite",context);
 await assert.rejects(vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload),expected)",context),/changed during review/);
 assert.equal(JSON.parse(storage.get("profile")).name,"Newer");assert.equal(mediaWrites,0);
 const oldSetter=context.localStorage.setItem;context.localStorage.setItem=(k,v)=>{if(k!=="profile")oldSetter(k,v)};
 try{await assert.rejects(vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context),/could not be confirmed/);assert.equal(JSON.parse(storage.get("profile")).name,"Newer");assert.equal(mediaWrites,0);assert.equal(storage.get("account"),"local credential");}
 finally{context.localStorage.setItem=oldSetter}
 await vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context);
 assert.equal(mediaWrites,1);assert.equal(JSON.parse(storage.get("profile")).name,"Portable");assert.equal(storage.get("account"),"local credential");
});

function restoreFixture(){
 storage.clear();
 storage.set("profile",JSON.stringify({name:"Earlier",height:"170"}));
 storage.set("cards",JSON.stringify([{id:1,title:"Prior"}]));
 storage.set("profileCards",JSON.stringify([{id:2,title:"Prior profile card"}]));
 storage.set("account","local credential");
 storage.set("login","true");
 storage.set("unrelated","keep");
 context.payload=sample();
 return vm.runInContext("lifeValidateSaveData(payload)",context);
}
test("failed media restore preserves divergent touched and untouched keys, rolling back only its own unchanged writes",async()=>{
 context.save=restoreFixture();
 let rejectMedia;
 context.lifeWriteMediaPair=()=>new Promise((resolve,reject)=>{rejectMedia=reject});
 const operation=vm.runInContext("lifeRestoreSaveData(save)",context);
 assert.equal(JSON.parse(storage.get("profile")).name,"Portable");
 assert.equal(storage.has("profileCards"),false);
 storage.set("profile",JSON.stringify({name:"Newer from other tab"}));
 storage.set("profileCards",JSON.stringify([{id:3,title:"Newer card"}]));
 storage.set("financeCards",JSON.stringify([{id:4,title:"New untouched card"}]));
 storage.set("unrelated","new unrelated");
 rejectMedia(new Error("synthetic transaction abort"));
 await assert.rejects(operation,e=>e.restoreOutcome==="conflict");
 assert.equal(JSON.parse(storage.get("profile")).name,"Newer from other tab");
 assert.equal(JSON.parse(storage.get("profileCards"))[0].id,3);
 assert.equal(JSON.parse(storage.get("financeCards"))[0].id,4);
 assert.deepEqual(JSON.parse(storage.get("cards")),[{id:1,title:"Prior"}]);
 assert.equal(storage.has("finance"),false);
 assert.equal(storage.has("health"),false);
 assert.equal(storage.get("unrelated"),"new unrelated");
 assert.equal(storage.get("account"),"local credential");
 assert.equal(storage.get("login"),"true");
 assert.match(vm.runInContext("lifeRestoreFeedback('conflict')",context),/Newer local changes were preserved/);
});
test("partial local setter failure recovers completed setters, not divergent or untouched writes",async()=>{
 context.save=restoreFixture();
 let mediaWrites=0;context.lifeWriteMediaPair=async()=>{mediaWrites++};
 const original=context.localStorage.setItem;
 context.localStorage.setItem=(key,value)=>{
  if(key==="finance"){
   // A separate document changed an already written and a later untouched key.
   storage.set("profile",JSON.stringify({name:"Newer touched"}));
   storage.set("health",JSON.stringify({target:1900,unrecognized:{keep:true}}));
   throw Error("synthetic quota");
  }
  original(key,value);
 };
 try{
  await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="conflict");
  assert.equal(mediaWrites,0);
  assert.equal(JSON.parse(storage.get("profile")).name,"Newer touched");
  assert.deepEqual(JSON.parse(storage.get("health")),{target:1900,unrecognized:{keep:true}});
  assert.deepEqual(JSON.parse(storage.get("cards")),[{id:1,title:"Prior"}]);
  assert.deepEqual(JSON.parse(storage.get("profileCards")),[{id:2,title:"Prior profile card"}]);
  assert.equal(storage.has("finance"),false);
  assert.equal(storage.get("account"),"local credential");
 }finally{context.localStorage.setItem=original}
});
test("if an earlier setter changes a later reviewed key the restore aborts before overwriting it",async()=>{
 context.save=restoreFixture();let mediaWrites=0;context.lifeWriteMediaPair=async()=>{mediaWrites++};
 const original=context.localStorage.setItem;
 context.localStorage.setItem=(key,value)=>{
  original(key,value);
  if(key==="profile"&&JSON.parse(value).name==="Portable"){
   storage.set("cards",JSON.stringify([{id:9,title:"External draft"}]));
  }
 };
 try{
  await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="conflict");
  assert.equal(mediaWrites,0);
  assert.equal(JSON.parse(storage.get("profile")).name,"Earlier");
  assert.deepEqual(JSON.parse(storage.get("cards")),[{id:9,title:"External draft"}]);
  assert.deepEqual(JSON.parse(storage.get("profileCards")),[{id:2,title:"Prior profile card"}]);
 }finally{context.localStorage.setItem=original}
});
test("rollback failure reports partial and still recovers other successfully written keys",async()=>{
 context.save=restoreFixture();context.lifeWriteMediaPair=async()=>{throw Error("synthetic media abort")};
 const original=context.localStorage.setItem;
 context.localStorage.setItem=(key,value)=>{
  if(key==="profile"&&JSON.parse(value).name==="Earlier")throw Error("synthetic recovery failure");
  original(key,value);
 };
 try{
  await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="partial");
  assert.equal(JSON.parse(storage.get("profile")).name,"Portable");
  assert.deepEqual(JSON.parse(storage.get("cards")),[{id:1,title:"Prior"}]);
  assert.deepEqual(JSON.parse(storage.get("profileCards")),[{id:2,title:"Prior profile card"}]);
  assert.equal(storage.has("finance"),false);
  assert.equal(storage.get("account"),"local credential");
  assert.match(vm.runInContext("lifeRestoreFeedback('partial')",context),/could not be fully verified/);
 }finally{context.localStorage.setItem=original}
});
test("if local bytes diverge after successful media commit do not roll back over another editor",async()=>{
 context.save=restoreFixture();
 context.lifeWriteMediaPair=async()=>storage.set("profile",JSON.stringify({name:"Newer after media"}));
 await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="media-committed");
 assert.equal(JSON.parse(storage.get("profile")).name,"Newer after media");
 assert.equal(storage.get("cards"),"[]");
 assert.match(vm.runInContext("lifeRestoreFeedback('media-committed')",context),/Some records or images may have been imported/);
 assert.equal(storage.get("account"),"local credential");
});
test("a normal media abort reports original failure and full recovery, including removed keys",async()=>{
 context.save=restoreFixture();context.lifeWriteMediaPair=async()=>{throw Error("synthetic media abort")};
 const previous=[...storage.entries()].sort();
 await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="recovered"&&/synthetic media abort/.test(e.message));
 assert.deepEqual([...storage.entries()].sort(),previous);
 assert.match(vm.runInContext("lifeRestoreFeedback('recovered')",context),/Previous local records were recovered/);
});
test("after media commits a storage read error reports uncertain completed state instead of rolling back",async()=>{
 context.save=restoreFixture();
 const getter=context.localStorage.getItem;
 context.lifeWriteMediaPair=async()=>{context.localStorage.getItem=()=>{throw Error("synthetic read denied")}};
 try{
  await assert.rejects(vm.runInContext("lifeRestoreSaveData(save)",context),e=>e.restoreOutcome==="media-committed");
  assert.equal(JSON.parse(storage.get("profile")).name,"Portable");
  assert.equal(storage.get("cards"),"[]");
  assert.equal(storage.get("account"),"local credential");
 }finally{context.localStorage.getItem=getter}
});

test("full restore review compares exact current and validated incoming row counts without mutating data",()=>{
 context.payload=sample();
 context.payload.data.health={entries:[{id:"meal-new",date:"2027-01-02",food:"New meal",meal:"Lunch",kcal:200}],foods:[],water:[]};
 const incoming=vm.runInContext("lifeValidateSaveData(payload)",context);
 context.incoming=incoming;
 context.current={profile:JSON.stringify({name:"Earlier"}),finance:JSON.stringify({personal:space(),business:space()}),health:JSON.stringify({entries:[{id:"old1"},{id:"old2"}],water:[{id:"w"},{id:"w2"}],foods:[{id:"f"}]}),calendar:null,life_exp_eva_tasks_v1:null};
 const model=vm.runInContext("lifeSaveReviewModel(incoming,current)",context);
 assert.equal(model.currentProfile,"Earlier");assert.equal(model.incomingProfile,"Portable");
 assert.equal(model.rows.find(x=>x.key==="meals").current,2);assert.equal(model.rows.find(x=>x.key==="meals").incoming,1);
 assert.equal(model.rows.find(x=>x.key==="water").current,2);assert.equal(model.rows.find(x=>x.key==="water").incoming,0);assert.equal(model.lower,3);
 const before=JSON.stringify([...storage]);vm.runInContext("lifeSaveReviewModel(incoming,current)",context);assert.equal(JSON.stringify([...storage]),before);
});
test("malformed current sections are unknown, not fabricated zero; legacy missing fields are count zero",()=>{
 context.current={profile:"bad",finance:JSON.stringify({personal:null,business:space()}),health:JSON.stringify({entries:"bad",water:null,workouts:[]}),calendar:"bad",life_exp_eva_tasks_v1:null};
 const r=vm.runInContext("lifeSaveReviewMetrics(current)",context);
 assert.equal(r.name,"Profile unavailable");assert.equal(r.rows.accounts,null);assert.equal(r.rows.events,null);assert.equal(r.rows.meals,null);assert.equal(r.rows.water,null);assert.equal(r.rows.workouts,0);assert.equal(r.rows.plans,0);assert.equal(r.rows.tasks,0);
});

test("optional blood type survives full save without assuming a value for older backups",()=>{
 for(const type of ["","A+","A-","B+","B-","AB+","AB-","O+","O-"]){
  context.payload=sample();context.payload.data.profile.bloodType=type;
  assert.equal(JSON.parse(vm.runInContext("lifeValidateSaveData(payload).local.profile",context)).bloodType,type);
 }
 context.payload=sample();assert.equal(JSON.parse(vm.runInContext("lifeValidateSaveData(payload).local.profile",context)).bloodType,undefined);
 for(const bad of ["ABO",12,{}]){context.payload=sample();context.payload.data.profile.bloodType=bad;assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context))}
});

test("location diary save validates precise records and legacy import preserves existing location bytes",async()=>{
 const key="life_exp_location_diary_v1",visit={id:"a".repeat(32),label:"Synthetic",fix:{latitude:12.123456,longitude:34.123456,accuracy:10,timestamp:Date.UTC(2027,0,2,12)}};
 context.payload=sample();context.payload.data.locationDiary=[visit];
 const validated=vm.runInContext("lifeValidateSaveData(payload)",context);assert.deepEqual(JSON.parse(validated.local[key]),[visit]);
 context.payload.data.locationDiary=[{...visit,fix:{...visit.fix,accuracy:0}}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 storage.set(key,JSON.stringify([visit]));context.payload=sample();
 vm.runInContext("lifeWriteMediaPair=async()=>{}",context);
 await vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context);
 assert.deepEqual(JSON.parse(storage.get(key)),[visit]);
 context.payload.data.locationDiary=[];await vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context);assert.equal(storage.get(key),"[]");
 storage.delete(key);
});
test("GPS route backup is strict and older full files preserve current route bytes",async()=>{
 const key="life_exp_location_routes_v1",t=Date.UTC(2027,0,2,12),r={id:"b".repeat(32),startedAt:t,endedAt:t+10000,points:[{latitude:0,longitude:0,accuracy:5,timestamp:t},{latitude:0,longitude:.0001,accuracy:5,timestamp:t+5000}],breaks:[]};
 context.payload=sample();context.payload.data.locationRoutes=[r];
 const save=vm.runInContext("lifeValidateSaveData(payload)",context);assert.equal(save.legacyRoutes,false);assert.deepEqual(JSON.parse(save.local[key]),[r]);
 context.payload.data.locationRoutes=[{...r,breaks:[1]}];assert.throws(()=>vm.runInContext("lifeValidateSaveData(payload)",context));
 context.payload=sample();storage.set(key,JSON.stringify([r],null,2));const bytes=storage.get(key);
 vm.runInContext("lifeWriteMediaPair=async()=>{}",context);await vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context);assert.equal(storage.get(key),bytes);
 context.payload.data.locationRoutes=[];await vm.runInContext("lifeRestoreSaveData(lifeValidateSaveData(payload))",context);assert.equal(storage.get(key),"[]");storage.delete(key);
});
