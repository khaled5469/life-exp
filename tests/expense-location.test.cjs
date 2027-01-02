const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),L=require("../assets/location-core.js"),src=require("./source.cjs").readAppSource();
const extract=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const c=vm.createContext({LifeLocationCore:L,debtPaymentLinked:t=>t.debtPayment!==undefined||String(t.id).startsWith("debt-pay-")});
vm.runInContext(extract("function cfValidateBackup(payload)","function cfDuplicateBackupFeedback("),c);
const fix={latitude:12.345678,longitude:-45.123456,accuracy:22,timestamp:1798880000000};
const space=()=>({transactions:[],accounts:[],budgets:[],debts:[],categories:{income:[],expense:[]}});
const row=()=>({id:"tx-sample",type:"expense",amount:12.25,title:"Synthetic",date:"2027-01-02",locationTag:{...fix}});
const backup=t=>({format:"life-exp-finance",version:1,data:{personal:{...space(),transactions:[t]},business:space()}});
const valid=t=>{c.payload=backup(t);return vm.runInContext("cfValidateBackup(payload)",c)};
test("finance backup validates embedded exact expense fixes; old rows still import",()=>{
 const tx=row();assert.deepEqual(valid(tx).personal.transactions[0].locationTag,fix);
 delete tx.locationTag;assert.equal(valid(tx).personal.transactions[0].locationTag,undefined);
 for(const locationTag of [null,{...fix,latitude:91},{...fix,accuracy:0},{...fix,longitude:1.1234567},{...fix,accuracy:1.5},{...fix,timestamp:253402300800000},{...fix,provider:"private"}])assert.throws(()=>valid({...row(),locationTag}),/not a valid/);
 assert.throws(()=>valid({...row(),type:"income"}),/not a valid/);assert.throws(()=>valid({...row(),id:"debt-pay-test"}),/not a valid/);
});
test("sensitive export detector checks both spaces; malformed raw recovery warns",()=>{
 c.payload=backup(row());assert.equal(vm.runInContext("cfHasLocationTags(payload.data)",c),true);
 c.payload.data.business.transactions=c.payload.data.personal.transactions;c.payload.data.personal.transactions=[];
 assert.equal(vm.runInContext("cfHasLocationTags(payload.data)",c),true);
 c.payload.data.business.transactions=[];assert.equal(vm.runInContext("cfHasLocationTags(payload.data)",c),false);
 assert.equal(vm.runInContext("cfRawHasLocationTags('invalid')",c),true);assert.equal(vm.runInContext("cfRawHasLocationTags(null)",c),false);
});
