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
async function call(who,method,path,body,trip,vd){
 const headers={'x-dev-user-email':who};
 if(trip)headers['X-Trip']=trip;
 if(vd)headers['X-Vd']=vd;
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 return {status:res.status,data:(res.headers.get('content-type')||'').includes('json')?await res.json():null};
}
let n=0;const ok=(name,c)=>{assert.ok(c,name);console.log('  ✓',name);n++};
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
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
r=await call(hp2,'POST','/api/work',{kind:'field',id:id(),name:'x',model:'x',cny:1,companyId:cos['Alpha Home Co']},'ALL');ok('ALL: non-admin HomePro may write but a new row needs a target vendor (409)',r.status===409&&r.data.error==='pick_vendor');
r=await call(boss,'POST','/api/work',{kind:'field',id:id(),name:'x',model:'x',cny:1,companyId:cos['Alpha Home Co']},'ALL');ok('admin in ALL must name a vendor to create (409)',r.status===409&&r.data.error==='pick_vendor');
const upId=id();r=await call(boss,'POST','/api/work',{kind:'field',id:upId,name:'Catalog item',source:'upload',file:'c.pdf',vendor:'Brand New Vendor Co'},'ALL');ok('admin uploads with a typed NEW vendor from ALL (no target needed)',r.status===200&&/^vd-/.test(r.data.trip));
const nvTrip=r.data.trip;r=await call(boss,'GET','/api/trips');ok('the new vendor appears in the vendor list',r.data.trips.some(x=>x.id===nvTrip&&x.name==='Brand New Vendor Co'));
l=(await call(boss,'GET','/api/work?kind=field',null,nvTrip)).data.items;ok('the row lives in the new vendor workspace with its name',l.length===1&&l[0].details.vendor==='Brand New Vendor Co');
r=await call(boss,'POST','/api/work',{kind:'field',id:id(),name:'Again',source:'upload',file:'c.pdf',vendor:'brand new vendor co'},A);ok('same name (any case) reuses the vendor and routes there even from another workspace',r.status===200&&r.data.trip===nvTrip);
r=await call(boss,'POST','/api/trips/vendor',{name:'  Typed   Vendor Ltd '});ok('admin adds a vendor by name',r.status===200&&r.data.created===true&&r.data.name==='Typed Vendor Ltd');
r=await call(boss,'POST','/api/trips/vendor',{name:'typed vendor ltd'});ok('same name (any case) is not duplicated',r.status===200&&r.data.created===false);
r=await call(va,'POST','/api/trips/vendor',{name:'Sneaky'});ok('a vendor user cannot add vendors',r.status===403);
const newId=id();r=await call(boss,'POST','/api/work',{kind:'field',id:newId,name:'Admin made',model:'x',cny:1,companyId:cos['Alpha Home Co']},'ALL','vd-'+cos['Alpha Home Co']);ok('admin in ALL creates into the chosen vendor',r.status===200||r.status===201);
l=(await call(boss,'GET','/api/work?kind=field',null,A)).data.items;ok('created item lands in that vendor workspace',l.some(x=>x.id===newId));
r=await call(boss,'POST','/api/work/action',{id:newId,action:'delete'},'ALL');ok('admin deletes an existing row from ALL without naming a vendor',r.status===200);
l=(await call(boss,'GET','/api/work?kind=field',null,A)).data.items;ok('row is gone',!l.some(x=>x.id===newId));
r=await call(boss,'GET','/api/kl',null,'ALL');ok('ALL only serves dashboards, not KL/PI/chat',r.status===403);
r=await call(boss,'GET','/api/wishlist',null,'ALL');ok('ALL serves wishlist totals',r.status===200);r=await call(boss,'GET','/api/delivery',null,'ALL');ok('ALL serves delivery for the combined dashboard',r.status===200);r=await call(boss,'GET','/api/sales',null,'ALL');ok('ALL serves sales for the combined dashboard',r.status===200);
l=(await call(va,'GET','/api/work?kind=field',null,A)).data.items;ok('vendor sees own rows, without HomePro-only fields',l.length===1&&l[0].details.cny===undefined);
r=await call(boss,'GET','/api/commercial',null,'ALL');ok('combined commercial data for HomePro',r.status===200);

console.log('Per-vendor FX / fee');
r=await call(boss,'POST','/api/work/rates',{fx:5,fee:2},A);ok('rates saved in workspace A',r.status===200);
r=await call(boss,'GET','/api/work/rates',null,A);const fa=r.data;
r=await call(boss,'GET','/api/work/rates',null,B);ok('workspace B keeps its own rates',fa.fx===5&&r.data.fx!==5);
console.log('Delete vendor / delete item');
const comp=(await call(boss,'POST','/api/company',{name:'Temp Co'}),(await call(boss,'GET','/api/account')).data.companies.find(c=>c.name==='Temp Co').id);
await call(boss,'GET','/api/trips');
const tmpRow=id();await call(boss,'POST','/api/work',{kind:'field',id:tmpRow,name:'Temp item',model:'T1',cny:1,companyId:comp},'vd-'+comp);
r=await call(boss,'POST','/api/company/delete',{id:comp,name:'wrong'});ok('delete vendor needs the exact company name',r.status===400);
r=await call(va,'POST','/api/company/delete',{id:comp,name:'Temp Co'});ok('only the owner can delete a vendor',r.status===403);
r=await call(boss,'POST','/api/company/delete',{id:cos['Alpha Home Co'],name:'Alpha Home Co'});ok('vendor with user accounts is refused (accounts are never deleted)',r.status===409&&r.data.error==='members');
r=await call(boss,'POST','/api/company/delete',{id:comp,name:'Temp Co'});ok('vendor without accounts is deleted with its data',r.status===200&&!sqlite.prepare('SELECT 1 FROM sourcing_work WHERE id=?').get(tmpRow)&&!sqlite.prepare("SELECT 1 FROM trips WHERE id=?").get('vd-'+comp)&&!sqlite.prepare('SELECT 1 FROM companies WHERE id=?').get(comp));
r=await call(boss,'GET','/api/trips');ok('deleted vendor disappears from the picker',!r.data.trips.some(t=>t.name==='Temp Co'));
const ownId=id();
sqlite.exec("INSERT OR IGNORE INTO app_settings(key,value) VALUES('x','x')".replace('INSERT OR IGNORE INTO app_settings(key,value) VALUES(\'x\',\'x\')','SELECT 1'));
r=await call(va,'POST','/api/work',{kind:'field',source:'upload',id:ownId,name:'My upload',model:'U1',cny:2,moq:100,photo:jpeg},A);ok('vendor uploads a row',r.status===200);
r=await call(va,'POST','/api/work/action',{id:ownId,action:'delete'},A);ok('vendor deletes the row it uploaded itself',r.status===200);
const hpRow=(await call(boss,'GET','/api/work?kind=field',null,A)).data.items[0].id;
r=await call(va,'POST','/api/work/action',{id:hpRow,action:'delete'},A);ok('vendor cannot delete a HomePro row',r.status===403);
r=await call(boss,'POST','/api/work/action',{id:hpRow,action:'delete'},A);ok('HomePro deletes any product row',r.status===200);

console.log('Vendor currency / rate / fee');
r=await call(boss,'GET','/api/trips');ok('every vendor defaults to CNY',r.data.trips.every(t=>t.cur==='CNY'));
r=await call(hp2,'POST','/api/trips/vendor/rates',{id:A,fx:35,fee:1.07,cur:'USD'});ok('HomePro sets USD, rate and fee for one vendor',r.status===200&&r.data.cur==='USD');
r=await call(hp2,'GET','/api/trips');const ta=r.data.trips.find(t=>t.id===A),tb=r.data.trips.find(t=>t.id===B);
ok('only that vendor changed',ta.cur==='USD'&&ta.fx===35&&ta.fee===1.07&&tb.cur==='CNY');
r=await call(hp2,'GET','/api/work/rates',null,A);ok('rates endpoint reports the vendor currency',r.data.fx===35&&r.data.cur==='USD');
r=await call(va,'GET','/api/trips');ok('vendor sees its currency but not the rate or fee',r.data.trips[0].cur==='USD'&&!('fx' in r.data.trips[0])&&!('fee' in r.data.trips[0]));
r=await call(va,'POST','/api/trips/vendor/rates',{id:A,fx:1,fee:1,cur:'CNY'});ok('vendor cannot change it',r.status===403);
r=await call(hp2,'POST','/api/trips/vendor/rates',{id:A,fx:0,fee:1,cur:'USD'});ok('bad rate rejected',r.status===400);
r=await call(hp2,'POST','/api/trips/vendor/rates',{id:A,fx:5,fee:1,cur:'EUR'});ok('unknown currency rejected',r.status===400);

console.log('\nVENDOR WORKSPACE TESTS PASSED ('+n+')');
