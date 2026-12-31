const {test}=require("node:test");const assert=require("node:assert/strict");const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","service-worker.js"),"utf8");
function worker(){
 const listeners={},files=new Map([["https://example.test/life/index.html","shell-release-201"],["https://example.test/life/assets/ui.js","ui-release-201"]]),network=[];
 let skipped=0;let installed=[];
 const cache={match:async request=>files.get(typeof request==="string"?request:request.url),addAll:async requests=>{installed=requests}};
 const self={location:{origin:"https://example.test"},registration:{scope:"https://example.test/life/"},addEventListener:(name,fn)=>listeners[name]=fn,skipWaiting:async()=>{skipped++},clients:{claim:async()=>{}}};
 vm.runInNewContext(source,{self,URL,Request,caches:{open:async()=>cache,keys:async()=>[]},fetch:async request=>{network.push(request.url);return "new-network-release"}});
 return {listeners,network,get skipped(){return skipped},get installed(){return installed}};
}
test("active service worker serves its own coherent shell and modules after a new deployment",async()=>{
 const w=worker();
 async function load(url,mode){let result;w.listeners.fetch({request:{method:"GET",url,mode},respondWith:p=>{result=p}});return result;}
 assert.equal(await load("https://example.test/life/?installed=1","navigate"),"shell-release-201");
 assert.equal(await load("https://example.test/life/assets/ui.js","cors"),"ui-release-201");
 assert.equal(w.network.length,0);
 assert.equal(await load("https://example.test/life/docs/design-benchmarks.md","navigate"),undefined);
});
test("update downloads fresh complete release and waits for explicit activation",async()=>{
 const w=worker();let pending;w.listeners.install({waitUntil:p=>pending=p});await pending;
 assert.ok(w.installed.length>10);assert.ok(w.installed.every(r=>r.cache==="reload"));
 assert.equal(w.skipped,0);
 w.listeners.message({data:{type:"unrelated"},waitUntil:p=>pending=p});assert.equal(w.skipped,0);
 w.listeners.message({data:{type:"LIFE_EXP_ACTIVATE_UPDATE"},waitUntil:p=>pending=p});await pending;assert.equal(w.skipped,1);
});
