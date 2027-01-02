const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const src=fs.readFileSync(require.resolve("../assets/finance.js"),"utf8");
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a))),key="life_exp_cashflow_v1";
function fixture(){
 const date="2027-01-02",plan={startDate:date,days:30,opening:12,includeDebt:true,extension:{keep:true},items:[{id:"one",name:"Rent",type:"expense",amount:10,date,repeat:"once",endDate:"",extension:"retain"},{id:"two",name:"Pay",type:"income",amount:20,date,repeat:"once",endDate:""}]};
 const storage=new Map([[key,JSON.stringify({personal:{accounts:[{id:"cash",name:"Cash",opening:100}],transactions:[],planner:plan},business:{accounts:[],transactions:[],marker:"keep"},extension:"keep"})],["account","synthetic"],["login","true"]]),writes=[],notices=[],elements={};
 const get=id=>elements[id]||(elements[id]={value:"",dataset:{},textContent:"",reportValidity:()=>true,addEventListener(){},classList:{add(){},toggle(){}},before(){}});
 let confirm,opened=0;
 const ctx=vm.createContext({structuredClone,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{writes.push(k);storage.set(k,v)}},KEY_ACCOUNT:"account",KEY_LOGIN:"login",activeScreenId:"plannerScreen",lifeFeatureEnabled:()=>true,lifeValidDate:v=>/^\d{4}-\d\d-\d\d$/.test(v),cfToday:()=>date,cfEscape:String,cfLedgerSnapshot:()=>({active:[1],invalidCount:0,netSen:10000n}),cfSenMoney:n=>"RM "+String(Number(n)/100),document:{getElementById:get,querySelectorAll:()=>[],createElement:()=>get("plannerOpeningSource")},lifeToast:v=>notices.push(v),lifeConfirm:()=>new Promise(r=>confirm=r),cfShowModal:()=>opened++,cfCloseModal:()=>vm.runInContext("plannerContext=null",ctx),cfEmpty:s=>s});
 vm.runInContext(fs.readFileSync(require.resolve("../assets/finance-state.js"),"utf8"),ctx);vm.runInContext(section("/* FINANCIAL PLANNER */","/* DEBT TRACKER */"),ctx);
 const run=s=>vm.runInContext(s,ctx),render=()=>run("renderPlanner()");
 function editSettings(){run("openPlannerSettings()");get("plannerStartDate").value=date;get("plannerOpeningInput").value="15";get("plannerHorizon").value="30";get("plannerIncludeDebt").value="yes"}
 function editItem(id="one"){run("openPlannerItem("+JSON.stringify(id)+")");get("plannerItemName").value="Updated";get("plannerItemType").value="expense";get("plannerItemAmount").value="11";get("plannerItemDate").value=date;get("plannerRepeat").value="once";get("plannerItemEnd").value=""}
 function saveSettings(){return run('savePlannerSettings({preventDefault(){},currentTarget:document.getElementById("plannerSettingsForm")})')}
 function saveItem(){return run('savePlannerItem({preventDefault(){},currentTarget:document.getElementById("plannerItemForm")})')}
 return {storage,writes,notices,get,run,render,editSettings,editItem,saveSettings,saveItem,answer:v=>confirm(v),get opened(){return opened},get data(){return JSON.parse(storage.get(key))},change(fn){const d=JSON.parse(storage.get(key));fn(d);storage.set(key,JSON.stringify(d));return storage.get(key)}};
}
test("unreadable finance or malformed saved plan never opens a fake zero forecast or permits edit",()=>{
 for(const raw of ["{broken",'{"personal":{"planner":null}}','{"personal":{"planner":{"opening":0}}}']){
  const f=fixture();f.storage.set(key,raw);f.render();assert.equal(f.get("plannerClosing").textContent,"—");assert.match(f.get("plannerStatus").textContent,/unavailable|could not be read/);
  f.run("openPlannerSettings();openPlannerItem()");assert.equal(f.opened,0);assert.equal(f.storage.get(key),raw);assert.equal(f.writes.length,0);
 }
});
test("truly absent planner can be created, unknown fields and other scope are preserved",()=>{
 const f=fixture();f.change(d=>delete d.personal.planner);f.editSettings();f.saveSettings();assert.equal(f.data.personal.planner.opening,15);assert.equal(f.data.extension,"keep");assert.equal(f.data.business.marker,"keep");assert.equal(f.writes.length,1);
});
test("settings review preserves unrelated new items but refuses changed settings or corrupt plan",()=>{
 const f=fixture();f.editSettings();f.change(d=>d.personal.planner.items.push({...d.personal.planner.items[0],id:"new"}));f.saveSettings();
 assert.equal(f.data.personal.planner.items.length,3);assert.equal(f.data.personal.planner.opening,15);assert.deepEqual(f.data.personal.planner.extension,{keep:true});
 f.editSettings();const changed=f.change(d=>d.personal.planner.opening=33);f.saveSettings();assert.equal(f.storage.get(key),changed);assert.equal(f.writes.length,1);
 f.editSettings();const broken=f.change(d=>d.personal.planner.items=null);f.saveSettings();assert.equal(f.storage.get(key),broken);assert.equal(f.writes.length,1);
});
test("copy balance refuses unreadable storage rather than copying fallback zero",()=>{
 const f=fixture();f.editSettings();f.storage.set(key,"{broken");f.run("plannerCopyLedgerOpening()");assert.equal(f.get("plannerOpeningInput").value,"15");assert.match(f.get("plannerLiveOpening").textContent,/unavailable/);assert.equal(f.writes.length,0);
});
test("item edit preserves its extension and concurrent unrelated plan updates, but refuses changed item",()=>{
 const f=fixture();f.editItem();const changed=f.change(d=>d.personal.planner.items[0].amount=70);f.saveItem();assert.equal(f.storage.get(key),changed);assert.equal(f.writes.length,0);
 f.editItem();f.change(d=>{d.personal.planner.items[1].amount=99;d.personal.planner.opening=123});f.saveItem();
 assert.equal(f.data.personal.planner.items[0].amount,11);assert.equal(f.data.personal.planner.items[0].extension,"retain");assert.equal(f.data.personal.planner.items[1].amount,99);assert.equal(f.data.personal.planner.opening,123);
});
test("scope, profile, route or expired form cannot save a draft",()=>{
 for(const change of [f=>f.run("cfScope='business'"),f=>f.storage.set("account","other"),f=>f.storage.delete("login"),f=>f.run("activeScreenId='dashboardScreen'"),f=>f.run("plannerContext=null")]){
  const f=fixture();f.editItem();const before=f.storage.get(key);change(f);f.saveItem();assert.equal(f.storage.get(key),before);assert.equal(f.writes.length,0);
 }
});
test("missing item id cannot turn into add, and delete refuses changed reviewed item",async()=>{
 const f=fixture();f.run('openPlannerItem("missing")');assert.equal(f.opened,0);
 const p=f.run('deletePlannerItem("one")'),changed=f.change(d=>d.personal.planner.items[0].amount=99);f.answer(true);await p;assert.equal(f.storage.get(key),changed);assert.equal(f.writes.length,0);
 const p2=f.run('deletePlannerItem("one")');f.change(d=>d.personal.planner.items[1].amount=88);f.answer(true);await p2;assert.equal(f.data.personal.planner.items.length,1);assert.equal(f.data.personal.planner.items[0].amount,88);
});
