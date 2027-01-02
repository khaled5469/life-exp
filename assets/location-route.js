/* Explicit foreground route. No start on navigation or restore; no background
 * service or raw location learning. Native takes sequential bounded fixes. */
let lifeRouteSession=null,lifeRouteMessage="No active route.",lifeRouteDetail=null;
function lifeRouteEligible(){
 return activeScreenId==="healthRouteScreen"&&!document.hidden&&lifeFeatureEnabled("workouts")&&!lifeSaveBusy&&lifeLocationAccount()!==null;
}
function lifeRouteRead(){
 try{if(!lifeRouteEligible())return null;const account=lifeLocationAccount(),raw=localStorage.getItem(LIFE_LOCATION_ROUTES_KEY),rows=raw===null?[]:JSON.parse(raw);return LifeLocationCore.validSavedRoutes(rows)?{account,raw,rows}:null}catch{return null}
}
function lifeRouteWrite(review,rows){
 try{if(!review||!lifeRouteEligible()||review.account!==lifeLocationAccount()||localStorage.getItem(LIFE_LOCATION_ROUTES_KEY)!==review.raw||!LifeLocationCore.validSavedRoutes(rows))return false;const raw=JSON.stringify(rows);localStorage.setItem(LIFE_LOCATION_ROUTES_KEY,raw);return localStorage.getItem(LIFE_LOCATION_ROUTES_KEY)===raw&&lifeLocationAccount()===review.account}catch{return false}
}
function lifeRouteId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")}
function lifeRouteOpen(event){if(event?.isTrusted&&lifeFeatureEnabled("workouts")){showScreen("healthRouteScreen");document.getElementById("healthRouteTitle")?.focus({preventScroll:true})}}
function lifeRouteBack(){setHealthTab("workouts");showScreen("healthScreen")}
function lifeRouteLive(s){return s===lifeRouteSession&&s?.route.endedAt===null&&lifeRouteEligible()&&s.account===lifeLocationAccount()}
function lifeRouteClearCapture(s){
 if(!s)return;
 clearInterval(s.clock);clearTimeout(s.next);clearTimeout(s.deadline);
 if(s.watch!==null)try{navigator.geolocation.clearWatch(s.watch)}catch{}
 const token=s.token;s.token=null;if(token)try{window.LifeExpAndroid.cancelLocationFix(token)}catch{}
 s.watch=null;s.clock=null;s.next=null;s.deadline=null;
}
function lifeRouteReset(message="No active route."){
 const s=lifeRouteSession;lifeRouteSession=null;lifeRouteClearCapture(s);lifeRouteDetail=null;lifeRouteMessage=message;lifeRouteRender();
}
function lifeRouteScreenChanged(id){if(id!=="healthRouteScreen")lifeRouteReset();else{lifeRouteRender();lifeRouteRenderHistory()}}
function lifeRouteNativePaused(){if(lifeRouteSession||lifeRouteDetail)lifeRouteReset("App paused; unsaved route discarded. Start again when ready.")}
document.addEventListener("visibilitychange",()=>{if(document.hidden)lifeRouteNativePaused();else if(activeScreenId==="healthRouteScreen"){lifeRouteRender();lifeRouteRenderHistory()}});
window.addEventListener("pagehide",()=>lifeRouteReset());
window.addEventListener("storage",event=>{if(lifeIsLocalStorageEvent(event)&&[KEY_LOGIN,KEY_ACCOUNT,KEY_PROFILE,LIFE_LOCATION_ROUTES_KEY,null].includes(event.key)){lifeRouteReset("Local records changed; unsaved route discarded.");if(lifeRouteEligible())lifeRouteRenderHistory()}});
function lifeRouteFinish(s,message){
 if(!lifeRouteLive(s)){lifeRouteReset();return}
 s.route=LifeLocationCore.stopRoute(s.route,Date.now());lifeRouteClearCapture(s);lifeRouteMessage=message;lifeRouteRender();
}
function lifeRouteFix(s,pos){
 if(!lifeRouteLive(s)){if(s===lifeRouteSession&&s.route.endedAt===null)lifeRouteReset();return}
 try{const next=LifeLocationCore.appendRoute(s.route,pos,Date.now());s.route=next.state;
  if(next.status==="limit"||s.route.points.length>=s.pointLimit){s.route=LifeLocationCore.stopRoute(s.route,Date.now());lifeRouteClearCapture(s);lifeRouteMessage="Session limit reached. Review before saving."}
  else lifeRouteMessage=next.status==="accepted"?"Recording in foreground.":next.status==="new-segment"?"Recording resumed after a GPS gap; gap distance omitted.":next.status==="low-accuracy"?"Waiting for better GPS accuracy.":next.status==="uncertain-movement"?"Recording; movement within GPS error ignored.":"Recording; unreliable point ignored.";
  lifeRouteRender();
 }catch{lifeRouteReset("Invalid session; nothing saved.")}
}
function lifeRouteNativeNext(s){
 if(!lifeRouteLive(s)){if(s===lifeRouteSession&&s.route.endedAt===null)lifeRouteReset();return}
 if(s.token)return;
 try{s.token=lifeRouteId();const token=s.token;
  s.deadline=setTimeout(()=>{if(!lifeRouteLive(s)||s.token!==token)return;s.token=null;try{window.LifeExpAndroid.cancelLocationFix(token)}catch{}lifeRouteFinish(s,"GPS request timed out. Review captured points or discard.")},31000);
  window.LifeExpAndroid.requestRouteLocationFix(token);
 }catch{lifeRouteFinish(s,"GPS unavailable. Review captured points or discard.")}
}
function lifeRouteNativeResult(id,result){
 const s=lifeRouteSession;if(!s||s.token!==id)return false;
 clearTimeout(s.deadline);s.deadline=null;s.token=null;
 if(!lifeRouteLive(s)){lifeRouteReset();return true}
 if(result?.status!=="ok"){lifeRouteFinish(s,result?.status==="denied"?"Precise foreground location permission is required for the Android route. Discard and try again after enabling it.":"Location unavailable. Review captured points or discard.");return true}
 lifeRouteFix(s,result);
 if(lifeRouteLive(s))s.next=setTimeout(()=>lifeRouteNativeNext(s),10000);
 return true;
}
function lifeRouteStart(event){
 if(!event?.isTrusted||!lifeRouteEligible()||lifeRouteSession||lifeLocationPending)return;
 const review=lifeRouteRead(),remaining=review?LifeLocationCore.MAX_SAVED_ROUTE_POINTS-review.rows.reduce((n,r)=>n+r.points.length,0):0;if(!review||review.rows.length>=LifeLocationCore.MAX_SAVED_ROUTES||remaining<2){lifeToast("Route storage unavailable or full. Review saved routes first.");return}
 let s;try{s={id:lifeRouteId(),account:review.account,pointLimit:Math.min(LifeLocationCore.MAX_ROUTE_POINTS,remaining),route:LifeLocationCore.startRoute(Date.now()),token:null,watch:null,clock:null,next:null,deadline:null};}catch{return}
 lifeRouteDetail=null;lifeRouteSession=s;lifeRouteMessage="Waiting for GPS; nothing saved.";lifeRouteRender();
 s.clock=setInterval(()=>{if(!lifeRouteLive(s)){if(s===lifeRouteSession)lifeRouteReset();return}if(Date.now()-s.route.startedAt>=LifeLocationCore.MAX_ROUTE_MS)lifeRouteFinish(s,"Session time limit reached. Review before saving.");else lifeRouteRender()},1000);
 if(typeof window.LifeExpAndroid?.requestRouteLocationFix==="function"&&typeof window.LifeExpAndroid?.cancelLocationFix==="function"){lifeRouteNativeNext(s);return}
 try{if(!navigator.geolocation?.watchPosition)throw Error("Unavailable");s.watch=navigator.geolocation.watchPosition(pos=>lifeRouteFix(s,pos),err=>{if(!lifeRouteLive(s))return;if(err?.code===1)lifeRouteFinish(s,"Location permission denied.");else{lifeRouteMessage="GPS temporarily unavailable. Waiting for another fix, or stop to review.";lifeRouteRender()}},{enableHighAccuracy:true,maximumAge:0,timeout:30000})}catch{lifeRouteFinish(s,"GPS unavailable. Discard or review captured points.")}
}
function lifeRouteStop(event){if(event?.isTrusted&&lifeRouteLive(lifeRouteSession))lifeRouteFinish(lifeRouteSession,"Recording stopped. Review before saving.");}
function lifeRouteRecord(s){if(!s||s.route.endedAt===null)return null;const {startedAt,endedAt,points,breaks}=s.route;const r={id:s.id,startedAt,endedAt,points,breaks};return LifeLocationCore.validSavedRoute(r)?r:null}
function lifeRouteSave(event){
 const s=lifeRouteSession;if(!event?.isTrusted||!lifeRouteEligible()||s?.account!==lifeLocationAccount())return;
 const record=lifeRouteRecord(s),review=lifeRouteRead();if(!record||!review||!lifeRouteWrite(review,[...review.rows,record])){lifeToast("Route could not be saved. Check points and storage; review again.");return}
 lifeRouteReset("Route saved on this device.");lifeRouteRenderHistory();
}
function lifeRouteDiscard(event){if(event?.isTrusted&&lifeRouteEligible())lifeRouteReset("Unsaved route discarded.")}
function lifeRouteFormat(seconds){return Math.floor(seconds/60)+"m "+String(seconds%60).padStart(2,"0")+"s"}
function lifeRouteTrace(svg,route){
 svg.replaceChildren();svg.toggleAttribute("hidden",!route?.points?.length);if(!route?.points?.length)return;
 // Project relative longitudes (including antimeridian crossing) and scale
 // within the local SVG. No tiles, network calls or absolute labels.
 const points=route.points,origin=points[0],cos=Math.max(.00001,Math.cos(origin.latitude*Math.PI/180)),xs=points.map(p=>(((p.longitude-origin.longitude+540)%360)-180)*cos),ys=points.map(p=>-(p.latitude-origin.latitude)),minX=Math.min(...xs),minY=Math.min(...ys),spanX=Math.max(...xs)-minX,spanY=Math.max(...ys)-minY,scale=Math.min(276/Math.max(spanX,1e-8),116/Math.max(spanY,1e-8)),cuts=new Set(route.breaks);let d="";
 for(let i=0;i<points.length;i++){const x=150+(xs[i]-minX-spanX/2)*scale,y=70+(ys[i]-minY-spanY/2)*scale;d+=(i===0||cuts.has(i)?" M ":" L ")+x.toFixed(1)+" "+y.toFixed(1)}
 const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",d);path.setAttribute("fill","none");path.setAttribute("stroke","currentColor");path.setAttribute("stroke-width","3");path.setAttribute("stroke-linecap","round");path.setAttribute("stroke-linejoin","round");svg.append(path);
}
function lifeRouteRender(){
 const start=document.getElementById("lifeRouteStart");if(!start)return;
 const s=lifeRouteSession,route=s?.route||lifeRouteDetail,summary=s?LifeLocationCore.routeSummary(route):route?LifeLocationCore.savedRouteSummary(route):null,eligible=lifeRouteEligible(),active=!!s&&s.route.endedAt===null,elapsed=active?Math.max(0,Math.min(7200,Math.floor((Date.now()-route.startedAt)/1000))):summary?.elapsedSeconds;
 start.disabled=!eligible||!!s;document.getElementById("lifeRouteStop").disabled=!eligible||!active;
 document.getElementById("lifeRouteSave").disabled=!eligible||!lifeRouteRecord(s);document.getElementById("lifeRouteDiscard").disabled=!eligible||!s&&!lifeRouteDetail;
 document.getElementById("lifeRouteStatus").textContent=lifeRouteMessage;
 document.getElementById("lifeRouteDistance").textContent=summary?(summary.distanceMeters/1000).toFixed(2)+" km":"—";
 document.getElementById("lifeRouteTime").textContent=Number.isFinite(elapsed)?lifeRouteFormat(elapsed):"—";
 document.getElementById("lifeRouteQuality").textContent=summary?summary.acceptedPoints+" retained points · "+summary.segments+" segments"+(s?" · "+summary.rejectedPoints+" ignored":"")+(s&&!active&&!lifeRouteRecord(s)?" · No measurable route to save.":""):"";lifeRouteTrace(document.getElementById("lifeRoutePlot"),route);
}
function lifeRouteRenderHistory(){
 const box=document.getElementById("lifeRouteHistory"),status=document.getElementById("lifeRouteHistoryStatus");if(!box||!status)return;box.replaceChildren();const review=lifeRouteRead();
 if(!review){status.textContent="Saved routes unavailable.";return}
 status.textContent=review.rows.length+" saved · "+review.rows.reduce((n,r)=>n+r.points.length,0)+" points";if(!review.rows.length){box.textContent="No saved routes.";return}
 for(const r of [...review.rows].sort((a,b)=>b.startedAt-a.startedAt)){
  const summary=LifeLocationCore.savedRouteSummary(r),row=document.createElement("div"),copy=document.createElement("span"),title=document.createElement("strong"),detail=document.createElement("small"),view=document.createElement("button"),remove=document.createElement("button");row.className="account-row";copy.className="account-row-name";
  title.textContent=new Date(r.startedAt).toLocaleString();detail.textContent=(summary.distanceMeters/1000).toFixed(2)+" km · "+lifeRouteFormat(summary.elapsedSeconds);copy.append(title,detail);
  view.type=remove.type="button";view.className=remove.className="secondary";view.textContent="View";remove.textContent="Delete";
  view.addEventListener("click",e=>{if(!e.isTrusted||!lifeRouteEligible()||lifeRouteSession||localStorage.getItem(LIFE_LOCATION_ROUTES_KEY)!==review.raw||review.account!==lifeLocationAccount())return;lifeRouteDetail=r;lifeRouteMessage="Saved route · local trace";lifeRouteRender();document.getElementById("healthRouteTitle").scrollIntoView({block:"start"})});
  remove.addEventListener("click",async e=>{if(!e.isTrusted||!lifeRouteEligible()||lifeRouteSession)return;if(!await lifeConfirm("Delete this saved GPS route?","Delete route?"))return;if(!lifeRouteWrite(review,review.rows.filter(x=>x.id!==r.id))){lifeToast("Routes changed; review again.");return}lifeRouteReset("Saved route deleted.");lifeRouteRenderHistory()});
  row.append(copy,view,remove);box.append(row);
 }
}
