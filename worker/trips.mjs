// Workspace = one Vendor (company). Each company gets one hidden "trip" row (id 'vd-<companyId>') so every
// per-workspace table (work, FX/fee, wishlist, chat, PI, KL) keeps using trip_id. No keys, no members.
// HomePro (and owner) may enter any Vendor or the read-only 'ALL' view; a Vendor may enter only its own company.
const vdId=cid=>'vd-'+cid;
async function ensureVendorTrips(db){
 const now=Date.now();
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
 if(request.method!=='GET'||url.pathname!=='/api/trips')return json({error:'not_found'},404);
 const buyer=owner||member.role==='homepro';
 await ensureVendorTrips(db);
 const rows=buyer
  ?(await db.prepare("SELECT t.id,t.name FROM trips t JOIN companies c ON 'vd-'||c.id=t.id ORDER BY t.name COLLATE NOCASE").all()).results
  :(member.company_id?(await db.prepare('SELECT id,name FROM trips WHERE id=?').bind(vdId(member.company_id)).all()).results:[]);
 return json({trips:rows.map(r=>({id:r.id,name:r.name,status:'open',joined:true})),all:buyer});
}
