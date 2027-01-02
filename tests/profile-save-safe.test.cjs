const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"../assets",f),"utf8");
const core=read("core.js"),profile=read("profile.js");
const initial={name:"Existing",height:"170",weight:"80",bio:"Retain legacy",privateField:"Keep unknown field"};
function fixture(raw=JSON.stringify(initial)){
 let state={raw,writes:0,mode:"ok",login:true,recalcs:0,routes:[],identity:0};
 const elements={};const el=id=>elements[id]||(elements[id]={value:"",textContent:"",style:{},attributes:{},classList:{toggle(){}},setAttribute(k,v){this.attributes[k]=v},scrollIntoView(){},before(){}});
 const key="life_exp_profile_data",constLogin="life_exp_logged_in";
 const localStorage={getItem(k){
  if(k===constLogin)return state.login?"true":null;
  if(k!==key)return null;
  if(state.mode==="blockedRead"||(state.mode==="readbackBlocked"&&state.writes>0))throw Error("blocked");
  return state.raw;
 },setItem(k,v){
  assert.equal(k,key);state.writes++;
  if(state.mode==="quota")throw Error("quota");
  if(state.mode!=="noop")state.raw=v;
 }};
 const ctx=vm.createContext({window:{localStorage},console:{warn(){},error(){}},document:{getElementById:el,querySelector:()=>el("save"),createElement:()=>el("profileSaveAlert")},
  activeScreenId:"profileEditorScreen",loadHealthMeasurements:()=>state.recalcs++,updateIdentityHeaders:()=>state.identity++,showDashboard:()=>state.routes.push("dashboardScreen"),
  showProfilePage:()=>state.routes.push("profileScreen"),showScreen:id=>state.routes.push(id)});
 vm.runInContext(core.slice(0,core.indexOf("function getCards(")),ctx);
 vm.runInContext(core.slice(core.indexOf("function lifeModulePrefsValid("),core.indexOf("/* NAVIGATION */")),ctx);
 vm.runInContext(profile.slice(profile.indexOf("function profileSaveAlert("),profile.indexOf("function backFromEditor(")),ctx);
 const run=s=>vm.runInContext(s,ctx);
 return {state,el,run,load(returnTo="profile"){run("editorReturn="+JSON.stringify(returnTo)+";loadEditor()")},save:()=>run("saveProfile()")};
}
test("initial setup write quota failure retains draft and only opens Dashboard upon verified retry",()=>{
 const f=fixture(null);f.load("setup");f.el("profileName").value="Synthetic";f.el("profileHeight").value="172";f.el("profileWeight").value="75";f.state.mode="quota";
 assert.equal(f.save(),false);assert.equal(f.state.raw,null);assert.deepEqual(f.state.routes,[]);assert.equal(f.el("profileName").value,"Synthetic");assert.match(f.el("profileSaveAlert").textContent,/edits are still here/);
 f.state.mode="ok";assert.equal(f.save(),true);assert.deepEqual(f.state.routes,["dashboardScreen"]);assert.equal(JSON.parse(f.state.raw).name,"Synthetic");assert.equal(f.el("profileSaveAlert").textContent,"");
});
test("Setup module choice stays in draft until successful save, while routine profile edit retains choices",()=>{
 const f=fixture(null);f.load("setup");f.el("profileName").value="Synthetic";
 f.run("profileChooseSetupModule('health')");assert.equal(f.state.raw,null);assert.equal(f.el("profileSetupHealth").attributes["aria-pressed"],"false");
 f.state.mode="quota";assert.equal(f.save(),false);assert.equal(f.state.raw,null);assert.equal(f.el("profileSetupHealth").attributes["aria-pressed"],"false");
 f.state.mode="ok";assert.equal(f.save(),true);assert.deepEqual(JSON.parse(f.state.raw).modules,{finance:true,health:false});
 f.load("profile");f.run("profileChooseSetupModule('finance')");f.el("profileName").value="Edited";assert.equal(f.save(),true);assert.deepEqual(JSON.parse(f.state.raw).modules,{finance:true,health:false});
});
test("Setup's default-on learning is a visible choice and starts only after the verified profile write",()=>{
 const f=fixture(null);const calls=[];f.run("globalThis.evaLearningInitializeFromSetup=function(raw){setupCalls.push(raw)}");f.run("globalThis.setupCalls=[]");
 f.load("setup");assert.equal(f.el("profileSetupLearning").attributes["aria-pressed"],"true");
 f.state.mode="quota";assert.equal(f.save(),false);assert.equal(f.run("setupCalls.length"),0);
 f.state.mode="ok";assert.equal(f.save(),true);assert.equal(f.run("setupCalls.length"),1);
 const g=fixture(null);g.run("globalThis.evaLearningInitializeFromSetup=function(raw){setupCalls.push(raw)}");g.run("globalThis.setupCalls=[]");g.load("setup");g.run("profileChooseSetupLearning()");assert.equal(g.el("profileSetupLearning").attributes["aria-pressed"],"false");assert.equal(g.save(),true);assert.equal(g.run("setupCalls.length"),0);
});
test("profile and Settings edits retain previous bytes on failed write or silent noop; retry preserves extra fields",()=>{
 for(const [route,mode] of [["profile","quota"],["settings","noop"]]){
 const f=fixture();f.load(route);f.el("profileWeight").value="79";f.state.mode=mode;assert.equal(f.save(),false);assert.equal(f.state.raw,JSON.stringify(initial));assert.equal(f.el("profileWeight").value,"79");assert.deepEqual(f.state.routes,[]);
 f.state.mode="ok";assert.equal(f.save(),true);assert.equal(JSON.parse(f.state.raw).weight,"79");assert.equal(JSON.parse(f.state.raw).privateField,"Keep unknown field");assert.deepEqual(f.state.routes,[route+"Screen"]);assert.equal(f.state.identity,route==="settings"?1:0);
 }
});
test("unconfirmed readback does not navigate or rollback; exact retry succeeds",()=>{
 const f=fixture();f.load();f.el("profileWeight").value="79";f.state.mode="readbackBlocked";
 assert.equal(f.save(),false);assert.equal(f.state.writes,1);assert.equal(JSON.parse(f.state.raw).weight,"79");assert.deepEqual(f.state.routes,[]);
 f.state.mode="ok";assert.equal(f.save(),true);assert.deepEqual(f.state.routes,["profileScreen"]);
});
test("malformed or blocked original and stale profile changes never write a replacement",()=>{
 for(const raw of ["{bad","null","[]"]){const f=fixture(raw);f.load();f.el("profileName").value="Draft";assert.equal(f.save(),false);assert.equal(f.state.writes,0);assert.equal(f.state.raw,raw)}
 const f=fixture();f.state.mode="blockedRead";f.load();f.el("profileName").value="Draft";f.state.mode="ok";assert.equal(f.save(),false);assert.equal(f.state.writes,0);assert.equal(f.state.raw,JSON.stringify(initial));
 f.load();f.el("profileName").value="Draft";f.state.raw=JSON.stringify({...initial,name:"External update"});assert.equal(f.save(),false);assert.equal(f.state.writes,0);assert.match(f.el("profileSaveAlert").textContent,/changed while/);
 f.load();f.state.mode="blockedRead";assert.equal(f.save(),false);assert.equal(f.state.writes,0);
 f.state.mode="ok";f.state.login=false;assert.equal(f.save(),false);assert.equal(f.state.writes,0);
});
test("core only refreshes health measurements after exact durable profile readback",()=>{
 const f=fixture();f.run('activeScreenId="healthScreen"');
 for(const mode of ["quota","noop","readbackBlocked"]){f.state.mode=mode;assert.equal(f.run('saveProfileData({name:"Synthetic",weight:"76"})'),false);assert.equal(f.state.recalcs,0)}
 f.state.mode="ok";assert.equal(f.run('saveProfileData({name:"Synthetic",weight:"76"})'),true);assert.equal(f.state.recalcs,1);
});

test("optional blood type starts unknown, persists only on explicit profile save, validates choices and preserves other fields",()=>{
 const f=fixture();f.load();assert.equal(f.el("profileBloodType").value,"");assert.equal(f.state.raw,JSON.stringify(initial));
 f.el("profileBloodType").value="AB-";assert.equal(f.save(),true);assert.equal(JSON.parse(f.state.raw).bloodType,"AB-");assert.equal(JSON.parse(f.state.raw).privateField,initial.privateField);
 f.load();assert.equal(f.el("profileBloodType").value,"AB-");const before=f.state.raw;
 f.el("profileBloodType").value="not a blood type";assert.equal(f.save(),false);assert.equal(f.state.raw,before);
 f.el("profileBloodType").value="";assert.equal(f.save(),true);assert.equal(JSON.parse(f.state.raw).bloodType,"");
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(html,/<strong id="mcProfileBloodType">Unknown<\/strong>/);
 assert.match(html,/<select id="profileBloodType">/);
 assert.match(profile,/mcProfileBloodType:profileBloodTypeValue\(p.bloodType\)\|\|"Unknown"/);
});
