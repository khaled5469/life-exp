const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const app=require('./source.cjs').readAppSource(),section=(s,e)=>app.slice(app.indexOf(s),app.indexOf(e,app.indexOf(s)));
const empty=()=>({accounts:[],transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}});
const fixture=()=>({personal:{...empty(),accounts:[{id:'cash',name:'Cash',opening:300},{id:'old',name:'Archive',opening:1000,archived:true}],debts:[{id:'phone',name:'Phone',type:'postpaid',billPastDue:80,billCurrentDue:120,billUnbilled:30,billPlan:150}]},business:{...empty(),accounts:[{id:'shop',name:'Shop',opening:200}],debts:[{id:'loan',name:'Loan',type:'instalment',original:1000,outstanding:1000,minimumPayment:100,missedPayments:2,overdueCredit:0}]}});
let raw,quota=false,answer=true,mutate=null,notices=[],review='',values={},form;
const ctx=vm.createContext({CF_STORAGE_KEY:'finance',KEY_LOGIN:'login',cfToday:()=>'2027-01-02',lifeValidDate:v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v,cfLoad:()=>JSON.parse(raw),cfSave:d=>{if(quota)return false;raw=JSON.stringify(d);return true},localStorage:{getItem:()=>raw,setItem:(k,v)=>{if(quota)throw Error("quota");raw=v}},storageGet:()=> 'true',lifeConfirm:async message=>{review=message;if(mutate)mutate();return answer},lifeToast:m=>notices.push(m),cfCloseModal(){},cfMoney:v=>'RM '+Number(v).toFixed(2),renderCashFlow(){},activeScreenId:'cashFlowScreen',cfScope:'personal',document:{getElementById:id=>id==='debtPaymentForm'?form:values[id]===undefined?null:{value:String(values[id]),dataset:{}}}});
vm.runInContext(section('/* DEBT TRACKER */','function cfToday()'),ctx);
vm.runInContext(section('function cfReadTransactionState(scope)','function cfUniqueTransaction('),ctx);
vm.runInContext(section('function cfValidateBackup(payload)','function cfDuplicateBackupFeedback('),ctx);
vm.runInContext('renderDebts=()=>{}',ctx);
const run=s=>vm.runInContext(s,ctx);
const read=()=>JSON.parse(raw);
const init=()=>{raw=JSON.stringify(fixture());quota=false;answer=true;mutate=null;notices=[];review='';values={};form={reportValidity:()=>true};ctx.form=form;ctx.cfScope='personal'};
async function pay(scope='personal',mode='cash',amount='100',alloc='80',account=scope==='personal'?'cash':'shop',date='2027-01-02'){
 const space=read()[scope],debt=space.debts[0];ctx.scope=scope;ctx.debt=debt;ctx.cfScope=scope;ctx.accounts=space.accounts.filter(a=>!a.archived).map(a=>({id:a.id,name:a.name}));values={debtPaymentMode:mode,debtPaymentAmount:amount,debtPaymentArrears:alloc,debtPaymentAccount:account,debtPaymentDate:date};
 await run('debtPaymentContext={id:String(debt.id),scope,debt:JSON.stringify(debt),accounts};saveDebtPayment({preventDefault(){},currentTarget:form})');
}
const backup=()=>{ctx.payload={format:'life-exp-finance',version:1,data:read()};return run('cfValidateBackup(payload)')};
test('postpaid linked expense is exact and reviewed; one save, same scope, unbilled unchanged',async()=>{
 init();await pay();const d=read(),p=d.personal.debts[0],t=d.personal.transactions[0];assert.equal(p.billPastDue,0);assert.equal(p.billCurrentDue,100);assert.equal(p.billUnbilled,30);assert.equal(t.amount,100);assert.equal(t.account,'Cash');assert.equal(t.date,'2027-01-02');assert.equal(t.type,'expense');assert.equal(t.debtPayment.allocated,8000);assert.equal(p.paymentRevision,t.id);assert.deepEqual(d.business,fixture().business);assert.match(review,/RM 100\.00.*\nApplied to previous unpaid: RM 80\.00.*\nRemaining outstanding: RM 100\.00.*Cash on 02\/01\/2027/s);assert.doesNotThrow(backup);
});
test('loan payments preserve explicit allocation and debt-only never creates duplicate expense',async()=>{
 init();await pay('business','cash','100.01','40.01');let d=read(),p=d.business.debts[0];assert.equal(p.outstanding,899.99);assert.equal(p.missedPayments,2);assert.equal(p.overdueCredit,40.01);assert.equal(d.business.transactions[0].amount,100.01);assert.equal(d.personal.transactions.length,0);
 await pay('business','debt','10','0');d=read();assert.equal(d.business.debts[0].outstanding,889.99);assert.equal(d.business.transactions.length,1);assert.match(d.business.debts[0].paymentRevision,/debt-rev-/);
 ctx.tx=d.business.transactions[0];ctx.space=d.business;assert.equal(run('debtPayUndoStatus(tx,space).ok'),false);assert.doesNotThrow(backup);
});
test('cancel, invalid date/account, stale review and storage quota never half-write',async()=>{
 init();const before=raw;answer=false;await pay();assert.equal(raw,before);
 answer=true;await pay('personal','cash','100','80','old');assert.equal(raw,before);await pay('personal','cash','100','80','shop');assert.equal(raw,before);await pay('personal','cash','100','80','cash','2027-01-03');assert.equal(raw,before);await pay('personal','cash','100.001','80');assert.equal(raw,before);
 quota=true;await pay();assert.equal(raw,before);quota=false;mutate=()=>{const d=read();d.business.accounts[0].opening=201;raw=JSON.stringify(d)};await pay();assert.equal(read().business.accounts[0].opening,201);assert.deepEqual(read().personal,fixture().personal);assert.match(notices.at(-1),/changed during review/);
});
test('linked chain undo rolls back latest only; explicit undo cancellation and quota preserve history',async()=>{
 init();await pay('personal','cash','100','80');await pay('personal','cash','20','0');let d=read(),[first,second]=d.personal.transactions;assert.equal(d.personal.debts[0].billCurrentDue,80);assert.doesNotThrow(backup);ctx.first=first;ctx.second=second;ctx.space=d.personal;assert.equal(run('debtPayUndoStatus(first,space).ok'),false);
 ctx.id=second.id;const before=raw;answer=false;await run('undoLinkedDebtPayment(id)');assert.equal(raw,before);answer=true;quota=true;await run('undoLinkedDebtPayment(id)');assert.equal(raw,before);quota=false;await run('undoLinkedDebtPayment(id)');d=read();assert.equal(d.personal.transactions.length,1);assert.equal(d.personal.debts[0].paymentRevision,first.id);assert.equal(d.personal.debts[0].billCurrentDue,100);assert.doesNotThrow(backup);
 ctx.id=first.id;await run('undoLinkedDebtPayment(id)');d=read();assert.equal(d.personal.transactions.length,0);assert.equal(d.personal.debts[0].billPastDue,80);assert.equal(d.personal.debts[0].billCurrentDue,120);assert.equal(d.personal.debts[0].paymentRevision,undefined);
});
test('backup rejects missing/mismatched link, amount, date, account, before/after and current revision; historical removed debt allowed',async()=>{
 init();assert.doesNotThrow(backup);await pay();const saved=raw;const alter=fn=>{raw=saved;const d=read();fn(d.personal,d.personal.transactions[0]);raw=JSON.stringify(d);assert.throws(backup,/not a valid/)};
 alter((s,t)=>delete t.debtPayment);alter((s,t)=>t.amount=99);alter((s,t)=>t.date='2027-01-01');alter((s,t)=>t.debtPayment.accountId='old');alter((s,t)=>t.debtPayment.after.current++);alter((s,t)=>s.debts[0].billCurrentDue++);alter(s=>s.transactions=[]);
 raw=saved;const d=read();d.personal.accounts[0].name='New name';d.personal.transactions[0].account='New name';d.personal.accounts[0].archived=true;d.personal.debts=[];raw=JSON.stringify(d);assert.doesNotThrow(backup);ctx.tx=d.personal.transactions[0];ctx.space=d.personal;assert.equal(run('debtPayUndoStatus(tx,space).ok'),false);
});
test('potential duplicate expense is explicitly shown; cancellation or debt-only keeps original expense intact',async()=>{
 init();let d=read();d.personal.transactions.push({id:'actual',type:'expense',amount:100,date:'2027-01-02',title:'Manually recorded',account:'Cash'});raw=JSON.stringify(d);const before=raw;answer=false;
 await pay();assert.equal(raw,before);assert.match(review,/existing expense matches this date, account and amount/);
 answer=true;await pay('personal','debt');assert.equal(read().personal.transactions.length,1);assert.equal(read().personal.transactions[0].id,'actual');assert.equal(read().personal.debts[0].billCurrentDue,100);
 assert.equal(run('debtPaySen("0.001")'),null);assert.equal(run('debtPaySen("100.0000001")'),null);assert.equal(run('debtPaySen(".01")'),1);assert.equal(run('debtPaySen("90071992547409.92")'),null);
});
