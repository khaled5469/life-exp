const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const code=["health","wearable"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const date="2027-01-02",food={id:"food-egg",name:"Boiled egg",unit:"egg",perUnitKcal:70},portion={foodId:food.id,name:food.name,unit:food.unit,perUnitKcal:70,quantity:2};
function fixture(){
 let raw=JSON.stringify({entries:[],plans:[],foods:[food],workouts:[],extension:{keep:true}}),writes=0,notices=[];
 const elements={};
 const ctx=vm.createContext({KEY_LOGIN:"login",lifeDateToday:()=>date,storageGet:k=>k==="login"?"true":raw,storageSet:(k,v)=>{raw=v;writes++;return true},lifeSaveBusy:false,window:{localStorage:{getItem:()=>raw}},lifeToast:s=>notices.push(s),document:{getElementById:id=>elements[id]},lifeEscape:v=>String(v),structuredClone,lifeConfirm:async()=>true,cfShowModal(){},cfCloseModal(){},exerciseSelectedValid:()=>true});
 vm.runInContext(code,ctx);ctx.renderHealthDiary=()=>{};ctx.evt={preventDefault(){},currentTarget:{reportValidity:()=>true}};
 return {ctx,run:s=>vm.runInContext(s,ctx),elements,notices,get raw(){return raw},get data(){return JSON.parse(raw)},get writes(){return writes},seed:v=>raw=JSON.stringify(v)};
}
test("user-defined portion calories use bounded decimal arithmetic with explicit nearest-whole rounding",()=>{
 const f=fixture();
 for(const [a,b,result] of [[70,2,140],[70,1.5,105],[0,3,0],[0.1,5,1],[0.1,4,0],[70,0,null],[70,-1,null],[70,1.0001,null],[70,1001,null],[100000,2,null],["1e2",2,null],["70.001",1,null]]){f.ctx.a=a;f.ctx.b=b;assert.equal(f.run("healthFoodCalories(a,b)"),result)}
 f.ctx.food=food;assert.equal(f.run("healthFoodValid(food)"),true);f.ctx.portion=portion;assert.equal(f.run("healthFoodPortionValid(portion)"),true);
 assert.equal(f.run("healthFoodPortionMatches({food:'Boiled egg',kcal:140,foodPortion:portion})"),true);
 assert.equal(f.run("healthFoodPortionMatches({food:'Boiled egg',kcal:141,foodPortion:portion})"),false);
 assert.equal(f.run("healthFoodListValid([food,food])"),false);
});
test("saved food list is scoped to its own field; editing/removing definition does not recalculate existing portions",()=>{
 const f=fixture();let data=f.data;data.entries=[{id:"log",date,food:food.name,meal:"Breakfast",kcal:140,foodPortion:portion}];f.seed(data);
 f.run("healthManualMutation(['foods'],d=>{d.foods[0].perUnitKcal=80})");
 assert.equal(f.data.entries[0].kcal,140);assert.equal(f.data.entries[0].foodPortion.perUnitKcal,70);assert.deepEqual(f.data.extension,{keep:true});
 f.run("healthManualMutation(['foods'],d=>{d.foods=[]})");assert.equal(f.data.entries.length,1);assert.equal(f.run("healthDiaryLoad().entries[0].foodPortion.quantity"),2);
 const before=f.raw;f.run("healthManualMutation(['foods'],d=>{d.foods=[{id:'bad'}]})");assert.equal(f.raw,before);
});
test("selected food snapshot is reviewed and rejected when its current definition changes; manual detach removes snapshot",()=>{
 const f=fixture();f.ctx.food=food;f.ctx.portion=portion;
 assert.equal(f.run("healthFoodSourceUnchanged(food,healthDiaryLoad())"),true);
 f.run("healthManualMutation(['foods'],d=>{d.foods[0].perUnitKcal=80})");
 assert.equal(f.run("healthFoodSourceUnchanged(food,healthDiaryLoad())"),false);
 assert.equal(f.run("healthFoodSourceUnchanged(null,healthDiaryLoad())"),true);
 assert.equal(f.run("Object.hasOwn(healthFoodApplySnapshot({foodPortion:portion,kcal:140},null),'foodPortion')"),false);
 const before=f.raw;
 f.run("healthManualMutation(['entries'],d=>{d.entries.push({id:'bad',food:'Boiled egg',meal:'Breakfast',date:'2027-01-02',kcal:141,foodPortion:portion})})");assert.equal(f.raw,before);
});
test("source integrates portion snapshot, manual save guard, and portable backup validation",()=>{
 const data=fs.readFileSync(path.join(__dirname,"../assets/data.js"),"utf8"),html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(code,/healthFoodPortionMarkup\("healthMeal",diary,draft\)/);assert.match(code,/healthFoodPortionMarkup\("healthPlan",diary,old\)/);assert.match(code,/healthFoodSourceUnchanged\(selected.source,diary\)/);assert.match(code,/JSON.stringify\(old\)!==healthPlanEditingRevision/);
 assert.match(data,/healthFoodListValid\(d.health.foods\)/);assert.match(data,/healthFoodPortionMatches\(e\)/);assert.match(html,/onclick="openHealthFoodLibrary\(\)"/);
});
