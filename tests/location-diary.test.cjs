const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const core=require("../assets/location-core.js");
const fixture={id:"1".repeat(32),label:"Synthetic visit",fix:{latitude:12.345678,longitude:-45.123456,accuracy:12,timestamp:Date.UTC(2027,0,2,12)}};
test("location diary exact schema, bounds, normalized coordinates and IDs",()=>{
 assert.equal(core.validDiary([fixture]),true);
 for(const bad of [{...fixture,unknown:"private"},{...fixture,id:"bad"},{...fixture,label:" "},{...fixture,label:"line\nlabel"},{...fixture,label:"x".repeat(81)},{...fixture,fix:{...fixture.fix,latitude:90.1}},{...fixture,fix:{...fixture.fix,longitude:1.0000001}},{...fixture,fix:{...fixture.fix,accuracy:0}},{...fixture,fix:{...fixture.fix,timestamp:253402300800000}},{...fixture,fix:{...fixture.fix,altitude:12}}])assert.equal(core.validDiary([bad]),false);
 assert.equal(core.validDiary([fixture,fixture]),false);assert.equal(core.validDiary(Array(501).fill(fixture)),false);
});
test("location diary operations fail closed on malformed storage, stale bytes or account",()=>{
 const key="location",values=new Map([[key,JSON.stringify([fixture])]]);let account="one",eligible=true,blocked=false,writes=0;
 const ctx=vm.createContext({LifeLocationCore:core,LIFE_LOCATION_DIARY_KEY:key,lifeLocationEligible:()=>eligible,lifeLocationAccount:()=>account,window:{localStorage:{getItem:k=>values.get(k)??null,setItem(k,v){if(blocked)throw Error("quota");writes++;values.set(k,v)}}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,"../assets/location-diary.js"),"utf8"),ctx);
 const run=s=>vm.runInContext(s,ctx);
 assert.equal(run('lifeLocationDiaryFilter(lifeLocationDiaryRead().records,"synthetic").length'),1);
 assert.equal(run('lifeLocationDiaryFilter(lifeLocationDiaryRead().records,"2027-01-02").length'),1);
 run("const reviewed=lifeLocationDiaryRead()");values.set(key,"[]");assert.equal(run("lifeLocationDiaryWrite(reviewed,[])"),false);
 values.set(key,JSON.stringify([fixture]));account="two";assert.equal(run("lifeLocationDiaryWrite(reviewed,[])"),false);
 account="one";blocked=true;assert.equal(run("lifeLocationDiaryWrite(reviewed,[])"),false);assert.equal(writes,0);
 values.set(key,"{broken");assert.equal(run("lifeLocationDiaryRead()"),null);assert.equal(values.get(key),"{broken");
 eligible=false;assert.equal(run("lifeLocationDiaryRead()"),null);
});
