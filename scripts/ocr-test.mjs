import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let a=[];const o={bind(...x){a=x;return o},async first(){return sqlite.prepare(sql).get(...a)??null},async all(){return {results:sqlite.prepare(sql).all(...a)}},async run(){const r=sqlite.prepare(sql).run(...a);return {meta:{changes:Number(r.changes)}}}};return o};
const DB={prepare:stmt,async batch(l){const o=[];for(const s of l)o.push(await s.run());return o}};
const rawWorker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
// tests act inside the migrated default trip: members of every approved account, like the migration does
const worker={fetch:async(req,env)=>{sqlite.exec("INSERT OR IGNORE INTO trips(id,name,status,created) SELECT 'vd-'||id,name,'open',0 FROM companies;UPDATE sourcing_work SET trip_id='vd-'||company_id WHERE trip_id='trip-trial' AND company_id IS NOT NULL;UPDATE kl_rounds SET trip_id=(SELECT MIN(id) FROM trips WHERE id LIKE 'vd-%') WHERE trip_id='trip-trial'");const em=(req.headers.get('x-dev-user-email')||'').toLowerCase();const mr=sqlite.prepare("SELECT company_id FROM memberships WHERE lower(email)=? AND role<>'homepro'").get(em);const vdt=mr&&mr.company_id?'vd-'+mr.company_id:(sqlite.prepare("SELECT trip_id AS i FROM sourcing_work WHERE trip_id LIKE 'vd-%' ORDER BY touched DESC,rowid DESC LIMIT 1").get()?.i||sqlite.prepare("SELECT MIN(id) AS i FROM trips WHERE id LIKE 'vd-%'").get()?.i||'trip-trial');let vdt2=vdt;if(req.method==='POST'&&!(mr&&mr.company_id)){try{const b=await req.clone().json();if(b&&typeof b.companyId==='string'&&sqlite.prepare('SELECT 1 FROM companies WHERE id=?').get(b.companyId))vdt2='vd-'+b.companyId;const w=b&&typeof b.id==='string'?sqlite.prepare('SELECT trip_id FROM sourcing_work WHERE id=?').get(b.id):null;if(w&&w.trip_id)vdt2=w.trip_id}catch{}}if(req.method==='GET'&&!(mr&&mr.company_id)&&/^\/api\/(work\?|work$|commercial)/.test(new URL(req.url).pathname+new URL(req.url).search))vdt2='ALL';const h=new Headers(req.headers);h.set('X-Trip',vdt2);return rawWorker.fetch(new Request(req,{headers:h}),env)}};
const origin='https://t.example';let n=0;const ok=(m,c)=>{assert.ok(c,m);console.log('  ✓',m);n++};
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
let gemini=null,calls=0,lastReq=null;
globalThis.fetch=async(url,init)=>{calls++;lastReq={url:String(url),init};return gemini()};
const call=async(env,who,photo)=>{const res=await worker.fetch(new Request(origin+'/api/ocr',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-dev-user-email':who},body:JSON.stringify({photo})}),env);return {status:res.status,data:await res.json()}};
const base={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com'};
const reg=async(who,body)=>worker.fetch(new Request(origin+'/api/register',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-dev-user-email':who},body:JSON.stringify(body)}),base);
await reg('boss@example.com',{role:'homepro'});
let r=await call({...base},'boss@example.com',jpeg);ok('no key → 503',r.status===503);
const env={...base,GEMINI_API_KEY:'secret-key'};
r=await call(env,'stranger@example.com',jpeg);ok('unregistered user → 403',r.status===403&&calls===0);
r=await call(env,'boss@example.com','data:image/png;base64,AAAA');ok('non-jpeg rejected',r.status===400&&calls===0);
gemini=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify([{name:'เครื่องตีไข่',model:'SE55',cny:20,pcs:48,volume:0.13,moq:null,other:'0.12 CBM',x:10,y:200},{name:'x'.repeat(500),model:'A',cny:-5,pcs:null,volume:null,moq:null,x:null,y:null}])}]}}]});
r=await call(env,'boss@example.com',jpeg);
ok('valid read returns rows',r.status===200&&r.data.rows.length===2&&r.data.rows[0].cny===20&&r.data.rows[0].other==='0.12 CBM'&&r.data.rows[0].pcs===48);
ok('bad coordinates/negatives/long names cleaned',r.data.rows[0].y===null&&r.data.rows[1].cny===null&&r.data.rows[1].name.length===150);
ok('API key sent in header, not URL',lastReq.init.headers['x-goog-api-key']==='secret-key'&&!lastReq.url.includes('secret-key'));
gemini=async()=>new Response('{}',{status:429});r=await call(env,'boss@example.com',jpeg);ok('quota → 429 quota',r.status===429&&r.data.error==='quota');
gemini=async()=>Response.json({candidates:[{content:{parts:[{text:'not json'}]}}]});r=await call(env,'boss@example.com',jpeg);ok('garbage → 502 unreadable',r.status===502);
gemini=async()=>{throw new Error('net')};r=await call(env,'boss@example.com',jpeg);ok('network error → 502',r.status===502);
for(let i=0;i<4;i++)await call(env,'boss@example.com',jpeg);
r=await call(env,'boss@example.com',jpeg);ok('rate limit after 8 calls/min',r.status===429&&r.data.error==='busy');
console.log(`OCR TESTS PASSED (${n})`);
// scan -> product list: payload shape the page sends for a confirmed row
{
 const post=async(who,path,body)=>worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-dev-user-email':who},body:JSON.stringify(body)}),base);
 const cid=sqlite.prepare("SELECT id FROM companies").get()?.id;
 let companyId=cid;
 if(!companyId){await post('boss@example.com','/api/company',{name:'Yiwu Test Co'});companyId=sqlite.prepare("SELECT id FROM companies").get().id}
 const big='data:image/jpeg;base64,/9j/'+'A'.repeat(1_000_000);
 let res=await post('boss@example.com','/api/work',{id:crypto.randomUUID(),kind:'field',name:'เตาแก๊ส',model:'SE55',qty:10,cny:65,moq:null,volume:0.12,shop:'ฟฟ',booth:'ฟฟ',photo:big});
 const rb=await res.clone().json().catch(()=>null);console.log('   status',res.status,JSON.stringify(rb));
 ok('scan row (1MB photo, volume, null moq) saves to product list',res.status===200);
 const list=await (await worker.fetch(new Request(origin+'/api/work?kind=field',{headers:{'x-dev-user-email':'boss@example.com'}}),base)).json();
 ok('saved row appears in product list with volume',list.items.length===1&&list.items[0].details.volume===0.12&&list.items[0].details.cny===65);
}
{
 const post=async(who,path,body)=>worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-dev-user-email':who},body:JSON.stringify(body)}),base);
 const get=async who=>(await (await worker.fetch(new Request(origin+'/api/work?kind=field',{headers:{'x-dev-user-email':who}}),base)).json()).items;
 const id=(await get('boss@example.com'))[0].id;
 let sr=await post('boss@example.com','/api/work/action',{id,action:'sale',sale:129});ok('buyer sets selling price',sr.status===200&&(await get('boss@example.com'))[0].details.sale===129);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',sale:-5});ok('invalid selling price rejected',sr.status===400);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',sale:null});ok('selling price can be cleared',sr.status===200&&(await get('boss@example.com'))[0].details.sale===undefined);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',landed:80,sale:129});ok('buyer types landed cost and sale',sr.status===200&&(await get('boss@example.com'))[0].details.landed===80&&(await get('boss@example.com'))[0].details.sale===129);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',landed:null});ok('landed cost cleared, sale kept',sr.status===200&&(await get('boss@example.com'))[0].details.landed===undefined&&(await get('boss@example.com'))[0].details.sale===129);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',market:149.5});ok('buyer stores a market price',sr.status===200&&(await get('boss@example.com'))[0].details.market===149.5);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',market:-1});ok('invalid market price rejected',sr.status===400);
 sr=await post('stranger@example.com','/api/work/action',{id,action:'sale',market:99});ok('non-buyer cannot set the market price',sr.status===403||sr.status===404);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',market:null});ok('market price can be cleared',sr.status===200&&(await get('boss@example.com'))[0].details.market===undefined);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',shopee:199,lazada:189.5});ok('buyer stores Shopee and Lazada competitor prices',sr.status===200&&(await get('boss@example.com'))[0].details.shopee===199&&(await get('boss@example.com'))[0].details.lazada===189.5);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',shopee:-1});ok('invalid competitor price rejected',sr.status===400);
 sr=await post('stranger@example.com','/api/work/action',{id,action:'sale',shopee:1});ok('non-buyer cannot set competitor prices',sr.status===403||sr.status===404);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',dimW:10,dimL:20.5,dimH:5,desc:'  Steel box  '});ok('dimension and description are saved',sr.status===200&&(await get('boss@example.com'))[0].details.dimW===10&&(await get('boss@example.com'))[0].details.dimL===20.5&&(await get('boss@example.com'))[0].details.desc==='Steel box');
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',dimW:0});ok('invalid dimension rejected',sr.status===400);
 sr=await post('boss@example.com','/api/work/action',{id,action:'sale',shopee:null,lazada:null,dimW:null,dimL:null,dimH:null,desc:''});ok('competitor prices and dimensions can be cleared',sr.status===200&&(await get('boss@example.com'))[0].details.shopee===undefined&&(await get('boss@example.com'))[0].details.desc===undefined);
 ok('field item without vendor has a reference number',/^HOM-/.test((await get('boss@example.com'))[0].reference_number));
 let r=await post('stranger@example.com','/api/work/action',{id,action:'delete'});ok('non-buyer cannot delete',r.status===403||r.status===404);
 r=await post('boss@example.com','/api/work/action',{id,action:'delete'});ok('buyer deletes field item',r.status===200&&(await get('boss@example.com')).length===0);
 r=await post('boss@example.com','/api/work/action',{id,action:'delete'});ok('deleting twice → 404',r.status===404);
}
console.log('SCAN→LIST OK');
