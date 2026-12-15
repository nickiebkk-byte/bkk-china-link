// Tests the in-app email+password login (AUTH_MODE=session) against an in-memory SQLite imitating D1.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let args=[];const o={bind(...a){args=a;return o},
 async first(){return sqlite.prepare(sql).get(...args)??null},
 async all(){return {results:sqlite.prepare(sql).all(...args)}},
 async run(){const r=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}};return o};
const DB={prepare:stmt,async batch(list){sqlite.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const rawWorker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
// tests act inside the migrated default trip: members of every approved account, like the migration does
const worker={fetch:async(req,env)=>{sqlite.exec("INSERT OR IGNORE INTO trips(id,name,status,created) SELECT 'vd-'||id,name,'open',0 FROM companies;UPDATE sourcing_work SET trip_id='vd-'||company_id WHERE trip_id='trip-trial' AND company_id IS NOT NULL;UPDATE kl_rounds SET trip_id=(SELECT MIN(id) FROM trips WHERE id LIKE 'vd-%') WHERE trip_id='trip-trial'");const em=(req.headers.get('x-dev-user-email')||'').toLowerCase();const mr=sqlite.prepare("SELECT company_id FROM memberships WHERE lower(email)=? AND role<>'homepro'").get(em);const vdt=mr&&mr.company_id?'vd-'+mr.company_id:(sqlite.prepare("SELECT trip_id AS i FROM sourcing_work WHERE trip_id LIKE 'vd-%' ORDER BY touched DESC,rowid DESC LIMIT 1").get()?.i||sqlite.prepare("SELECT MIN(id) AS i FROM trips WHERE id LIKE 'vd-%'").get()?.i||'trip-trial');let vdt2=vdt;if(req.method==='POST'&&!(mr&&mr.company_id)){try{const b=await req.clone().json();if(b&&typeof b.companyId==='string'&&sqlite.prepare('SELECT 1 FROM companies WHERE id=?').get(b.companyId))vdt2='vd-'+b.companyId;const w=b&&typeof b.id==='string'?sqlite.prepare('SELECT trip_id FROM sourcing_work WHERE id=?').get(b.id):null;if(w&&w.trip_id)vdt2=w.trip_id}catch{}}if(req.method==='GET'&&!(mr&&mr.company_id)&&/^\/api\/(work\?|work$|commercial)/.test(new URL(req.url).pathname+new URL(req.url).search))vdt2='ALL';const h=new Headers(req.headers);h.set('X-Trip',vdt2);return rawWorker.fetch(new Request(req,{headers:h}),env)}};
const env={DB,AUTH_MODE:'session',OWNER_EMAILS:'boss@example.com',SIGNUP_CODE:'INVITE-1'};
const origin='https://t.example';
let n=0;const ok=(name,c)=>{assert.ok(c,name);console.log('  ✓',name);n++};
async function req(method,path,{body,cookie,org=origin,ip='1.1.1.1'}={}){
 const headers={'CF-Connecting-IP':ip};
 if(cookie)headers.Cookie=cookie;
 if(method==='POST'){headers.Origin=org;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 const sc=res.headers.get('set-cookie')||'';
 const type=res.headers.get('content-type')||'';
 return {status:res.status,data:type.includes('json')?await res.json():null,cookie:/ys_session=([^;]*)/.exec(sc)?.[1],sc};
}
const pw='correct-horse-1';
let r=await req('GET','/api/account'); ok('no cookie → 401',r.status===401);
r=await req('POST','/api/auth/signup',{body:{email:'boss@example.com',password:pw}}); ok('signup without invite code rejected',r.status===403);
r=await req('POST','/api/auth/signup',{body:{email:'boss@example.com',password:pw,code:'wrong'}}); ok('signup with wrong code rejected',r.status===403);
r=await req('POST','/api/auth/signup',{body:{email:'boss@example.com',password:'short',code:'INVITE-1'}}); ok('short password rejected',r.status===400);
r=await req('POST','/api/auth/signup',{body:{email:'Boss@Example.com',password:pw,code:'INVITE-1'}}); ok('signup with code succeeds',r.status===200&&!!r.cookie);
ok('cookie is HttpOnly+Secure+SameSite',/HttpOnly/.test(r.sc)&&/Secure/.test(r.sc)&&/SameSite=Lax/.test(r.sc)&&/Max-Age=2592000/.test(r.sc));
const stored=sqlite.prepare('SELECT pass FROM users').get().pass; ok('password stored hashed, not plain',!stored.includes(pw));
ok('session token stored hashed',sqlite.prepare('SELECT token_hash FROM sessions').get().token_hash!==r.cookie);
const ck='ys_session='+r.cookie;
let a=await req('GET','/api/account',{cookie:ck}); ok('cookie → /api/account 200 as owner',a.status===200&&a.data.owner===true);
r=await req('POST','/api/auth/signup',{body:{email:'boss@example.com',password:pw,code:'INVITE-1'}}); ok('duplicate signup → 409',r.status===409);
r=await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:'wrong-password'}}); ok('wrong password → 401',r.status===401);
r=await req('POST','/api/auth/login',{body:{email:'nobody@example.com',password:pw}}); ok('unknown user → 401',r.status===401);
r=await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:pw},org:'https://evil.example'}); ok('cross-origin POST rejected',r.status===403);
r=await req('POST','/api/auth/login',{body:{email:'BOSS@example.com',password:pw}}); ok('login (case-insensitive email) succeeds',r.status===200&&!!r.cookie);
const ck2='ys_session='+r.cookie;
r=await req('POST','/api/auth/logout',{body:{},cookie:ck2}); ok('logout ok',r.status===200);
a=await req('GET','/api/account',{cookie:ck2}); ok('logged-out session invalid',a.status===401);
a=await req('GET','/api/account',{cookie:ck}); ok('other session still valid',a.status===200);
sqlite.prepare('UPDATE sessions SET expires=?').run(Date.now()-1000);
a=await req('GET','/api/account',{cookie:ck}); ok('expired session rejected',a.status===401);
for(let i=0;i<8;i++)await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:'bad-bad-bad'},ip:'9.9.9.9'});
r=await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:pw},ip:'8.8.8.8'}); ok('lockout after repeated failures (even with right password)',r.status===429);
sqlite.exec('DELETE FROM auth_attempts');
{const u=sqlite.prepare("SELECT last_login,last_fail,last_fail_reason FROM users WHERE email='boss@example.com'").get();
 ok('login time recorded on success',u.last_login>0);
 ok('latest failure and its reason recorded (locked)',u.last_fail>0&&u.last_fail_reason==='locked');
 await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:'nope-nope'},ip:'7.7.7.7'});
 ok('wrong password recorded as credentials',sqlite.prepare("SELECT last_fail_reason r FROM users WHERE email='boss@example.com'").get().r==='credentials');
 sqlite.exec('DELETE FROM auth_attempts')}
// owner reset
r=await req('POST','/api/auth/login',{body:{email:'boss@example.com',password:pw}});const bossCk='ys_session='+r.cookie;
await req('POST','/api/auth/signup',{body:{email:'v@yiwu.cn',password:'vendor-pass-1',code:'INVITE-1'}});
const vid=sqlite.prepare("SELECT id FROM users WHERE email='v@yiwu.cn'").get().id;
const vc=(await req('POST','/api/auth/login',{body:{email:'v@yiwu.cn',password:'vendor-pass-1'}})).cookie;
await req('POST','/api/register',{body:{role:'homepro'},cookie:bossCk});
await req('POST','/api/company',{body:{name:'Yiwu Test Co'},cookie:bossCk});
const cid=sqlite.prepare('SELECT id FROM companies').get().id;
await req('POST','/api/register',{body:{role:'vendor',companyId:cid},cookie:'ys_session='+vc});
r=await req('POST','/api/access/reset',{body:{userId:vid,password:'new-vendor-pass'},cookie:'ys_session='+vc}); ok('non-owner cannot reset',r.status===403);
r=await req('POST','/api/access/reset',{body:{userId:vid,password:'abc'},cookie:bossCk}); ok('reset with short password rejected',r.status===400);
r=await req('POST','/api/access/reset',{body:{userId:vid,password:'new-vendor-pass'},cookie:bossCk}); ok('owner can reset password',r.status===200);
a=await req('GET','/api/account',{cookie:'ys_session='+vc}); ok('reset invalidates old sessions',a.status===401);
r=await req('POST','/api/auth/login',{body:{email:'v@yiwu.cn',password:'vendor-pass-1'}}); ok('old password no longer works',r.status===401);
r=await req('POST','/api/auth/login',{body:{email:'v@yiwu.cn',password:'new-vendor-pass'}}); ok('new password works',r.status===200);
const spoof=await worker.fetch(new Request(origin+'/api/account',{headers:{'x-dev-user-email':'boss@example.com','oai-authenticated-user-email':'boss@example.com'}}),env);
ok('spoofed dev/oai headers ignored in session mode',spoof.status===401);
// ---- open mode: no sign-in needed, login page still works ----
env.AUTH_MODE='open';
r=await req('GET','/api/account'); ok('open mode: no cookie → owner access (guest)',r.status===200&&r.data.owner===true&&r.data.guest===true);
r=await req('GET','/api/work?kind=field'); ok('open mode: guest can read product list',r.status===200);
const vlogin=await req('POST','/api/auth/login',{body:{email:'v@yiwu.cn',password:'new-vendor-pass'}});
r=await req('GET','/api/account',{cookie:'ys_session='+vlogin.cookie}); ok('open mode: signing in as vendor still works (not owner, not guest)',r.status===200&&r.data.owner!==true&&!r.data.guest);
env.AUTH_MODE='session';
r=await req('GET','/api/account'); ok('session mode still requires login',r.status===401);
// ---- admin page: guest blocked, real owner can manage vendors and members ----
env.AUTH_MODE='open';
r=await req('POST','/api/company',{body:{name:'Guest Co'}}); ok('open mode: guest cannot add vendor',r.status===403);
a=await req('GET','/api/account'); ok('open mode: guest sees no member list',a.status===200&&a.data.requests.length===0);
r=await req('POST','/api/access',{body:{userId:vid,status:'rejected'}}); ok('open mode: guest cannot change members',r.status===403);
const adminCk=bossCk;
r=await req('POST','/api/company',{body:{name:'Admin Added Co'},cookie:adminCk}); ok('admin adds vendor',r.status===200);
const newCid=sqlite.prepare("SELECT id FROM companies WHERE name='Admin Added Co'").get().id;
r=await req('POST','/api/company/rename',{body:{id:newCid,name:'Admin Renamed Co'},cookie:adminCk}); ok('admin renames vendor',r.status===200);
r=await req('POST','/api/company/rename',{body:{id:newCid,name:'Yiwu Test Co'},cookie:adminCk}); ok('rename to existing name → 409',r.status===409);
r=await req('POST','/api/access/update',{body:{userId:vid,role:'vendor',companyId:newCid},cookie:adminCk}); ok('admin revises member company',r.status===200&&sqlite.prepare('SELECT company_id FROM memberships WHERE user_id=?').get(vid).company_id===newCid);
r=await req('POST','/api/access/update',{body:{userId:vid,role:'vendor',companyId:'nope'},cookie:adminCk}); ok('revise with unknown company rejected',r.status===400);
r=await req('POST','/api/company/delete',{body:{id:newCid,name:'Admin Renamed Co'},cookie:adminCk}); ok('cannot delete vendor still linked to a member',r.status===409);
r=await req('POST','/api/access/update',{body:{userId:vid,role:'vendor',companyId:cid},cookie:adminCk});
r=await req('POST','/api/company/delete',{body:{id:newCid,name:'Admin Renamed Co'},cookie:adminCk}); ok('admin deletes unused vendor',r.status===200);
r=await req('POST','/api/auth/signup',{body:{email:'tmp@x.cn',password:'temp-pass-123',code:'INVITE-1'}});
const tmpCk='ys_session='+r.cookie; await req('POST','/api/register',{body:{role:'vendor',companyId:cid},cookie:tmpCk});
const tmpId=sqlite.prepare("SELECT id FROM users WHERE email='tmp@x.cn'").get().id;
r=await req('POST','/api/access/delete',{body:{userId:tmpId},cookie:adminCk}); ok('admin deletes a member account',r.status===200&&!sqlite.prepare('SELECT 1 FROM users WHERE id=?').get(tmpId));
r=await req('POST','/api/access/delete',{body:{userId:tmpId},cookie:tmpCk}); ok('deleted user cannot act any more (guest in open mode, forbidden)',r.status===403);
const bossId=sqlite.prepare("SELECT id FROM users WHERE email='boss@example.com'").get().id;
r=await req('POST','/api/access/delete',{body:{userId:bossId},cookie:adminCk}); ok('admin cannot delete self',r.status===400);

console.log('New signup (names, position, company, no invite code)');
r=await req('POST','/api/auth/signup',{body:{email:'a@gmail.com',password:'hp-pass-123',role:'homepro',firstName:'Somchai',lastName:'Jai',position:'Buyer'}}); ok('HomePro non-company email rejected',r.status===400&&r.data.error==='domain');
r=await req('POST','/api/auth/signup',{body:{email:'a@homepro.co.th',password:'hp-pass-123',role:'homepro',firstName:'Somchai',lastName:'Jai'}}); ok('missing position rejected',r.status===400&&r.data.error==='empty');
r=await req('POST','/api/auth/signup',{body:{email:'w@yiwu.cn',password:'vendor-pass-9',role:'vendor',firstName:'魏',lastName:'Zhang',position:'Sales',company:'New Yiwu Co',icons:[1,2,3,4]}}); ok('vendor non-English name rejected',r.status===400&&r.data.error==='english');
r=await req('POST','/api/auth/signup',{body:{email:'a@homepro.co.th',password:'hp-pass-123',role:'homepro',firstName:'Somchai',lastName:'Jai',position:'Buyer'}}); ok('HomePro signup works',r.status===200&&!!r.cookie);
const hpCk='ys_session='+r.cookie;
r=await req('GET','/api/account',{cookie:hpCk}); ok('HomePro sees pending status',r.data.member.status==='pending'&&r.data.member.first_name==='Somchai');
r=await req('POST','/api/auth/signup',{body:{email:'w@yiwu.cn',password:'vendor-pass-9',role:'vendor',firstName:'Wei',lastName:'Zhang',position:'Sales',company:'New Yiwu Co',icons:[1,2,3]}}); ok('vendor signup needs exactly 4 icons',r.status===400&&r.data.error==='icons');
r=await req('POST','/api/auth/signup',{body:{email:'w@yiwu.cn',password:'vendor-pass-9',role:'vendor',firstName:'Wei',lastName:'Zhang',position:'Sales',company:'New Yiwu Co',icons:[1,2,3,105]}}); ok('out-of-range icon rejected',r.status===400);
r=await req('POST','/api/auth/signup',{body:{email:'w@yiwu.cn',password:'vendor-pass-9',role:'vendor',firstName:'Wei',lastName:'Zhang',position:'Sales',company:'New Yiwu Co',icons:[7,50,12,88]}}); ok('vendor signup works',r.status===200);
const vCk='ys_session='+r.cookie;
r=await req('GET','/api/work?kind=offer',{cookie:vCk}); ok('pending vendor blocked',r.status===403);
r=await req('GET','/api/account',{cookie:adminCk}); const reqRow=r.data.requests.find(x=>x.email==='w@yiwu.cn');
ok('admin sees pending vendor with company text and not yet a company',reqRow&&reqRow.company==='New Yiwu Co'&&reqRow.profile_only===1&&!r.data.companies.some(c=>c.name==='New Yiwu Co'));
r=await req('POST','/api/access',{body:{userId:reqRow.user_id,status:'approved'},cookie:adminCk}); ok('admin approves vendor',r.status===200);
r=await req('POST','/api/account/icons',{body:{icons:[1,2,3]},cookie:vCk}); ok('vendor icon change needs exactly 4',r.status===400);
r=await req('POST','/api/account/icons',{body:{icons:[10,20,30,99]},cookie:vCk}); ok('vendor changes own company icons',r.status===200);
r=await req('POST','/api/account/icons',{body:{icons:[1,2,3,4]},cookie:hpCk}); ok('non-vendor cannot set icons',r.status===403);
r=await req('POST','/api/account/icons',{body:{icons:[7,50,12,88]},cookie:vCk});
r=await req('GET','/api/trips',{cookie:adminCk}); ok('trips list carries the vendor icons',r.data.trips.find(t=>t.name==='New Yiwu Co')?.icons==='7,50,12,88');
{const tid=r.data.trips.find(t=>t.name==='New Yiwu Co')?.id;
 let e=await req('POST','/api/trips/vendor/edit',{body:{id:tid,name:'New Yiwu Co 2',icons:[1,2,3,4]},cookie:hpCk}); ok('only admin edits a vendor',e.status===403);
 e=await req('POST','/api/trips/vendor/edit',{body:{id:tid,name:'New Yiwu Co 2',icons:[1,2,3]},cookie:adminCk}); ok('vendor edit needs 4 icons',e.status===400);
 e=await req('POST','/api/trips/vendor/edit',{body:{id:tid,name:'  ',icons:[1,2,3,4]},cookie:adminCk}); ok('vendor edit needs a name',e.status===400);
 e=await req('POST','/api/trips/vendor/edit',{body:{id:tid,name:'New Yiwu Co 2',icons:[1,2,3,4]},cookie:adminCk}); ok('admin edits vendor name and icons',e.status===200);
 e=await req('GET','/api/trips',{cookie:adminCk}); const nt=e.data.trips.find(x=>x.id===tid); ok('trips list shows the edited vendor',nt&&nt.name==='New Yiwu Co 2'&&nt.icons==='1,2,3,4');
 e=await req('POST','/api/trips/vendor/edit',{body:{id:tid,name:'New Yiwu Co',icons:[7,50,12,88]},cookie:adminCk}); ok('admin restores vendor',e.status===200)}
r=await req('GET','/api/account',{cookie:adminCk}); ok('company appears in vendor list after approval',r.data.companies.some(c=>c.name==='New Yiwu Co'));
r=await req('GET','/api/account',{cookie:vCk}); ok('vendor now approved and scoped to own company',r.data.member.status==='approved'&&r.data.member.company==='New Yiwu Co');
const hpRow=(await req('GET','/api/account',{cookie:adminCk})).data.requests.find(x=>x.email==='a@homepro.co.th');
r=await req('POST','/api/access',{body:{userId:hpRow.user_id,status:'rejected'},cookie:adminCk}); r=await req('GET','/api/account',{cookie:hpCk}); ok('rejected HomePro sees rejected',r.data.member.status==='rejected');
env.AUTH_MODE='session';
console.log(`SESSION TESTS PASSED (${n})`);
