const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n"),date="2027-01-02";
const step={source:"ute-watch",date,hour:7,steps:100,observedAt:1000,extension:{keep:true}};
const plan={id:"plan-1",date,food:"Sample planned meal",meal:"Lunch",kcal:123,loggedEntryId:null,extra:"keep"};
const workout={id:"w1",date,title:"Sample walk",category:"Cardio",difficulty:"Any level",equipment:"None",minutes:10,done:false,notes:"",extension:"keep"};
function fixture(){
 let raw=JSON.stringify({steps:[step],vitals:[{bad:true}],sleep:"damaged",watchSports:null,unknown:{keep:true},plans:[plan],workouts:[workout]}),logged=true,failRead=false,failWrite=false,unconfirmed=false,writes=0,refreshes=0,confirm=true,change=null,formValues=null,readCount=0,profileRaw=JSON.stringify({name:"Synthetic",height:"170",weight:"85",extra:{keep:true}}),profileFail=false;
 const notices=[],els={healthMealFood:{value:"Sample meal"},healthMealKcal:{value:"123"},healthMealDate:{value:date,dataset:{}},healthMealType:{value:"Lunch"}};
 const storage={getItem:k=>{readCount++;if(failRead)throw Error("read failed");return k==="profile"?profileRaw:raw},setItem:(k,v)=>{if(k==="profile"){if(profileFail)throw Error("profile quota");profileRaw=v;return}writes++;if(failWrite)throw Error("diary quota");if(!unconfirmed)raw=v},removeItem:k=>{if(k==="profile")profileRaw=null;else raw=null}};
 const ctx=vm.createContext({window:{localStorage:storage},KEY_LOGIN:"login",KEY_PROFILE:"profile",loadHealthMeasurements:()=>{},lifeDateToday:()=>date,storageGet:k=>k==="login"?(logged?"true":null):raw,storageSet:(k,v)=>{writes++;if(failWrite)return false;if(!unconfirmed)raw=v;return true},lifeSaveBusy:false,lifeToast:s=>notices.push(s),document:{getElementById:id=>els[id]},lifeAskForm:async()=>{if(change)change();return formValues},lifeConfirm:async()=>{if(change)change();return confirm},cfShowModal(){},lifeEscape:String,cfCloseModal(){},exerciseSelectedValid:()=>true});
 vm.runInContext(src,ctx);ctx.renderHealthDiary=()=>refreshes++;ctx.evt={preventDefault(){},currentTarget:{reportValidity:()=>true}};
 return {ctx,notices,els,run:code=>vm.runInContext(code,ctx),get profile(){return JSON.parse(profileRaw)},get profileRaw(){return profileRaw},setProfile:v=>profileRaw=v,failProfile:v=>profileFail=v,get data(){return JSON.parse(raw)},get raw(){return raw},get writes(){return writes},get refreshes(){return refreshes},get readCount(){return readCount},seed:v=>raw=JSON.stringify(v),seedRaw:v=>raw=v,failRead:v=>failRead=v,failWrite:v=>failWrite=v,unconfirmed:v=>unconfirmed=v,confirm:v=>confirm=v,change:v=>change=v,formValues:v=>formValues=v,logout:()=>logged=false};
}
function preserved(actual,original,except=[]){
 for(const k of Object.keys(original))if(!except.includes(k))assert.deepEqual(actual[k],original[k],k);
}
test("manual meal, water and workout controls preserve exact watch and unrelated health records",()=>{
 const f=fixture(),before=f.data;f.run("saveHealthMeal(evt)");
 assert.equal(f.writes,1);assert.equal(f.data.entries[0].food,"Sample meal");preserved(f.data,before);
 assert.equal("weights" in f.data,false);
 f.run("addHealthWater(250)");assert.equal(f.writes,2);assert.equal(f.data.water[0].ml,250);preserved(f.data,before);
 f.run('toggleHealthWorkout("w1")');assert.equal(f.writes,3);assert.equal(f.data.workouts[0].done,true);assert.equal(f.data.workouts[0].extension,"keep");preserved(f.data,before,["workouts"]);
});
test("planned meal linked save and deletion are atomic and leave extensions/unrelated watch data intact",async()=>{
 const f=fixture(),before=f.data;f.run('openHealthMealForm(null,"plan-1");saveHealthMeal(evt)');
 const id=f.data.entries[0].id;assert.equal(f.data.plans[0].loggedEntryId,id);assert.equal(f.data.plans[0].extra,"keep");
 preserved(f.data,before,["plans"]);f.ctx.id=id;
 f.confirm(false);await f.run("openHealthMealForm(id);deleteHealthMeal()");assert.equal(f.writes,1);
 f.confirm(true);await f.run("deleteHealthMeal()");assert.equal(f.writes,2);assert.equal(f.data.entries.length,0);assert.equal(f.data.plans[0].loggedEntryId,null);preserved(f.data,before,["plans"]);
});
test("invalid affected array, duplicate ids, or invalid root fail closed without clearing watch history",()=>{
 for(const entries of ["damaged",[{id:"a",date,food:"ok",kcal:1},{id:"a",date,food:"dup",kcal:2}],[{bad:true}]]){
  const f=fixture();f.seed({...f.data,entries});const before=f.raw;f.run("saveHealthMeal(evt)");assert.equal(f.writes,0);assert.equal(f.raw,before);assert.match(f.notices.at(-1),/need review/);
 }
 const f=fixture();f.seedRaw("bad json");f.run("addHealthWater(250)");assert.equal(f.writes,0);assert.equal(f.raw,"bad json");
});
test("read, write and unconfirmed write, busy backup and logout cannot report manual save success",()=>{
 for(const mode of ["read","write","unconfirmed","busy","logout"]){
  const f=fixture(),before=f.raw;
  if(mode==="read")f.failRead(true);if(mode==="write")f.failWrite(true);if(mode==="unconfirmed")f.unconfirmed(true);if(mode==="busy")f.ctx.lifeSaveBusy=true;if(mode==="logout")f.logout();
  f.run("addHealthWater(250)");assert.equal(f.writes,["write","unconfirmed"].includes(mode)?1:0,mode);assert.equal(f.raw,before);assert.equal(f.refreshes,0);assert.ok(!f.notices.includes("Water logged."));assert.equal(f.ctx.lifeSaveBusy,mode==="busy");
 }
});
test("target dialog retains contemporaneous watch updates; same-target concurrent edit rejected",async()=>{
 const f=fixture();f.formValues(["1800"]);f.change(()=>f.seed({...f.data,steps:[{...step,steps:111}]}));
 await f.run("editHealthDiaryTarget()");assert.equal(f.data.target,1800);assert.equal(f.data.steps[0].steps,111);
 f.formValues(["2100"]);f.change(()=>f.seed({...f.data,target:1600}));
 await f.run("editHealthDiaryTarget()");assert.equal(f.data.target,1600);assert.equal(f.writes,1);
 f.formValues(["1800"]);f.change(null);await f.run("editHealthWaterTarget()");assert.equal(f.data.waterTarget,1800);assert.equal(f.data.steps[0].extension.keep,true);
});
test("manual weight form enforces unique daily records and helper does not create absent empty fields",async()=>{
 const f=fixture();f.formValues(["80.5"]);await f.run("openHealthWeightForm()");assert.equal(f.data.weights[0].kg,80.5);assert.equal(f.profile.weight,"80.5");assert.deepEqual(f.profile.extra,{keep:true});assert.equal(f.data.sleep,"damaged");
 f.run('healthManualMutation(["weights"],x=>x.weights.push({...x.weights[0],id:"duplicate-day"}))');assert.equal(f.writes,1);
 const before=f.raw;f.run('healthManualMutation(["entries"],()=>{})');assert.equal(f.raw,before);assert.equal(f.writes,1);
});
test("raw diary changing during edit or a failed linked save never overwrites that snapshot",()=>{
 const f=fixture();f.ctx.concurrent=()=>f.seed({...f.data,unknown:{newer:true}});
 f.run('healthManualMutation(["water"],d=>{d.water.push({id:"w",date:healthDiaryDay,ml:100});concurrent()})');
 assert.equal(f.writes,0);assert.deepEqual(f.data.unknown,{newer:true});assert.ok(!("water" in f.data));
 f.seed({...f.data,plans:[{bad:true}]});const before=f.raw;f.run('healthPlanSourceId="plan-1";saveHealthMeal(evt)');
 assert.equal(f.writes,0);assert.equal(f.raw,before);assert.ok(!("entries" in f.data));
});
const meal={id:"meal-a",date,food:"Sample meal",meal:"Lunch",kcal:123,extension:{preserve:true}};
const other={id:"meal-b",date,food:"Other meal",meal:"Snack",kcal:50};
test("stale opened meal cannot overwrite a newer same-id diary entry, and a current edit can preserve unrelated updates",()=>{
 const f=fixture();f.seed({...f.data,entries:[meal,other]});f.run('openHealthMealForm("meal-a")');
 f.els.healthMealFood.value="Changed name";f.seed({...f.data,entries:[{...meal,kcal:456},other]});const newer=f.raw;
 f.run("saveHealthMeal(evt)");assert.equal(f.writes,0);assert.equal(f.raw,newer);assert.equal(f.els.healthMealFood.value,"Changed name");assert.match(f.notices.at(-1),/Reopen it to review before saving/);
 f.run('openHealthMealForm("meal-a")');f.els.healthMealKcal.value="456";f.seed({...f.data,entries:[{...meal,kcal:456},{...other,kcal:70}]});f.run("saveHealthMeal(evt)");
 assert.equal(f.writes,1);assert.equal(f.data.entries[0].food,"Changed name");assert.equal(f.data.entries[0].kcal,456);assert.deepEqual(f.data.entries[0].extension,meal.extension);assert.equal(f.data.entries[1].kcal,70);
});
test("stale deletion after confirmation preserves changed meal and current plan links",async()=>{
 const f=fixture();f.seed({...f.data,entries:[meal,other],plans:[{...plan,loggedEntryId:meal.id}]});f.run('openHealthMealForm("meal-a")');
 f.change(()=>f.seed({...f.data,entries:[{...meal,kcal:456},other]}));await f.run("deleteHealthMeal()");assert.equal(f.writes,0);assert.equal(f.data.entries[0].kcal,456);assert.equal(f.data.plans[0].loggedEntryId,meal.id);assert.match(f.notices.at(-1),/Reopen it to review before deleting/);
 f.change(null);f.run('openHealthMealForm("meal-a")');await f.run("deleteHealthMeal()");assert.equal(f.writes,1);assert.deepEqual(f.data.entries,[other]);assert.equal(f.data.plans[0].loggedEntryId,null);
});
test("changed or removed planned source is not silently logged or duplicated",()=>{
 const f=fixture();f.run('openHealthMealForm(null,"plan-1")');f.seed({...f.data,plans:[{...plan,kcal:456}]});const newer=f.raw;
 f.run("saveHealthMeal(evt)");assert.equal(f.writes,0);assert.equal(f.raw,newer);assert.match(f.notices.at(-1),/planned meal changed/);
 f.run('openHealthMealForm(null,"plan-1")');f.els.healthMealKcal.value="456";f.run("saveHealthMeal(evt)");assert.equal(f.writes,1);assert.equal(f.data.entries[0].kcal,456);assert.equal(f.data.plans[0].loggedEntryId,f.data.entries[0].id);
});
test("quota failure on an existing meal leaves revision and draft available for a safe retry",()=>{
 const f=fixture();f.seed({...f.data,entries:[meal]});f.run('openHealthMealForm("meal-a")');f.els.healthMealFood.value="Changed name";const prior=f.raw;
 f.failWrite(true);f.run("saveHealthMeal(evt)");assert.equal(f.raw,prior);assert.equal(f.writes,1);assert.ok(!f.notices.includes("Meal saved."));assert.equal(f.els.healthMealFood.value,"Changed name");
 f.failWrite(false);f.run("saveHealthMeal(evt)");assert.equal(f.data.entries[0].food,"Changed name");assert.equal(f.writes,2);assert.equal(f.data.entries.length,1);
});

test("weight mutations update profile using latest dated record, not insertion order, and leave last known weight after deleting all logs",()=>{
 const f=fixture();
 f.run('healthManualMutation(["weights"],d=>d.weights.push({id:"today",date:"2027-01-02",kg:80.5}))');
 assert.equal(f.profile.weight,"80.5");
 f.run('healthManualMutation(["weights"],d=>d.weights.push({id:"old",date:"2026-12-30",kg:99}))');
 assert.equal(f.profile.weight,"80.5");
 f.run('healthManualMutation(["weights"],d=>d.weights[0].kg=79.3)');
 assert.equal(f.profile.weight,"79.3");
 f.run('healthManualMutation(["weights"],d=>d.weights=d.weights.filter(w=>w.id!=="today"))');
 assert.equal(f.profile.weight,"99");
 f.run('healthManualMutation(["weights"],d=>d.weights=[])');
 assert.equal(f.profile.weight,"99");
 assert.deepEqual(f.profile.extra,{keep:true});
});
test("weight and profile pair rejects damaged profile and rolls back exact profile bytes when diary write fails",()=>{
 for(const mode of ["damaged","profile-quota","diary-quota","unconfirmed"]){
  const f=fixture(),before=f.raw;
  if(mode==="damaged")f.setProfile("not JSON");
  if(mode==="profile-quota")f.failProfile(true);
  if(mode==="diary-quota")f.failWrite(true);
  if(mode==="unconfirmed")f.unconfirmed(true);
  const old=f.profileRaw;
  assert.equal(f.run('healthManualMutation(["weights"],d=>d.weights.push({id:"today",date:"2027-01-02",kg:80.5}))'),false,mode);
  assert.equal(f.raw,before,mode);assert.equal(f.profileRaw,old,mode);
 }
});
