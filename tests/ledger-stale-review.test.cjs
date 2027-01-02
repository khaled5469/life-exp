const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","assets","finance.js"),"utf8");
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const storage=new Map(),writes=[],deleted=[],toasts=[];
const localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>{writes.push(key);storage.set(key,value)}};
const space=prefix=>({transactions:[{id:prefix+"t",type:"expense",account:"Cash",amount:12.34,title:"Fictional",extension:{keep:true}}],accounts:[{id:prefix+"a",name:"Cash",opening:0},{id:prefix+"old",name:"Old",archived:true}],categories:{income:[],expense:[]},debts:[],budgets:[]});
const data=()=>({personal:space("p"),business:space("b"),unknown:{keep:true}});
const context=vm.createContext({CF_STORAGE_KEY:"finance",cfScope:"personal",localStorage,cfLoad:data,
 lifeToast:message=>toasts.push(message),receiptDeleteBlob:async id=>deleted.push(id)});
vm.runInContext(section("function cfToSen(","function cfSenMoney("),context);
vm.runInContext(section("let cfTransactionReview=null;","function openCashFlowTransactionForm("),context);
vm.runInContext(section("function debtPaymentLinked(","function debtPayAccount("),context);
vm.runInContext(section("let cfBulkSelectMode=false,","function cfToggleBulkSelectMode("),context);
const run=source=>vm.runInContext(source,context);
const reset=()=>{storage.clear();writes.length=deleted.length=toasts.length=0;storage.set("finance",JSON.stringify(data(),null,2)+"\n");storage.set("auth","fictional-secret");};
test("review identity includes exact target record; extensions and other fields survive legitimate edits",()=>{
 reset();run("var state=cfReadTransactionState('personal'),row=cfUniqueTransaction(state.space,'pt'),review=cfNewTransactionReview(state,row,'regular');");
 assert.equal(run("cfReviewedRecordMatches(review,state)"),true);
 run("state.space.transactions[0].extension.keep=false");
 assert.equal(run("cfReviewedRecordMatches(review,state)"),false);
 run("state.space.transactions.push({...state.space.transactions[0]})");
 assert.equal(run("cfUniqueTransaction(state.space,'pt')"),null);
 assert.equal(run("cfReviewedRecordMatches(review,state)"),false);
 reset();run("state=cfReadTransactionState('personal');state.space.transactions[0].title='Revised';");
 assert.equal(run("cfPersistTransactionState(state)"),"saved");
 const saved=JSON.parse(storage.get("finance"));assert.equal(saved.personal.transactions[0].title,"Revised");assert.deepEqual(saved.personal.transactions[0].extension,{keep:true});assert.deepEqual(saved.business,data().business);assert.deepEqual(saved.unknown,{keep:true});assert.equal(storage.get("auth"),"fictional-secret");
});
test("account identity is exact and scoped; same-name replacement, rename, ambiguity, or newly archived account invalidates draft",()=>{
 reset();run("state=cfReadTransactionState('personal');review=cfNewTransactionReview(state,state.space.transactions[0],'regular')");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',false)"),true);
 assert.equal(run("cfReviewedAccount(review,state.space,'Old',false)"),false);
 assert.equal(run("cfReviewedAccount(review,state.space,'Old',true)"),true);
 run("state.space.accounts[0].opening=123.45");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',false)"),true);
 run("state.space.accounts[0].archived=true");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',true)"),false);
 run("state.space.accounts[0].archived=false;state.space.accounts[0].id='replacement'");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',false)"),false);
 run("state.space.accounts[0].id='pa';state.space.accounts.push({id:'different',name:'Cash'})");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',false)"),false);
 run("state=cfReadTransactionState('business')");
 assert.equal(run("cfReviewedAccount(review,state.space,'Cash',false)"),false);
});
test("legacy unavailable account can be retained only historically, no new or transfer assignment",()=>{
 reset();run("state=cfReadTransactionState('personal');state.space.transactions[0].account='Missing';review=cfNewTransactionReview(state,state.space.transactions[0],'regular')");
 assert.equal(run("cfReviewedAccount(review,state.space,'Missing',true)"),true);
 assert.equal(run("cfReviewedAccount(review,state.space,'Missing',false)"),false);
 assert.equal(run("cfReviewedAccount(review,state.space,'',false)"),true);
 run("state.space.accounts.push({id:'new',name:'Missing'})");
 assert.equal(run("cfReviewedAccount(review,state.space,'Missing',true)"),false);
 run("review=cfNewTransactionReview(state,state.space.transactions[0],'transfer')");
 assert.equal(run("cfReviewedAccount(review,state.space,'',false)"),false);
});
test("exact positive sen parser rejects exponents, extra decimals, non-finite and unsafe extremes",()=>{
 for(const [value,expected] of [["0.01",0.01],["12.34",12.34],[".5",0.5],["1.00",1],[" 2.1 ",2.1],["0",null],["-1.00",null],["1.001",null],["1e2",null],["Infinity",null],["NaN",null],["9007199254740992",null],["99999999999999999999999999",null]]){
  context.value=value;assert.equal(run("cfExactTransactionAmount(value)"),expected,value);
 }
});
test("read and commit fail closed for corrupt raw bytes, and prewrite conflict preserves full external state",()=>{
 reset();run("state=cfReadTransactionState('personal');state.space.transactions[0].amount=23");
 const external=JSON.stringify({personal:space("p"),business:{...space("b"),external:true}},null,3);
 storage.set("finance",external);
 assert.equal(run("cfPersistTransactionState(state)"),"conflict");assert.equal(storage.get("finance"),external);assert.deepEqual(writes,[]);
 for(const raw of ["not JSON",'{"personal":{"transactions":"bad"}}','{"personal":{"accounts":[null]}}']){
  storage.set("finance",raw);assert.throws(()=>run("cfReadTransactionState('personal')"));assert.equal(storage.get("finance"),raw);
 }
});
test("quota exception and silent setter no-op do not claim a confirmed write",()=>{
 reset();const original=localStorage.setItem,raw=storage.get("finance");run("state=cfReadTransactionState('personal');state.space.transactions[0].amount=15");
 try{
  localStorage.setItem=()=>{throw Error("synthetic quota")};assert.equal(run("cfPersistTransactionState(state)"),"failed");
  localStorage.setItem=()=>{};assert.equal(run("cfPersistTransactionState(state)"),"unconfirmed");
  assert.equal(storage.get("finance"),raw);
 }finally{localStorage.setItem=original}
});
test("receipt cleanup skips references in either scope and uncertain data, deletes only unreferenced candidate",async()=>{
 reset();const fixture=data();fixture.business.transactions[0].receiptId="receipt-current";storage.set("finance",JSON.stringify(fixture));
 await run("cfDeleteUnreferencedReceipt('receipt-current')");assert.deepEqual(deleted,[]);
 await run("cfDeleteUnreferencedReceipt('receipt-staged')");assert.deepEqual(deleted,["receipt-staged"]);
 storage.set("finance","unreadable");await run("cfDeleteUnreferencedReceipt('receipt-maybe')");assert.deepEqual(deleted,["receipt-staged"]);
 storage.delete("finance");await run("cfDeleteUnreferencedReceipt('receipt-only-new')");assert.deepEqual(deleted,["receipt-staged","receipt-only-new"]);
});
test("bulk selection preserves reviewed rendered snapshots and never carries selection into another scope",()=>{
 reset();run("cfClearTransactionSelection();cfHistoryReviewScope='personal';cfHistoryReviews=new Map([['pt',JSON.stringify({id:'pt',note:'old'})]]);cfScope='personal'");
 assert.equal(run("cfToggleReviewedSelection('pt')"),true);
 assert.equal(run("cfBulkReviews.get('pt').fingerprint"),JSON.stringify({id:"pt",note:"old"}));
 run("cfHistoryReviews.set('pt',JSON.stringify({id:'pt',note:'new'}))");
 assert.equal(run("cfBulkReviews.get('pt').fingerprint"),JSON.stringify({id:"pt",note:"old"}));
 run("cfScope='business';cfHistoryReviewScope='business';cfHistoryReviews=new Map([['bt',JSON.stringify({id:'bt'})]])");
 assert.equal(run("cfToggleReviewedSelection('bt')"),true);
 assert.deepEqual(JSON.parse(run("JSON.stringify(cfSelectedTransactionIds)")),["bt"]);
 assert.equal(run("cfBulkReviews.get('bt').scope"),"business");
});

test("protected linked debt expense cannot enter bulk selection even if metadata is missing",()=>{
 reset();run('cfClearTransactionSelection();cfHistoryReviewScope=cfScope;cfHistoryReviews=new Map([["debt-pay-example",JSON.stringify({id:"debt-pay-example"})]])');
 assert.equal(run("cfToggleReviewedSelection('debt-pay-example')"),false);assert.equal(run("cfSelectedTransactionIds.length"),0);assert.match(toasts.at(-1),/Linked debt payments/);
});
