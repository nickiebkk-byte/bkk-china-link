const cardPrompt='This photo shows a business card, possibly on a table or in a hand. Find the card itself (the whole rectangular card, edge to edge, ignoring the background). Return JSON only: {"box":[x0,y0,x1,y1]} with values 0-100 as percent of image width/height (top-left origin). If there is no card, return {"box":null}.';
const ocrPrompt='Read this photo from a China wholesale market. It may show several products with handwritten notes next to them. Return a JSON array. One object per product or model code (separate objects for variants sharing a box): name (product name in Thai if you can tell what it is, else as written), model (code as written, or empty), cny (the FOB unit price in CNY as a number, or null), pcs (number of pieces as a number, or null), other (EVERYTHING else shown for that product that does not fit name, model, cny or pcs: CBM/volume, MOQ, carton size, weight, size, material, colour, packing, tiered or other-currency prices, remarks and any handwritten notes. Keep all of it as text separated by " · "; never drop information; empty only if nothing else is shown), x and y (center of that product as percent 0-100 from the left and the top), and box (a tight rectangle around that product only, excluding neighbouring products, as [left, top, right, bottom] in percent 0-100). Use null when unclear. Never guess prices.';
async function ocrAPI({request,url,env,db,member,userId,json}){
 if(url.pathname!=='/api/ocr'||request.method!=='POST')return json({error:'not_found'},404);
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 if(!env.GEMINI_API_KEY)return json({error:'not_configured'},503);
 const data=await request.json().catch(()=>null);
 const photo=data?.photo;
 if(typeof photo!=='string'||photo.length>1500000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))return json({error:'invalid'},400);
 const key='ocr:'+userId,now=Date.now();
 const row=await db.prepare('SELECT fails,since FROM auth_attempts WHERE key=?').bind(key).first();
 if(row&&now-row.since<60000&&row.fails>=8)return json({error:'busy'},429);
 await db.prepare('INSERT INTO auth_attempts(key,fails,since) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET fails=CASE WHEN ?-since<60000 THEN fails+1 ELSE 1 END, since=CASE WHEN ?-since<60000 THEN since ELSE ? END').bind(key,now,now,now,now).run();
 const models=[env.GEMINI_MODEL,'gemini-flash-latest','gemini-3.8-flash','gemini-flash-lite-latest'].filter(m=>/^[a-z0-9.-]{3,40}$/.test(m||''));
 const body=JSON.stringify({contents:[{parts:[{text:data.mode==='card'?cardPrompt:ocrPrompt},{inline_data:{mime_type:'image/jpeg',data:photo.split(',')[1]}}]}],generationConfig:{responseMimeType:'application/json',temperature:0}});
 let res,last=null;
 for(const model of models){
  for(let attempt=0;attempt<2;attempt++){
   try{
    res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',
     headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body,signal:AbortSignal.timeout(40000)});
    last=null;
   }catch(e){res=null;last=String(e?.name??'network').slice(0,60)}
   if(res&&![500,503].includes(res.status))break;
   if(res&&attempt===0)await new Promise(r=>setTimeout(r,1500));
   else if(!res)break;
  }
  if(res&&![404,429,500,503].includes(res.status))break;
 }
 if(!res)return json({error:'unavailable',status:0,detail:last},502);
 if(res.status===503)return json({error:'overloaded'},503);
 if(res.status===429)return json({error:'quota'},429);
 if(!res.ok){const e=await res.json().catch(()=>null);return json({error:'unavailable',status:res.status,detail:String(e?.error?.message??'').replace(/AIza[\w-]+/g,'***').slice(0,200)},502)}
 if(data.mode==='card'){
  try{const o=JSON.parse((await res.json()).candidates?.[0]?.content?.parts?.[0]?.text??''),b=(Array.isArray(o)?o[0]:o)?.box;
   if(Array.isArray(b)&&b.length===4&&b.every(v=>typeof v==='number'&&v>=0&&v<=100)&&b[2]-b[0]>=10&&b[3]-b[1]>=10)return json({box:b});
   return json({box:null})}catch{return json({box:null})}
 }
 let rows;
 try{rows=JSON.parse((await res.json()).candidates?.[0]?.content?.parts?.[0]?.text??'')}catch{return json({error:'unreadable'},502)}
 if(rows&&!Array.isArray(rows)&&typeof rows==='object')rows=Object.values(rows).find(Array.isArray);
 if(!Array.isArray(rows))return json({error:'unreadable'},502);
 const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null,pct=v=>typeof v==='number'&&v>=0&&v<=100?v:null;
 return json({rows:rows.slice(0,60).filter(r=>r&&typeof r==='object').map(r=>({name:String(r.name??'').slice(0,150),model:String(r.model??'').slice(0,80),cny:num(r.cny),pcs:num(r.pcs),other:String(r.other??'').slice(0,600),x:pct(r.x),y:pct(r.y),box:Array.isArray(r.box)&&r.box.length===4&&r.box.every(v=>typeof v==='number'&&v>=0&&v<=100)&&r.box[2]-r.box[0]>=5&&r.box[3]-r.box[1]>=5?r.box:null}))});
}

/* ---------- ไฟล์อัปโหลด: สิทธิ์ + ให้ AI อ่านแคตตาล็อก/ใบเสนอราคา ---------- */
const settingsTable="CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)";
async function uploadUsers(db){
 await db.prepare(settingsTable).run();
 const r=await db.prepare("SELECT value FROM app_settings WHERE key='upload_users'").first();
 try{const v=JSON.parse(r?.value??'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]}catch{return []}
}
async function canUpload(db,userId,owner,member){
 if(member?.status!=='approved')return false;
 return true; // every approved HomePro and Vendor may upload (decided: no per-user grant)
}
async function setUploadUser(db,targetId,allow){
 const list=(await uploadUsers(db)).filter(x=>x!==targetId);
 if(allow)list.push(targetId);
 await db.prepare("INSERT INTO app_settings(key,value) VALUES('upload_users',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(list.slice(0,2000))).run();
}
const catalogPrompt='You are reading one page / slide / sheet chunk of a supplier product catalog or quotation, given as pictures, extracted text, or both. Extract every distinct product. Return JSON only: an array of objects with these keys: '+
 'name (product name as written; keep the original language), model (model / item code as written, else ""), '+
 'price (unit price as a number if the document shows one, else null; never guess), currency (as written, e.g. "CNY", "RMB", "USD", "¥", "$", else ""), '+
 'moq (minimum order quantity as an integer if shown, else null; never guess), other (EVERYTHING else shown for this product that does not fit the other keys: size, material, colour, packing, carton size, CBM, weight, tiered or other-currency prices, delivery time, certifications, remarks. Keep it all as text separated by " · "; never drop information; max 600 characters; "" only if nothing else is shown), '+
 'imgIndex (0-based index of the provided picture that shows this product, or null), '+
 'box ([x0,y0,x1,y1] as percent 0-100 of that picture, top-left origin, tightly around the product PHOTO only and not its text; null if no photo can be located), '+
 'row (for text tables, the row number printed before the line in the text, else null). '+
 'Skip headers, logos, certificates, company introductions, contact details and decorative images. If the page has no products return []. One object per model or variant row.';
async function extractAPI({request,env,db,member,userId,owner,json}){
 if(request.method!=='POST')return json({error:'not_found'},404);
 if(!await canUpload(db,userId,owner,member))return json({error:'forbidden'},403);
 if(!env.GEMINI_API_KEY)return json({error:'not_configured'},503);
 const body=await request.text();
 if(body.length>7_000_000)return json({error:'invalid'},413);
 let data;try{data=JSON.parse(body)}catch{return json({error:'invalid'},400)}
 const images=Array.isArray(data?.images)?data.images:[];
 const text=typeof data?.text==='string'?data.text.slice(0,30000):'';
 if(images.length>9||(!images.length&&!text.trim())||!images.every(p=>typeof p==='string'&&p.length<=1500000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p)))return json({error:'invalid'},400);
 const key='ext:'+userId,now=Date.now();
 const row=await db.prepare('SELECT fails,since FROM auth_attempts WHERE key=?').bind(key).first();
 if(row&&now-row.since<60000&&row.fails>=60)return json({error:'busy'},429);
 await db.prepare('INSERT INTO auth_attempts(key,fails,since) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET fails=CASE WHEN ?-since<60000 THEN fails+1 ELSE 1 END, since=CASE WHEN ?-since<60000 THEN since ELSE ? END').bind(key,now,now,now,now).run();
 const parts=[{text:catalogPrompt+(typeof data.hint==='string'&&data.hint?' Context: '+data.hint.slice(0,120)+'.':'')}];
 images.forEach((p,i)=>{parts.push({text:'Picture index '+i+':'});parts.push({inline_data:{mime_type:'image/jpeg',data:p.split(',')[1]}})});
 if(text.trim())parts.push({text:'Extracted text:\n'+text});
 const models=[env.GEMINI_MODEL,'gemini-flash-latest','gemini-3.8-flash','gemini-flash-lite-latest'].filter(m=>/^[a-z0-9.-]{3,40}$/.test(m||''));
 const payload=JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:'application/json',temperature:0}});
 let res,last=null;
 for(const model of models){
  for(let attempt=0;attempt<2;attempt++){
   try{
    res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:payload,signal:AbortSignal.timeout(55000)});
    last=null;
   }catch(e){res=null;last=String(e?.name??'network').slice(0,60)}
   if(res&&![500,503].includes(res.status))break;
   if(res&&attempt===0)await new Promise(r=>setTimeout(r,1500));
   else if(!res)break;
  }
  if(res&&![404,429,500,503].includes(res.status))break;
 }
 if(!res)return json({error:'unavailable',status:0,detail:last},502);
 if(res.status===503)return json({error:'overloaded'},503);
 if(res.status===429)return json({error:'quota'},429);
 if(!res.ok){const e=await res.json().catch(()=>null);return json({error:'unavailable',status:res.status,detail:String(e?.error?.message??'').replace(/AIza[\w-]+/g,'***').slice(0,200)},502)}
 let rows;
 try{rows=JSON.parse((await res.json()).candidates?.[0]?.content?.parts?.[0]?.text??'')}catch{return json({error:'unreadable'},502)}
 if(rows&&!Array.isArray(rows)&&typeof rows==='object')rows=Object.values(rows).find(Array.isArray);
 if(!Array.isArray(rows))return json({error:'unreadable'},502);
 const num=v=>{const n=typeof v==='string'?Number(v.replace(/,/g,'')):v;return typeof n==='number'&&Number.isFinite(n)&&n>0?n:null};
 const pct=v=>typeof v==='number'&&v>=0&&v<=100;
 return json({rows:rows.slice(0,80).filter(r=>r&&typeof r==='object').map(r=>({
  name:String(r.name??'').slice(0,150),model:String(r.model??'').slice(0,80),price:num(r.price),currency:String(r.currency??'').slice(0,12),
  moq:(n=>n===null?null:Math.round(n))(num(r.moq)),other:String(r.other??'').slice(0,600),
  imgIndex:Number.isInteger(r.imgIndex)&&r.imgIndex>=0&&r.imgIndex<images.length?r.imgIndex:null,
  box:Array.isArray(r.box)&&r.box.length===4&&r.box.every(pct)&&r.box[2]-r.box[0]>=3&&r.box[3]-r.box[1]>=3?r.box:null,
  row:Number.isInteger(r.row)&&r.row>=0?r.row:null})).filter(r=>r.name||r.model)});
}
