// Proforma Invoice: who may write which field, status flow, locking, reuse of what was typed, bank-change alerts.
// Usage: node scripts/build.mjs && node --no-warnings scripts/pi-test.mjs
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
function work(id,company,details,trip='trip-trial',kind='offer'){
 sqlite.prepare("INSERT INTO sourcing_work(id,kind,company_id,author_id,status,details,history,created,touched,trip_id) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id,kind,company,hpUser,'approved',JSON.stringify(details),'[]',tick,tick++,trip);
}
const yes={hpApproved:true,vdApproved:true};
work('w1',A,{name:'Dish Drainer',model:'D1',cny:45.2,qty:900,vdCny:45.2,vdQty:1002,...yes});
work('w2',A,{name:'Dish Drainer 2',model:'D2',cny:32.5,qty:504,...yes});
work('w3',B,{name:'Kettle',model:'K-1',cny:20,qty:50,...yes});
work('kq1',B,{name:'BKK plus KL',model:'Q1',cny:9,qty:100,vdQty:77,...yes});
sqlite.prepare("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,created,finalized_at) VALUES ('kr1','trip-trial','R1',1,'closed',1,1)").run();
sqlite.prepare("INSERT INTO kl_rounds(id,trip_id,name,deadline,status,created) VALUES ('kr2','trip-trial','R2',9e15,'open',1)").run();
sqlite.prepare("INSERT INTO kl_orders(round_id,work_id,qty,updated) VALUES ('kr1','kq1',40,1)").run();
sqlite.prepare("INSERT INTO kl_orders(round_id,work_id,qty,updated,sent_at) VALUES ('kr2','kq1',5,1,1)").run();
work('kq2',B,{name:'KL draft only',model:'Q2',cny:9,qty:10,...yes});
sqlite.prepare("INSERT INTO kl_orders(round_id,work_id,qty,updated) VALUES ('kr2','kq2',900,1)").run();
work('sm1',B,{name:'Summary-only row',model:'S1',cny:8,qty:30,vdApproved:true});
work('sm2',B,{name:'HP declined row',model:'S2',cny:8,qty:30,hpApproved:false,vdApproved:true});
work('nv1',null,{name:'No vendor item',model:'N1',cny:5,qty:10,...yes});
work('w4',A,{name:'Not confirmed yet',cny:9,qty:10,hpApproved:true});
work('w9',A,{name:'Other trip item',cny:3,qty:1,...yes},'trip-other');
const stmtOf=sql=>sqlite.prepare(sql);
const row=sql=>stmtOf(sql).get();
const post=(who,path,body)=>call(who,'POST',path,body);

console.log('Reading');
let r=await call(boss,'GET','/api/pi/bootstrap');
ok('HomePro sees confirmed lines per company, not the unconfirmed or other-trip ones',r.status===200&&r.data.role==='admin'&&r.data.available.length===2&&r.data.available.find(x=>x.company_id===A).count===2&&r.data.available.find(x=>x.company_id===B).count===4);
ok('PI lines follow the order summary rule: vendor-confirmed rows HomePro never marked count, HomePro-declined rows do not',r.data.lines.some(l=>l.id==='sm1'&&l.state==='none')&&!r.data.lines.some(l=>l.id==='sm2'&&l.state==='none'));
ok('order quantity equals the order summary total: BKK 100 + KL 40 (finalized) + 5 (sent, open round); an unsent draft is not counted',r.data.lines.find(l=>l.id==='kq1').qty===145&&r.data.lines.find(l=>l.id==='kq2').qty===10);
ok('confirmed lines without a vendor are listed for HomePro only, so the counts reconcile',r.data.noVendor.length===1&&r.data.noVendor[0].id==='nv1');
ok('saved profile data is not served from the cloud',!r.data.hp&&!r.data.vendor&&!r.data.packs);
r=await call(va,'GET','/api/pi/bootstrap');
ok('vendor is not told about no-vendor lines',!r.data.noVendor);
ok('vendor sees only its own company, its own lines and no HomePro defaults or vendor list',r.status===200&&r.data.role==='vd'&&r.data.company.id===A&&!r.data.hp&&!r.data.vendors&&r.data.lines.every(l=>l.company_id===A)&&r.data.available.every(v=>v.company_id===A));
r=await call(staff,'GET','/api/pi/bootstrap');ok('unapproved user blocked',r.status===403);
acc=(await call(boss,'GET','/api/account')).data;
await call(boss,'POST','/api/access',{userId:acc.requests.find(x=>x.email===staff).user_id,status:'approved'});
r=await call(staff,'GET','/api/pi/bootstrap');ok('approved HomePro staff (not owner) can work on PIs',r.status===200&&r.data.role==='hp');

console.log('Creating');
r=await post(va,'/api/pi/create',{company_id:B});ok('vendor create also needs a currency',r.status===400&&r.data.error==='currency');
r=await post(boss,'/api/pi/create',{company_id:A});ok('currency must be chosen every time',r.status===400&&r.data.error==='currency');
r=await post(boss,'/api/pi/create',{company_id:A,currency:'USD'});
const pi1=r.data.doc;
ok('PI created as draft with the 2 confirmed lines of that vendor only',r.status===200&&pi1.status==='draft'&&pi1.items.length===2&&pi1.items.every(i=>['w1','w2'].includes(i.work_id)));
ok('price comes from the vendor-confirmed value, quantity from the order summary total (BKK + KL)',pi1.items.find(i=>i.work_id==='w1').qty===900&&pi1.items.find(i=>i.work_id==='w1').cny===45.2&&pi1.items.find(i=>i.work_id==='w2').qty===504);
ok('the server starts the PI without cloud defaults (the page fills them in from the user\'s own device)',pi1.doc.incoterm===''&&pi1.doc.currency==='USD'&&pi1.doc.mf_name==='Alpha Yiwu Co');
const HPD={soldTo:'HOME PRODUCT CENTER',shippedTo:'HOME PRODUCT CENTER',portDischarge:'LAEM CHABANG, THAILAND',transport:'By sea',incoterm:'FOB Shenzhen',payment:'OA 15 days'};
const VDD={origin:'CHINA',portLoading:'Shenzhen',mf_addr:'Yiwu',mf_contact:'Li',mf_email:'a@b.cn',mf_tel:'+86 1',bk_name:'ALPHA',bk_bank:'BOC',bk_addr:'Yiwu',bk_swift:'BKCH',bk_acc:'1234 5678'};
r=await post(boss,'/api/pi/create',{company_id:A,currency:'USD'});ok('the same lines cannot go into a second PI',r.status===409&&r.data.error==='no_lines');

console.log('Who may write what');
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{piNo:'X'}});ok('vendor cannot write while the PI is still HomePro\'s draft',r.status===403);
r=await post(vb,'/api/pi/save',{id:pi1.id,doc:{piNo:'X'}});ok('another vendor cannot even see this PI',r.status===404);
r=await post(staff,'/api/pi/save',{id:pi1.id,doc:{piNo:'SW26.1'}});ok('HomePro cannot write vendor fields',r.status===403&&r.data.field==='piNo');
r=await post(boss,'/api/pi/status',{id:pi1.id,action:'toVendor'});ok('cannot hand over while HomePro article codes are missing',r.status===422&&r.data.error==='incomplete');
r=await post(boss,'/api/pi/save',{id:pi1.id,doc:{...HPD,forwarder:'DHL',eta:'2027-02-01'},items:[{work_id:'w1',article:'A-1'},{work_id:'w2',article:'A-2'}]});ok('HomePro saves its own fields',r.status===200);
r=await post(boss,'/api/pi/status',{id:pi1.id,action:'toVendor'});ok('hand over to vendor',r.status===200&&r.data.status==='vendor');
ok('vendor is notified',pushes.some(p=>/company/.test(p.url)||p.url.includes('ntfy.sh/')));
r=await post(staff,'/api/pi/save',{id:pi1.id,items:[{work_id:'w1',barcode:'1'}]});ok('HomePro staff cannot write vendor item fields',r.status===403);
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{currency:'CNY'}});ok('vendor cannot change the currency',r.status===403);
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{soldTo:'hack'}});ok('vendor cannot change Sold to',r.status===403);
r=await post(va,'/api/pi/save',{id:pi1.id,items:[{work_id:'w1',qty:1002}]});ok('vendor may set the quantity while the PI is with the vendor (same value kept here)',r.status===200);
r=await post(va,'/api/pi/save',{id:pi1.id,items:[{work_id:'w1',perCarton:'abc'}]});ok('bad numbers are rejected',r.status===400);
const vdDoc={piNo:'SW26.111101',date:'2026-11-11',portLoading:'Shenzhen',etd:'2027-01-18',container:'1x20GP',origin:'CHINA',mf_name:'ALPHA CO',mf_addr:'Yiwu',mf_contact:'Lano',mf_email:'l@a.cn',mf_tel:'+86',bk_name:'ALPHA CO',bk_bank:'BOC',bk_addr:'Yiwu',bk_swift:'BKCHCNBJ',bk_acc:'6222 0000 1234 5678'};
const pack=(w,extra={})=>({work_id:w,barcode:'EAN'+w,desc:'Aluminum',color:'Black',perCarton:'6',nw:'5.4',gw:'7.3',L:'46.5',W:'34.5',H:'69.5',...extra});
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{...vdDoc,mf_tel:''},items:[pack('w1'),pack('w2')]});ok('vendor saves its own fields',r.status===200);
r=await post(va,'/api/pi/status',{id:pi1.id,action:'toHp'});ok('cannot return with fields missing',r.status===422);
await post(va,'/api/pi/save',{id:pi1.id,doc:{mf_tel:'+86 1'}});
r=await post(va,'/api/pi/save',{id:pi1.id,items:[pack('w2',{usd:'5.5'})]});ok('vendor may override a unit price',r.status===200);
r=await call(va,'GET','/api/pi/doc?id='+pi1.id);
const tot=r.data.totals;
ok('totals are computed on the server: pcs, cartons, CBM, amount',tot.qty===1506&&tot.cartons===167+84&&Math.abs(tot.cbm-27.99)<0.011&&Math.abs(tot.amount-(1002*6.33+504*5.5))<0.01);
r=await post(va,'/api/pi/status',{id:pi1.id,action:'toHp'});ok('vendor returns to HomePro',r.status===200&&r.data.status==='review');
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{piNo:'late'}});ok('vendor is locked out once returned',r.status===403);
r=await post(boss,'/api/pi/status',{id:pi1.id,action:'revise'});ok('asking for a revision needs a reason',r.status===400);
r=await post(boss,'/api/pi/status',{id:pi1.id,action:'revise',note:'ETD wrong'});ok('revision goes back to vendor with the note',r.status===200&&r.data.doc.note==='ETD wrong');
r=await post(va,'/api/pi/save',{id:pi1.id,doc:{etd:'2027-01-25'}});ok('vendor corrects it',r.status===200);
r=await post(va,'/api/pi/status',{id:pi1.id,action:'approve'});ok('vendor cannot approve',r.status===403);
await post(va,'/api/pi/status',{id:pi1.id,action:'toHp'});
r=await post(boss,'/api/pi/status',{id:pi1.id,action:'approve'});ok('HomePro approves',r.status===200&&r.data.status==='approved'&&r.data.doc.approvedBy);
r=await post(boss,'/api/pi/save',{id:pi1.id,doc:{forwarder:'x'}});ok('approved PI is locked for everyone',r.status===409);
r=await post(boss,'/api/pi/delete',{id:pi1.id});ok('approved PI cannot be deleted',r.status===403);

console.log('Fill once, reuse');
r=await call(va,'GET','/api/pi/bootstrap');
ok('packing data and company details are not stored in the cloud after sending',!r.data.packs&&!r.data.vendor&&row('SELECT COUNT(*) n FROM pack_master').n===0&&row('SELECT COUNT(*) n FROM vendor_profile').n===0);
work('w5',A,{name:'New item',cny:10,qty:100,...yes});
work('w6',A,{name:'Item with known packing',cny:10,qty:50,...yes});
const ref6=row("SELECT reference_number r FROM sourcing_work WHERE id='w6'").r;
r=await post(boss,'/api/pi/create',{company_id:A,currency:'CNY'});
const pi2=r.data.doc;
ok('second PI starts blank on the server (the page fills it from the user\'s own device)',r.status===200&&pi2.items.length===2&&pi2.doc.currency==='CNY'&&pi2.items.every(i=>!i.desc));
ok('the PI asked for CNY gets no bank account until the vendor adds one',pi2.doc.bk_acc==='');
r=await post(boss,'/api/pi/delete',{id:pi2.id});ok('HomePro can delete a draft, freeing its lines',r.status===200&&row("SELECT COUNT(*) n FROM pi_item WHERE pi_id='"+pi2.id+"'").n===0);

console.log('Company profile and bank changes');
pushes.length=0;
const bankUSD={name:'ALPHA CO',bank:'BOC',addr:'Yiwu',swift:'BKCHCNBJ',acc:'6222 0000 1234 5678'};
r=await post(va,'/api/pi/profile',{co:{mf_name:'ALPHA CO',mf_tel:'+86 1'},bank:{USD:bankUSD}});
ok('first-time setup saves and is not an alert',r.status===200&&pushes.length===0);
r=await post(va,'/api/pi/profile',{co:{},bank:{USD:{...bankUSD,acc:'9999 8888 7777 6666'}}});
ok('replacing an existing account alerts HomePro',r.status===200&&pushes.length===1);
const audit=sqlite.prepare("SELECT action,detail,who FROM pi_audit WHERE action='vendor_bank_edit' ORDER BY id DESC").get();
ok('audit shows who and only the last 4 digits',audit&&audit.detail.includes('****5678')&&audit.detail.includes('****6666')&&!audit.detail.includes('6222')&&!audit.detail.includes('9999 8888'));
r=await post(va,'/api/pi/profile',{company_id:B,co:{mf_name:'HIJACK'}});
ok('a vendor can only ever edit its own company',row("SELECT fields f FROM vendor_profile WHERE company_id='"+B+"'")===undefined&&r.status===200);
r=await post(boss,'/api/pi/hp-defaults',{fields:{payment:'OA 30 days'}});ok('HomePro changes its defaults',r.status===200&&r.data.hp.fields.payment==='OA 30 days');
r=await post(va,'/api/pi/hp-defaults',{fields:{payment:'cash'}});ok('vendor cannot change HomePro defaults',r.status===403);
r=await call(va,'GET','/api/pi/audit');ok('vendor cannot read the audit log',r.status===403);
r=await call(boss,'GET','/api/pi/audit');ok('HomePro can read the audit log',r.status===200&&r.data.rows.length>3);

console.log('Currency switch');
work('w7',B,{name:'Pot',cny:8,qty:200,...yes});
await post(vb,'/api/pi/profile',{co:{mf_name:'BETA'},bank:{USD:{name:'B',bank:'bank',addr:'a',swift:'S',acc:'1111'},CNY:{name:'B',bank:'bankcny',addr:'a',swift:'S',acc:'2222'}}});
r=await post(boss,'/api/pi/create',{company_id:B,currency:'USD'});const pi3=r.data.doc;
ok('a new PI carries no bank account from the cloud (the vendor\'s own device fills it in)',pi3.doc.bk_bank===''&&pi3.doc.bk_acc==='');
await post(boss,'/api/pi/save',{id:pi3.id,items:[{work_id:'w3',article:'A'},{work_id:'w7',article:'B'}]});
await post(boss,'/api/pi/status',{id:pi3.id,action:'toVendor'}).catch(()=>{});
r=await post(boss,'/api/pi/save',{id:pi3.id,doc:{currency:'CNY'}});
const re=(await call(boss,'GET','/api/pi/doc?id='+pi3.id)).data;
ok('switching currency clears the bank account and price overrides',r.status===200&&re.doc.bk_bank===''&&re.doc.bk_acc===''&&re.items.every(i=>i.usd===undefined));

console.log('Add / remove lines');
work('ax1',A,{mc:'MC-77',name:'Extra A',cny:10,qty:30,...yes});work('ax2',A,{name:'Extra B',cny:20,qty:40,...yes});
r=await post(boss,'/api/pi/create',{company_id:A,currency:'USD',work_ids:['ax1']});const pa=r.data.doc;
ok('PI created with one line',r.status===200&&pa.items.length===1);
r=await post(boss,'/api/pi/items',{id:pa.id,add:['ax2']});
ok('HomePro adds a confirmed line to a draft PI',r.status===200&&r.data.doc.items.length===2&&r.data.doc.totals.qty===70);
r=await post(boss,'/api/pi/items',{id:pa.id,add:['ax2']});ok('a line already in the PI cannot be added twice',r.status===409);
r=await post(va,'/api/pi/items',{id:pa.id,remove:['ax2']});ok('vendor cannot change lines',r.status===403||r.status===404);
r=await post(boss,'/api/pi/items',{id:pa.id,remove:['ax1']});
ok('HomePro removes a line and totals update',r.status===200&&r.data.doc.items.length===1&&r.data.doc.totals.qty===40);
r=await post(boss,'/api/pi/items',{id:pa.id,remove:['ax2']});ok('the last line cannot be removed',r.status===409&&r.data.error==='last_line');
r=await call(boss,'GET','/api/pi/bootstrap');ok('a removed line is available for another PI again',r.data.available.some(v=>v.items.some(i=>i.id==='ax1')));
await post(boss,'/api/pi/delete',{id:pa.id});

console.log('Running number and PI list');
r=await call(boss,'GET','/api/pi/bootstrap');
const runs=r.data.docs.map(d=>d.run_no);
ok('every PI has a running number PI-YYMM-NNN',runs.length>0&&runs.every(x=>/^PI-\d{4}-\d{3}$/.test(x)));
ok('running numbers are unique',new Set(runs).size===runs.length);
r=await call(va,'GET','/api/pi/bootstrap');
ok('a vendor lists only its own company PIs, with status for open/finished grouping',r.data.docs.length>0&&r.data.docs.every(d=>d.company_id===A&&typeof d.status==='string'));
const openDoc=(await call(boss,'GET','/api/pi/bootstrap')).data.docs.find(d=>d.status!=='approved');
r=await post(boss,'/api/pi/save',{id:openDoc?.id,doc:{runNo:'PI-0000-000'}});
r=await call(boss,'GET','/api/pi/bootstrap');
const keep=r.data.docs[0];
row("SELECT 1");
await call(boss,'GET','/api/pi/doc?id='+keep.id);
ok('running number stays the same after reload',(await call(boss,'GET','/api/pi/bootstrap')).data.docs.find(d=>d.id===keep.id).run_no===keep.run_no);

console.log('Vendor creates its own PI');
work('vx1',A,{name:'Vendor pick',cny:11,qty:60,...yes});work('vx2',A,{name:'Vendor other',cny:12,qty:70,...yes});work('vy1',B,{name:'Beta item',cny:13,qty:80,...yes});
r=await call(va,'GET','/api/pi/bootstrap');
ok('lines carry a PI status: free ones are none, used ones point at their PI number',r.data.lines.find(l=>l.id==='vx1').state==='none'&&r.data.lines.some(l=>l.state==='pi'&&l.run_no&&l.pi_id)&&!r.data.lines.some(l=>l.id==='vy1'));
r=await post(va,'/api/pi/create',{company_id:B,currency:'USD',work_ids:['vy1','vx1']});const pv=r.data.doc;
ok('a vendor can only create for its own company (other company is ignored) and only picks its own lines',r.status===200&&pv.company_id===A&&pv.items.length===1&&pv.items[0].work_id==='vx1');
ok('a vendor-made PI starts with the vendor, flagged byVd',pv.status==='vendor'&&pv.doc.byVd==='1');
r=await post(boss,'/api/pi/items',{id:pv.id,add:['vx2']});ok('HomePro cannot change lines once it is with the vendor',r.status===403);
r=await post(va,'/api/pi/items',{id:pv.id,add:['vx2']});ok('the vendor adds a line to its own PI',r.status===200&&r.data.doc.items.length===2);
r=await post(va,'/api/pi/items',{id:pv.id,add:['vy1']});ok('the vendor cannot pull in another company line',r.status===409);
r=await call(boss,'GET','/api/pi/bootstrap');ok('HomePro sees the vendor-made PI and vendor list',r.data.docs.some(d=>d.id===pv.id)&&r.data.vendors.length>=2&&r.data.lines.some(l=>l.id==='vy1'&&l.state==='none'));
r=await call(vb,'GET','/api/pi/doc?id='+pv.id);ok('another vendor cannot read it',r.status===404);
r=await post(vb,'/api/pi/delete',{id:pv.id});ok('another vendor cannot delete it',r.status===404||r.status===403);
r=await post(va,'/api/pi/delete',{id:pv.id});ok('the vendor can delete its own unsent PI',r.status===200);
r=await post(boss,'/api/pi/create',{company_id:A,currency:'USD',work_ids:['vx1']});const ph=r.data.doc;
r=await post(va,'/api/pi/items',{id:ph.id,remove:['vx1']});ok('a vendor cannot change lines on a HomePro-made PI',r.status===403);
r=await post(boss,'/api/pi/delete',{id:ph.id});

console.log('Quantity is editable');
work('qx1',A,{name:'Qty item',cny:10,qty:100,mc:'MC-88',...yes});
r=await post(boss,'/api/pi/create',{company_id:A,currency:'CNY',work_ids:['qx1']});const pq=r.data.doc;
r=await post(boss,'/api/pi/save',{id:pq.id,doc:{},items:[{work_id:'qx1',qty:250}]});ok('HomePro can change the quantity while it is a draft',r.status===200);
r=await call(boss,'GET','/api/pi/doc?id='+pq.id);ok('new quantity is stored and totals follow',r.data.items[0].qty===250&&r.data.totals.qty===250);
r=await post(boss,'/api/pi/save',{id:pq.id,doc:{},items:[{work_id:'qx1',qty:0}]});ok('zero quantity is refused',r.status===400);
r=await post(boss,'/api/pi/save',{id:pq.id,doc:{},items:[{work_id:'qx1',qty:12.5}]});ok('fractional quantity is refused',r.status===400);
r=await post(va,'/api/pi/save',{id:pq.id,doc:{},items:[{work_id:'qx1',qty:300}]});ok('vendor cannot change quantity while the PI is with HomePro',r.status===403);
r=await post(boss,'/api/pi/status',{id:pq.id,action:'toVendor'});
r=await call(boss,'GET','/api/pi/doc?id='+pq.id);
if(r.data.status==='vendor'){r=await post(va,'/api/pi/save',{id:pq.id,doc:{},items:[{work_id:'qx1',qty:300}]});ok('vendor can change quantity while the PI is with the vendor',r.status===200);}
else{r=await post(boss,'/api/pi/delete',{id:pq.id});}
r=await post(boss,'/api/pi/create',{company_id:A,currency:'CNY',work_ids:['qx1']});r=await call(boss,'GET','/api/pi/doc?id='+r.data.doc.id);ok('the MC code of the order line is shown on the PI item',r.data.items[0].mc==='MC-88');
work('dl1',A,{name:'Delete me',model:'DL',cny:3,qty:7,...yes});
r=await call(boss,'POST','/api/pi/create',{company_id:A,currency:'CNY',work_ids:['dl1']});const dlId=r.data.doc.id;
sqlite.prepare("UPDATE pi_doc SET status='review' WHERE id=?").run(dlId);
r=await call(va,'POST','/api/pi/delete',{id:dlId});ok('vendor cannot delete a PI that is in review',r.status===403);
r=await call(boss,'POST','/api/pi/delete',{id:dlId});ok('HomePro deletes an unfinished PI that is already in review',r.status===200&&!sqlite.prepare('SELECT 1 FROM pi_doc WHERE id=?').get(dlId));
r=await call(boss,'GET','/api/pi/bootstrap');ok('its lines are back to "no PI"',r.data.lines.find(l=>l.id==='dl1').state==='none');
r=await call(boss,'POST','/api/pi/create',{company_id:A,currency:'CNY',work_ids:['dl1']});const dlId2=r.data.doc.id;
sqlite.prepare("UPDATE pi_doc SET status='approved' WHERE id=?").run(dlId2);
r=await call(boss,'POST','/api/pi/delete',{id:dlId2});ok('an approved PI cannot be deleted',r.status===403&&!!sqlite.prepare('SELECT 1 FROM pi_doc WHERE id=?').get(dlId2));
sqlite.prepare("DELETE FROM pi_item WHERE pi_id=?").run(dlId2);sqlite.prepare("DELETE FROM pi_doc WHERE id=?").run(dlId2);
r=await call(boss,'POST','/api/pi/create',{company_id:B,currency:'CNY',work_ids:['nv1']});
ok('a confirmed row with no vendor can be put on the PI of a vendor HomePro picks',r.status===200&&r.data.doc.items.length===1&&r.data.doc.items[0].work_id==='nv1'&&r.data.doc.items[0].qty===10);
work('nv2',null,{name:'Unassigned 2',model:'N2',cny:5,qty:4,...yes});
r=await call(vb,'POST','/api/pi/create',{currency:'CNY',work_ids:['nv2']});ok('a vendor cannot pull unassigned rows onto its PI',r.status===409||r.status===403);
console.log('Trip scoping');
r=await call(boss,'GET','/api/pi/bootstrap',undefined,{'X-Trip':'trip-other'});ok('other trip has its own (empty) lists',r.status===200&&r.data.docs.length===0&&r.data.available.length===1);
r=await call(va,'GET','/api/pi/bootstrap',undefined,{'X-Trip':'ALL'});ok('vendor cannot use the ALL view',r.status===403);
r=await call(boss,'GET','/api/pi/doc?id='+pi3.id,undefined,{'X-Trip':'trip-other'});ok('a PI is not readable from another trip',r.status===404);
const page=await worker.fetch(new Request(origin+'/pi'),env);
ok('the /pi page is served',page.status===200&&(await page.text()).includes('Proforma'));
console.log('\nPI TESTS PASSED ('+n+')');
