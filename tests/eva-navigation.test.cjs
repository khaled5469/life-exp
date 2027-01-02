const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const core=fs.readFileSync(path.join(__dirname,"../assets/core.js"),"utf8"),page=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
test("E.V.A is a distinct decorative teaser destination, not the existing local briefing",()=>{
 const nav=page.slice(page.indexOf('<nav id="bottomNav"'),page.indexOf('</nav>',page.indexOf('<nav id="bottomNav"')));
 assert.deepEqual([...nav.matchAll(/id="(nav\w+)"/g)].map(m=>m[1]),["navDashboard","navFinance","navHealth","navEva","navProfile","navSettings"]);
 assert.match(nav,/id="navEva" onclick="openEvaTab\(\)" aria-label="E\.V\.A"/);
 const blank=page.slice(page.indexOf('<section id="evaHomeScreen"'),page.indexOf('</section>',page.indexOf('<section id="evaHomeScreen"')));
 assert.match(blank,/<h1 id="evaHomeTitle"><span aria-hidden="true">&gt;&gt; <\/span>E\.V\.A<\/h1>/);
 assert.match(nav,/<span>E\.V\.A<\/span>/);
 assert.doesNotMatch(nav,/<span>&gt;|<span>E\.V\.A\.<\/span>/);
 assert.match(blank,/Your personal intelligence\./);assert.match(blank,/Coming after ALPHA 1\./);
 assert.match(blank,/class="eva-teaser-head"[^>]*aria-hidden="true" focusable="false"/);
 assert.match(blank,/id="evaDotMatrix"/);
 assert.doesNotMatch(blank,/<button|<form|<input|<textarea|class="panel|https?:|<script|<iframe/);
 const css=fs.readFileSync(path.join(__dirname,"../assets/app.css"),"utf8");
 assert.match(css,/@keyframes evaHeadBreath/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.eva-teaser-robot/);
 assert.match(page,/<section id="evaScreen" class="screen">/);
 assert.match(page,/id="evaTaskList"/);
});
test("navigation has exactly one active aria-current, teaser E.V.A is auth-protected; briefing remains Dashboard",()=>{
 const elements={},route=[],keys=["navDashboard","navFinance","navHealth","navEva","navProfile","navSettings"];
 for(const id of ["bottomNav",...keys]){
  const attributes={},classes=new Set();
  elements[id]={attributes,classes,classList:{toggle(k,v){if(v)classes.add(k);else classes.delete(k)}},setAttribute(k,v){attributes[k]=v},removeAttribute(k){delete attributes[k]}};
 }
 let login=true;
 const ctx=vm.createContext({document:{getElementById:id=>elements[id]},storageGet:()=>login?"true":null,KEY_LOGIN:"login",editorReturn:"settings",showScreen:id=>route.push(id)});
 vm.runInContext(core.slice(core.indexOf("function updateBottomNavigation("),core.indexOf("function openProfileTab(")),ctx);
 const run=s=>vm.runInContext(s,ctx);
 for(const [screen,id] of [["dashboardScreen","navDashboard"],["financeScreen","navFinance"],["healthScreen","navHealth"],["evaHomeScreen","navEva"],["profileScreen","navProfile"],["settingsScreen","navSettings"],["evaScreen","navDashboard"],["profileEditorScreen","navSettings"]]){
  ctx.screen=screen;run("updateBottomNavigation(screen)");
  assert.deepEqual(keys.filter(x=>elements[x].attributes["aria-current"]==="page"),[id]);assert.deepEqual(keys.filter(x=>elements[x].classes.has("active")),[id]);
 }
 run("openEvaTab()");assert.deepEqual(route,["evaHomeScreen"]);
 login=false;run("openEvaTab();updateBottomNavigation('loginScreen')");assert.equal(route.length,1);assert.ok(elements.bottomNav.classes.has("hidden"));
});
