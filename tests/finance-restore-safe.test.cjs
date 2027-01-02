const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..","assets",name+".js"),"utf8");
const section=(src,start,end)=>src.slice(src.indexOf(start),end?src.indexOf(end,src.indexOf(start)):undefined);
const storage=new Map(),CF_STORAGE_KEY="finance";
const data=()=>({
 personal:{transactions:[{id:"p1",title:"Fictional expense",type:"expense",amount:5,account:"Cash",date:"2027-01-01"}],accounts:[{id:"p",name:"Cash"}],categories:{income:[],expense:[]},budgets:[],debts:[]},
 business:{transactions:[{id:"b1",title:"Fictional sale",type:"income",amount:9,account:"Cash",date:"2027-01-02"}],accounts:[{id:"b",name:"Cash"}],categories:{income:[],expense:[]},budgets:[],debts:[]}
});
const oldRaw=JSON.stringify({personal:{transactions:[],unknown:{keep:true}},business:{transactions:[]}},null,3)+"\n";
const newRaw=JSON.stringify({personal:{transactions:[{title:"External fictional"}]},business:{unknown:"external"}},null,2)+"\n";
let writes=[];
const localStorage={
 getItem:key=>storage.get(key)??null,
 setItem:(key,value)=>{writes.push(["set",key]);storage.set(key,value)},
 removeItem:key=>{writes.push(["remove",key]);storage.delete(key)}
};
const context=vm.createContext({console,CF_STORAGE_KEY,localStorage});
vm.runInContext(section(read("data"),"function lifeRestoreIssue(","function lifeReplaceSaveKeys("),context);
vm.runInContext(section(read("finance"),"function cfRecoverFinanceRestore("),context);
const run=source=>vm.runInContext(source,context);
function setup(previous=oldRaw){
 storage.clear();if(previous!==null)storage.set(CF_STORAGE_KEY,previous);
 storage.set("account","synthetic credential");storage.set("login","true");storage.set("health","opaque unrelated records");
 writes=[];context.expected=previous;context.data=data();context.receipts=[{id:"fictional"}];
 return JSON.stringify(context.data);
}
const invoke=()=>run("cfRestoreFinanceBackup(data,receipts,expected)");
function unrelated(){
 assert.equal(storage.get("account"),"synthetic credential");
 assert.equal(storage.get("login"),"true");
 assert.equal(storage.get("health"),"opaque unrelated records");
 assert.ok(writes.every(x=>x[1]===CF_STORAGE_KEY));
}
test("review uses exact prior bytes: external whitespace or other data change cannot be overwritten",async()=>{
 setup();let media=0;context.receiptReplaceSet=async()=>media++;
 storage.set(CF_STORAGE_KEY,oldRaw.trim());
 await assert.rejects(invoke(),e=>e.restoreOutcome==="review-changed");
 assert.equal(storage.get(CF_STORAGE_KEY),oldRaw.trim());assert.deepEqual(writes,[]);assert.equal(media,0);unrelated();
});
test("finance write failure or silent setter no-op leaves receipt media unattempted",async()=>{
 for(const silent of [false,true]){
  setup();let media=0;context.receiptReplaceSet=async()=>media++;
  const original=localStorage.setItem;localStorage.setItem=()=>{if(!silent)throw Error("synthetic quota")};
  try{
   await assert.rejects(invoke(),e=>e.restoreOutcome==="recovered");
   assert.equal(storage.get(CF_STORAGE_KEY),oldRaw);assert.equal(media,0);assert.deepEqual(writes,[]);unrelated();
  }finally{localStorage.setItem=original}
 }
});
test("if setter fails while a separate document edits finance, preserve new raw bytes",async()=>{
 setup();let media=0;context.receiptReplaceSet=async()=>media++;
 const original=localStorage.setItem;localStorage.setItem=()=>{storage.set(CF_STORAGE_KEY,newRaw);throw Error("synthetic quota")};
 try{
  await assert.rejects(invoke(),e=>e.restoreOutcome==="conflict");
  assert.equal(storage.get(CF_STORAGE_KEY),newRaw);assert.deepEqual(writes,[]);assert.equal(media,0);unrelated();
 }finally{localStorage.setItem=original}
});
test("pending receipt abort preserves a separate document's divergent Personal and Business bytes",async()=>{
 const intended=setup();let rejectMedia;
 context.receiptReplaceSet=()=>new Promise((resolve,reject)=>rejectMedia=reject);
 const restore=invoke();assert.equal(storage.get(CF_STORAGE_KEY),intended);
 storage.set(CF_STORAGE_KEY,newRaw);rejectMedia(Error("synthetic abort"));
 await assert.rejects(restore,e=>e.restoreOutcome==="conflict");
 assert.equal(storage.get(CF_STORAGE_KEY),newRaw);assert.deepEqual(writes,[["set","finance"]]);unrelated();
});
test("normal receipt abort recovers exact former storage string or absent key",async()=>{
 for(const previous of [oldRaw,null]){
  setup(previous);context.receiptReplaceSet=async()=>{throw Error("synthetic abort")};
  await assert.rejects(invoke(),e=>e.restoreOutcome==="recovered");
  assert.equal(storage.get(CF_STORAGE_KEY)??null,previous);
  assert.deepEqual(writes,[["set","finance"],[previous===null?"remove":"set","finance"]]);unrelated();
 }
});
test("receipt failure on identical local finance data never writes a key it did not change",async()=>{
 const previous=JSON.stringify(data());setup(previous);
 context.receiptReplaceSet=async()=>{storage.set(CF_STORAGE_KEY,newRaw);throw Error("synthetic abort")};
 await assert.rejects(invoke(),e=>e.restoreOutcome==="conflict");
 assert.equal(storage.get(CF_STORAGE_KEY),newRaw);assert.deepEqual(writes,[]);unrelated();
});
test("failed recovery reports partial instead of claiming previous data restored",async()=>{
 const intended=setup();context.receiptReplaceSet=async()=>{throw Error("synthetic abort")};
 const original=localStorage.setItem;localStorage.setItem=(key,value)=>{if(value===oldRaw)throw Error("synthetic restore quota");original(key,value)};
 try{
  await assert.rejects(invoke(),e=>e.restoreOutcome==="partial");
  assert.equal(storage.get(CF_STORAGE_KEY),intended);assert.match(run("cfFinanceRestoreFeedback('partial')"),/could not be fully verified/);unrelated();
 }finally{localStorage.setItem=original}
});
test("uncertain receipt abort is partial even when prior finance bytes were safely recovered",async()=>{
 setup();context.receiptReplaceSet=async()=>{throw Object.assign(Error("synthetic abort uncertain"),{restoreOutcome:"media-uncertain"})};
 await assert.rejects(invoke(),e=>e.restoreOutcome==="partial");
 assert.equal(storage.get(CF_STORAGE_KEY),oldRaw);unrelated();
});
test("after committed receipt transaction local conflict or read denial is explicitly uncertain, no rollback",async()=>{
 for(const deny of [false,true]){
  const intended=setup(),getter=localStorage.getItem;
  context.receiptReplaceSet=async()=>{if(deny)localStorage.getItem=()=>{throw Error("synthetic read denied")};else storage.set(CF_STORAGE_KEY,newRaw)};
  try{
   await assert.rejects(invoke(),e=>e.restoreOutcome==="media-committed");
   assert.equal(storage.get(CF_STORAGE_KEY),deny?intended:newRaw);assert.deepEqual(writes,[["set","finance"]]);
   assert.match(run("cfFinanceRestoreFeedback('media-committed')"),/images may have been replaced/);unrelated();
  }finally{localStorage.getItem=getter}
 }
});
test("successful normal Finance-only restore verifies both spaces and waits for receipt completion",async()=>{
 const intended=setup();let finish,media=0;
 context.receiptReplaceSet=receipts=>new Promise(resolve=>{assert.equal(receipts[0].id,"fictional");media++;finish=resolve});
 let done=false;const restore=invoke().then(()=>done=true);
 assert.equal(storage.get(CF_STORAGE_KEY),intended);assert.equal(media,1);assert.equal(done,false);
 finish();await restore;assert.equal(done,true);assert.equal(storage.get(CF_STORAGE_KEY),intended);unrelated();
});
test("receipt set synchronously failing after clear/put aborts transaction and rejects only upon abort event",async()=>{
 let events=[],abortHandler,transaction;
 const receiptContext=vm.createContext({
  openCoverDatabase:async()=>({
   transaction:()=>transaction,
   close:()=>events.push("close")
  }),
  lifeRestoreIssue:(message,outcome)=>Object.assign(Error(message),{restoreOutcome:outcome}),
 });
 vm.runInContext(section(read("receipt"),"function receiptWriteSet(","function receiptBeginDraft("),receiptContext);
 transaction={
  objectStore:()=>({clear:()=>events.push("clear"),put:(blob,id)=>{events.push(id);if(id==="second")throw Error("synthetic synchronous enqueue fail")}}),
  abort:()=>{events.push("abort-requested");abortHandler=transaction.onabort}
 };
 receiptContext.items=[{id:"first",blob:{}},{id:"second",blob:{}}];
 let settled=false;
 const pending=vm.runInContext("receiptReplaceSet(items)",receiptContext).catch(e=>{settled=true;throw e});
 // Start asynchronous DB open before checking synchronous enqueue/abort.
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,["clear","first","second","abort-requested"]);assert.equal(settled,false);
 assert.equal(typeof abortHandler,"function");abortHandler();
 await assert.rejects(pending,/synthetic synchronous enqueue fail/);
 assert.equal(settled,true);assert.equal(events.at(-1),"close");
});
