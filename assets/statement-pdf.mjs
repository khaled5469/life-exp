// Text-only PDF statement reader. Original file bytes stay local.
// PDF.js 6.5.438 (Apache-2.0) is bundled; no document URL or remote resource
// resolver is supplied. The worker is isolated from the UI and always halted.
export const PDF_LIMIT_BYTES=10*1024*1024, PDF_LIMIT_PAGES=40, PDF_LIMIT_ITEMS=40000, PDF_LIMIT_TEXT=500000;
const aliases={
 date:["date","transactiondate","postingdate","valuedate"],
 description:["description","details","transactiondescription","narrative","merchant","particulars"],
 debit:["debit","debitamount","withdrawal","withdrawals","moneyout"],
 credit:["credit","creditamount","deposit","deposits","moneyin"],
 amount:["amount","amountrm","transactionamount"],
 type:["type","direction","transactiontype"],
 balance:["balance","runningbalance","closingbalance"],
};
const key=s=>String(s).trim().toLowerCase().replace(/[^a-z0-9]/g,"");
const classify=s=>Object.keys(aliases).find(k=>aliases[k].includes(key(s)))||null;
const dateShape=s=>/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}([/.-])\d{1,2}\1\d{4})$/.test(s.trim());
function lineText(line){return line.map(t=>t.text).join(" ")}
export function groupPDFText(items){
 const tokens=[];
 for(const item of items){
  if(typeof item.str!=="string"||!item.str.trim())continue;
  const t=item.transform;
  if(!Array.isArray(t)||t.length!==6||!t.every(Number.isFinite)||!Number.isFinite(item.width)||item.width<0||Math.abs(t[1])>0.1||Math.abs(t[2])>0.1)throw Error("Rotated or invalid PDF table text is not supported.");
  tokens.push({x:t[4],y:t[5],right:t[4]+item.width,text:item.str.trim()});
 }
 tokens.sort((a,b)=>b.y-a.y||a.x-b.x);
 const lines=[];
 for(const token of tokens){
  const last=lines.at(-1);
  if(last&&Math.abs(last.y-token.y)<=2)last.items.push(token);else lines.push({y:token.y,items:[token]});
 }
 return lines.map(l=>l.items.sort((a,b)=>a.x-b.x));
}
// Header recognition is deliberately narrow. Only a complete known set of
// table headings is accepted. Unknown columns are not guessed.
function headerCells(line){
 const cells=[];
 for(const t of line){
  const last=cells.at(-1);
  if(last&&t.x-last.right<=5){last.text+=" "+t.text;last.right=Math.max(last.right,t.right)}
  else cells.push({...t});
 }
 const keys=cells.map(c=>classify(c.text));
 if(keys.includes(null)||new Set(keys).size!==keys.length||keys[0]!=="date"||!keys.includes("description"))return null;
 const split=keys.includes("debit")&&keys.includes("credit")&&!keys.includes("amount")&&!keys.includes("type");
 const typed=keys.includes("amount")&&keys.includes("type")&&!keys.includes("debit")&&!keys.includes("credit");
 const signed=keys.includes("amount")&&!keys.includes("type")&&!keys.includes("debit")&&!keys.includes("credit");
 if(!split&&!typed&&!signed)return null;
 if(cells.some((c,i)=>i>0&&c.x-cells[i-1].x<20))return null;
 return {cells,keys,mode:split?"split":typed?"type":"signed"};
}
function rowCells(line,header){
 const bins=header.cells.map(()=>[]);
 for(const t of line){
  let idx=0;
  // Headings anchor left-aligned cells. Permit right-aligned values a limited
  // distance before the next heading; any misplaced text makes the row invalid.
  while(idx+1<header.cells.length&&t.x>=header.cells[idx+1].x-Math.min(18,(header.cells[idx+1].x-header.cells[idx].x)/4))idx++;
  bins[idx].push(t.text);
 }
 return bins.map(b=>b.join(" ").trim());
}
export function extractPDFTable(pages){
 let signature=null,headings=null,rows=[],ignored=0,headers=0;
 const rawLines=[],sourceAccounts=new Set();
 for(const page of pages){
  let header=null,pageRows=0;
  for(const line of page){
   const text=lineText(line);rawLines.push(text);
   const source=text.match(/\baccount\s*(?:number|no\.?|#)\s*[:#]?\s*([0-9][0-9 -]{5,24}[0-9])(?:\s|$)/i);
   if(source){sourceAccounts.add(source[1].replace(/[^0-9]/g,""));if(sourceAccounts.size>1)throw Error("Multiple source account numbers detected. Split the PDF by account.");}
   const candidate=headerCells(line);
   if(candidate){
    const sig=JSON.stringify(candidate.keys);
    if(signature&&sig!==signature)throw Error("PDF table columns vary between pages. Export a CSV instead.");
    signature=sig;headings=candidate.keys;header=candidate;headers++;continue;
   }
   if(!header){ignored++;continue}
   const values=rowCells(line,header);
   if(!dateShape(values[0])){
    if(/^\d{1,4}[/.\-]\d|^\d{1,2}\s+[A-Za-z]{3}\b/.test(values[0]))throw Error("PDF contains dates without a supported complete format. Export CSV instead; no year or date was guessed.");
    // Never append values from unknown or wrapped rows to an amount.
    ignored++;continue;
   }
   // Include even questionable date-shaped rows in the ordinary checked
   // preview, where exact dates and sen are validated independently.
   rows.push(values);pageRows++;
   if(rows.length>500)throw Error("Use a statement with up to 500 transaction rows.");
  }
  if(!header||!pageRows)throw Error("A PDF page has no recognizable transaction table. Export a CSV instead; no partial import was prepared.");
 }
 if(!rows.length||!headings)throw Error("No supported text transaction table was found. Scans or different layouts require CSV.");
 const names={date:"Date",description:"Description",debit:"Debit",credit:"Credit",amount:"Amount",type:"Type",balance:"Balance"};
 return {rows:[headings.map(k=>names[k]),...rows],ignored,headers,text:rawLines.join("\n")};
}
async function readPage(page,counts,signal){
 const reader=page.streamTextContent().getReader(),items=[];
 try{
  while(true){
   if(signal.aborted)throw Error("PDF reading cancelled.");
   const {done,value}=await reader.read();if(done)break;
   for(const item of value.items||[]){
    if(typeof item.str!=="string")continue;
    counts.items++;counts.text+=item.str.length;
    if(counts.items>PDF_LIMIT_ITEMS||counts.text>PDF_LIMIT_TEXT)throw Error("PDF text limit exceeded. Split the statement or use CSV.");
    items.push(item);
   }
  }
  return groupPDFText(items);
 }finally{try{await reader.cancel()}catch{};reader.releaseLock()}
}
export async function readStatementPDF(file,signal){
 if(!file||file.size<=0||file.size>PDF_LIMIT_BYTES)throw Error("Choose a PDF of up to 10 MB.");
 if(signal.aborted)throw Error("PDF reading cancelled.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes.length>PDF_LIMIT_BYTES||new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")throw Error("The file is not a supported PDF.");
 const lib=await import("./pdf/pdf.min.mjs");
 if(signal.aborted)throw Error("PDF reading cancelled.");
 let port,worker,task,timer,abort;
 // Explicit real worker: never fall back to parsing untrusted PDF on the
 // main thread. No PDF rendering, actions, annotations, XFA or scripting.
 const stop=()=>{try{port?.terminate()}catch{};try{worker?.destroy()}catch{}};
 const cancelled=new Promise((_,reject)=>{
  abort=()=>{stop();reject(Error("PDF reading cancelled."))};
  signal.addEventListener("abort",abort,{once:true});
  timer=setTimeout(()=>{stop();reject(Error("PDF reading timed out. Split the file or use CSV."))},20000);
 });
 const read=async()=>{
  port=new Worker(new URL("./pdf/pdf.worker.min.mjs",import.meta.url),{type:"module"});
  worker=new lib.PDFWorker({port,verbosity:0});
  task=lib.getDocument({data:bytes,worker,verbosity:0,stopAtErrors:true,disableWorkerRendering:true,enableXfa:false,useWasm:false,useWorkerFetch:false,disableFontFace:true,useSystemFonts:false,disableRange:true,disableStream:true,disableAutoFetch:true,isEvalSupported:false});
  const pdf=await task.promise;
  if(pdf.numPages<1||pdf.numPages>PDF_LIMIT_PAGES)throw Error("Use a PDF of up to 40 pages.");
  const pages=[],counts={items:0,text:0};
  for(let n=1;n<=pdf.numPages;n++){
   if(signal.aborted)throw Error("PDF reading cancelled.");
   const page=await pdf.getPage(n);pages.push(await readPage(page,counts,signal));page.cleanup();
  }
  return extractPDFTable(pages);
 };
 try{return await Promise.race([read(),cancelled])}
 catch(error){
  if(error?.name==="PasswordException")throw Error("Password-protected PDF not supported. Use an unlocked copy or CSV.");
  if(error?.name==="InvalidPDFException")throw Error("This PDF could not be read. Use a valid PDF or CSV.");
  throw error;
 }finally{
  clearTimeout(timer);signal.removeEventListener("abort",abort);
  // Worker termination guarantees no in-flight parser work after return.
  // Suppress the rejected destruction promise if the worker stopped early.
  try{task?.destroy()?.catch(()=>{})}catch{}
  stop();
 }
}
