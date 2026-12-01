// ntfy notifications: per-scope secret topics, events routed to the right topic.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let a=[];const o={bind(...x){a=x;return o},async first(){return sqlite.prepare(sql).get(...a)??null},async all(){return {results:sqlite.prepare(sql).all(...a)}},async run(){const r=sqlite.prepare(sql).run(...a);return {meta:{changes:r.changes}}}};return o};
const DB={prepare:stmt,async batch(l){const o=[];for(const s of l)o.push(await s.run());return o}};
const sent=[];const realFetch=globalThis.fetch;
globalThis.fetch=async(u,init)=>{if(String(u).startsWith('https://ntfy.sh/')){sent.push({topic:String(u).split('/').pop(),title:init.headers.Title,body:init.body});return new Response('ok')}return realFetch(u,init)};
const worker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
const env={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com'};
const origin='https://t.example';
async function call(who,method,path,body,trip){
 const headers={'x-dev-user-email':who};if(trip)headers['X-Trip']=trip;
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 return {status:res.status,data:(res.headers.get('content-type')||'').includes('json')?await res.json():null};
}
let n=0;const ok=(name,c)=>{assert.ok(c,name);console.log('  ✓',name);n++};
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
const boss='boss@example.com',va='a@yiwu.cn',vb='b@yiwu.cn';
await call(boss,'POST','/api/register',{role:'homepro'});
await call(boss,'POST','/api/company',{name:'A Co'});await call(boss,'POST','/api/company',{name:'B Co'});
const cos=(await call(boss,'GET','/api/account')).data.companies;const A=cos.find(c=>c.name==='A Co').id,B=cos.find(c=>c.name==='B Co').id;
sent.length=0;
await call(va,'POST','/api/register',{role:'vendor',companyId:A});await call(vb,'POST','/api/register',{role:'vendor',companyId:B});
ok('signup notifies HomePro topic',sent.length===2);
for(const r of (await call(boss,'GET','/api/account')).data.requests)await call(boss,'POST','/api/access',{userId:r.user_id,status:'approved'});
const tb=(await call(boss,'GET','/api/notify')).data.topic,ta=(await call(va,'GET','/api/notify')).data.topic,tbb=(await call(vb,'GET','/api/notify')).data.topic;
ok('three different secret topics',new Set([tb,ta,tbb]).size===3&&[tb,ta,tbb].every(t=>/^china-[0-9a-f]{24}$/.test(t)));
ok('topic is stable',(await call(va,'GET','/api/notify')).data.topic===ta);
ok('signup went to the HomePro topic',sent.every(s=>s.topic===tb));
sent.length=0;
const tid='vd-'+A;await call(boss,'GET','/api/trips');
let r=await call(boss,'POST','/api/work',{kind:'request',companyId:A,name:'Pot',qty:10,cny:5,photo:jpeg,due:'2027-01-01'},tid);
ok('request created ('+r.status+')',r.status===200);
ok('request → vendor A topic only',sent.length===1&&sent[0].topic===ta);
const id=r.data.id;sent.length=0;
const row=(await call(va,'GET','/api/work?kind=request',null,tid)).data;const rev=(row.rows||row.items||row)[0]?.revision;
r=await call(va,'POST','/api/work/action',{id,action:'accept',revision:rev},tid);
ok('vendor accept ('+r.status+') → HomePro topic',r.status===200&&sent.length===1&&sent[0].topic===tb);
r=await call(va,'POST','/api/notify/test'); ok('test button sends to own topic',r.status===200&&sent.at(-1).topic===ta);
r=await call(vb,'GET','/api/notify'); ok('vendor B never sees A topic',r.data.topic!==ta);
r=await call('x@y.cn','GET','/api/notify'); ok('non-member refused',r.status===403);
globalThis.fetch=async()=>{throw new Error('net down')};
r=await call(boss,'POST','/api/work',{kind:'request',companyId:A,name:'Pot2',qty:10,cny:5,photo:jpeg,due:'2027-01-01'},tid);
ok('ntfy outage never breaks the app',r.status===200);
console.log('NTFY TESTS PASSED ('+n+')');
