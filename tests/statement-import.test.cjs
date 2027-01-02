const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","assets","finance.js"),"utf8");
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const context=vm.createContext({cfToday:()=>"2027-01-02"});
vm.runInContext(section("function cfToSen(","function cfFlowTotals("),context);
vm.runInContext(section("function cfAccountIdentity(","function cfNewTransactionReview("),context);
vm.runInContext(section("/* LOCAL ACCOUNT STATEMENT IMPORT */","function cfStatementLive("),context);
const financeState=fs.readFileSync(path.join(__dirname,"..","assets","finance-state.js"),"utf8");
vm.runInContext(financeState.match(/const CF_CATEGORIES=.*?;/)[0]+financeState.match(/function cfGetCategories[^\n]+/)[0],context);
const run=s=>vm.runInContext(s,context),plain=s=>JSON.parse(run("JSON.stringify("+s+",(k,v)=>typeof v==='bigint'?String(v):v)"));
const csv=s=>{context.csv=s;return plain("cfStatementCSV(csv)")};
test("CSV handles BOM, CRLF, quoted commas and escaped quotes, and rejects malformed/oversized inputs",()=>{
 assert.deepEqual(csv('\ufeffDate,Description,Debit,Credit\r\n02/01/2027,"Shop, ""A""",12.34,\r\n'),[["Date","Description","Debit","Credit"],["02/01/2027",'Shop, "A"',"12.34",""]]);
 for(const v of ['Date,Desc,Amount\n2027-01-01,"oops,5','Date,Desc,Amount\n2027-01-01,"ok"x,3','Date,Desc,Amount\n2027-01-01,2','Date,Desc,Amount\n2027-01-01,\u0000,3','Date,Desc,Amount\n'+('2027-01-01,Shop,1\n'.repeat(501))]){context.csv=v;assert.throws(()=>run("cfStatementCSV(csv)"))}
});
test("multi-account CSV is rejected rather than silently posting to one account",()=>{
 context.rows=[["Date","Description","Amount","Account"],["2027-01-01","Shop","10","Bank A"],["2027-01-01","Shop","10","Bank B"]];
 assert.throws(()=>run("cfStatementSourceAccount(rows)"),/multiple source accounts/);
 run("rows[2][3]='Bank A'");assert.equal(run("cfStatementSourceAccount(rows)"),true);
});
test("exact sen parsing, date order and all amount formats are explicit",()=>{
 for(const [input,expected] of [["1,234.56","123456"],["RM 2.05","205"],["(3.01)","-301"],["-0.01","-1"],["0","0"],["","0"],["1,23",null],["1.001",null],["1e2",null],["USD 2",null],["90071992547409.93",null]]){context.input=input;assert.equal(plain("cfStatementSen(input,true)"),expected,input)}
 assert.equal(run("cfStatementDate('02/01/2027','dmy')"),"2027-01-02");
 assert.equal(run("cfStatementDate('01/02/2027','mdy')"),"2027-01-02");
 assert.equal(run("cfStatementDate('01/02/2027','dmy')"),null);
 assert.equal(run("cfStatementDate('31/02/2026','dmy')"),null);
 context.rows=[["Date","Description","Debit","Credit"],["01/01/2027","Shop","12.34",""],["2027-01-02","Pay","","1,234.56"],["2027-01-02","Bad","1","2"]];
 let parsed=plain("cfStatementParse(rows,{date:0,title:1,debit:2,credit:3},'dmy','split')");
 assert.deepEqual(parsed.map(r=>[r.type,r.sen,!!r.problem]),[["expense","1234",false],["income","123456",false],[null,null,true]]);
 context.rows=[["Date","Description","Amount","Type"],["2027-01-01","Shop","10","debit"],["2027-01-02","Pay","20","income"],["2027-01-02","Transfer","30","transfer"]];
 parsed=plain("cfStatementParse(rows,{date:0,title:1,amount:2,type:3},'dmy','type')");
 assert.deepEqual(parsed.map(r=>[r.type,!!r.problem]),[["expense",false],["income",false],[null,true]]);
 context.rows=[["Date","Description","Amount"],["2027-01-01","Test","-10"]];
 assert.equal(plain("cfStatementParse(rows,{date:0,title:1,amount:2},'dmy','signed')")[0].type,"expense");
 assert.equal(plain("cfStatementParse(rows,{date:0,title:1,amount:2},'dmy','signed-reverse')")[0].type,"income");
 assert.throws(()=>run("cfStatementParse(rows,{date:0,title:0,amount:2},'dmy','signed')"));
});
test("duplicate warnings are account/date/direction/amount-specific, include transfers and same-file repeated amounts",()=>{
 context.state={space:{accounts:[{id:"a",name:"Bank"},{id:"b",name:"Cash"}],transactions:[{id:"1",type:"expense",date:"2027-01-01",account:"Bank",amount:10,title:"Different merchant"},{id:"2",type:"transfer",date:"2027-01-02",account:"Cash",toAccount:"Bank",amount:50},{id:"3",type:"expense",date:"2027-01-02",account:"Cash",amount:12}]}};
 context.rows=[["Date","Description","Amount"],["2027-01-01","Shop","-10"],["2027-01-02","Transfer","50"],["2027-01-02","New","-12"],["2027-01-02","Second","-12"]];
 run("var draft={account:cfStatementAccount(state,'a')},parsed=cfStatementParse(rows,{date:0,title:1,amount:2},'dmy','signed')");
 assert.deepEqual(plain("cfStatementReview(state,draft,parsed).map(r=>r.warning)"),["Possible existing transaction or transfer","Possible existing transaction or transfer","","Same date, direction and amount in this file"]);
 run("state.space.accounts[0].archived=true");
 assert.throws(()=>run("cfStatementReview(state,draft,parsed)"));
 run("state.space.accounts[0].archived=false;state.space.accounts[0].name='Renamed'");
 assert.throws(()=>run("cfStatementReview(state,draft,parsed)"));
});
test("source hooks keep local review separate from explicit import and account manager",()=>{
 assert.match(source,/onclick="openManagedStatement\(\)">Upload statement/);
 assert.match(source,/await lifeConfirm\("Import "\+rows.length/);
 assert.match(source,/cfPersistTransactionState\(state\)/);
 assert.match(source,/function cfCloseModal\(\)\{debtScheduleReview=null;cfStatementDraft\?\.readAbort\?\.abort\(\);cfStatementDraft=null/);
});

test("statement category selections are optional, income/expense specific and revalidated against current categories",()=>{
 context.categorySpace={categories:{income:["Contract income"],expense:["Supplies"]}};
 context.categoryRow={type:"expense",problem:null};
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,null)"),true);
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Food & dining')"),true);
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Supplies')"),true);
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Salary')"),false);
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Contract income')"),false);
 run("categorySpace.categories.expense=[]");
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Supplies')"),false);
 run("categoryRow.problem='Invalid date'");
 assert.equal(run("cfStatementCategoryValid(categorySpace,categoryRow,'Food & dining')"),false);
 assert.match(source,/category:categoryChoices\[i\]/);
 assert.match(source,/A category changed. Review the refreshed categories/);
});
