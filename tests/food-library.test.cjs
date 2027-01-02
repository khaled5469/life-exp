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
 assert.match(code,/healthFoodPortionMarkup\("healthMeal",diary,draft,presetId\)/);assert.match(code,/healthFoodPortionMarkup\("healthPlan",diary,old,presetId\)/);assert.match(code,/healthFoodSourceUnchanged\(selected.source,diary\)/);assert.match(code,/JSON.stringify\(old\)!==healthPlanEditingRevision/);
 assert.match(data,/healthFoodListValid\(d.health.foods\)/);assert.match(data,/healthFoodPortionMatches\(e\)/);assert.match(html,/onclick="openHealthFoodLibrary\(\)"/);
});

test("restaurant estimates are separate, searchable, unique and valid immutable snapshots",()=>{
 const f=fixture();
 assert.equal(f.run("HEALTH_RESTAURANT_FOODS.length"),409);
 assert.equal(f.run("HEALTH_RESTAURANT_FOODS.every(p=>healthFoodValid(p.food)&&Object.isFrozen(p.food)&&Object.isFrozen(p))"),true);
 assert.equal(f.run("new Set(HEALTH_RESTAURANT_FOODS.map(p=>p.food.id)).size"),409);
 assert.equal(f.run("healthRestaurantSearch('tomyam seafood','tomyam').some(p=>p.food.id==='food-preset-tomyam-seafood')"),true);
 assert.equal(f.run("healthRestaurantSearch('roti','tomyam').length"),0);
 assert.equal(f.run("healthRestaurantPreset('unknown')"),null);
 assert.equal(f.run("healthFoodSelected({choice:'preset:food-preset-roti-canai'}).perUnitKcal"),301);
 assert.equal(f.run("healthDiaryLoad().foods.length"),1);
 assert.equal(f.run("healthFoodCalories(301,2)"),602);
 assert.equal(f.run("healthRestaurantPreset('food-preset-tomyam-rice-egg').food.perUnitKcal"),520);
});
test("preset per-serving adjustments are stored as historical portions, not personal food edits",()=>{
 const f=fixture();
 const id="healthMeal";f.elements[id+"SavedFood"]={value:"preset:food-preset-roti-canai"};f.elements[id+"Quantity"]={value:"1.5"};f.elements[id+"Estimate"]={value:"280"};
 f.run("healthFoodDraft={prefix:'healthMeal',choice:'preset:food-preset-roti-canai',form:{isConnected:true},foods:[],saved:null}");
 const selected=f.run("healthFoodReadPortion('healthMeal')");
 assert.equal(selected.source,null);assert.equal(selected.portion.perUnitKcal,280);assert.equal(selected.portion.quantity,1.5);
 f.ctx.p=selected.portion;assert.equal(f.run("healthFoodPortionMatches({food:p.name,kcal:420,foodPortion:p})"),true);
 assert.equal(f.run("healthRestaurantPreset('food-preset-roti-canai').food.perUnitKcal"),301);
 f.elements[id+"Estimate"].value="-1";assert.equal(f.run("healthFoodReadPortion('healthMeal')"),null);
 assert.equal(f.run("healthDiaryLoad().foods.length"),1);
});

test("drink volume scaling is bounded and deterministic; metadata never implies recipe calories",()=>{
 const f=fixture();
 assert.equal(f.run("healthDrinkScaledKcal(140,340)"),140);
 assert.equal(f.run("healthDrinkScaledKcal(140,170)"),70);
 assert.equal(f.run("healthDrinkScaledKcal(140,500)"),205.88);
 assert.equal(f.run("healthDrinkScaledKcal(100,0)"),null);
 assert.equal(f.run("healthDrinkScaledKcal(100,5001)"),null);
 assert.equal(f.run("healthDrinkScaledKcal(100,1.5)"),null);
 assert.equal(f.run("healthDrinkScaledKcal(0,340)"),0);
 assert.equal(f.run("healthDrinkDetailsValid({volumeMl:340,temperature:'iced',sugar:'less',referenceKcal:140})"),true);
 assert.equal(f.run("healthDrinkDetailsValid({volumeMl:340,temperature:'toString',sugar:'less',referenceKcal:140})"),false);
 assert.equal(f.run("healthDrinkDetailsValid({volumeMl:340,temperature:{toString:'bad'},sugar:'less',referenceKcal:140})"),false);
 assert.equal(f.run("healthDrinkDetailsValid({volumeMl:340,temperature:'iced',sugar:'less',referenceKcal:'140'})"),false);
 f.ctx.drink={volumeMl:500,temperature:"iced",sugar:"less",referenceKcal:140};
 f.ctx.p={foodId:"food-preset-teh-tarik",name:"Teh tarik",unit:"glass",perUnitKcal:205.88,quantity:2};
 assert.equal(f.run("healthFoodPortionMatches({food:p.name,kcal:412,foodPortion:p,drinkDetails:drink})"),true);
 assert.equal(f.run("healthFoodPortionMatches({food:p.name,kcal:412,foodPortion:p,drinkDetails:{...drink,volumeMl:340}})"),false);
 assert.equal(f.run("healthFoodPortionMatches({food:'Custom drink',kcal:20,drinkDetails:{...drink,referenceKcal:null}})"),true);
 assert.equal(f.run("healthFoodPortionMatches({food:'Custom drink',kcal:20,drinkDetails:drink})"),false);
 assert.equal(f.run("Object.hasOwn(healthFoodApplySnapshot({drinkDetails:drink},null,null),'drinkDetails')"),false);
});
test("drink metadata survives a scoped write but invalid metadata fails closed",()=>{
 const f=fixture();
 f.run("healthManualMutation(['entries'],d=>{d.entries.push({id:'custom-drink',date:'2027-01-02',food:'Tea',meal:'Other',kcal:10,drinkDetails:{volumeMl:340,temperature:'hot',sugar:'less',referenceKcal:null}})})");
 assert.equal(f.data.entries[0].drinkDetails.volumeMl,340);
 assert.equal(f.run("healthDiaryLoad().entries[0].drinkDetails.temperature"),"hot");
 const before=f.raw;f.run("healthManualMutation(['entries'],d=>{d.entries[0].drinkDetails.volumeMl=0})");assert.equal(f.raw,before);
});

test("menu-based estimates cover the photographed sections and support alternate spelling without duplicate names",()=>{
 const f=fixture();
 assert.equal(f.run("HEALTH_MENU_ROWS.length"),319);
 assert.equal(f.run("new Set(HEALTH_RESTAURANT_FOODS.map(p=>p.food.name.toLowerCase())).size"),409);
 assert.equal(f.run("HEALTH_RESTAURANT_FOODS.every(p=>!!healthRestaurantLabel(p.category)&&p.note.length>0&&p.food.perUnitKcal>=0)"),true);
 const checks=[["nasi goreng kg. pattaya","fried-rice"],["maggi goreng double ayam","maggi"],["bihun goreng tomyam","bihun"],["mee goreng daging","mee"],["kuey teow goreng hong kong","kuetiow"],["tomyam campur maggi","tomyam"],["sup gearbox","soups"],["daging masak blackpepper","beef"],["ayam masak halia","chicken"],["sotong goreng tepung","seafood"],["paprik campur","mixed"],["kailan ikan masin","vegetables"],["telur bungkus ayam","eggs"],["ayam 65","kandar"],["briyani lambshank","briyani"],["kuah kari","extras"]];
 for(const [query,category] of checks){f.ctx.q=query;f.ctx.c=category;assert.ok(f.run("healthRestaurantSearch(q,c).length")>=1,query)}
 assert.ok(f.run("healthRestaurantSearch('nasi goreng kampung','fried-rice').length")>=1);
 assert.equal(f.run("healthRestaurantSearch('xxxx','all').length"),0);
 assert.equal(f.run("healthRestaurantSearch('tomyam seafood','tomyam').every(p=>p.food.name.toLowerCase().includes('seafood'))"),true);
});
test("filtered form keeps selected preset and the personal library without changing storage",()=>{
 const f=fixture();
 f.run("healthFoodDraft={prefix:'healthPlan',choice:'preset:food-preset-menu-briyani-lambshank',foods:[{id:'food-egg',name:'Boiled egg',unit:'egg',perUnitKcal:70}],saved:null}");
 const empty=f.run("healthFoodSelectOptions(healthFoodDraft,'')"),filtered=f.run("healthFoodSelectOptions(healthFoodDraft,'sup gearbox')"),missing=f.run("healthFoodSelectOptions(healthFoodDraft,'nothingxxxx')");
 for(const html of [empty,filtered,missing]){assert.match(html,/food-egg/);assert.match(html,/food-preset-menu-briyani-lambshank" selected/)}
 assert.match(filtered,/food-preset-menu-sup-gearbox/);assert.doesNotMatch(filtered,/food-preset-menu-kuah-kari/);
 assert.equal(f.writes,0);
});

test("photographed drink menu includes 63 distinct beverage and milk/fruit variants, valid 340 ml estimates and temperature defaults",()=>{
 const f=fixture();
 assert.equal(f.run("HEALTH_DRINK_MENU_ROWS.length"),63);
 assert.equal(f.run("healthRestaurantSearch('', 'drinks').length"),67);
 assert.equal(f.run("HEALTH_DRINK_MENU_ROWS.every(r=>['both','hot','iced','unspecified'].includes(r[6])&&Object.hasOwn(HEALTH_DRINK_SUGARS,r[7]))"),true);
 assert.equal(f.run("healthDrinkPresetDefaults(healthRestaurantPreset('food-preset-menu-drink-sirap-bandung')).temperature"),"iced");
 assert.equal(f.run("healthDrinkPresetDefaults(healthRestaurantPreset('food-preset-menu-drink-lemon-halia')).temperature"),"hot");
 assert.equal(f.run("healthDrinkPresetDefaults(healthRestaurantPreset('food-preset-menu-drink-kopi-o')).temperature"),"unspecified");
 assert.equal(f.run("healthDrinkPresetDefaults(healthRestaurantPreset('food-preset-menu-drink-kopi-o')).sugar"),"normal");
 assert.equal(f.run("healthDrinkPresetDefaults(healthRestaurantPreset('food-preset-menu-drink-milo-kosong')).sugar"),"none");
 assert.equal(f.run("healthRestaurantPreset('food-preset-menu-drink-milo-kosong').food.perUnitKcal"),135);
 assert.equal(f.run("healthDrinkScaledKcal(healthRestaurantPreset('food-preset-menu-drink-fresh-oren-biasa').food.perUnitKcal,340)"),175);
 assert.equal(f.run("healthRestaurantPreset('food-preset-menu-drink-fresh-oren-susu').food.perUnitKcal"),235);
 assert.equal(f.run("healthDrinkAvailabilityLabel(healthRestaurantPreset('food-preset-menu-drink-teh-o-mint'))"),"Menu: hot only");
 assert.equal(f.run("healthDrinkAvailabilityLabel(healthRestaurantPreset('food-preset-menu-drink-carrot-susu'))"),"Menu: temperature not specified");
});
