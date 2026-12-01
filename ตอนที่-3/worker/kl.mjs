// BKK KL LINK (Malaysia buyer team) — main-app side.
// Rounds, order lines and the finalize/snapshot step live in the shared D1; the KL app writes quantities,
// this module only READS them for the Dashboard tab and freezes a round once it is closed.
const klEligible="w.trip_id=?3 AND w.kind IN ('field','offer','request') AND json_extract(w.details,'$.hpApproved')=1 AND json_extract(w.details,'$.vdApproved')=1 AND COALESCE(json_extract(w.details,'$.cardOnly'),0)=0";
const klIsClosed=(round,now)=>round.status==='closed'||round.deadline<=now;
// Freezes the round: one line per confirmed item (qty may be 0) with the prices/fx at this moment. Idempotent; returns true only for the call that did it.
async function klFinalize(db,round,now=Date.now()){
 const guard='(SELECT finalized_at FROM kl_rounds WHERE id=?1) IS NULL';
 const sub=(expr)=>'(SELECT '+expr+' FROM sourcing_work x WHERE x.id=kl_orders.work_id)';
 const results=await db.batch([
  db.prepare('INSERT OR IGNORE INTO kl_orders(round_id,work_id,qty,updated_by,updated) SELECT ?1,w.id,0,NULL,?2 FROM sourcing_work w WHERE '+klEligible+' AND '+guard).bind(round.id,now,round.trip_id),
  db.prepare('UPDATE kl_orders SET s_ref='+sub('x.reference_number')+',s_name='+sub("json_extract(x.details,'$.name')")+',s_model='+sub("json_extract(x.details,'$.model')")+',s_company_id=COALESCE('+sub('x.company_id')+",'-')"+
   ',s_cny='+sub("json_extract(x.details,'$.cny')")+',s_sale='+sub("json_extract(x.details,'$.sale')")+',s_tqty='+sub("json_extract(x.details,'$.qty')")+',s_moq='+sub("json_extract(x.details,'$.moq')")+
   ',s_fx=(SELECT fx FROM trips WHERE id=?3),s_fee=(SELECT fee FROM trips WHERE id=?3) WHERE round_id=?1 AND ?2>0 AND EXISTS(SELECT 1 FROM sourcing_work x WHERE x.id=kl_orders.work_id) AND '+guard).bind(round.id,now,round.trip_id),
  db.prepare('UPDATE kl_rounds SET finalized_at=?2 WHERE id=?1 AND finalized_at IS NULL').bind(round.id,now)
 ]);
 const did=results[2].meta.changes>0;
 if(did)await klNotifyClosed(db,round);
 return did;
}
async function klNotifyClosed(db,round){
 try{
  const rows=(await db.prepare('SELECT s_company_id,SUM(qty) AS pcs FROM kl_orders WHERE round_id=? AND qty>0 AND s_company_id IS NOT NULL GROUP BY s_company_id').bind(round.id).all()).results;
  const total=rows.reduce((n,r)=>n+r.pcs,0);
  await ntfyNotify(db,'homepro','ปิดรอบสั่งมาเลเซีย / 马来西亚订单截止 / MY round closed',round.name+' · '+total+' pcs');
  for(const r of rows.filter(x=>x.s_company_id!=='-'))await ntfyNotify(db,'company:'+r.s_company_id,'ออเดอร์จากมาเลเซีย / 马来西亚订单 / Order from Malaysia',round.name+' · '+r.pcs+' pcs');
 }catch{}
}
async function klFinalizeDue(db,tripId=null,now=Date.now()){
 const due=(await db.prepare("SELECT id,trip_id,name,deadline,status,finalized_at FROM kl_rounds WHERE finalized_at IS NULL AND (status='closed' OR deadline<=?)"+(tripId?' AND trip_id=?':'')).bind(...(tripId?[now,tripId]:[now])).all()).results;
 for(const r of due)await klFinalize(db,r,now);
 return due.length;
}
// GET /api/kl  — rounds of the current trip. HomePro: lines with Landed ฿ / sale / GP. Vendor: only its own company's quantities, no prices.
async function klAPI({request,db,member,json,trip}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 if(request.method!=='GET')return json({error:'not_found'},404);
 const now=Date.now(),buyer=member.role==='homepro';
 await klFinalizeDue(db,trip.id,now);
 const rounds=(await db.prepare('SELECT id,name,deadline,status,finalized_at FROM kl_rounds WHERE trip_id=? ORDER BY created DESC').bind(trip.id).all()).results;
 const closed=rounds.filter(r=>klIsClosed(r,now)&&r.finalized_at);
 let lines=[];
 if(closed.length){
  const marks=closed.map(()=>'?').join(',');
  lines=(await db.prepare('SELECT o.round_id,o.work_id,o.qty,o.s_ref,o.s_name,o.s_model,o.s_company_id,o.s_cny,o.s_sale,o.s_tqty,o.s_moq,o.s_fx,o.s_fee,o.confirmed_at,o.edit_count,m.first_name AS cf,m.last_name AS cl,COALESCE(c.name,NULLIF(json_extract(w.details,\'$.vendor\'),\'\'),NULLIF(json_extract(w.details,\'$.shop\'),\'\'),\'\') AS company FROM kl_orders o LEFT JOIN sourcing_work w ON w.id=o.work_id LEFT JOIN companies c ON c.id=o.s_company_id LEFT JOIN kl_members m ON m.user_id=o.confirmed_by WHERE o.round_id IN ('+marks+') AND o.s_company_id IS NOT NULL'+(buyer?'':' AND o.s_company_id=?')+' ORDER BY c.name,o.s_name')
   .bind(...closed.map(r=>r.id),...(buyer?[]:[member.company_id])).all()).results;
 }
 const shape=l=>{
  const base={work_id:l.work_id,ref:l.s_ref,name:l.s_name,model:l.s_model,my_qty:l.qty,thai_qty:l.s_tqty||0,moq:l.s_moq};
  if(!buyer)return base;
  const landed=l.s_cny>0&&l.s_fx>0?l.s_cny*l.s_fx*(l.s_fee||1):null;
  const gp=landed!=null&&l.s_sale>0?(l.s_sale-landed*1.07)/l.s_sale*100:null;
  return {...base,company_id:l.s_company_id,company:l.company,landed,sale:l.s_sale>0?l.s_sale:null,gp,confirmed_by:l.confirmed_at?((l.cf||'')+' '+(l.cl||'')).trim():'',confirmed_at:l.confirmed_at||null,edits:l.edit_count||0};
 };
 const open=rounds.filter(r=>!klIsClosed(r,now));
 const counts=buyer&&open.length?(await db.prepare('SELECT round_id,COUNT(*) AS items,COALESCE(SUM(qty),0) AS pcs FROM kl_orders WHERE qty>0 AND round_id IN ('+open.map(()=>'?').join(',')+') GROUP BY round_id').bind(...open.map(r=>r.id)).all()).results:[];
 const draftRows=buyer&&open.length?(await db.prepare('SELECT o.round_id,o.work_id,o.qty,o.confirmed_at,w.reference_number AS ref,w.details AS det,COALESCE(c.name,NULLIF(json_extract(w.details,\'$.vendor\'),\'\'),NULLIF(json_extract(w.details,\'$.shop\'),\'\'),\'\') AS company FROM kl_orders o JOIN sourcing_work w ON w.id=o.work_id LEFT JOIN companies c ON c.id=w.company_id WHERE o.round_id IN ('+open.map(()=>'?').join(',')+') AND o.sent_at IS NULL AND o.qty>0').bind(...open.map(r=>r.id)).all()).results:[];
 const drafts=draftRows.map(x=>{let n='';try{n=JSON.parse(x.det).name||''}catch{}return {round_id:x.round_id,work_id:x.work_id,qty:x.qty,ref:x.ref,name:n,company:x.company,confirmed:Boolean(x.confirmed_at)}});
 const sentRows=rounds.length?(await db.prepare('SELECT o.round_id,o.work_id,o.qty,o.sent_at,m.first_name AS sf,m.last_name AS sl FROM kl_orders o JOIN sourcing_work w ON w.id=o.work_id LEFT JOIN kl_members m ON m.user_id=o.sent_by WHERE o.round_id IN ('+rounds.map(()=>'?').join(',')+') AND o.sent_at IS NOT NULL AND o.qty>0'+(buyer?'':' AND w.company_id=?')+' ORDER BY o.sent_at DESC').bind(...rounds.map(r=>r.id),...(buyer?[]:[member.company_id])).all()).results:[];
 const sent=sentRows.map(x=>({round_id:x.round_id,round:rounds.find(r=>r.id===x.round_id)?.name||'',work_id:x.work_id,qty:x.qty,sent_at:x.sent_at,...(buyer?{sent_by:((x.sf||'')+' '+(x.sl||'')).trim()}:{})}));
 return json({sent,drafts,rounds:rounds.map(r=>{
  const isClosed=klIsClosed(r,now);
  return {id:r.id,name:r.name,deadline:r.deadline,state:isClosed?'closed':'open',finalized:Boolean(r.finalized_at),
   ...(buyer&&!isClosed?{entered_items:counts.find(c=>c.round_id===r.id)?.items??0,entered_pcs:counts.find(c=>c.round_id===r.id)?.pcs??0}:{}),
   lines:isClosed&&r.finalized_at?lines.filter(l=>l.round_id===r.id).map(shape):[]};
 })});
}
