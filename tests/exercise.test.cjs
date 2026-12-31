const {test}=require("node:test");const assert=require("node:assert/strict");const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,"..","assets","exercises.js"),"utf8"),ctx);
const run=s=>vm.runInContext(s,ctx);
test("offline catalogue has unique IDs and search filters",()=>{
 assert.ok(run("LIFE_EXERCISES.length")>=50);
 assert.equal(run("new Set(LIFE_EXERCISES.map(e=>e.id)).size===LIFE_EXERCISES.length"),true);
 assert.equal(run('exerciseSearch("dumbbell","Strength","Dumbbells").every(e=>e.equipment==="Dumbbells")'),true);
 assert.ok(run('exerciseSearch("walking","Cardio").length')>=2);
 assert.equal(run('exerciseSearch("nonexistent exercise").length'),0);
});
test("exercise count, numeric fields and duplicate IDs validate",()=>{
 ctx.list=[{id:"exercise-a",name:"Walking",libraryId:"walk",sets:null,reps:null,minutes:20},{id:"exercise-b",name:"Custom",libraryId:null,sets:2,reps:8,minutes:null}];
 assert.ok(run("exerciseSelectedValid(list)"));
 ctx.list[1].sets=-1;assert.ok(!run("exerciseSelectedValid(list)"));ctx.list[1].sets=2;
 ctx.list[1].id="exercise-a";assert.ok(!run("exerciseSelectedValid(list)"));
});
