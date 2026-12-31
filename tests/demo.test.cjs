const {test}=require("node:test");const assert=require("node:assert/strict");const {createDemoSave}=require("./fixtures/demo-save.cjs");
test("demo fixture is fictional, credential-free, and deterministic for a date",()=>{
 const a=createDemoSave("2027-01-01"),b=createDemoSave("2027-01-01");
 assert.deepEqual(a,b);assert.equal(a.data.profile.name,"LIFE EXP Demo");assert.equal(a.data.profile.headline,"Fictional sample data only");
 assert.equal(a.data.account,undefined);assert.equal(a.data.login,undefined);assert.equal(a.media.avatar,null);
 assert.ok(a.data.finances.personal.transactions.length>40);
 assert.ok(a.data.health.entries.length>90);
 assert.ok(a.data.health.workouts.some(w=>w.done&&w.burnedKcal>0));
 assert.ok(a.data.finances.personal.transactions.some(t=>t.type==="transfer"));
 assert.ok(a.data.health.entries.every(e=>e.date<="2027-01-01"));
});
