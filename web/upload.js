/* BKK CHINA LINK — อัปโหลดไฟล์ (PDF / รูป / Excel / PowerPoint) แล้วให้ AI สกัดรายการสินค้า
   อ่านไฟล์ในเครื่องผู้ใช้ → ส่งทีละหน้า/สไลด์/ชุดแถวให้ /api/extract → แปลงเป็นแถวในหน้า Scan ให้ตรวจก่อนบันทึก */
(function(){
'use strict';
const MAX_BYTES=60*1024*1024, MAX_PDF_PAGES=100, MAX_SLIDES=100, MAX_SHEET_ROWS=1500, ROWS_PER_CALL=50, POOL=3;
const tt=(th,zh,en)=>typeof t==='function'?t(th,zh,en):en;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const decode=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,'&');
const CNY=/^(|cny|rmb|¥|￥|元|人民币|yuan)$/i;
let busy=false;

/* ---------- รูปภาพ ---------- */
function canvasOf(w,h){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c}
function fitJpeg(source,sw,sh,maxSide,q){const k=Math.min(1,maxSide/Math.max(sw,sh));const c=canvasOf(sw*k,sh*k),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(source,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)}
async function decodeBlob(blob){
 const url=URL.createObjectURL(blob);
 try{const img=new Image();img.src=url;await img.decode();return img}finally{setTimeout(()=>URL.revokeObjectURL(url),4000)}
}
/* ตัดรูปสินค้าตามกรอบ % (เผื่อขอบ 8%) → JPEG ไม่เกิน ~900px */
function cropJpeg(source,sw,sh,box){
 let [x1,y1,x2,y2]=box.map((v,i)=>v/100*(i%2?sh:sw));
 const px=(x2-x1)*.08,py=(y2-y1)*.08;x1=Math.max(0,x1-px);y1=Math.max(0,y1-py);x2=Math.min(sw,x2+px);y2=Math.min(sh,y2+py);
 const w=x2-x1,h=y2-y1;if(w<30||h<30)return null;
 const k=Math.min(1,900/Math.max(w,h)),c=canvasOf(w*k,h*k),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
 x.drawImage(source,x1,y1,w,h,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.82);
}

/* ---------- เรียก AI ---------- */
async function extract(payload,onRetry){
 for(let attempt=0;attempt<4;attempt++){
  let res;
  try{res=await fetch('/api/extract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})}
  catch{res=null}
  if(res&&res.ok)return (await res.json()).rows||[];
  const out=res?await res.json().catch(()=>({})):{};
  const code=out.error||'network';
  if(['overloaded','busy','unavailable','network','unreadable'].includes(code)&&attempt<3){onRetry?.(code);await wait(code==='busy'?20000:3500*(attempt+1));continue}
  const err=Error(code);err.detail=[res?.status,out.status,out.detail].filter(v=>v!=null&&v!=='').join(' · ');throw err;
 }
 throw Error('unavailable');
}
async function pool(items,worker,limit=POOL){
 let next=0;const runners=Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;await worker(items[i],i)}});
 await Promise.all(runners);
}
function errorText(e){
 return ({quota:tt('โควตา AI วันนี้เต็มแล้ว (รายการที่อ่านได้แล้วยังอยู่ในหน้านี้)','今日 AI 额度已用完（已识别的项目仍保留）','AI quota is used up (items already read are kept).'),
  overloaded:tt('Google AI กำลังหนาแน่น ลองใหม่อีกครั้งสักครู่','Google AI 当前繁忙，请稍后重试','Google AI is busy. Try again shortly.'),
  busy:tt('อ่านถี่เกินไป รอ 1 นาทีแล้วลองใหม่','请求过于频繁，请1分钟后重试','Too many requests. Wait a minute and retry.'),
  forbidden:tt('บัญชีนี้ยังไม่มีสิทธิ์อัปโหลดไฟล์ กรุณาขอ Admin','此账户尚无上传权限，请联系管理员','This account has no upload permission. Ask the Admin.'),
  not_configured:tt('ยังไม่ได้ตั้งค่า AI อ่านไฟล์','尚未配置 AI 识别','AI reading is not set up yet.')})[e.message]
  ||tt('AI อ่านไฟล์ไม่สำเร็จ','AI 识别失败','AI could not read the file.')+(e.detail?' ['+e.detail+']':'');
}

/* ---------- แปลงผลจาก AI เป็นแถวของหน้า Scan ---------- */
function toRow(r,file,img){
 const row=sanitize({name:r.name,model:r.model,cny:CNY.test(r.currency||'')?r.price:'',moq:r.moq??'',other:[r.other,r.price&&!CNY.test(r.currency||'')?(r.currency||'')+' '+r.price:''].filter(Boolean).join(' · ')});
 row.rid=uid();row.src='upload';row.file=file;row.mc='';if(img)row.img=img;
 return row;
}
const dupKey=r=>[r.name,r.model,r.cny,r.moq].map(v=>String(v??'').trim().toLowerCase()).join('|');

/* ---------- ไฟล์ภาพ ---------- */
async function readImageFile(file,add,progress){
 const img=await decodeBlob(file),sw=img.naturalWidth,sh=img.naturalHeight;
 const jpeg=fitJpeg(img,sw,sh,1600,.78);progress(tt('กำลังให้ AI อ่านรูป...','AI 正在识别图片…','AI is reading the image…'));
 const small=await decodeBlob(await (await fetch(jpeg)).blob());
 const rows=await extract({images:[jpeg],hint:'image file'});
 add(rows.map(r=>toRow(r,file.name,r.box?cropJpeg(small,small.naturalWidth,small.naturalHeight,r.box):rows.length===1?jpeg:null)));
}

/* ---------- PDF ---------- */
let pdfLib=null;
async function pdfjs(){
 if(pdfLib)return pdfLib;
 const mod=await import('/vendor/pdf.min.mjs');mod.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';return pdfLib=mod;
}
async function readPdf(file,add,progress,capped){
 const lib=await pdfjs();
 const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),wasmUrl:'/vendor/'}).promise;
 const n=Math.min(doc.numPages,MAX_PDF_PAGES);if(doc.numPages>n)capped(doc.numPages,n);
 let done=0,found=0,failed=null;
 const nums=Array.from({length:n},(_,i)=>i+1);
 await pool(nums,async p=>{
  if(failed)return;
  try{
   const page=await doc.getPage(p),base=page.getViewport({scale:1}),scale=Math.min(3,1300/Math.max(base.width,base.height)),vp=page.getViewport({scale});
   const c=canvasOf(vp.width,vp.height),ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
   await page.render({canvasContext:ctx,viewport:vp}).promise;
   let text='';try{text=(await page.getTextContent()).items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim().slice(0,6000)}catch{}
   const jpeg=c.toDataURL('image/jpeg',.72);
   const rows=await extract({images:[jpeg],text,hint:'PDF page '+p+' of '+doc.numPages});
   const made=rows.map(r=>toRow(r,file.name+' · p.'+p,r.box?cropJpeg(c,c.width,c.height,r.box):null));
   add(made,p);found+=made.length;page.cleanup();
  }catch(e){failed=e}
  done++;progress(tt('กำลังอ่านหน้า '+done+'/'+n+' · พบ '+found+' รายการ','正在识别第 '+done+'/'+n+' 页 · 已找到 '+found+' 项','Reading page '+done+'/'+n+' · '+found+' items found'));
 });
 if(failed)throw failed;
}

/* ---------- ZIP (xlsx / pptx) ---------- */
let zipLib=null;
async function jszip(){
 if(zipLib)return zipLib;
 await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/vendor/jszip.min.js';s.onload=ok;s.onerror=()=>no(Error('lib'));document.head.appendChild(s)});
 return zipLib=window.JSZip;
}
const natural=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
function relsOf(xml){const out={};for(const m of xml.matchAll(/<Relationship\b[^>]*>/g)){const id=/\bId="([^"]+)"/.exec(m[0])?.[1],tg=/\bTarget="([^"]+)"/.exec(m[0])?.[1];if(id&&tg)out[id]=tg}return out}
function resolve(base,target){
 if(target.startsWith('/'))return target.slice(1);
 const parts=base.split('/').slice(0,-1);
 for(const seg of target.split('/')){if(seg==='..')parts.pop();else if(seg&&seg!=='.')parts.push(seg)}
 return parts.join('/');
}
async function zipImage(zip,path){
 const f=zip.file(path);if(!f||!/\.(png|jpe?g|gif|webp|bmp)$/i.test(path))return null;
 try{
  const img=await decodeBlob(new Blob([await f.async('uint8array')],{type:'image/'+path.split('.').pop().toLowerCase().replace('jpg','jpeg')}));
  if(img.naturalWidth<60||img.naturalHeight<60)return null;
  return fitJpeg(img,img.naturalWidth,img.naturalHeight,1000,.8);
 }catch{return null}
}

/* PowerPoint */
async function readPptx(file,add,progress,capped){
 const Z=await jszip(),zip=await Z.loadAsync(await file.arrayBuffer());
 const slides=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(natural);
 const n=Math.min(slides.length,MAX_SLIDES);if(slides.length>n)capped(slides.length,n);
 let done=0,found=0,failed=null;
 await pool(slides.slice(0,n),async (path,i)=>{
  if(failed)return;
  try{
   const xml=await zip.file(path).async('string');
   const text=[...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map(m=>decode([...m[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(x=>x[1]).join(''))).filter(s=>s.trim()).join('\n').slice(0,8000);
   const relPath=path.replace('slides/','slides/_rels/')+'.rels',rels=zip.file(relPath)?relsOf(await zip.file(relPath).async('string')):{};
   const ids=[...new Set([...xml.matchAll(/r:embed="([^"]+)"/g)].map(m=>m[1]))];
   const imgs=[];
   for(const id of ids){if(imgs.length>=8)break;const target=rels[id];if(!target)continue;const j=await zipImage(zip,resolve(path,target));if(j)imgs.push(j)}
   if(text||imgs.length){
    const rows=await extract({images:imgs,text,hint:'PowerPoint slide '+(i+1)+' of '+slides.length});
    const made=await Promise.all(rows.map(async r=>{
     let img=null;
     if(r.imgIndex!=null&&imgs[r.imgIndex]){
      img=imgs[r.imgIndex];
      if(r.box){const el=await decodeBlob(await (await fetch(img)).blob());img=cropJpeg(el,el.naturalWidth,el.naturalHeight,r.box)||img}
     }
     return toRow(r,file.name+' · slide '+(i+1),img);
    }));
    add(made,i);found+=made.length;
   }
  }catch(e){failed=e}
  done++;progress(tt('กำลังอ่านสไลด์ '+done+'/'+n+' · พบ '+found+' รายการ','正在识别第 '+done+'/'+n+' 张幻灯片 · 已找到 '+found+' 项','Reading slide '+done+'/'+n+' · '+found+' items found'));
 });
 if(failed)throw failed;
}

/* Excel (.xlsx / .xlsm) */
const colNum=s=>[...s].reduce((a,c)=>a*26+c.charCodeAt(0)-64,0);
async function readXlsx(file,add,progress,capped){
 const Z=await jszip(),zip=await Z.loadAsync(await file.arrayBuffer());
 const shared=zip.file('xl/sharedStrings.xml')?[...(await zip.file('xl/sharedStrings.xml').async('string')).matchAll(/<si\b[\s\S]*?<\/si>/g)].map(m=>decode([...m[0].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map(x=>x[1]).join(''))):[];
 const wb=await zip.file('xl/workbook.xml').async('string'),wbRels=relsOf(await zip.file('xl/_rels/workbook.xml.rels').async('string'));
 const sheets=[...wb.matchAll(/<sheet\b[^>]*>/g)].map(m=>({name:decode(/\bname="([^"]*)"/.exec(m[0])?.[1]||''),rid:/\br:id="([^"]+)"/.exec(m[0])?.[1]})).map(s=>({...s,path:wbRels[s.rid]?resolve('xl/workbook.xml',wbRels[s.rid]):null})).filter(s=>s.path&&zip.file(s.path));
 /* รวมงานทุกชีตเป็นชุดแถว */
 const jobs=[];let totalRows=0,cappedSheet=false;
 for(const sh of sheets){
  const xml=await zip.file(sh.path).async('string');
  const lines=[],cellImg=new Map();
  for(const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)){
   const rowNo=+(/\br="(\d+)"/.exec(rm[1])?.[1]||0);const cells=[];
   for(const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const ref=/\br="([A-Z]+)\d+"/.exec(cm[1])?.[1];if(!ref||cm[2]==null)continue;const type=/\bt="([^"]+)"/.exec(cm[1])?.[1];
    const dm=/DISPIMG\((?:&quot;|")([^&"]+)(?:&quot;|")/.exec(cm[2]);if(dm&&!cellImg.has(rowNo))cellImg.set(rowNo,dm[1]);
    let v=/<v>([^<]*)<\/v>/.exec(cm[2])?.[1];
    if(type==='s')v=shared[+v];else if(type==='inlineStr')v=decode([...cm[2].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map(x=>x[1]).join(''));else if(v!=null)v=decode(v);
    if(dm)v='[photo]';
    if(v!=null&&String(v).trim()!==''&&colNum(ref)<=24)cells.push([colNum(ref),String(v).trim().slice(0,120)]);
   }
   if(cells.length&&rowNo)lines.push({rowNo,text:rowNo+'\t'+cells.sort((a,b)=>a[0]-b[0]).map(c=>c[1]).join(' | ')});
  }
  if(!lines.length)continue;
  /* ภาพที่ฝังในชีต → ผูกกับเลขแถว */
  const imgByRow=new Map();
  const dir=sh.path.replace(/[^/]+$/,''),relFile=dir+'_rels/'+sh.path.split('/').pop()+'.rels';
  if(zip.file(relFile)){
   const drawingRel=Object.values(relsOf(await zip.file(relFile).async('string'))).find(t=>/drawings\/drawing\d+\.xml$/.test(t));
   if(drawingRel){
    const dpath=resolve(sh.path,drawingRel),dxml=await zip.file(dpath)?.async('string'),drels=zip.file(dpath.replace('drawings/','drawings/_rels/')+'.rels')?relsOf(await zip.file(dpath.replace('drawings/','drawings/_rels/')+'.rels').async('string')):{};
    for(const am of (dxml||'').matchAll(/<(?:\w+:)?(twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:\w+:)?\1>/g)){
     const from=/<(?:\w+:)?from>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/.exec(am[0])?.[1],to=/<(?:\w+:)?to>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/.exec(am[0])?.[1],emb=/r:embed="([^"]+)"/.exec(am[0])?.[1];
     if(from==null||!emb||!drels[emb])continue;
     const first=+from+1,last=to!=null?Math.max(first,+to+(+(/<(?:\w+:)?to>[\s\S]*?<(?:\w+:)?rowOff>(\d+)/.exec(am[0])?.[1]||0)>0?1:0)):first;
     const j=await zipImage(zip,resolve(dpath,drels[emb]));if(!j)continue;
     for(let r=first;r<=Math.min(last,first+3);r++)if(!imgByRow.has(r))imgByRow.set(r,j);
    }
   }
  }
  if(cellImg.size&&zip.file('xl/cellimages.xml')){
   const ci=await zip.file('xl/cellimages.xml').async('string'),cr=zip.file('xl/_rels/cellimages.xml.rels')?relsOf(await zip.file('xl/_rels/cellimages.xml.rels').async('string')):{},byId={};
   for(const pm of ci.matchAll(/<(?:\w+:)?pic\b[\s\S]*?<\/(?:\w+:)?pic>/g)){
    const nm=/<(?:\w+:)?cNvPr\b[^>]*\bname="([^"]+)"/.exec(pm[0])?.[1],emb=/r:embed="([^"]+)"/.exec(pm[0])?.[1];
    if(nm&&emb&&cr[emb])byId[nm]=resolve('xl/cellimages.xml',cr[emb]);
   }
   for(const [rowNo,id] of cellImg){if(byId[id]){const j=await zipImage(zip,byId[id]);if(j)imgByRow.set(rowNo,j)}}
  }
  const head=lines[0].text;let take=lines;
  if(totalRows+take.length>MAX_SHEET_ROWS){take=take.slice(0,Math.max(0,MAX_SHEET_ROWS-totalRows));cappedSheet=true}
  totalRows+=take.length;
  for(let i=0;i<take.length;i+=ROWS_PER_CALL)jobs.push({sheet:sh.name,head,lines:take.slice(i,i+ROWS_PER_CALL),imgByRow});
 }
 if(cappedSheet)capped(totalRows,MAX_SHEET_ROWS);
 if(!jobs.length)throw Error('empty');
 let done=0,found=0,failed=null;
 await pool(jobs,async job=>{
  if(failed)return;
  try{
   const text='Sheet: '+job.sheet+'\nHeader line (row '+job.head.split('\t')[0]+'): '+job.head.split('\t')[1]+'\nRows (row number, tab, cells separated by |):\n'+job.lines.map(l=>l.text).join('\n');
   const rows=await extract({text,hint:'Excel sheet "'+job.sheet+'"; cells are listed in column order; use the row number for "row"'});
   const made=rows.map(r=>toRow(r,file.name+' · '+job.sheet,r.row!=null?job.imgByRow.get(r.row)||null:null));
   add(made);found+=made.length;
  }catch(e){failed=e}
  done++;progress(tt('กำลังอ่านชุดข้อมูล '+done+'/'+jobs.length+' · พบ '+found+' รายการ','正在识别 '+done+'/'+jobs.length+' 组数据 · 已找到 '+found+' 项','Reading chunk '+done+'/'+jobs.length+' · '+found+' items found'));
 });
 if(failed)throw failed;
}

/* CSV */
async function readCsv(file,add,progress){
 const lines=(await file.text()).split(/\r?\n/).filter(l=>l.trim()).slice(0,MAX_SHEET_ROWS).map((l,i)=>({rowNo:i+1,text:(i+1)+'\t'+l.split(/\t|,|;/).map(c=>c.trim().replace(/^"|"$/g,'')).filter(Boolean).join(' | ')}));
 if(!lines.length)throw Error('empty');
 const head=lines[0].text,jobs=[];for(let i=0;i<lines.length;i+=ROWS_PER_CALL)jobs.push(lines.slice(i,i+ROWS_PER_CALL));
 let done=0;
 await pool(jobs,async chunk=>{
  const rows=await extract({text:'Header line: '+head.split('\t')[1]+'\nRows:\n'+chunk.map(l=>l.text).join('\n'),hint:'CSV file'});
  add(rows.map(r=>toRow(r,file.name,null)));done++;progress(tt('กำลังอ่าน '+done+'/'+jobs.length,'正在识别 '+done+'/'+jobs.length,'Reading '+done+'/'+jobs.length));
 });
}

/* ---------- จุดเริ่มต้น ---------- */
async function handle(file){
 if(busy)return;
 if(!file)return;
 if(file.size>MAX_BYTES){message(tt('ไฟล์ใหญ่เกิน 60 MB','文件超过 60 MB','File is larger than 60 MB.'));return}
 const name=file.name.toLowerCase(),type=file.type;
 let reader=null;
 if(type.startsWith('image/')||/\.(jpe?g|png|webp|heic|gif|bmp)$/.test(name))reader=readImageFile;
 else if(type==='application/pdf'||name.endsWith('.pdf'))reader=readPdf;
 else if(/\.pptx$/.test(name))reader=readPptx;
 else if(/\.(xlsx|xlsm)$/.test(name))reader=readXlsx;
 else if(/\.csv$/.test(name))reader=readCsv;
 else if(/\.(xls|ppt)$/.test(name)){message(tt('ไฟล์รุ่นเก่า (.xls / .ppt) อ่านไม่ได้ กรุณาบันทึกเป็น .xlsx / .pptx หรือ PDF ก่อน','不支持旧格式（.xls / .ppt），请另存为 .xlsx / .pptx 或 PDF','Old formats (.xls / .ppt) are not supported. Save as .xlsx / .pptx or PDF first.'));return}
 else{message(tt('รองรับ PDF, รูปภาพ, Excel (.xlsx), PowerPoint (.pptx) และ CSV','支持 PDF、图片、Excel (.xlsx)、PowerPoint (.pptx) 和 CSV','Supported: PDF, images, Excel (.xlsx), PowerPoint (.pptx) and CSV.'));return}
 busy=true;
 const seen=new Set(draft.rows.map(dupKey));let added=0,skipped=0,notes=[];
 const add=(made)=>{
  const fresh=made.filter(r=>{const k=dupKey(r);if(seen.has(k)){skipped++;return false}seen.add(k);return true});
  if(!fresh.length)return;
  draft.rows.push(...fresh);added+=fresh.length;if(selected<0)selected=0;storeDraft();render();
 };
 const progress=m=>message(m+' '+tt('· อย่าปิดหน้านี้','· 请勿关闭页面','· keep this page open'));
 const capped=(total,used)=>notes.push(tt('ไฟล์มี '+total+' หน้า/ชุด อ่านเฉพาะ '+used+' แรก — อัปโหลดส่วนที่เหลือแยกอีกครั้ง','文件共 '+total+' 页/组，仅识别前 '+used+' 个，其余请另行上传','File has '+total+' pages/chunks; only the first '+used+' were read — upload the rest separately.'));
 progress(tt('กำลังเตรียมไฟล์...','正在准备文件…','Preparing file…'));
 try{
  await reader(file,add,progress,capped);
  message((added?tt('อ่านได้ '+added+' รายการ ตรวจทีละแถวแล้วกดยืนยัน','识别 '+added+' 项，请逐项核对后确认','Read '+added+' items. Check each row, then confirm.'):tt('AI ไม่พบสินค้าในไฟล์นี้','AI 未在此文件中找到商品','AI found no products in this file.'))+(skipped?' '+tt('(ข้ามรายการซ้ำ '+skipped+')','（跳过重复 '+skipped+' 项）','(skipped '+skipped+' duplicates)'):'')+(notes.length?' '+notes.join(' '):''));
 }catch(e){
  const known=e&&(e.message==='empty'?tt('ไม่พบข้อมูลในไฟล์','文件中没有数据','No data found in the file.'):e.message==='lib'?tt('โหลดตัวอ่านไฟล์ไม่สำเร็จ ลองใหม่','文件读取组件加载失败，请重试','Could not load the file reader. Try again.'):null);
  message((added?tt('อ่านได้ '+added+' รายการก่อนหยุด · ','已识别 '+added+' 项后中断 · ','Read '+added+' items before stopping · '):'')+(known||errorText(e)));
  console.error('upload failed',e);
 }finally{busy=false}
}
window.ChinaUpload={handle,isBusy:()=>busy,_internals:{resolve,relsOf,colNum,decode,toRow}};
})();
