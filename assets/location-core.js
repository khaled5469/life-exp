/* LIFE EXP location engine, foreground foundation. No networking, storage, geolocation
 * requests or background scheduling in this calculation module. The app chooses
 * when to collect and which records to save. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 else root.LifeLocationCore=api;
})(typeof globalThis==="object"?globalThis:this,function(){
 "use strict";
 const EARTH_METERS=6371008.8,MAX_FIX_AGE_MS=30000,MAX_FUTURE_MS=5000,MAX_ROUTE_POINTS=2000,MAX_ROUTE_MS=2*60*60*1000,MAX_ACCURACY=10000,ROUTE_ACCURACY=50,MAX_GAP_MS=120000,MAX_SPEED_MPS=35;
 const finite=Number.isFinite;
 const exactKeys=(v,keys)=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 function validFix(f){
  return exactKeys(f,["latitude","longitude","accuracy","timestamp"])&&finite(f.latitude)&&f.latitude>=-90&&f.latitude<=90&&finite(f.longitude)&&f.longitude>=-180&&f.longitude<=180&&finite(f.accuracy)&&f.accuracy>0&&f.accuracy<=MAX_ACCURACY&&Number.isSafeInteger(f.timestamp)&&f.timestamp>0;
 }
 function normalizePosition(position,now){
  if(!position?.coords||!Number.isSafeInteger(now)||now<=0)return null;
  const p=position.coords,fix={latitude:p.latitude,longitude:p.longitude,accuracy:p.accuracy,timestamp:position.timestamp};
  if(!validFix(fix)||fix.timestamp<now-MAX_FIX_AGE_MS||fix.timestamp>now+MAX_FUTURE_MS)return null;
  // Do not copy altitudes, heading, device or provider attributes.
  return {latitude:Number(fix.latitude.toFixed(6)),longitude:Number(fix.longitude.toFixed(6)),accuracy:Math.ceil(fix.accuracy),timestamp:fix.timestamp};
 }
 function distanceMeters(a,b){
  if(!validFix(a)||!validFix(b))return null;
  const r=Math.PI/180,dLat=(b.latitude-a.latitude)*r,dLon=(b.longitude-a.longitude)*r;
  const x=Math.sin(dLat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dLon/2)**2;
  return 2*EARTH_METERS*Math.asin(Math.sqrt(Math.max(0,Math.min(1,x))));
 }
 function startRoute(now){
  if(!Number.isSafeInteger(now)||now<=0)throw Error("Invalid route start");
  return {startedAt:now,points:[],breaks:[],distanceMeters:0,rejected:0,endedAt:null};
 }
 function validRouteState(route){
  return route&&Number.isSafeInteger(route.startedAt)&&Array.isArray(route.points)&&route.points.length<=MAX_ROUTE_POINTS&&Array.isArray(route.breaks)&&finite(route.distanceMeters)&&route.distanceMeters>=0&&Number.isSafeInteger(route.rejected)&&route.rejected>=0;
 }
 function appendRoute(route,position,now){
  if(!validRouteState(route)||route.endedAt!==null||!Number.isSafeInteger(now)||now<route.startedAt)throw Error("Route is not active");
  const reject=reason=>({state:{...route,rejected:route.rejected+1},status:reason});
  if(now-route.startedAt>=MAX_ROUTE_MS||route.points.length>=MAX_ROUTE_POINTS)return {state:{...route,endedAt:Math.min(now,route.startedAt+MAX_ROUTE_MS)},status:"limit"};
  const f=normalizePosition(position,now);
  if(!f||f.timestamp<route.startedAt||f.timestamp>now)return reject("invalid-or-stale");
  if(f.accuracy>ROUTE_ACCURACY)return reject("low-accuracy");
  const last=route.points.at(-1);
  if(!last)return {state:{...route,points:[f]},status:"accepted"};
  const elapsed=f.timestamp-last.timestamp;if(elapsed<=0)return reject("out-of-order");
  // Gaps are not interpolated; a new segment can continue after missing data.
  if(elapsed>MAX_GAP_MS)return {state:{...route,points:[...route.points,f],breaks:[...route.breaks,route.points.length]},status:"new-segment"};
  const meters=distanceMeters(last,f);
  if(meters===null||meters/(elapsed/1000)>MAX_SPEED_MPS)return reject("implausible-speed");
  // Ignore movements smaller than the GPS error envelope, not all raw motion.
  if(meters<Math.max(3,(last.accuracy+f.accuracy)/2))return reject("uncertain-movement");
  return {state:{...route,points:[...route.points,f],distanceMeters:route.distanceMeters+meters},status:"accepted"};
 }
 function stopRoute(route,now){
  if(!validRouteState(route)||!Number.isSafeInteger(now)||now<route.startedAt)return null;
  return route.endedAt!==null?route:{...route,endedAt:Math.min(now,route.startedAt+MAX_ROUTE_MS)};
 }
 function routeSummary(route){
  if(!validRouteState(route))return null;
  return {distanceMeters:Math.round(route.distanceMeters),acceptedPoints:route.points.length,rejectedPoints:route.rejected,segments:route.points.length?route.breaks.length+1:0,elapsedSeconds:route.endedAt===null?null:Math.floor((route.endedAt-route.startedAt)/1000)};
 }
 const MAX_SAVED_ROUTES=40,MAX_SAVED_ROUTE_POINTS=12000;
 // Stored routes contain only validated points and segment boundaries. Distance
 // is recomputed rather than accepting an editable/imported total.
 function validSavedRoute(r){
  if(!exactKeys(r,["id","startedAt","endedAt","points","breaks"])||typeof r.id!=="string"||!/^[a-f0-9]{32}$/.test(r.id)||!Number.isSafeInteger(r.startedAt)||r.startedAt<1||!Number.isSafeInteger(r.endedAt)||r.endedAt<r.startedAt||r.endedAt-r.startedAt>MAX_ROUTE_MS||r.endedAt>253402300799999||!Array.isArray(r.points)||r.points.length<2||r.points.length>MAX_ROUTE_POINTS||!Array.isArray(r.breaks))return false;
  let breaks=[],distance=0;
  for(let i=0;i<r.points.length;i++){
   const f=r.points[i];if(!validStoredFix(f)||f.accuracy>ROUTE_ACCURACY||f.timestamp<r.startedAt||f.timestamp>r.endedAt)return false;
   if(!i)continue;
   const previous=r.points[i-1],elapsed=f.timestamp-previous.timestamp;if(elapsed<=0)return false;
   if(elapsed>MAX_GAP_MS){breaks.push(i);continue}
   const meters=distanceMeters(previous,f);if(meters===null||meters/(elapsed/1000)>MAX_SPEED_MPS||meters<Math.max(3,(previous.accuracy+f.accuracy)/2))return false;
   distance+=meters;
  }
  return distance>0&&r.breaks.length===breaks.length&&r.breaks.every((n,i)=>n===breaks[i]);
 }
 function validSavedRoutes(rows){return Array.isArray(rows)&&rows.length<=MAX_SAVED_ROUTES&&rows.every(validSavedRoute)&&new Set(rows.map(r=>r.id)).size===rows.length&&rows.reduce((n,r)=>n+r.points.length,0)<=MAX_SAVED_ROUTE_POINTS}
 function savedRouteSummary(r){
  if(!validSavedRoute(r))return null;
  const cuts=new Set(r.breaks);let meters=0;
  for(let i=1;i<r.points.length;i++)if(!cuts.has(i))meters+=distanceMeters(r.points[i-1],r.points[i]);
  return {distanceMeters:Math.round(meters),elapsedSeconds:Math.floor((r.endedAt-r.startedAt)/1000),acceptedPoints:r.points.length,segments:cuts.size+1};
 }
 // A capture result only becomes a location tag if the user reviews and
 // explicitly associates it with a real expense. The prototype uses fake data.
 function expenseTag(fix,scope,transactionId){
  if(!validFix(fix)||!["personal","business"].includes(scope)||typeof transactionId!=="string"||!transactionId||transactionId.length>120)return null;
  return {scope,transactionId,fix:{...fix}};
 }
 function diaryVisit(fix,placeLabel){
  if(!validFix(fix)||typeof placeLabel!=="string"||!placeLabel.trim()||placeLabel.trim().length>80)return null;
  return {kind:"visit",fix:{...fix},label:placeLabel.trim()};
 }
 // No coordinates, precise timestamps or routes can enter optional learning.
 // Labels can be sensitive; only user-approved categories are summarized.
 const MAX_DIARY_VISITS=500;
 function validStoredFix(f){return validFix(f)&&f.timestamp<=253402300799999&&Number.isInteger(f.accuracy)&&Number(f.latitude.toFixed(6))===f.latitude&&Number(f.longitude.toFixed(6))===f.longitude}
 function validDiaryVisit(v){
  return exactKeys(v,["id","label","fix"])&&typeof v.id==="string"&&/^[a-f0-9]{32}$/.test(v.id)&&typeof v.label==="string"&&v.label===v.label.trim()&&v.label.length>0&&v.label.length<=80&&!/[\u0000-\u001f\u007f]/.test(v.label)&&validStoredFix(v.fix);
 }
 function validDiary(v){return Array.isArray(v)&&v.length<=MAX_DIARY_VISITS&&v.every(validDiaryVisit)&&new Set(v.map(x=>x.id)).size===v.length}
 function visitCategoryCounts(visits,approvedCategories){
  if(!Array.isArray(visits)||!Array.isArray(approvedCategories)||approvedCategories.some(x=>typeof x!=="string"))return {};
  const allowed=new Set(approvedCategories),counts=Object.create(null);
  for(const visit of visits){if(visit&&typeof visit.category==="string"&&allowed.has(visit.category))counts[visit.category]=(counts[visit.category]||0)+1}
  return {...counts};
 }
 return Object.freeze({validFix,validStoredFix,normalizePosition,distanceMeters,startRoute,appendRoute,stopRoute,routeSummary,expenseTag,diaryVisit,validDiaryVisit,validDiary,MAX_DIARY_VISITS,validSavedRoute,validSavedRoutes,savedRouteSummary,MAX_SAVED_ROUTES,MAX_SAVED_ROUTE_POINTS,visitCategoryCounts,MAX_ROUTE_MS,MAX_ROUTE_POINTS});
});
