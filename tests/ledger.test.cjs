const {test}=require("node:test");const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const app=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
class FixedDate extends Date {constructor(...args){super(...(args.length?args:["2027-01-01T11:00:00"]))}}
const ctx=vm.createContext({Date:FixedDate});
vm.runInContext(section("function cfDateOnly(","function cfShowTrendPoint("),ctx);
vm.runInContext(section("function cfBalanceDifference(","async function cfCompareManagedBalance("),ctx);
test("today is included and tomorrow excluded in all chart periods",()=>{
 ctx.tx=[{type:"income",date:"2027-01-01",amount:500},{type:"expense",date:"2027-01-01",amount:80},{type:"transfer",date:"2027-01-01",amount:200},{type:"expense",date:"2027-01-02",amount:300}];
 for(const period of ["month","quarter","year","all"]){
 const b=vm.runInContext('cfBuildTrendBuckets(tx,"'+period+'").at(-1)',ctx);
 assert.equal(b.income,500);assert.equal(b.expense,80);assert.equal(b.net,420);
 }
});
test("statement comparison uses cents",()=>{
 assert.equal(vm.runInContext("cfBalanceDifference(100.1,100.3)",ctx),0.2);
 assert.equal(vm.runInContext("cfBalanceDifference(1.1,0.9)",ctx),-0.2);
});
