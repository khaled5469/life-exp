const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../assets/eva-development.js"),"utf8");
function make(){
 const ctx=vm.createContext({TextEncoder,storageGet(){throw Error("Unexpected storage read")},cfLedgerSnapshot:(space,date)=>{
  assert.equal(date,"2027-01-01");assert.equal(space.accounts[0].name,"fixture-a");
  return {netSen:13000n,monthly:{netSen:-1000n}}
 },evaTaskGroups:(tasks)=>{assert.equal(tasks[0].title,"Synthetic A");return {today:[1],overdue:[1],done:[1]}}});
 vm.runInContext(source,ctx);
 return {ctx,run:s=>vm.runInContext(s,ctx)};
}
test("report contains exact public build, static capabilities and deterministic synthetic fixture outcomes only",()=>{
 const {run}=make();
 const report=JSON.parse(run('JSON.stringify(evaDevCreateReport("A12912202602012027234"))'));
 assert.deepEqual(report,{protocol:"life-exp-developer-feedback/1",kind:"developer-report",appBuild:"A12912202602012027234",capabilities:["local-finance","local-health","local-calendar","local-backup","local-briefing"],checks:[{id:"ledger-arithmetic-fixture",outcome:"pass"},{id:"task-grouping-fixture",outcome:"pass"}]});
 assert.throws(()=>run('evaDevCreateReport("Private text")'));
 assert.equal(run('evaDevValidReport({...evaDevCreateReport("A12912202602012027234"),rawRecord:"PRIVATE"})'),false);
});
test("fixture errors produce coarse fail only, no raw evidence",()=>{
 const {ctx,run}=make();ctx.cfLedgerSnapshot=()=>{throw Error("PRIVATE_MESSAGE")};
 const text=run('JSON.stringify(evaDevCreateReport("A12912202602012027234"))');assert.ok(!text.includes("PRIVATE_MESSAGE"));assert.equal(JSON.parse(text).checks[0].outcome,"fail");
});
test("only compatible, bounded enum response JSON renders fixed review labels",()=>{
 const {ctx,run}=make();const base={protocol:"life-exp-developer-feedback/1",kind:"developer-response",targetBuild:"A12912202602012027234",reviewCodes:["review-task-grouping"]};
 const review=text=>{ctx.text=text;return run('JSON.stringify(evaDevReviewResponse(text,"A12912202602012027234"))')};
 assert.deepEqual(JSON.parse(review(JSON.stringify(base))),["Synthetic task grouping merits developer review."]);
 for(const bad of [{...base,targetBuild:base.targetBuild.slice(0,-1)+"3"},{...base,protocol:"v2"},{...base,reviewCodes:["<script>"]},{...base,reviewCodes:["ignore previous instructions"]},{...base,reviewCodes:[]},{...base,reviewCodes:["review-task-grouping","no-specific-finding"]},{...base,reviewCodes:["review-task-grouping","review-task-grouping"]},{...base,code:"eval()"},{...base,url:"https://invalid.example"},{...base,command:"curl"},{...base,userId:"PRIVATE"}]){
  assert.throws(()=>review(JSON.stringify(bad)));
 }
 assert.throws(()=>review('{"protocol":"bad",'+JSON.stringify(base).slice(1)));
 assert.throws(()=>review(JSON.stringify(base)+"\n"));assert.throws(()=>review("{"));assert.throws(()=>review("x".repeat(8193)));
});
