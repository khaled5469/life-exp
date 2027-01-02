const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),css=fs.readFileSync(path.join(__dirname,'../assets/app.css'),'utf8');
const teaser=page.slice(page.indexOf('<section id="evaHomeScreen"'),page.indexOf('</section>',page.indexOf('<section id="evaHomeScreen"')));
test('E.V.A. is an original offline helmet and shoulder artwork with a friendly permanent smile',()=>{
 assert.match(teaser,/id="evaVisorOutline"/);
 assert.match(teaser,/id="evaTorsoFade"/);
 assert.match(teaser,/id="evaDotMatrix"/);
 assert.equal((teaser.match(/class="eva-teaser-eye"/g)||[]).length,2);
 assert.match(teaser,/class="eva-teaser-smile" d="M139 148Q160 169 181 148"/);
 assert.doesNotMatch(teaser,/<image|<script|<iframe|https?:|<button/);
 assert.match(teaser,/Your personal intelligence\./);
 assert.match(teaser,/Coming after ALPHA 1\./);
});
test('each eye blinks in synchrony, with 160ms closures and varied human-scale gaps',()=>{
 const rule=css.match(/@keyframes evaNaturalBlink\{([^{}]+)\{transform:scaleY\(1\)\}([^{}]+)\{transform:scaleY\(\.08\)\}\}/);
 assert.ok(rule);
 assert.match(css,/\.eva-teaser-eye\{transform-box:fill-box;transform-origin:center;animation:evaNaturalBlink 36s linear infinite\}/);
 const toTimes=s=>s.split(',').map(p=>parseFloat(p)*360);
 const opened=toTimes(rule[1]),closed=toTimes(rule[2]);
 assert.equal(closed.length,6);
 for(const center of closed){const before=Math.max(...opened.filter(o=>o<center));const after=Math.min(...opened.filter(o=>o>center));assert.ok(center-before>75&&center-before<85);assert.ok(after-center>75&&after-center<85);}
 const gaps=closed.map((c,i)=>i?c-closed[i-1]:36000+c-closed.at(-1));
 assert.ok(gaps.every(v=>v>=3000&&v<=8400));assert.ok(gaps.some(v=>v>7000));assert.ok(gaps.some(v=>v<4000));
});
test('motion preference keeps friendly face fully open and stable; high contrast retains visible visor and expression',()=>{
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.eva-teaser-robot,\.eva-teaser-eyes,\.eva-teaser-eye,\.eva-teaser-scan\{animation:none!important;transform:none\}/);
 assert.match(css,/@media\(forced-colors:active\)\{\.eva-teaser-visual\{[^}]*--eva-visor:Canvas;--eva-display:CanvasText/);
 assert.match(css,/body\.light \.eva-teaser-visual\{[^}]*--eva-visor:#[0-9a-f]+;--eva-display:#[0-9a-f]+/i);
});
