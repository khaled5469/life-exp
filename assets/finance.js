/* FINANCIAL PLANNER */
const PLANNER_LIMIT=10000000;
const PLANNER_HORIZONS=[7,30,60,90];
let plannerContext=null;
function plannerValidDate(v){return lifeValidDate(v)&&v>="1900-01-01"&&v<="2199-12-31"}
function plannerAmount(v,allowNegative=false){return typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=PLANNER_LIMIT&&(allowNegative||v>0)}
function plannerValid(p){
 return p&&typeof p==="object"&&!Array.isArray(p)&&plannerValidDate(p.startDate)&&PLANNER_HORIZONS.includes(p.days)&&plannerAmount(p.opening,true)&&plannerSnapshotValid(p)&&typeof p.includeDebt==="boolean"&&Array.isArray(p.items)&&p.items.length<=1000&&new Set(p.items.map(e=>String(e?.id))).size===p.items.length&&p.items.every(e=>e&&typeof e.id==="string"&&typeof e.name==="string"&&e.name.trim()&&e.name.length<=120&&["income","expense"].includes(e.type)&&plannerAmount(e.amount)&&plannerValidDate(e.date)&&["once","weekly","monthly"].includes(e.repeat)&&(e.endDate===""||(plannerValidDate(e.endDate)&&e.endDate>=e.date)));
}
// Optional source metadata is backward-compatible with manually entered or old plans.
function plannerSnapshotValid(p){
 const source=p.openingSnapshot;
 return source===undefined||!!source&&typeof source==="object"&&!Array.isArray(source)&&Object.keys(source).length===2&&plannerValidDate(source.date)&&Number.isSafeInteger(source.sen)&&Math.abs(source.sen)<=PLANNER_LIMIT*100&&p.opening===source.sen/100;
}
function plannerLedgerOpening(space,date=cfToday()){
 if(!plannerValidDate(date))return {ok:false,reason:"The local date is unavailable."};
 const ledger=cfLedgerSnapshot(space,date),limit=BigInt(PLANNER_LIMIT)*100n;
 if(!ledger.active.length)return {ok:false,reason:"No active accounts in this financial space."};
 if(ledger.invalidCount)return {ok:false,reason:"Some recorded entries could not be read. Review Cash Flow before using its balance."};
 if(ledger.netSen>limit||ledger.netSen< -limit)return {ok:false,reason:"The active balance exceeds the planner's RM 10,000,000 limit."};
 return {ok:true,date,sen:Number(ledger.netSen)};
}
function plannerSnapshotText(source,start){
 if(!source)return "Opening cash: manually entered or default (not a saved ledger snapshot).";
 return "Saved ledger snapshot · "+plannerDateText(source.date)+". Fixed amount, not updated automatically."+ (start!==source.date?" Forecast starts on "+plannerDateText(start)+", a different date; review items and cash between those dates.":"");
}
function plannerLedgerText(source){
 return source.ok?"Current recorded active balance · "+plannerDateText(source.date)+": "+cfSenMoney(BigInt(source.sen))+". Manual ledger, not a bank balance. Archived, unassigned and future entries excluded.": "Active balance unavailable for copying. "+source.reason;
}
function plannerRead(space){return plannerValid(space.planner)?structuredClone(space.planner):{startDate:cfToday(),days:30,opening:0,includeDebt:true,items:[]}}
// A default plan is safe only when no saved plan exists. Unreadable data
// must not turn into an apparent zero balance or replace a saved plan.
function plannerReadState(scope){
 const data=cfLoad(),space=data[scope];
 if(!cfReadSnapshots.has(data)||!space)return {ok:false,reason:"Finance records unavailable. Your existing records were not changed."};
 if(Object.hasOwn(space,"planner")&&!plannerValid(space.planner))return {ok:false,reason:"Saved forecast could not be read. Its data was preserved. Restore a known-good backup if needed."};
 return {ok:true,data,space,plan:plannerRead(space),exists:Object.hasOwn(space,"planner")};
}
function plannerContextStart(kind){
 try{
  const account=localStorage.getItem(KEY_ACCOUNT);
  if(!account||localStorage.getItem(KEY_LOGIN)!=="true"||activeScreenId!=="plannerScreen"||!lifeFeatureEnabled("planner")||!["personal","business"].includes(cfScope))return null;
  return {kind,scope:cfScope,account};
 }catch(error){return null}
}
function plannerContextCurrent(context){
 const fresh=plannerContextStart(context?.kind);
 return !!context&&!!fresh&&fresh.scope===context.scope&&fresh.account===context.account;
}
function plannerFormCurrent(context,formId){
 return plannerContext===context&&plannerContextCurrent(context)&&!!context.form&&document.getElementById(formId)===context.form;
}
function plannerReviewStale(){lifeToast("Forecast review changed. Nothing was changed. Close and reopen the current forecast.");return false}
function plannerSettingsFingerprint(state){
 if(!state.exists)return null;
 const {items,...settings}=state.plan;return JSON.stringify(settings);
}
function plannerPlusDays(date,days){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function plannerDateText(date){return date.split("-").reverse().join("/")}
function plannerOccurrences(item,start,end){
 if(item.date>end)return [];
 const stop=item.endDate&&item.endDate<end?item.endDate:end;
 if(stop<start)return [];
 if(item.repeat==="once")return item.date>=start&&item.date<=stop?[item.date]:[];
 const out=[];
 if(item.repeat==="weekly"){
  const diff=(Date.parse(start+"T12:00:00Z")-Date.parse(item.date+"T12:00:00Z"))/86400000;
  let next=plannerPlusDays(item.date,Math.max(0,Math.ceil(diff/7))*7);
  while(next<=stop){out.push(next);next=plannerPlusDays(next,7)}
  return out;
 }
 const [y,m,d]=item.date.split("-").map(Number),[sy,sm]=start.split("-").map(Number);
 let index=Math.max(y*12+m-1,sy*12+sm-1);
 for(let n=0;n<5;n++,index++){
  const yy=Math.floor(index/12),mm=index%12+1,last=new Date(Date.UTC(yy,mm,0)).getUTCDate();
  const next=String(yy).padStart(4,"0")+"-"+String(mm).padStart(2,"0")+"-"+String(Math.min(d,last)).padStart(2,"0");
  if(next>stop)break;if(next>=start&&next>=item.date)out.push(next);
 }
 return out;
}
function plannerForecast(space,plan=plannerRead(space)){
 const start=plan.startDate,end=plannerPlusDays(start,plan.days-1),rows=[];
 const cents=v=>Math.round(v*100);
 for(const item of plan.items){
  for(const date of plannerOccurrences(item,start,end))rows.push({date,name:item.name,type:item.type,cents:cents(item.amount),source:"planned",id:item.id});
 }
 if(plan.includeDebt){
  for(const d of space.debts||[]){
   if(!plannerValidDate(d.dueDate)||d.dueDate<start||d.dueDate>end||debtOutstandingAmount(d)<=0)continue;
   const amount=debtIsBill(d)?debtAmount(d.billCurrentDue):Math.min(debtOutstandingAmount(d),debtAmount(d.minimumPayment));
   if(amount>0)rows.push({date:d.dueDate,name:d.name,type:"expense",cents:cents(amount),source:"debt",id:String(d.id)});
  }
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||(a.type===b.type?String(a.name).localeCompare(String(b.name)):a.type==="income"?-1:1));
 const opening=cents(plan.opening),groups=[];
 let balance=opening,lowest=opening,lowestDate=start,income=0,expense=0;
 for(const row of rows){
  if(!groups.length||groups.at(-1).date!==row.date)groups.push({date:row.date,rows:[],net:0,balance:0});
  const g=groups.at(-1);g.rows.push(row);
  if(row.type==="income"){g.net+=row.cents;income+=row.cents}else{g.net-=row.cents;expense+=row.cents}
 }
 for(const group of groups){balance+=group.net;group.balance=balance;if(balance<lowest){lowest=balance;lowestDate=group.date}}
 const overdue=(space.debts||[]).reduce((sum,d)=>sum+cents(debtOverdueAmount(d)),0);
 return {start,end,opening,income,expense,closing:balance,lowest,lowestDate,overdue,groups};
}
function openPlanner(){if(!lifeFeatureEnabled("planner"))return;showScreen("plannerScreen");setPlannerScope(cfScope)}
function setPlannerScope(scope){
 if(!["personal","business"].includes(scope))return;
 cfScope=scope;
 for(const [id,active] of [["plannerPersonalScope",scope==="personal"],["plannerBusinessScope",scope==="business"]]){
  const el=document.getElementById(id);el.classList.toggle("active",active);el.setAttribute("aria-pressed",String(active));
 }
 renderPlanner();
}
function renderPlanner(){
 const state=plannerReadState(cfScope);
 if(!state.ok){
  for(const id of ["plannerRange","plannerOpening","plannerIncome","plannerExpense","plannerClosing"])document.getElementById(id).textContent="—";
  const status=document.getElementById("plannerStatus");status.classList.add("planner-warning");status.textContent=state.reason;
  document.getElementById("plannerDebtNote").textContent="Forecast unavailable.";
  const source=document.getElementById("plannerOpeningSource");if(source)source.textContent="";
  document.getElementById("plannerSchedule").textContent="Unavailable";
  document.getElementById("plannerItems").textContent="Unavailable";
  return;
 }
 const {space,plan}=state,forecast=plannerForecast(space,plan),money=c=>cfMoney(c/100);
 document.getElementById("plannerRange").textContent=plannerDateText(forecast.start)+" – "+plannerDateText(forecast.end);
 document.getElementById("plannerOpening").textContent=money(forecast.opening);
 let source=document.getElementById("plannerOpeningSource");
 if(!source){source=document.createElement("p");source.id="plannerOpeningSource";source.className="small";source.style.margin="0";document.getElementById("plannerStatus").before(source)}
 source.textContent=plannerSnapshotText(plan.openingSnapshot,plan.startDate)+" "+plannerLedgerText(plannerLedgerOpening(space))+(plan.openingSnapshot?" The forecast includes planned and known due items in the chosen date range, not recorded transactions. Review any already recorded planned payments or income to avoid counting them twice.":"");
 document.getElementById("plannerIncome").textContent=money(forecast.income);
 document.getElementById("plannerExpense").textContent=money(forecast.expense);
 const closing=document.getElementById("plannerClosing");closing.textContent=money(forecast.closing);closing.classList.toggle("planner-negative",forecast.closing<0);
 const status=document.getElementById("plannerStatus");status.classList.toggle("planner-warning",forecast.lowest<0);
 status.textContent=forecast.lowest<0?"Projected shortfall: "+money(-forecast.lowest)+" on "+plannerDateText(forecast.lowestDate):"Lowest projected end-of-day balance: "+money(forecast.lowest);
 document.getElementById("plannerDebtNote").textContent=(plan.includeDebt?"Known debt due dates included.":"Known debt due dates excluded.")+" Overdue: "+money(forecast.overdue)+" (not automatically deducted).";
 const list=document.getElementById("plannerSchedule");
 list.innerHTML=forecast.groups.length?forecast.groups.map(g=>'<div class="planner-day"><div class="planner-day-header"><strong>'+plannerDateText(g.date)+'</strong><span class="'+(g.balance<0?"planner-negative":"")+'">'+money(g.balance)+'</span></div>'+g.rows.map(r=>'<div class="planner-row"><div><span>'+cfEscape(r.name)+'</span><small>'+(r.source==="debt"?"Debt · recorded due date":"Planned "+(r.type==="income"?"income":"expense"))+'</small></div><strong class="'+(r.type==="income"?"planner-positive":"planner-negative")+'">'+(r.type==="income"?"+":"−")+money(r.cents)+'</strong></div>').join("")+'</div>').join(""):cfEmpty("No planned payments or income in this period.");
 const items=document.getElementById("plannerItems");
 items.innerHTML=plan.items.length?plan.items.map(item=>'<div class="debt-item"><div class="debt-item-top"><div><div class="debt-item-title">'+cfEscape(item.name)+'</div><div class="debt-item-meta"><span>'+plannerDateText(item.date)+'</span><span>'+cfEscape(item.repeat==="once"?"One-time":item.repeat)+'</span></div></div><strong class="'+(item.type==="income"?"planner-positive":"planner-negative")+'">'+(item.type==="income"?"+":"−")+cfMoney(item.amount)+'</strong></div><div class="debt-actions"><button type="button" data-plan-id="'+cfEscape(item.id)+'" onclick="openPlannerItem(this.dataset.planId)">Edit</button><button type="button" data-plan-id="'+cfEscape(item.id)+'" onclick="deletePlannerItem(this.dataset.planId)">Delete</button></div></div>').join(""):cfEmpty("Add your salary, allowance, rent, bills or other planned payments.");
}
function plannerFormDate(id){const el=document.getElementById(id);return el.dataset.lifeDateValue??el.value}
function plannerClearDate(id){const el=document.getElementById(id);el.value="";if(el.dataset.lifeDateValue!==undefined)el.dataset.lifeDateValue=""}
function openPlannerSettings(){
 const context=plannerContextStart("settings");if(!context)return plannerReviewStale();
 const state=plannerReadState(context.scope);if(!state.ok)return lifeToast(state.reason);
 const p=state.plan,live=plannerLedgerOpening(state.space);
 plannerContext={...context,settings:plannerSettingsFingerprint(state),snapshot:p.openingSnapshot||null};
 const body='<form id="plannerSettingsForm" onsubmit="savePlannerSettings(event)"><div class="field"><label for="plannerStartDate">Forecast starts</label><input id="plannerStartDate" type="date" value="'+cfEscape(p.startDate)+'"></div><div class="field"><label for="plannerOpeningInput">Available cash at start (RM)</label><input id="plannerOpeningInput" required type="number" step="0.01" min="-10000000" max="10000000" value="'+cfEscape(p.opening)+'"><small id="plannerSnapshotStatus" class="small" role="status" style="display:block;margin:4px 0">'+cfEscape(plannerSnapshotText(p.openingSnapshot,p.startDate))+'</small><small id="plannerLiveOpening" class="small" style="display:block;margin:4px 0">'+cfEscape(plannerLedgerText(live))+'</small><button type="button" id="plannerUseLedgerOpening" class="secondary full" onclick="plannerCopyLedgerOpening()" '+(live.ok?"":"disabled")+'>Use today’s active recorded balance</button><small class="small">Copies the amount only. Forecast start date stays unchanged. Review planned income and payments, including today’s due items, against recorded transactions to avoid double counting. Save to keep the amount fixed.</small></div><div class="field"><label for="plannerHorizon">Forecast period</label><select id="plannerHorizon">'+PLANNER_HORIZONS.map(days=>'<option value="'+days+'" '+(days===p.days?"selected":"")+'>'+days+' days</option>').join("")+'</select></div><div class="field"><label for="plannerIncludeDebt">Include known debt due dates</label><select id="plannerIncludeDebt"><option value="yes" '+(p.includeDebt?"selected":"")+'>Include</option><option value="no" '+(!p.includeDebt?"selected":"")+'>Exclude</option></select><small class="small">Do not add the same debt payment again as a planned expense. Only recorded next due dates are used.</small></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal("Forecast settings",body);
 const review=plannerContext;review.form=document.getElementById("plannerSettingsForm");
 document.getElementById("plannerOpeningInput").addEventListener("input",()=>{if(plannerFormCurrent(review,"plannerSettingsForm")){review.snapshot=null;plannerRefreshOpeningStatus()}});
 document.getElementById("plannerStartDate").addEventListener("change",plannerRefreshOpeningStatus);
}
function plannerRefreshOpeningStatus(){
 const status=document.getElementById("plannerSnapshotStatus");
 if(status&&plannerContext)status.textContent=plannerSnapshotText(plannerContext.snapshot,plannerFormDate("plannerStartDate"));
}
function plannerCopyLedgerOpening(){
 if(!plannerFormCurrent(plannerContext,"plannerSettingsForm"))return plannerReviewStale();
 const state=plannerReadState(plannerContext.scope);
 const fresh=!state.ok?{ok:false,reason:state.reason}:plannerSettingsFingerprint(state)!==plannerContext.settings?{ok:false,reason:"Forecast settings changed. Reopen and review the latest settings."}:plannerLedgerOpening(state.space);
 document.getElementById("plannerLiveOpening").textContent=plannerLedgerText(fresh);
 if(!fresh.ok){lifeToast(fresh.reason);return}
 document.getElementById("plannerOpeningInput").value=(fresh.sen/100).toFixed(2);
 plannerContext.snapshot={date:fresh.date,sen:fresh.sen};plannerRefreshOpeningStatus();
}
function savePlannerSettings(event){
 event.preventDefault();if(!plannerFormCurrent(plannerContext,"plannerSettingsForm")||event.currentTarget!==plannerContext.form)return plannerReviewStale();
 if(!event.currentTarget.reportValidity())return;
 const state=plannerReadState(plannerContext.scope);if(!state.ok)return lifeToast(state.reason);
 if(plannerSettingsFingerprint(state)!==plannerContext.settings)return plannerReviewStale();
 const {data,plan:p}=state,scope=plannerContext.scope,startDate=plannerFormDate("plannerStartDate"),opening=Number(document.getElementById("plannerOpeningInput").value),days=Number(document.getElementById("plannerHorizon").value);
 Object.assign(p,{startDate,opening,days,includeDebt:document.getElementById("plannerIncludeDebt").value==="yes"});
 const snapshot=plannerContext.snapshot;
 if(snapshot&&opening===snapshot.sen/100)p.openingSnapshot={...snapshot};else delete p.openingSnapshot;
 if(!plannerValid(p)){lifeToast("Please check the date, cash amount and forecast period.");return}
 data[scope].planner=p;if(cfSave(data)){cfCloseModal();renderPlanner();lifeToast("Forecast updated")}
}
function openPlannerItem(id=null){
 const context=plannerContextStart("item");if(!context)return plannerReviewStale();
 const state=plannerReadState(context.scope);if(!state.ok)return lifeToast(state.reason);
 const p=state.plan,old=id===null?null:p.items.find(e=>e.id===String(id));
 if(id!==null&&!old)return plannerReviewStale();
 plannerContext={...context,id:old?.id??null,fingerprint:old?JSON.stringify(old):null};
 const body='<form id="plannerItemForm" onsubmit="savePlannerItem(event)"><div class="field"><label for="plannerItemName">Description</label><input id="plannerItemName" maxlength="120" required placeholder="e.g. Payday, rent or groceries" value="'+cfEscape(old?.name||"")+'"></div><div class="debt-form-grid"><div class="field"><label for="plannerItemType">Type</label><select id="plannerItemType"><option value="income" '+(old?.type==="income"?"selected":"")+'>Income</option><option value="expense" '+(old?.type!=="income"?"selected":"")+'>Expense</option></select></div><div class="field"><label for="plannerItemAmount">Amount (RM)</label><input id="plannerItemAmount" type="number" required step="0.01" min="0.01" max="10000000" value="'+cfEscape(old?.amount??"")+'" placeholder="0.00"></div><div class="field"><label for="plannerItemDate">First date</label><input id="plannerItemDate" type="date" value="'+cfEscape(old?.date||p.startDate)+'"></div><div class="field"><label for="plannerRepeat">Repeat</label><select id="plannerRepeat">'+[["once","One-time"],["weekly","Weekly"],["monthly","Monthly"]].map(([key,label])=>'<option value="'+key+'" '+((old?.repeat||"once")===key?"selected":"")+'>'+label+'</option>').join("")+'</select></div><div class="field full-width"><label for="plannerItemEnd">Stop after (optional)</label><input id="plannerItemEnd" type="date" value="'+cfEscape(old?.endDate||"")+'"><button type="button" class="secondary" onclick="plannerClearDate(\'plannerItemEnd\')">Clear date</button></div></div><p class="small">Planning only; this never creates, changes or pays a transaction.</p><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit planned item":"Add planned item",body);
 plannerContext.form=document.getElementById("plannerItemForm");
}
function savePlannerItem(event){
 event.preventDefault();if(!plannerFormCurrent(plannerContext,"plannerItemForm")||event.currentTarget!==plannerContext.form)return plannerReviewStale();
 if(!event.currentTarget.reportValidity())return;
 const {scope,id,fingerprint}=plannerContext,state=plannerReadState(scope);if(!state.ok)return lifeToast(state.reason);
 const {data,plan:p}=state;
 const name=document.getElementById("plannerItemName").value.trim(),raw=document.getElementById("plannerItemAmount").value;
 const item={...(id!==null?p.items.find(e=>e.id===id):{}),id:id??("plan-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),name,type:document.getElementById("plannerItemType").value,amount:Number(raw),date:plannerFormDate("plannerItemDate"),repeat:document.getElementById("plannerRepeat").value,endDate:plannerFormDate("plannerItemEnd")};
 if(id!==null){const index=p.items.findIndex(e=>e.id===id);if(index<0||JSON.stringify(p.items[index])!==fingerprint)return plannerReviewStale();p.items[index]=item}else p.items.push(item);
 if(!name||raw===""||!plannerValid(p)){lifeToast("Check the description, amount and dates.");return}
 data[scope].planner=p;if(cfSave(data)){cfCloseModal();renderPlanner();lifeToast("Planned item saved")}
}
async function deletePlannerItem(id){
 const context=plannerContextStart("delete");if(!context)return plannerReviewStale();
 const initial=plannerReadState(context.scope);if(!initial.ok)return lifeToast(initial.reason);
 const old=initial.plan.items.find(e=>e.id===String(id));if(!old)return plannerReviewStale();
 const fingerprint=JSON.stringify(old);
 if(!await lifeConfirm("Delete this planned item and its future occurrences? Your saved transactions are unaffected.","Delete planned item?"))return;
 if(!plannerContextCurrent(context))return plannerReviewStale();
 const fresh=plannerReadState(context.scope);if(!fresh.ok)return lifeToast(fresh.reason);
 const {data,plan:p}=fresh,current=p.items.find(e=>e.id===String(id));
 if(!current||JSON.stringify(current)!==fingerprint)return plannerReviewStale();
 p.items=p.items.filter(e=>e.id!==String(id));data[context.scope].planner=p;
 if(cfSave(data)){renderPlanner();lifeToast("Planned item deleted")}
}

/* DEBT TRACKER */
let debtEditingId=null;
let debtEditingScope=null,debtEditingSnapshot=null;
let debtPaymentContext=null,debtPaymentBusy=false;

function debtAmount(value){const n=Number(value);return Number.isFinite(n)&&n>0?Math.round(n*100)/100:0}
function debtCents(value){return Math.round(debtAmount(value)*100)}
function debtIsBill(debt){return debt.type==="postpaid"}
function debtOutstandingAmount(debt){
 return debtIsBill(debt)?(debtCents(debt.billPastDue)+debtCents(debt.billCurrentDue))/100:debtAmount(debt.outstanding);
}
function debtOverdueAmount(debt){
 const outstanding=debtOutstandingAmount(debt);
 if(debtIsBill(debt))return debt.dueDate&&debt.dueDate<cfToday()?outstanding:Math.min(outstanding,debtAmount(debt.billPastDue));
 const missed=Math.max(0,Math.floor(Number(debt.missedPayments)||0));
 return Math.min(outstanding,Math.max(0,(debtCents(debt.minimumPayment)*missed-debtCents(debt.overdueCredit))/100));
}
// Estimated subscription schedule is independent of actual provider balances.
// The first due date anchors billing; short months clamp to their last day.
function debtScheduleDate(v){
 return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>="1900-01-01"&&v<="2199-12-31"&&Number.isFinite(Date.parse(v+"T12:00:00Z"))&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v;
}
function debtScheduleValid(debt,space){
 const s=debt.billSchedule;
 if(s===undefined)return true;
 if(!debtIsBill(debt)||!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==6||s.version!==1||typeof s.enabled!=="boolean"||!debtScheduleDate(s.startDate)||!debtScheduleDate(s.firstDueDate)||s.firstDueDate<s.startDate||!(s.paidThrough===""||debtScheduleDate(s.paidThrough)&&s.paidThrough>=s.firstDueDate)||!Array.isArray(s.payments)||s.payments.length>1000)return false;
 if(new Set(s.payments.map(p=>p?.id)).size!==s.payments.length)return false;
 return s.payments.every(p=>{
  if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==4||typeof p.id!=="string"||!debtScheduleDate(p.date)||p.date<s.startDate||!Number.isSafeInteger(p.sen)||p.sen<=0)return false;
  if(p.source==="history")return /^bill-history-[a-zA-Z0-9_-]{1,90}$/.test(p.id);
  if(!debtPayToken(p.id))return false;
  if(p.source==="debt")return p.id.startsWith("debt-rev-");
  if(p.source!=="cash"||!p.id.startsWith("debt-pay-"))return false;
  if(!space)return true;
  const tx=space.transactions.find(t=>t.id===p.id);
  return !!tx&&debtPayLinkValid(tx,space)&&tx.debtPayment?.debtId===String(debt.id)&&tx.debtPayment.type==="postpaid"&&tx.date===p.date&&tx.debtPayment.paid>=p.sen;
 });
}
function debtScheduleDue(first,offset){
 const [y,m,d]=first.split("-").map(Number),index=y*12+m-1+offset,year=Math.floor(index/12),month=index%12+1;
 const last=new Date(Date.UTC(year,month,0)).getUTCDate();
 return String(year).padStart(4,"0")+"-"+String(month).padStart(2,"0")+"-"+String(Math.min(d,last)).padStart(2,"0");
}
function debtScheduleEstimate(debt,space,asOf=cfToday()){
 if(!debt.billSchedule?.enabled)return null;
 if(!debtScheduleValid(debt,space)||!debtScheduleDate(asOf))return {ok:false,reason:"Subscription dates or payment history need review."};
 const plan=debtPaySen(debt.billPlan);if(plan===null||plan<=0)return {ok:false,reason:"Enter a positive monthly plan amount."};
 const s=debt.billSchedule;
 if(s.startDate>asOf||s.paidThrough>asOf)return {ok:false,reason:"Subscription start or paid-through date is later than today."};
 let count=0,nextDue=s.firstDueDate;
 for(let i=0;i<=3600;i++){
  const due=debtScheduleDue(s.firstDueDate,i);nextDue=due;if(due>=asOf)break;
  if(!s.paidThrough||due>s.paidThrough)count++;
 }
 const received=s.payments.filter(p=>p.date<=asOf&&(!s.paidThrough||p.date>s.paidThrough)).reduce((sum,p)=>sum+BigInt(p.sen),0n),expected=BigInt(plan)*BigInt(count),unpaid=expected>received?expected-received:0n;
 return {ok:true,count,expected,received,unpaid,missed:Number((unpaid+BigInt(plan)-1n)/BigInt(plan)),nextDue,asOf};
}
function debtScheduleText(debt,space){
 const s=debt.billSchedule,estimate=debtScheduleEstimate(debt,space);
 if(!s)return "";
 if(!s.enabled)return '<p class="small" style="margin:0">Subscription tracker paused · saved payment history retained; new payments are not counted until enabled.</p>';
 if(!estimate?.ok)return '<p class="small" style="margin:0">'+cfEscape(estimate?.reason||"Review subscription schedule.")+'</p>';
 return '<div class="debt-bill-breakdown"><div><span>Estimated plan overdue</span><strong class="'+(estimate.unpaid>0n?"cf-negative":"")+'">'+cfSenMoney(estimate.unpaid)+'</strong></div><div><span>Cycles with unpaid estimate</span><strong>'+estimate.missed+'</strong></div><div><span>Subscription start</span><strong>'+cfEscape(plannerDateText(s.startDate))+'</strong></div><div><span>Next scheduled due</span><strong>'+cfEscape(plannerDateText(estimate.nextDue))+'</strong></div></div><p class="small" style="margin:0">Based on today’s plan price and recorded payments; due today is not overdue. This estimate is separate from provider balances and Cash Flow.</p>';
}
function debtScheduleDateField(id,label,value){
 return '<div class="field full-width"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="date" value="'+cfEscape(value||"")+'"></div>';
}
function debtScheduleClearDate(id){
 const el=document.getElementById(id);if(el){el.value="";if(el.dataset.lifeDateValue!==undefined)el.dataset.lifeDateValue="";el.dispatchEvent(new Event("change",{bubbles:true}))}
}
function debtScheduleForm(s){
 return '<div class="field full-width"><label style="display:flex;align-items:center;gap:8px"><input style="width:auto" id="debtScheduleEnabled" type="checkbox" '+(s?.enabled?"checked":"")+'> Track monthly subscription payments</label><small class="small">Optional automatic estimate of missed plan payments, not a new billed balance.</small></div><div id="debtScheduleFields" class="debt-form-grid full-width">'+
 debtScheduleDateField("debtScheduleStart","Actual subscription start",s?.startDate)+debtScheduleDateField("debtScheduleFirstDue","First payment due date",s?.firstDueDate)+debtScheduleDateField("debtSchedulePaidThrough","Already paid through (optional)",s?.paidThrough)+
 '<div class="field full-width"><button type="button" class="secondary" onclick="debtScheduleClearDate(\'debtSchedulePaidThrough\')">Clear paid-through date</button><small class="small">Use the last covered due date if earlier bills were already settled. Older unrecorded payments otherwise look unpaid. Monthly due dates repeat from the first due date, clamped in shorter months.</small></div></div>';
}
function debtScheduleFromForm(debt,old){
 const enabled=document.getElementById("debtScheduleEnabled")?.checked===true,previous=old?.billSchedule;
 if(!enabled)return previous?{...previous,enabled:false}:undefined;
 const schedule={version:1,enabled:true,startDate:debtFormDate("debtScheduleStart"),firstDueDate:debtFormDate("debtScheduleFirstDue"),paidThrough:debtFormDate("debtSchedulePaidThrough"),payments:previous?.payments||[]};
 if(!debtScheduleValid({...debt,billSchedule:schedule})||schedule.startDate>cfToday()||schedule.paidThrough>cfToday()||debtPaySen(debt.billPlan)===null)throw Error("Enter the actual start, first due date and positive monthly plan; keep existing payment dates within the subscription.");
 return schedule;
}
let debtScheduleReview=null;
function openDebtScheduleHistory(id){
 let review,debt;
 try{review=debtPayRead(cfScope);debt=review.space.debts.find(d=>String(d.id)===String(id))}catch(error){}
 if(!debt?.billSchedule||!debtScheduleValid(debt,review.space))return lifeToast("Review the subscription schedule first.");
 const s=debt.billSchedule,items=s.payments.slice().sort((a,b)=>b.date.localeCompare(a.date));
 debtScheduleReview={id:String(id),scope:cfScope,snapshot:JSON.stringify(debt)};
 const estimate=debtScheduleEstimate(debt,review.space);
 const history=items.length?items.map(p=>'<div class="cashflow-item"><div class="cashflow-item-copy"><strong>'+cfSenMoney(BigInt(p.sen))+'</strong><small class="small">'+cfEscape(plannerDateText(p.date))+' · '+(p.source==="cash"?"Linked expense":p.source==="debt"?"Debt only":"Tracker only")+(s.paidThrough&&p.date<=s.paidThrough?" · covered by paid-through baseline":"")+'</small></div>'+(p.source!=="cash"?'<button type="button" class="secondary" data-payment-id="'+cfEscape(p.id)+'" onclick="deleteDebtSchedulePayment(this.dataset.paymentId)">Remove</button>':"")+'</div>').join(""):cfEmpty("No plan payments recorded yet.");
 const form=s.enabled?'<form id="debtScheduleHistoryForm" onsubmit="recordDebtScheduleHistory(event)"><p class="small">Log an actual payment already accounted for outside this tracker. This does not change your provider balance or create a Cash Flow expense.</p>'+debtNumberField("debtScheduleHistoryAmount","Amount toward monthly plan (RM)","",true,0.01)+debtScheduleDateField("debtScheduleHistoryDate","Actual payment date",cfToday())+'<button type="submit" class="save-button full">Review payment</button></form>':'<p class="small">Enable the tracker to record additional plan payments.</p>';
 cfShowModal("Subscription payments",'<div id="debtScheduleHistoryView"><p class="small"><strong>'+cfEscape(debt.name)+'</strong></p>'+(estimate?.ok?'<p class="small">Expected before today: '+cfSenMoney(estimate.expected)+' · Recorded: '+cfSenMoney(estimate.received)+' · Estimated overdue: '+cfSenMoney(estimate.unpaid)+'</p>':"")+'<div class="cashflow-panel">'+history+'</div>'+form+'<button type="button" class="secondary full" onclick="cfCloseModal()">Close</button></div>');
}
function debtScheduleReviewState(context){
 if(!context||debtScheduleReview!==context||cfScope!==context.scope||storageGet(KEY_LOGIN)!=="true"||!document.getElementById("debtScheduleHistoryView")?.isConnected)return null;
 const review=debtPayRead(context.scope),debt=review.space.debts.find(d=>String(d.id)===context.id);
 if(!debt||JSON.stringify(debt)!==context.snapshot||!debtScheduleValid(debt,review.space))return null;
 return {review,debt};
}
async function recordDebtScheduleHistory(event){
 event.preventDefault();const form=event.currentTarget,context=debtScheduleReview;
 if(debtPaymentBusy||!form.reportValidity())return;
 debtPaymentBusy=true;
 try{
  const state=debtScheduleReviewState(context);if(!state)return lifeToast("Subscription changed. Reopen the history.");
  const {review,debt}=state,s=debt.billSchedule,sen=debtPaySen(debtFormValue("debtScheduleHistoryAmount")),date=debtFormDate("debtScheduleHistoryDate");
  if(!s.enabled||sen===null||!debtScheduleDate(date)||date<s.startDate||date>cfToday()||s.payments.length>=1000)return lifeToast("Enter a valid actual payment within the subscription, or review its history.");
  const similar=s.payments.some(p=>p.date===date&&p.sen===sen);
  if(!await lifeConfirm("Record "+cfSenMoney(BigInt(sen))+" toward "+debt.name+" on "+plannerDateText(date)+"?"+(similar?" A matching planned payment is already recorded; confirm only if different.":"")+(s.paidThrough&&date<=s.paidThrough?" This date is already covered by the paid-through baseline, so it will not reduce the estimate again.":"")+" No provider balance or Cash Flow expense will change.","Record plan payment?"))return;
  if(document.getElementById("debtScheduleHistoryForm")!==form||!debtScheduleReviewState(context)||date>cfToday())return lifeToast("Review changed. Nothing saved.");
  const id="bill-history-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2));
  s.payments.push({id,date,sen,source:"history"});if(!debtScheduleValid(debt,review.space))return lifeToast("Payment history could not be validated.");
  if(debtPayWrite(review,review.data)){renderDebts();openDebtScheduleHistory(context.id);lifeToast("Subscription payment recorded.")}
 }catch(error){lifeToast("Could not record plan payment. Nothing confirmed.")}
 finally{debtPaymentBusy=false}
}
async function deleteDebtSchedulePayment(id){
 const context=debtScheduleReview;if(debtPaymentBusy)return;debtPaymentBusy=true;
 try{
  const state=debtScheduleReviewState(context);if(!state)return lifeToast("Subscription changed. Reopen the history.");
  const {review,debt}=state,s=debt.billSchedule,p=s.payments.find(x=>x.id===id);
  if(!p||p.source==="cash")return lifeToast("Linked Cash Flow payments must be corrected in their original transaction.");
  if(!await lifeConfirm("Remove the "+cfSenMoney(BigInt(p.sen))+" tracker payment dated "+plannerDateText(p.date)+"? This only changes the estimated plan coverage, not your actual billed or cash balances.","Remove tracker payment?"))return;
  if(!debtScheduleReviewState(context)||!document.getElementById("cfModal"))return lifeToast("Review changed. Nothing removed.");
  s.payments=s.payments.filter(x=>x.id!==id);
  if(debtPayWrite(review,review.data)){renderDebts();openDebtScheduleHistory(context.id);lifeToast("Tracker payment removed.")}
 }catch(error){lifeToast("Could not remove plan payment. Nothing confirmed.")}
 finally{debtPaymentBusy=false}
}
// Linked payments use bounded integer sen and immutable before/after balance states.
function debtPayId(prefix){return prefix+"-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2))}
function debtPayToken(value){return typeof value==="string"&&/^debt-(?:pay|rev)-[a-zA-Z0-9_-]{1,90}$/.test(value)}
function debtPaySen(raw,allowZero=false){
 if(!["string","number"].includes(typeof raw))return null;
 const value=String(raw).trim();
 if(value.length>22||!/^(?:[0-9]+(?:[.][0-9]{0,2})?|[.][0-9]{1,2})$/.test(value))return null;
 const [whole,fraction=""]=value.split("."),exact=BigInt(whole||"0")*100n+BigInt(fraction.padEnd(2,"0"));
 if(exact>BigInt(Number.MAX_SAFE_INTEGER)||(!allowZero&&exact===0n))return null;
 const sen=Number(exact);return Number(value)===sen/100?sen:null;
}
function debtPayState(debt){
 if(debtIsBill(debt)){
  const past=debtPaySen(debt.billPastDue,true),current=debtPaySen(debt.billCurrentDue,true);
  if(past===null||current===null||!Number.isSafeInteger(past+current))return null;
  return {past,current};
 }
 const outstanding=debtPaySen(debt.outstanding,true),minimum=debtPaySen(debt.minimumPayment??0,true),missed=Number(debt.missedPayments??0),credit=debtPaySen(debt.overdueCredit??0,true);
 if(outstanding===null||minimum===null||credit===null||!Number.isSafeInteger(missed)||missed<0||!Number.isSafeInteger(minimum*missed)||credit>minimum*missed)return null;
 return {outstanding,minimum,missed,credit};
}
function debtPayStateValid(type,state){
 if(!state||typeof state!=="object"||Array.isArray(state))return false;
 const valid=v=>Number.isSafeInteger(v)&&v>=0&&debtPaySen(v/100,true)===v;
 if(type==="postpaid")return Object.keys(state).length===2&&valid(state.past)&&valid(state.current)&&valid(state.past+state.current);
 return type==="instalment"&&Object.keys(state).length===4&&valid(state.outstanding)&&valid(state.minimum)&&Number.isSafeInteger(state.missed)&&state.missed>=0&&valid(state.credit)&&valid(state.minimum*state.missed)&&state.credit<=state.minimum*state.missed;
}
function debtPayTotals(type,state){return type==="postpaid"?{total:state.past+state.current,arrears:state.past}:{total:state.outstanding,arrears:Math.min(state.outstanding,state.minimum*state.missed-state.credit)}}
function debtPayNext(type,before,paid,allocated){
 if(!debtPayStateValid(type,before)||!Number.isSafeInteger(paid)||!Number.isSafeInteger(allocated))return null;
 const {total,arrears}=debtPayTotals(type,before);
 if(paid<=0||paid>total||allocated<0||allocated>paid||allocated>arrears||paid-allocated>total-arrears)return null;
 if(type==="postpaid"){const after={past:arrears-allocated,current:total-arrears-(paid-allocated)};return debtPayStateValid(type,after)?after:null}
 const after={...before,outstanding:total-paid};
 if(allocated>0||!after.outstanding){
  const remaining=Math.min(after.outstanding,arrears-allocated);
  after.missed=after.minimum>0?Math.ceil(remaining/after.minimum):0;after.credit=after.minimum>0?after.missed*after.minimum-remaining:0;
 }
 return debtPayStateValid(type,after)?after:null;
}
function debtPayStateSame(a,b){return !!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k])}
function debtPayApply(debt,type,state,revision){
 if(type==="postpaid"){debt.billPastDue=state.past/100;debt.billCurrentDue=state.current/100;debt.outstanding=(state.past+state.current)/100}
 else{debt.outstanding=state.outstanding/100;debt.missedPayments=state.missed;debt.overdueCredit=state.credit/100}
 if(revision)debt.paymentRevision=revision;else delete debt.paymentRevision;
}
function debtPaymentLinked(t){return t?.debtPayment!==undefined||typeof t?.id==="string"&&t.id.startsWith("debt-pay-")}
function debtPayAccount(space,id){
 const a=space.accounts.find(a=>String(a.id)===String(id));
 return a&&typeof a.name==="string"&&a.name.length>0&&space.accounts.filter(x=>x.name===a.name).length===1&&space.accounts.filter(x=>String(x.id)===String(id)).length===1?a:null;
}
function debtPayLinkValid(t,space){
 if(!debtPaymentLinked(t))return true;
 const p=t.debtPayment,a=p&&debtPayAccount(space,p.accountId);
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==11||p.version!==1||typeof p.debtId!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(p.debtId)||typeof p.debtName!=="string"||!p.debtName||p.debtName.length>80||typeof p.accountId!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(p.accountId)||!a||t.account!==a.name||t.type!=="expense"||t.recurring===true||t.receiptId!=null||!debtPayToken(t.id)||!t.id.startsWith("debt-pay-")||p.date!==t.date||!lifeValidDate(t.date)||debtPaySen(t.amount)!==p.paid||!(p.previousRevision===null||debtPayToken(p.previousRevision))||p.previousRevision===t.id)return false;
 if(p.previousRevision?.startsWith("debt-pay-")){
  const prior=space.transactions.find(x=>x.id===p.previousRevision)?.debtPayment;
  if(!prior||prior.debtId!==p.debtId||prior.type!==p.type||!debtPayStateSame(prior.after,p.before))return false;
 }
 return debtPayStateValid(p.type,p.before)&&debtPayStateValid(p.type,p.after)&&debtPayStateSame(debtPayNext(p.type,p.before,p.paid,p.allocated),p.after);
}
function debtPayRevisionValid(debt,space){
 if(debt.paymentRevision===undefined)return true;
 if(!debtPayToken(debt.paymentRevision))return false;
 if(!debt.paymentRevision.startsWith("debt-pay-"))return true;
 const tx=space.transactions.find(t=>t.id===debt.paymentRevision),p=tx?.debtPayment;
 return debtPayLinkValid(tx,space)&&!!p&&p.debtId===String(debt.id)&&p.type===(debtIsBill(debt)?"postpaid":"instalment")&&debtPayStateSame(debtPayState(debt),p.after)&&!space.transactions.some(t=>t.debtPayment?.previousRevision===tx.id);
}
function debtPayRead(scope){
 const review=cfReadTransactionState(scope);
 if(!Object.hasOwn(review.space,"debts"))review.space.debts=[];
 if(!Array.isArray(review.space.debts)||review.space.debts.some(d=>!d||typeof d!=="object"||Array.isArray(d)))throw Error("Unreadable debt records.");
 if(new Set(review.space.debts.map(d=>String(d.id))).size!==review.space.debts.length)throw Error("Ambiguous debt records.");
 return review;
}
function debtPayWrite(review,data){
 const result=cfPersistTransactionState({...review,data});
 if(result==="saved")return true;
 lifeToast(result==="conflict"?"Finance records changed during review. Reopen and check them again.":result==="failed"?"Could not save your finance records. Device storage may be full.":"Finance save could not be confirmed. Refresh and check your records before retrying.");
 return false;
}
function openDebtScreen(){if(!lifeFeatureEnabled("debt"))return;showScreen("debtScreen");setDebtScope(cfScope)}
function setDebtScope(scope){
 if(!["personal","business"].includes(scope))return;
 cfScope=scope;
 const personal=scope==="personal",personalButton=document.getElementById("debtPersonalScope"),businessButton=document.getElementById("debtBusinessScope");
 personalButton.classList.toggle("active",personal);businessButton.classList.toggle("active",!personal);
 personalButton.setAttribute("aria-pressed",String(personal));businessButton.setAttribute("aria-pressed",String(!personal));
 renderDebts();
}
function renderDebts(){
 const space=cfSpace(),debts=space.debts||[], active=debts.filter(d=>debtOutstandingAmount(d)>0),total=active.reduce((sum,d)=>sum+debtCents(debtOutstandingAmount(d)),0)/100;
 const overdue=active.filter(d=>debtOverdueAmount(d)>0),overdueTotal=overdue.reduce((sum,d)=>sum+debtCents(debtOverdueAmount(d)),0)/100;
 const unbilled=debts.reduce((sum,d)=>sum+(debtIsBill(d)?debtCents(d.billUnbilled):0),0)/100;
 document.getElementById("debtTotalOutstanding").textContent=cfMoney(total);
 document.getElementById("debtCount").textContent=active.length+" active "+(active.length===1?"debt":"debts")+(unbilled>0?" · "+cfMoney(unbilled)+" unbilled (not included)":"");
 document.getElementById("debtTotalOverdue").textContent=cfMoney(overdueTotal);
 const estimates=debts.map(d=>debtScheduleEstimate(d,space)).filter(x=>x?.ok&&x.unpaid>0n);
 document.getElementById("debtOverdueCount").textContent=overdue.length+" billed overdue "+(overdue.length===1?"debt":"debts")+(estimates.length?" · "+estimates.length+" subscription estimate(s) shown separately":"");
 document.getElementById("debtList").innerHTML=debts.length?debts.slice().sort((a,b)=>(a.dueDate||"9999").localeCompare(b.dueDate||"9999")).map(d=>{
  const bill=debtIsBill(d),outstanding=debtOutstandingAmount(d),overdueAmount=debtOverdueAmount(d);
  const overdueLabel=overdueAmount>0?'<span class="debt-overdue-label">Overdue '+cfMoney(overdueAmount)+'</span>':'';
  const due=d.dueDate?"Due "+cfEscape(d.dueDate.split("-").reverse().join("/")):"No due date set";
  const heading='<div class="debt-item-top"><div style="min-width:0"><div class="debt-item-title">'+cfEscape(d.name)+'</div><div class="debt-item-meta"><span>'+cfEscape(d.lender||(bill?"Provider not specified":"Lender not specified"))+'</span><span>'+(bill?"Postpaid bill":"Instalment")+'</span><span>'+due+'</span>'+overdueLabel+'</div></div><div class="debt-item-balance">'+cfMoney(outstanding)+'</div></div>';
  let details;
  if(bill){
   details='<div class="debt-bill-breakdown"><div><span>Previous unpaid</span><strong>'+cfMoney(d.billPastDue)+'</strong></div><div><span>Current billed</span><strong>'+cfMoney(d.billCurrentDue)+'</strong></div><div><span>Unbilled (separate)</span><strong>'+cfMoney(d.billUnbilled)+'</strong></div><div><span>Monthly plan (estimate)</span><strong>'+cfMoney(d.billPlan)+'</strong></div></div>';
   details+=debtScheduleText(d,space);
   if(debtAmount(d.billDigital)||debtAmount(d.lateCharges))details+='<div class="debt-item-meta"><span>Included charges: '+(debtAmount(d.billDigital)?"Digital / add-ons "+cfMoney(d.billDigital):"")+(debtAmount(d.billDigital)&&debtAmount(d.lateCharges)?" · ":"")+(debtAmount(d.lateCharges)?"Late "+cfMoney(d.lateCharges):"")+'</span></div>';
  }else{
   const original=debtAmount(d.original),pct=original>0?Math.max(0,Math.min(100,(original-outstanding)/original*100)):0;
   details='<div class="debt-progress"><span style="width:'+pct+'%"></span></div><div class="debt-item-meta"><span>Original '+cfMoney(original)+'</span><span>'+Math.round(pct)+'% repaid</span>'+(debtAmount(d.minimumPayment)>0?'<span>Min. payment '+cfMoney(d.minimumPayment)+'</span>':'')+(overdueAmount>0?'<span>'+Math.max(0,Math.floor(Number(d.missedPayments)||0))+' missed payment(s)</span>':'')+(debtAmount(d.lateCharges)>0?'<span>Included late charges '+cfMoney(d.lateCharges)+'</span>':'')+'</div>';
  }
  const id=cfEscape(d.id);
  return '<div class="debt-item">'+heading+details+'<div class="debt-actions">'+(outstanding>0?'<button type="button" data-debt-id="'+id+'" onclick="recordDebtPayment(this.dataset.debtId)">Record payment</button>':'')+'<button type="button" data-debt-id="'+id+'" onclick="openDebtForm(this.dataset.debtId)">'+(bill?"Update bill":"Edit")+'</button>'+(bill&&d.billSchedule?'<button type="button" data-debt-id="'+id+'" onclick="openDebtScheduleHistory(this.dataset.debtId)">Plan payments</button>':"")+'<button type="button" data-debt-id="'+id+'" onclick="deleteDebt(this.dataset.debtId)">Delete</button></div></div>';
 }).join(""):cfEmpty("No debts added yet. Add an instalment or postpaid bill to start tracking.");
 if(typeof lifeHubRendered==="function")lifeHubRendered("debtScreen");
}

function debtNumberField(id,label,value,required=false,min=0,step="0.01"){
 return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="number" min="'+min+'" step="'+step+'" '+(required?"required":"")+' value="'+cfEscape(value??"")+'" placeholder="0.00"></div>';
}
function debtFormValue(id){return document.getElementById(id).value}
function debtFormMoney(id){return debtAmount(debtFormValue(id))}
function debtFormDate(id){const input=document.getElementById(id);return input.dataset.lifeDateValue??input.value}
function debtUpdateForm(){
 const bill=debtFormValue("debtType")==="postpaid";
 [["debtInstalmentFields",!bill],["debtBillFields",bill]].forEach(([id,show])=>{
  const group=document.getElementById(id);group.classList.toggle("hidden",!show);
  group.querySelectorAll("input,select,textarea,button").forEach(input=>input.disabled=!show);
 });
 const scheduleFields=document.getElementById("debtScheduleFields"),track=bill&&document.getElementById("debtScheduleEnabled")?.checked;
 if(scheduleFields){scheduleFields.classList.toggle("hidden",!track);scheduleFields.querySelectorAll("input,button").forEach(el=>el.disabled=!track);}
 const oldDue=debtFormDate("debtDue");
 const preview=bill?{type:"postpaid",billPastDue:debtFormMoney("debtBillPast"),billCurrentDue:debtFormMoney("debtBillCurrent"),dueDate:oldDue}:{outstanding:debtFormMoney("debtOutstanding"),minimumPayment:debtFormMoney("debtMinimum"),missedPayments:Number(debtFormValue("debtMissedPayments")),overdueCredit:debtFormMoney("debtOverdueCredit")};
 document.getElementById("debtPreviewOutstanding").textContent=cfMoney(debtOutstandingAmount(preview));
 document.getElementById("debtPreviewOverdue").textContent=cfMoney(debtOverdueAmount(preview));
 document.getElementById("debtPreviewUnbilled").textContent=bill?"Unbilled: "+cfMoney(debtFormMoney("debtBillUnbilled"))+" (not included)":"";
}
function openDebtForm(id){
 const old=(cfSpace().debts||[]).find(d=>String(d.id)===String(id));
 debtEditingId=old?String(id):null;debtEditingScope=cfScope;debtEditingSnapshot=old?JSON.stringify(old):null;
 const bill=old&&debtIsBill(old),oldOutstanding=old?debtOutstandingAmount(old):0,oldOverdue=old?debtOverdueAmount(old):0;
 const body='<form id="debtForm" onsubmit="saveDebt(event)"><div class="debt-form-grid"><div class="field full-width"><label for="debtType">Debt type</label><select id="debtType"><option value="instalment" '+(!bill?"selected":"")+'>Instalment / loan</option><option value="postpaid" '+(bill?"selected":"")+'>Postpaid / recurring bill</option></select></div><div class="field full-width"><label for="debtName">Debt name</label><input id="debtName" maxlength="80" required value="'+cfEscape(old?.name||"")+'" placeholder="e.g. Phone bill"></div><div class="field full-width"><label for="debtLender">Lender / provider</label><input id="debtLender" maxlength="80" value="'+cfEscape(old?.lender||"")+'" placeholder="Optional"></div></div>'+
 '<div id="debtInstalmentFields" class="debt-form-grid">'+
 debtNumberField("debtOriginal","Original amount (RM)",bill?oldOutstanding:(old?.original??""),true,0.01)+
 debtNumberField("debtOutstanding","Outstanding (RM)",old?oldOutstanding:"",true)+
 debtNumberField("debtMinimum","Monthly minimum (RM)",bill?old.billPlan:old?.minimumPayment)+
 debtNumberField("debtMissedPayments","Missed payments (months)",bill?0:(old?.missedPayments??0),false,0,1)+
 debtNumberField("debtOverdueCredit","Already paid toward missed payments (RM)",bill?0:(old?.overdueCredit??0))+
 debtNumberField("debtRate","Interest rate (%)",old?.interestRate)+
 '<div class="field full-width"><small class="small">Overdue = missed months × minimum, less payments already made toward them, capped at outstanding.</small></div></div>'+
 '<div id="debtBillFields" class="debt-form-grid">'+
 '<div class="field full-width"><small class="small">Enter the remaining amounts from your latest statement. If the statement total includes previous unpaid bills, subtract that part before entering the current billed amount.</small></div>'+
 debtNumberField("debtBillPlan","Monthly plan (estimate, RM)",bill?old.billPlan:old?.minimumPayment)+debtScheduleForm(bill?old.billSchedule:null)+
 debtNumberField("debtBillPast","Previous unpaid / overdue (RM)",bill?old.billPastDue:oldOverdue,true)+
 debtNumberField("debtBillCurrent","Current billed, still unpaid (RM)",bill?old.billCurrentDue:debtAmount(oldOutstanding-oldOverdue),true)+
 debtNumberField("debtBillUnbilled","Unbilled purchases / usage (RM)",bill?old.billUnbilled:0)+
 debtNumberField("debtBillDigital","Digital purchases / add-ons included (RM)",bill?old.billDigital:0)+
 '<div class="field full-width"><small class="small">When unbilled usage appears on a statement, update both amounts. Monthly plan and included charges are not added again.</small></div></div>'+
 '<div class="debt-form-grid">'+debtNumberField("debtLate","Late charges already included (RM)",old?.lateCharges??0)+
 '<div class="field"><label for="debtDue">Next due date</label><input id="debtDue" type="date" value="'+cfEscape(old?.dueDate||"")+'"></div><div class="field full-width"><small class="small">Late charges are a breakdown only; include unpaid charges in your outstanding or billed amounts.</small></div><div class="field full-width"><div class="debt-preview"><span>Outstanding <strong id="debtPreviewOutstanding"></strong></span><span>Overdue <strong id="debtPreviewOverdue"></strong></span><small id="debtPreviewUnbilled"></small></div></div><div class="field full-width"><label for="debtNote">Notes</label><textarea id="debtNote" rows="2" maxlength="500" placeholder="Optional notes">'+cfEscape(old?.note||"")+'</textarea></div></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit debt":"Add debt",body);
 const form=document.getElementById("debtForm");
 form.addEventListener("input",debtUpdateForm);form.addEventListener("change",debtUpdateForm);
 debtUpdateForm();
}
function saveDebt(event){
 event.preventDefault();
 const form=event.currentTarget;if(!form.reportValidity())return;
 if(storageGet(KEY_LOGIN)!=="true"||cfScope!==debtEditingScope||document.getElementById("debtForm")!==form)return lifeToast("Debt review is no longer active. Reopen the form.");
 const name=debtFormValue("debtName").trim();if(!name){lifeToast("Enter a debt name.");return}
 const bill=debtFormValue("debtType")==="postpaid";
 let review;try{review=debtPayRead(debtEditingScope)}catch(e){return lifeToast("Finance records could not be checked.")}
 const data=review.data,space=data[debtEditingScope],old=(space.debts||[]).find(d=>String(d.id)===String(debtEditingId));
 if(debtEditingId&&(!old||JSON.stringify(old)!==debtEditingSnapshot)){lifeToast("Debt changed. Reopen and review its balances.");return}
 const debt={...old,id:old?.id||("debt-"+Date.now()),paymentRevision:debtPayId("debt-rev"),type:bill?"postpaid":"instalment",name,lender:debtFormValue("debtLender").trim(),dueDate:debtFormDate("debtDue"),lateCharges:debtFormMoney("debtLate"),note:debtFormValue("debtNote").trim()};
 if(bill){
  Object.assign(debt,{billPlan:debtFormMoney("debtBillPlan"),billPastDue:debtFormMoney("debtBillPast"),billCurrentDue:debtFormMoney("debtBillCurrent"),billUnbilled:debtFormMoney("debtBillUnbilled"),billDigital:debtFormMoney("debtBillDigital")});
  debt.outstanding=debtOutstandingAmount(debt);
  try{const schedule=debtScheduleFromForm(debt,old);if(schedule!==undefined)debt.billSchedule=schedule;else delete debt.billSchedule;if(!debtScheduleValid(debt,space))throw Error("Subscription history could not be verified.");}catch(error){return lifeToast(error.message)}
 }else{
  if(old?.billSchedule)return lifeToast("Keep tracked subscriptions as postpaid. Create a separate instalment instead.");
  Object.assign(debt,{original:debtFormMoney("debtOriginal"),outstanding:debtFormMoney("debtOutstanding"),minimumPayment:debtFormMoney("debtMinimum"),missedPayments:Math.max(0,Math.floor(Number(debtFormValue("debtMissedPayments"))||0)),overdueCredit:debtFormMoney("debtOverdueCredit"),interestRate:debtFormMoney("debtRate")});
  if(debt.original<=0){lifeToast("Enter an original amount greater than zero.");return}
  if(debtCents(debt.overdueCredit)>debtCents(debt.minimumPayment)*debt.missedPayments){lifeToast("Paid toward missed payments cannot exceed their total.");return}
 }
 if(old)space.debts[space.debts.findIndex(d=>String(d.id)===String(old.id))]=debt;else space.debts.push(debt);
 if(debtPayWrite(review,data)){cfCloseModal();renderDebts();lifeToast(old?"Debt updated":"Debt added")}
}
function recordDebtPayment(id){
 const space=cfSpace(),debt=space.debts.find(d=>String(d.id)===String(id));if(!debt)return;
 const type=debtIsBill(debt)?"postpaid":"instalment",before=debtPayState(debt);
 if(!before)return lifeToast("Review your provider balances before recording a payment. Amounts must be valid sen.");
 const {total,arrears}=debtPayTotals(type,before);if(total<=0)return;
 const active=space.accounts.filter(a=>!a.archived&&debtPayAccount(space,a.id));
 debtPaymentContext={id:String(id),scope:cfScope,debt:JSON.stringify(debt),accounts:active.map(a=>({id:String(a.id),name:a.name}))};
 const mixed=arrears>0&&arrears<total,tracked=type==="postpaid"&&debt.billSchedule?.enabled;
 if(tracked&&!debtScheduleValid(debt,space))return lifeToast("Review the subscription payment history first.");
 const dateField=debtScheduleDateField("debtPaymentDate","Actual payment date",cfToday());
 const planField=tracked?dateField+debtNumberField("debtPaymentPlan","Amount toward plan estimate (RM)","")+ '<p class="small">Leave blank to count the full payment toward the estimate; enter only the plan portion if it includes add-ons. Enter 0 to exclude it.</p>':"";
 const options='<option value="">Choose active account</option>'+active.map(a=>'<option value="'+cfEscape(a.id)+'">'+cfEscape(a.name)+'</option>').join("");
 const body='<form id="debtPaymentForm" onsubmit="saveDebtPayment(event)"><p class="small">Remaining billed / outstanding: '+cfMoney(total/100)+'. Enter the allocation shown by your provider. The app cannot make a payment.</p><div class="debt-form-grid">'+debtNumberField("debtPaymentAmount","Payment amount (RM)","",true,0.01)+(mixed?debtNumberField("debtPaymentArrears",type==="postpaid"?"Applied to previous unpaid (RM)":"Applied to overdue (RM)","",true):"")+'</div>'+(mixed?'<p class="small">Up to '+cfMoney(arrears/100)+' can be applied to '+(type==="postpaid"?"the previous unpaid balance":"overdue")+'. Enter 0 if none was applied.</p>':'')+'<div class="field"><label for="debtPaymentMode">Record in</label><select id="debtPaymentMode"><option value="debt">Debt only (no extra expense)</option>'+(active.length?'<option value="cash">Debt + new Cash Flow expense</option>':"")+'</select><small class="small">Use Debt only if you already recorded the Cash Flow expense. Choose both only if the money really left your chosen account and is not already recorded.</small></div>'+planField+'<div id="debtPaymentCashFields" class="debt-form-grid hidden"><div class="field full-width"><label for="debtPaymentAccount">Paid from</label><select id="debtPaymentAccount">'+options+'</select></div>'+(tracked?"":dateField)+'</div><p id="debtPaymentCashNote" class="small">'+(active.length?"No money is sent.":"No active account is available for a linked expense.")+'</p><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Review</button></div></form>';
 cfShowModal("Record debt payment",body);
 document.getElementById("debtPaymentMode").addEventListener("change",debtPaymentModeChanged);
 debtPaymentModeChanged();
}
function debtPaymentModeChanged(){
 const show=debtFormValue("debtPaymentMode")==="cash",fields=document.getElementById("debtPaymentCashFields");
 fields.classList.toggle("hidden",!show);

}
async function saveDebtPayment(event){
 event.preventDefault();const context=debtPaymentContext,form=event.currentTarget;
 if(debtPaymentBusy||!context||!form.reportValidity())return;
 debtPaymentBusy=true;
 try{
  const review=debtPayRead(context.scope),space=review.space,debt=space.debts.find(d=>String(d.id)===context.id);
  if(!debt||JSON.stringify(debt)!==context.debt)return lifeToast("Debt changed. Reopen the payment and review its balances.");
  if(!debtPayRevisionValid(debt,space))return lifeToast("Current debt payment linkage needs review. No data changed.");
  const type=debtIsBill(debt)?"postpaid":"instalment",before=debtPayState(debt);
  if(!before)return lifeToast("Review your provider balances before recording a payment.");
  const {total,arrears}=debtPayTotals(type,before),paid=debtPaySen(debtFormValue("debtPaymentAmount")),allocationInput=document.getElementById("debtPaymentArrears");
  const allocated=allocationInput?debtPaySen(allocationInput.value,true):arrears===total?paid:0;
  const after=debtPayNext(type,before,paid,allocated);
  if(!after)return lifeToast("Check the payment and its allocation against the remaining balances.");
  const tracked=type==="postpaid"&&debt.billSchedule?.enabled,linked=debtFormValue("debtPaymentMode")==="cash",date=linked||tracked?debtFormDate("debtPaymentDate"):"",account=linked?debtPayAccount(space,debtFormValue("debtPaymentAccount")):null;
  if(linked&&(!account||account.archived||!context.accounts.some(a=>a.id===String(account.id)&&a.name===account.name)||!lifeValidDate(date)||date>cfToday()))return lifeToast("Choose an unchanged active account and actual payment date, no later than today.");
  let planSen=0;
  if(tracked){
   const value=debtFormValue("debtPaymentPlan").trim();planSen=value===""?paid:debtPaySen(value,true);
   if(!debtScheduleValid(debt,space)||planSen===null||planSen>paid||!debtScheduleDate(date)||date>cfToday()||(planSen>0&&(date<debt.billSchedule.startDate||debt.billSchedule.payments.length>=1000)))return lifeToast("Check actual plan payment date and amount; it cannot exceed the payment.");
  }
  const newId=debtPayId(linked?"debt-pay":"debt-rev");
  if(space.transactions.some(t=>String(t.id)===newId)||space.debts.some(d=>d.paymentRevision===newId||d.billSchedule?.payments?.some(p=>p.id===newId)))return lifeToast("Payment identifier already exists. Try again.");
  const similar=linked&&space.transactions.some(t=>t.type==="expense"&&t.account===account.name&&t.date===date&&debtPaySen(t.amount)===paid),similarPlan=tracked&&planSen>0&&debt.billSchedule.payments.some(p=>p.date===date&&p.sen===planSen);
  const msg=[debt.name+" · "+(context.scope==="personal"?"Personal":"Business"),"Payment: "+cfMoney(paid/100),"Applied to "+(type==="postpaid"?"previous unpaid":"overdue")+": "+cfMoney(allocated/100),"Remaining outstanding: "+cfMoney(debtPayTotals(type,after).total/100),"Remaining "+(type==="postpaid"?"previous unpaid":"overdue")+": "+cfMoney(debtPayTotals(type,after).arrears/100),linked?"New expense from "+account.name+" on "+date.split("-").reverse().join("/")+". Confirm this expense is not already in Cash Flow.":"Debt only. No new Cash Flow expense.",(similar?"An existing expense matches this date, account and amount. Use Debt only if it is the same payment; confirm only if this is a different payment.":""),tracked?"Counted toward monthly plan estimate: "+cfMoney(planSen/100)+(debt.billSchedule.paidThrough&&date<=debt.billSchedule.paidThrough?" (already covered by paid-through baseline; excluded from estimate)":""):"",similarPlan?"A matching plan payment is already in the tracker. If this is the same payment, set its plan portion to 0 rather than counting it twice.":"","No money will be sent."].filter(Boolean).join(String.fromCharCode(10));
  if(!await lifeConfirm(msg,"Confirm recorded payment?",true))return;
  if(debtPaymentContext!==context||cfScope!==context.scope||document.getElementById("debtPaymentForm")!==form||storageGet(KEY_LOGIN)!=="true")return;
  if((linked||tracked)&&date>cfToday())return lifeToast("Local date changed. Review the payment date again.");
  if(linked){
   const tx={id:newId,type:"expense",amount:paid/100,title:("Debt payment · "+debt.name).slice(0,80),category:type==="postpaid"?"Bills & utilities":null,account:account.name,date,recurring:false,note:"Recorded from Debt. Provider allocation: "+cfMoney(allocated/100)+" to overdue / previous unpaid.",debtPayment:{version:1,debtId:String(debt.id),debtName:debt.name,type,accountId:String(account.id),date,paid,allocated,previousRevision:debt.paymentRevision??null,before,after}};
   if(!debtPayLinkValid(tx,space))return lifeToast("Linked payment could not be verified. No data changed.");
   space.transactions.push(tx);
  }
  debtPayApply(debt,type,after,newId);
  if(tracked&&planSen>0)debt.billSchedule.payments.push({id:newId,date,sen:planSen,source:linked?"cash":"debt"});
  if(!debtScheduleValid(debt,space))return lifeToast("Subscription payment could not be verified. Nothing saved.");
  if(debtPayWrite(review,review.data)){debtPaymentContext=null;cfCloseModal();renderDebts();lifeToast("Payment recorded. Remaining: "+cfMoney(debtOutstandingAmount(debt)))}
 }catch(e){lifeToast("Payment not saved. Finance records could not be checked.")}
 finally{debtPaymentBusy=false}
}
async function deleteDebt(id){
 const scope=cfScope;
 try{
  const review=debtPayRead(scope),space=review.space,debt=space.debts.find(d=>String(d.id)===String(id));if(!debt)return;
  const linked=space.transactions.some(t=>t.debtPayment?.debtId===String(id));
  if(!await lifeConfirm(linked?"Delete this debt record? Its linked cash expenses remain in history, but linked payment undo will no longer be available.":"Delete this debt record? This cannot be undone.","Delete debt?"))return;
  if(storageGet(KEY_LOGIN)!=="true")return;
  space.debts=space.debts.filter(d=>String(d.id)!==String(id));
  if(debtPayWrite(review,review.data)){renderDebts();lifeToast("Debt deleted")}
 }catch(e){lifeToast("Debt could not be checked. No data changed.")}
}
function debtPayUndoStatus(tx,space){
 const p=tx?.debtPayment,debt=p&&space.debts.find(d=>String(d.id)===p.debtId);
 if(!debt)return {ok:false,reason:"The debt record no longer exists. The cash expense remains in history."};
 if(!debtPayLinkValid(tx,space)||debt.paymentRevision!==tx.id||p.type!==(debtIsBill(debt)?"postpaid":"instalment")||!debtPayStateSame(debtPayState(debt),p.after))return {ok:false,reason:"The debt has changed since this payment. Undo is unavailable; the recorded expense remains intact."};
 return {ok:true,debt};
}
function openLinkedDebtPayment(tx){
 cfCloseModal();
 const space=cfSpace(),p=tx.debtPayment,status=debtPayUndoStatus(tx,space);
 cfShowModal("Linked debt payment",'<p class="small">Previously recorded payment. This entry is linked to Debt and protected from ordinary edits and deletion.</p><div class="debt-bill-breakdown"><div><span>Debt</span><strong>'+cfEscape(p?.debtName||tx.title)+'</strong></div><div><span>Payment</span><strong>'+cfEscape(cfMoney(tx.amount))+'</strong></div><div><span>Payment date</span><strong>'+cfEscape(String(tx.date||"").split("-").reverse().join("/"))+'</strong></div><div><span>Paid from</span><strong>'+cfEscape(tx.account)+'</strong></div></div><p class="small">'+(status.ok?"Undo is available for the latest unchanged linked payment only.":"")+cfEscape(status.reason||"")+'</p><div class="cashflow-form-actions">'+(status.ok?'<button type="button" class="danger" data-tx-id="'+cfEscape(tx.id)+'" onclick="undoLinkedDebtPayment(this.dataset.txId)">Undo linked payment</button>':"")+'<button type="button" class="secondary" onclick="cfCloseModal()">Done</button></div>');
}
async function undoLinkedDebtPayment(id){
 if(debtPaymentBusy)return;debtPaymentBusy=true;
 try{
  const scope=cfScope,review=debtPayRead(scope),space=review.space,tx=space.transactions.find(t=>String(t.id)===String(id));
  if(!tx||!debtPaymentLinked(tx))return lifeToast("Linked payment no longer exists.");
  const status=debtPayUndoStatus(tx,space);if(!status.ok)return lifeToast(status.reason);
  const p=tx.debtPayment;
  if(!await lifeConfirm("Undo the recorded "+cfMoney(tx.amount)+" payment for "+p.debtName+"? This will restore outstanding to "+cfMoney(debtPayTotals(p.type,p.before).total/100)+" and remove the linked expense from Cash Flow. Only correct a mistaken record; this does not reverse a real bank payment.","Undo linked debt payment?",true))return;
  if(storageGet(KEY_LOGIN)!=="true"||cfScope!==scope)return;
  debtPayApply(status.debt,p.type,p.before,p.previousRevision);
  if(status.debt.billSchedule)status.debt.billSchedule.payments=status.debt.billSchedule.payments.filter(payment=>payment.id!==tx.id);
  space.transactions=space.transactions.filter(t=>String(t.id)!==String(id));
  if(!debtScheduleValid(status.debt,space)||!debtPayRevisionValid(status.debt,space))return lifeToast("Previous debt state cannot be verified. No data changed.");
  if(debtPayWrite(review,review.data)){cfCloseModal();renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();lifeToast("Linked recording undone. No money moved.")}
 }catch(e){lifeToast("Undo could not be verified. No data changed.")}
 finally{debtPaymentBusy=false}
}
function cfToday(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function openCashFlow(){showScreen("cashFlowScreen");setCashFlowScope(cfScope);setCashFlowTab("transactions")}
function setCashFlowScope(scope){if(!["personal","business"].includes(scope))return;cfScope=scope;const personal=scope==="personal";const personalButton=document.getElementById("cfPersonalScope"),businessButton=document.getElementById("cfBusinessScope");personalButton.classList.toggle("active",personal);businessButton.classList.toggle("active",!personal);personalButton.setAttribute("aria-pressed",String(personal));businessButton.setAttribute("aria-pressed",String(!personal));renderCashFlow()}
function setCashFlowTab(tab){if(!["transactions","accounts","budgets","reports"].includes(tab))return;cfTab=tab;document.getElementById("cfHistoryOverview").classList.toggle("hidden",tab!=="transactions");document.querySelectorAll("[data-cf-tab]").forEach(b=>{const active=b.dataset.cfTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))});["transactions","accounts","budgets","reports"].forEach(name=>document.getElementById("cf"+name[0].toUpperCase()+name.slice(1)+"Panel").classList.toggle("hidden",name!==tab));renderCashFlow()}
let cfTrendBuckets = [];

function cfDateOnly(date){
 const day=new Date(date);day.setHours(0,0,0,0);return day;
}
// Actual ledger views share a local-calendar cutoff. All stored entries stay in
// history; integer sen are summed exactly, with decimal half-up rounding for
// older fractional-sen values. Numbers are used only for chart coordinates
// and legacy numeric read-model fields; displayed amounts use exact sen.
function cfToSen(value){
 if(value===null||value===undefined||value===""||!["number","string"].includes(typeof value))return null;
 const n=Number(value);if(!Number.isFinite(n))return null;
 const [mantissa,exponent="0"]=Math.abs(n).toString().toLowerCase().split("e"),[whole,fraction=""]=mantissa.split(".");
 const digits=BigInt(whole+fraction),shift=2+Number(exponent)-fraction.length;
 let sen;
 if(shift>=0)sen=digits*10n**BigInt(shift);else{const divisor=10n**BigInt(-shift);sen=(digits+divisor/2n)/divisor}
 return n<0?-sen:sen;
}
function cfSenMoney(sen){const n=sen<0n?-sen:sen;return "RM "+(sen<0n?"-":"")+(n/100n).toLocaleString("en-MY")+"."+String(n%100n).padStart(2,"0")}
function cfSenNumber(sen){const n=Number(sen)/100;return Number.isFinite(n)?Math.max(-1e300,Math.min(1e300,n)):sen<0n?-1e300:1e300}
function cfLedgerDate(value){return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value}
function cfLedgerEntries(transactions,asOf){
 const actual=[],future=[];let invalidCount=0;
 for(const t of transactions||[]){
  if(!t||!cfLedgerDate(t.date)||!["income","expense","transfer"].includes(t.type)){invalidCount++;continue}
  const sen=cfToSen(t.amount);if(sen===null||sen<=0n){invalidCount++;continue}
  (t.date<=asOf?actual:future).push({t,sen});
 }
 return {actual,future,invalidCount};
}
function cfFlowTotals(entries,month=null){
 let incomeSen=0n,expenseSen=0n,incomeCount=0,expenseCount=0,transferCount=0;
 for(const {t,sen} of entries){if(month!==null&&t.date.slice(0,7)!==month)continue;if(t.type==="income"){incomeSen+=sen;incomeCount++}else if(t.type==="expense"){expenseSen+=sen;expenseCount++}else transferCount++}
 return {incomeSen,expenseSen,netSen:incomeSen-expenseSen,incomeCount,expenseCount,transferCount,count:incomeCount+expenseCount+transferCount};
}
function cfLedgerSnapshot(space,asOf=cfToday()){
 const {actual,future,invalidCount}=cfLedgerEntries(space.transactions,asOf),month=asOf.slice(0,7),byName=new Map();
 let openingSen=0n,unassignedSen=0n;
 const all=(space.accounts||[]).map(a=>{const opening=cfToSen(a.opening)||0n;openingSen+=opening;const row={...a,balanceSen:opening,monthIncomeSen:0n,monthExpenseSen:0n,count:0,futureCount:0};if(!byName.has(a.name))byName.set(a.name,[]);byName.get(a.name).push(row);return row});
 for(const {t,sen} of actual){
  const from=byName.get(t.account)||[];
  if(t.type==="transfer"){
   // Internal transfers are never income/expense. Both endpoints affect
   // their respective balance, including archived accounts. Unknown legacy
   // endpoints do not manufacture an external cash movement.
   if(t.account===t.toAccount)continue;
   const to=byName.get(t.toAccount)||[];
   from.forEach(a=>{a.balanceSen-=sen;a.count++});to.forEach(a=>{a.balanceSen+=sen;a.count++});
  }else{
   const income=t.type==="income",delta=income?sen:-sen;
   if(!from.length)unassignedSen+=delta;
   from.forEach(a=>{a.balanceSen+=delta;a.count++;if(t.date.slice(0,7)===month){if(income)a.monthIncomeSen+=sen;else a.monthExpenseSen+=sen}});
  }
 }
 for(const {t} of future){const linked=new Set([...(byName.get(t.account)||[]),...(t.type==="transfer"?(byName.get(t.toAccount)||[]):[])]);linked.forEach(a=>a.futureCount++)}
 for(const a of all){a.balance=cfSenNumber(a.balanceSen);a.monthIncome=cfSenNumber(a.monthIncomeSen);a.monthExpense=cfSenNumber(a.monthExpenseSen)}
 const active=all.filter(a=>!a.archived),archived=all.filter(a=>a.archived),sum=rows=>rows.reduce((v,a)=>v+a.balanceSen,0n);
 const netSen=sum(active),archivedSen=sum(archived),positiveSen=sum(active.filter(a=>a.balanceSen>=0n)),negativeSen=-sum(active.filter(a=>a.balanceSen<0n)),flow=cfFlowTotals(actual),monthly=cfFlowTotals(actual,month);
 return {asOf,all,active,archived,netSen,archivedSen,unassignedSen,positiveSen,negativeSen,recordedSen:openingSen+flow.netSen,monthly,actual,future,futureCount:future.length,invalidCount,net:cfSenNumber(netSen),positive:cfSenNumber(positiveSen),negative:cfSenNumber(negativeSen)};
}
function cfDateKey(date){
 return [String(date.getFullYear()).padStart(4,"0"),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function cfPeriodLabel(period){
 return ({month:"This month",quarter:"Quarterly",year:"This year",all:"All time"})[period]||"This month";
}
function cfBuildTrendBuckets(transactions,period,asOf=cfDateKey(cfDateOnly(new Date()))){
 const now=cfDateOnly(new Date(asOf+"T12:00:00")),buckets=[],actual=cfLedgerEntries(transactions,asOf).actual;
 let start=new Date(now);start.setDate(1);
 if(period==="quarter")start.setMonth(Math.floor(now.getMonth()/3)*3,1);
 else if(period==="year")start.setMonth(0,1);
 else if(period!=="month"){
  let earliest=null;for(const {t} of actual)if(earliest===null||t.date<earliest)earliest=t.date;
  if(earliest){start=cfDateOnly(new Date(earliest+"T12:00:00"));start.setDate(1)}else start.setMonth(now.getMonth()-11,1);
 }
 if(period==="month")for(let d=new Date(start);d<=now;d.setDate(d.getDate()+1))buckets.push({key:cfDateKey(d),label:d.toLocaleDateString("en-MY",{day:"numeric",month:"short"}),incomeSen:0n,expenseSen:0n});
 else for(let d=new Date(start);d<=now;d.setMonth(d.getMonth()+1))buckets.push({key:cfDateKey(d).slice(0,7),label:d.toLocaleDateString("en-MY",{month:"short",year:"2-digit"}),incomeSen:0n,expenseSen:0n});
 const lookup=new Map(buckets.map(b=>[b.key,b]));
 for(const {t,sen} of actual){const b=lookup.get(period==="month"?t.date:t.date.slice(0,7));if(!b)continue;if(t.type==="income")b.incomeSen+=sen;else if(t.type==="expense")b.expenseSen+=sen}
 for(const b of buckets){b.netSen=b.incomeSen-b.expenseSen;b.income=cfSenNumber(b.incomeSen);b.expense=cfSenNumber(b.expenseSen);b.net=cfSenNumber(b.netSen)}
 return buckets;
}
function cfShowTrendPoint(index){
 const b=cfTrendBuckets[index];
 if(!b)return;
 const detail=document.getElementById("cfTrendDetail");
 if(!detail)return;
 detail.innerHTML="<strong>"+cfEscape(b.label)+"</strong>"+
  "<div>Income: <span class='cf-positive'>"+cfSenMoney(b.incomeSen)+"</span></div>"+
  "<div>Expenses: <span class='cf-negative'>"+cfSenMoney(b.expenseSen)+"</span></div>"+
  "<div>Net cash flow: <strong class='"+(b.net>=0?"cf-positive":"cf-negative")+"'>"+cfSenMoney(b.netSen)+"</strong></div>";
}
let cfSelectedSeries=null;
function toggleCashFlowSeries(key){
 if(!["income","expense","net"].includes(key))return;
 cfSelectedSeries=cfSelectedSeries===key?null:key;
 document.querySelectorAll(".cashflow-chart-legend button").forEach(button=>{
  const selected=cfSelectedSeries===button.dataset.series;
  button.classList.toggle("selected",selected);
  button.setAttribute("aria-pressed",String(selected));
 });
 cfRenderTrendChart(cfTrendBuckets);
}
let cfNetFlowMode="big";
function cfApplyNetFlowMode(){
 const panel=document.querySelector(".cashflow-net-panel");
 if(!panel)return;
 try{cfNetFlowMode=localStorage.getItem("lifeExpCashFlowPanelMode")==="small"?"small":"big"}catch(e){cfNetFlowMode="big"}
 panel.classList.toggle("cf-small-mode",cfNetFlowMode==="small");
 const toggle=document.getElementById("cfNetModeToggle");
 if(toggle){toggle.setAttribute("aria-pressed",String(cfNetFlowMode==="small"));toggle.setAttribute("aria-label",cfNetFlowMode==="small"?"Switch to big Net Cash Flow mode":"Switch to small Net Cash Flow mode");toggle.title=cfNetFlowMode==="small"?"Switch to big mode":"Switch to small mode"}
}
function cfToggleNetFlowMode(){
 const panel=document.querySelector(".cashflow-net-panel");
 if(!panel)return;
 cfNetFlowMode=panel.classList.contains("cf-small-mode")?"big":"small";
 try{localStorage.setItem("lifeExpCashFlowPanelMode",cfNetFlowMode)}catch(e){}
 panel.classList.toggle("cf-small-mode",cfNetFlowMode==="small");
 const toggle=document.getElementById("cfNetModeToggle");
 if(toggle){toggle.setAttribute("aria-pressed",String(cfNetFlowMode==="small"));toggle.setAttribute("aria-label",cfNetFlowMode==="small"?"Switch to big Net Cash Flow mode":"Switch to small Net Cash Flow mode");toggle.title=cfNetFlowMode==="small"?"Switch to big mode":"Switch to small mode"}
 if(cfNetFlowMode==="small")cfRenderSmallNetChart(cfTrendBuckets);
 else cfRenderTrendChart(cfTrendBuckets);
}
function cfRenderSmallNetChart(buckets){
 const container=document.getElementById("cfTrendChart");
 if(!container)return;
 if(!buckets||!buckets.length){container.innerHTML="";return}
 const width=640,height=62,pad=5,values=buckets.map(b=>Number(b.net)||0);
 let min=Math.min(...values),max=Math.max(...values);
 if(min===max){min-=1;max+=1}
 const range=max-min||1;
 const x=i=>buckets.length===1?width/2:pad+i/(buckets.length-1)*(width-pad*2);
 const y=v=>height-pad-(v-min)/range*(height-pad*2);
 const path=values.length===1?"M"+(x(0)-12)+" "+y(values[0])+" L"+(x(0)+12)+" "+y(values[0]):values.map((v,i)=>(i?"L":"M")+x(i)+" "+y(v)).join(" ");
 container.innerHTML='<svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Simplified net cash flow trend"><path d="'+path+'" fill="none" stroke="#7298ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function cfRenderTrendChart(buckets){
 const container=document.getElementById("cfTrendChart");
 if(!container)return;
 cfTrendBuckets=buckets;
 if(!buckets.length){
  container.innerHTML=cfEmpty("No cash flow data available.");
  const detail=document.getElementById("cfTrendDetail");
  if(detail)detail.textContent="";
  return;
 }
 const width=640,height=245,left=48,right=12,top=15,bottom=35;
 const plotWidth=width-left-right,plotHeight=height-top-bottom;
 const values=buckets.flatMap(b=>[b.income,b.expense,b.net]);
 let min=Math.min(0,...values),max=Math.max(0,...values);
 if(min===max){max=100;min=-100;}
 else{const padding=(max-min)*0.12;min-=padding;max+=padding;}
 const x=i=>buckets.length===1?left+plotWidth/2:left+(i/(buckets.length-1))*plotWidth;
 const y=value=>top+((max-value)/(max-min))*plotHeight;
 const series=[{key:"income",color:"#32bd8a"},{key:"expense",color:"#e87979"},{key:"net",color:"#7298ff"}];
 let svg='<svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Income, expenses and net cash flow line chart">';
 for(let i=0;i<=4;i++){
  const value=min+(max-min)*i/4,yy=y(value);
  svg+='<line x1="'+left+'" y1="'+yy+'" x2="'+(width-right)+'" y2="'+yy+'" stroke="currentColor" opacity=".12" stroke-dasharray="3 4"/>';
  svg+='<text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end" font-size="10" fill="currentColor" opacity=".65">'+cfEscape(Math.round(value).toLocaleString("en-MY"))+'</text>';
 }
 const labelCount=Math.min(5,buckets.length);
 for(let i=0;i<labelCount;i++){
  const index=labelCount===1?0:Math.round(i*(buckets.length-1)/(labelCount-1));
  svg+='<text x="'+x(index)+'" y="'+(height-10)+'" text-anchor="middle" font-size="10" fill="currentColor" opacity=".65">'+cfEscape(buckets[index].label)+'</text>';
 }
 const orderedSeries=cfSelectedSeries
  ?series.filter(s=>s.key!==cfSelectedSeries)
    .concat(series.filter(s=>s.key===cfSelectedSeries))
  :series;
 orderedSeries.forEach(s=>{
  const path=buckets.length===1?"M"+(x(0)-12)+" "+y(buckets[0][s.key])+" L"+(x(0)+12)+" "+y(buckets[0][s.key]):buckets.map((b,i)=>(i===0?"M":"L")+x(i)+" "+y(b[s.key])).join(" ");
  const strokeWidth=cfSelectedSeries===s.key?2.8:1.8;
  svg+='<path d="'+path+'" fill="none" stroke="'+s.color+'" stroke-width="'+strokeWidth+'" stroke-linecap="round" stroke-linejoin="round"/>';
 });
 buckets.forEach((b,i)=>{
  series.forEach(s=>{
   const aria=cfEscape(b.label+" "+s.key+" "+cfSenMoney(b[s.key+"Sen"]));
   svg+='<circle cx="'+x(i)+'" cy="'+y(b[s.key])+'" r="10" fill="transparent" class="cashflow-chart-point" onclick="cfShowTrendPoint('+i+')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){cfShowTrendPoint('+i+');event.preventDefault()}" tabindex="0" role="button" aria-label="'+aria+'"/>';
  });
 });
 svg+="</svg>";
 container.innerHTML=svg;
 if(cfNetFlowMode==="small"){cfRenderSmallNetChart(buckets);return}
 cfShowTrendPoint(buckets.length-1);
}
function renderCashFlow(){
 const space=cfSpace(),asOf=cfToday(),ledger=cfLedgerSnapshot(space,asOf),month=ledger.monthly;
 const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
 set("cfTotalBalance",cfDisplaySen(ledger.recordedSen));
 const title=document.getElementById("cfTotalBalance")?.closest?.(".cashflow-summary-card")?.querySelector("span");if(title)title.textContent="All recorded balance · through today";
 set("cfAccountCount","Active today: "+cfDisplaySen(ledger.netSen)+" · Includes archived/unassigned in total · "+ledger.futureCount+" future excluded"+(ledger.invalidCount?" · "+ledger.invalidCount+" invalid record(s) excluded":""));
 set("cfMonthIncome",cfSenMoney(month.incomeSen));set("cfMonthExpense",cfSenMoney(month.expenseSen));
 set("cfIncomeCount",month.incomeCount+(month.incomeCount===1?" transaction":" transactions")+" through today");set("cfExpenseCount",month.expenseCount+(month.expenseCount===1?" transaction":" transactions")+" through today");
 const period=document.getElementById("cfPeriod")?.value||"month",buckets=cfBuildTrendBuckets(space.transactions||[],period,asOf);
 const income=buckets.reduce((a,b)=>a+b.incomeSen,0n),expense=buckets.reduce((a,b)=>a+b.expenseSen,0n),net=income-expense;
 set("cfPeriodIncome",cfSenMoney(income));set("cfPeriodExpense",cfSenMoney(expense));set("cfNetFlow",cfSenMoney(net));
 cfApplyNetFlowMode();set("cfNetFlowPeriod",cfPeriodLabel(period)+" · through today");
 const netElement=document.getElementById("cfNetFlow");if(netElement)netElement.className=net>=0n?"cf-positive":"cf-negative";
 cfRenderTrendChart(buckets);renderCashFlowTransactions(asOf);renderCashFlowAccounts(space,asOf,ledger);renderCashFlowBudgets(space,asOf);renderCashFlowReports(space,asOf,ledger);
}
function cfEmpty(message){return '<div class="cashflow-empty">'+message+'</div>'}
function cfRefreshHistoryAccountOptions(selected){
 const select=document.getElementById("cfAllAccountFilter");if(!select)return;
 const previous=selected??select.value??"all",accounts=cfSpace().accounts||[];
 select.innerHTML='<option value="all">All accounts</option><option value="__unassigned__">Unassigned</option>'+accounts.map(a=>'<option value="account:'+cfEscape(a.id)+'">'+cfEscape(a.name)+(a.archived?" (archived)":"")+'</option>').join("");
 select.value=Array.from(select.options).some(o=>o.value===previous)?previous:"all";
 if(select._lifeSelectButton)lifeSelectSync(select);
}
function openCashFlowHistory(accountId=null,returnTo="cashflow"){cfHistoryReturn=returnTo;cfRefreshHistoryAccountOptions(accountId===null?"all":"account:"+String(accountId));renderCashFlowHistory();showScreen("cashFlowHistoryScreen")}
function closeCashFlowHistory(){cfExitBulkSelectMode();const route=cfHistoryReturn;cfHistoryReturn="cashflow";if(route==="account"&&managedAccount()){renderCashFlowAccountManager();showScreen("cashFlowAccountManagerScreen")}else showScreen("cashFlowScreen")}
function cfSortedTransactions(){return [...(cfSpace().transactions||[])].sort((a,b)=>b.date.localeCompare(a.date))}
let cfBulkSelectMode=false,cfSelectedTransactionIds=[],cfBulkReviews=new Map(),cfHistoryReviews=new Map(),cfHistoryReviewScope=null;
function cfClearTransactionSelection(){cfSelectedTransactionIds=[];cfBulkReviews.clear()}
function cfToggleReviewedSelection(id){
 const key=String(id),index=cfSelectedTransactionIds.indexOf(key);
 if(index>=0){cfSelectedTransactionIds.splice(index,1);cfBulkReviews.delete(key);return true}
 const row=cfHistoryReviews.get(key);
 if(cfHistoryReviewScope!==cfScope||!row){lifeToast("Transaction changed or is unavailable. Refresh history and select again.");return false}
 let rendered;try{rendered=JSON.parse(row)}catch(e){lifeToast("Transaction snapshot unavailable. Refresh history.");return false}
 if(debtPaymentLinked(rendered)){lifeToast("Linked debt payments cannot be bulk deleted. Open the payment for reviewed undo.");return false}
 if([...cfBulkReviews.values()].some(review=>review.scope!==cfScope))cfClearTransactionSelection();
 cfSelectedTransactionIds.push(key);cfBulkReviews.set(key,{scope:cfScope,fingerprint:row});return true;
}
function cfToggleBulkSelectMode(){if(cfBulkSelectMode){cfExitBulkSelectMode();return}cfBulkSelectMode=true;cfClearTransactionSelection();cfUpdateBulkActions();renderCashFlowHistory()}
function cfExitBulkSelectMode(){cfBulkSelectMode=false;cfClearTransactionSelection();cfUpdateBulkActions();renderCashFlowHistory()}
function cfUpdateBulkActions(){
 const actions=document.getElementById("cfBulkActions"),count=document.getElementById("cfBulkSelectedCount"),button=document.getElementById("cfBulkDeleteButton"),toggle=document.getElementById("cfBulkSelectToggle");
 if(actions)actions.hidden=!cfBulkSelectMode;
 if(count)count.textContent=cfSelectedTransactionIds.length+" selected";
 if(button){button.textContent="Delete "+cfSelectedTransactionIds.length+" selected";button.disabled=cfSelectedTransactionIds.length===0}
 if(toggle){toggle.classList.toggle("active",cfBulkSelectMode);toggle.setAttribute("aria-label",cfBulkSelectMode?"Exit selection mode":"Select transactions");toggle.title=cfBulkSelectMode?"Exit selection mode":"Select transactions"}
}
let cfTransactionHoldTimer=null,cfTransactionHoldId=null,cfTransactionHoldPointer=null,cfSuppressNextTransactionClick=false,cfTransactionSuppressTimer=null;
function cfCancelTransactionHold(){if(cfTransactionHoldTimer!==null)clearTimeout(cfTransactionHoldTimer);cfTransactionHoldTimer=null;cfTransactionHoldId=null;cfTransactionHoldPointer=null}
function cfSelectTransactionByHold(id){
 const key=String(id);
 if(!cfToggleReviewedSelection(key))return;
 if(!cfBulkSelectMode)cfBulkSelectMode=true;
 cfUpdateBulkActions();renderCashFlowHistory();
 cfSuppressNextTransactionClick=true;
 if(cfTransactionSuppressTimer!==null)clearTimeout(cfTransactionSuppressTimer);
 cfTransactionSuppressTimer=setTimeout(()=>{cfSuppressNextTransactionClick=false;cfTransactionSuppressTimer=null},900);
}
document.addEventListener("pointerdown",event=>{
 const row=event.target.closest&&event.target.closest("#cfAllTransactionList .cf-transaction-row");
 if(!row||event.isPrimary===false||event.button!==undefined&&event.button!==0)return;
 cfCancelTransactionHold();
 cfTransactionHoldId=row.getAttribute("data-cf-transaction-id");
 cfTransactionHoldPointer=event.pointerId;
 const id=cfTransactionHoldId;
 cfTransactionHoldTimer=setTimeout(()=>{cfTransactionHoldTimer=null;cfSelectTransactionByHold(id)},550);
});
document.addEventListener("pointermove",event=>{
 if(cfTransactionHoldTimer===null||event.pointerId!==cfTransactionHoldPointer)return;
 if(Math.abs(event.movementX||0)+Math.abs(event.movementY||0)>8)cfCancelTransactionHold();
});
document.addEventListener("pointerup",event=>{if(event.pointerId===cfTransactionHoldPointer)cfCancelTransactionHold()});
document.addEventListener("pointercancel",event=>{if(event.pointerId===cfTransactionHoldPointer)cfCancelTransactionHold()});
const cfTransactionInteractionHosts=new WeakSet();
let cfTransactionPressTimer=null,cfTransactionPressRow=null,cfTransactionPressStart=null,cfTransactionLongPressed=false,cfTransactionSuppressClickUntil=0;
function cfStopTransactionPress(){
 if(cfTransactionPressTimer!==null)clearTimeout(cfTransactionPressTimer);
 cfTransactionPressTimer=null;cfTransactionPressRow=null;cfTransactionPressStart=null;
}
function cfToggleTransactionSelection(id){
 const key=String(id);if(!cfToggleReviewedSelection(key))return;
 cfBulkSelectMode=true;cfUpdateBulkActions();renderCashFlowHistory();
}
function cfBindTransactionInteractions(){
 const host=document.getElementById("cfAllTransactionList");
 if(!host||cfTransactionInteractionHosts.has(host))return;
 cfTransactionInteractionHosts.add(host);
 host.addEventListener("pointerdown",event=>{
  const row=event.target.closest&&event.target.closest(".cf-transaction-row");
  if(!row||!host.contains(row)||event.isPrimary===false||(event.button!==undefined&&event.button!==0))return;
  cfStopTransactionPress();cfTransactionLongPressed=false;cfTransactionPressRow=row;
  cfTransactionPressStart={x:event.clientX,y:event.clientY,pointerId:event.pointerId};
  const id=row.getAttribute("data-cf-transaction-id");
  cfTransactionPressTimer=setTimeout(()=>{
   cfTransactionPressTimer=null;if(!cfTransactionPressRow)return;
   cfTransactionLongPressed=true;cfTransactionSuppressClickUntil=Date.now()+1000;
   cfToggleTransactionSelection(id);
  },600);
 });
 host.addEventListener("pointermove",event=>{
  if(!cfTransactionPressStart||event.pointerId!==cfTransactionPressStart.pointerId)return;
  if(Math.hypot(event.clientX-cfTransactionPressStart.x,event.clientY-cfTransactionPressStart.y)>12)cfStopTransactionPress();
 });
 const finishPress=event=>{if(cfTransactionPressStart&&event.pointerId===cfTransactionPressStart.pointerId)cfStopTransactionPress()};
 document.addEventListener("pointerup",finishPress);document.addEventListener("pointercancel",finishPress);
 host.addEventListener("click",event=>{
  const row=event.target.closest&&event.target.closest(".cf-transaction-row");
  if(!row||!host.contains(row))return;
  if(Date.now()<cfTransactionSuppressClickUntil){event.preventDefault();event.stopPropagation();return}
  const id=row.getAttribute("data-cf-transaction-id");
  if(cfBulkSelectMode)cfToggleTransactionSelection(id);else editCashFlowTransaction(id);
 });
 host.addEventListener("keydown",event=>{
  if(event.key!=="Enter"&&event.key!==" ")return;
  const row=event.target.closest&&event.target.closest(".cf-transaction-row");
  if(!row||!host.contains(row))return;
  event.preventDefault();const id=row.getAttribute("data-cf-transaction-id");
  if(cfBulkSelectMode)cfToggleTransactionSelection(id);else editCashFlowTransaction(id);
 });
}
async function cfDeleteSelectedTransactions(){
 if(!cfSelectedTransactionIds.length||cfTransactionSaving)return;
 const scope=cfScope,ids=[...cfSelectedTransactionIds],reviews=ids.map(id=>cfBulkReviews.get(id)),count=ids.length;
 const stale=()=>{cfExitBulkSelectMode();lifeToast("Selected transactions changed. Nothing was deleted. Review and select them again.")};
 if(reviews.some(r=>!r||r.scope!==scope))return stale();
 const matches=state=>ids.every((id,i)=>cfTransactionFingerprint(cfUniqueTransaction(state.space,id))===reviews[i].fingerprint);
 let state;
 try{state=cfReadTransactionState(scope)}catch(error){return stale()}
 if(!matches(state))return stale();
 if(ids.some(id=>debtPaymentLinked(cfUniqueTransaction(state.space,id))))return lifeToast("Linked debt payments cannot be bulk deleted. Nothing was deleted.");
 if(!await lifeConfirm("Delete "+count+" selected transaction"+(count===1?"":"s")+"? This action cannot be undone.","Delete transaction"+(count===1?"":"s")+"?"))return;
 if(storageGet(KEY_LOGIN)!=="true"||cfScope!==scope||!cfBulkSelectMode||JSON.stringify(cfSelectedTransactionIds)!==JSON.stringify(ids))return stale();
 try{state=cfReadTransactionState(scope)}catch(error){return stale()}
 if(!matches(state))return stale();
 if(ids.some(id=>debtPaymentLinked(cfUniqueTransaction(state.space,id))))return lifeToast("Linked debt payments cannot be bulk deleted. Nothing was deleted.");
 const removed=state.space.transactions.filter(t=>ids.includes(String(t.id)));
 state.space.transactions=state.space.transactions.filter(t=>!ids.includes(String(t.id)));
 const result=cfPersistTransactionState(state);
 if(result==="conflict")return stale();
 if(result==="unconfirmed"){cfExitBulkSelectMode();return lifeToast("Deletion could not be confirmed. Refresh and review your records before retrying.")}
 if(result!=="saved")return lifeToast("Could not save your finance records. Selection was kept.");
 cfExitBulkSelectMode();renderCashFlow();
 for(const t of removed)if(t.receiptId)await cfDeleteUnreferencedReceipt(t.receiptId);
}
function cfTransactionRow(t,asOf=cfToday()){
 const type=t.type==="transfer"?"transfer":t.type==="income"?"income":"expense",sign=type==="transfer"?"⇄ ":type==="income"?"+":"−",selected=cfSelectedTransactionIds.includes(String(t.id)),protectedRow=debtPaymentLinked(t);
 return '<div class="cashflow-item cf-transaction-row '+(selected?"cf-selected":"")+(cfBulkSelectMode&&!protectedRow?" cf-selectable":"")+'" data-cf-transaction-id="'+cfEscape(String(t.id))+'" role="'+(cfBulkSelectMode?"checkbox":"button")+'" aria-checked="'+selected+'"'+(cfBulkSelectMode&&protectedRow?' aria-disabled="true"':"")+' tabindex="0"><span class="cashflow-item-description '+type+'">'+cfEscape(t.title)+(debtPaymentLinked(t)?'<small class="small" style="display:block">Linked debt payment · protected</small>':"")+(cfLedgerDate(t.date)&&t.date>asOf?'<small class="small" style="display:block">Future · '+cfEscape(cfDate(t.date))+'</small>':'')+(t.receiptId?' <small class="small" aria-label="Receipt attached">📎</small>':"")+(t.locationTag!==undefined?' <small class="small" aria-label="Location tag attached">⌖</small>':"")+(type==="transfer"?'<small class="small" style="display:block">'+cfEscape(t.account)+' → '+cfEscape(t.toAccount)+'</small>':"")+'</span><span class="cashflow-item-amount '+type+'">'+sign+cfMoney(t.amount)+'</span></div>';
}
function cfTransactionPreviewRow(t,asOf=cfToday()){
 const type=t.type==="transfer"?"transfer":t.type==="income"?"income":"expense";
 const sign=type==="transfer"?"⇄ ":type==="income"?"+":"−";
 return '<div class="cashflow-item"><span class="cashflow-item-description '+type+'">'+cfEscape(t.title)+(debtPaymentLinked(t)?'<small class="small" style="display:block">Linked debt payment · protected</small>':"")+(cfLedgerDate(t.date)&&t.date>asOf?'<small class="small" style="display:block">Future · '+cfEscape(cfDate(t.date))+'</small>':'')+'</span><span class="cashflow-item-amount '+type+'">'+sign+cfMoney(t.amount)+'</span></div>';
}
function renderCashFlowTransactions(asOf=cfToday()){
 const list=cfSortedTransactions();
 const preview=list.slice(0,5);
 document.getElementById("cfTransactionList").innerHTML=preview.length?preview.map(t=>cfTransactionPreviewRow(t,asOf)).join(""):cfEmpty("No transactions yet. Add your first income or expense.");
 renderCashFlowHistory(asOf);
}
function renderCashFlowHistory(asOf=cfToday()){
 const search=(document.getElementById("cfAllSearch")?.value||"").toLowerCase(),type=document.getElementById("cfAllTypeFilter")?.value||"all",category=document.getElementById("cfAllCategoryFilter")?.value||"all";
 const all=cfSortedTransactions(),cat=document.getElementById("cfAllCategoryFilter");
 if(cat){const selected=cat.value,categories=[...new Set(all.map(t=>t.category==null||t.category===""?"__uncategorized__":String(t.category)))].sort();cat.innerHTML='<option value="all">All categories</option>'+categories.map(c=>'<option value="'+cfEscape(c)+'">'+cfEscape(c==="__uncategorized__"?"Uncategorized":c)+'</option>').join("");cat.value=Array.from(cat.options).some(option=>option.value===selected)?selected:"all"}
 cfRefreshHistoryAccountOptions();const accountFilter=document.getElementById("cfAllAccountFilter")?.value||"all",accounts=cfSpace().accounts||[],selectedAccount=accounts.find(a=>"account:"+String(a.id)===accountFilter);
 const filtered=all.filter(t=>(accountFilter==="all"||(accountFilter==="__unassigned__"?!accounts.some(a=>a.name===t.account):selectedAccount&&cfTransactionLinked(t,selectedAccount.name)))&&(type==="all"||t.type===type)&&(category==="all"||(category==="__uncategorized__"?t.category==null||t.category==="":t.category===category))&&[t.title,cfCategoryLabel(t.category),t.note,t.account,t.toAccount].join(" ").toLowerCase().includes(search));
 document.getElementById("cfAllTransactionCount").textContent=filtered.length+" records";
 const list=document.getElementById("cfAllTransactionList");
 if(cfHistoryReviewScope!==null&&cfHistoryReviewScope!==cfScope){cfBulkSelectMode=false;cfClearTransactionSelection();cfUpdateBulkActions()}
 cfHistoryReviewScope=cfScope;cfHistoryReviews=new Map();
 for(const row of filtered){const id=String(row.id);cfHistoryReviews.set(id,cfHistoryReviews.has(id)?null:cfTransactionFingerprint(row))}
 list.innerHTML=filtered.length?filtered.map(t=>cfTransactionRow(t,asOf)).join(""):cfEmpty("No matching transactions found.");
 cfBindTransactionInteractions();
}
function cfEscape(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function cfShowModal(title,body){if(typeof lifeExpenseLocationClose==="function")lifeExpenseLocationClose();let modal=document.getElementById("cfModal");if(!modal){modal=document.createElement("div");modal.id="cfModal";modal.className="cf-modal";modal.onclick=e=>{if(e.target===modal)cfCloseModal()};document.body.appendChild(modal)}modal.innerHTML='<div class="cf-modal-card"><div class="life-dialog-head"><h2>'+cfEscape(title)+'</h2><button type="button" class="popup-close-button life-dialog-close" onclick="cfCloseModal()" aria-label="Close">×</button></div>'+body+'</div>';document.body.style.overflow="hidden"}
function cfCloseModal(){debtScheduleReview=null;cfStatementDraft?.readAbort?.abort();cfStatementDraft=null;plannerContext=null;if(typeof lifeExpenseLocationClose==="function")lifeExpenseLocationClose();cfTransactionReview=null;if(typeof healthFoodDraft!=="undefined")healthFoodDraft=null;receiptResetDraft();const m=document.getElementById("cfModal");if(m)m.remove();document.body.style.overflow=""}
let cfTransactionReview=null;
// Read exact raw bytes and preserve other scopes and extension fields. Do
// not use the display fallback to overwrite malformed stored finance data.
function cfReadTransactionState(scope){
 if(!["personal","business"].includes(scope))throw Error("Unknown finance space");
 const raw=localStorage.getItem(CF_STORAGE_KEY),data=raw===null?cfLoad():JSON.parse(raw);
 const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
 if(!obj(data))throw Error("Unreadable finance records");
 if(!Object.hasOwn(data,scope))data[scope]=cfLoad()[scope];
 const space=data[scope];
 if(!obj(space))throw Error("Unreadable finance space");
 for(const key of ["transactions","accounts"]){
  if(!Object.hasOwn(space,key))space[key]=[];
  if(!Array.isArray(space[key])||space[key].some(row=>!obj(row)))throw Error("Unreadable finance records");
 }
 return {scope,raw,data,space};
}
function cfPersistTransactionState(state){
 const intended=JSON.stringify(state.data);
 try{if(localStorage.getItem(CF_STORAGE_KEY)!==state.raw)return "conflict"}catch(error){return "unconfirmed"}
 try{localStorage.setItem(CF_STORAGE_KEY,intended)}catch(error){
  try{return localStorage.getItem(CF_STORAGE_KEY)===state.raw?"failed":"unconfirmed"}catch(readError){return "unconfirmed"}
 }
 try{return localStorage.getItem(CF_STORAGE_KEY)===intended?"saved":"unconfirmed"}catch(error){return "unconfirmed"}
}
function cfUniqueTransaction(space,id){
 const rows=space.transactions.filter(t=>String(t.id)===String(id));return rows.length===1?rows[0]:null;
}
function cfTransactionFingerprint(row){return row?JSON.stringify(row):null}
function cfAccountIdentity(space,name){
 const matches=space.accounts.filter(a=>a.name===name);
 if(!matches.length)return {kind:"missing"};
 if(matches.length!==1||matches[0].id===null||matches[0].id===undefined||space.accounts.filter(a=>String(a.id)===String(matches[0].id)).length!==1)return {kind:"ambiguous"};
 const a=matches[0];return {kind:"account",id:String(a.id),name:a.name,archived:a.archived===true};
}
function cfNewTransactionReview(state,old,kind,presetType=null,presetAccountId=null){
 const accounts=new Map();for(const a of state.space.accounts)if(typeof a.name==="string")accounts.set(a.name,cfAccountIdentity(state.space,a.name));
 return {scope:state.scope,id:old?String(old.id):null,old:old?JSON.parse(JSON.stringify(old)):null,
  fingerprint:cfTransactionFingerprint(old),accounts,kind,presetType,presetAccountId,form:null,blocked:false};
}
function cfReviewedAccount(review,space,name,historical=false){
 if(name==="")return review.kind==="regular";
 const previous=review.accounts.get(name)||{kind:"missing"},current=cfAccountIdentity(space,name);
 if(previous.kind==="missing")return historical&&current.kind==="missing"&&review.kind==="regular";
 if(previous.kind!=="account"||JSON.stringify(previous)!==JSON.stringify(current))return false;
 return !current.archived||historical;
}
function cfExactTransactionAmount(value){
 const text=String(value).trim();if(text.length>22||!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))return null;
 const [whole,fraction=""]=text.split("."),sen=BigInt(whole||"0")*100n+BigInt(fraction.padEnd(2,"0")||"0");
 if(sen<=0n||sen>BigInt(Number.MAX_SAFE_INTEGER))return null;
 const amount=Number(sen)/100;return cfToSen(amount)===sen?amount:null;
}
function cfReviewIsLive(review){return !!review&&cfTransactionReview===review&&review.form?.isConnected&&cfScope===review.scope&&storageGet(KEY_LOGIN)==="true"}
function cfReviewedRecordMatches(review,state){return review.id===null||cfTransactionFingerprint(cfUniqueTransaction(state.space,review.id))===review.fingerprint}
function cfBlockTransactionReview(review,message){
 if(review?.form?.isConnected&&cfTransactionReview===review){
  review.blocked=true;
  let box=review.form.querySelector("[data-cf-review-issue]");
  if(!box){
   box=document.createElement("div");box.dataset.cfReviewIssue="";box.className="field full-width";box.setAttribute("role","alert");box.style.cssText="padding:12px;border:1px solid currentColor;border-radius:12px;margin-bottom:10px";
   const text=document.createElement("p");text.className="small";box.append(text);
   const button=document.createElement("button");button.type="button";button.className="secondary full";button.textContent="Review latest records";
   button.onclick=async()=>{
    if(!await lifeConfirm("Reopen from the latest records? Your unsaved draft will be discarded only if you confirm.","Review latest records?"))return;
    if(!cfReviewIsLive(review))return lifeToast("Close this draft and reopen the reviewed finance space.");
    if(review.id!==null){
     let latest=null;try{latest=cfUniqueTransaction(cfReadTransactionState(review.scope).space,review.id)}catch(error){}
     if(!latest)return lifeToast("This transaction is no longer available. Close this draft to see history.");
     editCashFlowTransaction(review.id);
    }else if(review.kind==="transfer")openCashFlowTransfer(null,review.presetAccountId);
    else openCashFlowTransactionForm(null,review.presetType,review.presetAccountId);
   };
   box.append(button);review.form.prepend(box);
  }
  box.querySelector("p").textContent=message+" Your unsaved draft is still here.";
  review.form.querySelectorAll('button[type="submit"],button.danger').forEach(button=>button.disabled=true);box.scrollIntoView({block:"nearest"});
 }
 lifeToast(message);
}
// Delete only an image that is no longer referenced by any current record.
// A failed/ambiguous read is not permission to delete an image.
async function cfDeleteUnreferencedReceipt(id){
 if(!id)return;
 try{
  const raw=localStorage.getItem(CF_STORAGE_KEY);
  const data=raw===null?{}:JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data))return;
  for(const scope of ["personal","business"]){
   const space=data[scope];if(space===undefined)continue;
   if(!space||!Array.isArray(space.transactions)||space.transactions.some(t=>!t||typeof t!=="object"||Array.isArray(t)||t.receiptId===id))return;
  }
  if(localStorage.getItem(CF_STORAGE_KEY)===raw)await receiptDeleteBlob(id);
 }catch(error){}
}
function openCashFlowTransactionForm(id,presetType,presetAccountId=null){
 let state;try{state=cfReadTransactionState(cfScope)}catch(error){return lifeToast("Could not read finance records. Nothing was changed.")}
 const space=state.space,old=id==null?null:cfUniqueTransaction(space,id),accounts=space.accounts||[];
 if(debtPaymentLinked(old))return openLinkedDebtPayment(old);
 if(id!=null&&(!old||!["income","expense"].includes(old.type)))return lifeToast("Transaction not found or changed. Review history.");
 const type=old?.type||presetType||"expense",review=cfNewTransactionReview(state,old,"regular",presetType,presetAccountId);
 cfEditingId=id==null?null:String(id);receiptBeginDraft(old?.receiptId);
 const options=accounts.filter(a=>!a.archived||old?.account===a.name);
 const selected=old?(typeof old.account==="string"?old.account:""):(options.find(a=>String(a.id)===String(presetAccountId))?.name||options[0]?.name||"");
 const accountOptions='<option value="" '+(selected===""?"selected":"")+'>Unassigned</option>'+(old&&selected&&!options.some(a=>a.name===selected)?'<option value="'+cfEscape(selected)+'" selected>'+cfEscape(selected)+' (historical account unavailable)</option>':"")+options.map(a=>'<option value="'+cfEscape(a.name)+'" '+(selected===a.name?"selected":"")+'>'+cfEscape(a.name)+(a.archived?" (archived)":"")+'</option>').join("");
 const actions=old?'<div class="cashflow-form-actions"><button type="submit" class="save-button">Save</button><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="button" class="danger" data-transaction-id="'+cfEscape(String(id))+'" onclick="deleteCashFlowTransaction(this.dataset.transactionId)">Delete</button></div>':'<div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div>';
 cfShowModal(old?"Edit transaction":"Add transaction",'<form id="cfTransactionForm" onsubmit="saveCashFlowTransaction(event)">'+receiptFormMarkup()+'<div class="cashflow-form-grid"><div class="field"><label>Type</label><select id="cfFormType" onchange="cfUpdateCategoryOptions();if(typeof lifeExpenseLocationTypeChanged===&quot;function&quot;)lifeExpenseLocationTypeChanged()"><option value="expense" '+(type==="expense"?"selected":"")+'>Expense</option><option value="income" '+(type==="income"?"selected":"")+'>Income</option></select></div><div class="field"><label>Amount (RM)</label><input id="cfFormAmount" type="number" min="0.01" step="0.01" required value="'+(old?.amount||"")+'" placeholder="0.00"></div><div class="field full-width"><label>Description</label><input id="cfFormTitle" required maxlength="80" value="'+cfEscape(old?.title||"")+'" placeholder="e.g. Monthly salary"></div><div class="field"><label for="cfFormCategory">Category</label><select id="cfFormCategory"></select></div><div class="field"><label>Account</label><select id="cfFormAccount">'+accountOptions+'</select></div><div class="field"><label>Date</label><input id="cfFormDate" type="date" required value="'+(old?.date||cfToday())+'"></div><div class="field"><label>Repeat</label><select id="cfFormRecurring"><option value="no">One-time</option><option value="yes" '+(old?.recurring?"selected":"")+'>Recurring reminder</option></select></div><div class="field full-width"><label>Notes (optional)</label><input id="cfFormNote" maxlength="200" value="'+cfEscape(old?.note||"")+'" placeholder="Additional details"></div></div>'+(typeof lifeExpenseLocationMarkup==="function"?lifeExpenseLocationMarkup():"")+actions+'</form>');
 review.form=document.getElementById("cfTransactionForm");cfTransactionReview=review;cfRenderCategorySelect(type,old?old.category:undefined);receiptRefreshDraft();if(typeof lifeExpenseLocationInit==="function")lifeExpenseLocationInit(review);
}
function cfRenderCategorySelect(type,selected){const select=document.getElementById("cfFormCategory");if(!select)return;const cats=cfGetCategories(type);select.innerHTML='<option value="">Uncategorized</option>'+cats.map(c=>'<option value="'+cfEscape(c)+'">'+cfEscape(c)+'</option>').join("");select.value=selected===null||selected===""?"":cats.includes(selected)?selected:(cats[0]||"");select.dataset.lastCategory=select.value;if(select._lifeSelectButton)lifeSelectSync(select)}
function cfUpdateCategoryOptions(){const type=document.getElementById("cfFormType").value,select=document.getElementById("cfFormCategory"),previous=select.dataset.lastCategory||select.value;cfRenderCategorySelect(type,cfGetCategories(type).includes(previous)?previous:null)}
async function cfHandleCategoryChange(){const select=document.getElementById("cfFormCategory");if(!select)return;if(select.value!=="__add_category__"){select.dataset.lastCategory=select.value;return}await cfAddCategory(document.getElementById("cfFormType").value,select.dataset.lastCategory||"")}
async function cfAddCategory(type,returnTo=""){const values=await lifeAskForm("Add category",[{label:"Category name",required:true,placeholder:"Enter category name"}],"Add category");if(!values){cfRenderCategorySelect(type,returnTo);return}const name=values[0].trim(),data=cfLoad(),space=data[cfScope];if(!name){lifeToast("Please enter a category name.");cfRenderCategorySelect(type,returnTo);return}if(cfGetCategories(type,space).some(x=>x.toLowerCase()===name.toLowerCase())){lifeToast("This category already exists.");cfRenderCategorySelect(type,returnTo);return}space.categories[type].push(name);if(cfSave(data)){cfRenderCategorySelect(type,name);lifeToast("Category added.")}else cfRenderCategorySelect(type,returnTo)}
function cfManageCategories(type="expense"){
 const t=type==="income"?"income":"expense",space=cfSpace(),custom=space.categories[t]||[];
 const defaults=CF_CATEGORIES[t].map(n=>`<div class="cf-category-manage-row cf-category-default"><span>${cfEscape(n)}</span><small>Default</small></div>`).join("");
 const rows=custom.length?custom.map(n=>{const code=cfEscape(n);return `<div class="cf-category-manage-row"><span>${cfEscape(n)}</span><div><button type="button" class="secondary" data-category="${code}" onclick="cfEditCategory('${t}',this.dataset.category)">Edit</button><button type="button" class="danger" data-category="${code}" onclick="cfDeleteCategory('${t}',this.dataset.category)">Delete</button></div></div>`}).join(""):'<p class="small">No custom categories yet.</p>';
 const body=`<div class="cf-category-type-tabs"><button type="button" class="${t==="income"?"active":""}" onclick="cfManageCategories('income')">Income</button><button type="button" class="${t==="expense"?"active":""}" onclick="cfManageCategories('expense')">Expense</button></div><p class="small">Default categories cannot be edited or deleted. Deleting a custom category keeps history and sets its category to null.</p><div class="cf-category-manage-list">${defaults}${rows}</div><button type="button" class="primary full" style="margin-top:14px" onclick="cfAddCategory('${t}').then(()=>cfManageCategories('${t}'))">＋ Add category</button>`;
 lifeOpenDialog("Manage categories",body);
}
async function cfEditCategory(type,oldName){const values=await lifeAskForm("Edit category",[{label:"Category name",required:true,value:oldName}],"Save");if(!values)return;const name=values[0].trim(),data=cfLoad(),space=data[cfScope];if(!name)return lifeToast("Please enter a category name.");if(cfGetCategories(type,space).some(x=>x.toLowerCase()===name.toLowerCase()&&x!==oldName)){lifeToast("This category already exists.");return}if(name===oldName){cfManageCategories(type);return}space.categories[type]=(space.categories[type]||[]).map(x=>x===oldName?name:x);(space.transactions||[]).forEach(t=>{if(t.type===type&&t.category===oldName)t.category=name});if(type==="expense")(space.budgets||[]).forEach(b=>{if(b.category===oldName)b.category=name});if(cfSave(data)){renderCashFlow();cfManageCategories(type);lifeToast("Category updated.")}}
async function cfDeleteCategory(type,name){if(!await lifeConfirm('Delete "'+name+'"? Existing transactions and budgets will be kept, but their category will be set to null.',"Delete category?"))return;const data=cfLoad(),space=data[cfScope];(space.transactions||[]).forEach(t=>{if(t.type===type&&t.category===name)t.category=null});if(type==="expense")(space.budgets||[]).forEach(b=>{if(b.category===name)b.category=null});space.categories[type]=(space.categories[type]||[]).filter(x=>x!==name);if(cfSave(data)){renderCashFlow();cfManageCategories(type);lifeToast("Category deleted. History was preserved.")}}
let cfTransactionSaving=false;
async function saveCashFlowTransaction(event){
 event.preventDefault();if(cfTransactionSaving)return;
 const review=cfTransactionReview,draft=receiptDraft,draftToken=draft?.token;
 if(!cfReviewIsLive(review)||review.kind!=="regular"||review.blocked)return;
 if(debtPaymentLinked(review.old))return cfBlockTransactionReview(review,"Linked debt payments cannot be edited here. Open the payment for reviewed undo.");
 const scope=review.scope,old=review.old,type=document.getElementById("cfFormType").value,amount=cfExactTransactionAmount(document.getElementById("cfFormAmount").value),title=document.getElementById("cfFormTitle").value.trim();
 if(!title||amount===null||!["income","expense"].includes(type))return lifeToast("Enter a description and an exact amount in RM (up to 2 decimal places).");
 const account=document.getElementById("cfFormAccount").value,historical=!!old&&account===old.account;
 const tx={...old,id:old?.id??("tx-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),type,amount,title,category:document.getElementById("cfFormCategory").value,account:account===""&&old&&old.account==null?old.account:account,date:document.getElementById("cfFormDate").dataset.lifeDateValue||document.getElementById("cfFormDate").value,recurring:document.getElementById("cfFormRecurring").value==="yes",note:document.getElementById("cfFormNote").value.trim()};
 delete tx.receiptId;
 const locationReview=typeof lifeExpenseLocationForSave==="function"?lifeExpenseLocationForSave(review,type):{ok:true};
 if(!locationReview.ok)return lifeToast(locationReview.message);
 if(typeof lifeExpenseLocationForSave==="function"){delete tx.locationTag;if(locationReview.fix!==undefined)tx.locationTag={...locationReview.fix}}
 if(!lifeValidDate(tx.date))return lifeToast("Choose a valid transaction date.");
 if(draft?.busy&&!draft.blob)return lifeToast("Wait for the receipt image to finish loading.");
 const check=state=>!debtPaymentLinked(cfUniqueTransaction(state.space,review.id))&&cfReviewedRecordMatches(review,state)&&cfReviewedAccount(review,state.space,account,historical)&&
  (review.id!==null||!state.space.transactions.some(t=>String(t.id)===String(tx.id)));
 let state;
 try{state=cfReadTransactionState(scope)}catch(error){return cfBlockTransactionReview(review,"Current finance records could not be checked. Review before saving.")}
 if(!check(state))return cfBlockTransactionReview(review,"Transaction or account changed. Review the latest records before saving.");
 cfTransactionSaving=true;let newReceiptId=null,saved=false;
 try{
  newReceiptId=await receiptCommitDraft(tx,old);
  if(!cfReviewIsLive(review)||draft!==receiptDraft)return;
  if(draft?.token!==draftToken)return lifeToast("Receipt draft changed while saving. Review the draft and save again.");
  if(typeof lifeExpenseLocationStillReviewed==="function"&&!lifeExpenseLocationStillReviewed(review,locationReview.revision))return lifeToast("Location draft changed while saving. Review the draft and save again.");
  try{state=cfReadTransactionState(scope)}catch(error){return cfBlockTransactionReview(review,"Current finance records could not be checked. Review before saving.")}
  if(!check(state))return cfBlockTransactionReview(review,"Transaction or account changed while preparing the receipt. Review before saving.");
  if(review.id!==null){const i=state.space.transactions.findIndex(t=>String(t.id)===review.id);state.space.transactions[i]=tx}else state.space.transactions.push(tx);
  const result=cfPersistTransactionState(state);
  if(result==="saved"){
   saved=true;cfCloseModal();renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();
   if(old?.receiptId&&old.receiptId!==tx.receiptId)await cfDeleteUnreferencedReceipt(old.receiptId);
  }else if(result==="failed")lifeToast("Could not save your finance records. Device storage may be full.");
  else cfBlockTransactionReview(review,"Save could not be confirmed or finance changed. Review the latest records before retrying.");
 }catch(error){if(!saved)lifeToast("Could not prepare the receipt or verify the save. Review records and check storage.")}
 finally{
  if(!saved&&newReceiptId)await cfDeleteUnreferencedReceipt(newReceiptId);
  cfTransactionSaving=false;
 }
}
function editCashFlowTransaction(id){
 let state;try{state=cfReadTransactionState(cfScope)}catch(error){return lifeToast("Could not read finance records.")}
 const t=cfUniqueTransaction(state.space,id);if(!t)return lifeToast("Transaction not found or changed. Review history.");
 if(debtPaymentLinked(t))return openLinkedDebtPayment(t);
 if(t.type==="transfer")openCashFlowTransfer(id);else openCashFlowTransactionForm(id);
}
async function deleteCashFlowTransaction(id){
 if(cfTransactionSaving)return;
 const scope=cfScope,review=cfTransactionReview;
 let state;try{state=cfReadTransactionState(scope)}catch(error){return lifeToast("Could not read finance records. Nothing was deleted.")}
 const old=cfUniqueTransaction(state.space,id),fingerprint=cfTransactionFingerprint(old);
 if(debtPaymentLinked(old))return lifeToast("Linked debt payments cannot be deleted here. Open the payment for reviewed undo.");
 const stale=()=>cfBlockTransactionReview(review,"Transaction changed. Nothing was deleted. Review the latest record.");
 if(!old||review&&(!cfReviewIsLive(review)||review.id!==String(id)||review.blocked||review.fingerprint!==fingerprint))return stale();
 if(!await lifeConfirm("Delete this transaction? This cannot be undone.","Delete transaction?"))return;
 if(storageGet(KEY_LOGIN)!=="true"||cfScope!==scope||review&&!cfReviewIsLive(review))return stale();
 try{state=cfReadTransactionState(scope)}catch(error){return stale()}
 if(debtPaymentLinked(cfUniqueTransaction(state.space,id))||cfTransactionFingerprint(cfUniqueTransaction(state.space,id))!==fingerprint)return stale();
 state.space.transactions=state.space.transactions.filter(t=>String(t.id)!==String(id));
 const result=cfPersistTransactionState(state);
 if(result==="saved"){
  cfCloseModal();renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();
  if(old.receiptId)await cfDeleteUnreferencedReceipt(old.receiptId);
 }else if(result==="failed")lifeToast("Could not save your finance records. Device storage may be full.");
 else if(result==="conflict")stale();
 else cfBlockTransactionReview(review,"Deletion could not be confirmed. Review the latest records before retrying.");
}
/* ACCOUNT MANAGEMENT */
let cfManagedAccountId=null,cfAccountAmountsHidden=false,cfHistoryReturn="cashflow";
const CF_ACCOUNT_GROUPS=["Bank","Cash","E-wallet","Savings","Other"];
function cfAccountType(a){return CF_ACCOUNT_GROUPS.includes(a.type)?a.type:"Other"}
function cfAccountIcon(type){
 const paths={Bank:'<path d="M3 9l9-5 9 5M4 10v10m16-10v10M8 11v7m8-7v7M3 20h18"/>',Cash:'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9h1m10 6h1"/>',"E-wallet":'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M10 17h4M10 7h4"/>',Savings:'<circle cx="12" cy="12" r="8"/><path d="M12 7v10m-3-8h5a2 2 0 0 1 0 4h-4a2 2 0 0 0 0 4h5"/>',Other:'<rect x="4" y="6" width="16" height="12" rx="3"/><path d="M4 10h16m-13 4h4"/>'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[type]||paths.Other)+'</svg>';
}
function cfTransactionLinked(t,name){return t.account===name||(t.type==="transfer"&&t.toAccount===name)}
function cfTransferValid(t,space){
 const cents=Math.round(t.amount*100);
 return t.type==="transfer"&&typeof t.account==="string"&&typeof t.toAccount==="string"&&t.account!==t.toAccount&&space.accounts.some(a=>a.name===t.account)&&space.accounts.some(a=>a.name===t.toAccount)&&Number.isSafeInteger(cents)&&cents>0&&Math.abs(t.amount*100-cents)<0.0001&&lifeValidDate(t.date);
}
function cfAccountStats(space,a,asOf=cfToday()){
 const rows=cfLedgerSnapshot(space,asOf||cfToday()).all;
 return rows.find(r=>a.id!==undefined&&String(r.id)===String(a.id))||rows.find(r=>r.name===a.name)||{balance:0,balanceSen:0n,monthIncome:0,monthIncomeSen:0n,monthExpense:0,monthExpenseSen:0n,count:0,futureCount:0};
}
function cfAccountOverview(space,asOf=cfToday()){return cfLedgerSnapshot(space,asOf)}
async function openCashFlowTransfer(id=null,presetId=null){
 const scope=cfScope;let state;try{state=cfReadTransactionState(scope)}catch(error){return lifeToast("Could not read finance records.")}
 const space=state.space,old=id==null?null:cfUniqueTransaction(space,id);
 if(debtPaymentLinked(old))return openLinkedDebtPayment(old);
 if(id!=null&&(!old||old.type!=="transfer"))return lifeToast("Transfer not found or changed.");
 if(old&&[old.account,old.toAccount].some(name=>cfAccountIdentity(space,name).kind!=="account"))return lifeToast("Original transfer account unavailable or ambiguous. Review account history before editing.");
 const review=cfNewTransactionReview(state,old,"transfer",null,presetId);
 const eligible=space.accounts.filter(a=>!a.archived||(old&&(a.name===old.account||a.name===old.toAccount)));
 if(eligible.length<2)return lifeToast("Add or restore a second account first.");
 const first=old?.account||eligible.find(a=>String(a.id)===String(presetId))?.name||eligible[0].name,second=old?.toAccount||eligible.find(a=>a.name!==first)?.name;
 const opts=(value)=>eligible.map(a=>'<option value="'+cfEscape(a.name)+'" '+(a.name===value?"selected":"")+'>'+cfEscape(a.name)+(a.archived?" (archived)":"")+'</option>').join("");
 cfShowModal(old?"Edit transfer":"Record transfer",'<form id="cfTransferForm"><p class="small">Record money moved between your own accounts in this financial space. This does not send money or count as income or spending.</p><div class="cashflow-form-grid"><div class="field full-width"><label>From account</label><select id="cfTransferFrom">'+opts(first)+'</select></div><div class="field full-width"><label>To account</label><select id="cfTransferTo">'+opts(second)+'</select></div><div class="field"><label>Amount (RM)</label><input id="cfTransferAmount" type="number" min="0.01" step="0.01" required value="'+cfEscape(old?.amount??"")+'" placeholder="0.00"></div><div class="field"><label>Date</label><input id="cfTransferDate" type="date" required value="'+cfEscape(old?.date||cfToday())+'"></div><div class="field full-width"><label>Description</label><input id="cfTransferTitle" maxlength="80" required value="'+cfEscape(old?.title||"Account transfer")+'"></div><div class="field full-width"><label>Notes (optional)</label><input id="cfTransferNote" maxlength="200" value="'+cfEscape(old?.note||"")+'"></div></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button>'+(old?'<button type="button" class="danger" data-transaction-id="'+cfEscape(String(old.id))+'" onclick="deleteCashFlowTransaction(this.dataset.transactionId)">Delete</button>':"")+'</div></form>');
 review.form=document.getElementById("cfTransferForm");cfTransactionReview=review;
 review.form.addEventListener("submit",event=>{
  event.preventDefault();if(cfTransactionSaving||review.blocked||!cfReviewIsLive(review))return;
  const value=key=>document.getElementById(key).value,from=value("cfTransferFrom"),to=value("cfTransferTo"),amount=cfExactTransactionAmount(value("cfTransferAmount"));
  const tx={...old,id:old?.id??("transfer-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),type:"transfer",title:value("cfTransferTitle").trim(),account:from,toAccount:to,amount,date:document.getElementById("cfTransferDate").dataset.lifeDateValue||value("cfTransferDate"),category:null,recurring:false,note:value("cfTransferNote").trim()};
  let latest;try{latest=cfReadTransactionState(scope)}catch(error){return cfBlockTransactionReview(review,"Current finance records could not be checked. Review before saving.")}
  if(debtPaymentLinked(cfUniqueTransaction(latest.space,review.id))||!cfReviewedRecordMatches(review,latest)||!cfReviewedAccount(review,latest.space,from,!!old&&old.account===from)||!cfReviewedAccount(review,latest.space,to,!!old&&old.toAccount===to))return cfBlockTransactionReview(review,"Transfer or account changed. Review the latest records before saving.");
  if(!tx.title||amount===null||!cfTransferValid(tx,latest.space))return lifeToast("Choose two different eligible accounts, a date and an exact amount (up to 2 decimals).");
  if(old){const i=latest.space.transactions.findIndex(t=>String(t.id)===review.id);latest.space.transactions[i]=tx}
  else{if(latest.space.transactions.some(t=>String(t.id)===String(tx.id)))return cfBlockTransactionReview(review,"Transfer reference changed. Review the latest records.");latest.space.transactions.push(tx)}
  const result=cfPersistTransactionState(latest);
  if(result==="saved"){cfCloseModal();renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();lifeToast("Transfer recorded. No money was moved by the app.")}
  else if(result==="failed")lifeToast("Could not save your finance records. Device storage may be full.");
  else cfBlockTransactionReview(review,"Save could not be confirmed or finance changed. Review the latest records before retrying.");
 });
}
function cfBalanceDifference(recorded,statement){return cfSenNumber((cfToSen(statement)||0n)-(cfToSen(recorded)||0n))}
async function cfCompareManagedBalance(){
 const context=cfAccountActionContext();if(!context)return cfAccountActionStale();
 const {scope,managed:id}=context,data=cfLoad(),a=cfAccountActionRow(data[scope],id);if(!cfReadSnapshots.has(data)||!a)return cfAccountActionStale();
 const result=await lifeAskForm("Compare statement balance",[{label:"Statement date",type:"date",value:cfToday(),required:true},{label:"Actual balance (RM)",type:"number",step:"0.01",value:"",required:true,placeholder:"Enter your bank or cash balance"}],"Compare");
 if(!result)return;const amount=Number(result[1]),date=result[0];
 if(!lifeValidDate(date)||date>cfToday()||!result[1].trim()||!Number.isFinite(amount)||Math.abs(amount)>1000000000)return lifeToast("Enter a valid statement date and balance.");
 if(!cfAccountActionLive(context))return cfAccountActionStale();
 const latest=cfLoad(),current=latest[scope],account=cfAccountActionRow(current,id);if(!cfReadSnapshots.has(latest)||!account||JSON.stringify(account)!==JSON.stringify(a))return cfAccountActionStale();
 const recorded=cfAccountStats(current,account,date).balanceSen,diff=(cfToSen(amount)||0n)-recorded;
 lifeOpenDialog("Balance check",'<p class="small">'+cfEscape(account.name)+' · '+cfEscape(plannerDateText(date))+'</p><div class="account-overview-split"><div><span>Recorded balance</span><strong>'+cfSenMoney(recorded)+'</strong></div><div><span>Actual balance</span><strong>'+cfSenMoney(cfToSen(amount)||0n)+'</strong></div></div><p class="account-overview-balance">'+(diff===0n?"Balances match":cfSenMoney(diff<0n?-diff:diff)+" difference")+'</p><p class="small">'+(diff===0n?"No difference found in the recorded total. This does not verify individual transactions.":diff>0n?"Actual balance is higher. Review missing income or transfers, duplicate expenses, and the opening balance.":"Actual balance is lower. Review missing expenses or transfers, duplicate income, and the opening balance.")+' Opening balance is carried in without a recorded date. Nothing was changed. Use account history to review. </p><button type="button" class="secondary full" onclick="lifeCloseDialog(null)">Done</button>');
}
function cfDisplayAccountMoney(value){return cfAccountAmountsHidden?"••••":cfMoney(value)}
function cfDisplaySen(sen){return cfAccountAmountsHidden?"••••":cfSenMoney(sen)}
function cfToggleAccountAmounts(){cfAccountAmountsHidden=!cfAccountAmountsHidden;renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager()}
function cfAccountRow(a){
 return '<button type="button" class="account-row" data-account-id="'+cfEscape(a.id)+'" onclick="openCashFlowAccountManager(this.dataset.accountId)"><span class="account-type-icon">'+cfAccountIcon(cfAccountType(a))+'</span><span class="account-row-name"><strong>'+cfEscape(a.name)+'</strong><small>'+a.count+' through today'+(a.futureCount?' · '+a.futureCount+' future':'')+'</small></span><strong class="account-row-balance '+(a.balanceSen<0n?"cf-negative":"")+'">'+cfDisplaySen(a.balanceSen)+'</strong><span aria-hidden="true" class="account-chevron">›</span></button>';
}
function renderCashFlowAccounts(space=cfSpace(),asOf=cfToday(),overview=cfAccountOverview(space,asOf)){
 const target=document.getElementById("cfAccountList");
 if(!target)return;
 const summary=document.getElementById("cfAccountOverview");
 summary.innerHTML='<div class="account-overview-title"><span class="small">Active account balance · today</span><button type="button" class="account-privacy" onclick="cfToggleAccountAmounts()" aria-pressed="'+cfAccountAmountsHidden+'">'+(cfAccountAmountsHidden?"Show balances":"Hide balances")+'</button></div><strong class="account-overview-balance '+(overview.netSen<0n?"cf-negative":"")+'">'+cfDisplaySen(overview.netSen)+'</strong><div class="account-overview-split"><div><span>Positive balances</span><strong>'+cfDisplaySen(overview.positiveSen)+'</strong></div><div><span>Negative balances</span><strong class="cf-negative">'+cfDisplaySen(overview.negativeSen)+'</strong></div></div><small class="small">'+overview.active.length+' active account(s) · Archived: '+cfDisplaySen(overview.archivedSen)+' · Unassigned net: '+cfDisplaySen(overview.unassignedSen)+' · '+overview.futureCount+' future records excluded from actuals, not from history.</small>';
 const groups=CF_ACCOUNT_GROUPS.map(type=>{
  const members=overview.active.filter(a=>cfAccountType(a)===type);if(!members.length)return "";
  const total=members.reduce((sum,a)=>sum+a.balanceSen,0n);
  return '<details class="account-group" open><summary><span>'+cfEscape(type)+' <small>'+members.length+'</small></span><strong>'+cfDisplaySen(total)+'</strong></summary><div class="account-group-rows">'+members.map(cfAccountRow).join("")+'</div></details>';
 }).join("");
 target.innerHTML=(groups||cfEmpty("Add an account to start tracking balances."))+(overview.archived.length?'<details class="account-group"><summary><span>Archived <small>'+overview.archived.length+'</small></span><strong>View</strong></summary><div class="account-group-rows">'+overview.archived.map(cfAccountRow).join("")+'</div></details>':"");
}
function openCashFlowAccountManager(id){cfManagedAccountId=String(id);renderCashFlowAccountManager();showScreen("cashFlowAccountManagerScreen")}
function closeCashFlowAccountManager(){cfManagedAccountId=null;showScreen("cashFlowScreen");setCashFlowTab("accounts")}
function managedAccount(){return (cfSpace().accounts||[]).find(a=>String(a.id)===String(cfManagedAccountId))}
function renderCashFlowAccountManager(){
 const space=cfSpace(),account=managedAccount();
 if(!account){closeCashFlowAccountManager();return}
 const stats=cfAccountStats(space,account),archived=!!account.archived;
 document.getElementById("cfAccountManagerDetails").innerHTML='<div class="account-overview-card"><div class="account-manager-identity"><span class="account-type-icon large">'+cfAccountIcon(cfAccountType(account))+'</span><div><h2>'+cfEscape(account.name)+'</h2><p class="small">'+cfEscape(account.type||"Account")+(archived?" · Archived":" · Active")+'</p></div><button type="button" class="account-privacy" onclick="cfToggleAccountAmounts()">'+(cfAccountAmountsHidden?"Show":"Hide")+'</button></div><span class="small">Tracked balance · today</span><strong class="account-overview-balance '+(stats.balanceSen<0n?"cf-negative":"")+'">'+cfDisplaySen(stats.balanceSen)+'</strong><div class="account-overview-split"><div><span>Income this month</span><strong class="planner-positive">'+cfDisplaySen(stats.monthIncomeSen)+'</strong></div><div><span>Expenses this month</span><strong class="cf-negative">'+cfDisplaySen(stats.monthExpenseSen)+'</strong></div></div><p class="small" style="margin:0">'+stats.count+' record(s) through today · '+stats.futureCount+' future excluded · Manual ledger, not a connected bank balance.</p></div><div class="account-action-stack">'+(archived?'<button type="button" class="primary full" onclick="manageArchiveCashFlowAccount()">Restore account</button>':'<button type="button" class="primary full" onclick="addManagedAccountTransaction()">＋ Add transaction</button><button type="button" class="secondary full" onclick="openCashFlowTransfer(null,cfManagedAccountId)">⇄ Transfer</button><button type="button" class="secondary full" onclick="openManagedStatement()">Upload statement</button>')+'<button type="button" class="secondary full" onclick="cfCompareManagedBalance()">Compare statement balance</button><button type="button" class="secondary full" onclick="viewManagedAccountHistory()">View account transactions ›</button></div><div class="cashflow-panel"><div class="section-heading"><h2>Manage account</h2></div><div class="account-action-stack"><button type="button" class="secondary" onclick="manageEditCashFlowAccount()">Edit account</button>'+(archived?'':'<button type="button" class="secondary" onclick="manageArchiveCashFlowAccount()">Archive account</button>')+'<button type="button" class="danger" onclick="manageDeleteCashFlowAccount()">Delete account</button></div><p class="small" style="margin:12px 0 0">Archiving hides an inactive account from active balance totals and new entries. All linked transactions remain in your history.</p></div>';
}
/* LOCAL ACCOUNT STATEMENT IMPORT */
const CF_STATEMENT_MAX_BYTES=1024*1024,CF_STATEMENT_MAX_ROWS=500;
let cfStatementDraft=null;
function cfStatementCSV(text){
 if(typeof text!=="string"||text.length>CF_STATEMENT_MAX_BYTES||/[\u0000\ufffd]/.test(text))throw Error("Choose a valid UTF-8 CSV file of up to 1 MB.");
 text=text.replace(/^\ufeff/,"");
 const rows=[];let row=[],field="",quoted=false,closed=false;
 const pushField=()=>{if(field.length>2000)throw Error("A CSV cell is too long.");row.push(field);if(row.length>60)throw Error("Too many CSV columns.");field="";closed=false};
 const pushRow=()=>{pushField();if(row.some(v=>v.trim())){rows.push(row);if(rows.length>CF_STATEMENT_MAX_ROWS+1)throw Error("Use a CSV with up to 500 transactions at a time.")}row=[]};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
  if(c===','){pushField();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;pushRow();continue}
  if(closed)throw Error("CSV has text after a closing quote.");
  if(c==='"'){if(field!=="")throw Error("CSV contains an unexpected quote.");quoted=true;continue}
  field+=c;
 }
 if(quoted)throw Error("CSV contains an unclosed quote.");
 if(row.length||field||closed)pushRow();
 if(rows.length<2||rows[0].length<3)throw Error("CSV needs a header and at least one transaction.");
 if(rows.some(r=>r.length!==rows[0].length))throw Error("CSV rows must have the same number of columns as the header.");
 return rows;
}
function cfStatementSourceAccount(rows){
 // When a file identifies its source account, never silently combine several
 // accounts into the selected ledger. Do not persist the source identifier.
 const names=rows[0].map((h,i)=>/^(account|accountname|accountnumber|accountno|accountid)$/.test(h.trim().toLowerCase().replace(/[^a-z0-9]/g,""))?i:-1).filter(i=>i>=0);
 for(const col of names){
  const values=new Set(rows.slice(1).map(row=>row[col].trim()).filter(Boolean));
  if(values.size>1)throw Error("This CSV contains multiple source accounts. Split it into one statement per account.");
 }
 return names.length>0;
}
function cfStatementDate(value,order){
 const s=value.trim();let result=s;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)){
  const m=s.match(/^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/);
  if(!m||!["dmy","mdy"].includes(order))return null;
  const day=order==="dmy"?m[1]:m[3],month=order==="dmy"?m[3]:m[1];
  result=m[4]+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0");
 }
 return cfLedgerDate(result)&&result>="1900-01-01"&&result<=cfToday()?result:null;
}
function cfStatementSen(value,allowSigned=false){
 let s=value.trim();if(s==="")return 0n;
 let negative=false;
 if(allowSigned&&/^\(.*\)$/.test(s)){negative=true;s=s.slice(1,-1)}
 else if(allowSigned&&/^[+-]/.test(s)){negative=s[0]==="-";s=s.slice(1)}
 s=s.replace(/^RM\s*/i,"").trim();
 if(s.length>24||!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s))return null;
 const [whole,fraction=""]=s.replace(/,/g,"").split("."),sen=BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0")||"0");
 if(sen>BigInt(Number.MAX_SAFE_INTEGER)||cfToSen(Number(sen)/100)!==sen)return null;
 return negative?-sen:sen;
}
function cfStatementParse(rows,mapping,order,mode){
 const columns=[mapping.date,mapping.title,...(mode==="split"?[mapping.debit,mapping.credit]:mode==="type"?[mapping.amount,mapping.type]:[mapping.amount])];
 if(!["split","type","signed","signed-reverse"].includes(mode)||!columns.every(i=>Number.isInteger(i)&&i>=0&&i<rows[0].length)||new Set(columns).size!==columns.length)throw Error("Choose distinct columns for the date, description and amount.");
 return rows.slice(1).map((row,index)=>{
  const date=cfStatementDate(row[mapping.date],order),title=row[mapping.title].trim().replace(/\s+/g," ");
  let type=null,sen=null;
  if(mode==="split"){const debit=cfStatementSen(row[mapping.debit]),credit=cfStatementSen(row[mapping.credit]);if(debit!==null&&credit!==null&&((debit>0n&&credit===0n)||(credit>0n&&debit===0n))){type=debit>0n?"expense":"income";sen=debit+credit}}
  else if(mode==="type"){const raw=row[mapping.type].trim().toLowerCase();type=["income","credit","cr"].includes(raw)?"income":["expense","debit","dr"].includes(raw)?"expense":null;sen=cfStatementSen(row[mapping.amount])}
  else{const n=cfStatementSen(row[mapping.amount],true);if(n!==null&&n!==0n){type=(n>0n)===(mode==="signed")?"income":"expense";sen=n<0n?-n:n}}
  const problem=!date?"Invalid or future date":!title||title.length>80?"Description must be 1–80 characters":!type||sen===null||sen<=0n?"Invalid amount or direction (transfers need manual review)":null;
  return {index:index+1,date,title,type,sen,problem};
 });
}
function cfStatementAccount(state,id){
 const account=state.space.accounts.find(a=>String(a.id)===String(id));
 if(!account||!account.name||account.archived)return null;
 const identity=cfAccountIdentity(state.space,account.name);
 return identity.kind==="account"?identity:null;
}
function cfStatementDuplicate(row,space,account,seen){
 if(row.problem)return "";
 const key=JSON.stringify([row.date,row.type,String(row.sen)]),repeat=seen.has(key);seen.add(key);
 const matching=space.transactions.some(t=>t.date===row.date&&cfToSen(t.amount)===row.sen&&(
 (t.type===row.type&&t.account===account)||(t.type==="transfer"&&(row.type==="expense"?t.account===account:t.toAccount===account))));
 return matching?"Possible existing transaction or transfer":repeat?"Same date, direction and amount in this file":"";
}
function cfStatementReview(state,draft,rows){
 const account=cfStatementAccount(state,draft.account.id);
 if(JSON.stringify(account)!==JSON.stringify(draft.account))throw Error("Account changed. Reopen its statement upload.");
 const seen=new Set();
 return rows.map(row=>({...row,warning:cfStatementDuplicate(row,state.space,account.name,seen)}));
}
function cfStatementCategoryValid(space,row,category){
 return category===null||(["income","expense"].includes(row.type)&&!row.problem&&typeof category==="string"&&cfGetCategories(row.type,space).includes(category));
}
function cfStatementLive(draft){
 return draft&&cfStatementDraft===draft&&draft.form?.isConnected&&storageGet(KEY_LOGIN)==="true"&&storageGet(KEY_ACCOUNT)===draft.auth&&cfScope===draft.scope&&String(cfManagedAccountId)===draft.account.id&&activeScreenId==="cashFlowAccountManagerScreen";
}
function openManagedStatement(){
 let state,account;try{state=cfReadTransactionState(cfScope);account=cfStatementAccount(state,cfManagedAccountId)}catch(error){}
 if(!account||storageGet(KEY_LOGIN)!=="true")return lifeToast("Choose an active, unambiguous account.");
 const draft={scope:cfScope,account,auth:storageGet(KEY_ACCOUNT),form:null,rows:null,review:null,loading:0,busy:false,readAbort:null,pdf:false};cfStatementDraft=draft;
 cfShowModal("Upload statement",'<div id="cfStatementForm"><p class="small"><strong>'+cfEscape(account.name)+'</strong> · '+cfEscape(cfScope==="personal"?"Personal":"Business")+'</p><p class="small">Choose CSV (UTF-8, up to 1 MB) or text PDF (up to 10 MB, 40 pages). File stays on this device. Scanned PDFs, password-protected files and unknown layouts are not supported yet; use CSV if reading fails. Use only the statement for this account and RM currency.</p><div class="field"><label for="cfStatementFile">Statement file</label><input id="cfStatementFile" type="file" accept=".csv,text/csv,.pdf,application/pdf" onchange="cfStatementRead(event)"></div><div id="cfStatementMapping"></div><div id="cfStatementPDFText"></div><p class="small" id="cfStatementStatus" role="status"></p><div id="cfStatementPreview"></div><button type="button" class="secondary full" onclick="cfCloseModal()">Close</button></div>');
 draft.form=document.getElementById("cfStatementForm");
}
async function cfStatementRead(event){
 const draft=cfStatementDraft;if(!cfStatementLive(draft))return;
 draft.readAbort?.abort();const controller=new AbortController();draft.readAbort=controller;
 const file=event.target.files?.[0],token=++draft.loading;
 draft.rows=null;draft.review=null;draft.pdf=false;document.getElementById("cfStatementMapping").innerHTML="";document.getElementById("cfStatementPreview").innerHTML="";document.getElementById("cfStatementPDFText").innerHTML="";
 const status=document.getElementById("cfStatementStatus");status.textContent="";
 if(!file)return;
 const pdf=/\.pdf$/i.test(file.name),csv=/\.csv$/i.test(file.name);
 if((!pdf&&!csv)||file.size>(pdf?10*1024*1024:CF_STATEMENT_MAX_BYTES)){status.textContent="Choose a CSV up to 1 MB or PDF up to 10 MB.";event.target.value="";return}
 status.textContent=pdf?"Reading PDF locally…":"Reading CSV locally…";
 try{
  let rows,result=null;
  if(pdf){
   const reader=await import(new URL("assets/statement-pdf.mjs",document.baseURI).href);
   result=await reader.readStatementPDF(file,controller.signal);rows=result.rows;
  }else rows=cfStatementCSV(await file.text());
  if(!cfStatementLive(draft)||draft.loading!==token||controller.signal.aborted)return;
  const hasSource=cfStatementSourceAccount(rows);draft.rows=rows;cfStatementMapping(draft);
  status.textContent=rows.length-1+" transaction row(s) loaded. Check the columns below."+(hasSource?" The CSV has a source-account column; confirm it belongs to "+draft.account.name+".":"");
  if(result){
   draft.pdf=true;const host=document.getElementById("cfStatementPDFText"),details=document.createElement("details"),summary=document.createElement("summary"),raw=document.createElement("pre");
   summary.textContent="Review extracted PDF text";raw.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto;padding:8px;font-size:12px";raw.textContent=result.text;
   details.append(summary,raw);host.append(details);
   status.textContent+=" PDF extraction is provisional. "+result.ignored+" non-table line(s) omitted; compare the original statement and totals before importing.";
  }
 }catch(error){if(cfStatementLive(draft)&&draft.loading===token&&!controller.signal.aborted)status.textContent=error.message||"Could not read statement."}
}
function cfStatementMapping(draft){
 const header=draft.rows[0],normalized=header.map(h=>h.trim().toLowerCase().replace(/[^a-z0-9]/g,""));
 const guess=aliases=>{const found=normalized.map((h,i)=>aliases.includes(h)?i:-1).filter(i=>i>=0);return found.length===1?found[0]:-1};
 const select=(id,label,aliases)=>'<div class="field"><label for="cfStatement'+id+'">'+label+'</label><select id="cfStatement'+id+'" onchange="cfStatementInvalidate()"><option value="">Choose column</option>'+header.map((h,i)=>'<option value="'+i+'" '+(guess(aliases)===i?"selected":"")+'>'+cfEscape(h.trim()||"Column "+(i+1))+'</option>').join("")+'</select></div>';
 const split=guess(["debit","debitamount","withdrawal","withdrawals","moneyout"])>=0&&guess(["credit","creditamount","deposit","deposits","moneyin"])>=0,typed=guess(["type","direction","transactiontype"])>=0;
 document.getElementById("cfStatementMapping").innerHTML='<p class="small">Confirm how the statement labels incoming and outgoing money. Transfers between your own accounts should be excluded and recorded through Transfer.</p><div class="field"><label for="cfStatementOrder">Date format (non-ISO)</label><select id="cfStatementOrder" onchange="cfStatementInvalidate()"><option value="dmy">DD/MM/YYYY</option><option value="mdy">MM/DD/YYYY</option></select></div><div class="field"><label for="cfStatementMode">Amount format</label><select id="cfStatementMode" onchange="cfStatementModeChanged()"><option value="split" '+(split?"selected":"")+'>Separate debit and credit</option><option value="type" '+(!split&&typed?"selected":"")+'>Amount and type column</option><option value="signed" '+(!split&&!typed?"selected":"")+'>Signed amount: + income, − expense</option><option value="signed-reverse">Signed amount: + expense, − income</option></select></div>'+select("Date","Date column",["date","transactiondate","postingdate","valuedate"])+select("Title","Description column",["description","details","transactiondescription","narrative","merchant","particulars"])+
 '<div id="cfStatementSplitFields">'+select("Debit","Debit column",["debit","debitamount","withdrawal","withdrawals","moneyout"])+select("Credit","Credit column",["credit","creditamount","deposit","deposits","moneyin"])+'</div><div id="cfStatementAmountFields">'+select("Amount","Amount column",["amount","amountrm","transactionamount"])+'</div><div id="cfStatementTypeFields">'+select("Type","Type column",["type","direction","transactiontype"])+'</div><button type="button" class="primary full" onclick="cfStatementPreview()">Review transactions</button>';
 cfStatementModeChanged();
}
function cfStatementInvalidate(){
 if(cfStatementDraft)cfStatementDraft.review=null;
 const preview=document.getElementById("cfStatementPreview");if(preview)preview.innerHTML="";
}
function cfStatementModeChanged(){
 cfStatementInvalidate();const mode=document.getElementById("cfStatementMode")?.value;
 for(const [id,hidden] of [["SplitFields",mode!=="split"],["AmountFields",mode==="split"],["TypeFields",mode!=="type"]])document.getElementById("cfStatement"+id).hidden=hidden;
}
function cfStatementPreview(){
 const draft=cfStatementDraft;if(!cfStatementLive(draft)||!draft.rows)return;
 const value=id=>document.getElementById("cfStatement"+id).value,idx=id=>value(id)===""?-1:Number(value(id)),status=document.getElementById("cfStatementStatus");
 try{
  const state=cfReadTransactionState(draft.scope);
  const rows=cfStatementParse(draft.rows,{date:idx("Date"),title:idx("Title"),debit:idx("Debit"),credit:idx("Credit"),amount:idx("Amount"),type:idx("Type")},value("Order"),value("Mode"));
  draft.review=cfStatementReview(state,draft,rows);draft.categories=new Map();status.textContent="Review every row before importing.";
  cfStatementRenderReview(draft);
 }catch(error){cfStatementInvalidate();status.textContent=error.message||"Could not prepare preview."}
}
function cfStatementRenderReview(draft){
 const rows=draft.review,valid=rows.filter(r=>!r.problem),warnings=valid.filter(r=>r.warning);
 document.getElementById("cfStatementPreview").innerHTML='<div class="cashflow-panel"><h3>Import preview</h3><p class="small">'+valid.length+' valid · '+warnings.length+' possible duplicates · '+(rows.length-valid.length)+' invalid. Possible duplicates start unchecked. No balance or existing transaction is overwritten.</p><p class="small">Uncheck any transfers, incorrect rows or transactions already recorded under another name. Choose categories for individual rows or leave them uncategorized.</p>'+
 rows.map(r=>'<div style="border-bottom:1px solid var(--border);padding:8px 0"><label style="display:flex;gap:10px;align-items:flex-start;padding:0;overflow-wrap:anywhere"><input style="width:auto;flex-shrink:0" type="checkbox" data-statement-index="'+r.index+'" '+(r.problem?"disabled":r.warning?"":"checked")+' onchange="cfStatementUpdateTotal()"><span style="flex:1;min-width:0"><strong>'+cfEscape(r.title||"Row "+r.index)+'</strong><small class="small" style="display:block">'+cfEscape(r.date?plannerDateText(r.date):"Unknown date")+' · '+cfEscape(r.type?(r.type==="expense"?"Expense":"Income"):"Unknown direction")+(r.sen!==null&&r.sen>0n?" · "+cfEscape(cfSenMoney(r.sen)):"")+'</small>'+(r.problem||r.warning?'<small class="small" style="display:block">'+cfEscape(r.problem||r.warning)+'</small>':"")+'</span></label>'+(!r.problem?'<button type="button" class="secondary" style="margin:6px 0 0 28px;max-width:calc(100% - 28px);overflow-wrap:anywhere" data-statement-category="'+r.index+'" aria-label="Category for row '+r.index+'" onclick="cfStatementChooseCategory('+r.index+')">'+cfEscape(draft.categories?.get(r.index)||"Uncategorized")+'</button>':"")+'</div>').join("")+(draft.pdf?'<label style="display:flex;align-items:flex-start;gap:8px;padding:10px 0"><input id="cfStatementPDFChecked" type="checkbox" style="width:auto;flex-shrink:0" onchange="cfStatementUpdateTotal()"><span class="small">I compared these dates, amounts and transaction directions with the original PDF and reviewed omitted lines and transfers.</span></label>':"")+'<p class="small" id="cfStatementTotal" role="status"></p><button type="button" class="save-button full" id="cfStatementImport" onclick="cfStatementImport()">Import selected</button></div>';
 cfStatementUpdateTotal();
}
async function cfStatementChooseCategory(index){
 const draft=cfStatementDraft,review=draft?.review,row=review?.find(r=>r.index===index);
 if(!cfStatementLive(draft)||draft.busy||!row||row.problem)return;
 try{
  const state=cfReadTransactionState(draft.scope);
  if(JSON.stringify(cfStatementAccount(state,draft.account.id))!==JSON.stringify(draft.account))throw Error("Account changed. Reopen its statement upload.");
  const categories=cfGetCategories(row.type,state.space),previous=draft.categories?.get(index)||"";
  const choice=await lifeAskForm("Transaction category",[{label:"Category",type:"select",value:categories.includes(previous)?previous:"",options:[{value:"",label:"Uncategorized"},...categories.map(c=>({value:c,label:c}))]}],"Save");
  if(!choice||!cfStatementLive(draft)||draft.review!==review||draft.busy)return;
  const next=choice[0]||null,latest=cfReadTransactionState(draft.scope);
  if(!cfStatementCategoryValid(latest.space,row,next))throw Error("Category changed. Choose again.");
  if(next===null)draft.categories.delete(index);else draft.categories.set(index,next);
  const button=draft.form.querySelector('[data-statement-category="'+index+'"]');if(button)button.textContent=next||"Uncategorized";
 }catch(error){lifeToast(error.message||"Could not choose category.")}
}
function cfStatementSelected(draft){
 return [...draft.form.querySelectorAll("[data-statement-index]:checked:not(:disabled)")].map(el=>Number(el.dataset.statementIndex));
}
function cfStatementUpdateTotal(){
 const draft=cfStatementDraft;if(!cfStatementLive(draft)||!draft.review)return;
 const ids=new Set(cfStatementSelected(draft)),rows=draft.review.filter(r=>ids.has(r.index)&&!r.problem);
 const income=rows.filter(r=>r.type==="income").reduce((n,r)=>n+r.sen,0n),expense=rows.filter(r=>r.type==="expense").reduce((n,r)=>n+r.sen,0n);
 document.getElementById("cfStatementTotal").textContent=rows.length+" selected · Income "+cfSenMoney(income)+" · Expenses "+cfSenMoney(expense);
 document.getElementById("cfStatementImport").disabled=!rows.length||draft.busy||(draft.pdf&&!document.getElementById("cfStatementPDFChecked")?.checked);
}
async function cfStatementImport(){
 const draft=cfStatementDraft;if(!cfStatementLive(draft)||!draft.review||draft.busy||(draft.pdf&&!document.getElementById("cfStatementPDFChecked")?.checked))return;
 const selected=cfStatementSelected(draft),review=draft.review,rows=review.filter(r=>selected.includes(r.index)&&!r.problem);
 if(!rows.length)return;
 const warningCount=rows.filter(r=>r.warning).length,categoryChoices=rows.map(r=>draft.categories?.get(r.index)||null);
 draft.busy=true;cfStatementUpdateTotal();
 try{
  if(!await lifeConfirm("Import "+rows.length+" selected transaction(s) into "+draft.account.name+"?"+(warningCount?" "+warningCount+" possible duplicate(s) are selected. Confirm only if they are genuinely separate transactions.":"")+" This records local history only; no money is moved.","Import statement?"))return;
  if(!cfStatementLive(draft)||draft.review!==review||(draft.pdf&&!document.getElementById("cfStatementPDFChecked")?.checked)||JSON.stringify(selected)!==JSON.stringify(cfStatementSelected(draft)))return lifeToast("Review changed. Nothing was imported.");
  const state=cfReadTransactionState(draft.scope),latest=cfStatementReview(state,draft,review);
  if(latest.some((r,i)=>r.warning!==review[i].warning)){
   draft.review=latest;cfStatementRenderReview(draft);return lifeToast("Existing records changed. Review the refreshed duplicate warnings before importing.");
  }
  if(rows.some((r,i)=>!cfStatementCategoryValid(state.space,r,categoryChoices[i]))){
   for(const r of rows)if(!cfStatementCategoryValid(state.space,r,draft.categories?.get(r.index)||null))draft.categories.delete(r.index);
   cfStatementRenderReview(draft);return lifeToast("A category changed. Review the refreshed categories before importing.");
  }
  const ids=new Set(state.space.transactions.map(t=>String(t.id)));
  const additions=rows.map((r,i)=>{
   let id;do{id="statement-"+crypto.randomUUID()}while(ids.has(id));ids.add(id);
   return {id,type:r.type,amount:Number(r.sen)/100,title:r.title,category:categoryChoices[i],account:draft.account.name,date:r.date,recurring:false,note:""};
  });
  state.space.transactions.push(...additions);
  const result=cfPersistTransactionState(state);
  if(result==="saved"){cfCloseModal();renderCashFlow();if(activeScreenId==="cashFlowAccountManagerScreen")renderCashFlowAccountManager();lifeToast(additions.length+" transaction(s) imported.")}
  else if(result==="failed")lifeToast("Could not save. Your review is kept; check device storage.");
  else{cfStatementInvalidate();lifeToast("Import could not be confirmed or records changed. Review history before preparing another import.")}
 }catch(error){lifeToast("Import stopped. "+(error.message||"Review the account and records again."))}
 finally{draft.busy=false;if(cfStatementLive(draft)&&draft.review)cfStatementUpdateTotal()}
}
function addManagedAccountTransaction(){
 const a=managedAccount();if(!a||a.archived)return;
 openCashFlowTransactionForm(null,undefined,a.id);
}
function viewManagedAccountHistory(){
 const a=managedAccount();if(a)openCashFlowHistory(a.id,"account");
}
// An account dialog belongs to the precise signed-in profile, scope and
// visible route that opened it. Do not reinterpret a late confirmation.
function cfAccountActionContext(){
 try{
  const account=localStorage.getItem(KEY_ACCOUNT),screen=activeScreenId;
  if(!account||localStorage.getItem(KEY_LOGIN)!=="true"||!["personal","business"].includes(cfScope))return null;
  if(screen!=="cashFlowAccountManagerScreen"&&(screen!=="cashFlowScreen"||cfTab!=="accounts"))return null;
  return {account,scope:cfScope,screen,tab:cfTab,managed:cfManagedAccountId};
 }catch(error){return null}
}
function cfAccountActionLive(context){
 const current=cfAccountActionContext();
 return !!context&&!!current&&Object.keys(context).every(k=>context[k]===current[k]);
}
function cfAccountActionStale(){lifeToast("Account review changed. Nothing was changed. Reopen the account and review again.");return false}
function cfAccountActionRow(space,id){
 if(id===null||id===undefined)return null;
 const rows=space.accounts.filter(a=>a.id!==undefined&&a.id!==null&&String(a.id)===String(id));
 if(rows.length!==1||typeof rows[0].name!=="string"||!rows[0].name.trim())return null;
 const name=rows[0].name.trim().toLowerCase();
 return space.accounts.filter(a=>typeof a.name==="string"&&a.name.trim().toLowerCase()===name).length===1?rows[0]:null;
}
async function manageArchiveCashFlowAccount(){
 const context=cfAccountActionContext();if(!context)return cfAccountActionStale();
 const {scope,managed:id}=context,data=cfLoad(),space=data[scope],a=cfAccountActionRow(space,id);
 if(!cfReadSnapshots.has(data)||!a)return cfAccountActionStale();
 const reviewed=JSON.stringify(a);
 if(!a.archived&&space.accounts.filter(x=>!x.archived).length<=1){lifeToast("Keep at least one active account.");return false}
 if(!a.archived&&!await lifeConfirm("Archive "+a.name+"? Its transaction history is preserved, but the balance is removed from active account totals.","Archive account?"))return false;
 if(!cfAccountActionLive(context))return cfAccountActionStale();
 const latest=cfLoad(),current=cfAccountActionRow(latest[scope],id);
 if(!cfReadSnapshots.has(latest)||!current||JSON.stringify(current)!==reviewed)return cfAccountActionStale();
 // Another window may have archived a different account during the dialog.
 if(!current.archived&&latest[scope].accounts.filter(x=>!x.archived).length<=1){lifeToast("Keep at least one active account. Review current accounts before archiving.");return false}
 current.archived=!current.archived;
 if(!cfSave(latest))return false;
 renderCashFlowAccounts();renderCashFlowAccountManager();lifeToast(current.archived?"Account archived. History kept.":"Account restored.");return true;
}
async function manageEditCashFlowAccount(){const context=cfAccountActionContext(),id=cfManagedAccountId;if(await editCashFlowAccount(id)&&cfAccountActionLive(context))renderCashFlowAccountManager()}
async function manageDeleteCashFlowAccount(){const context=cfAccountActionContext(),id=cfManagedAccountId;if(await deleteCashFlowAccount(id)&&cfAccountActionLive(context))closeCashFlowAccountManager()}
async function addCashFlowAccount(){
 const context=cfAccountActionContext();if(!context)return cfAccountActionStale();
 const values=await lifeAskForm("Add account",[{label:"Account name",placeholder:"e.g. Maybank, Touch 'n Go",required:true},{label:"Account type",type:"select",options:[{value:"Cash",label:"Cash"},{value:"Bank",label:"Bank"},{value:"E-wallet",label:"E-wallet"},{value:"Savings",label:"Savings"},{value:"Other",label:"Other"}],value:"Bank"}],"Add account");
 if(!values)return false;
 if(!cfAccountActionLive(context))return cfAccountActionStale();
 const name=values[0].trim(),type=values[1]||"Bank",opening=0;
 if(!name||!CF_ACCOUNT_GROUPS.includes(type)){lifeToast("Please enter an account name and type.");return false}
 const data=cfLoad(),space=data[context.scope];
 if(space.accounts.some(a=>typeof a.name==="string"&&a.name.trim().toLowerCase()===name.toLowerCase())){lifeToast("An account with this name already exists.");return false}
 space.accounts.push({id:"account-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),name,type,opening});
 if(!cfSave(data))return false;
 renderCashFlowAccounts();lifeToast("Account added.");return true;
}
async function editCashFlowAccount(id){
 const context=cfAccountActionContext();if(!context)return cfAccountActionStale();
 let review;try{review=debtPayRead(context.scope)}catch(e){lifeToast("Finance records could not be checked.");return false}
 const data=review.data,space=data[context.scope],account=cfAccountActionRow(space,id);
 if(!account)return cfAccountActionStale();
 const values=await lifeAskForm("Edit account",[{label:"Account name",value:account.name||"",required:true},{label:"Account type",type:"select",options:[{value:"Cash",label:"Cash"},{value:"Bank",label:"Bank"},{value:"E-wallet",label:"E-wallet"},{value:"Savings",label:"Savings"},{value:"Other",label:"Other"}],value:account.type||"Bank"}],"Save changes");
 if(!values)return false;
 if(!cfAccountActionLive(context))return cfAccountActionStale();
 const name=values[0].trim(),type=values[1]||"Bank";
 if(!name||!CF_ACCOUNT_GROUPS.includes(type)){lifeToast("Please enter an account name and type.");return false}
 if(space.accounts.some(a=>String(a.id)!==String(id)&&typeof a.name==="string"&&a.name.trim().toLowerCase()===name.toLowerCase())){lifeToast("Another account already uses this name.");return false}
 const oldName=account.name;account.name=name;account.type=type;
 if(oldName!==name)(space.transactions||[]).forEach(t=>{if(t.account===oldName)t.account=name;if(t.type==="transfer"&&t.toAccount===oldName)t.toAccount=name});
 if(!debtPayWrite(review,data))return false;
 renderCashFlowAccounts();lifeToast("Account updated.");return true;
}
async function deleteCashFlowAccount(id){
 const context=cfAccountActionContext();if(!context)return cfAccountActionStale();
 let review;try{review=debtPayRead(context.scope)}catch(e){lifeToast("Finance records could not be checked.");return false}
 const data=review.data,space=data[context.scope],account=cfAccountActionRow(space,id);
 if(!account)return cfAccountActionStale();
 if(!account.archived&&space.accounts.filter(a=>!a.archived).length<=1){lifeToast("Keep at least one active account. Restore or add another first.");return false}
 if(space.transactions.some(t=>debtPaymentLinked(t)&&(String(t.debtPayment?.accountId)===String(id)||cfTransactionLinked(t,account.name)))){lifeToast("This account has linked debt payments. Archive it instead to preserve their history.");return false}
 if(space.transactions.some(t=>t.type==="transfer"&&cfTransactionLinked(t,account.name))){lifeToast("This account has linked transfers. Archive it instead to preserve both sides of each transfer.");return false}
 const linked=(space.transactions||[]).filter(t=>t.account===account.name).length;
 const message=linked?"Delete "+account.name+"? "+linked+" linked transaction(s) will remain in your history but will no longer be linked to an account.":"Delete "+account.name+"? This cannot be undone.";
 if(!await lifeConfirm(message,"Delete account?"))return false;
 if(!cfAccountActionLive(context))return cfAccountActionStale();
 space.accounts=space.accounts.filter(a=>String(a.id)!==String(id));
 if(linked)(space.transactions||[]).forEach(t=>{if(t.account===account.name)t.account=""});
 if(!debtPayWrite(review,data))return false;
 renderCashFlowAccounts();lifeToast("Account deleted.");return true;
}
// Recurring monthly category limits: past months use the current limits,
// never pretend that a historical budget snapshot has been saved.
let cfBudgetMonth=null;
function cfBudgetKey(category){return category==null||String(category).trim()===""?"@uncategorized":"category:"+String(category).trim().toLowerCase()}
function cfBudgetMonthShift(month,delta){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return null;
 const year=Number(month.slice(0,4)),m=Number(month.slice(5)),n=year*12+m-1+delta;
 const y=Math.floor(n/12);
 return y>=1900&&y<=2199?String(y)+"-"+String(n%12+1).padStart(2,"0"):null;
}
function cfBudgetModel(space,month,asOf=cfToday()){
 const spent=new Map(),used=new Set();let expenseSen=0n;
 for(const {t,sen} of cfLedgerEntries(space.transactions,asOf).actual){if(t.type!=="expense"||t.date.slice(0,7)!==month)continue;const k=cfBudgetKey(t.category);expenseSen+=sen;spent.set(k,(spent.get(k)||0n)+sen)}
 let limitSen=0n,coveredSen=0n,overCount=0,duplicateCount=0;
 const rows=[];
 for(const b of space.budgets||[]){const limit=cfToSen(b.amount);if(limit===null||limit<=0n)continue;
  const key=cfBudgetKey(b.category),duplicate=used.has(key),actual=spent.get(key)||0n,remaining=limit-actual;
  if(duplicate)duplicateCount++;else{used.add(key);limitSen+=limit;coveredSen+=actual;if(actual>limit)overCount++}
  const percent=Number((actual*100n+limit/2n)/limit);
  rows.push({...b,limitSen:limit,actualSen:actual,remainingSen:remaining,limit:Number(limit),actual:Number(actual),remaining:Number(remaining),duplicate,percent:Number.isFinite(percent)?percent:Number.MAX_SAFE_INTEGER});
 }
 return {rows,limitSen,coveredSen,expenseSen,unbudgetedSen:expenseSen-coveredSen,limitCents:Number(limitSen),coveredCents:Number(coveredSen),expenseCents:Number(expenseSen),unbudgetedCents:Number(expenseSen-coveredSen),overCount,duplicateCount};
}
function cfBudgetNavigate(delta){
 const next=cfBudgetMonthShift(cfBudgetMonth||cfToday().slice(0,7),delta);
 if(next&&next<=cfToday().slice(0,7)){cfBudgetMonth=next;renderCashFlowBudgets()}
}
function cfBudgetResetMonth(){cfBudgetMonth=cfToday().slice(0,7);renderCashFlowBudgets()}
function renderCashFlowBudgets(space=cfSpace(),asOf=cfToday()){
 const el=document.getElementById("cfBudgetList");if(!el)return;
 const current=asOf.slice(0,7);if(!cfBudgetMonth||cfBudgetMonth>current)cfBudgetMonth=current;
 const model=cfBudgetModel(space,cfBudgetMonth,asOf),money=cfSenMoney,remain=model.limitSen-model.coveredSen;
 document.getElementById("cfBudgetMonthLabel").textContent=new Date(cfBudgetMonth+"-01T12:00:00Z").toLocaleDateString("en-MY",{month:"long",year:"numeric",timeZone:"UTC"});
 document.getElementById("cfBudgetNext").disabled=cfBudgetMonth>=current;
 document.getElementById("cfBudgetPrev").disabled=!cfBudgetMonthShift(cfBudgetMonth,-1);
 const summary=document.getElementById("cfBudgetSummary");
 summary.innerHTML='<div class="budget-summary-top"><div><small class="small">Spent in budgeted categories'+(cfBudgetMonth===current?' · through today':'')+'</small><strong>'+money(model.coveredSen)+'</strong></div><span class="budget-flag '+(model.overCount?'over':'')+'">'+(model.overCount?model.overCount+" over limit":model.rows.length?"On track":"No limits")+'</span></div><div class="budget-summary-grid"><div><small>Total recurring limits</small><strong>'+money(model.limitSen)+'</strong></div><div><small>'+(remain<0n?"Over total limit":"Remaining across limits")+'</small><strong class="'+(remain<0n?"budget-over":"")+'">'+money(remain<0n?-remain:remain)+'</strong></div><div><small>Unbudgeted spending</small><strong>'+money(model.unbudgetedSen)+'</strong></div><div><small>All expenses</small><strong>'+money(model.expenseSen)+'</strong></div></div>'+(model.duplicateCount?'<p class="small budget-over">Duplicate category limits are excluded from totals. Edit or remove them below.</p>':"");
 el.innerHTML=model.rows.length?model.rows.map(b=>{
  const badge=b.duplicate?"Duplicate limit":b.remainingSen<0n?"Over by "+money(-b.remainingSen):money(b.remainingSen)+" remaining";
  return '<div class="budget-row"><div class="section-heading"><div><strong>'+cfEscape(cfCategoryLabel(b.category))+'</strong><small class="small">'+b.percent+'% used · '+cfEscape(badge)+'</small></div><button type="button" class="secondary" data-budget-id="'+cfEscape(b.id)+'" onclick="editCashFlowBudget(this.dataset.budgetId)">Edit</button></div><div class="cashflow-progress" role="progressbar" aria-label="'+cfEscape(cfCategoryLabel(b.category))+' usage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.min(100,b.percent)+'"><span style="width:'+Math.min(100,b.percent)+'%;background:'+(b.remainingSen<0n?"var(--danger)":"var(--accent)")+'"></span></div><div class="budget-row-values"><b class="'+(b.remainingSen<0n?"budget-over":"")+'">'+money(b.actualSen)+' / '+money(b.limitSen)+'</b><button type="button" class="budget-delete" data-budget-id="'+cfEscape(b.id)+'" onclick="deleteCashFlowBudget(this.dataset.budgetId)">Remove</button></div></div>';
 }).join(""):cfEmpty("No budgets set. Add a monthly limit for a category.");
}
async function addCashFlowBudget(){return editCashFlowBudget()}
async function editCashFlowBudget(id=null){
 const scope=cfScope,data=cfLoad(),space=data[scope],old=id===null?null:space.budgets.find(x=>String(x.id)===String(id));
 if(id!==null&&!old)return lifeToast("Budget not found.");
 const categories=[...cfGetCategories("expense",space),null,...(space.transactions||[]).filter(t=>t.type==="expense").map(t=>t.category),...(old?[old.category]:[])];
 const choices=[],seen=new Set();
 for(const category of categories){
  const key=cfBudgetKey(category);if(seen.has(key))continue;seen.add(key);
  if(space.budgets.some(b=>String(b.id)!==String(id)&&cfBudgetKey(b.category)===key)&&(!old||cfBudgetKey(old.category)!==key))continue;
  choices.push({category:category==null||String(category).trim()===""?null:String(category),key});
 }
 if(!choices.length)return lifeToast("All expense categories already have limits. Edit an existing limit.");
 const selected=old?Math.max(0,choices.findIndex(x=>x.key===cfBudgetKey(old.category))):0;
 const values=await lifeAskForm(old?"Edit monthly budget":"Set monthly budget",[{label:"Expense category",type:"select",value:String(selected),options:choices.map((x,i)=>({value:String(i),label:cfCategoryLabel(x.category)}))},{label:"Monthly budget (RM)",type:"number",value:old?String(old.amount):"",min:"0.01",step:"0.01",required:true}],"Save");
 if(!values)return;
 const choice=choices[Number(values[0])],amount=Number(values[1]),cents=Math.round(amount*100);
 if(!choice||!Number.isSafeInteger(cents)||cents<=0||Math.abs(amount*100-cents)>0.00001)return lifeToast("Enter a valid amount with up to two decimal places.");
 const latest=cfLoad(),target=latest[scope];
 if(target.budgets.some(b=>String(b.id)!==String(id)&&cfBudgetKey(b.category)===choice.key))return lifeToast("This category already has a budget. Choose another category.");
 if(old){const item=target.budgets.find(b=>String(b.id)===String(id));if(!item)return lifeToast("Budget no longer exists.");item.category=choice.category;item.amount=cents/100}
 else target.budgets.push({id:"budget-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),category:choice.category,amount:cents/100});
 if(cfSave(latest)){renderCashFlowBudgets();lifeToast("Monthly budget saved.")}
}
async function deleteCashFlowBudget(id){
 const scope=cfScope,data=cfLoad(),item=data[scope].budgets.find(b=>String(b.id)===String(id));if(!item)return lifeToast("Budget not found.");
 if(!await lifeConfirm("Remove the recurring "+cfCategoryLabel(item.category)+" limit? Transaction history will not change.","Remove budget?"))return;
 const latest=cfLoad();latest[scope].budgets=latest[scope].budgets.filter(b=>String(b.id)!==String(id));
 if(cfSave(latest)){renderCashFlowBudgets();lifeToast("Budget removed.")}
}
function renderCashFlowReports(space=cfSpace(),asOf=cfToday(),ledger=cfLedgerSnapshot(space,asOf)){
 const month=ledger.monthly;
 document.getElementById("cfReportSummary").innerHTML=[["Monthly income · actual",cfSenMoney(month.incomeSen)],["Monthly expenses · actual",cfSenMoney(month.expenseSen)],["Net this month · actual",cfSenMoney(month.netSen)],["Recorded this month",String(month.count)]].map(x=>'<div class="cashflow-report-stat"><small>'+x[0]+'</small><strong>'+x[1]+'</strong></div>').join("");
 const groups=new Map();for(const {t,sen} of ledger.actual){if(t.type!=="expense"||t.date.slice(0,7)!==asOf.slice(0,7))continue;const c=cfCategoryLabel(t.category);groups.set(c,(groups.get(c)||0n)+sen)}const top=[...groups.entries()].sort((a,b)=>a[1]===b[1]?0:a[1]>b[1]?-1:1).slice(0,5);
 document.getElementById("cfCategoryReport").innerHTML=top.length?top.map(([c,v])=>'<div class="cashflow-item"><div class="cashflow-item-copy"><strong>'+cfEscape(c)+'</strong></div><b>'+cfSenMoney(v)+'</b></div>').join(""):cfEmpty("No actual expense data this month through today.");
}
async function exportCashFlowCSV(){
 const tx=cfSpace().transactions||[];if(!tx.length)return lifeToast("There are no transactions to export.");
 const rows=[["Date","Type","Description","Category","Account","Amount (RM)","Recurring","Notes","Transfer destination"],...tx.map(t=>[t.date,t.type,t.title,t.category,t.account,t.amount,t.recurring?"Yes":"No",t.note||"",t.type==="transfer"?t.toAccount:""])];
 const csv=rows.map(row=>row.map(v=>{let cell=String(v??"");if(typeof v!=="number"&&/^[\s]*[=+@-]/.test(cell))cell="'"+cell;return '"'+cell.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 try{await lifeDownloadBlob(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),"life-exp-"+cfScope+"-transactions.csv")}catch(error){lifeToast("Could not export transactions.")}
}

/* LOCAL FINANCE BACKUP */
function cfBackupSnapshot(){
 const raw=localStorage.getItem(CF_STORAGE_KEY),payload={format:"life-exp-finance",version:1,exportedAt:new Date().toISOString(),data:lifeFinanceSnapshot(raw)};
 cfValidateBackup(payload);return payload;
}
async function exportFinanceBackup(){
 try{const raw=localStorage.getItem(CF_STORAGE_KEY),account=localStorage.getItem(KEY_ACCOUNT),data=cfBackupSnapshot();data.receipts=await receiptPackSet(data.data);if(cfHasLocationTags(data.data)&&!await lifeConfirm("This unencrypted finance backup includes expense location coordinates, timestamps and accuracy. Keep it private.","Export sensitive location data?"))return;if(storageGet(KEY_LOGIN)!=="true"||localStorage.getItem(KEY_ACCOUNT)!==account||localStorage.getItem(CF_STORAGE_KEY)!==raw)return lifeToast("Finance records changed. Export cancelled.");const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});if(blob.size>LIFE_SAVE_MAX_BYTES)return lifeToast("Finance backup is too large.");const mode=await lifeDownloadBlob(blob,"life-exp-finance-"+cfToday()+".json");if(mode==="browser")lifeToast("Finance backup downloaded. Keep it private.")}catch(error){lifeToast(cfDuplicateBackupFeedback(error,"export")||"Could not export the finance backup.")}
}
function openFinanceBackup(){
 lifeOpenDialog("Finance backup",'<p class="small">Save a private JSON backup of both Personal and Business transactions, accounts, categories, budgets, debts and attached receipt images and expense location tags. Location coordinates are sensitive and included unencrypted. Nothing is uploaded. Your PIN, profile and photos are not included.</p><div class="cashflow-form-actions"><button type="button" class="primary" onclick="exportFinanceBackup()">Export backup</button><button type="button" class="secondary" onclick="document.getElementById(\'financeBackupFile\').click()">Restore backup</button></div><p class="small" style="margin-top:12px">A restore replaces both finance spaces, rather than merging transactions. Export a current backup first if you want to keep a copy.</p><button type="button" class="secondary full" onclick="exportLifeRawRecovery(&quot;finance&quot;)">Raw recovery export (not importable)</button><p class="small">For records that cannot pass backup validation. This separate private file preserves raw finance records for later repair; ordinary restore cannot read it.</p><input type="file" id="financeBackupFile" accept=".json,application/json" class="hidden" onchange="readFinanceBackup(event)">');
}
function cfValidateBackup(payload){
 const fail=()=>{throw new Error("This is not a valid LIFE EXP finance backup.")};
 const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
 const str=v=>typeof v==="string";
 const id=v=>(str(v)||Number.isSafeInteger(v))&&/^[a-zA-Z0-9_-]{1,100}$/.test(String(v));
 const num=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER/100;
 const date=v=>str(v)&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00"))&&new Date(v+"T12:00:00Z").toISOString().slice(0,10)===v;
 const optionalStr=v=>v===undefined||v===null||str(v);
 const optionalNum=v=>v===undefined||v===null||num(v);
 if(!obj(payload)||payload.format!=="life-exp-finance"||payload.version!==1||!obj(payload.data))fail();
 const validated={};
 for(const scope of ["personal","business"]){
  const s=payload.data[scope];
  if(!obj(s)||!["transactions","accounts","budgets","debts"].every(k=>Array.isArray(s[k]))||!obj(s.categories)||!["income","expense"].every(k=>Array.isArray(s.categories[k])&&s.categories[k].every(str)))fail();
  for(const k of ["transactions","accounts","budgets","debts"]){
   if(!s[k].every(r=>obj(r)&&id(r.id))||new Set(s[k].map(r=>String(r.id))).size!==s[k].length)fail();
  }
  if(!s.accounts.every(a=>str(a.name)&&optionalStr(a.type)&&(a.archived===undefined||typeof a.archived==="boolean")&&(a.opening==null||(typeof a.opening==="number"&&Number.isFinite(a.opening)))))fail();
  // Legacy transaction references are exact account names, not account IDs.
  // Archived accounts can still have linked history. Never silently pick,
  // merge or rename two same-name accounts in a single finance space.
  if(new Set(s.accounts.map(a=>a.name)).size!==s.accounts.length){
   const error=new Error("Duplicate account names in "+scope+" finance.");
   error.financeBackupIssue="duplicate-account-name";error.financeBackupScope=scope;throw error;
  }
  if(!s.transactions.every(t=>(["expense","income"].includes(t.type)||(t.type==="transfer"&&cfTransferValid(t,s)))&&(t.receiptId==null||(t.type!=="transfer"&&receiptIdValid(t.receiptId)))&&num(t.amount)&&t.amount>0&&str(t.title)&&date(t.date)&&optionalStr(t.category)&&optionalStr(t.account)&&optionalStr(t.note)&&(t.recurring===undefined||typeof t.recurring==="boolean")))fail();
  if(!s.transactions.every(t=>!Object.hasOwn(t,"locationTag")||(t.type==="expense"&&!debtPaymentLinked(t)&&globalThis.LifeLocationCore?.validStoredFix(t.locationTag))))fail();
  if(!s.transactions.every(t=>(t.debtPayment===undefined&&!String(t.id).startsWith("debt-pay-"))||debtPayLinkValid(t,s))||!s.debts.every(d=>d.paymentRevision===undefined||debtPayRevisionValid(d,s)))fail();
  const predecessors=s.transactions.map(t=>t.debtPayment?.previousRevision).filter(v=>v?.startsWith("debt-pay-"));
  if(new Set(predecessors).size!==predecessors.length)fail();
  if(!s.budgets.every(b=>num(b.amount)&&b.amount>0&&optionalStr(b.category)))fail();
  if(!s.debts.every(d=>{
   if(!str(d.name)||!optionalStr(d.lender)||!optionalStr(d.note)||!optionalNum(d.lateCharges)||!(d.dueDate==null||d.dueDate===""||date(d.dueDate)))return false;
   if(!debtScheduleValid(d,s))return false;
   if(d.type==="postpaid")return num(d.billPastDue)&&num(d.billCurrentDue)&&optionalNum(d.billPlan)&&optionalNum(d.billUnbilled)&&optionalNum(d.billDigital);
   return (d.type===undefined||d.type==="instalment")&&num(d.original)&&d.original>0&&num(d.outstanding)&&optionalNum(d.minimumPayment)&&optionalNum(d.interestRate)&&optionalNum(d.overdueCredit)&&(d.missedPayments===undefined||(Number.isSafeInteger(d.missedPayments)&&d.missedPayments>=0));
  }))fail();
  if(s.planner!==undefined&&!plannerValid(s.planner))fail();
  validated[scope]=s;
 }
 return validated;
}
function cfHasLocationTags(data){return ["personal","business"].some(scope=>Array.isArray(data?.[scope]?.transactions)&&data[scope].transactions.some(t=>t&&Object.hasOwn(t,"locationTag")))}
function cfRawHasLocationTags(raw){if(raw===null)return false;try{const data=JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data)||["personal","business"].some(scope=>Object.hasOwn(data,scope)&&(!data[scope]||typeof data[scope]!=="object"||Object.hasOwn(data[scope],"transactions")&&!Array.isArray(data[scope].transactions))))return true;return cfHasLocationTags(data)}catch(error){return true}}
function cfDuplicateBackupFeedback(error,action){
 if(error?.financeBackupIssue!=="duplicate-account-name"||!["personal","business"].includes(error.financeBackupScope))return null;
 const scope=error.financeBackupScope==="personal"?"Personal":"Business";
 return action==="export"
  ?scope+" finance has duplicate account names. A normal backup cannot be safely restored. Use Raw recovery export; keep your current records."
  :scope+" finance in this file has duplicate account names. Transactions use account names, so restore cannot safely identify each account. No data changed. Keep the original file.";
}
function cfRecoverFinanceRestore(previous,intended,written){
 // Web Storage has no atomic compare-and-set between documents. Compare
 // exact bytes immediately before each recovery write; never overwrite a
 // divergent later edit or write back a key this restore did not change.
 try{
  const current=localStorage.getItem(CF_STORAGE_KEY);
  if(current===previous)return "recovered";
  if(!written||current!==intended)return "conflict";
  lifeWriteSaveKey(CF_STORAGE_KEY,previous);
  const actual=localStorage.getItem(CF_STORAGE_KEY);
  return actual===previous?"recovered":actual===intended?"partial":"conflict";
 }catch(error){return "partial"}
}
async function cfRestoreFinanceBackup(data,receipts,expected){
 // Freeze the exact intended bytes for both Personal and Business before
 // doing any asynchronous work. A failed read means no restore may start.
 const intended=JSON.stringify(data),previous=expected;
 let current;
 try{current=localStorage.getItem(CF_STORAGE_KEY)}catch(error){
  throw lifeRestoreIssue("Current finance records could not be checked","review-unconfirmed");
 }
 if(current!==previous)throw lifeRestoreIssue("Finance records changed during review","review-changed");
 let written=false;
 try{
  if(previous!==intended){
   lifeWriteSaveKey(CF_STORAGE_KEY,intended);written=true;
  }
  if(localStorage.getItem(CF_STORAGE_KEY)!==intended)throw Error("Finance restore write could not be confirmed");
  await receiptReplaceSet(receipts);
 }catch(error){
  const result=cfRecoverFinanceRestore(previous,intended,written);
  if(result==="partial"||error?.restoreOutcome==="media-uncertain")throw lifeRestoreIssue("Finance restore recovery could not be fully verified","partial");
  if(result==="conflict")throw lifeRestoreIssue("Finance restore interrupted; newer records preserved","conflict");
  throw lifeRestoreIssue("Finance restore failed; previous records recovered","recovered");
 }
 // Receipts have committed. Do not undo them over another document's work
 // or claim an atomic transaction across IndexedDB and Web Storage.
 let verified=false;
 try{verified=localStorage.getItem(CF_STORAGE_KEY)===intended}catch(error){}
 if(!verified)throw lifeRestoreIssue("Finance records changed or could not be checked after receipt restore","media-committed");
}
function cfFinanceRestoreFeedback(outcome){
 switch(outcome){
  case "review-changed":return "Your finance records changed during review. No backup restored. Review the file again.";
  case "review-unconfirmed":return "Current finance records could not be checked. No restore attempted.";
  case "recovered":return "Finance restore failed. Previous finance records were recovered; receipt updates were not committed.";
  case "conflict":return "Finance restore interrupted. Newer finance changes were preserved. Refresh and check records and receipts before retrying.";
  case "partial":return "Finance restore failed. Recovery could not be fully verified. Keep your backup and check records and receipts.";
  case "media-committed":return "Finance records changed or could not be checked after receipt restore. Some images may have been replaced. Refresh and check receipt links before retrying.";
  default:return "Finance restore could not be confirmed. Keep your backup, refresh and check records and receipts.";
 }
}
async function readFinanceBackup(event){
 const file=event.target.files?.[0];event.target.value="";
 if(!file||storageGet(KEY_LOGIN)!=="true"||lifeSaveBusy)return;
 lifeSaveBusy=true;
 try{
  if(file.size>LIFE_SAVE_MAX_BYTES){lifeToast("This backup is too large.");return}
  let data,receipts;
  try{const payload=JSON.parse(await file.text());data=cfValidateBackup(payload);receipts=receiptUnpackSet(payload.receipts,data)}catch(e){lifeToast(cfDuplicateBackupFeedback(e,"import")||"Could not read this LIFE EXP finance backup. No data changed.");return}
  let expected;
  try{expected=localStorage.getItem(CF_STORAGE_KEY)}catch(error){lifeToast(cfFinanceRestoreFeedback("review-unconfirmed"));return}
  const info=["personal","business"].map(scope=>scope[0].toUpperCase()+scope.slice(1)+": "+data[scope].transactions.length+" transactions, "+data[scope].accounts.length+" accounts, "+data[scope].debts.length+" debts.").join(" ");
  if(!await lifeConfirm(info+(cfHasLocationTags(data)?" This file contains private expense location coordinates, timestamps and accuracy.":"")+" Restore will replace both existing finance spaces and receipt images, including location tags. Export your current backup first and close other LIFE EXP tabs before restoring.","Restore finance backup?"))return;
  if(storageGet(KEY_LOGIN)!=="true")return;
  try{await cfRestoreFinanceBackup(data,receipts,expected)}catch(error){
   const status=["review-changed","review-unconfirmed","recovered","conflict","partial","media-committed"].includes(error?.restoreOutcome)?error.restoreOutcome:"unconfirmed";
   console.warn("LIFE EXP finance restore failed:",status);lifeToast(cfFinanceRestoreFeedback(status));return;
  }
  lifeToast("Finance backup restored.");showScreen("settingsScreen");
 }catch(error){lifeToast(cfFinanceRestoreFeedback("unconfirmed"))}
 finally{lifeSaveBusy=false}
}

