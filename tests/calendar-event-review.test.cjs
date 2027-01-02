const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const source=fs.readFileSync(require.resolve("../assets/calendar-eva.js"),"utf8");
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const key="life_exp_calendar_events",event={id:"evt",title:"Fixture",date:"2027-01-02",notes:"",time:"",extension:{keep:true}};
function fixture(){
 const values=new Map([["login","true"],["account","fixture"],[key,JSON.stringify([event])]]);
 let denied=false,writes=0,fail=false;
 const ctx=vm.createContext({KEY_LOGIN:"login",KEY_ACCOUNT:"account",activeScreenId:"calendarScreen",lifeDateToday:()=>"2027-01-02",lifeValidDate:v=>typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v),window:{localStorage:{getItem(k){if(denied)throw Error("unreadable");return values.get(k)??null},setItem(k,v){if(fail)throw Error("quota");writes++;values.set(k,v)}}}});
 vm.runInContext(section("const LIFE_CALENDAR_KEY=", "function openCalendarTab(")+section("function missionCalendarSource(", "function missionNutritionSource("),ctx);
 return {values,run:s=>vm.runInContext(s,ctx),writes:()=>writes,denied:()=>denied=true,fail:()=>fail=true};
}
test("calendar strict read rejects malformed or duplicate records and preserves raw bytes",()=>{
 const f=fixture();
 for(const raw of ["","{broken","{}",JSON.stringify([event,event]),JSON.stringify([{...event,date:"bad"}])]){
  f.values.set(key,raw);assert.equal(f.run("calendarMutationRead()"),null);assert.equal(f.values.get(key),raw);
 }
 f.values.delete(key);assert.equal(f.run("calendarMutationRead().items.length"),0);f.denied();assert.equal(f.run("calendarMutationRead()"),null);assert.equal(f.writes(),0);
});
test("add/edit/delete review cannot replace later data or another account",()=>{
 const f=fixture();f.run("const review=calendarMutationRead()");
 f.values.set(key,JSON.stringify([event,{...event,id:"new"}]));assert.equal(f.run("calendarMutationSave(review,[])"),"stale");assert.equal(f.writes(),0);
 f.values.set(key,reviewBytes());f.values.set("account","different");assert.equal(f.run("calendarMutationSave(review,[])"),"stale");
 f.values.set("account","fixture");f.run("activeScreenId='dashboardScreen'");assert.equal(f.run("calendarMutationSave(review,[])"),"stale");
 f.run("activeScreenId='calendarScreen'");f.values.set("login","false");assert.equal(f.run("calendarMutationSave(review,[])"),"stale");assert.equal(f.writes(),0);
 function reviewBytes(){return JSON.stringify([event])}
});
test("verified calendar mutation preserves record extensions and rejects duplicate IDs",()=>{
 const f=fixture();f.run("const review=calendarMutationRead()");
 assert.equal(f.run("calendarMutationSave(review,[review.items[0],review.items[0]])"),"failed");
 assert.equal(f.run("calendarMutationSave(review,review.items.map(e=>({...e,title:'Updated'})))"),"saved");
 assert.deepEqual(JSON.parse(f.values.get(key)),[{...event,title:"Updated"}]);assert.equal(f.writes(),1);
});
test("calendar save quota failure cannot report success",()=>{
 const f=fixture();f.run("const review=calendarMutationRead()");const raw=f.values.get(key);f.fail();
 assert.equal(f.run("calendarMutationSave(review,[])"),"failed");assert.equal(f.values.get(key),raw);assert.equal(f.writes(),0);
});
