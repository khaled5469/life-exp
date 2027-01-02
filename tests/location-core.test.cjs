const {test}=require("node:test"),assert=require("node:assert/strict"),L=require("../assets/location-core.js");
const now=1800000000000;
const f=(latitude,longitude,accuracy=5,timestamp=now)=>({coords:{latitude,longitude,accuracy,altitude:99,speed:100,provider:"private"},timestamp});
test("explicit capture accepts fresh bounded fix, strips provider and precise unused metadata",()=>{
 assert.deepEqual(L.normalizePosition(f(2.123456789,101.123456789,4.2),now),{latitude:2.123457,longitude:101.123457,accuracy:5,timestamp:now});
 for(const p of [f(91,0),f(0,181),f(0,0,0),f(0,0,10001),f(0,0,5,now-30001),f(0,0,5,now+5001),f(NaN,0)])assert.equal(L.normalizePosition(p,now),null);
});
test("distance handles equator, antimeridian, polar coordinates, identical points and rejects malformed fixes",()=>{
 const a=(lat,lon)=>L.normalizePosition(f(lat,lon),now);
 assert.ok(Math.abs(L.distanceMeters(a(0,0),a(0,1))-111195)<2);
 assert.ok(Math.abs(L.distanceMeters(a(0,179.999),a(0,-179.999))-222.4)<1);
 assert.equal(L.distanceMeters(a(90,0),a(90,0)),0);
 assert.equal(L.distanceMeters({foo:1},a(0,0)),null);
});
test("GPS route filters stale, inaccurate, jitter, time-order, implausible jumps; gaps start a new segment without inventing distance",()=>{
 let r=L.startRoute(now);
 const add=(p,time)=>{const v=L.appendRoute(r,p,time);r=v.state;return v.status};
 assert.equal(add(f(0,0,200),now),"low-accuracy");
 assert.equal(add(f(0,0),now),"accepted");
 assert.equal(add(f(0,0.000001,5,now+1000),now+1000),"uncertain-movement");
 assert.equal(add(f(0,0.001,5,now+1000),now+1000),"implausible-speed");
 assert.equal(add(f(0,0.0001,5,now+5000),now+5000),"accepted");
 assert.equal(add(f(0,0.0002,5,now+4000),now+5000),"out-of-order");
 assert.equal(add(f(0,1,5,now+130000),now+130000),"new-segment");
 assert.equal(add(f(0,1.0001,5,now+135000),now+135000),"accepted");
 r=L.stopRoute(r,now+140000);assert.deepEqual(L.routeSummary(r),{distanceMeters:22,acceptedPoints:4,rejectedPoints:4,segments:2,elapsedSeconds:140});
 assert.throws(()=>L.appendRoute(r,f(0,0),now+150000),/not active/);
});
test("route duration cap ends session without adding later fix; approximate location cannot produce route distance",()=>{
 let r=L.startRoute(now);const end=L.appendRoute(r,f(0,0,5,now+L.MAX_ROUTE_MS),now+L.MAX_ROUTE_MS);
 assert.equal(end.status,"limit");assert.equal(end.state.endedAt,now+L.MAX_ROUTE_MS);assert.equal(end.state.points.length,0);
});
test("expense and personal diary tags use explicit purpose and review; learning counts never contain coordinates/precise timestamps",()=>{
 const fix=L.normalizePosition(f(2,101),now);
 assert.equal(L.expenseTag(fix,"all","x"),null);assert.equal(L.expenseTag(fix,"personal",""),null);
 assert.deepEqual(L.expenseTag(fix,"personal","synthetic-id"),{scope:"personal",transactionId:"synthetic-id",fix});
 assert.equal(L.diaryVisit(fix,""),null);assert.deepEqual(L.diaryVisit(fix," Gym "),{kind:"visit",fix,label:"Gym"});
 const visits=[{category:"work",fix},{category:"gym",fix},{category:"work",fix},{category:"secret",fix},{category:"__proto__",fix}];
 const result=L.visitCategoryCounts(visits,["work","gym"]);assert.deepEqual(result,{work:2,gym:1});assert.ok(!JSON.stringify(result).includes("latitude"));
});
test("stored routes strictly validate chronological accurate points, gaps and recompute distance",()=>{
 const fix=(lat,lon,t)=>L.normalizePosition(f(lat,lon,5,t),t);
 const a=fix(0,0,now),b=fix(0,.0001,now+5000),c=fix(0,1,now+130000),d=fix(0,1.0001,now+135000);
 const r={id:"a".repeat(32),startedAt:now,endedAt:now+140000,points:[a,b,c,d],breaks:[2]};
 assert.equal(L.validSavedRoute(r),true);assert.deepEqual(L.savedRouteSummary(r),{distanceMeters:22,elapsedSeconds:140,acceptedPoints:4,segments:2});
 for(const bad of [{...r,breaks:[]},{...r,distanceMeters:1000},{...r,endedAt:now},{...r,points:[a,c],breaks:[1]},{...r,points:[a,{...b,accuracy:51},c,d]},{...r,points:[a,{...b,longitude:3},c,d]},{...r,points:[a,{...b,timestamp:a.timestamp},c,d]},{...r,points:[a,{...b,longitude:.00010001},c,d]}])assert.equal(L.validSavedRoute(bad),false);
 assert.equal(L.validSavedRoutes([r,r]),false);assert.equal(L.validSavedRoutes([r]),true);
 assert.equal(L.validSavedRoutes(Array.from({length:41},(_,i)=>({...r,id:i.toString(16).padStart(32,"0")}))),false);
});
test("route rejects future position and bounds delayed session end to maximum duration",()=>{
 const r=L.startRoute(now);assert.equal(L.appendRoute(r,f(0,0,5,now+1),now).status,"invalid-or-stale");
 assert.equal(L.stopRoute(r,now+L.MAX_ROUTE_MS+5000).endedAt,now+L.MAX_ROUTE_MS);
});
