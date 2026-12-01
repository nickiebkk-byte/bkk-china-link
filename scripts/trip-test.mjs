// Vendor workspaces: HomePro sees every vendor + ALL (read-only), a vendor only its own; no keys; data isolated per vendor.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let a=[];const o={bind(...x){a=x;return o},async first(){return sqlite.prepare(sql).get(...a)??null},async all(){return {results:sqlite.prepare(sql).all(...a)}},async run(){const r=sqlite.prepare(sql).run(...a);return {meta:{changes:Number(r.changes)}}}};return o};
const DB={prepare:stmt,async batch(l){const o=[];for(const s of l)o.push(await s.run());return o}};
const worker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
const env={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com'};
const origin='https://t.example';
async function call(who,method,path,body,trip){
 const headers={'x-dev-user-email':who};
 if(trip)headers['X-Trip']=trip;
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 return {status:res.status,data:(res.headers.get('content-type')||'').includes('json')?await res.json():null};
}
let n=0;const ok=(name,c)=>{assert.ok(c,name);console.log('  ✓',name);n++};
const boss='boss@example.com',hp2='hp2@homepro.co.th',va='a@alpha.cn',vb='b@beta.cn',pend='p@alpha.cn';
console.log('Setup');
await call(boss,'POST','/api/register',{role:'homepro'});
await call(boss,'POST','/api/company',{name:'Alpha Home Co'});await call(boss,'POST','/api/company',{name:'Beta Kitchen Co'});
const cos=Object.fromEntries((await call(boss,'GET','/api/account')).data.companies.map(c=>[c.name,c.id]));
await call(va,'POST','/api/register',{role:'vendor',companyId:cos['Alpha Home Co']});
await call(vb,'POST','/api/register',{role:'vendor',companyId:cos['Beta Kitchen Co']});
await call(hp2,'POST','/api/register',{role:'homepro'});
await call(pend,'POST','/api/register',{role:'vendor',companyId:cos['Alpha Home Co']});
for(const r of (await call(boss,'GET','/api/account')).data.requests)if(r.email!==pend)await call(boss,'POST','/api/access',{userId:r.user_id,status:'approved'});
const A='vd-'+cos['Alpha Home Co'],B='vd-'+cos['Beta Kitchen Co'];

console.log('Picker list');
let r=await call(boss,'GET','/api/trips');
ok('owner sees every vendor and may use ALL',r.status===200&&r.data.all===true&&r.data.trips.length===2&&r.data.trips.map(t=>t.name).join()==='Alpha Home Co,Beta Kitchen Co');
r=await call(hp2,'GET','/api/trips');ok('HomePro sees every vendor',r.data.trips.length===2&&r.data.all===true);
r=await call(va,'GET','/api/trips');ok('vendor sees only its own company',r.data.trips.length===1&&r.data.trips[0].id===A&&r.data.all===false);
r=await call(pend,'GET','/api/trips');ok('pending vendor gets nothing',r.status===403);
r=await call(boss,'POST','/api/trips/join',{key:'AAAAA-BBBBB'});ok('no key / join / create endpoints any more',r.status===404);
r=await call(boss,'POST','/api/trips/create',{name:'x'});ok('create trip is gone',r.status===404);

console.log('Access');
r=await call(va,'GET','/api/work?kind=field',null,A);ok('vendor enters its own workspace',r.status===200);
r=await call(va,'GET','/api/work?kind=field',null,B);ok('vendor cannot enter another vendor',r.status===403);
r=await call(va,'GET','/api/work?kind=field',null,'ALL');ok('vendor cannot use ALL',r.status===403);
r=await call(va,'GET','/api/work?kind=field');ok('no workspace chosen → 409',r.status===409);
r=await call(boss,'GET','/api/work?kind=field',null,'trip-trial');ok('old trips are not workspaces',r.status===403);

console.log('Isolation + combined view');
const id=()=>crypto.randomUUID();
const ra=await call(boss,'POST','/api/work',{kind:'field',id:id(),name:'Alpha item',model:'A1',cny:1,companyId:cos['Alpha Home Co']},A);
const rb=await call(boss,'POST','/api/work',{kind:'field',id:id(),name:'Beta item',model:'B1',cny:2,companyId:cos['Beta Kitchen Co']},B);
ok('HomePro saves into a vendor workspace',ra.status===200&&rb.status===200);
let l=(await call(boss,'GET','/api/work?kind=field',null,A)).data.items;ok('workspace A shows only A data',l.length===1&&l[0].details.name==='Alpha item');
l=(await call(boss,'GET','/api/work?kind=field',null,B)).data.items;ok('workspace B shows only B data',l.length===1&&l[0].details.name==='Beta item');
l=(await call(boss,'GET','/api/work?kind=field',null,'ALL')).data.items;ok('ALL shows both vendors combined',l.length===2);
r=await call(boss,'POST','/api/work',{kind:'field',id:id(),name:'x',model:'x',cny:1,companyId:cos['Alpha Home Co']},'ALL');ok('ALL is read-only (write → 403)',r.status===403&&r.data.error==='all_readonly');
r=await call(boss,'GET','/api/kl',null,'ALL');ok('ALL only serves dashboards, not KL/PI/chat',r.status===403);
l=(await call(va,'GET','/api/work?kind=field',null,A)).data.items;ok('vendor sees own rows, without HomePro-only fields',l.length===1&&l[0].details.cny===undefined);
r=await call(boss,'GET','/api/commercial',null,'ALL');ok('combined commercial data for HomePro',r.status===200);

console.log('Per-vendor FX / fee');
r=await call(boss,'POST','/api/work/rates',{fx:5,fee:2},A);ok('rates saved in workspace A',r.status===200);
r=await call(boss,'GET','/api/work/rates',null,A);const fa=r.data;
r=await call(boss,'GET','/api/work/rates',null,B);ok('workspace B keeps its own rates',fa.fx===5&&r.data.fx!==5);
console.log('\nVENDOR WORKSPACE TESTS PASSED ('+n+')');
