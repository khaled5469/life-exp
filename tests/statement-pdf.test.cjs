const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const modulePromise=import("../assets/statement-pdf.mjs");
const token=(x,y,text,width=20)=>({str:text,width,transform:[10,0,0,10,x,y]});
const head=(credit="Credit")=>[token(36,720,"Date"),token(120,720,"Description",60),token(340,720,"Debit"),token(420,720,credit),token(500,720,"Balance")];
const row=(date,description,debit,credit,y=698)=>[token(36,y,date,60),token(120,y,description,100),...(debit?[token(340,y,debit)]:[]),...(credit?[token(420,y,credit)]:[]),token(500,y,"100.00")];
test("PDF table supports positioned split amounts, repeat headers and omitted footer count",async()=>{
 const {groupPDFText,extractPDFTable}=await modulePromise;
 const a=groupPDFText([...head(),...row("2026-12-31","Shop","12.34",""),token(36,30,"Page 1")]);
 const b=groupPDFText([...head(),...row("2027-01-01","Income","","100.00")]);
 const result=extractPDFTable([a,b]);assert.deepEqual(result.rows,[["Date","Description","Debit","Credit","Balance"],["2026-12-31","Shop","12.34","","100.00"],["2027-01-01","Income","","100.00","100.00"]]);assert.equal(result.ignored,1);assert.equal(result.headers,2);
});
test("unrecognized/partial/multi-account/ambiguous date layouts fail closed",async()=>{
 const {groupPDFText,extractPDFTable}=await modulePromise;
 const valid=groupPDFText([...head(),...row("2027-01-01","Test","1.00","")]);
 assert.throws(()=>extractPDFTable([valid,[]]),/no recognizable transaction table/);
 assert.throws(()=>extractPDFTable([groupPDFText([...head("Unknown"),...row("2027-01-01","Test","1.00","")])]),/no recognizable transaction table/);
 assert.throws(()=>extractPDFTable([groupPDFText([...head(),...row("01\/01","Test","1.00","")])]),/complete format/);
 assert.throws(()=>extractPDFTable([groupPDFText([token(36,750,"Account Number: 123456789",140),...head(),...row("2027-01-01","Test","1.00","")]),groupPDFText([token(36,750,"Account Number: 987654321",140),...head(),...row("2027-01-01","Test","1.00","")])]),/Multiple source account/);
 assert.throws(()=>groupPDFText([{...token(36,750,"rotated"),transform:[0,10,-10,0,36,750]}]),/Rotated/);
});
test("packaged PDF reader, worker, license and explicit original comparison are part of offline release",()=>{
 const sw=read("service-worker.js"),java=read("android/src/com/aesterisk/lifeexp/MainActivity.java"),build=read("android/build.sh"),finance=read("assets/finance.js"),reader=read("assets/statement-pdf.mjs");
 for(const asset of ["statement-pdf.mjs","pdf/pdf.min.mjs","pdf/pdf.worker.min.mjs","pdf/LICENSE.txt"]){assert.ok(fs.statSync(path.join(root,"assets",asset)).size>0);assert.ok(sw.includes("./assets/"+asset))}
 assert.match(build,/assets\/statement-pdf\.mjs/);assert.match(build,/assets\/pdf/);assert.match(java,/endsWith\("\.mjs"\)/);assert.match(java,/connect-src 'none'/);
 assert.match(reader,/new Worker\(new URL\("\.\/pdf\/pdf\.worker\.min\.mjs",import\.meta\.url\),\{type:"module"\}\)/);
 assert.match(reader,/getDocument\(\{data:bytes,worker/);assert.match(reader,/useWorkerFetch:false/);assert.match(reader,/port\?\.terminate/);assert.match(finance,/cfStatementPDFChecked/);assert.match(finance,/raw\.textContent=result\.text/);
});
