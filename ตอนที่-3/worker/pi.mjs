// Proforma Invoice (PI). Created by HomePro from order lines that are "ยืนยันการสั่งซื้อ" (same rule as the order summary page: vdApproved, and hpApproved unless HomePro never marked the row).
// HomePro and the vendor each fill only their own fields; the rules below (not the page) decide who may write what.
//   status: draft (HomePro prepares) → vendor (vendor fills) → review (HomePro checks) → approved (locked)
const PI_HP_DOC=['currency','soldTo','shippedTo','portDischarge','transport','incoterm','payment','forwarder','shipmentQty','cls','etdF','eta'];
const PI_VD_DOC=['piNo','date','portLoading','etd','container','origin','mf_name','mf_addr','mf_contact','mf_email','mf_tel','bk_name','bk_bank','bk_addr','bk_swift','bk_acc'];
const PI_HP_ITEM=['article'];
const PI_VD_ITEM=['barcode','desc','color','perCarton','nw','gw','L','W','H','usd'];
const PI_HP_DEFAULT_KEYS=['soldTo','shippedTo','portDischarge','transport','incoterm','payment'];
const PI_CO_KEYS=['portLoading','origin','mf_name','mf_addr','mf_contact','mf_email','mf_tel'];
const PI_BANK_KEYS=['name','bank','addr','swift','acc'];
const PI_PACK_KEYS=['article','barcode','desc','color','perCarton','nw','gw','L','W','H'];
const PI_NUMERIC=new Set(['perCarton','nw','gw','L','W','H','usd']);
const PI_REQ_DOC_HP=['currency','soldTo','shippedTo','portDischarge','transport','incoterm','payment'];
const PI_REQ_DOC_VD=['piNo','date','portLoading','etd','container','origin','mf_name','mf_addr','mf_contact','mf_email','mf_tel','bk_name','bk_bank','bk_addr','bk_swift','bk_acc'];
const PI_REQ_ITEM_HP=['article'];
const PI_REQ_ITEM_VD=['desc','color','perCarton','nw','gw','L','W','H'];
const PI_BUILTIN_HP={
 soldTo:'HOME PRODUCT CENTER PUBLIC CO.,LTD.\nHEAD QUARTER, 31 PRACHACHUEN NONTHABURI RD\nBANGKHEN, MUANG, NONTHABURI 11000, THAILAND.',
 shippedTo:'HOME PRODUCT CENTER PUBLIC CO.,LTD.\nHEAD QUARTER, 31 PRACHACHUEN NONTHABURI RD\nBANGKHEN, MUANG, NONTHABURI 11000, THAILAND.',
 portDischarge:'LAEM CHABANG, THAILAND',transport:'BY SEA',incoterm:'FOB Shenzhen',payment:'OA 15 days'
};
// order quantity = the order summary page's total: BKK qty + KL qty (KL = quantities of finalized rounds, plus lines already sent in rounds still open)
const PI_QTY_SQL="(COALESCE(json_extract(w.details,'$.qty'),0)+(SELECT COALESCE(SUM(o.qty),0) FROM kl_orders o JOIN kl_rounds r ON r.id=o.round_id WHERE o.work_id=w.id AND (r.finalized_at IS NOT NULL OR (o.sent_at IS NOT NULL AND o.qty>0))))";
// Order lines for a PI come straight from the order summary rows (same rule as the summary page); a row with no vendor yet can be put on any vendor's PI
const PI_LINES_SQL="SELECT w.id,w.reference_number AS ref,w.company_id,c.name AS company,"+
 "json_extract(w.details,'$.name') AS name,json_extract(w.details,'$.model') AS model,"+
 PI_QTY_SQL+" AS qty,"+
 "COALESCE(json_extract(w.details,'$.vdCny'),json_extract(w.details,'$.quote.cny'),json_extract(w.details,'$.cny')) AS cny "+
 "FROM sourcing_work w LEFT JOIN companies c ON c.id=w.company_id WHERE w.trip_id=? "+
 "AND json_extract(w.details,'$.vdApproved')=1 AND COALESCE(json_extract(w.details,'$.hpApproved'),1)=1 AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0 "+
 "AND NOT EXISTS (SELECT 1 FROM pi_item i WHERE i.work_id=w.id)";
const piNum=v=>{const n=parseFloat(String(v??'').replace(/,/g,''));return Number.isFinite(n)?n:0};
const piR2=n=>Math.round((n+Number.EPSILON)*100)/100;
const piParse=text=>{try{const v=JSON.parse(text);return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return {}}};
// strings only, trimmed and capped; numeric fields keep digits/decimal point; null/'' clears the field
function piClean(key,value){
 if(value===null||value===undefined||value==='')return '';
 if(typeof value==='number'&&Number.isFinite(value))value=String(value);
 if(typeof value!=='string')return undefined;
 const s=value.trim().slice(0,key==='desc'||/^(soldTo|shippedTo|mf_addr|bk_addr)$/.test(key)?1000:300);
 if(PI_NUMERIC.has(key)&&s!==''&&!/^\d+(\.\d+)?$/.test(s.replace(/,/g,'')))return undefined;
 return PI_NUMERIC.has(key)?s.replace(/,/g,''):s;
}
function piPick(keys,input){
 const out={};
 for(const k of keys){if(input&&Object.hasOwn(input,k)){const v=piClean(k,input[k]);if(v===undefined)return null;out[k]=v}}
 return out;
}
function piTotals(currency,fx,items){
 let q=0,ct=0,cbm=0,amount=0;
 for(const it of items){
  const auto=currency==='CNY'?piR2(it.cny):piR2(it.cny*fx);
  const price=it.usd!==undefined&&it.usd!==null&&String(it.usd).trim()!==''?piNum(it.usd):auto;
  const pc=piNum(it.perCarton),cartons=pc>0?Math.ceil(it.qty/pc):0;
  const vol=piNum(it.L)>0&&piNum(it.W)>0&&piNum(it.H)>0?piR2(cartons*piNum(it.L)*piNum(it.W)*piNum(it.H)/1e6):0;
  q+=it.qty;ct+=cartons;cbm+=vol;amount+=piR2(it.qty*price);
 }
 return {q,ct,cbm:piR2(cbm),amount:piR2(amount)};
}
const piLast4=s=>{const d=String(s||'').replace(/\s+/g,'');return d?'****'+d.slice(-4):'(empty)'};
async function piActor(db,userId,member){
 let prof=null;try{prof=await db.prepare('SELECT first_name,last_name FROM signup_profiles WHERE user_id=?').bind(userId).first()}catch{}
 return (([prof?.first_name,prof?.last_name].filter(Boolean).join(' '))||String(member.email||'').split('@')[0]||'-').slice(0,60);
}
async function piHpDefaults(db){
 const row=await db.prepare('SELECT fields,updated_by,updated FROM pi_hp_defaults WHERE id=1').first();
 return {fields:{...PI_BUILTIN_HP,...piParse(row?.fields)},saved:Boolean(row),by:row?.updated_by||null,at:row?.updated||null};
}
async function piVendorProfile(db,companyId){
 const [pr,banks]=await Promise.all([
  db.prepare('SELECT fields,updated_by,updated FROM vendor_profile WHERE company_id=?').bind(companyId).first(),
  db.prepare('SELECT currency,fields,updated_by,updated FROM vendor_bank WHERE company_id=?').bind(companyId).all()
 ]);
 const bank={};let meta=pr?{by:pr.updated_by,at:pr.updated}:null;
 for(const b of banks.results){bank[b.currency]=piParse(b.fields);if(!meta||b.updated>meta.at)meta={by:b.updated_by,at:b.updated}}
 return {...piParse(pr?.fields),bank,meta,saved:Boolean(pr)};
}
async function piPacks(db,companyId){
 const out={};
 for(const r of (await db.prepare('SELECT ref,fields FROM pack_master WHERE company_id=?').bind(companyId).all()).results)out[r.ref]=piParse(r.fields);
 return out;
}
async function piAudit(db,{trip,companyId,piId=null,who,role,action,detail=''}){
 try{await db.prepare('INSERT INTO pi_audit(at,trip_id,company_id,pi_id,who,role,action,detail) VALUES (?,?,?,?,?,?,?,?)').bind(Date.now(),trip?.id??null,companyId??null,piId,who,role,action,String(detail).slice(0,500)).run()}catch{}
}
// the whole PI as the page needs it
// running PI number PI-YYMM-NNN (NNN restarts each month); stored in doc fields as runNo, read-only for every role
async function piNextRun(db,ts){
 const ym=new Date((ts||Date.now())+7*3600e3).toISOString().slice(2,7).replace('-','');
 const pre='PI-'+ym+'-';
 const r=await db.prepare("SELECT MAX(CAST(SUBSTR(json_extract(fields,'$.runNo'),9) AS INTEGER)) AS m FROM pi_doc WHERE json_extract(fields,'$.runNo') LIKE ?").bind(pre+'%').first();
 return pre+String((+r?.m||0)+1).padStart(3,'0');
}
async function piLoad(db,id,tripId){
 const d=await db.prepare('SELECT d.*,c.name AS company FROM pi_doc d JOIN companies c ON c.id=d.company_id WHERE d.id=? AND d.trip_id=?').bind(id,tripId).first();
 if(!d)return null;
 const items=(await db.prepare(`SELECT work_id,ref,name,qty,cny,fields,(SELECT json_extract(w.details,'$.mc') FROM sourcing_work w WHERE w.id=pi_item.work_id) AS mc FROM pi_item WHERE pi_id=? ORDER BY sort_no,ref`).bind(id).all()).results;
 const doc={...piParse(d.fields),currency:d.currency};
 return {id:d.id,status:d.status,company_id:d.company_id,company:d.company,fxUsd:d.fx_usd,note:d.note,signedFile:d.signed_file,
  doc,items:items.map(i=>({work_id:i.work_id,ref:i.ref,name:i.name,mc:i.mc||'',qty:i.qty,cny:i.cny,...piParse(i.fields)})),
  totals:{qty:d.total_qty,cartons:d.total_cartons,cbm:d.total_cbm,amount:d.total_amount},
  created:d.created,updated:d.updated,updatedBy:d.updated_by,createdBy:d.created_by,approvedBy:d.approved_by,approvedAt:d.approved_at};
}
async function piRetotal(db,id){
 const d=await db.prepare('SELECT currency,fx_usd FROM pi_doc WHERE id=?').bind(id).first();
 const items=(await db.prepare('SELECT qty,cny,fields FROM pi_item WHERE pi_id=?').bind(id).all()).results.map(i=>({qty:i.qty,cny:i.cny||0,...piParse(i.fields)}));
 const t=piTotals(d.currency||'USD',d.fx_usd,items);
 await db.prepare('UPDATE pi_doc SET total_qty=?,total_cartons=?,total_cbm=?,total_amount=? WHERE id=?').bind(t.q,t.ct,t.cbm,t.amount,id).run();
}
function piMissing(doc,items,docKeys,itemKeys){
 const empty=(k,v)=>PI_NUMERIC.has(k)?!(piNum(v)>0):String(v??'').trim()==='';
 let n=docKeys.filter(k=>empty(k,doc[k])).length;
 for(const it of items)n+=itemKeys.filter(k=>empty(k,it[k])).length;
 return n;
}
async function piAPI({request,url,db,member,userId,json,owner=false,trip}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const hp=member.role==='homepro',vendor=member.role==='vendor'&&Boolean(member.company_id);
 if(!hp&&!vendor)return json({error:'forbidden'},403);
 const role=hp?'hp':'vd',admin=hp&&owner;
 const loadFor=async id=>{
  const doc=typeof id==='string'?await piLoad(db,id,trip.id):null;
  return doc&&(hp||doc.company_id===member.company_id)?doc:null;
 };
 if(request.method==='GET'){
  if(url.pathname==='/api/pi/bootstrap'){
   const companyId=hp?null:member.company_id;
   const docs=(await db.prepare('SELECT d.id,d.status,d.company_id,c.name AS company,d.currency,d.total_qty,d.total_amount,d.updated,json_extract(d.fields,\'$.piNo\') AS pi_no,json_extract(d.fields,\'$.runNo\') AS run_no,d.created,(SELECT COUNT(*) FROM pi_item i WHERE i.pi_id=d.id) AS lines FROM pi_doc d JOIN companies c ON c.id=d.company_id WHERE d.trip_id=?'+(hp?'':' AND d.company_id=?')+' ORDER BY d.updated DESC').bind(trip.id,...(hp?[]:[companyId])).all()).results;
   for(const d of docs.filter(x=>!x.run_no).sort((a,b)=>a.created-b.created)){   // PIs made before running numbers existed
    d.run_no=await piNextRun(db,d.created);
    await db.prepare("UPDATE pi_doc SET fields=json_set(fields,'$.runNo',?) WHERE id=?").bind(d.run_no,d.id).run();
   }
   const out={role:admin?'admin':role,trip:{id:trip.id,name:trip.name,status:trip.status},docs};
   {
    const only=hp?' AND w.company_id IS NOT NULL':' AND w.company_id=?',bnd=hp?[trip.id]:[trip.id,companyId];
    const lines=(await db.prepare(PI_LINES_SQL+only+' ORDER BY c.name,w.reference_number').bind(...bnd).all()).results;
    const by={};for(const l of lines){(by[l.company_id]??={company_id:l.company_id,company:l.company,count:0,qty:0,items:[]}).count++;by[l.company_id].qty+=+l.qty||0;by[l.company_id].items.push({id:l.id,ref:l.ref,name:l.name,model:l.model,qty:+l.qty||0})}
    out.available=Object.values(by);
    // every order line of the vendor(s) with its PI status: none = can be picked, pi = already in a PI (number + id), wait_* = not confirmed by both sides yet
    const ok="COALESCE(json_extract(w.details,'$.hpApproved'),1)=1",okv="json_extract(w.details,'$.vdApproved')=1";
    out.lines=(await db.prepare("SELECT w.id,w.reference_number AS ref,w.company_id,c.name AS company,json_extract(w.details,'$.name') AS name,json_extract(w.details,'$.model') AS model,"+
     PI_QTY_SQL+" AS qty,"+
     "(SELECT i.pi_id FROM pi_item i WHERE i.work_id=w.id LIMIT 1) AS pi_id,"+
     "CASE WHEN "+ok+" AND "+okv+" THEN 1 ELSE 0 END AS ready,CASE WHEN "+ok+" THEN 1 ELSE 0 END AS hp_ok "+
     "FROM sourcing_work w JOIN companies c ON c.id=w.company_id WHERE w.trip_id=? AND w.company_id IS NOT NULL AND w.kind IN ('field','offer','request') AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0"+only+" ORDER BY c.name,w.reference_number").bind(...bnd).all()).results.map(l=>{
      const d=l.pi_id?docs.find(x=>x.id===l.pi_id):null;
      return {id:l.id,ref:l.ref,company_id:l.company_id,company:l.company,name:l.name,model:l.model,qty:+l.qty||0,state:l.pi_id?'pi':l.ready?'none':l.hp_ok?'wait_vd':'wait_hp',pi_id:l.pi_id||null,run_no:d?.run_no||null,pi_status:d?.status||null};
     });
   }
   if(hp){
    // every vendor with order lines in this trip, so the create dialog can say why a vendor has nothing to pick
    const ok="COALESCE(json_extract(w.details,'$.hpApproved'),1)=1",okv="json_extract(w.details,'$.vdApproved')=1",inpi='EXISTS (SELECT 1 FROM pi_item i WHERE i.work_id=w.id)';
    out.vendors=(await db.prepare("SELECT w.company_id,c.name AS company,COUNT(*) AS total,"+
     "SUM(CASE WHEN "+inpi+" THEN 1 ELSE 0 END) AS in_pi,"+
     "SUM(CASE WHEN NOT "+inpi+" AND "+ok+" AND "+okv+" THEN 1 ELSE 0 END) AS ready,"+
     "SUM(CASE WHEN NOT "+inpi+" AND NOT ("+ok+") THEN 1 ELSE 0 END) AS wait_hp,"+
     "SUM(CASE WHEN NOT "+inpi+" AND "+ok+" AND NOT ("+okv+") THEN 1 ELSE 0 END) AS wait_vd "+
     "FROM sourcing_work w JOIN companies c ON c.id=w.company_id WHERE w.trip_id=? AND w.company_id IS NOT NULL AND w.kind IN ('field','offer','request') AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0 GROUP BY w.company_id,c.name ORDER BY c.name").bind(trip.id).all()).results;
    // confirmed by both sides but with no vendor company on the row: they cannot be put on a PI, listed so the counts reconcile with the main app
    // numbers for reconciling with the order summary page (shown in the create dialog)
    const tru=f=>"(json_type(w.details,'$."+f+"') IS NOT NULL AND json_type(w.details,'$."+f+"') NOT IN ('false','null') AND json_extract(w.details,'$."+f+"') NOT IN (0,'','0','false'))";
    out.diag=await db.prepare("SELECT COUNT(*) AS rows,SUM(CASE WHEN "+tru('hpApproved')+" THEN 1 ELSE 0 END) AS hp,SUM(CASE WHEN "+tru('vdApproved')+" THEN 1 ELSE 0 END) AS vd,SUM(CASE WHEN "+tru('hpApproved')+" AND "+tru('vdApproved')+" AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0 THEN 1 ELSE 0 END) AS both,SUM(CASE WHEN "+tru('hpApproved')+" AND "+tru('vdApproved')+" AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0 AND w.company_id IS NULL THEN 1 ELSE 0 END) AS no_vendor,SUM(CASE WHEN "+tru('hpApproved')+" AND "+tru('vdApproved')+" AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0 AND EXISTS (SELECT 1 FROM pi_item i WHERE i.work_id=w.id) THEN 1 ELSE 0 END) AS in_pi,SUM(CASE WHEN COALESCE(json_extract(w.details,'$.cardOnly'),0)!=0 THEN 1 ELSE 0 END) AS cards FROM sourcing_work w WHERE w.trip_id=? AND w.kind IN ('field','offer','request')").bind(trip.id).first();
    out.noVendor=(await db.prepare(PI_LINES_SQL+' AND w.company_id IS NULL ORDER BY w.reference_number').bind(trip.id).all()).results.map(l=>({id:l.id,ref:l.ref,name:l.name||l.model||'',qty:+l.qty||0}));
   }else{
    out.company={id:companyId,name:member.company};
   }
   return json(out);
  }
  if(url.pathname==='/api/pi/doc'){
   const doc=await loadFor(url.searchParams.get('id'));
   if(!doc)return json({error:'not_found'},404);
   return json(doc);
  }
  if(url.pathname==='/api/pi/audit'){
   if(!hp)return json({error:'forbidden'},403);
   const rows=(await db.prepare('SELECT a.at,a.who,a.role,a.action,a.detail,a.pi_id,c.name AS company FROM pi_audit a LEFT JOIN companies c ON c.id=a.company_id WHERE a.trip_id=? OR a.trip_id IS NULL ORDER BY a.id DESC LIMIT 100').bind(trip.id).all()).results;
   return json({rows});
  }
  return json({error:'not_found'},404);
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 const body=await request.text();
 if(body.length>200_000)return json({error:'invalid'},413);
 let data;try{data=JSON.parse(body)}catch{return json({error:'invalid'},400)}
 if(!data||typeof data!=='object')return json({error:'invalid'},400);
 const now=Date.now(),who=await piActor(db,userId,member);

 // ---- company profile + bank accounts (vendor: own company only; HomePro/owner: any company) ----
 if(url.pathname==='/api/pi/profile'){
  const companyId=vendor?member.company_id:(typeof data.company_id==='string'?data.company_id:'');
  if(!companyId||!await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first())return json({error:'company'},400);
  const co=piPick(PI_CO_KEYS,data.co||{});
  if(!co)return json({error:'invalid'},400);
  const before=await piVendorProfile(db,companyId);
  const changes=[];
  const stmts=[];
  const merged={};for(const k of PI_CO_KEYS)merged[k]=Object.hasOwn(co,k)?co[k]:(before[k]??'');
  for(const k of PI_CO_KEYS)if((before[k]??'')!==merged[k])changes.push(k);
  stmts.push(db.prepare('INSERT INTO vendor_profile(company_id,fields,updated_by,updated) VALUES (?,?,?,?) ON CONFLICT(company_id) DO UPDATE SET fields=excluded.fields,updated_by=excluded.updated_by,updated=excluded.updated').bind(companyId,JSON.stringify(merged),who,now));
  let bankChanged=false,replaced=false;const bankNote=[];
  for(const cur of ['USD','CNY']){
   if(!data.bank||typeof data.bank[cur]!=='object'||!data.bank[cur])continue;
   const b=piPick(PI_BANK_KEYS,data.bank[cur]);
   if(!b)return json({error:'invalid'},400);
   const old=before.bank?.[cur]||{};
   const next={};for(const k of PI_BANK_KEYS)next[k]=Object.hasOwn(b,k)?b[k]:(old[k]??'');
   const diff=PI_BANK_KEYS.filter(k=>(old[k]??'')!==next[k]);
   if(!diff.length)continue;
   bankChanged=true;if(String(old.acc||'').trim()&&diff.length)replaced=true;
   bankNote.push(cur+': '+diff.map(k=>k==='acc'?'acc '+piLast4(old.acc)+' -> '+piLast4(next.acc):k).join(', '));
   stmts.push(db.prepare('INSERT INTO vendor_bank(company_id,currency,fields,updated_by,updated) VALUES (?,?,?,?,?) ON CONFLICT(company_id,currency) DO UPDATE SET fields=excluded.fields,updated_by=excluded.updated_by,updated=excluded.updated').bind(companyId,cur,JSON.stringify(next),who,now));
  }
  await db.batch(stmts);
  if(changes.length)await piAudit(db,{trip,companyId,who,role,action:'vendor_profile_edit',detail:changes.join(', ')});
  if(bankChanged){
   await piAudit(db,{trip,companyId,who,role,action:'vendor_bank_edit',detail:bankNote.join(' | ')});
   // a changed beneficiary account is the classic payment-fraud moment: HomePro always hears about it
   if(replaced)await ntfyNotify(db,'homepro','แก้บัญชีธนาคาร Vendor / 供应商银行账户变更 / Vendor bank changed',(member.company||'')+' · '+who+' · '+bankNote.join(' | '),url.origin+'/pi');
  }
  return json({ok:true,vendor:await piVendorProfile(db,companyId)});
 }
 // ---- HomePro defaults (Sold to / Ship to / port / incoterm / payment) ----
 if(url.pathname==='/api/pi/hp-defaults'){
  if(!hp)return json({error:'forbidden'},403);
  const f=piPick(PI_HP_DEFAULT_KEYS,data.fields||{});
  if(!f)return json({error:'invalid'},400);
  const cur=(await piHpDefaults(db)).fields,next={...cur,...f};
  await db.prepare('INSERT INTO pi_hp_defaults(id,fields,updated_by,updated) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET fields=excluded.fields,updated_by=excluded.updated_by,updated=excluded.updated').bind(JSON.stringify(next),who,now).run();
  const changed=PI_HP_DEFAULT_KEYS.filter(k=>cur[k]!==next[k]);
  if(changed.length)await piAudit(db,{trip,who,role,action:'hp_defaults_edit',detail:changed.join(', ')});
  return json({ok:true,hp:await piHpDefaults(db)});
 }
 // ---- create a PI from confirmed order lines (HomePro only). Currency is asked every time. ----
 if(url.pathname==='/api/pi/create'){
  const companyId=hp?(typeof data.company_id==='string'?data.company_id:''):member.company_id;   // a vendor can only ever create for its own company
  if(!await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first())return json({error:'company'},400);
  if(!['USD','CNY'].includes(data.currency))return json({error:'currency'},400);
  const fx=typeof data.fxUsd==='number'&&data.fxUsd>0&&data.fxUsd<10?data.fxUsd:0.14;
  let lines=(await db.prepare(PI_LINES_SQL+(hp?' AND (w.company_id=? OR w.company_id IS NULL)':' AND w.company_id=?')+' ORDER BY w.reference_number').bind(trip.id,companyId).all()).results;
  if(Array.isArray(data.work_ids))lines=lines.filter(l=>data.work_ids.includes(l.id));else lines=lines.filter(l=>l.company_id===companyId);   // rows with no vendor yet go on a PI only when picked one by one
  lines=lines.filter(l=>Number.isSafeInteger(+l.qty)&&+l.qty>0);
  if(!lines.length)return json({error:'no_lines'},409);
  const id=crypto.randomUUID(),defaults={},vp={},packs={};  // profile, bank, HomePro defaults and packing live in each user's browser; the page fills them in
  const bank=vp.bank?.[data.currency]||{};
  const fields={...Object.fromEntries(PI_HP_DEFAULT_KEYS.map(k=>[k,defaults[k]||''])),forwarder:'',shipmentQty:'',cls:'',etdF:'',eta:'',
   runNo:await piNextRun(db,now),...(hp?{}:{byVd:'1'}),piNo:'',date:new Date(now+7*3600e3).toISOString().slice(0,10),portLoading:vp.portLoading||'',etd:'',container:'',origin:'',
   mf_name:vp.mf_name||(await db.prepare('SELECT name FROM companies WHERE id=?').bind(companyId).first())?.name||'',mf_addr:vp.mf_addr||'',mf_contact:vp.mf_contact||'',mf_email:vp.mf_email||'',mf_tel:vp.mf_tel||'',
   bk_name:bank.name||'',bk_bank:bank.bank||'',bk_addr:bank.addr||'',bk_swift:bank.swift||'',bk_acc:bank.acc||''};
  const stmts=[db.prepare('INSERT INTO pi_doc(id,trip_id,company_id,status,currency,fx_usd,fields,created_by,created,updated,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(id,trip.id,companyId,hp?'draft':'vendor',data.currency,fx,JSON.stringify(fields),who,now,now,who)];
  lines.forEach((l,i)=>{
   const p=packs[l.ref]||{};const f={};for(const k of PI_PACK_KEYS)if(p[k]!==undefined&&p[k]!=='')f[k]=p[k];
   stmts.push(db.prepare('INSERT INTO pi_item(pi_id,work_id,ref,name,qty,cny,sort_no,fields) VALUES (?,?,?,?,?,?,?,?)').bind(id,l.id,l.ref,l.name||l.model||'',Math.round(+l.qty),+l.cny||0,i,JSON.stringify(f)));
  });
  try{await db.batch(stmts)}catch{return json({error:'conflict'},409)}
  await piRetotal(db,id);
  await piAudit(db,{trip,companyId,piId:id,who,role,action:'pi_create',detail:data.currency+' · '+lines.length+' lines'});
  const doc=await piLoad(db,id,trip.id);doc.vendor=vp;doc.packs=packs;
  return json({ok:true,doc});
 }
 // everything below works on one existing PI
 const current=await loadFor(data.id);
 if(!current)return json({error:'not_found'},404);
 const id=current.id,companyId=current.company_id;
 if(url.pathname==='/api/pi/delete'){
  // HomePro can drop any PI that is not approved yet; its lines go back to "no PI". A vendor can only drop a PI it created itself while it is still with the vendor.
  if(!(hp&&current.status!=='approved'||vendor&&current.doc.byVd&&current.status==='vendor'))return json({error:'forbidden'},403);
  await db.batch([db.prepare("DELETE FROM pi_item WHERE pi_id=? AND EXISTS (SELECT 1 FROM pi_doc WHERE id=? AND status!='approved')").bind(id,id),db.prepare("DELETE FROM pi_doc WHERE id=? AND status!='approved'").bind(id)]);
  await piAudit(db,{trip,companyId,piId:id,who,role,action:'pi_delete'});
  return json({ok:true});
 }
 // add / remove order lines on a PI that is still with HomePro (draft); once the vendor has it, lines are fixed
 if(url.pathname==='/api/pi/items'){
  if(!(hp&&current.status==='draft'||vendor&&current.doc.byVd&&current.status==='vendor'))return json({error:'forbidden'},403);
  const add=Array.isArray(data.add)?data.add.filter(x=>typeof x==='string').slice(0,200):[],rem=Array.isArray(data.remove)?data.remove.filter(x=>typeof x==='string').slice(0,200):[];
  if(!add.length&&!rem.length)return json({error:'invalid'},400);
  const keep=current.items.filter(i=>!rem.includes(i.work_id));
  const stmts=[];
  for(const w of rem)stmts.push(db.prepare('DELETE FROM pi_item WHERE pi_id=? AND work_id=?').bind(id,w));
  let lines=[];
  if(add.length){
   lines=(await db.prepare(PI_LINES_SQL+(hp?' AND (w.company_id=? OR w.company_id IS NULL)':' AND w.company_id=?')+' ORDER BY w.reference_number').bind(trip.id,companyId).all()).results.filter(l=>add.includes(l.id)&&Number.isSafeInteger(+l.qty)&&+l.qty>0);
   if(!lines.length)return json({error:'no_lines'},409);
   let n=current.items.length;
   for(const l of lines)stmts.push(db.prepare('INSERT INTO pi_item(pi_id,work_id,ref,name,qty,cny,sort_no,fields) VALUES (?,?,?,?,?,?,?,?)').bind(id,l.id,l.ref,l.name||l.model||'',Math.round(+l.qty),+l.cny||0,n++,'{}'));
  }
  if(keep.length+lines.length<1)return json({error:'last_line'},409);
  stmts.push(db.prepare('UPDATE pi_doc SET updated=?,updated_by=? WHERE id=?').bind(now,who,id));
  try{await db.batch(stmts)}catch{return json({error:'conflict'},409)}
  await piRetotal(db,id);
  await piAudit(db,{trip,companyId,piId:id,who,role,action:'pi_items',detail:'+'+lines.length+' -'+rem.length});
  return json({ok:true,doc:await piLoad(db,id,trip.id)});
 }
 if(url.pathname==='/api/pi/save'){
  if(current.status==='approved')return json({error:'locked'},409);
  const canHp=hp&&['draft','vendor','review'].includes(current.status),canVd=vendor&&current.status==='vendor'||admin&&current.status==='vendor';
  const docKeys=[...(canHp?PI_HP_DOC:[]),...(canVd?PI_VD_DOC:[])],itemKeys=[...(canHp?PI_HP_ITEM:[]),...(canVd?PI_VD_ITEM:[])];
  // anything the caller may not edit is refused outright, not silently dropped, so a tampered request is visible
  const allDoc=[...PI_HP_DOC,...PI_VD_DOC],allItem=[...PI_HP_ITEM,...PI_VD_ITEM];
  for(const k of Object.keys(data.doc||{}))if(!allDoc.includes(k)||!docKeys.includes(k))return json({error:'forbidden',field:k},403);
  const canQty=canHp||canVd;
  for(const it of Array.isArray(data.items)?data.items:[])for(const k of Object.keys(it||{}))if(k!=='work_id'&&k!=='photo'&&!(k==='qty'&&canQty)&&(!allItem.includes(k)||!itemKeys.includes(k)))return json({error:'forbidden',field:k},403);
  const patch=piPick(docKeys,data.doc||{});
  if(!patch)return json({error:'invalid'},400);
  const stmts=[];
  let currency=current.doc.currency,fields={...current.doc};delete fields.currency;
  if(Object.hasOwn(patch,'currency')){
   if(!['USD','CNY'].includes(patch.currency))return json({error:'currency'},400);
   if(patch.currency!==currency){
    currency=patch.currency;
    // a different currency means a different bank account; vendor price overrides no longer apply
    const bank={};
    Object.assign(fields,{bk_name:bank.name||'',bk_bank:bank.bank||'',bk_addr:bank.addr||'',bk_swift:bank.swift||'',bk_acc:bank.acc||''});
    for(const it of current.items){const f={...it};for(const k of ['work_id','ref','name','qty','cny'])delete f[k];delete f.usd;stmts.push(db.prepare('UPDATE pi_item SET fields=? WHERE pi_id=? AND work_id=?').bind(JSON.stringify(f),id,it.work_id))}
    current.items.forEach(it=>{delete it.usd});
   }
   delete patch.currency;
  }
  Object.assign(fields,patch);
  stmts.push(db.prepare('UPDATE pi_doc SET currency=?,fields=?,updated=?,updated_by=? WHERE id=?').bind(currency,JSON.stringify(fields),now,who,id));
  for(const it of Array.isArray(data.items)?data.items:[]){
   const base=current.items.find(x=>x.work_id===it?.work_id);
   if(!base)return json({error:'invalid'},400);
   const f=piPick(itemKeys,it);
   if(!f)return json({error:'invalid'},400);
   if(canQty&&Object.hasOwn(it,'qty')){const q=Number(String(it.qty).replace(/,/g,''));if(!Number.isSafeInteger(q)||q<1||q>1e8)return json({error:'invalid',field:'qty'},400);if(q!==base.qty)stmts.push(db.prepare('UPDATE pi_item SET qty=? WHERE pi_id=? AND work_id=?').bind(q,id,base.work_id))}
   if(Object.hasOwn(it,'photo')&&itemKeys.length){
    if(it.photo===null||it.photo==='')f.photo='';
    else if(typeof it.photo==='string'&&it.photo.length<=400000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(it.photo))f.photo=it.photo;
    else return json({error:'invalid'},400);
   }
   const merged={...base};for(const k of ['work_id','ref','name','qty','cny'])delete merged[k];
   Object.assign(merged,f);
   for(const k of Object.keys(merged))if(merged[k]==='')delete merged[k];
   stmts.push(db.prepare('UPDATE pi_item SET fields=? WHERE pi_id=? AND work_id=?').bind(JSON.stringify(merged),id,base.work_id));
  }
  if(typeof data.signedFile==='string'&&(hp||vendor&&current.status==='vendor'))stmts.push(db.prepare('UPDATE pi_doc SET signed_file=? WHERE id=?').bind(data.signedFile.slice(0,200),id));
  await db.batch(stmts);
  await piRetotal(db,id);
  return json({ok:true,updated:now});
 }
 if(url.pathname==='/api/pi/status'){
  const action=data.action,st=current.status;
  const fresh=await piLoad(db,id,trip.id);
  const mk=(docKeys,itemKeys)=>piMissing(fresh.doc,fresh.items,docKeys,itemKeys);
  let next=null,notify=null;
  if(action==='toVendor'&&hp&&['draft','review'].includes(st)){
   if(mk(PI_REQ_DOC_HP,PI_REQ_ITEM_HP))return json({error:'incomplete'},422);
   next='vendor';notify=['company:'+companyId,'ส่ง PI ให้กรอก / PI 待填写 / PI to complete',(fresh.company||'')+' · '+(fresh.doc.piNo||'')];
  }else if(action==='toHp'&&(vendor||admin)&&st==='vendor'){
   if(mk(PI_REQ_DOC_VD,PI_REQ_ITEM_VD))return json({error:'incomplete'},422);
   next='review';notify=['homepro','Vendor ส่ง PI กลับ / 供应商已回传 PI / Vendor returned PI',(fresh.company||'')+' · '+(fresh.doc.piNo||'')];
  }else if(action==='approve'&&hp&&st==='review'){
   if(mk([...PI_REQ_DOC_HP,...PI_REQ_DOC_VD],[...PI_REQ_ITEM_HP,...PI_REQ_ITEM_VD]))return json({error:'incomplete'},422);
   next='approved';notify=['company:'+companyId,'HomePro อนุมัติ PI / PI 已批准 / PI approved',(fresh.company||'')+' · '+(fresh.doc.piNo||'')];
  }else if(action==='revise'&&hp&&st==='review'){
   const note=typeof data.note==='string'?data.note.trim().slice(0,500):'';
   if(!note)return json({error:'note'},400);
   next='vendor';notify=['company:'+companyId,'HomePro ขอแก้ PI / HomePro 要求修改 PI / HomePro asks to revise PI',note];
   await db.prepare('UPDATE pi_doc SET note=? WHERE id=?').bind(note,id).run();
  }
  if(!next)return json({error:'forbidden'},403);
  const col=next==='vendor'?(action==='revise'?'returned_at':'sent_vendor_at'):next==='review'?'returned_at':'approved_at';
  const result=await db.prepare('UPDATE pi_doc SET status=?,updated=?,updated_by=?,'+col+'=?'+(next==='approved'?',approved_by=?':'')+(action==='toHp'?",note=''":'')+' WHERE id=? AND status=?').bind(...[next,now,who,now,...(next==='approved'?[who]:[]),id,st]).run();
  if(!result.meta.changes)return json({error:'conflict'},409);
  // fill-once data (company profile, bank, HomePro defaults, packing) is kept in each user's own browser, never here
  await piAudit(db,{trip,companyId,piId:id,who,role,action:'pi_'+action,detail:st+' -> '+next});
  if(notify)await ntfyNotify(db,notify[0],notify[1],notify[2],url.origin+'/pi?id='+id);
  return json({ok:true,status:next,doc:await piLoad(db,id,trip.id)});
 }
 return json({error:'not_found'},404);
}
