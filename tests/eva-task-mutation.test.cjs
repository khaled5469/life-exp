const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../assets/calendar-eva.js"),"utf8");
const key="life_exp_eva_tasks_v1",original={id:"one",title:"Fixture",date:"2027-01-02",priority:"Normal",area:"Personal",notes:"",completedAt:null};
function setup(){
 const values=new Map([["login","true"],["account","fixture-account"],[key,JSON.stringify([original])]]);
 let fail=false,writes=0;
 const ctx=vm.createContext({KEY_LOGIN:"login",KEY_ACCOUNT:"account",window:{localStorage:{getItem:k=>values.has(k)?values.get(k):null,setItem(k,v){if(fail)throw Error("quota");writes++;values.set(k,v)}}},lifeValidDate:d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)});
 vm.runInContext(source.slice(source.indexOf("const EVA_TASK_KEY="),source.indexOf("function evaTaskGroups(")),ctx);
 const run=s=>vm.runInContext(s,ctx);
 return {run,values,fail:()=>{fail=true},writes:()=>writes};
}
test("review rejects changed task completion, changed account, and deleted record",()=>{
 const {run,values}=setup();run("const initial=evaTaskMutationRead(),review=evaTaskReview(initial,initial.items[0])");
 values.set(key,JSON.stringify([{...original,completedAt:"2027-01-02"}]));assert.equal(run("evaTaskReviewedTarget(evaTaskMutationRead(),'one',review)"),null);
 values.set(key,JSON.stringify([original]));values.set("account","other");assert.equal(run("evaTaskReviewedTarget(evaTaskMutationRead(),'one',review)"),null);
 values.set("account","fixture-account");values.set(key,"[]");assert.equal(run("evaTaskReviewedTarget(evaTaskMutationRead(),'one',review)"),null);
});
test("review preserves unrelated latest record; last observed raw bytes guard writes",()=>{
 const {run,values,writes}=setup();run("const initial=evaTaskMutationRead(),review=evaTaskReview(initial,initial.items[0])");
 const other={...original,id:"other",title:"Unrelated"};values.set(key,JSON.stringify([original,other]));
 assert.equal(run("evaTaskMutationSave(initial,[])"),"stale");assert.equal(writes(),0);
 assert.equal(run("const latest=evaTaskMutationRead(),task=evaTaskReviewedTarget(latest,'one',review);evaTaskMutationSave(latest,latest.items.map(t=>t.id==='one'?{...task,title:'Updated'}:t))"),"saved");
 assert.deepEqual(JSON.parse(values.get(key)),[{...original,title:"Updated"},other]);
});
test("malformed/duplicate/unreadable records and signed-out scope fail closed",()=>{
 const {run,values,writes}=setup();
 for(const raw of ["","{BROKEN","{}",JSON.stringify([original,original]),JSON.stringify([{...original,date:"bad"}])]){values.set(key,raw);assert.equal(run("evaTaskMutationRead()"),null);assert.equal(values.get(key),raw)}
 values.set(key,"[]");values.set("login","false");assert.equal(run("evaTaskMutationRead()"),null);assert.equal(writes(),0);
});
test("quota failure reports failure without replacing exact existing bytes",()=>{
 const {run,values,fail,writes}=setup();const raw=values.get(key);fail();
 assert.equal(run("const latest=evaTaskMutationRead();evaTaskMutationSave(latest,[])"),"failed");assert.equal(values.get(key),raw);assert.equal(writes(),0);
});
