const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const code=["health","wearable"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const date="2027-01-02",next="2027-01-03",plan={id:"p1",date,food:"Synthetic lunch",meal:"Lunch",kcal:400,loggedEntryId:null},entry={id:"e1",date:next,food:"Actual lunch",meal:"Lunch",kcal:400};
function fixture(seed={plans:[plan],entries:[],workouts:[]}){
 let raw=JSON.stringify(seed),writes=0,modal="",notices=[],logOpen=[];
 const elements={healthMealFood:{value:"Actual lunch"},healthMealKcal:{value:"400"},healthMealDate:{value:next,dataset:{}},healthMealType:{value:"Lunch"}};
 const ctx=vm.createContext({KEY_LOGIN:"login",lifeDateToday:()=>date,storageGet:k=>k==="login"?"true":raw,storageSet:(k,v)=>{raw=v;writes++;return true},lifeSaveBusy:false,window:{localStorage:{getItem:()=>raw}},lifeToast:s=>notices.push(s),document:{getElementById:id=>elements[id]},lifeEscape:v=>String(v),lifeConfirm:async()=>true,cfShowModal:(title,body)=>{modal=body;logOpen.push(title)},cfCloseModal(){},exerciseSelectedValid:()=>true});
 vm.runInContext(code,ctx);ctx.renderHealthDiary=()=>{};ctx.evt={preventDefault(){},currentTarget:{reportValidity:()=>true}};
 return {ctx,run:s=>vm.runInContext(s,ctx),elements,notices,logOpen,get modal(){return modal},get raw(){return raw},get data(){return JSON.parse(raw)},get writes(){return writes},seed:v=>raw=JSON.stringify(v)};
}
test("linked other-date meal is not same-day success, and calories belong only to the actual diary date",()=>{
 const f=fixture({plans:[{...plan,loggedEntryId:entry.id}],entries:[entry],workouts:[]});
 const p=f.run('healthDailySummary(healthDiaryLoad(),"2027-01-02")'),e=f.run('healthDailySummary(healthDiaryLoad(),"2027-01-03")');
 assert.equal(p.calories,0);assert.equal(p.plannedDone,0);assert.equal(p.plannedOtherDay,1);assert.equal(p.plans.length,1);
 assert.equal(e.calories,400);assert.equal(e.loggedMeals,1);assert.equal(e.plannedDone,0);assert.equal(e.plannedOtherDay,0);
 assert.equal(f.run("healthPlanIsLogged(healthDiaryLoad().plans[0],healthDiaryLoad())"),true);
 assert.match(f.run("healthPlanLogNote(healthDiaryLoad().plans[0],healthDiaryLoad())"),/Logged on 3 Jan 2027 · not counted/);
 assert.equal(f.writes,0);
});
test("actual cross-date log is atomic, a stale duplicate log is rejected, existing action opens edit instead of creation",()=>{
 const f=fixture();f.run('openHealthMealForm(null,"p1");saveHealthMeal(evt)');
 assert.equal(f.data.entries.length,1);const id=f.data.entries[0].id;assert.equal(f.data.plans[0].loggedEntryId,id);assert.equal(f.data.entries[0].date,next);assert.equal(f.writes,1);
 f.run('healthPlanSourceId="p1";saveHealthMeal(evt)');assert.equal(f.data.entries.length,1);assert.equal(f.writes,1);assert.match(f.notices.at(-1),/already logged/);
 f.run('logHealthPlan("p1")');assert.equal(f.logOpen.at(-1),"Edit meal");assert.equal(f.run("healthEditingId"),id);assert.match(f.modal,/actual diary date/);
 f.run('openHealthMealForm(null,"p1")');assert.equal(f.logOpen.length,2);assert.match(f.notices.at(-1),/already logged/);
 f.run('openHealthMealForm("missing")');assert.equal(f.logOpen.length,2);assert.match(f.notices.at(-1),/no longer available/);
});
test("moving the linked entry or plan date changes completion only, deletion clears links; dangling legacy links can be logged",async()=>{
 const f=fixture({plans:[{...plan,loggedEntryId:entry.id}],entries:[entry],workouts:[]});
 f.run('logHealthPlan("p1")');f.elements.healthMealDate.value=date;f.run('saveHealthMeal(evt)');
 assert.equal(f.data.entries.length,1);assert.equal(f.data.entries[0].id,entry.id);assert.equal(f.data.plans[0].loggedEntryId,entry.id);
 assert.equal(f.run('healthDailySummary(healthDiaryLoad(),"2027-01-02").plannedDone'),1);
 f.seed({...f.data,plans:[{...f.data.plans[0],date:next}]});
 assert.equal(f.run('healthDailySummary(healthDiaryLoad(),"2027-01-03").plannedOtherDay'),1);
 assert.equal(f.run('healthDailySummary(healthDiaryLoad(),"2027-01-02").calories'),400);
 await f.run('openHealthMealForm("e1");deleteHealthMeal()');assert.equal(f.data.entries.length,0);assert.equal(f.data.plans[0].loggedEntryId,null);
 f.seed({...f.data,plans:[{...f.data.plans[0],loggedEntryId:"legacy-dangling"}]});
 assert.equal(f.run("healthPlanIsLogged(healthDiaryLoad().plans[0],healthDiaryLoad())"),false);
 f.run('logHealthPlan("p1")');assert.equal(f.logOpen.at(-1),"Log meal");assert.equal(f.run("healthPlanSourceId"),"p1");
});
test("date-only local label is stable for year boundary and matching/missing notes are distinct without storage writes",()=>{
 const f=fixture({plans:[{...plan,loggedEntryId:entry.id}],entries:[{...entry,date:"2026-12-31"}],workouts:[]});
 assert.equal(f.run("healthPlanLoggedDate('2026-12-31')"),"31 Dec 2026");
 assert.match(f.run("healthPlanLogNote(healthDiaryLoad().plans[0],healthDiaryLoad())"),/31 Dec 2026/);
 f.seed({...f.data,entries:[{...entry,date}]});assert.equal(f.run("healthPlanLogNote(healthDiaryLoad().plans[0],healthDiaryLoad())"),"Logged on planned date.");
 f.seed({...f.data,entries:[]});assert.equal(f.run("healthPlanLogNote(healthDiaryLoad().plans[0],healthDiaryLoad())"),"");assert.equal(f.writes,0);
});

test("active planner hides completed plans (including cross-date logs), retains missing-link plans and data",()=>{
 const f=fixture({plans:[{...plan,id:"p1",loggedEntryId:entry.id},{...plan,id:"p2",meal:"Breakfast",loggedEntryId:"same"},{...plan,id:"p3",meal:"Dinner",loggedEntryId:"missing"},{...plan,id:"p4",meal:"Lunch"}],entries:[entry,{...entry,id:"same",date}],workouts:[]});
 const parts=f.run("healthPlanPartition(healthDiaryLoad().plans,healthDiaryLoad())");
 assert.deepEqual(Array.from(parts.active.map(p=>p.id)),["p4","p3"]);
 assert.deepEqual(Array.from(parts.logged.map(p=>p.id)),["p2","p1"]);
 assert.equal(f.data.plans.length,4);assert.equal(f.writes,0);
 const data=f.data;data.entries=data.entries.filter(e=>e.id!==entry.id);f.seed(data);
 const after=f.run("healthPlanPartition(healthDiaryLoad().plans,healthDiaryLoad())");
 assert.ok(after.active.some(p=>p.id==="p1"));assert.equal(after.logged.length,1);
});
test("Nutrition places diary before planner and keeps logged plans in a collapsed details disclosure",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const nutrition=html.slice(html.indexOf('data-health-panel="nutrition"'),html.indexOf('data-health-panel="workouts"'));
 assert.ok(nutrition.indexOf('Calorie Diary')<nutrition.indexOf('Meal planner'));
 assert.ok(nutrition.indexOf('Meal planner')<nutrition.indexOf('My foods'));
 assert.match(nutrition,/<details id="healthCompletedPlans" class="health-completed-plans hidden">/);
 assert.match(code,/partition\.active\.map\(planRow\)/);assert.match(code,/partition\.logged\.map\(planRow\)/);
});

test("latest five are selected-day and newest appended first without fabricated timestamps",()=>{
 const rows=[...Array.from({length:7},(_,i)=>({id:"m"+i,date,food:"Food "+i,meal:"Lunch",kcal:i+1})),{id:"past",date:"2027-01-01",food:"Yesterday",meal:"Breakfast",kcal:50}];
 const f=fixture({plans:[],entries:rows,workouts:[]});
 const preview=f.run("healthMealPreview(healthDiaryLoad().entries,'2027-01-02')");
 assert.deepEqual(Array.from(preview.map(e=>e.id)),["m6","m5","m4","m3","m2"]);
 assert.equal(f.run("healthMealHistoryFilter(healthDiaryLoad().entries).length"),8);
 assert.equal(f.run("healthMealHistoryFilter(healthDiaryLoad().entries,'Yesterday','Breakfast').length"),1);
 assert.equal(f.run("healthMealHistoryFilter(healthDiaryLoad().entries,'','all','2027-01-02').length"),7);
 const readOnly=f.run("healthMealRowMarkup(healthDiaryLoad().entries[0])");
 assert.match(readOnly,/<div class="health-diary-entry health-diary-preview-row">/);assert.doesNotMatch(readOnly,/button|onclick|data-entry-id/);
 assert.match(f.run("healthMealRowMarkup(healthDiaryLoad().entries[0],true,true)"),/onclick="healthMealHistoryOpen/);
 assert.equal(f.writes,0);
});

test("Nutrition contains water and weight panels and retired Progress alias routes to Nutrition",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const nutrition=html.slice(html.indexOf('data-health-panel="nutrition"'),html.indexOf('data-health-panel="workouts"'));
 assert.match(nutrition,/id="healthWaterDiaryCard"/);assert.match(nutrition,/id="healthWeightDiaryCard"/);
 assert.doesNotMatch(html,/data-health-tab="progress"|data-health-panel="progress"/);
 assert.equal((html.match(/id="healthWaterTotal"/g)||[]).length,1);assert.equal((html.match(/id="healthWeightList"/g)||[]).length,1);
 const f=fixture();f.ctx.document.querySelectorAll=()=>[];f.ctx.lifeFeatureEnabled=()=>true;f.run("setHealthTab('progress')");assert.equal(f.run("healthTab"),"nutrition");
 f.ctx.lifeFeatureEnabled=()=>false;f.ctx.renderWatchCard=()=>{};f.run("setHealthTab('nutrition')");assert.equal(f.run("healthTab"),"overview");
});
