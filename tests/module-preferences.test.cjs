const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const app=require("./source.cjs").readAppSource();
const section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
function fixture(initial){
 const storage=new Map([["profile",JSON.stringify(initial)],["login","true"],["account","account"],["finance","exact finance"],["health","exact health"]]);
 let fail=false;
 const c=vm.createContext({KEY_PROFILE:"profile",KEY_ACCOUNT:"account",KEY_LOGIN:"login",activeScreenId:"settingsScreen",window:{localStorage:{getItem:k=>storage.get(k)??null}},storageGet:k=>storage.get(k)??null,storageSet:(k,v)=>{if(fail)return false;storage.set(k,v);return true},getProfile:()=>{try{return JSON.parse(storage.get("profile"))}catch{return {}}},document:{querySelectorAll:()=>[],getElementById:()=>null,querySelector:()=>null},lifeToast:()=>{},watchIsDetailScreen:x=>x==="watchSleepScreen"});
 vm.runInContext(section("function lifeModulePrefsValid(","/* NAVIGATION */"),c);
 return {run:s=>vm.runInContext(s,c),storage,setFail:v=>fail=v};
}
test("Missing legacy module setting defaults to both enabled; validating explicit choices is strict",()=>{
 const f=fixture({name:"Test"});
 assert.equal(f.run("lifeModuleEnabled('finance')&&lifeModuleEnabled('health')"),true);
 for(const v of ["null","{}","[]","{finance:false}","{finance:'false',health:true}","{finance:true,health:false,extra:true}"])assert.equal(f.run("lifeModulePrefsValid("+v+")"),false);
 assert.equal(f.run("lifeModulePrefsValid({finance:false,health:false})"),true);
});
test("Settings toggles only profile visibility, preserves other profile fields and all record bytes, handles quota and invalid profiles",()=>{
 const f=fixture({name:"Test",weight:"91",future:{keep:true}});
 assert.equal(f.run("lifeToggleModule('finance')"),true);
 assert.deepEqual(JSON.parse(f.storage.get("profile")),{name:"Test",weight:"91",future:{keep:true},modules:{finance:false,health:true}});
 assert.equal(f.run("lifeToggleModule('health')"),true);
 assert.equal(f.run("lifeModuleEnabled('health')"),false);
 assert.equal(f.storage.get("finance"),"exact finance");assert.equal(f.storage.get("health"),"exact health");
 f.setFail(true);const before=f.storage.get("profile");assert.equal(f.run("lifeToggleModule('finance')"),false);assert.equal(f.storage.get("profile"),before);
 f.setFail(false);f.storage.set("profile",JSON.stringify({modules:{finance:"invalid",health:true}}));const invalid=f.storage.get("profile");assert.equal(f.run("lifeToggleModule('health')"),false);assert.equal(f.storage.get("profile"),invalid);
 f.storage.set("profile",before);f.storage.delete("login");assert.equal(f.run("lifeToggleModule('finance')"),false);
});
test("Every finance and health screen maps to its module, while core navigation stays available",()=>{
 const f=fixture({});
 for(const v of ["financeScreen","cashFlowScreen","cashFlowAccountManagerScreen","cashFlowHistoryScreen","debtScreen","plannerScreen"])assert.equal(f.run("lifeScreenModule("+JSON.stringify(v)+")"),"finance");
 for(const v of ["healthScreen","healthMealHistoryScreen","watchSleepScreen"])assert.equal(f.run("lifeScreenModule("+JSON.stringify(v)+")"),"health");
 for(const v of ["dashboardScreen","settingsScreen","profileScreen","evaHomeScreen","calendarScreen","evaScreen"])assert.equal(f.run("lifeScreenModule("+JSON.stringify(v)+")"),null);
});

test("Granular features default visible, combine with parent, preserve independent choices, and validate strict shapes",()=>{
 const f=fixture({name:"Test",features:{debt:true,planner:false,nutrition:true,workouts:true,watch:true}});
 assert.equal(f.run("lifeFeatureEnabled('planner')"),false);assert.equal(f.run("lifeFeatureEnabled('debt')"),true);
 assert.equal(f.run("lifeToggleFeature('debt')"),true);assert.equal(f.run("lifeFeatureEnabled('debt')"),false);
 assert.equal(f.run("lifeToggleModule('health')"),true);assert.equal(f.run("lifeFeatureEnabled('watch')"),false);
 assert.equal(f.run("lifeToggleFeature('watch')"),false);assert.equal(f.run("lifeToggleModule('health')"),true);assert.equal(f.run("lifeFeatureEnabled('watch')"),true);
 assert.equal(f.run("lifeToggleFeature('watch')"),true);assert.equal(f.run("lifeFeatureEnabled('watch')"),false);
 assert.equal(f.storage.get("finance"),"exact finance");assert.equal(f.storage.get("health"),"exact health");
 assert.equal(f.run("lifeFeaturePrefsValid({debt:true,planner:false,nutrition:true,workouts:true,watch:true,unknown:true})"),false);
 assert.equal(f.run("lifeFeaturePrefsValid({debt:true,planner:false,nutrition:true,workouts:true,watch:false})"),true);
 assert.equal(f.run("lifeScreenFeature('watchSleepScreen')"),"watch");assert.equal(f.run("lifeScreenFeature('healthMealHistoryScreen')"),"nutrition");assert.equal(f.run("lifeScreenFeature('plannerScreen')"),"planner");
});
