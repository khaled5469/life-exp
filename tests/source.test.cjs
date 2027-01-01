const {test}=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const {modules}=require("./source.cjs");
test("each app module and stylesheet is local, ordered, and cached for offline operation",()=>{
 const html=read("index.html"),sw=read("service-worker.js"),build=read("android/build.sh");
 const scripts=[...html.matchAll(/<script src="\.\/assets\/([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(scripts,["receipt.js","exercises.js",...modules.map(n=>n+".js")]);
 assert.ok(html.includes('href="./assets/app.css"'));
 for(const file of ["app.css",...scripts]){
  assert.ok(fs.existsSync(path.join(__dirname,"..","assets",file)));
  assert.ok(sw.includes('"./assets/'+file+'"'));
  assert.ok(build.includes(file));
 }
 assert.match(read("assets/ui.js"),/startApp\(\);/);
});
test("Android WebView allowlist serves each local module",()=>{
 const java=read("android/src/com/aesterisk/lifeexp/MainActivity.java"),m=java.match(/assets\/\(([^)]+)\)\\\\\.js/);
 assert.ok(m);assert.deepEqual(m[1].split("|"),["receipt","exercises",...modules]);
});
