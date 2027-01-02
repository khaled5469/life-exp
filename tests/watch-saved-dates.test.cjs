const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const today="2027-01-02",base={source:"ute-watch",observedAt:1000},step=(date,hour=0,steps=0)=>({...base,date,hour,steps}),heart=(date)=>({...base,date,metric:"heart",time:"08:00",value:78}),sleep=(date)=>({...base,date,deep:45,light:100,rem:30,awake:5});
function fixture(){
 let raw=JSON.stringify({steps:[step(today),step("2027-01-01")],vitals:[heart(today)],sleep:[sleep("2026-12-28")],entries:[{id:"meal",date:"2026-12-25",food:"Fixture",kcal:100}]}),logged=true,failed=false,closed=0,focus=0;
 const els={},toasts=[];
 const ctx=vm.createContext({window:{localStorage:{getItem(){if(failed)throw Error("read");return raw}}},KEY_LOGIN:"login",storageGet:k=>k==="login"?(logged?"true":null):raw,lifeDateToday:()=>today,plannerDateText:d=>d.split("-").reverse().join("/"),lifeEscape:v=>String(v),lifeToast:v=>toasts.push(v),lifeCloseDialog(){closed++},document:{getElementById(id){return els[id]??={textContent:"",innerHTML:"",value:"",dataset:{},disabled:false,hidden:false,classList:{toggle(){}},focus(){focus++},querySelectorAll(){return []}}}}});
 vm.runInContext(source,ctx);vm.runInContext("renderHealthDiary=()=>{}",ctx);
 return {ctx,els,toasts,run:s=>vm.runInContext(s,ctx),seed:d=>raw=JSON.stringify(d),raw:()=>raw,fail:v=>failed=v,logout:()=>logged=false,get closed(){return closed},get focuses(){return focus}};
}
test("saved date index reports coverage for whole valid fields, including zero, sorted newest first",()=>{
 const f=fixture();
 const rows=()=>JSON.parse(JSON.stringify(f.run("watchSavedDateIndex(watchDisplaySnapshot())")));
 assert.deepEqual(rows(),[{date:today,types:["Steps","Heart rate"]},{date:"2027-01-01",types:["Steps"]},{date:"2026-12-28",types:["Sleep"]}]);
 assert.equal(f.run("watchSavedDateIndex(watchDisplaySnapshot())===watchSavedDateIndex(watchDisplaySnapshot())"),true);
 assert.equal(f.run('watchSavedDateMatches(watchSavedDateIndex(watchDisplaySnapshot()),"01/2027 heart").length'),1);
 assert.equal(f.run('watchSavedDateMatches(watchSavedDateIndex(watchDisplaySnapshot()),"2026-12 sleep")[0].date'),"2026-12-28");
 f.seed({steps:[step(today),step(today,0,999)],vitals:[heart("2027-01-01")],sleep:[sleep("2027-01-03")]});
 assert.deepEqual(rows(),[{date:"2027-01-01",types:["Heart rate"]}]);
 f.fail(true);assert.deepEqual(rows(),[]);
});
test("date filtering and paging omit unrelated data; no-match, unknown and limit states stay distinct",()=>{
 const f=fixture();const records=[];
 for(let n=0;n<30;n++){const date=new Date(Date.parse(today+"T12:00:00Z")-n*86400000).toISOString().slice(0,10);records.push(step(date))}
 f.seed({steps:records,vitals:"damaged"});
 f.run("renderWatchSavedDates()");
 assert.equal((f.els.watchSavedDateList.innerHTML.match(/data-saved-watch-date/g)||[]).length,25);
 assert.match(f.els.watchSavedDateNote.textContent,/25 of 30.*unavailable/);assert.equal(f.els.watchSavedDateMore.hidden,false);
 f.run("watchSavedDateMore()");assert.equal((f.els.watchSavedDateList.innerHTML.match(/data-saved-watch-date/g)||[]).length,30);assert.equal(f.els.watchSavedDateMore.hidden,true);
 f.els.watchSavedDateSearch.value="oxygen";f.run("watchSavedDateFilter()");assert.match(f.els.watchSavedDateNote.textContent,/No matching dates.*unavailable/);
 f.els.watchSavedDateSearch.value="";f.fail(true);f.run("watchSavedDateFilter()");assert.match(f.els.watchSavedDateNote.textContent,/cannot be fully established/);
 f.fail(false);f.run("WATCH_HISTORY_LIMITS.steps=1");f.seed({steps:records.slice(0,2)});f.run("renderWatchSavedDates()");assert.match(f.els.watchSavedDateNote.textContent,/2 of 2.*portable backup limit/);
});
test("saved date navigation revalidates current data, never writes, rejects stale and signed-out selections",()=>{
 const f=fixture(),prior=f.raw();
 f.run('chooseWatchSavedDate("2027-01-01")');assert.equal(f.run("healthDiaryDay"),"2027-01-01");assert.equal(f.closed,1);assert.equal(f.raw(),prior);assert.equal(f.focuses,1);
 f.seed({steps:[step(today)]});f.run('chooseWatchSavedDate("2026-12-28")');assert.equal(f.closed,1);assert.match(f.toasts.at(-1),/no longer available/);assert.equal(f.run("healthDiaryDay"),"2027-01-01");
 f.run('chooseWatchSavedDate("2027-01-03")');assert.equal(f.closed,1);
 f.logout();f.run('chooseWatchSavedDate("2027-01-02")');assert.equal(f.closed,1);
});
