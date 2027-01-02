const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
function fixture(raw=null){
 let stored=raw,writes=0,reads=0,denied=false,mode="normal",warnings=[{hidden:true},{hidden:true}],notices=[];
 const localStorage={getItem(){reads++;if(denied)throw Error("read denied");return stored},setItem(k,v){writes++;if(mode==="throw")throw Error("quota");if(mode==="silent")return;if(mode==="external"){stored='{"external":true}';return}stored=v}};
 const ctx=vm.createContext({localStorage,document:{querySelectorAll:()=>warnings},lifeToast:v=>notices.push(v)});
 vm.runInContext(fs.readFileSync(require.resolve("../assets/finance-state.js"),"utf8"),ctx);
 return {run:s=>vm.runInContext(s,ctx),raw:()=>stored,replace:v=>stored=v,writes:()=>writes,reads:()=>reads,deny:v=>denied=v,mode:v=>mode=v,warnings,notices};
}
const valid=JSON.stringify({extension:{keep:"opaque"},personal:{accounts:[{id:"p",name:"Cash",type:"Cash",opening:0}],transactions:[{id:"a",type:"expense",amount:1,date:"2027-01-02",futureField:"preserve"}],futureKey:[1,2]},business:{accounts:[{id:"b",name:"Business",type:"Bank",opening:0}],transactions:[],unknown:{keep:true}}},null,2);
test("unreadable bytes and malformed known containers never authorize fallback writes",()=>{
 for(const raw of ["", "{broken", "null","[]",'{"personal":null}','{"personal":false}','{"personal":{"transactions":{}}}','{"business":{"accounts":[null]}}','{"personal":{"categories":{"expense":null}}}','{"business":{"budgets":"bad"}}','{"personal":{"debts":[7]}}']){
  const f=fixture(raw);assert.equal(f.run("var data=cfLoad();data.personal.accounts.push({id:'new',name:'Added'});cfSave(data)"),false,raw);
  assert.equal(f.raw(),raw);assert.equal(f.writes(),0);assert.ok(f.warnings.every(w=>!w.hidden));assert.match(f.notices.at(-1),/Nothing was changed/);
 }
});
test("read-denied fallback cannot overwrite actual records even after read access returns",()=>{
 const f=fixture(valid);f.deny(true);f.run("var data=cfLoad()");f.deny(false);
 assert.equal(f.run("cfSave(data)"),false);assert.equal(f.raw(),valid);assert.equal(f.writes(),0);
 assert.equal(f.run("cfLoad().personal.transactions.length"),1);assert.ok(f.warnings.every(w=>w.hidden));
});
test("legacy absent key can be initialized and top-level/other-scope extension fields survive normal save",()=>{
 const f=fixture();assert.equal(f.run("var data=cfLoad();data.personal.accounts.push({id:'new',name:'Added'});cfSave(data)"),true);
 assert.equal(JSON.parse(f.raw()).personal.accounts.length,2);assert.equal(JSON.parse(f.raw()).business.accounts[0].id,"business-cash");
 const g=fixture(valid);assert.equal(g.run("var data=cfLoad();data.personal.categories.expense.push('Custom');cfSave(data)"),true);
 const saved=JSON.parse(g.raw()),old=JSON.parse(valid);
 assert.deepEqual(saved.extension,old.extension);assert.deepEqual(saved.personal.transactions,old.personal.transactions);assert.deepEqual(saved.personal.futureKey,old.personal.futureKey);assert.deepEqual(saved.business.unknown,old.business.unknown);
 assert.deepEqual(saved.personal.categories.expense,["Custom"]);
});
test("stale snapshots, even byte-only changes, are refused before any write",()=>{
 const f=fixture(valid);f.run("var data=cfLoad();data.personal.categories.expense.push('Custom')");
 f.replace(valid+"\n");assert.equal(f.run("cfSave(data)"),false);assert.equal(f.writes(),0);assert.equal(f.raw(),valid+"\n");assert.match(f.notices.at(-1),/changed/);
});
test("unconfirmed or failed setters never report success or attempt destructive recovery",()=>{
 for(const mode of ["silent","throw","external"]){
  const f=fixture(valid);f.mode(mode);
  assert.equal(f.run("var data=cfLoad();data.personal.categories.expense.push('Custom');cfSave(data)"),false);
  assert.equal(f.writes(),1);assert.equal(f.raw(),mode==="external"?'{"external":true}':valid);
  assert.match(f.notices.at(-1),/could not|Could not/);
 }
});
test("untracked replacement objects cannot bypass snapshot guard",()=>{
 const f=fixture(valid);
 assert.equal(f.run("cfSave({personal:{},business:{}})"),false);assert.equal(f.raw(),valid);assert.equal(f.writes(),0);
});
