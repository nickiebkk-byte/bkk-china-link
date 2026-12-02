// Wishlist (HomePro buyer only): per-trip TARGET per MC (SKU count + sales ฿). ACTUAL is computed in the browser from the work rows.
const wishTable='CREATE TABLE IF NOT EXISTS wishlist (trip_id TEXT NOT NULL, mc TEXT NOT NULL, target_sku INTEGER NOT NULL DEFAULT 0, target_sales REAL NOT NULL DEFAULT 0, target_order REAL NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY (trip_id, mc))';
const wishItemsTable='CREATE TABLE IF NOT EXISTS wish_items (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, name TEXT NOT NULL, mc TEXT NOT NULL DEFAULT \'\', sku INTEGER NOT NULL DEFAULT 1, photo TEXT, sent TEXT NOT NULL DEFAULT \'[]\', created INTEGER NOT NULL)';
let wishReady=false;
async function wishAPI({request,url,db,member,json,trip}){
 if(member?.status!=='approved'||member.role!=='homepro')return json({error:'forbidden'},403);
 if(!wishReady){
  await db.prepare(wishTable).run();
  const cols=(await db.prepare('PRAGMA table_info(wishlist)').all()).results.map(c=>c.name);
  if(!cols.includes('target_order'))await db.prepare('ALTER TABLE wishlist ADD COLUMN target_order REAL NOT NULL DEFAULT 0').run();
  await db.prepare(wishItemsTable).run();
  wishReady=true;
 }
 if(url.pathname==='/api/wishlist/items'||url.pathname==='/api/wishlist/photo'||url.pathname==='/api/wishlist/sent')return wishItems({request,url,db,json,trip});
 if(request.method==='GET'){
  const rows=(await db.prepare('SELECT mc,SUM(target_sku) AS target_sku,SUM(target_sales) AS target_sales,SUM(target_order) AS target_order FROM wishlist WHERE (?1=\'ALL\' OR trip_id=?1) GROUP BY mc ORDER BY mc').bind(trip.id).all()).results;
  return json({items:rows});
 }
 if(request.method==='PUT'){
  let body;try{body=await request.json()}catch{return json({error:'invalid_json'},400)}
  const mc=typeof body?.mc==='string'?body.mc.trim().slice(0,40):'';
  const sku=Math.round(Number(body?.target_sku)),sales=Number(body?.target_sales),ord=Number(body?.target_order??0);
  if(!mc||!Number.isFinite(sku)||sku<0||sku>100000||!Number.isFinite(sales)||sales<0||sales>1e10||!Number.isFinite(ord)||ord<0||ord>1e10)return json({error:'invalid'},400);
  await db.prepare('INSERT INTO wishlist(trip_id,mc,target_sku,target_sales,target_order,updated) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(trip_id,mc) DO UPDATE SET target_sku=?3,target_sales=?4,target_order=?5,updated=?6').bind(trip.id,mc,sku,sales,ord,Date.now()).run();
  return json({ok:true});
 }
 if(request.method==='DELETE'){
  const mc=(url.searchParams.get('mc')||'').trim();
  if(!mc)return json({error:'invalid'},400);
  await db.prepare('DELETE FROM wishlist WHERE trip_id=? AND mc=?').bind(trip.id,mc).run();
  return json({ok:true});
 }
 return json({error:'not_found'},404);
}

const wishPhotoOk=p=>typeof p==='string'&&p.length<=1400000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(p);
async function wishItems({request,url,db,json,trip}){
 if(url.pathname==='/api/wishlist/photo'){
  const r=await db.prepare('SELECT photo FROM wish_items WHERE id=?1 AND (?2=\'ALL\' OR trip_id=?2)').bind(url.searchParams.get('id')||'',trip.id).first();
  if(!r?.photo)return json({error:'not_found'},404);
  const b=Uint8Array.from(atob(r.photo.split(',')[1]),c=>c.charCodeAt(0));
  return new Response(b,{headers:{'content-type':'image/jpeg','cache-control':'private, max-age=3600'}});
 }
 if(url.pathname==='/api/wishlist/sent'&&request.method==='POST'){
  let b;try{b=await request.json()}catch{return json({error:'invalid_json'},400)}
  const id=String(b?.id||''),w=String(b?.work_id||'').slice(0,40);
  const row=await db.prepare('SELECT sent FROM wish_items WHERE id=? AND trip_id=?').bind(id,trip.id).first();
  if(!row||!w)return json({error:'not_found'},404);
  const sent=JSON.parse(row.sent||'[]');if(!sent.includes(w))sent.push(w);
  await db.prepare('UPDATE wish_items SET sent=? WHERE id=?').bind(JSON.stringify(sent),id).run();
  return json({ok:true});
 }
 if(request.method==='GET'){
  const rows=(await db.prepare('SELECT i.id,i.name,i.mc,i.sku,i.sent,i.created,(i.photo IS NOT NULL) AS has_photo FROM wish_items i WHERE (?1=\'ALL\' OR i.trip_id=?1) ORDER BY i.created DESC').bind(trip.id).all()).results;
  const ids=[...new Set(rows.flatMap(r=>JSON.parse(r.sent||'[]')))];
  const refs={};
  for(const w of ids){const x=await db.prepare('SELECT reference_number FROM sourcing_work WHERE id=?').bind(w).first();if(x?.reference_number)refs[w]=x.reference_number}
  return json({items:rows.map(r=>({id:r.id,name:r.name,mc:r.mc,sku:r.sku,created:r.created,has_photo:!!r.has_photo,refs:JSON.parse(r.sent||'[]').map(w=>refs[w]).filter(Boolean)}))});
 }
 if(request.method==='POST'){
  let b;try{b=await request.json()}catch{return json({error:'invalid_json'},400)}
  const name=typeof b?.name==='string'?b.name.trim().slice(0,200):'',mc=typeof b?.mc==='string'?b.mc.trim().slice(0,40):'',sku=Math.round(Number(b?.sku));
  const id=/^[a-f0-9-]{36}$/.test(b?.id??'')?b.id:crypto.randomUUID();
  if(!name||!wishPhotoOk(b?.photo)||!b.photo||!Number.isFinite(sku)||sku<1||sku>100000)return json({error:'invalid'},400);
  await db.prepare('INSERT INTO wish_items(id,trip_id,name,mc,sku,photo,created) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(id) DO NOTHING').bind(id,trip.id,name,mc,sku,b.photo,Date.now()).run();
  return json({id});
 }
 if(request.method==='DELETE'){
  const id=url.searchParams.get('id')||'';
  const row=await db.prepare('SELECT sent FROM wish_items WHERE id=? AND trip_id=?').bind(id,trip.id).first();
  if(!row)return json({error:'not_found'},404);
  if(JSON.parse(row.sent||'[]').length)return json({error:'sent'},409);
  await db.prepare('DELETE FROM wish_items WHERE id=?').bind(id).run();
  return json({ok:true});
 }
 return json({error:'not_found'},404);
}
