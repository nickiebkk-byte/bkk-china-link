// Trip chat: one room per vendor company inside a trip. HomePro sees every room, a vendor only its own.
const CHAT_MAX_IMG=700000;
const chatAvatarOf=(id,a)=>Number.isInteger(a)&&a>=1&&a<=34?a:(Array.from(String(id||'')).reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7)%34)+1;
let chatReady=false;
// safety net: the chat tables are created on first use if the D1 migration has not been applied yet
async function ensureChat(db){
 if(chatReady)return;
 await db.prepare('CREATE TABLE IF NOT EXISTS chat_messages (id TEXT PRIMARY KEY NOT NULL, trip_id TEXT NOT NULL, company_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, sender TEXT NOT NULL, body TEXT NOT NULL DEFAULT \'\', image TEXT, created INTEGER NOT NULL, edited INTEGER)').run();
 await db.prepare('CREATE INDEX IF NOT EXISTS chat_messages_room ON chat_messages (trip_id,company_id,created)').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS chat_reads (trip_id TEXT NOT NULL, company_id TEXT NOT NULL, user_id TEXT NOT NULL, read_at INTEGER NOT NULL, PRIMARY KEY (trip_id,company_id,user_id))').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS chat_presence (trip_id TEXT NOT NULL, user_id TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY (trip_id,user_id))').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS chat_avatars (user_id TEXT PRIMARY KEY NOT NULL, avatar INTEGER NOT NULL)').run();
 chatReady=true;
}
async function chatAPI({request,url,db,member,userId,email,json,owner,trip}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 await ensureChat(db);
 const hp=owner||member.role==='homepro';
 const canAccess=async(tripId,companyId)=>{
  if(!hp&&member.company_id!==companyId)return false;
  return tripId==='vd-'+companyId;
 };
 if(url.pathname==='/api/chat/image'&&request.method==='GET'){
  const row=await db.prepare('SELECT trip_id,company_id,image FROM chat_messages WHERE id=?').bind(url.searchParams.get('id')||'').first();
  if(!row?.image)return json({error:'not_found'},404);
  if(!await canAccess(row.trip_id,row.company_id))return json({error:'forbidden'},403);
  return new Response(Uint8Array.from(atob(row.image.split(',')[1]),v=>v.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400'}});
 }
 if(!trip)return json({error:'trip_required'},409);
 const now=Date.now();
 const touch=()=>db.prepare('INSERT INTO chat_presence (trip_id,user_id,seen) VALUES (?,?,?) ON CONFLICT(trip_id,user_id) DO UPDATE SET seen=excluded.seen').bind(trip.id,userId,now).run();
 const roomFor=async raw=>{
  const id=hp?String(raw||''):member.company_id;
  if(!id)return null;
  return await db.prepare('SELECT id,name FROM companies WHERE id=?').bind(id).first();
 };
 if(request.method==='GET'&&url.pathname==='/api/chat/summary'){
  await touch();
  let rooms=[];
  if(hp){
   rooms=(await db.prepare('SELECT c.id,c.name FROM companies c WHERE c.id=?').bind(String(trip.id).slice(3)).all()).results;
  }else if(member.company_id){
   const c=await db.prepare('SELECT id,name FROM companies WHERE id=?').bind(member.company_id).first();
   if(c)rooms=[c];
  }
  const unread=new Map((await db.prepare(`SELECT company_id,COUNT(*) AS n FROM chat_messages WHERE trip_id=?1 AND user_id!=?2 AND created>COALESCE((SELECT read_at FROM chat_reads r WHERE r.trip_id=?1 AND r.company_id=chat_messages.company_id AND r.user_id=?2),0) GROUP BY company_id`).bind(trip.id,userId).all()).results.map(r=>[r.company_id,r.n]));
  const last=new Map((await db.prepare(`SELECT m.company_id,m.sender,m.role,m.body,(m.image IS NOT NULL) AS img,m.created FROM chat_messages m WHERE m.trip_id=?1 AND m.created=(SELECT MAX(x.created) FROM chat_messages x WHERE x.trip_id=m.trip_id AND x.company_id=m.company_id)`).bind(trip.id).all()).results.map(r=>[r.company_id,r]));
  rooms=rooms.filter(r=>hp||r.id===member.company_id).map(r=>{const l=last.get(r.id);return {id:r.id,name:r.name,unread:unread.get(r.id)||0,last:l?{sender:l.sender,role:l.role,body:String(l.body).slice(0,80),img:!!l.img,at:l.created}:null}});
  return json({hp,me:userId,trip:{id:trip.id,name:trip.name,closed:trip.status==='closed'},rooms,total:rooms.reduce((s,r)=>s+r.unread,0)});
 }
 if(request.method==='GET'&&url.pathname==='/api/chat'){
  const room=await roomFor(url.searchParams.get('room'));
  if(!room)return json({error:'room'},404);
  await touch();
  const members=(await db.prepare(`SELECT m.user_id,m.email,m.role,sp.first_name,sp.last_name,p.seen,av.avatar FROM memberships m LEFT JOIN chat_avatars av ON av.user_id=m.user_id LEFT JOIN signup_profiles sp ON sp.user_id=m.user_id LEFT JOIN chat_presence p ON p.trip_id=?1 AND p.user_id=m.user_id WHERE m.status='approved' AND ((m.role='vendor' AND m.company_id=?2 ) OR (m.role='homepro' )) ORDER BY m.role DESC,sp.first_name`).bind(trip.id,room.id).all().catch(()=>({results:[]}))).results.map(m=>({id:m.user_id,role:m.role,name:String(m.first_name||String(m.email||'').split('@')[0]||'user').slice(0,40)+(m.last_name?' '+String(m.last_name).slice(0,1)+'.':''),online:!!m.seen&&now-m.seen<45000,seen:m.seen||null,avatar:chatAvatarOf(m.user_id,m.avatar)}));
  const rows=(await db.prepare('SELECT id,user_id,role,sender,body,(image IS NOT NULL) AS img,created,edited FROM chat_messages WHERE trip_id=? AND company_id=? ORDER BY created DESC,id DESC LIMIT 200').bind(trip.id,room.id).all()).results.reverse();
  if(url.searchParams.get('read')==='1')await db.prepare('INSERT INTO chat_reads (trip_id,company_id,user_id,read_at) VALUES (?,?,?,?) ON CONFLICT(trip_id,company_id,user_id) DO UPDATE SET read_at=excluded.read_at').bind(trip.id,room.id,userId,now).run();
  return json({room,me:userId,members,messages:rows.map(r=>({...r,img:!!r.img}))});
 }
 if(request.method!=='POST')return json({error:'not_found'},404);
 const data=await request.json().catch(()=>null)||{};
 const own=async id=>{
  const row=typeof id==='string'?await db.prepare('SELECT id,trip_id,company_id,body,image FROM chat_messages WHERE id=?').bind(id).first():null;
  return row&&row.trip_id===trip.id&&await canAccess(row.trip_id,row.company_id)?row:null;
 };
 if(url.pathname==='/api/chat/send'){
  const room=await roomFor(data.room);
  if(!room)return json({error:'room'},404);
  const body=typeof data.body==='string'?data.body.trim().slice(0,2000):'';
  let image=null;
  if(data.image!=null){
   if(typeof data.image!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.image)||data.image.length>CHAT_MAX_IMG)return json({error:'image'},400);
   image=data.image;
  }
  if(!body&&!image)return json({error:'empty'},400);
  const prof=await db.prepare('SELECT first_name FROM signup_profiles WHERE user_id=?').bind(userId).first().catch(()=>null);
  const sender=String(prof?.first_name||String(email||'').split('@')[0]||'user').slice(0,40);
  const id=crypto.randomUUID();
  await db.prepare('INSERT INTO chat_messages (id,trip_id,company_id,user_id,role,sender,body,image,created) VALUES (?,?,?,?,?,?,?,?,?)').bind(id,trip.id,room.id,userId,hp?'homepro':'vendor',sender,body,image,now).run();
  await ntfyNotify(db,hp?'company:'+room.id:'homepro','💬 '+(hp?'HomePro':room.name)+' · '+trip.name,sender+': '+(body||'📷'));
  return json({ok:true,id,created:now});
 }
 if(url.pathname==='/api/chat/edit'){
  const row=await own(data.id);
  if(!row)return json({error:'not_found'},404);
  const body=typeof data.body==='string'?data.body.trim().slice(0,2000):'';
  if(!body&&!row.image)return json({error:'empty'},400);
  await db.prepare('UPDATE chat_messages SET body=?,edited=? WHERE id=?').bind(body,now,row.id).run();
  return json({ok:true});
 }
 if(url.pathname==='/api/chat/delete'){
  const row=await own(data.id);
  if(!row)return json({error:'not_found'},404);
  await db.prepare('DELETE FROM chat_messages WHERE id=?').bind(row.id).run();
  return json({ok:true});
 }
 if(url.pathname==='/api/chat/clear'){
  if(!hp)return json({error:'forbidden'},403);
  const room=await roomFor(data.room);
  if(!room)return json({error:'room'},404);
  const r=await db.prepare('DELETE FROM chat_messages WHERE trip_id=? AND company_id=?').bind(trip.id,room.id).run();
  return json({ok:true,removed:r.meta?.changes??0});
 }
 if(url.pathname==='/api/chat/avatar'){
  const n=Number(data.n);
  if(!(Number.isInteger(n)&&n>=1&&n<=34))return json({error:'invalid'},400);
  await db.prepare('INSERT INTO chat_avatars (user_id,avatar) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET avatar=excluded.avatar').bind(userId,n).run();
  return json({ok:true,avatar:n});
 }
 if(url.pathname==='/api/chat/read'){
  const room=await roomFor(data.room);
  if(!room)return json({error:'room'},404);
  await db.prepare('INSERT INTO chat_reads (trip_id,company_id,user_id,read_at) VALUES (?,?,?,?) ON CONFLICT(trip_id,company_id,user_id) DO UPDATE SET read_at=excluded.read_at').bind(trip.id,room.id,userId,now).run();
  return json({ok:true});
 }
 return json({error:'not_found'},404);
}
