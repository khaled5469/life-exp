/* LIFE EXP receipt capture, local OCR and portable receipt blobs. */
const RECEIPT_MAX_IMAGE=1500000, RECEIPT_MAX_EXPORT=60000000;
let receiptDraft=null, receiptDraftSequence=0, receiptOcrScript=null, receiptViewUrl=null;
function receiptIdValid(id){return typeof id==="string"&&/^receipt-[a-zA-Z0-9_-]{8,90}$/.test(id)}
function receiptReferences(finances){
 const ids=[],seen=new Set();
 for(const scope of ["personal","business"]){for(const t of finances[scope].transactions||[]){if(t.receiptId!=null){if(!receiptIdValid(t.receiptId)||seen.has(t.receiptId))throw new Error("Invalid receipt reference.");ids.push(t.receiptId);seen.add(t.receiptId)}}}
 return ids;
}
function receiptParseDate(text){
 const safe=(y,m,d)=>{y=Number(y);m=Number(m);d=Number(d);if(y<100)y+=2000;const v=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");return y>=1990&&y<=2199&&lifeValidDate(v)?v:null};
 for(const m of text.matchAll(/\b(20\d{2}|19\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)){const v=safe(m[1],m[2],m[3]);if(v)return v}
 for(const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)){const v=safe(m[3],m[2],m[1]);if(v)return v}
 const months="jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
 for(const m of text.matchAll(/\b(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})\b/g)){const month=months.indexOf(m[2].toLowerCase().slice(0,3))+1;if(month){const v=safe(m[3],month,m[1]);if(v)return v}}
 return null;
}
function receiptAmountValues(line){
 return [...line.matchAll(/(?:\b(?:RM|MYR)\s*)?(\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})(?!\d)/gi)].map(m=>{let v=m[1];v=v.includes(".")?v.replace(/,/g,""):v.replace(",",".");return Number(v)}).filter(v=>Number.isFinite(v)&&v>0&&v<=10000000);
}
function receiptParseText(text){
 const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 let amount=null,best=-1;
 for(let i=0;i<lines.length;i++){
  const l=lines[i],upper=l.toUpperCase();
  if(/SUB\s*TOTAL|TAX\s+TOTAL|TOTAL\s+TAX|SAVINGS|TOTAL\s+ITEMS?|CHANGE|CASH\s+TENDER|DISCOUNT|BALANCE\s+CHANGE/.test(upper))continue;
  let score=/\b(GRAND\s+TOTAL|TOTAL\s+(?:DUE|PAYABLE|AMOUNT)|AMOUNT\s+(?:DUE|PAYABLE)|JUMLAH\s+(?:BAYARAN|BAYAR)|JUMLAH\s+KESELURUHAN)\b/.test(upper)?4:/\b(TOTAL|JUMLAH|AMOUNT PAID)\b/.test(upper)?3:0;
  if(!score)continue;
  let nums=receiptAmountValues(l);
  if(!nums.length&&i+1<lines.length&&!/[A-Za-z]{3,}/.test(lines[i+1].replace(/RM|MYR/gi,"")))nums=receiptAmountValues(lines[i+1]);
  if(nums.length&&score>=best){amount=nums.at(-1);best=score}
 }
 const skip=/^(?:TAX INVOICE|INVOICE|RECEIPT|CASH SALE|OFFICIAL RECEIPT|SALES RECEIPT|WELCOME|THANK YOU|RESIT|NO\.?\s|DATE\b|TARIKH\b|TEL\b|PHONE\b|GST\b|SST\b|REG\b|ADDRESS\b|LOT\b|ALAMAT\b|\d{4,5}\s)/i;
 const merchant=lines.slice(0,8).find(l=>l.length>=3&&l.length<=80&&!skip.test(l)&&/[A-Za-z]{2}/.test(l)&&!receiptParseDate(l)&&!receiptAmountValues(l).length&&(l.match(/\d/g)||[]).length<=8);
 return {merchant:merchant||null,amount,date:receiptParseDate(lines.join("\n"))};
}
async function receiptDbAction(mode,perform){
 const db=await openCoverDatabase();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("receipts",mode),store=tx.objectStore("receipts");let result;
  try{const req=perform(store);if(req)req.onsuccess=()=>{result=req.result}}catch(error){db.close();reject(error);return}
  tx.oncomplete=()=>{db.close();resolve(result??null)};
  tx.onabort=tx.onerror=()=>{const error=tx.error;db.close();reject(error||new Error("Receipt storage error."))};
 });
}
function receiptGetBlob(id){return receiptDbAction("readonly",store=>store.get(id))}
function receiptSaveBlob(id,blob){if(!receiptIdValid(id)||!(blob instanceof Blob)||blob.type!=="image/jpeg"||blob.size<=0||blob.size>RECEIPT_MAX_IMAGE)throw new Error("Invalid receipt image.");return receiptDbAction("readwrite",store=>store.put(blob,id))}
async function receiptDeleteBlob(id){if(id)try{await receiptDbAction("readwrite",store=>store.delete(id))}catch(error){console.warn("Could not remove an unlinked receipt.")}}
async function receiptPackSet(finances){
 const ids=receiptReferences(finances),items=[];let total=0;
 for(const id of ids){const image=await receiptGetBlob(id);if(!(image instanceof Blob))throw new Error("A receipt image is missing.");total+=image.size;if(total>RECEIPT_MAX_EXPORT)throw new Error("Receipt backup exceeds the supported size.");items.push({id,image:await lifePackMedia(image)})}
 return items;
}
function receiptUnpackSet(raw,finances){
 const refs=receiptReferences(finances);
 if(raw==null){if(refs.length)throw new Error("Receipt images missing from backup.");return []}
 if(!Array.isArray(raw)||raw.length!==refs.length)throw new Error("Invalid receipt backup.");
 const ids=new Set();let total=0;
 return raw.map(x=>{
  if(!x||!receiptIdValid(x.id)||!refs.includes(x.id)||ids.has(x.id)||x.image?.mime!=="image/jpeg"||x.image?.kind!=="image"||typeof x.image.base64!=="string"||x.image.base64.length>2000000)throw new Error("Invalid receipt image.");
  ids.add(x.id);const blob=lifeUnpackMedia(x.image);
  if(!(blob instanceof Blob)||!blob.size||blob.size>RECEIPT_MAX_IMAGE||(total+=blob.size)>RECEIPT_MAX_EXPORT)throw new Error("Receipt image exceeds limits.");
  return {id:x.id,blob};
 });
}
function receiptWriteSet(store,items){store.clear();for(const item of items||[])store.put(item.blob,item.id)}
async function receiptReplaceSet(items){
 const db=await openCoverDatabase();
 return new Promise((resolve,reject)=>{
  let tx;
  try{tx=db.transaction("receipts","readwrite")}
  catch(error){db.close();reject(error);return}
  let queueError=null;
  // A request error normally aborts the whole transaction. Wait for the
  // transaction outcome rather than rejecting before that abort finishes.
  tx.oncomplete=()=>{db.close();if(queueError)reject(lifeRestoreIssue("Receipt restore outcome could not be confirmed","media-uncertain"));else resolve()};
  tx.onabort=()=>{const error=queueError||tx.error;db.close();reject(error||new Error("Could not restore receipts."))};
  try{receiptWriteSet(tx.objectStore("receipts"),items)}
  catch(error){
   // A synchronous put failure after clear or another put was enqueued
   // must abort those earlier operations too.
   queueError=error;
   try{tx.abort()}catch(abortError){db.close();reject(lifeRestoreIssue("Receipt restore outcome could not be confirmed","media-uncertain"))}
  }
 });
}
function receiptBeginDraft(oldId){
 receiptDraft={token:++receiptDraftSequence,oldId:oldId||null,blob:null,remove:false,busy:false};
}
function receiptResetDraft(){receiptDraftSequence++;receiptDraft=null;}
function receiptFormMarkup(){
 return '<div class="receipt-form-card"><div class="section-heading"><strong>Receipt snap</strong><span id="receiptStatus" class="small">Optional</span></div><div class="receipt-actions"><button type="button" class="secondary" onclick="document.getElementById(\'receiptCamera\').click()">📷 Camera</button><button type="button" class="secondary" onclick="document.getElementById(\'receiptGallery\').click()">Choose image</button></div><input id="receiptCamera" type="file" accept="image/*" capture="environment" class="hidden" onchange="receiptHandleImage(event)"><input id="receiptGallery" type="file" accept="image/*" class="hidden" onchange="receiptHandleImage(event)"><p id="receiptHelp" class="small">Scan a receipt on your device and review the suggested fields before saving.</p><div id="receiptAttachedActions" class="receipt-actions hidden"><button type="button" class="secondary" onclick="receiptViewDraft()">Show receipt snap</button><button type="button" class="secondary" onclick="receiptRemoveDraft()">Remove snap</button></div><details id="receiptExtracted" class="hidden"><summary class="small">Detected text</summary><pre id="receiptText" class="receipt-text"></pre></details></div>';
}
function receiptRefreshDraft(status,message){
 if(!receiptDraft||!document.getElementById("receiptStatus"))return;
 const attached=!!receiptDraft.blob||(!receiptDraft.remove&&!!receiptDraft.oldId);
 document.getElementById("receiptStatus").textContent=status|| (attached?"Attached":"Optional");
 document.getElementById("receiptAttachedActions").classList.toggle("hidden",!attached);
 if(message)document.getElementById("receiptHelp").textContent=message;
}
function receiptRemoveDraft(){
 if(!receiptDraft)return;
 receiptDraft.blob=null;receiptDraft.remove=true;receiptDraft.token=++receiptDraftSequence;receiptDraft.busy=false;
 document.getElementById("receiptExtracted")?.classList.add("hidden");receiptRefreshDraft("Removed","Save to remove this receipt snap. Your transaction details are unchanged.");
}
function receiptCloseView(){if(receiptViewUrl){URL.revokeObjectURL(receiptViewUrl);receiptViewUrl=null}}
async function receiptViewDraft(){
 const d=receiptDraft;if(!d)return;
 try{const image=d.blob||(!d.remove&&d.oldId?await receiptGetBlob(d.oldId):null);if(!image)return lifeToast("No receipt image available.");
  lifeOpenDialog("Receipt snap",'<p class="small">Private image stored on this device.</p><img id="receiptFullImage" class="receipt-full-image" alt="Saved receipt photo"><button class="secondary full" type="button" onclick="lifeCloseDialog(null)">Close</button>');
  receiptViewUrl=URL.createObjectURL(image);document.getElementById("receiptFullImage").src=receiptViewUrl;
 }catch(error){lifeToast("Could not open the receipt image.")}
}
async function receiptCompress(file){
 if(!file||!file.type.startsWith("image/")||file.size>25000000)throw new Error("Choose an image smaller than 25 MB.");
 const url=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error("Could not read image."));img.src=url});
  if(!img.naturalWidth||!img.naturalHeight)throw new Error("Empty image.");
  const scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let blob;for(const q of [.85,.72,.55,.38]){blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",q));if(blob&&blob.size<=RECEIPT_MAX_IMAGE)return blob}
  throw new Error("Receipt image is too large. Crop it and try again.");
 }finally{URL.revokeObjectURL(url)}
}
function receiptOcrLoad(){
 if(window.Tesseract)return Promise.resolve(window.Tesseract);
 if(receiptOcrScript)return receiptOcrScript;
 receiptOcrScript=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=new URL("./assets/ocr/tesseract.min.js",location.href).href;script.onload=()=>resolve(window.Tesseract);script.onerror=()=>{receiptOcrScript=null;script.remove();reject(new Error("Offline recognition files are unavailable."))};document.head.appendChild(script)});
 return receiptOcrScript;
}
async function receiptRunOCR(blob,onProgress){
 const engine=await receiptOcrLoad(),base=new URL("./assets/ocr/",location.href).href;
 let worker,timeout,cancelled=false;
 const run=(async()=>{worker=await engine.createWorker("eng",1,{workerPath:base+"worker.min.js",corePath:base+"tesseract-core-lstm.js",langPath:base,workerBlobURL:false,gzip:true,logger:m=>{if(onProgress&&!cancelled)onProgress(m)}});
  if(cancelled){await worker.terminate();throw new Error("Recognition timed out.")}
  const result=await worker.recognize(blob);return result.data.text;
 })();
 try{return await Promise.race([run,new Promise((_,reject)=>{timeout=setTimeout(()=>{cancelled=true;reject(new Error("Recognition timed out."))},90000)})])}
 finally{clearTimeout(timeout);if(worker)await worker.terminate().catch(()=>{})}
}
async function receiptHandleImage(event){
 const file=event.target.files?.[0];event.target.value="";
 const d=receiptDraft;if(!file||!d||d.busy)return;
 const token=d.token=++receiptDraftSequence;d.busy=true;
 const valid=()=>receiptDraft===d&&d.token===token&&document.getElementById("receiptStatus");
 const fields=["cfFormTitle","cfFormAmount","cfFormDate"],before=fields.map(id=>{const e=document.getElementById(id);return e?.dataset.lifeDateValue??e?.value});
 receiptRefreshDraft("Reading image…","Preparing your private receipt. Nothing is uploaded.");
 try{
  const blob=await receiptCompress(file);if(!valid())return;d.blob=blob;d.remove=false;
  receiptRefreshDraft("Scanning…","Receipt attached. Reading the text offline; you can still enter the details manually.");
  const text=await receiptRunOCR(blob,m=>{if(valid()){const progress=m.status==="recognizing text"?Math.round((m.progress||0)*100):null;receiptRefreshDraft(progress===null?"Scanning…":"Scanning "+progress+"%")}});if(!valid())return;
  const parsed=receiptParseText(text),values=[parsed.merchant,parsed.amount,parsed.date];
  fields.forEach((id,i)=>{const el=document.getElementById(id);if(values[i]==null||!el||(el.dataset.lifeDateValue??el.value)!==before[i])return;el.value=String(values[i]);if(id==="cfFormDate"&&el.dataset.lifeDateReady==="true"){el.dataset.lifeDateValue=String(values[i]);el.value=String(values[i]).split("-").reverse().join("/")}el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))});
  document.getElementById("receiptText").textContent=text;document.getElementById("receiptExtracted").classList.toggle("hidden",!text.trim());
  const count=values.filter(x=>x!=null).length;receiptRefreshDraft("Attached",count?"Suggested "+count+" of 3 fields. Check merchant, amount and date before saving.":"No fields confidently detected. Image attached; enter details manually.");
 }catch(error){if(valid())receiptRefreshDraft(d.blob?"Attached":"Image unavailable",d.blob?"OCR unavailable. Your receipt image is attached; enter the details manually.":"Could not read this image. Choose a clear JPEG or PNG.")}
 finally{if(valid())d.busy=false}
}
async function receiptCommitDraft(tx,old){
 const d=receiptDraft;let newId=null;
 if(d?.blob){newId="receipt-"+Date.now()+"-"+Math.random().toString(36).slice(2)+"-"+Math.random().toString(36).slice(2,8);await receiptSaveBlob(newId,d.blob);tx.receiptId=newId}
 else if(old?.receiptId&&!d?.remove)tx.receiptId=old.receiptId;
 return newId;
}
