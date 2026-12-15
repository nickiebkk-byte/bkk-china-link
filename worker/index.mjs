/*__AUTH__*/
/*__OCR_API__*/
/*__OFFER_API__*/
/*__WORK_API__*/
/*__LIFECYCLE_API__*/
/*__COMMERCIAL_API__*/
/*__KL_API__*/
/*__WISH_API__*/
/*__PI_API__*/
/*__CHAT_API__*/
/*__FILES_API__*/
/*__TRIPS_API__*/
const html = __HTML_ASSET__;
const piHtml = __PI_HTML_ASSET__;
const chatJs = __CHAT_JS_ASSET__;
const uploadJs = __UPLOAD_JS_ASSET__;
const pickJs = __PDFPICK_JS_ASSET__;
const artwork = __ARTWORK_ASSETS__;
const vendorLibs = __VENDOR_ASSETS__;
const vendorWasm = __VENDOR_WASM__;
const sample = __SAMPLE_ASSET__;
const icons = __ICON_ASSETS__;
const loginAssets = __LOGIN_ASSETS__;
const manifest = JSON.stringify({name:'BKK CHINA LINK',short_name:'CHINA BKK',start_url:'/',scope:'/',display:'standalone',background_color:'#112044',theme_color:'#112044',icons:[{src:'/icons/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icons/icon-512.png',sizes:'512x512',type:'image/png'},{src:'/icons/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]});
const ownerEmailHash = 'a0b308be875fbb9d2c505da4da14eed6b16fe1040fa3dfb49fe0c4b63593a020';
const json = (body, status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const selectMembership = `SELECT m.role, m.status, m.company_id, c.name AS company
 FROM memberships m LEFT JOIN companies c ON c.id=m.company_id WHERE m.user_id=?`;
async function hash(text){
 const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
export default {
 async fetch(request, env){
  const url = new URL(request.url);
  if(url.pathname==='/'&&request.method==='GET')return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}});
  if(url.pathname==='/pdfpick.js'&&request.method==='GET')return new Response(pickJs,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'}});
  if(url.pathname==='/upload.js'&&request.method==='GET')return new Response(uploadJs,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'}});
  if(url.pathname==='/chat.js'&&request.method==='GET')return new Response(chatJs,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'}});
  const vendorWasmName=/^\/vendor\/([a-z0-9_]+\.wasm)$/.exec(url.pathname)?.[1];
  if(request.method==='GET'&&vendorWasmName&&Object.hasOwn(vendorWasm,vendorWasmName)){const bin=Uint8Array.from(atob(vendorWasm[vendorWasmName]),c=>c.charCodeAt(0));return new Response(bin,{headers:{'Content-Type':'application/wasm','Cache-Control':'public, max-age=86400'}})}
  const vendorLib=/^\/vendor\/([a-z.-]+\.m?js)$/.exec(url.pathname)?.[1];
  if(request.method==='GET'&&vendorLib&&Object.hasOwn(vendorLibs,vendorLib))return new Response(vendorLibs[vendorLib],{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'public, max-age=86400'}});
  if(url.pathname==='/pi'&&request.method==='GET')return new Response(piHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}});
  if(request.method==='GET'&&url.pathname==='/manifest.webmanifest')return new Response(manifest,{headers:{'Content-Type':'application/manifest+json','Cache-Control':'public, max-age=3600'}});
  const iconName=url.pathname==='/apple-touch-icon.png'||url.pathname==='/favicon.ico'?(url.pathname==='/favicon.ico'?'favicon-64.png':'apple-touch-icon.png'):/^\/icons\/([a-z0-9-]+\.png)$/.exec(url.pathname)?.[1];
  if(request.method==='GET'&&iconName&&Object.hasOwn(icons,iconName))return new Response(Uint8Array.from(atob(icons[iconName]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=86400'}});
  const loginAsset=/^\/login-assets\/([a-z0-9-]+\.webp)$/.exec(url.pathname)?.[1];
  if(request.method==='GET'&&loginAsset&&Object.hasOwn(loginAssets,loginAsset))return new Response(Uint8Array.from(atob(loginAssets[loginAsset]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400'}});
  const artworkKey=/^\/artwork\/([a-z0-9]+)\.webp$/.exec(url.pathname)?.[1];
  if(!artworkKey&&!url.pathname.startsWith('/api/')&&url.pathname!=='/sample.jpg')return new Response('Not found',{status:404});
  if(url.pathname.startsWith('/api/auth/'))return await authAPI({request,url,env});
  const identity=await identify(request,env);
  if(!identity)return json({error:'signin'},401);
  const {userId,email}=identity;
  const owner=await hash(email)===ownerEmailHash||String(env.OWNER_EMAILS||'').toLowerCase().split(',').map(v=>v.trim()).filter(Boolean).includes(email);
  const db=env.DB;
  const membership=()=>db.prepare(selectMembership).bind(userId).first();
  try{
   const member=await membership();
   if(artworkKey&&request.method==='GET'){
    const asset=Object.hasOwn(artwork,artworkKey)?artwork[artworkKey]:null;
    if(!asset)return json({error:'not_found'},404);
    if(member?.status!=='approved'||(artworkKey!=='mascot'&&member.role!=='homepro')||(asset.reference&&!owner))return json({error:'forbidden'},403);
    return new Response(Uint8Array.from(atob(asset.bytes),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store'}});
   }
   if(url.pathname==='/api/notify'||url.pathname==='/api/notify/test')return await notifyAPI({request,url,db,member,json});
   if(url.pathname==='/api/translate'&&request.method==='POST'){
    if(member?.status!=='approved')return json({error:'forbidden'},403);
    const body=await request.json().catch(()=>({})),to=['th','en','zh'].includes(body.to)?body.to:null;
    const texts=Array.isArray(body.texts)?body.texts.slice(0,120).map(v=>typeof v==='string'?v.slice(0,400):''):[];
    if(!to||!env.AI)return json({texts,translated:false});
    const detect=v=>/[\u0E00-\u0E7F]/.test(v)?'th':/[\u3400-\u9FFF]/.test(v)?'zh':'en';
    const out=await Promise.all(texts.map(async v=>{
     if(!v.trim()||!/[A-Za-z\u0E00-\u0E7F\u3400-\u9FFF]{2}/.test(v))return v;
     const from=detect(v);if(from===to)return v;
     try{const r=await env.AI.run('@cf/meta/m2m100-1.2b',{text:v,source_lang:from,target_lang:to});return r?.translated_text||v}catch{return v}
    }));
    return json({texts:out,translated:true});
   }
   if(url.pathname==='/api/ocr')return await ocrAPI({request,url,env,db,member,userId,json});
   if(url.pathname==='/api/extract')return await extractAPI({request,env,db,member,userId,owner,json});
   if(url.pathname==='/api/trips'||url.pathname.startsWith('/api/trips/'))return await tripsAPI({request,url,db,member,userId,json,owner});
   let trip=null;
   if(['/api/commercial','/api/delivery','/api/sales','/api/kl','/api/wishlist','/api/wishlist/items','/api/wishlist/photo','/api/wishlist/sent'].includes(url.pathname)||url.pathname.startsWith('/api/pi/')||url.pathname==='/api/files'||url.pathname.startsWith('/api/files/')||url.pathname==='/api/work'||url.pathname.startsWith('/api/work/')||(url.pathname.startsWith('/api/chat')&&url.pathname!=='/api/chat/image')){
    if(member?.status!=='approved')return json({error:'forbidden'},403);
    const found=await resolveTrip({request,db,member,owner,env});
    if(found.trip?.all&&!(request.method==='GET'&&(url.pathname==='/api/commercial'||(url.pathname.startsWith('/api/work')&&url.pathname!=='/api/work/rates')||url.pathname==='/api/files'||url.pathname==='/api/files/get'||url.pathname==='/api/files/thumb'||url.pathname==='/api/delivery'||url.pathname==='/api/sales'||url.pathname==='/api/wishlist'||url.pathname==='/api/wishlist/items'||url.pathname==='/api/wishlist/photo'))){
     // Admin (owner) may change anything from the ALL view: an existing row/file keeps its own vendor, a new one goes to the vendor named in X-Vd.
     if(!(owner||member.role==='homepro')||request.method==='GET')return json({error:'all_readonly'},403);
     let tid=null;
     try{const d=await request.clone().json();const rid=typeof d?.id==='string'?d.id:'';if(rid){tid=(await db.prepare('SELECT trip_id FROM sourcing_work WHERE id=?').bind(rid).first())?.trip_id||null;if(!tid){try{tid=(await db.prepare('SELECT trip_id FROM stored_file WHERE id=?').bind(rid).first())?.trip_id||null}catch{}}}}catch{}
     tid=tid||request.headers.get('X-Vd');
     if(!tid&&url.pathname==='/api/work'){try{const d=await request.clone().json();if(d?.source==='upload'&&d?.kind==='field'&&typeof d.vendor==='string'&&d.vendor.trim())return await workflowAPI({request,url,db,member,userId,json,owner,trip:found.trip})}catch{}}
     if(!tid||!/^vd-[A-Za-z0-9-]{1,64}$/.test(tid))return json({error:'pick_vendor'},409);
     const t2=await db.prepare('SELECT id,name,status,fx,fee FROM trips WHERE id=?').bind(tid).first();
     if(!t2)return json({error:'pick_vendor'},409);
     found.trip=t2;
    }
    if(!found.trip)return json({error:found.error},found.error==='trip_required'?409:403);
    trip=found.trip;
    if(request.method!=='GET'&&trip.status==='closed'&&!owner)return json({error:'trip_closed'},403);
   }
   if(url.pathname==='/api/chat'||url.pathname.startsWith('/api/chat/'))return await chatAPI({request,url,db,member,userId,email,json,owner,trip});
   if(url.pathname==='/api/files'||url.pathname.startsWith('/api/files/'))return await filesAPI({request,url,db,member,userId,json,trip,owner,bucket:env.FILES});
   if(url.pathname.startsWith('/api/pi/'))return await piAPI({request,url,db,member,userId,json,owner,trip});
   if(url.pathname.startsWith('/api/wishlist'))return await wishAPI({request,url,db,member,json,trip});
   if(url.pathname==='/api/kl')return await klAPI({request,url,db,member,json,trip});
   if(url.pathname==='/api/commercial')return await commercialAPI({request,url,db,member,json,trip});
   if(['/api/delivery','/api/sales'].includes(url.pathname))return await lifecycleAPI({request,url,db,member,userId,json,trip});
   if(url.pathname==='/api/work'||url.pathname.startsWith('/api/work/'))return await workflowAPI({request,url,db,member,userId,json,owner,trip});
   if(url.pathname==='/api/offers'||url.pathname.startsWith('/api/offers/'))return await offersAPI({request,url,db,member,userId,json});
   if(request.method==='GET'){
    if(url.pathname==='/api/account'){
     await ensureProfiles(db);
     const profile=await db.prepare('SELECT role,status,first_name,last_name,position,company_name FROM signup_profiles WHERE user_id=?').bind(userId).first();
     const shownMember=member?{...member,first_name:profile?.first_name,last_name:profile?.last_name,position:profile?.position}:profile?{role:profile.role,status:profile.status,company_id:null,company:profile.company_name,first_name:profile.first_name,last_name:profile.last_name,position:profile.position,profile_only:true}:null;
     const companies=member&&!owner&&member.role!=='homepro'?[]:(await db.prepare('SELECT id,name FROM companies ORDER BY name').all()).results;
     if(owner)await ensureLoginCols(db);
     const requests=owner&&identity.guest!==true&&member?.status==='approved'?(await db.prepare(`SELECT * FROM (SELECT m.user_id,m.email,m.role,m.status,m.company_id,c.name AS company,sp.first_name,sp.last_name,sp.position,0 AS profile_only,u0.last_login,u0.last_fail,u0.last_fail_reason FROM memberships m LEFT JOIN companies c ON c.id=m.company_id LEFT JOIN signup_profiles sp ON sp.user_id=m.user_id LEFT JOIN users u0 ON u0.id=m.user_id UNION ALL SELECT p.user_id,u.email,p.role,p.status,NULL,p.company_name,p.first_name,p.last_name,p.position,1,u.last_login,u.last_fail,u.last_fail_reason FROM signup_profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id NOT IN (SELECT user_id FROM memberships)) WHERE user_id<>? ORDER BY status,email`).bind(userId).all()).results:[];
     await ensureChat(db);
     const myAv=await db.prepare('SELECT avatar FROM chat_avatars WHERE user_id=?').bind(userId).first();
     const upUsers=await uploadUsers(db);
     const reqs=Array.isArray(requests)?requests.map(r=>({...r,can_upload:upUsers.includes(r.user_id)})):requests;
     return json({member:shownMember?{...shownMember,avatar:chatAvatarOf(userId,myAv?.avatar),can_upload:member?.status==='approved'}:shownMember,owner,companies,requests:reqs,scope:await hash(userId),guest:identity.guest===true});
    }
    if(url.pathname==='/sample.jpg'){
     if(!owner||member?.status!=='approved')return json({error:'forbidden'},403);
     return new Response(Uint8Array.from(atob(sample),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}});
    }
   }
   if(request.method!=='POST')return json({error:'not_found'},404);
   if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
   const data=await request.json().catch(()=>null);
   if(!data||typeof data!=='object')return json({error:'invalid'},400);
   if(url.pathname==='/api/register'){
    await ensureProfiles(db);
    if(member||await db.prepare('SELECT user_id FROM signup_profiles WHERE user_id=?').bind(userId).first())return json({error:'registered'},409);
    const {role,companyId}=data;
    if((role!=='homepro'&&role!=='vendor')||(owner&&role!=='homepro'))return json({error:'invalid'},400);
    const company=role==='vendor'&&typeof companyId==='string'
     ?await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first():null;
    if(role==='vendor'&&!company)return json({error:'company'},400);
    await db.prepare('INSERT INTO memberships (user_id,email,role,company_id,status) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING')
     .bind(userId,email,role,company?.id??null,owner?'approved':'pending').run();
    if(!owner)await ntfyNotify(db,'homepro','มีคนสมัครใหม่รออนุมัติ','บทบาท: '+role+(company?'':'')+' · '+email);
    return json({member:await membership()});
   }
   if(url.pathname==='/api/account/avatar'){
    if(member?.status!=='approved')return json({error:'forbidden'},403);
    const n=Number(data.n);
    if(!(Number.isInteger(n)&&n>=1&&n<=34))return json({error:'invalid'},400);
    await ensureChat(db);
    await db.prepare('INSERT INTO chat_avatars (user_id,avatar) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET avatar=excluded.avatar').bind(userId,n).run();
    return json({ok:true,avatar:n});
   }
   if(url.pathname==='/api/account/icons'){
    if(member?.status!=='approved'||member.role!=='vendor'||!member.company_id)return json({error:'forbidden'},403);
    const list=Array.isArray(data.icons)?[...new Set(data.icons.map(Number))].filter(n=>Number.isInteger(n)&&n>=0&&n<100):[];
    if(list.length!==4)return json({error:'invalid'},400);
    await db.prepare('ALTER TABLE companies ADD COLUMN icons TEXT').run().catch(()=>{});
    await db.prepare('UPDATE companies SET icons=? WHERE id=?').bind(list.join(','),member.company_id).run();
    return json({ok:true,icons:list.join(',')});
   }
   if(!owner||identity.guest===true||member?.status!=='approved')return json({error:'forbidden'},403);
   if(url.pathname==='/api/company'){
    const name=typeof data.name==='string'?data.name.trim():'';
    if(!name||name.length>150)return json({error:'invalid'},400);
    const result=await db.prepare('INSERT INTO companies (id,name) VALUES (?,?) ON CONFLICT(name) DO NOTHING').bind(crypto.randomUUID(),name).run();
    return result.meta.changes?json({ok:true}):json({error:'duplicate'},409);
   }
   if(url.pathname==='/api/company/rename'||url.pathname==='/api/company/delete'){
    const id=typeof data.id==='string'?data.id:'';
    if(!await db.prepare('SELECT id FROM companies WHERE id=?').bind(id).first())return json({error:'not_found'},404);
    if(url.pathname==='/api/company/rename'){
     const name=typeof data.name==='string'?data.name.trim():'';
     if(!name||name.length>150)return json({error:'invalid'},400);
     const result=await db.prepare('UPDATE companies SET name=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM companies WHERE name=? AND id<>?)').bind(name,id,name,id).run();
     return result.meta.changes?json({ok:true}):json({error:'duplicate'},409);
    }
    // Deleting a vendor removes its whole workspace (products, offers, requests, PI, chat, wishlist, KL). Accounts are never deleted: they must be removed or moved first.
    const co=await db.prepare('SELECT name FROM companies WHERE id=?').bind(id).first();
    if(typeof data.name!=='string'||data.name.trim()!==String(co?.name??'').trim())return json({error:'name_mismatch'},400);
    if(await db.prepare('SELECT 1 AS ok FROM memberships WHERE company_id=?').bind(id).first())return json({error:'members'},409);
    try{
     const tripId='vd-'+id;
     const have=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(r=>r.name));
     const works='(SELECT id FROM sourcing_work WHERE trip_id=?1 OR company_id=?2)',rounds='(SELECT id FROM kl_rounds WHERE trip_id=?1)',pis='(SELECT id FROM pi_doc WHERE trip_id=?1 OR company_id=?2)';
     const plan=[['pi_item','pi_id IN '+pis],['pi_audit','trip_id=?1'],['pi_doc','trip_id=?1 OR company_id=?2'],['kl_order_log','round_id IN '+rounds],['kl_orders','round_id IN '+rounds],['kl_rounds','trip_id=?1'],
      ['chat_messages','trip_id=?1 OR company_id=?2'],['chat_reads','trip_id=?1'],['wishlist','trip_id=?1'],['wish_items','trip_id=?1'],['sourcing_delivery','work_id IN '+works],['sourcing_sales','work_id IN '+works],['sourcing_commercial','work_id IN '+works],['sourcing_company_cost','company_id=?2']];
     const stmts=plan.filter(([t])=>have.has(t)).map(([t,w])=>db.prepare('DELETE FROM '+t+' WHERE '+w).bind(...(w.includes('?2')?[tripId,id]:[tripId])));
     stmts.push(db.prepare('UPDATE sourcing_work SET source_id=NULL WHERE trip_id=?1 OR company_id=?2').bind(tripId,id),db.prepare('DELETE FROM sourcing_work WHERE trip_id=?1 OR company_id=?2').bind(tripId,id),
      db.prepare('DELETE FROM trips WHERE id=?1').bind(tripId),db.prepare('DELETE FROM companies WHERE id=?1').bind(id));
     await db.batch(stmts);
     return json({ok:true});
    }catch{return json({error:'conflict'},409)}
   }
   if(url.pathname==='/api/access/update'){
    const {role,companyId}=data;
    if(typeof data.userId!=='string'||data.userId===userId||!['homepro','vendor'].includes(role))return json({error:'invalid'},400);
    if(!await db.prepare('SELECT user_id FROM memberships WHERE user_id=?').bind(data.userId).first())return json({error:'not_found'},404);
    const company=role==='vendor'&&typeof companyId==='string'?await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first():null;
    if(role==='vendor'&&!company)return json({error:'company'},400);
    await db.prepare('UPDATE memberships SET role=?,company_id=? WHERE user_id=?').bind(role,company?.id??null,data.userId).run();
    return json({ok:true});
   }
   if(url.pathname==='/api/access/upload'){
    if(typeof data.userId!=='string'||typeof data.allow!=='boolean')return json({error:'invalid'},400);
    if(!await db.prepare('SELECT user_id FROM memberships WHERE user_id=?').bind(data.userId).first())return json({error:'not_found'},404);
    await setUploadUser(db,data.userId,data.allow);
    return json({ok:true});
   }
   if(url.pathname==='/api/access/delete'){
    if(typeof data.userId!=='string'||data.userId===userId)return json({error:'invalid'},400);
    const target=await db.prepare('SELECT email FROM memberships WHERE user_id=?').bind(data.userId).first();
    if(target&&String(env.OWNER_EMAILS||'').toLowerCase().split(',').map(v=>v.trim()).includes(String(target.email).trim().toLowerCase()))return json({error:'forbidden'},403);
    try{
     await ensureProfiles(db);
     await db.prepare('DELETE FROM memberships WHERE user_id=?').bind(data.userId).run();
     await db.prepare('DELETE FROM signup_profiles WHERE user_id=?').bind(data.userId).run();
     await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(data.userId).run();
     await db.prepare('DELETE FROM users WHERE id=?').bind(data.userId).run();
     return json({ok:true});
    }catch{return json({error:'conflict'},409)}
   }
   if(url.pathname==='/api/access/reset'){
    if(!['session','open'].includes(env.AUTH_MODE)||typeof data.userId!=='string'||data.userId===userId||!validPassword(data.password))return json({error:'invalid'},400);
    await ensureProfiles(db);
    if(!await db.prepare('SELECT user_id FROM memberships WHERE user_id=? UNION SELECT user_id FROM signup_profiles WHERE user_id=?').bind(data.userId,data.userId).first())return json({error:'not_found'},404);
    await setPassword(db,data.userId,data.password);
    return json({ok:true});
   }
   if(url.pathname==='/api/access'){
    if(!['approved','rejected'].includes(data.status)||typeof data.userId!=='string'||data.userId===userId)return json({error:'invalid'},400);
    await ensureProfiles(db);
    if(!await db.prepare('SELECT user_id FROM memberships WHERE user_id=?').bind(data.userId).first()){
     const profile=await db.prepare('SELECT role,company_name,status,icons FROM signup_profiles WHERE user_id=?').bind(data.userId).first(),user=await db.prepare('SELECT email FROM users WHERE id=?').bind(data.userId).first();
     if(!profile||!user)return json({error:'not_found'},404);
     if(data.status==='rejected'){await db.prepare("UPDATE signup_profiles SET status='rejected' WHERE user_id=?").bind(data.userId).run();return json({ok:true})}
     let companyId=null;
     if(profile.role==='vendor'){
      await db.prepare('INSERT INTO companies (id,name) VALUES (?,?) ON CONFLICT(name) DO NOTHING').bind(crypto.randomUUID(),profile.company_name).run();
      companyId=(await db.prepare('SELECT id FROM companies WHERE name=?').bind(profile.company_name).first())?.id??null;
      if(!companyId)return json({error:'company'},400);
      if(profile.icons){await db.prepare('ALTER TABLE companies ADD COLUMN icons TEXT').run().catch(()=>{});await db.prepare("UPDATE companies SET icons=? WHERE id=? AND (icons IS NULL OR icons='')").bind(profile.icons,companyId).run().catch(()=>{})}
     }
     await db.prepare("INSERT INTO memberships (user_id,email,role,company_id,status) VALUES (?,?,?,?,'approved') ON CONFLICT(user_id) DO UPDATE SET status='approved'").bind(data.userId,user.email,profile.role,companyId).run();
     return json({ok:true});
    }
    await db.prepare('UPDATE memberships SET status=? WHERE user_id=?').bind(data.status,data.userId).run();
    return json({ok:true});
   }
   return json({error:'not_found'},404);
  }catch(error){
   console.error('Membership request failed',error instanceof Error?error.name:'Error');
   const staff=owner||(await membership().catch(()=>null))?.role==='homepro';
   return json({error:'unavailable',...(staff&&url.pathname.startsWith('/api/work')?{detail:String(error?.message||error).slice(0,200)}:{})},503);
  }
 }
};
