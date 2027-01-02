const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const code=["health","wearable"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
function fixture(){
 let raw=JSON.stringify({water:[{id:"old",date:"2027-01-02",ml:340}],entries:[],plans:[],extension:{keep:true}}),today="2027-01-02",login=true,writes=0,notices=[];
 const ctx=vm.createContext({KEY_LOGIN:"login",lifeDateToday:()=>today,storageGet:k=>k==="login"?(login?"true":null):raw,storageSet:(k,v)=>{raw=v;writes++;return true},lifeSaveBusy:false,window:{localStorage:{getItem:()=>raw}},lifeToast:s=>notices.push(s),document:{getElementById:()=>null},lifeEscape:String,structuredClone});
 vm.runInContext(code,ctx);ctx.renderHealthDiary=()=>{};
 return {run:s=>vm.runInContext(s,ctx),get data(){return JSON.parse(raw)},seed:d=>raw=JSON.stringify(d),today:v=>today=v,login:v=>login=v,get writes(){return writes},notices}
}
test("water adjustment does not write a record; valid arbitrary amounts and bottle capacities are bounded",()=>{
 const f=fixture();
 assert.equal(f.run("healthWaterDraftAmount"),340);
 for(const [amount,capacity] of [[1,500],[340,500],[500,500],[501,1000],[1001,1500],[1501,2000],[4999,5000]]){assert.equal(f.run("healthWaterSetAmount("+amount+")"),true);assert.equal(f.run("healthWaterDraftCapacity"),capacity)}
 for(const amount of [0,-1,1.5,5001])assert.equal(f.run("healthWaterSetAmount("+amount+")"),false);
 assert.equal(f.writes,0);
 assert.equal(f.run("healthWaterAmountValid('340')"),false);
});
test("only explicit log saves; undo is record-specific and preserves a concurrent unrelated water entry",()=>{
 const f=fixture();f.run("healthWaterDraftDay=healthDiaryDay; healthWaterSetAmount(625);healthWaterLogDraft()");
 let data=f.data;assert.equal(data.water.length,2);assert.equal(data.water[1].ml,625);assert.match(data.water[1].waterLoggedAt,/T/);
 data.water.push({id:"other",date:"2027-01-02",ml:200});f.seed(data);
 f.run("healthWaterUndoLast()");assert.deepEqual(f.data.water.map(e=>e.id),["old","other"]);assert.deepEqual(f.data.extension,{keep:true});
});
test("changed or removed log cannot be undone and stale, future or logged-out draft cannot save",()=>{
 const f=fixture();f.run("healthWaterDraftDay=healthDiaryDay;healthWaterLogDraft()");
 let data=f.data;data.water[1].ml=900;f.seed(data);const before=f.writes;f.run("healthWaterUndoLast()");assert.equal(f.writes,before);assert.equal(f.data.water[1].ml,900);
 f.run("healthWaterDraftDay='2027-01-01';healthWaterLogDraft()");assert.equal(f.writes,before);
 f.run("healthSetDiaryDay('2027-01-03');healthWaterDraftDay=healthDiaryDay;healthWaterLogDraft()");assert.equal(f.writes,before);
 f.run("healthSetDiaryDay('2027-01-02');healthWaterDraftDay=healthDiaryDay");f.login(false);f.run("healthWaterLogDraft()");assert.equal(f.writes,before);
 f.run("healthWaterDraftReset()");assert.equal(f.run("healthWaterLastLog"),null);
});
test("legacy records stay valid; exact optional logging time and volume checked on backup",()=>{
 const f=fixture();
 assert.equal(f.run("healthWaterValid({id:'old',date:'2027-01-02',ml:340})"),true);
 assert.equal(f.run("healthWaterValid({id:'new',date:'2027-01-02',ml:340,waterLoggedAt:'2027-01-02T06:00:00.000Z'})"),true);
 assert.equal(f.run("healthWaterValid({id:'invalid',date:'2027-01-02',ml:340,waterLoggedAt:'bad'})"),false);
 assert.equal(f.run("healthWaterValid({id:'invalid',date:'2027-01-02',ml:0})"),false);
});
