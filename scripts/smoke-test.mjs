// Local end-to-end test: runs the built worker against an in-memory SQLite that imitates D1.
// Usage: node scripts/build.mjs && node --no-warnings scripts/smoke-test.mjs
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
const env={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com'};
const origin='https://t.example';
async function call(who,method,path,body){
 const headers={'x-dev-user-email':who};
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 const type=res.headers.get('content-type')||'';
 return {status:res.status,data:type.includes('json')?await res.json():null};
}
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
let n=0;const ok=(name,cond)=>{assert.ok(cond,name);console.log('  ✓',name);n++};
const boss='boss@example.com',staff='staff@example.com',vendor='vendor@yiwu.cn';

console.log('Auth');
assert.equal((await worker.fetch(new Request(origin+'/api/account'),env)).status,401); ok('no identity → 401',true);
let r=await call(boss,'GET','/api/account'); ok('owner detected',r.data.owner===true);
r=await call(boss,'POST','/api/register',{role:'homepro'}); ok('owner auto-approved',r.data.member.status==='approved');
r=await call(boss,'POST','/api/company',{name:'Yiwu Good Co'}); ok('create vendor company',r.data.ok);
r=await call(boss,'GET','/api/account'); const companyId=r.data.companies[0].id;
r=await call(vendor,'POST','/api/register',{role:'vendor',companyId}); ok('vendor registers pending',r.data.member.status==='pending');
r=await call(vendor,'GET','/api/work?kind=offer'); ok('pending vendor blocked',r.status===403);
r=await call(boss,'GET','/api/account'); const vendorUser=r.data.requests.find(x=>x.email===vendor).user_id;
r=await call(boss,'POST','/api/access',{userId:vendorUser,status:'approved'}); ok('owner approves vendor',r.data.ok);
r=await call(staff,'POST','/api/register',{role:'homepro'}); ok('non-owner homepro stays pending',r.data.member.status==='pending');

console.log('Part 1 · Yiwu fieldwork');
r=await call(boss,'POST','/api/work',{kind:'field',companyId:'not-a-company',name:'Blender',model:'SE-1',photo:jpeg,shop:'A1',booth:'3F-22',cny:9.9}); ok('field capture with unknown vendor rejected',r.status===400);
r=await call(boss,'POST','/api/company',{name:'Other Vendor Ltd'});
const companies=(await call(boss,'GET','/api/account')).data.companies; const otherId=companies.find(c=>c.name==='Other Vendor Ltd').id;
r=await call(boss,'POST','/api/work',{kind:'field',companyId,name:'Blender',model:'SE-1',photo:jpeg,shop:'A1',booth:'3F-22',cny:9.9,qty:100,note:'walked with vendor'}); ok('capture field item for chosen vendor',!!r.data.id); const fieldId=r.data.id;
r=await call(boss,'GET','/api/work?kind=field'); ok('buyer sees full record incl. recorded price & shop',r.data.items[0].details.cny===9.9&&r.data.items[0].details.shop==='A1'&&/^YIW-\d{6}-001$|^HOM-\d{6}-001$/.test(r.data.items[0].reference_number));
r=await call(vendor,'GET','/api/work?kind=field'); ok('chosen vendor sees the item',r.data.items.length===1&&r.data.items[0].details.name==='Blender');
ok('vendor view hides recorded price / shop / booth',!['cny','shop','booth','moq'].some(k=>k in r.data.items[0].details));
r=await call(vendor,'GET','/api/work/photo?id='+fieldId); ok('chosen vendor can open photo',r.status===200);
r=await call(vendor,'POST','/api/work',{kind:'field',companyId,name:'X',photo:jpeg}); ok('vendor cannot create fieldwork',r.status===403);

console.log('Part 3 · Buyer asks vendor to source');
r=await call(boss,'POST','/api/work/action',{id:fieldId,revision:0,action:'assign',companyId,due:'2030-01-31',qty:500,note:'find cheaper'}); ok('assign to vendor',!!r.data.id); const assignId=r.data.id;
r=await call(vendor,'GET','/api/work?kind=field'); ok('vendor sees assigned job',r.data.items.some(i=>i.id===assignId));
r=await call(vendor,'POST','/api/work/action',{id:assignId,revision:0,action:'quote',cny:12.5,qty:500,moq:100,lead:20,note:'ok'}); ok('vendor quotes',r.data.ok);
r=await call(vendor,'POST','/api/work/action',{id:assignId,revision:0,action:'quote',cny:1,qty:5,moq:1}); ok('stale revision rejected',r.status===409);
r=await call(boss,'POST','/api/work',{kind:'request',companyId,name:'Air fryer',model:'AF9',photo:jpeg,qty:300,cny:80,due:'2030-02-01'}); ok('buyer request created',!!r.data.id); const reqId=r.data.id;
r=await call(boss,'POST','/api/work',{kind:'request',companyId,name:'Temp req',photo:jpeg,qty:5,cny:2,due:'2030-02-01'}); const tmpId=r.data.id;
r=await call(vendor,'POST','/api/work/action',{id:tmpId,action:'delete'}); ok('vendor cannot delete a request',r.status===403||r.status===404);
r=await call(boss,'POST','/api/work/action',{id:tmpId,action:'delete'}); ok('buyer deletes a request',r.status===200);
r=await call(boss,'POST','/api/work/action',{id:tmpId,action:'delete'}); ok('deleting request twice → 404',r.status===404);
r=await call(vendor,'POST','/api/work/action',{id:reqId,revision:0,action:'accept'}); ok('vendor accepts request',r.data.ok);

console.log('Part 2 · Vendor offers');
r=await call(vendor,'POST','/api/work',{kind:'offer',name:'Kettle',model:'K1',photo:jpeg,qty:1000,cny:18,moq:200}); ok('vendor submits offer',!!r.data.id); const offerId=r.data.id;
r=await call(boss,'GET','/api/work?kind=offer'); ok('buyer sees offer',r.data.items.some(i=>i.id===offerId));
ok('vendor-submitted offer waits for HomePro confirm',r.data.items.find(i=>i.id===offerId)?.details?.stage==='start');
r=await call(boss,'POST','/api/work/action',{id:offerId,revision:0,action:'approve'}); ok('buyer approves offer',r.data.ok);
r=await call(boss,'POST','/api/work/action',{id:assignId,revision:1,action:'approve'}); ok('buyer approves assigned quote',r.data.ok);
r=await call(vendor,'POST','/api/offers',{items:[{id:'c1',name:'Legacy',cny:5,photoKey:'p'}],photos:{p:jpeg}}); ok('legacy /api/offers submit',r.data.submitted===1);
r=await call(vendor,'GET','/api/offers'); ok('vendor sees only own offers',r.data.items.length===1);
r=await call(vendor,'GET','/api/commercial'); ok('vendor blocked from commercial data',r.status===403);

console.log('Part 4 · Delivery → sales → dashboard');
const stage=async(who,action,extra={})=>{const cur=(await call(boss,'GET','/api/delivery')).data.items.find(i=>i.id===offerId);
 return call(who,'POST','/api/delivery',{id:offerId,revision:cur.revision,action,...extra})};
for(const [who,a,x] of [[vendor,'submit_sample',{note:'sample sent'}],[boss,'approve_sample'],[boss,'order',{reference:'PO-1',date:'2030-03-01',qty:1000}],[vendor,'production'],[vendor,'qc',{note:'qc ok'}],[boss,'pass_qc'],[vendor,'ship',{reference:'BL-9',date:'2030-04-01'}],[boss,'receive',{date:'2030-05-01'}]]){
 r=await stage(who,a,x); assert.ok(r.data?.ok,a+' → '+JSON.stringify(r)); }
ok('full delivery lifecycle (8 steps)',true);
r=await stage(vendor,'production'); ok('illegal transition rejected',r.status===409);
r=await call(boss,'POST','/api/sales',{id:offerId,month:'2030-06',channel:'HomePro',units:120,returns:2,revenue:50000,cost:30000,stock:300,decision:'reorder',note:''}); ok('sales record saved',r.data.ok);
r=await call(boss,'GET','/api/sales'); ok('sales listed for dashboard',r.data.sales.length===1);
r=await call(boss,'POST','/api/commercial',{id:companyId,type:'company',fx:4.9,fee:12}); ok('company fx/fee saved',r.data.ok);
r=await call(boss,'POST','/api/commercial',{id:offerId,type:'product',prices:{HomePro:199,MegaHome:null},recorded_cost:null}); ok('retail prices saved',r.data.ok);
r=await call(boss,'GET','/api/commercial'); ok('commercial read-back',r.data.costs.length===1&&r.data.products.length===1);
console.log('\nALL '+n+' CHECKS PASSED');
