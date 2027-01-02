const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const source=fs.readFileSync(require.resolve("../assets/finance.js"),"utf8"),section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const key="life_exp_cashflow_v1";
function fixture(){
 const initial={personal:{accounts:[{id:"a",name:"Cash",type:"Cash",opening:0},{id:"b",name:"Bank",type:"Bank",opening:0}],transactions:[{id:"t",type:"expense",account:"Cash",amount:1,date:"2027-01-02"}],debts:[]},business:{accounts:[{id:"b1",name:"Business",type:"Bank",opening:0}],transactions:[]},extension:{keep:true}};
 const storage=new Map([[key,JSON.stringify(initial)],["login","true"],["account","synthetic-one"]]),notices=[],writes=[];
 let resolve;
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>{writes.push(k);storage.set(k,v)}};
 const context=vm.createContext({localStorage,KEY_LOGIN:"login",KEY_ACCOUNT:"account",activeScreenId:"cashFlowAccountManagerScreen",cfManagedAccountId:"a",CF_ACCOUNT_GROUPS:["Cash","Bank","E-wallet","Savings","Other"],lifeToast:v=>notices.push(v),lifeConfirm:()=>new Promise(r=>resolve=r),lifeAskForm:()=>new Promise(r=>resolve=r),renderCashFlowAccounts(){},renderCashFlowAccountManager(){},closeCashFlowAccountManager(){}});
 vm.runInContext(fs.readFileSync(require.resolve("../assets/finance-state.js"),"utf8"),context);
 vm.runInContext(section("function cfReadTransactionState(","function cfUniqueTransaction("),context);
 vm.runInContext(section("function debtPayRead(","function openDebtScreen("),context);
 vm.runInContext(section("function debtPaymentLinked(","function debtPayAccount("),context);
 vm.runInContext(section("function cfTransactionLinked(","function cfTransferValid("),context);
 vm.runInContext(section("function cfAccountActionContext(","// Recurring monthly category limits:"),context);
 const run=s=>vm.runInContext(s,context);run("cfScope='personal';cfTab='accounts'");
 return {run,storage,notices,writes,get data(){return JSON.parse(storage.get(key))},change(f){const d=JSON.parse(storage.get(key));f(d);storage.set(key,JSON.stringify(d));return storage.get(key)},answer:v=>resolve(v)};
}
test("archive review preserves independently recorded transactions and other scope changes",async()=>{
 const f=fixture(),p=f.run("manageArchiveCashFlowAccount()");f.change(d=>{d.personal.transactions.push({id:"new",account:"Cash",amount:7});d.business.other="preserve"});f.answer(true);
 assert.equal(await p,true);assert.equal(f.data.personal.accounts[0].archived,true);assert.equal(f.data.personal.transactions.length,2);assert.equal(f.data.business.other,"preserve");assert.deepEqual(f.data.extension,{keep:true});
});
test("archive declines if another action left only the reviewed account active",async()=>{
 const f=fixture(),p=f.run("manageArchiveCashFlowAccount()");const bytes=f.change(d=>d.personal.accounts[1].archived=true);f.answer(true);assert.equal(await p,false);assert.equal(f.storage.get(key),bytes);assert.equal(f.writes.length,0);assert.match(f.notices.at(-1),/Keep at least one/);
});
test("archive refuses a renamed, replaced, duplicated, or already changed account after review",async()=>{
 for(const change of [d=>d.personal.accounts[0].name="Different",d=>d.personal.accounts[0].opening=500,d=>d.personal.accounts.push({...d.personal.accounts[0]}),d=>d.personal.accounts[0].archived=true]){
  const f=fixture(),p=f.run("manageArchiveCashFlowAccount()"),bytes=f.change(change);f.answer(true);assert.equal(await p,false);assert.equal(f.storage.get(key),bytes);assert.equal(f.writes.length,0);
 }
});
test("archive refuses scope, manager, route, login, profile changes and cancellation",async()=>{
 for(const change of [f=>f.run("cfScope='business'"),f=>f.run("cfManagedAccountId='b'"),f=>f.run("activeScreenId='dashboardScreen'"),f=>f.storage.delete("login"),f=>f.storage.set("account","synthetic-two")]){
  const f=fixture(),p=f.run("manageArchiveCashFlowAccount()"),bytes=f.storage.get(key);change(f);f.answer(true);assert.equal(await p,false);assert.equal(f.storage.get(key),bytes);assert.equal(f.writes.length,0);
 }
 const f=fixture(),p=f.run("manageArchiveCashFlowAccount()");f.answer(false);assert.equal(await p,false);assert.equal(f.writes.length,0);
});
test("add account uses reviewed route/scope and checked fresh duplicate names",async()=>{
 const f=fixture();f.run("activeScreenId='cashFlowScreen';cfManagedAccountId=null");const p=f.run("addCashFlowAccount()");f.run("cfScope='business'");f.answer(["New","Bank"]);assert.equal(await p,false);assert.equal(f.writes.length,0);
 f.run("cfScope='personal'");const p2=f.run("addCashFlowAccount()");f.change(d=>d.personal.accounts.push({id:"n",name:"New",type:"Bank"}));f.answer(["new","Bank"]);assert.equal(await p2,false);assert.equal(f.writes.length,0);
 const p3=f.run("addCashFlowAccount()");f.answer(["Savings","Savings"]);assert.equal(await p3,true);assert.equal(f.data.personal.accounts.at(-1).name,"Savings");assert.equal(f.data.business.accounts.length,1);
});
test("edit and delete refuse stale raw or current scope/session; legitimate rename retains links",async()=>{
 const f=fixture(),p=f.run("editCashFlowAccount('a')");const bytes=f.change(d=>d.personal.accounts[0].opening=42);f.answer(["Wallet","Cash"]);assert.equal(await p,false);assert.equal(f.storage.get(key),bytes);assert.equal(f.writes.length,0);
 const p2=f.run("editCashFlowAccount('a')");f.answer(["Wallet","Cash"]);assert.equal(await p2,true);assert.equal(f.data.personal.transactions[0].account,"Wallet");assert.equal(f.data.personal.accounts[0].opening,42);
 const p3=f.run("deleteCashFlowAccount('a')"),before=f.storage.get(key);f.storage.delete("login");f.answer(true);assert.equal(await p3,false);assert.equal(f.storage.get(key),before);
 f.storage.set("login","true");const p4=f.run("deleteCashFlowAccount('a')");f.answer(true);assert.equal(await p4,true);assert.equal(f.data.personal.accounts.length,1);assert.equal(f.data.personal.transactions[0].account,"");
});
test("ambiguous account identities refuse edit and archive without opening confirmation",async()=>{
 const f=fixture();f.change(d=>d.personal.accounts.push({id:"other",name:" cash ",type:"Cash"}));
 assert.equal(await f.run("manageArchiveCashFlowAccount()"),false);assert.equal(await f.run("editCashFlowAccount('a')"),false);assert.equal(f.writes.length,0);
});
test("archive restore remains immediate and does not disturb history",async()=>{
 const f=fixture();f.change(d=>d.personal.accounts[0].archived=true);const before=f.data.personal.transactions;
 assert.equal(await f.run("manageArchiveCashFlowAccount()"),true);assert.equal(f.data.personal.accounts[0].archived,false);assert.deepEqual(f.data.personal.transactions,before);
});
