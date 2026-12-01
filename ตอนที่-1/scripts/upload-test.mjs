import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let a=[];const o={bind(...x){a=x;return o},async first(){return sqlite.prepare(sql).get(...a)??null},async all(){return {results:sqlite.prepare(sql).all(...a)}},async run(){const r=sqlite.prepare(sql).run(...a);return {meta:{changes:r.changes}}}};return o};
const DB={prepare:stmt,async batch(l){const o=[];for(const s of l)o.push(await s.run());return o}};
const rawWorker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
const worker={fetch:async(req,env)=>{sqlite.exec("INSERT OR IGNORE INTO trips(id,name,status,created) SELECT 'vd-'||id,name,'open',0 FROM companies;UPDATE sourcing_work SET trip_id='vd-'||company_id WHERE trip_id='trip-trial' AND company_id IS NOT NULL;UPDATE kl_rounds SET trip_id=(SELECT MIN(id) FROM trips WHERE id LIKE 'vd-%') WHERE trip_id='trip-trial'");const em=(req.headers.get('x-dev-user-email')||'').toLowerCase();const mr=sqlite.prepare("SELECT company_id FROM memberships WHERE lower(email)=? AND role<>'homepro'").get(em);const vdt=mr&&mr.company_id?'vd-'+mr.company_id:(sqlite.prepare("SELECT trip_id AS i FROM sourcing_work WHERE trip_id LIKE 'vd-%' ORDER BY touched DESC,rowid DESC LIMIT 1").get()?.i||sqlite.prepare("SELECT MIN(id) AS i FROM trips WHERE id LIKE 'vd-%'").get()?.i||'trip-trial');let vdt2=vdt;if(req.method==='POST'&&!(mr&&mr.company_id)){try{const b=await req.clone().json();if(b&&typeof b.companyId==='string'&&sqlite.prepare('SELECT 1 FROM companies WHERE id=?').get(b.companyId))vdt2='vd-'+b.companyId;const w=b&&typeof b.id==='string'?sqlite.prepare('SELECT trip_id FROM sourcing_work WHERE id=?').get(b.id):null;if(w&&w.trip_id)vdt2=w.trip_id}catch{}}if(req.method==='GET'&&!(mr&&mr.company_id)&&/^\/api\/(work\?|work$|commercial)/.test(new URL(req.url).pathname+new URL(req.url).search))vdt2='ALL';const h=new Headers(req.headers);if(!h.has('X-Trip'))h.set('X-Trip',vdt2);return rawWorker.fetch(new Request(req,{headers:h}),env)}};
const origin='https://t.example';let n=0;const ok=(m,c)=>{assert.ok(c,m);console.log('  ✓',m);n++};
const env={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com',GEMINI_API_KEY:'k'};
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
let gemini=null,lastBody=null;
globalThis.fetch=async(url,init)=>{lastBody=JSON.parse(init.body);return gemini()};
const post=async(who,path,body)=>{const r=await worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-dev-user-email':who},body:JSON.stringify(body)}),env);return {status:r.status,data:await r.json().catch(()=>null)}};
const get=async(who,path,trip)=>{const r=await worker.fetch(new Request(origin+path,{headers:{'x-dev-user-email':who,...(trip?{'X-Trip':trip}:{})}}),env);return {status:r.status,data:await r.json().catch(()=>null)}};
// people: boss (owner/HomePro admin), hp2 (HomePro), vd1 / vd2 (vendors of different companies)
await post('boss@example.com','/api/register',{role:'homepro'});
await post('boss@example.com','/api/company',{name:'Alpha Home Co'});await post('boss@example.com','/api/company',{name:'Beta Kitchen Co'});
const cos=Object.fromEntries(sqlite.prepare('SELECT id,name FROM companies').all().map(c=>[c.name,c.id]));
await post('hp2@homepro.co.th','/api/register',{role:'homepro'});
await post('vd1@alpha.cn','/api/register',{role:'vendor',companyId:cos['Alpha Home Co']});
await post('vd2@beta.cn','/api/register',{role:'vendor',companyId:cos['Beta Kitchen Co']});
const uid=email=>sqlite.prepare('SELECT user_id FROM memberships WHERE email=?').get(email).user_id;
for(const e of ['hp2@homepro.co.th','vd1@alpha.cn','vd2@beta.cn'])await post('boss@example.com','/api/access',{userId:uid(e),status:'approved'});
const rowsJson=(rows)=>()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]});

// ---- permission ----
let r=await post('vd1@alpha.cn','/api/extract',{images:[jpeg]});ok('vendor without permission cannot extract',r.status===403);
r=await post('hp2@homepro.co.th','/api/extract',{images:[jpeg]});ok('HomePro without permission cannot extract',r.status===403);
r=await post('vd1@alpha.cn','/api/access/upload',{userId:uid('vd1@alpha.cn'),allow:true});ok('non-admin cannot grant upload permission',r.status===403);
r=await post('boss@example.com','/api/access/upload',{userId:uid('vd1@alpha.cn'),allow:true});ok('admin grants vendor 1 upload permission',r.status===200);
r=await post('boss@example.com','/api/access/upload',{userId:uid('hp2@homepro.co.th'),allow:true});ok('admin grants HomePro 2 upload permission',r.status===200);
r=await get('vd1@alpha.cn','/api/account');ok('vendor 1 sees can_upload=true',r.data.member.can_upload===true);
r=await get('vd2@beta.cn','/api/account');ok('vendor 2 sees can_upload=false',r.data.member.can_upload===false);
r=await get('boss@example.com','/api/account');
ok('admin list shows who has permission',r.data.requests.find(x=>x.email==='vd1@alpha.cn').can_upload===true&&r.data.requests.find(x=>x.email==='vd2@beta.cn').can_upload===false&&r.data.member.can_upload===true);

// ---- extract ----
gemini=rowsJson([{name:'เหยือกแก้ว',model:'G-100',price:'12.5',currency:'CNY',moq:'500',other:'1.2L',imgIndex:0,box:[10,10,60,70],row:null},
 {name:'x'.repeat(400),model:'',price:-3,currency:'USD',moq:0,imgIndex:5,box:[0,0,200,50],row:7},{name:'',model:''},'junk',null]);
r=await post('vd1@alpha.cn','/api/extract',{images:[jpeg],text:'1\tglass jug | 12.5',hint:'PDF page 1 of 3'});
ok('extract returns cleaned rows (junk and empty dropped)',r.status===200&&r.data.rows.length===2);
ok('price/moq parsed from strings',r.data.rows[0].price===12.5&&r.data.rows[0].moq===500&&r.data.rows[0].currency==='CNY'&&r.data.rows[0].box.length===4);
ok('negative price, zero moq, bad index and bad box cleaned',r.data.rows[1].price===null&&r.data.rows[1].moq===null&&r.data.rows[1].imgIndex===null&&r.data.rows[1].box===null&&r.data.rows[1].row===7&&r.data.rows[1].name.length===150);
ok('text + picture + hint reach the model',JSON.stringify(lastBody).includes('glass jug')&&JSON.stringify(lastBody).includes('PDF page 1 of 3')&&lastBody.contents[0].parts.some(p=>p.inline_data));
r=await post('vd1@alpha.cn','/api/extract',{});ok('empty request rejected',r.status===400);
r=await post('vd1@alpha.cn','/api/extract',{images:['data:image/png;base64,AAAA']});ok('non-jpeg rejected',r.status===400);
r=await post('vd1@alpha.cn','/api/extract',{images:Array(10).fill(jpeg)});ok('more than 9 pictures rejected',r.status===400);
gemini=()=>new Response('{}',{status:429});r=await post('vd1@alpha.cn','/api/extract',{text:'a'});ok('quota → 429',r.status===429&&r.data.error==='quota');
gemini=()=>Response.json({candidates:[{content:{parts:[{text:'nope'}]}}]});r=await post('vd1@alpha.cn','/api/extract',{text:'a'});ok('garbage → 502 unreadable',r.status===502&&r.data.error==='unreadable');

// ---- saving uploaded rows ----
const id=()=>crypto.randomUUID();
const row={kind:'field',source:'upload',name:'เหยือกแก้ว',model:'G-100',cny:12.5,moq:500,photo:jpeg,file:'catalog.pdf · p.1'};
r=await post('vd2@beta.cn','/api/work',{...row,id:id()});ok('vendor without permission cannot save an upload row',r.status===403);
r=await post('vd2@beta.cn','/api/work',{kind:'field',name:'x',id:id()});ok('vendors still cannot create ordinary field rows',r.status===403);
const v1=id();r=await post('vd1@alpha.cn','/api/work',{...row,id:v1,vendor:'Someone Else Ltd',companyId:cos['Beta Kitchen Co'],mc:'KC'});
ok('vendor upload saves',r.status===200);
let list=(await get('vd1@alpha.cn','/api/work?kind=field')).data.items;
ok('company forced to the vendor’s own company (ignores forged companyId/vendor)',list.length===1&&list[0].company_id===cos['Alpha Home Co']&&list[0].details.vendor==='Alpha Home Co');
ok('vendor sees own price/MOQ/vendor but not MC or sale',list[0].details.cny===12.5&&list[0].details.moq===500&&list[0].details.mc===undefined&&list[0].details.src==='upload'&&list[0].details.upBy==='vendor');
list=(await get('vd2@beta.cn','/api/work?kind=field')).data.items;ok('other vendor sees nothing',list.length===0);
r=await post('hp2@homepro.co.th','/api/work',{...row,id:id()});ok('HomePro upload without owner company → 400 owner',r.status===400&&r.data.error==='owner');
const h1=id();r=await post('hp2@homepro.co.th','/api/work',{...row,id:h1,vendor:'Gamma Factory Ltd',mc:'KC'});ok('HomePro upload with typed owner company + MC saves',r.status===200);
list=(await get('boss@example.com','/api/work?kind=field','ALL')).data.items;
const hp=list.find(x=>x.id===h1),vd=list.find(x=>x.id===v1);
ok('HomePro row keeps typed company, MC, MOQ, source',hp.details.vendor==='Gamma Factory Ltd'&&hp.details.mc==='KC'&&hp.details.moq===500&&hp.details.src==='upload'&&hp.company_id===null);
ok('HomePro sees the vendor upload too',!!vd&&vd.company_id===cos['Alpha Home Co']);
list=(await get('vd1@alpha.cn','/api/work?kind=field')).data.items;ok('vendor does not see HomePro-typed company rows',list.length===1&&list[0].id===v1);
r=await post('boss@example.com','/api/access/upload',{userId:uid('vd1@alpha.cn'),allow:false});
r=await post('vd1@alpha.cn','/api/work',{...row,id:id()});ok('permission can be switched off again',r.status===403);
r=await post('hp2@homepro.co.th','/api/work',{kind:'field',name:'ordinary scan',id:id(),vendor:'',shop:'s',booth:'b'});ok('HomePro ordinary scan (no vendor/company) still saves',r.status===200);
console.log(`UPLOAD TESTS PASSED (${n})`);
