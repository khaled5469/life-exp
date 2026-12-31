const {test}=require("node:test");const assert=require("node:assert/strict");const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const ctx=vm.createContext({Blob});
const app=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
vm.runInContext(app.slice(app.indexOf("function lifeValidDate(value)"),app.indexOf("function healthDiaryLoad(")),ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,"..","assets","receipt.js"),"utf8"),ctx);
const run=s=>vm.runInContext(s,ctx);
test("receipt parser prefers final total over subtotal, cash and change",()=>{
 ctx.text="DEMO MART\nTAX INVOICE\n01/01/2027 12:30\nRice 12.00\nSubtotal 22.50\nTax 1.35\nTOTAL RM 23.85\nCASH 30.00\nCHANGE 6.15";
 const p=run("receiptParseText(text)");
 assert.equal(p.merchant,"DEMO MART");assert.equal(p.amount,23.85);assert.equal(p.date,"2027-01-01");
});
test("receipt parser supports Malaysian totals and currency grouping",()=>{
 ctx.text="SAMPLE STORE\nTARIKH 31/12/2026\nSUB TOTAL RM 1,200.00\nJUMLAH BAYARAN\nRM 1,234.56";
 const p=run("receiptParseText(text)");
 assert.equal(p.merchant,"SAMPLE STORE");assert.equal(p.amount,1234.56);assert.equal(p.date,"2026-12-31");
});
test("no total or valid date leaves review fields unfilled",()=>{
 ctx.text="SAMPLE SHOP\nITEM A 5.00\n31/02/2027\nCHANGE 3.00";
 const p=run("receiptParseText(text)");assert.equal(p.amount,null);assert.equal(p.date,null);
});
test("receipt references reject missing or shared attachment IDs",()=>{
 ctx.f={personal:{transactions:[{receiptId:"receipt-demo-123"}]},business:{transactions:[]}};
 assert.equal(run("receiptReferences(f).length"),1);
 assert.throws(()=>run("receiptUnpackSet(null,f)"));
 ctx.f.business.transactions.push({receiptId:"receipt-demo-123"});
 assert.throws(()=>run("receiptReferences(f)"));
});
