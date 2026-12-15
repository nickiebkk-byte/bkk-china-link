// Identity provider adapter. AUTH_MODE: 'cf-access' (default, production) | 'oai' (original ChatGPT hosting) | 'dev' (local tests ONLY)
const b64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const jsonPart=s=>JSON.parse(new TextDecoder().decode(b64u(s)));
let jwksCache={at:0,keys:[]};
async function accessKeys(team,force){
 if(!force&&Date.now()-jwksCache.at<3600000&&jwksCache.keys.length)return jwksCache.keys;
 const res=await fetch('https://'+team+'/cdn-cgi/access/certs');
 if(!res.ok)throw new Error('jwks');
 jwksCache={at:Date.now(),keys:(await res.json()).keys??[]};
 return jwksCache.keys;
}
async function verifyAccessJwt(token,env){
 const parts=token.split('.');
 if(parts.length!==3)return null;
 const header=jsonPart(parts[0]),payload=jsonPart(parts[1]);
 if(header.alg!=='RS256')return null;
 const team=String(env.ACCESS_TEAM_DOMAIN||'').replace(/^https?:\/\//,'').replace(/\/$/,'');
 if(!team||!env.ACCESS_AUD)throw new Error('access_not_configured');
 const now=Math.floor(Date.now()/1000);
 const aud=Array.isArray(payload.aud)?payload.aud:[payload.aud];
 if(!aud.includes(env.ACCESS_AUD)||payload.iss!=='https://'+team||!(payload.exp>now)||(payload.nbf&&payload.nbf>now+60))return null;
 let jwk=(await accessKeys(team,false)).find(k=>k.kid===header.kid);
 if(!jwk)jwk=(await accessKeys(team,true)).find(k=>k.kid===header.kid);
 if(!jwk)return null;
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const ok=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64u(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 return ok&&typeof payload.email==='string'?payload:null;
}
// returns {userId,email} or null
async function identify(request,env){
 const mode=env.AUTH_MODE||'cf-access';
 if(mode==='open'){
  // No sign-in needed: anyone with the link acts as the owner. A real session (signed in via the login page) still wins.
  const real=await identify(request,{...env,AUTH_MODE:'session'});
  if(real)return real;
  const ownerEmail=String(env.OWNER_EMAILS||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean)[0];
  const row=ownerEmail?await env.DB.prepare('SELECT id,email FROM users WHERE email=?').bind(ownerEmail).first():null;
  return row?{userId:row.id,email:row.email.trim().toLowerCase(),guest:true}:null;
 }
 if(mode==='oai'){
  const userId=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  return userId&&email?{userId,email}:null;
 }
 if(mode==='dev'){
  const email=request.headers.get('x-dev-user-email')?.trim().toLowerCase();
  return email?{userId:'dev:'+await hash(email),email}:null;
 }
 if(mode==='session'){
  const raw=/(?:^|;\s*)ys_session=([A-Za-z0-9_-]{20,100})/.exec(request.headers.get('Cookie')||'')?.[1];
  if(!raw)return null;
  const row=await env.DB.prepare('SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?').bind(await hash(raw),Date.now()).first();
  return row?{userId:row.id,email:row.email.trim().toLowerCase()}:null;
 }
 const token=request.headers.get('Cf-Access-Jwt-Assertion')||/(?:^|;\s*)CF_Authorization=([^;]+)/.exec(request.headers.get('Cookie')||'')?.[1];
 if(!token)return null;
 try{
  const payload=await verifyAccessJwt(token,env);
  if(!payload)return null;
  const email=payload.email.trim().toLowerCase();
  return {userId:'cf:'+await hash(email),email};
 }catch(error){console.error('Access verification failed',error instanceof Error?error.message:'Error');return null}
}

// ---------- built-in email + password login (AUTH_MODE=session) ----------
const SESSION_MS=30*24*3600*1000, LOCK_MS=15*60*1000, MAX_FAILS=8;
const b64e=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function pbkdf2(password,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256));
}
async function makePass(password){
 const salt=crypto.getRandomValues(new Uint8Array(16));
 return b64e(salt)+'.'+b64e(await pbkdf2(password,salt));
}
async function checkPass(password,stored){
 const [salt,hashed]=String(stored||'.').split('.');
 const expected=await pbkdf2(password,b64d(salt||''));
 const actual=b64d(hashed||'');
 let diff=expected.length^actual.length;
 for(let i=0;i<expected.length;i++)diff|=expected[i]^(actual[i]??0);
 return diff===0;
}
const b64d=s=>{try{return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}catch{return new Uint8Array()}};
const validEmail=v=>typeof v==='string'&&v.length<=200&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());
const validPassword=v=>typeof v==='string'&&v.length>=8&&v.length<=200;
async function blocked(db,keys){
 const now=Date.now();
 for(const key of keys){
  const row=await db.prepare('SELECT fails,since FROM auth_attempts WHERE key=?').bind(key).first();
  if(row&&now-row.since<LOCK_MS&&row.fails>=MAX_FAILS)return true;
 }
 return false;
}
async function noteFail(db,keys){
 const now=Date.now();
 for(const key of keys)await db.prepare(`INSERT INTO auth_attempts(key,fails,since) VALUES(?,1,?)
  ON CONFLICT(key) DO UPDATE SET fails=CASE WHEN ?-since>=${LOCK_MS} THEN 1 ELSE fails+1 END, since=CASE WHEN ?-since>=${LOCK_MS} THEN ? ELSE since END`).bind(key,now,now,now,now).run();
}
async function startSession(db,userId){
 const token=b64e(crypto.getRandomValues(new Uint8Array(32)));
 await db.batch([
  db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').bind(await hash(token),userId,Date.now()+SESSION_MS)
 ]);
 return 'ys_session='+token+'; Max-Age='+SESSION_MS/1000+'; Path=/; HttpOnly; Secure; SameSite=Lax';
}
const authJson=(body,status=200,cookie)=>{
 const headers=new Headers({'Cache-Control':'no-store'});
 if(cookie)headers.append('Set-Cookie',cookie);
 return Response.json(body,{status,headers});
};
async function setPassword(db,userId,password){
 await db.batch([
  db.prepare('UPDATE users SET pass=? WHERE id=?').bind(await makePass(password),userId),
  db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId)
 ]);
}
let profilesReady=false;
let loginCols=false;
async function ensureLoginCols(db){
 if(loginCols)return;
 for(const c of ['last_login INTEGER','last_fail INTEGER','last_fail_reason TEXT']){try{await db.prepare('ALTER TABLE users ADD COLUMN '+c).run()}catch{}}
 loginCols=true;
}
async function noteLogin(db,id,reason){
 try{await ensureLoginCols(db);
  if(reason)await db.prepare('UPDATE users SET last_fail=?,last_fail_reason=? WHERE id=?').bind(Date.now(),reason,id).run();
  else await db.prepare('UPDATE users SET last_login=? WHERE id=?').bind(Date.now(),id).run();
 }catch{}
}
async function ensureProfiles(db){
 if(profilesReady)return;
 await db.prepare("CREATE TABLE IF NOT EXISTS signup_profiles (user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('homepro', 'vendor')), first_name TEXT NOT NULL, last_name TEXT NOT NULL, position TEXT NOT NULL, company_name TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'rejected')), created INTEGER NOT NULL)").run();
 try{await db.prepare('ALTER TABLE signup_profiles ADD COLUMN icons TEXT').run()}catch{}
 profilesReady=true;
}
const isOwnerEmail=async(email,env)=>String(env.OWNER_EMAILS||'').toLowerCase().split(',').map(v=>v.trim()).filter(Boolean).includes(email)||await hash(email)===ownerEmailHash;
const cleanText=(v,max)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,max):'';
const englishOnly=v=>/^[\x20-\x7E]+$/.test(v);
async function authAPI({request,url,env}){
 const db=env.DB;
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return authJson({error:'forbidden'},403);
 const data=await request.json().catch(()=>null);
 if(!data||typeof data!=='object')return authJson({error:'invalid'},400);
 if(url.pathname==='/api/auth/logout'){
  const raw=/(?:^|;\s*)ys_session=([A-Za-z0-9_-]{20,100})/.exec(request.headers.get('Cookie')||'')?.[1];
  if(raw)await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(raw)).run();
  return authJson({ok:true},200,'ys_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax');
 }
 const signup=url.pathname==='/api/auth/signup';
 if(!signup&&url.pathname!=='/api/auth/login')return authJson({error:'not_found'},404);
 if(!validEmail(data.email)||!(signup?validPassword(data.password):typeof data.password==='string'&&data.password.length<=200))return authJson({error:'invalid'},400);
 const email=data.email.trim().toLowerCase();
 const ip=request.headers.get('CF-Connecting-IP')||'unknown';
 const keys=['e:'+await hash(email),'ip:'+await hash(ip)];
 if(await blocked(db,keys)){if(!signup){const u=await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first();if(u)await noteLogin(db,u.id,'locked')}return authJson({error:'locked'},429)}
 if(signup){
  const profile=data.role==='homepro'||data.role==='vendor';
  let info=null;
  if(profile){
   const owner=await isOwnerEmail(email,env);
   const first=cleanText(data.firstName,100),last=cleanText(data.lastName,100),position=cleanText(data.position,100),company=cleanText(data.company,150);
   const icons=Array.isArray(data.icons)?[...new Set(data.icons.map(Number))].filter(n=>Number.isInteger(n)&&n>=0&&n<100):[];
   if(data.role==='vendor'&&!owner&&icons.length!==4)return authJson({error:'icons'},400);
   if(!first||!last||!position||(data.role==='vendor'&&!company&&!owner))return authJson({error:'empty'},400);
   if(data.role==='homepro'&&!owner&&!email.endsWith('@homepro.co.th'))return authJson({error:'domain'},400);
   if(data.role==='vendor'&&!owner&&![first,last,position,company].every(englishOnly))return authJson({error:'english'},400);
   info={owner,role:owner?'homepro':data.role,first,last,position,company:owner?null:(data.role==='vendor'?company:null),icons:(data.role==='vendor'&&!owner)?icons.slice(0,4).join(','):null};
   await ensureProfiles(db);
  }else if(!env.SIGNUP_CODE||await hash(String(data.code??''))!==await hash(String(env.SIGNUP_CODE))){await noteFail(db,keys);return authJson({error:'code'},403)}
  const id=crypto.randomUUID();
  const result=await db.prepare('INSERT INTO users(id,email,pass,created) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING').bind(id,email,await makePass(data.password),Date.now()).run();
  if(!result.meta.changes)return authJson({error:'exists'},409);
  if(info){
   await db.prepare('INSERT INTO signup_profiles(user_id,role,first_name,last_name,position,company_name,status,created,icons) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,info.role,info.first,info.last,info.position,info.company,'pending',Date.now(),info.icons).run();
   if(info.owner)await db.prepare("INSERT INTO memberships (user_id,email,role,company_id,status) VALUES (?,?,'homepro',NULL,'approved') ON CONFLICT(user_id) DO NOTHING").bind(id,email).run();
  }
  await noteLogin(db,id);
  return authJson({ok:true},200,await startSession(db,id));
 }
 const user=await db.prepare('SELECT id,pass FROM users WHERE email=?').bind(email).first();
 const ok=await checkPass(data.password,user?.pass);
 if(!user||!ok){await noteFail(db,keys);if(user)await noteLogin(db,user.id,'credentials');return authJson({error:'credentials'},401)}
 await db.prepare('DELETE FROM auth_attempts WHERE key=?').bind(keys[0]).run();
 await noteLogin(db,user.id);
 return authJson({ok:true},200,await startSession(db,user.id));
}
