const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=n=>fs.readFileSync(path.join(__dirname,"../assets/"+n+".js"),"utf8");
const learning=read("eva-learning"),day="2027-01-02",key="life_exp_eva_learning_v1",taskKey="life_exp_eva_tasks_v1",healthKey="life_exp_health_diary_v1",accountKey="account",loginKey="login",profileKey="profile";
const account={username:"Synthetic private name",pinHash:"synthetic-credential-bits"},token="01".repeat(16);
const task=(id,date=day,completedAt=null)=>({id,title:"Private synthetic task "+id,date,priority:"High",area:"Personal",notes:"PRIVATE NOTE",completedAt});
const plan=(id,loggedEntryId=null)=>({id,date:day,food:"Private synthetic food",meal:"Lunch",kcal:999,loggedEntryId});
const workout={id:"private-workout-id",date:day,title:"Private synthetic workout",category:"Cardio",difficulty:"Any level",equipment:"None",minutes:20,done:false,notes:"private note"};
const diary={plans:[plan("private-plan-1","private-meal-id"),plan("private-plan-2","private-other-id")],entries:[{id:"private-meal-id",date:day,food:"Private meal",kcal:444,meal:"Lunch"},{id:"private-other-id",date:"2027-01-03",food:"Other date",kcal:555,meal:"Lunch"}],workouts:[workout],vitals:[{medical:"NEVER RETAIN"}],steps:[{watchAddress:"NEVER RETAIN"}]};
const initial=()=>new Map([[accountKey,JSON.stringify(account)],[loginKey,"true"],[taskKey,JSON.stringify([task("private-task-1",day,day),task("private-task-2"),task("future","2027-01-05")])],[healthKey,JSON.stringify(diary)]]);
function fixture(store=initial()){
 let date=day,hidden=false,active="settingsScreen",busy=false,modal=false,confirm=true,change=null,mode="ok",failKey=key;
 const reads=[],writes=[],messages=[],handlers={},els={};
 const storage={getItem(k){reads.push(k);if(mode==="read-fail"&&k===failKey)throw Error("blocked");return store.get(k)??null},setItem(k,v){writes.push(k);if(mode==="write-fail"&&k===failKey)throw Error("quota");if(mode==="noop"&&k===failKey)return;store.set(k,v)},removeItem(k){writes.push(k);if(mode==="write-fail"&&k===failKey)throw Error("blocked");if(mode==="noop"&&k===failKey)return;store.delete(k)}};
 const ctx=vm.createContext({KEY_LOGIN:loginKey,KEY_ACCOUNT:accountKey,KEY_PROFILE:profileKey,lifeDateToday:()=>date,storageGet:k=>storage.getItem(k),window:{localStorage:storage,crypto:{getRandomValues:a=>a.fill(1)},addEventListener:(k,f)=>{(handlers[k]??=[]).push(f)}},
 document:{get hidden(){return hidden},getElementById:id=>modal&&["lifeDialogOverlay","cfModal"].includes(id)?{}:id.startsWith("evaLearning")?(els[id]??={disabled:false,textContent:"",attrs:{},setAttribute(k,v){this.attrs[k]=v}}):null,addEventListener:(k,f)=>{(handlers[k]??=[]).push(f)}},
 lifeIsLocalStorageEvent:event=>event.storageArea===storage,lifeToast:s=>messages.push(s),lifeConfirm:async()=>{if(change)change();return confirm},get activeScreenId(){return active},get lifeSaveBusy(){return busy},exerciseSelectedValid:()=>true});
 const core=read("core");vm.runInContext(core.slice(core.indexOf("function lifeModulePrefsValid("),core.indexOf("/* NAVIGATION */")),ctx);
 vm.runInContext(read("health")+"\n"+read("wearable")+"\n"+read("calendar-eva")+"\n"+learning,ctx);
 const run=s=>vm.runInContext(s,ctx);
 return {store,ctx,run,reads,writes,messages,els,set date(v){date=v},set hidden(v){hidden=v},set active(v){active=v},set busy(v){busy=v},set modal(v){modal=v},set confirm(v){confirm=v},set change(v){change=v},fail:(m,k=key)=>{mode=m;failKey=k},get memory(){return store.has(key)?JSON.parse(store.get(key)):null},fire:(event,v={})=>{for(const cb of handlers[event]||[])cb(v)},storage};
}
test("off by default; no source reads, writes or identity token until explicit confirmed opt-in",async()=>{
 const f=fixture();f.run("evaLearningReview();evaLearningView('settingsScreen')");assert.ok(!f.reads.includes(taskKey)&&!f.reads.includes(healthKey));assert.equal(f.writes.length,0);
 f.confirm=false;await f.run("evaLearningEnable()");assert.equal(f.writes.length,0);assert.equal(f.memory,null);assert.deepEqual(JSON.parse(f.store.get(accountKey)),account);
 f.confirm=true;await f.run("evaLearningEnable()");
 assert.equal(f.memory.enabled,true);assert.equal(f.memory.scope,token);assert.deepEqual(JSON.parse(f.store.get(accountKey)),{...account,evaLearningScope:token});
 assert.deepEqual(f.memory.summaries,[{date:day,tasks:{planned:2,completed:1},meals:{planned:2,completed:1},workouts:{planned:1,completed:0}}]);
 assert.match(f.els.evaLearningStatus.textContent,/Last learned 02\/01\/2027/);
 const bytes=f.store.get(key);for(const value of ["private-task","private-meal","Private synthetic","PRIVATE NOTE","kcal","999","NEVER RETAIN","pinHash","username","Private meal"])assert.ok(!bytes.includes(value),value);
});
test("New-profile selected learning starts only after exact setup save; no silent restart of an old choice",()=>{
 const f=fixture();f.active="profileEditorScreen";f.ctx.editorReturn="setup";f.ctx.KEY_PROFILE="profile";f.store.set("profile","exact new profile");
 assert.equal(f.run("evaLearningInitializeFromSetup('stale')"),false);assert.equal(f.writes.length,0);
 assert.equal(f.run("evaLearningInitializeFromSetup('exact new profile')"),true);assert.equal(f.memory.enabled,true);assert.equal(f.memory.summaries.length,0);
 assert.equal(f.run("evaLearningInitializeFromSetup('exact new profile')"),false);
 f.store.set(key,JSON.stringify({...f.memory,enabled:false}));const off=f.store.get(key);assert.equal(f.run("evaLearningInitializeFromSetup('exact new profile')"),false);assert.equal(f.store.get(key),off);
 f.store.delete(key);assert.equal(f.run("evaLearningInitializeFromSetup('exact new profile')"),false);assert.equal(f.memory,null);
 const other=fixture();other.active="settingsScreen";other.ctx.editorReturn="setup";other.ctx.KEY_PROFILE="profile";other.store.set("profile","exact new profile");assert.equal(other.run("evaLearningInitializeFromSetup('exact new profile')"),false);
});
test("Pause is deliberate and cancel or stale confirmation never changes consent",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const before=f.store.get(key);
 f.confirm=false;await f.run("evaLearningDisable()");assert.equal(f.store.get(key),before);
 f.confirm=true;f.change=()=>f.store.set(key,JSON.stringify({...f.memory,summaries:[]}));await f.run("evaLearningDisable()");assert.equal(f.memory.enabled,true);
});
test("same-day review is idempotent, completion follows actual logged meal date and task completion date",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const writes=f.writes.length,raw=f.store.get(key);
 f.run("evaLearningReview();evaLearningReview()");assert.equal(f.writes.length,writes);assert.equal(f.store.get(key),raw);
 f.store.set(taskKey,JSON.stringify([task("private-task-1",day,day),task("private-task-2",day,"2027-01-03")]));
 f.store.set(healthKey,JSON.stringify({...diary,entries:diary.entries.map(e=>({...e,date:day})),workouts:[{...workout,done:true}]}));
 f.run("evaLearningReview()");assert.equal(f.memory.summaries.length,1);assert.deepEqual(f.memory.summaries[0],{date:day,tasks:{planned:2,completed:1},meals:{planned:2,completed:2},workouts:{planned:1,completed:1}});
 assert.equal(f.writes.length,writes+1);
});
test("no eligible records are unknown, all-null day not stored, damaged partial fields not counted as zero",async()=>{
 const f=fixture();f.store.delete(taskKey);f.store.delete(healthKey);await f.run("evaLearningEnable()");assert.deepEqual(f.memory.summaries,[]);
 f.store.set(taskKey,JSON.stringify([task("valid")]));f.store.set(healthKey,JSON.stringify({plans:[plan("p","dangling")],entries:"bad",workouts:[workout]}));f.run("evaLearningReview()");
 assert.deepEqual(f.memory.summaries[0],{date:day,tasks:{planned:1,completed:0},meals:null,workouts:{planned:1,completed:0}});
 const raw=f.store.get(key);f.store.set(taskKey,"broken json");f.run("evaLearningReview()");assert.equal(f.store.get(key),raw);
 f.store.set(taskKey,JSON.stringify([task("valid")]));f.fail("read-fail",healthKey);f.run("evaLearningReview()");assert.equal(f.store.get(key),raw);
});
test("foreground only, modal/save/auth guard, consent disabled, same account reload and new account isolation",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const saved=f.store.get(key),writes=f.writes.length;
 f.date="2027-01-03";f.hidden=true;f.run("evaLearningReview()");f.hidden=false;f.busy=true;f.run("evaLearningReview()");f.busy=false;f.modal=true;f.run("evaLearningReview()");f.modal=false;f.active="financeScreen";f.run("evaLearningReview()");f.active="settingsScreen";
 assert.equal(f.writes.length,writes);
 f.store.delete(loginKey);f.run("evaLearningReview()");assert.equal(f.store.get(key),saved);f.store.set(loginKey,"true");
 const reload=fixture(f.store);assert.equal(reload.run("evaLearningRead().status"),"on");reload.run("evaLearningReview()");assert.equal(reload.store.get(key),saved);
 await reload.run("evaLearningDisable()");const disabled=reload.store.get(key),n=reload.reads.length;reload.run("evaLearningReview()");assert.equal(reload.store.get(key),disabled);assert.ok(!reload.reads.slice(n).includes(taskKey));assert.equal(reload.memory.enabled,false);
 reload.store.set(accountKey,JSON.stringify({...account,username:"Another local account"}));assert.equal(reload.run("evaLearningRead().status"),"other-account");assert.equal(reload.run("evaLearningRead().record"),null);
 // Change random fixture scope for a newly registered account.
 reload.ctx.window.crypto.getRandomValues=a=>a.fill(2);await reload.run("evaLearningEnable()");assert.equal(reload.memory.scope,"02".repeat(16));assert.equal(reload.memory.summaries.length,1);
});
test("retention caps 90 observed dates; future clock and unknown schema fail closed, reset requires confirmation",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const first=f.memory;
 const dates=Array.from({length:90},(_,i)=>{const d=new Date("2027-01-02T12:00:00Z");d.setUTCDate(d.getUTCDate()-89+i);return d.toISOString().slice(0,10)});
 f.store.set(key,JSON.stringify({...first,summaries:dates.map(date=>({date,tasks:{planned:1,completed:1},meals:null,workouts:null}))}));
 f.date="2027-01-03";f.store.set(taskKey,JSON.stringify([task("new","2027-01-03","2027-01-03")]));f.run("evaLearningReview()");assert.equal(f.memory.summaries.length,90);assert.equal(f.memory.summaries[0].date,dates[1]);assert.equal(f.memory.summaries.at(-1).date,"2027-01-03");
 f.date=day;assert.equal(f.run("evaLearningRead().status"),"clock");const bytes=f.store.get(key);f.run("evaLearningReview()");assert.equal(f.store.get(key),bytes);
 f.store.set(key,JSON.stringify({...first,version:99}));assert.equal(f.run("evaLearningRead().status"),"unavailable");f.confirm=false;await f.run("evaLearningReset()");assert.equal(f.memory.version,99);
 f.confirm=true;await f.run("evaLearningReset()");assert.equal(f.memory,null);assert.equal(f.run("evaLearningRead().status"),"off");assert.ok(f.store.has(healthKey)&&f.store.has(taskKey));
});
test("storage failures, silent no-op and stale consent/reset fail safe without claiming success",async()=>{
 for(const mode of ["write-fail","noop"]){const f=fixture();f.fail(mode);await f.run("evaLearningEnable()");assert.equal(f.memory,null);assert.equal(f.run("evaLearningPausedHere"),true);assert.match(f.messages.at(-1),/Could not confirm/)}
 const f=fixture();f.fail("write-fail",accountKey);await f.run("evaLearningEnable()");assert.equal(f.memory,null);assert.deepEqual(JSON.parse(f.store.get(accountKey)),account);
 const g=fixture();g.change=()=>g.store.set(accountKey,JSON.stringify({...account,username:"changed"}));await g.run("evaLearningEnable()");assert.equal(g.memory,null);assert.equal(g.writes.length,0);
 g.change=null;await g.run("evaLearningEnable()");const before=g.store.get(key);g.fail("noop");await g.run("evaLearningDisable()");assert.equal(g.store.get(key),before);assert.equal(g.run("evaLearningPausedHere"),true);assert.match(g.messages.at(-1),/Could not confirm/);g.fail("ok");
 await g.run("evaLearningReset()");assert.equal(g.memory,null);assert.equal(g.run("evaLearningPausedHere"),false);
});
test("full restore pauses and clears private memory, restores only safely recovered prior bytes; mismatch never overwrites",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const before=f.store.get(key);f.ctx.tx=f.run("evaLearningPrepareRestore()");
 assert.equal(f.memory.restorePending,true);assert.equal(f.memory.enabled,false);assert.deepEqual(f.memory.summaries,[]);assert.equal(f.run("evaLearningRead().status"),"restore-paused");
 f.run("evaLearningReview()");assert.equal(f.memory.restorePending,true);assert.equal(f.run("evaLearningFinishRestore(tx,true)"),true);assert.equal(f.store.get(key),before);
 f.ctx.tx=f.run("evaLearningPrepareRestore()");assert.equal(f.run("evaLearningFinishRestore(tx,false)"),true);assert.equal(f.memory,null);assert.equal(f.run("evaLearningRead().status"),"off");
 await f.run("evaLearningEnable()");f.ctx.tx=f.run("evaLearningPrepareRestore()");const marker=f.store.get(key);f.store.set(key,JSON.stringify({...f.memory,restorePending:false}));assert.equal(f.run("evaLearningFinishRestore(tx,true)"),false);assert.notEqual(f.store.get(key),before);assert.notEqual(f.store.get(key),marker);
});
test("learning module has no network, timer, native bridge or backup-key inclusion; source integration is guarded",()=>{
 assert.doesNotMatch(learning,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|setInterval|setTimeout|LifeExpAndroid/);
 const data=read("data");assert.doesNotMatch(data.slice(data.indexOf("const LIFE_SAVE_KEYS"),data.indexOf("const LIFE_SAVE_KEYS")+350),/EVA_LOCAL_LEARNING_KEY/);
 assert.match(data,/evaLearningPrepareRestore\(\)/);assert.match(data,/evaLearningFinishRestore\(learningRestore,false\)/);
 assert.match(read("core"),/typeof evaLearningView==="function"\)evaLearningView\(id\)/);
});
test("Independent source permission pauses reads and retains earlier counts without modifying other data",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const original=f.memory.summaries[0],rawDiary=f.store.get(healthKey);
 assert.equal(f.run("evaLearningToggleSource('meals')"),true);assert.equal(f.run("evaLearningToggleSource('workouts')"),true);
 f.store.set(taskKey,JSON.stringify([task("new")]));const n=f.reads.length;
 assert.equal(f.run("evaLearningReview()"),true);
 assert.ok(f.reads.slice(n).includes(taskKey));assert.ok(!f.reads.slice(n).includes(healthKey));
 assert.deepEqual(f.memory.summaries[0],{...original,tasks:{planned:1,completed:0}});
 assert.equal(f.store.get(healthKey),rawDiary);assert.equal(f.run("evaLearningToggleSource('tasks')"),true);
 const before=f.store.get(key),m=f.reads.length;assert.equal(f.run("evaLearningReview()"),false);
 assert.ok(!f.reads.slice(m).includes(taskKey)&&!f.reads.slice(m).includes(healthKey));assert.equal(f.store.get(key),before);
 const a=JSON.parse(f.store.get(accountKey));assert.deepEqual(a,{...account,evaLearningScope:token,evaLearningAccess:{tasks:false,meals:false,workouts:false}});
 const reload=fixture(f.store);assert.equal(reload.run("evaLearningRead().status"),"on");reload.run("evaLearningRender()");
 assert.equal(reload.els.evaLearningSourceMealsState.textContent,"Paused");
 assert.equal(reload.run("evaLearningToggleSource('invalid')"),false);
});
test("Hidden modules and features stop learning from those sources and exclude their categorized tasks",async()=>{
 const f=fixture();f.store.set(profileKey,JSON.stringify({modules:{finance:false,health:false}}));
 f.store.set(taskKey,JSON.stringify([task("personal"),{...task("finance"),area:"Finance"},{...task("health"),area:"Health"}]));
 await f.run("evaLearningEnable()");assert.ok(!f.reads.includes(healthKey));
 assert.deepEqual(f.memory.summaries,[{date:day,tasks:{planned:1,completed:0},meals:null,workouts:null}]);
 assert.equal(f.els.evaLearningSourceMealsState.textContent,"Feature hidden");
 f.store.set(profileKey,JSON.stringify({modules:{finance:true,health:true},features:{debt:true,planner:true,nutrition:false,workouts:true,watch:true}}));
 f.run("evaLearningReview();evaLearningRender()");assert.deepEqual(f.memory.summaries[0],{date:day,tasks:{planned:3,completed:0},meals:null,workouts:{planned:1,completed:0}});
 assert.equal(f.els.evaLearningSourceMealsState.textContent,"Feature hidden");assert.equal(f.els.evaLearningSourceWorkoutsState.textContent,"Allowed");
});
test("Malformed access is fail-closed and uncertain account write pauses learning",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");
 f.store.set(accountKey,JSON.stringify({...JSON.parse(f.store.get(accountKey)),evaLearningAccess:{tasks:true}}));
 const n=f.reads.length;assert.equal(f.run("evaLearningReview()"),false);assert.ok(!f.reads.slice(n).includes(taskKey)&&!f.reads.slice(n).includes(healthKey));
 assert.equal(f.run("evaLearningToggleSource('tasks')"),true);assert.deepEqual(JSON.parse(f.store.get(accountKey)).evaLearningAccess,{tasks:true,meals:false,workouts:false});
 f.fail("noop",accountKey);assert.equal(f.run("evaLearningToggleSource('meals')"),false);assert.equal(f.run("evaLearningReview()"),false);assert.equal(f.els.evaLearningSourceMeals.disabled,true);
});
test("Invalid or changing profile permissions cannot overwrite an earlier summary",async()=>{
 const f=fixture();await f.run("evaLearningEnable()");const prior=f.store.get(key);
 f.store.set(profileKey,JSON.stringify({features:{nutrition:false}}));const n=f.reads.length;assert.equal(f.run("evaLearningReview()"),false);assert.ok(!f.reads.slice(n).includes(taskKey));assert.equal(f.store.get(key),prior);
 f.store.delete(profileKey);f.store.set(taskKey,JSON.stringify([task("changed")]));const oldGet=f.storage.getItem;
 f.storage.getItem=function(k){if(k===taskKey)f.store.set(profileKey,JSON.stringify({modules:{finance:true,health:false}}));return oldGet.call(this,k)};
 assert.equal(f.run("evaLearningReview()"),false);assert.equal(f.store.get(key),prior);
});
