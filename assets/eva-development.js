/* Private, manually mediated development feedback. No app records, model or network. */
const EVA_DEV_PROTOCOL="life-exp-developer-feedback/1";
const EVA_DEV_CAPABILITIES=Object.freeze(["local-finance","local-health","local-calendar","local-backup","local-briefing"]);
const EVA_DEV_CHECKS=Object.freeze(["ledger-arithmetic-fixture","task-grouping-fixture"]);
const EVA_DEV_REVIEW_LABELS=Object.freeze({
 "review-ledger-arithmetic":"Synthetic ledger arithmetic merits developer review.",
 "review-task-grouping":"Synthetic task grouping merits developer review.",
 "no-specific-finding":"No specific finding from this report."
});
const EVA_DEV_LIMIT=8192;
function evaDevBuild(){
 const text=document.getElementById("evaDevBuild")?.textContent||"";
 return /^Build Number · (A1\d{17,22})$/.exec(text.trim())?.[1]||null;
}
function evaDevExact(v,keys){
 return !!v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
function evaDevEnumList(a,choices){
 return Array.isArray(a)&&a.length<=choices.length&&a.every(v=>typeof v==="string"&&choices.includes(v))&&new Set(a).size===a.length;
}
function evaDevValidReport(v){
 return evaDevExact(v,["protocol","kind","appBuild","capabilities","checks"])&&v.protocol===EVA_DEV_PROTOCOL&&v.kind==="developer-report"&&typeof v.appBuild==="string"&&/^A1\d{17,22}$/.test(v.appBuild)&&
  evaDevEnumList(v.capabilities,EVA_DEV_CAPABILITIES)&&v.capabilities.length===EVA_DEV_CAPABILITIES.length&&
  Array.isArray(v.checks)&&v.checks.length===EVA_DEV_CHECKS.length&&v.checks.every(c=>evaDevExact(c,["id","outcome"])&&["pass","fail","not-run"].includes(c.outcome))&&evaDevEnumList(v.checks.map(c=>c.id),EVA_DEV_CHECKS);
}
function evaDevFixtureResult(check){
 try{return check()?"pass":"fail"}catch{return "fail"}
}
function evaDevCreateReport(build){
 // Tests use constant fabricated values and explicit dates; never call storage loaders.
 const day="2027-01-01",checks=[
  {id:EVA_DEV_CHECKS[0],outcome:evaDevFixtureResult(()=>{
   const ledger=cfLedgerSnapshot({accounts:[{name:"fixture-a",opening:100},{name:"fixture-b",opening:40}],transactions:[{type:"expense",amount:10,date:day,account:"fixture-a"},{type:"transfer",amount:20,date:day,account:"fixture-a",toAccount:"fixture-b"}]},day);
   return ledger.netSen===13000n&&ledger.monthly.netSen===-1000n;
  })},
  {id:EVA_DEV_CHECKS[1],outcome:evaDevFixtureResult(()=>{
   const groups=evaTaskGroups([{id:"fixture-a",title:"Synthetic A",date:day,priority:"High",completedAt:null},{id:"fixture-b",title:"Synthetic B",date:"2026-12-31",priority:"Normal",completedAt:null},{id:"fixture-c",title:"Synthetic C",date:day,priority:"Low",completedAt:day}],day,"2027-01-07");
   return groups.today.length===1&&groups.overdue.length===1&&groups.done.length===1;
  })}
 ];
 const report={protocol:EVA_DEV_PROTOCOL,kind:"developer-report",appBuild:build,capabilities:[...EVA_DEV_CAPABILITIES],checks};
 if(!evaDevValidReport(report))throw Error("Invalid report");
 return report;
}
function evaDevReviewResponse(text,build){
 if(typeof text!=="string"||new TextEncoder().encode(text).length>EVA_DEV_LIMIT)throw Error("Invalid file");
 const v=JSON.parse(text);
 // Canonical compact JSON prevents ambiguous duplicate fields or trailing content.
 if(JSON.stringify(v)!==text||!evaDevExact(v,["protocol","kind","targetBuild","reviewCodes"])||v.protocol!==EVA_DEV_PROTOCOL||v.kind!=="developer-response"||
  !build||v.targetBuild!==build||!evaDevEnumList(v.reviewCodes,Object.keys(EVA_DEV_REVIEW_LABELS))||!v.reviewCodes.length||
  (v.reviewCodes.length>1&&v.reviewCodes.includes("no-specific-finding")))throw Error("Invalid response");
 return v.reviewCodes.map(code=>EVA_DEV_REVIEW_LABELS[code]);
}
function evaDevCanOpen(){
 return storageGet(KEY_LOGIN)==="true"&&activeScreenId==="settingsScreen";
}
async function openEvaDevReport(){
 if(!evaDevCanOpen())return;
 const build=evaDevBuild();let bytes;
 try{bytes=JSON.stringify(evaDevCreateReport(build))}catch{lifeToast("Development report unavailable.");return}
 const overlay=lifeOpenDialog("E.V.A. development report",
  '<p>Only the app build, supported features and synthetic fixture outcomes are included. No profile, saved records, device information, learning data or messages.</p>'+
  '<p class="small">Nothing is uploaded or connected to an assistant. You may share the exported file manually if you choose.</p>'+
  '<label for="evaDevPreview" class="small">Exact JSON preview (synthetic diagnostics)</label>'+
  '<textarea id="evaDevPreview" readonly rows="7" style="width:100%;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;word-break:break-all;white-space:pre-wrap;margin:8px 0 12px">'+lifeEscape(bytes)+'</textarea>'+
  '<button type="button" class="secondary full" id="evaDevReviewButton">Review response file</button>'+
  '<input type="file" id="evaDevResponseFile" accept=".json,application/json" hidden>'+
  '<p class="small">Response files are unverified, read-only feedback. They cannot change the app.</p>',
  '<div class="life-dialog-actions"><button type="button" class="secondary" id="evaDevCancel">Cancel</button><button type="button" class="primary" id="evaDevExport">Export report</button></div>');
 const fileInput=overlay.querySelector("#evaDevResponseFile");
 overlay.querySelector("#evaDevReviewButton").addEventListener("click",()=>fileInput.click());
 fileInput.addEventListener("change",async()=>{
  const file=fileInput.files?.[0];fileInput.value="";
  if(!file)return;
  let labels;
  try{if(file.size>EVA_DEV_LIMIT)throw Error("Size");labels=evaDevReviewResponse(await file.text(),build)}catch{
   if(overlay.isConnected&&evaDevCanOpen())lifeToast("Response rejected. Use compatible review-only JSON.");
   return;
  }
  if(!overlay.isConnected||!evaDevCanOpen()||evaDevBuild()!==build)return;
  lifeOpenDialog("Developer response · review only",
   '<p>Unverified feedback for this app build. No settings, data or code have been changed.</p><ul>'+labels.map(label=>'<li>'+lifeEscape(label)+'</li>').join("")+'</ul>',
   '<div class="life-dialog-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Close</button></div>');
 });
 const consent=await new Promise(resolve=>{
  lifeDialogResolver=resolve;
  overlay.querySelector("#evaDevCancel").addEventListener("click",()=>lifeCloseDialog(null));
  overlay.querySelector("#evaDevExport").addEventListener("click",event=>{if(event.isTrusted&&overlay.isConnected)lifeCloseDialog(true)});
 });
 if(consent!==true||!evaDevCanOpen()||evaDevBuild()!==build)return;
 try{
  const mode=await lifeDownloadBlob(new Blob([bytes],{type:"application/json"}),"life-exp-development-report-"+build+".json");
  lifeToast(mode==="native"?"Choose where to save the report.":"Development report exported.");
 }catch{lifeToast("Could not export development report.")}
}
