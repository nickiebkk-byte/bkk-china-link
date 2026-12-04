// Stored PDF files (catalogs, quotations…). Large files are split into chunks. With an R2 bucket bound as FILES the bytes live in R2 and D1 keeps only tiny marker rows (data=''); without it the base64 chunks stay in D1 (older files always read from D1).
const FILE_MAX=25*1024*1024, FILE_CHUNK_RAW=700*1024, FILE_CHUNK_B64=Math.ceil(FILE_CHUNK_RAW/3)*4+8;
let filesReady=false;
async function ensureFiles(db){
 if(filesReady)return;
 await db.prepare('CREATE TABLE IF NOT EXISTS stored_file (id TEXT PRIMARY KEY NOT NULL, trip_id TEXT NOT NULL, company_id TEXT, author_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, chunks INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)').run();
 await db.prepare('CREATE INDEX IF NOT EXISTS stored_file_trip ON stored_file (trip_id,created)').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS stored_chunk (file_id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (file_id,n))').run();
 filesReady=true;
}
async function filesAPI({request,url,db,member,userId,json,trip,owner=false,bucket=null}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 await ensureFiles(db);
 const buyer=member.role==='homepro',company=member.company_id;
 const bytesOf=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
 const rkey=(id,n)=>'f/'+id+'/'+(n<0?'t':n);
 // read one chunk/thumb as bytes (R2 when the marker row is empty, else base64 from D1)
 const readChunk=async(id,n)=>{const row=await db.prepare('SELECT data FROM stored_chunk WHERE file_id=? AND n=?').bind(id,n).first();if(!row)return null;if(row.data!=='')return bytesOf(row.data);if(!bucket)return null;const o=await bucket.get(rkey(id,n));return o?new Uint8Array(await o.arrayBuffer()):null};
 const writeChunk=async(id,n,b64)=>{if(bucket){await bucket.put(rkey(id,n),bytesOf(b64));await db.prepare("INSERT OR REPLACE INTO stored_chunk (file_id,n,data) VALUES (?,?,'')").bind(id,n).run()}else await db.prepare('INSERT OR REPLACE INTO stored_chunk (file_id,n,data) VALUES (?,?,?)').bind(id,n,b64).run()};
 const all=trip.id==='ALL';
 const scope=(buyer?'':' AND f.company_id=?');
 const fileOf=id=>db.prepare('SELECT f.* FROM stored_file f WHERE f.id=? AND (?=\'ALL\' OR f.trip_id=?)'+scope).bind(id,trip.id,trip.id,...(buyer?[]:[company])).first();
 if(request.method==='GET'&&url.pathname==='/api/files'){
  const {results}=await db.prepare('SELECT f.id,f.name,f.size,f.created,f.author_id,f.company_id,c.name AS company,EXISTS(SELECT 1 FROM stored_chunk k WHERE k.file_id=f.id AND k.n=-1) AS thumb FROM stored_file f LEFT JOIN companies c ON c.id=f.company_id WHERE f.done=1 AND (?=\'ALL\' OR f.trip_id=?)'+scope+' ORDER BY f.created DESC').bind(trip.id,trip.id,...(buyer?[]:[company])).all();
  return json({files:(results??[]).map(f=>({id:f.id,name:f.name,size:f.size,created:f.created,company:f.company||'',companyId:f.company_id||'',thumb:Boolean(f.thumb),can_delete:all?owner:(buyer||f.author_id===userId)})),max:FILE_MAX,chunk:FILE_CHUNK_RAW});
 }
 if(request.method==='GET'&&url.pathname==='/api/files/thumb'){
  const f=await fileOf(url.searchParams.get('id')??'');if(!f||!f.done)return json({error:'not_found'},404);
  const tb=await readChunk(f.id,-1);if(!tb)return json({error:'not_found'},404)
  return new Response(tb,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'}});
 }
 if(request.method==='GET'&&url.pathname==='/api/files/get'){
  const f=await fileOf(url.searchParams.get('id')??'');
  if(!f||!f.done)return json({error:'not_found'},404);
  let n=0;
  const stream=new ReadableStream({async pull(ctrl){
   if(n>=f.chunks){ctrl.close();return}
   const bytes=await readChunk(f.id,n++);
   if(!bytes){ctrl.error(new Error('missing'));return}
   ctrl.enqueue(bytes);
  }});
  const safe=encodeURIComponent(f.name.replace(/[\r\n"]/g,''));
  return new Response(stream,{headers:{'Content-Type':'application/pdf','Content-Length':String(f.size),'Content-Disposition':"inline; filename*=UTF-8''"+safe,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 const raw=await request.text();
 if(raw.length>FILE_CHUNK_B64+2000)return json({error:'invalid'},413);
 let data;try{data=JSON.parse(raw)}catch{return json({error:'invalid'},400)}
 if(!data||typeof data!=='object')return json({error:'invalid'},400);
 const own=id=>db.prepare('SELECT * FROM stored_file WHERE id=? AND trip_id=? AND author_id=?').bind(id,trip.id,userId).first();
 if(url.pathname==='/api/files/start'){
  const name=typeof data.name==='string'?data.name.trim().slice(0,150):'',size=data.size;
  if(!name||!/\.pdf$/i.test(name)||!Number.isSafeInteger(size)||size<8)return json({error:'invalid'},400);
  if(size>FILE_MAX)return json({error:'too_large'},413);
  if(!buyer&&!company)return json({error:'company'},400);
  let companyId=buyer?(typeof data.companyId==='string'&&data.companyId?data.companyId:null):company;
  if(buyer&&companyId&&!await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first())companyId=null;
  const id=crypto.randomUUID(),chunks=Math.ceil(size/FILE_CHUNK_RAW);
  await db.prepare('INSERT INTO stored_file (id,trip_id,company_id,author_id,name,size,chunks,done,created) VALUES (?,?,?,?,?,?,?,0,?)').bind(id,trip.id,companyId,userId,name,size,chunks,Date.now()).run();
  return json({id,chunks,chunk:FILE_CHUNK_RAW});
 }
 if(url.pathname==='/api/files/chunk'){
  const f=await own(data.id);if(!f||f.done)return json({error:'not_found'},404);
  const n=data.n;if(!Number.isInteger(n)||n<0||n>=f.chunks||typeof data.data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.data))return json({error:'invalid'},400);
  if(n===0&&!atob(data.data.slice(0,16)).startsWith('%PDF')){await db.prepare('DELETE FROM stored_file WHERE id=?').bind(f.id).run();return json({error:'not_pdf'},400)}
  await writeChunk(f.id,n,data.data);
  return json({ok:true});
 }
 if(url.pathname==='/api/files/thumb'){
  const f=await fileOf(data.id);if(!f||!f.done&&f.author_id!==userId)return json({error:'not_found'},404);
  if(!(buyer||f.author_id===userId))return json({error:'forbidden'},403);
  if(typeof data.data!=='string'||data.data.length>400000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.data)||!atob(data.data.slice(0,8)).startsWith('\xff\xd8'))return json({error:'invalid'},400);
  await writeChunk(f.id,-1,data.data);
  return json({ok:true});
 }
 if(url.pathname==='/api/files/finish'){
  const f=await own(data.id);if(!f)return json({error:'not_found'},404);
  const have=await db.prepare('SELECT COUNT(*) AS c FROM stored_chunk WHERE file_id=? AND n>=0').bind(f.id).first();
  if(Number(have?.c)!==f.chunks)return json({error:'incomplete'},409);
  await db.prepare('UPDATE stored_file SET done=1 WHERE id=?').bind(f.id).run();
  return json({ok:true});
 }
 if(url.pathname==='/api/files/delete'){
  const f=await db.prepare('SELECT * FROM stored_file WHERE id=? AND trip_id=?').bind(data.id??'',trip.id).first();
  if(!f||!(buyer||f.author_id===userId))return json({error:f?'forbidden':'not_found'},f?403:404);
  if(bucket){try{const keys=[rkey(f.id,-1)];for(let i=0;i<f.chunks;i++)keys.push(rkey(f.id,i));await bucket.delete(keys)}catch{}}
  await db.batch([db.prepare('DELETE FROM stored_chunk WHERE file_id=?').bind(f.id),db.prepare('DELETE FROM stored_file WHERE id=?').bind(f.id)]);
  return json({ok:true});
 }
 return json({error:'not_found'},404);
}
