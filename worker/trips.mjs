// Workspace = one Vendor (company). Each company gets one hidden "trip" row (id 'vd-<companyId>') so every
// per-workspace table (work, FX/fee, wishlist, chat, PI, KL) keeps using trip_id. No keys, no members.
// HomePro (and owner) may enter any Vendor or the read-only 'ALL' view; a Vendor may enter only its own company.
const vdId=cid=>'vd-'+cid;
let iconsCol=false,curCol=false;
async function ensureCur(db){if(curCol)return;try{await db.prepare("ALTER TABLE trips ADD COLUMN cur TEXT NOT NULL DEFAULT 'CNY'").run()}catch{}curCol=true}
async function ensureVendorTrips(db){
 const now=Date.now();
 if(!iconsCol){try{await db.prepare('ALTER TABLE companies ADD COLUMN icons TEXT').run()}catch{}iconsCol=true}
 await db.prepare("INSERT OR IGNORE INTO trips (id,name,status,created) SELECT 'vd-'||id,name,'open',? FROM companies").bind(now).run();
 await db.prepare("UPDATE trips SET name=(SELECT name FROM companies WHERE 'vd-'||companies.id=trips.id) WHERE id LIKE 'vd-%' AND EXISTS(SELECT 1 FROM companies WHERE 'vd-'||companies.id=trips.id AND companies.name<>trips.name)").run();
}
// Resolves which workspace a request works in.
async function resolveTrip({request,db,member,owner,env}){
 const id=request.headers.get('X-Trip')||/(?:^|;\s*)trip=([A-Za-z0-9-]{1,64})/.exec(request.headers.get('Cookie')||'')?.[1];
 if(!id)return {trip:null,error:'trip_required'};
 const buyer=owner||member?.role==='homepro';
 if(env?.TEST_SHARED_TRIP&&id.startsWith(env.TEST_SHARED_TRIP))return {trip:await db.prepare('SELECT id,name,status,fx,fee FROM trips WHERE id=?').bind(id).first(),error:null}; // tests only
 if(id==='ALL')return buyer?{trip:{id:'ALL',name:'ALL',status:'open',fx:null,fee:null,all:true},error:null}:{trip:null,error:'trip_forbidden'};
 if(!id.startsWith('vd-'))return {trip:null,error:'trip_forbidden'};
 if(!buyer&&vdId(member?.company_id)!==id)return {trip:null,error:'trip_forbidden'};
 let trip=await db.prepare('SELECT id,name,status,fx,fee FROM trips WHERE id=?').bind(id).first();
 if(!trip){await ensureVendorTrips(db);trip=await db.prepare('SELECT id,name,status,fx,fee FROM trips WHERE id=?').bind(id).first()}
 if(!trip)return {trip:null,error:'trip_forbidden'};
 return {trip,error:null};
}
async function tripsAPI({request,url,db,member,json,owner}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const buyer=owner||member.role==='homepro';
 if(request.method==='POST'&&url.pathname==='/api/trips/vendor/rates'){
  if(!buyer)return json({error:'forbidden'},403);
  if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
  const d=await request.json().catch(()=>null);
  const id=typeof d?.id==='string'&&/^vd-[A-Za-z0-9-]{1,64}$/.test(d.id)?d.id:'';
  const fx=d?.fx,fee=d?.fee,cur=d?.cur==='USD'?'USD':d?.cur==='CNY'?'CNY':'';
  if(!id||!cur||!(typeof fx==='number'&&fx>0&&fx<=1000&&typeof fee==='number'&&fee>0&&fee<=100))return json({error:'invalid'},400);
  await ensureVendorTrips(db);await ensureCur(db);
  const r=await db.prepare('UPDATE trips SET fx=?,fee=?,cur=? WHERE id=?').bind(fx,fee,cur,id).run();
  if(!r.meta?.changes)return json({error:'not_found'},404);
  return json({ok:true,id,fx,fee,cur});
 }
 if(request.method==='POST'&&url.pathname==='/api/trips/vendor/edit'){
  if(!owner)return json({error:'forbidden'},403);
  if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
  const d=await request.json().catch(()=>null);
  const cid=typeof d?.id==='string'&&d.id.startsWith('vd-')?d.id.slice(3):'';
  const c=cid?await db.prepare('SELECT id,name FROM companies WHERE id=?').bind(cid).first():null;
  if(!c)return json({error:'not_found'},404);
  const name=typeof d.name==='string'?d.name.trim().replace(/\s+/g,' ').slice(0,150):'';
  const icons=Array.isArray(d.icons)?[...new Set(d.icons.map(Number))].filter(n=>Number.isInteger(n)&&n>=0&&n<100):[];
  if(!name||icons.length!==4)return json({error:'invalid'},400);
  const dup=await db.prepare('SELECT id FROM companies WHERE lower(name)=lower(?) AND id<>?').bind(name,cid).first();
  if(dup)return json({error:'exists'},409);
  await ensureVendorTrips(db);
  await db.prepare('UPDATE companies SET name=?,icons=? WHERE id=?').bind(name,icons.join(','),cid).run();
  await ensureVendorTrips(db);
  return json({ok:true,id:vdId(cid),name,icons:icons.join(',')});
 }
 if(request.method==='POST'&&url.pathname==='/api/trips/vendor'){
  if(!buyer)return json({error:'forbidden'},403);
  if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
  const d=await request.json().catch(()=>null);const name=typeof d?.name==='string'?d.name.trim().replace(/\s+/g,' ').slice(0,150):'';
  if(!name)return json({error:'invalid'},400);
  let c=await db.prepare('SELECT id,name FROM companies WHERE lower(name)=lower(?)').bind(name).first();
  const created=!c;
  if(!c){await db.prepare('INSERT INTO companies (id,name) VALUES (?,?) ON CONFLICT(name) DO NOTHING').bind(crypto.randomUUID(),name).run();c=await db.prepare('SELECT id,name FROM companies WHERE lower(name)=lower(?)').bind(name).first()}
  if(!c)return json({error:'invalid'},400);
  await ensureVendorTrips(db);
  return json({id:vdId(c.id),name:c.name,created});
 }
 if(request.method!=='GET'||url.pathname!=='/api/trips')return json({error:'not_found'},404);
 await ensureVendorTrips(db);await ensureCur(db);
 const rows=buyer
  ?(await db.prepare("SELECT t.id,t.name,t.fx,t.fee,t.cur,c.icons FROM trips t JOIN companies c ON 'vd-'||c.id=t.id ORDER BY t.name COLLATE NOCASE").all()).results
  :(member.company_id?(await db.prepare('SELECT t.id,t.name,t.cur,c.icons FROM trips t JOIN companies c ON c.id=? WHERE t.id=?').bind(member.company_id,vdId(member.company_id)).all()).results:[]);
 return json({trips:rows.map(r=>({id:r.id,name:r.name,icons:r.icons||'',status:'open',joined:true,cur:r.cur||'CNY',...(buyer?{fx:r.fx,fee:r.fee}:{})})),all:buyer});
}
