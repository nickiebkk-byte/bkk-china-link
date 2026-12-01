// Main-app side of BKK KL LINK: GET /api/kl (Dashboard tab data), lazy finalize, and what each role may see.
// Usage: node scripts/build.mjs && node --no-warnings scripts/kl-test.mjs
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
const worker={fetch:(req,env)=>{const h=new Headers(req.headers);if(!h.has('X-Trip'))h.set('X-Trip','trip-trial');return rawWorker.fetch(new Request(req,{headers:h}),env)}};
const env={DB,AUTH_MODE:'dev',TEST_SHARED_TRIP:'trip-',OWNER_EMAILS:'boss@example.com'};
const origin='https://t.example';
const pushes=[];
globalThis.fetch=async(url,init)=>{pushes.push({url:String(url),body:init?.body});return {ok:true}};
async function call(who,method,path,body,headers0={}){
 const headers={'x-dev-user-email':who,...headers0};
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 const type=res.headers.get('content-type')||'';
 return {status:res.status,data:type.includes('json')?await res.json():null};
}
let n=0;const ok=(name,cond)=>{assert.ok(cond,name);console.log('  ✓',name);n++};
const boss='boss@example.com',va='va@alpha.cn',vb='vb@beta.cn',staff='staff@homepro.co.th';

await call(boss,'POST','/api/register',{role:'homepro'});
await call(boss,'POST','/api/company',{name:'Alpha Yiwu Co'});await call(boss,'POST','/api/company',{name:'Beta Trading'});
let acc=(await call(boss,'GET','/api/account')).data;
const A=acc.companies.find(c=>c.name==='Alpha Yiwu Co').id,B=acc.companies.find(c=>c.name==='Beta Trading').id;
await call(va,'POST','/api/register',{role:'vendor',companyId:A});await call(vb,'POST','/api/register',{role:'vendor',companyId:B});await call(staff,'POST','/api/register',{role:'homepro'});
acc=(await call(boss,'GET','/api/account')).data;
for(const e of [va,vb])await call(boss,'POST','/api/access',{userId:acc.requests.find(x=>x.email===e).user_id,status:'approved'});
const hpUser=sqlite.prepare("SELECT user_id FROM memberships WHERE role='homepro' LIMIT 1").get().user_id;
sqlite.exec("INSERT INTO trips(id,name,status,fx,fee,created) VALUES ('trip-other','Other trip','open',5,1,1)");

let tick=5000;
function work(id,company,details,trip='trip-trial'){
 sqlite.prepare("INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,history,created,touched,trip_id) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id,'offer',company,hpUser,'approved',JSON.stringify(details),'[]',tick,tick++,trip);
}
const yes={hpApproved:true,vdApproved:true};
work('w1',A,{name:'Air fryer',model:'AF-4',cny:10,qty:120,sale:100,moq:500,...yes});
work('w2',B,{name:'Storage box',model:'SB-1',cny:5,qty:300,sale:60,moq:200,...yes});
work('w3',A,{name:'Kettle',model:'K-1',cny:20,qty:50,sale:200,...yes});
work('w9',A,{name:'Other-trip item',cny:3,qty:1,sale:9,...yes},'trip-other');

console.log('Before any round exists');
let r=await call(boss,'GET','/api/kl'); ok('buyer: empty list',r.status===200&&r.data.rounds.length===0);
r=await call(staff,'GET','/api/kl'); ok('unapproved HomePro blocked',r.status===403);

// round 1: deadline already passed, nobody has finalized it (what the cron / first read does); round 2: still open
const now=Date.now();
sqlite.prepare("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,created) VALUES ('r1','trip-trial','Round 1',?,'open',?)").run(now-5000,now-100000);
sqlite.prepare("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,created) VALUES ('r2','trip-trial','Round 2',?,'open',?)").run(now+3600e3,now);
sqlite.prepare("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,created) VALUES ('rx','trip-other','Other trip round',?,'open',?)").run(now-5000,now-1);
const q=(round,w,qty)=>sqlite.prepare("INSERT INTO kl_orders(round_id,work_id,qty,updated_by,updated) VALUES (?,?,?,?,?)").run(round,w,qty,'u',now);
q('r1','w1',200);q('r1','w2',60);q('r2','w3',15);q('rx','w9',7);

console.log('HomePro (buyer) view');
r=await call(boss,'GET','/api/kl'); const rounds=Object.fromEntries(r.data.rounds.map(x=>[x.id,x]));
ok('only this trip’s rounds are listed',!rounds.rx&&rounds.r1&&rounds.r2);
ok('past-deadline round is finalized on first read',rounds.r1.state==='closed'&&rounds.r1.finalized===true);
ok('open round has no lines but shows the live count',rounds.r2.state==='open'&&rounds.r2.lines.length===0&&rounds.r2.entered_items===1&&rounds.r2.entered_pcs===15);
const lines=Object.fromEntries(rounds.r1.lines.map(l=>[l.work_id,l]));
ok('closed round lists every confirmed item (also qty 0) of the trip',Object.keys(lines).sort().join()==='w1,w2,w3');
ok('Malaysia and Thai quantities',lines.w1.my_qty===200&&lines.w1.thai_qty===120&&lines.w3.my_qty===0&&lines.w3.thai_qty===50);
ok('Landed ฿ / sale / GP computed like the main app',lines.w1.landed===48&&lines.w1.sale===100&&Math.abs(lines.w1.gp-(100-48*1.07))<1e-9);
ok('vendor name included for HomePro',lines.w1.company==='Alpha Yiwu Co'&&lines.w2.company==='Beta Trading');
ok('closing notified HomePro and the vendor that has Malaysia pieces',pushes.some(p=>/Round 1 · 260 pcs/.test(p.body))&&pushes.some(p=>/Round 1 · 200 pcs/.test(p.body))&&pushes.some(p=>/Round 1 · 60 pcs/.test(p.body)));
const pushCount=pushes.length;
await call(boss,'GET','/api/kl'); ok('reading again does not re-finalize or re-notify',pushes.length===pushCount);
sqlite.exec("UPDATE sourcing_work SET details=json_set(details,'$.cny',99,'$.sale',1) WHERE id='w1'");
r=await call(boss,'GET','/api/kl'); const again=r.data.rounds.find(x=>x.id==='r1').lines.find(l=>l.work_id==='w1'); ok('numbers stay frozen after later edits',again.landed===48&&again.sale===100);

console.log('Vendor views (each company sees only its own)');
r=await call(va,'GET','/api/kl'); const ra=r.data.rounds.find(x=>x.id==='r1');
ok('vendor A sees only its own lines',ra.lines.length===2&&ra.lines.every(l=>['w1','w3'].includes(l.work_id)));
const textA=JSON.stringify(r.data);
ok('vendor never gets Landed / sale price / GP / FOB / other vendors',!/landed|"sale"|"gp"|"cny"|Beta Trading|"company"/.test(textA));
ok('vendor gets the quantities it needs',ra.lines.find(l=>l.work_id==='w1').my_qty===200&&ra.lines.find(l=>l.work_id==='w1').thai_qty===120);
ok('vendor does not see the buyer’s live entry counts on an open round',!('entered_items' in r.data.rounds.find(x=>x.id==='r2')));
r=await call(vb,'GET','/api/kl'); const rb=r.data.rounds.find(x=>x.id==='r1');
ok('vendor B sees only its own line',rb.lines.length===1&&rb.lines[0].work_id==='w2'&&rb.lines[0].my_qty===60);
ok('vendor B result has no trace of company A items',!/Air fryer|Kettle/.test(JSON.stringify(r.data)));
r=await call(va,'POST','/api/kl',{}); ok('API is read-only',r.status===404||r.status===403);

console.log('Confirmation info');
sqlite.exec("INSERT OR IGNORE INTO kl_members(user_id,status,first_name,last_name,position,created) VALUES ('u','approved','Amy','Tan','Buyer',1)");
sqlite.exec("UPDATE kl_orders SET confirmed_by='u',confirmed_at=1700000000000,edit_count=2 WHERE round_id='r1' AND work_id='w1'");
r=await call(boss,'GET','/api/kl'); let cl=r.data.rounds.find(x=>x.id==='r1').lines.find(l=>l.work_id==='w1'); ok('buyer sees who confirmed, when, and edit count',cl.confirmed_by==='Amy Tan'&&cl.confirmed_at===1700000000000&&cl.edits===2);
r=await call(va,'GET','/api/kl'); const vl=r.data.rounds.find(x=>x.id==='r1').lines.find(l=>l.work_id==='w1'); ok('vendor does not see the confirmer or edit count',vl&&!('confirmed_by' in vl)&&!('edits' in vl)&&!JSON.stringify(r.data).includes('Amy'));

console.log('Sent lines (before the round closes)');
sqlite.exec("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,finalized_at,created) VALUES ('rs','trip-trial','Live round',"+(Date.now()+86400000)+",'open',NULL,"+Date.now()+")");
sqlite.exec("INSERT INTO kl_orders(round_id,work_id,qty,updated_by,updated,confirmed_by,confirmed_at,sent_by,sent_at) VALUES ('rs','w1',77,'u','"+Date.now()+"','u',1,'u',"+Date.now()+")");
r=await call(boss,'GET','/api/kl'); let sw=(r.data.sent||[]).filter(x=>x.round_id==='rs'); ok('buyer sees sent lines of an OPEN round with sender',sw.length===1&&sw[0].qty===77&&sw[0].sent_by==='Amy Tan');
r=await call(va,'GET','/api/kl'); sw=(r.data.sent||[]).filter(x=>x.round_id==='rs'); ok('vendor sees quantity of its own item only, never the sender',sw.length===1&&sw[0].qty===77&&!('sent_by' in sw[0])&&!JSON.stringify(r.data.sent).includes('Amy'));
r=await call(vb,'GET','/api/kl'); ok('other vendor does not see it',!(r.data.sent||[]).some(x=>x.round_id==='rs'));
sqlite.exec("DELETE FROM kl_orders WHERE round_id='rs'; DELETE FROM kl_rounds WHERE id='rs'");

console.log('Trip scoping');
r=await call(boss,'GET','/api/kl',undefined,{'X-Trip':'trip-other'}); ok('other trip shows its own round only',r.data.rounds.length===1&&r.data.rounds[0].id==='rx'&&r.data.rounds[0].lines.length===1&&r.data.rounds[0].lines[0].work_id==='w9');
r=await call(va,'GET','/api/kl',undefined,{'X-Trip':'ALL'}); ok('vendor cannot use the ALL view',r.status===403);
console.log('\nMAIN-APP KL TESTS PASSED ('+n+')');
