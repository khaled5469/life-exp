const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=["health","wearable","watch-transfer"].map(n=>fs.readFileSync(path.join(__dirname,"../assets",n+".js"),"utf8")).join("\n");
const day="2027-01-02";
function fixture(){
 const base={source:"ute-watch",date:day,observedAt:123456};
 const diary={steps:[{...base,hour:7,steps:5150}],vitals:[{...base,metric:"heart",time:"09:00",value:87},{...base,metric:"oxygen",time:"09:00",value:97}],sleep:"damaged"};
 let login=true,available=true,link={active:true,state:"connected",name:"PRIVATE device",address:"PRIVATE MAC"},auto={enabled:true,state:"waiting",lastCompleted:1000,outcomes:{steps:"validated",heart:"validated",oxygen:"PRIVATE raw response",sleep:"incomplete"},pending:{steps:1,heart:0,oxygen:"PRIVATE"},results:{battery:"72%",firmware:"PRIVATE FIRMWARE"}},raw=JSON.stringify(diary),commands=0,writes=0;
 const localStorage={getItem(){return raw}};
 const bridge={getPersistentWatchStatus:()=>JSON.stringify(link),getAutoWatchStatus:()=>JSON.stringify(auto),getAutoWatchRecords:()=>{commands++;return null},openWatchLinkPicker:()=>commands++,enableConnectedWatchDetection:()=>commands++,disconnectWatch:()=>commands++};
 const elements={},dialogs=[];
 const ctx=vm.createContext({window:{localStorage,LifeExpAndroid:bridge},localStorage,document:{getElementById:id=>elements[id]??={textContent:"",disabled:false}},KEY_LOGIN:"login",lifeDateToday:()=>day,storageGet:k=>k==="login"?(login?"true":null):raw,storageSet:()=>writes++,lifeSaveBusy:false,lifeEscape:s=>String(s).replace(/[<>]/g,""),lifeOpenDialog:(title,body,actions)=>dialogs.push({title,body,actions}),lifeToast:()=>{},lifeConfirm:async()=>true});
 vm.runInContext(src,ctx);
 vm.runInContext("const NativeDate=Date;let testClock=new NativeDate(2027,0,2,15,0,0).getTime();Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[testClock]))}static now(){return testClock}}",ctx);
 return {ctx,elements,dialogs,get commands(){return commands},get writes(){return writes},get raw(){return raw},seed:v=>raw=JSON.stringify(v),run:v=>vm.runInContext(v,ctx),login:v=>login=v,pwa:()=>{available=false;delete ctx.window.LifeExpAndroid},link:v=>link=v,auto:v=>auto=v};
}
test("validated protocol and stored records do not infer a physical comparison, report is counts-only",()=>{
 const f=fixture(),m=f.run("watchVerificationCurrent()");
 assert.equal(m.checked,0);assert.equal(m.connection,"connected");assert.equal(m.sync,"waiting");assert.equal(m.cycle,true);
 assert.equal(m.rows.find(x=>x.id==="steps").protocol,"validated");assert.equal(m.rows.find(x=>x.id==="steps").count,1);assert.equal(m.rows.find(x=>x.id==="steps").pending,1);
 assert.equal(m.rows.find(x=>x.id==="heart").answer,"unreviewed");assert.equal(m.rows.find(x=>x.id==="sleep").count,null);
 const report=f.run("watchVerificationReport(watchVerificationCurrent())");
 assert.match(report,/Steps: Not checked · protocol validated · local verified · stored 1 · pending 1/);
 assert.match(report,/Sleep: Not checked · protocol incomplete · local damaged · stored unknown/);
 assert.doesNotMatch(report,/PRIVATE|5150|2027-01-02|123456|72%|87 bpm|97%|09:00/);
 assert.equal(f.commands,0);assert.equal(f.writes,0);
});
test("explicit outcomes persist only in session and do not change commands, saved diary or automatic status",()=>{
 const f=fixture(),prior=f.raw;
 f.run('openWatchVerification();chooseWatchVerification("steps","match");chooseWatchVerification("heart","different");chooseWatchVerification("oxygen","unavailable")');
 assert.equal(f.run("watchVerificationCurrent().checked"),3);
 assert.equal(f.elements.watchVerificationClear.disabled,false);
 f.run("openWatchVerificationReport()");
 assert.match(f.dialogs.at(-1).body,/Steps: Matches \/ works as expected/);
 assert.match(f.dialogs.at(-1).body,/Heart rate: Differs \/ did not work/);
 assert.match(f.dialogs.at(-1).body,/Blood oxygen: No comparable record \/ cannot test/);
 f.run('chooseWatchVerification("invalid","match");chooseWatchVerification("sleep","PRIVATE");chooseWatchVerification("steps","unreviewed")');
 assert.equal(f.run("watchVerificationCurrent().checked"),2);
 f.run("watchVerificationReset()");assert.equal(f.run("watchVerificationCurrent().checked"),0);
 assert.equal(f.raw,prior);assert.equal(f.writes,0);assert.equal(f.commands,0);
});
test("browser guide and signed-out state cannot record observations; unknown bridge fields are not shared",()=>{
 const f=fixture();f.pwa();f.run('openWatchVerification();chooseWatchVerification("steps","match")');
 assert.match(f.dialogs.at(-1).body,/Browser guide only/);assert.equal(f.run("watchVerificationCurrent().checked"),0);
 const x=fixture();x.login(false);x.run('openWatchVerification();openWatchVerificationReport();chooseWatchVerification("steps","match")');assert.equal(x.dialogs.length,0);assert.equal(x.run("watchVerificationCurrent().checked"),0);
 const y=fixture();y.link({active:false,state:"connected",name:"PRIVATE"});y.auto({enabled:true,state:"PRIVATE",lastCompleted:Number.MAX_SAFE_INTEGER,outcomes:{heart:"PRIVATE"},pending:{heart:-1}});
 const m=y.run("watchVerificationCurrent()");assert.equal(m.connection,"unknown");assert.equal(m.sync,"unknown");assert.equal(m.cycle,false);assert.equal(m.rows.find(x=>x.id==="heart").protocol,"not established");assert.doesNotMatch(y.run("watchVerificationReport(watchVerificationCurrent())"),/PRIVATE/);
});
test("new watch selection clears old self-reports and only existing, explicit selection command is called",()=>{
 const f=fixture();f.run('chooseWatchVerification("steps","match");keepWatchConnected()');
 assert.equal(f.run("watchVerificationCurrent().checked"),0);assert.equal(f.commands,1);
});

test("private comparison uses only selected validated local date, zero and latest samples/stages; report remains counts-only",()=>{
 const f=fixture(),old="2027-01-01",base={source:"ute-watch",observedAt:123456,date:day};
 const sport={source:"ute-watch",observedAt:123456,start:day+"T12:34:56",mode:5,spanSeconds:500,durationSeconds:450,steps:654,kcal:65,distanceMeters:1234,jumps:null,avgHr:86,minHr:71,maxHr:98};
 f.seed({steps:[{...base,hour:7,steps:5150},{...base,hour:8,steps:0},{...base,date:old,hour:1,steps:999}],vitals:[{...base,metric:"heart",time:"09:00",value:87},{...base,metric:"heart",time:"10:10",value:88},{...base,metric:"oxygen",time:"09:00",value:97}],sleep:[{...base,deep:41,light:212,rem:71,awake:16}],watchSports:[sport]});
 const prior=f.raw,m=f.run("watchVerificationComparison(watchDisplaySnapshot(),healthDiaryDay)");
 assert.equal(m.date,day);assert.equal(m.older,old);assert.equal(m.newer,"");assert.match(m.details.steps,/5,150 received steps · 2\/24 reported hours · latest reported hour 08:00: 0 steps/);
 assert.match(m.details.heart,/10:10 · 88 bpm · 2 saved readings/);assert.match(m.details.oxygen,/09:00 · 97%/);assert.match(m.details.sleep,/5h 24m reported asleep.*Deep 41 min.*Awake 16 min/);assert.match(m.details.sports,/12:34:56.*Recorded duration 7 min 30 sec.*1.23 km/);
 f.run("openWatchVerification()");assert.match(f.dialogs.at(-1).body,/Private comparison · 2027-01-02/);assert.match(f.dialogs.at(-1).body,/88 bpm/);
 f.run("openWatchVerificationReport()");assert.doesNotMatch(f.dialogs.at(-1).body,/2027-01-02|5,150|88 bpm|97%|12:34:56|1.23 km|Deep 41 min/);
 assert.equal(f.raw,prior);assert.equal(f.commands,0);assert.equal(f.writes,0);
});
test("changing comparison date clears only five date-specific observations, leaves selected Health day and report private",()=>{
 const f=fixture(),old="2027-01-01",base={source:"ute-watch",observedAt:123456,date:day};
 f.seed({steps:[{...base,hour:7,steps:0},{...base,date:old,hour:1,steps:999}],vitals:[{...base,metric:"heart",time:"09:00",value:87},{...base,metric:"heart",time:"09:00",value:88}],sleep:"damaged"});
 f.run('openWatchVerification();chooseWatchVerification("link","match");chooseWatchVerification("steps","match");chooseWatchVerification("heart","different")');
 f.run('chooseWatchVerificationDate("2026-12-30","watchVerifyOlder")');assert.equal(f.run("watchVerificationDate"),day);assert.equal(f.run("watchVerificationCurrent().checked"),3);
 f.run('chooseWatchVerificationDate("2027-01-01","watchVerifyOlder")');assert.equal(f.run("watchVerificationDate"),old);assert.equal(f.run("healthDiaryDay"),day);assert.equal(f.run("watchVerificationCurrent().checked"),1);assert.equal(f.run("watchVerificationAnswers.link"),"match");
 const body=f.dialogs.at(-1).body;assert.match(body,/999 received steps/);assert.match(body,/Saved history needs review/);assert.doesNotMatch(body,/87 bpm|88 bpm/);
 f.run('chooseWatchVerificationDate("2027-01-02","watchVerifyToday")');assert.match(f.dialogs.at(-1).body,/0 received steps/);assert.equal(f.commands,0);assert.equal(f.writes,0);
 f.run("watchVerificationReset()");assert.equal(f.run("watchVerificationDate"),null);
});

test("same-day changed comparison clears only affected observations before reporting",()=>{
 const f=fixture();
 f.run('openWatchVerification();chooseWatchVerification("link","match");chooseWatchVerification("steps","match");chooseWatchVerification("heart","different");chooseWatchVerification("oxygen","unavailable")');
 let d=JSON.parse(f.raw);d.vitals[0].value=88;d.vitals[0].observedAt=123457;f.seed(d);
 f.run("openWatchVerificationReport()");
 const report=f.dialogs.at(-1).body;
 assert.match(report,/Heart rate: Not checked/);assert.match(report,/Steps: Matches/);assert.match(report,/Blood oxygen: No comparable record/);assert.match(report,/Automatic connection: Matches/);assert.match(report,/Saved comparison changed. Recheck: Heart rate\./);
 assert.doesNotMatch(report,/2027-01-02|88 bpm|87 bpm|09:00|5150|PRIVATE/);
 assert.equal(f.run("watchVerificationCurrent().checked"),3);
 f.run("openWatchVerification()");
 assert.match(f.dialogs.at(-1).body,/88 bpm/);
 f.run('chooseWatchVerification("heart","match")');assert.equal(f.run("watchVerificationCurrent().checked"),4);assert.equal(f.run("watchVerificationNotice()"),"");
 assert.equal(f.commands,0);assert.equal(f.writes,0);
});
test("stale visible sample cannot receive a new match, unchanged values and unrelated fields do not invalidate",()=>{
 const f=fixture();f.run('openWatchVerification();chooseWatchVerification("steps","match")');
 let d=JSON.parse(f.raw);d.vitals[0].value=90;d.steps[0].observedAt=999999;d.entries=[{id:"unrelated",date:day,food:"Fixture",kcal:10}];f.seed(d);
 f.run('chooseWatchVerification("heart","match")');
 assert.equal(f.run("watchVerificationAnswers.heart"),undefined);assert.equal(f.run("watchVerificationAnswers.steps"),"match");
 assert.match(f.dialogs.at(-1).body,/90 bpm/);assert.match(f.dialogs.at(-1).body,/Saved comparison changed. Recheck: Heart rate/);
 f.run('chooseWatchVerification("heart","match")');assert.equal(f.run("watchVerificationAnswers.heart"),"match");
 d.vitals="damaged";f.seed(d);f.run("openWatchVerificationReport()");
 assert.match(f.dialogs.at(-1).body,/Heart rate: Not checked/);assert.match(f.dialogs.at(-1).body,/Steps: Matches/);
 assert.equal(f.commands,0);assert.equal(f.writes,0);
});
test("report copy rechecks observations, refreshes report instead of copying changed evidence",async()=>{
 const f=fixture();f.run('openWatchVerification();chooseWatchVerification("heart","match");openWatchVerificationReport()');
 f.elements.autoWatchDiagnosticText={value:f.run("watchVerificationReport(watchVerificationCurrent())")};
 let d=JSON.parse(f.raw);d.vitals[0].value=91;f.seed(d);let copied=0;
 f.ctx.navigator={clipboard:{writeText:async()=>copied++}};
 await f.run("copyWatchVerificationReport()");
 assert.equal(copied,0);assert.match(f.dialogs.at(-1).body,/Heart rate: Not checked/);assert.doesNotMatch(f.dialogs.at(-1).body,/91 bpm/);
 f.elements.autoWatchDiagnosticText.value=f.run("watchVerificationReport(watchVerificationCurrent())");
 await f.run("copyWatchVerificationReport()");assert.equal(copied,1);assert.equal(f.commands,0);assert.equal(f.writes,0);
});
