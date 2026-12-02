const deliveryRules={
 submit_sample:{role:'vendor',from:['sample_pending','sample_revise'],to:'sample_review'},
 approve_sample:{role:'homepro',from:['sample_review'],to:'sample_approved'},
 revise_sample:{role:'homepro',from:['sample_review'],to:'sample_revise'},
 order:{role:'homepro',from:['sample_approved'],to:'ordered'},
 production:{role:'vendor',from:['ordered'],to:'production'},
 qc:{role:'vendor',from:['production'],to:'qc_review'},
 pass_qc:{role:'homepro',from:['qc_review'],to:'qc_passed'},
 redo_qc:{role:'homepro',from:['qc_review'],to:'production'},
 ship:{role:'vendor',from:['qc_passed'],to:'shipped'},
 receive:{role:'homepro',from:['shipped'],to:'received'}
};
async function lifecycleAPI({request,url,db,member,userId,json,trip}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const buyer=member.role==='homepro', company=member.company_id;
 const sales=url.pathname==='/api/sales';
 if(sales&&!buyer)return json({error:'forbidden'},403);
 const eligible=`w.status='approved' AND w.company_id IS NOT NULL ${trip.id==='ALL'?'':"AND w.trip_id='"+trip.id+"'"}`;
 if(request.method==='GET'){
  const scope=buyer?'':'AND w.company_id=?';
  const {results}=await db.prepare(`SELECT w.id,w.reference_number,w.details,c.name AS company,d.stage,d.details AS delivery,d.history,d.revision
   FROM sourcing_work w JOIN companies c ON c.id=w.company_id LEFT JOIN sourcing_delivery d ON d.work_id=w.id
   WHERE ${eligible} ${scope} ${sales?"AND d.stage='received'":''} ORDER BY w.touched DESC`).bind(...(buyer?[]:[company])).all();
  const items=results.map(({details,delivery,history,...row})=>({...row,product:JSON.parse(details),delivery:JSON.parse(delivery??'{}'),history:JSON.parse(history??'[]'),stage:row.stage??'sample_pending',revision:row.revision??0}));
  if(!sales)return json({items});
  const records=await db.prepare("SELECT s.* FROM sourcing_sales s JOIN sourcing_delivery d ON s.work_id=d.work_id JOIN sourcing_work w ON w.id=d.work_id WHERE d.stage='received' AND (?='ALL' OR w.trip_id=?) ORDER BY s.month DESC, s.updated DESC").bind(trip.id,trip.id).all();
  return json({items,sales:records.results});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 const data=await request.json().catch(()=>null);
 if(typeof data?.id!=='string')return json({error:'invalid'},400);
 const row=await db.prepare(`SELECT d.stage,d.details,d.history,d.revision FROM sourcing_work w LEFT JOIN sourcing_delivery d ON d.work_id=w.id WHERE w.id=? AND ${eligible} ${buyer?'':'AND w.company_id=?'}`).bind(data.id,...(buyer?[]:[company])).first();
 if(!row)return json({error:'not_found'},404);
 const now=Date.now(), note=workText(data.note,1000);
 if(sales){
  const {month,channel,units,returns,revenue,cost,stock,decision}=data;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const money=v=>Number.isFinite(v)&&v>=0;
  if(row.stage!=='received'||typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!retailChannels.includes(channel)||
   ![units,returns,stock].every(count)||![revenue,cost].every(money)||!['review','reorder','revise','stop'].includes(decision))return json({error:'invalid'},400);
  await db.prepare(`INSERT INTO sourcing_sales(work_id,month,channel,units,returns,revenue,cost,stock,decision,note,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(work_id,month,channel) DO UPDATE SET units=excluded.units,returns=excluded.returns,revenue=excluded.revenue,cost=excluded.cost,stock=excluded.stock,decision=excluded.decision,note=excluded.note,updated=excluded.updated`)
   .bind(data.id,month,channel,units,returns,revenue,cost,stock,decision,note,now).run();
  return json({ok:true});
 }
 const rule=Object.hasOwn(deliveryRules,data.action)?deliveryRules[data.action]:null;
 const stage=row.stage??'sample_pending', revision=row.revision??0;
 if(!rule||member.role!==rule.role||!rule.from.includes(stage)||data.revision!==revision)return json({error:'conflict'},409);
 const ref=workText(data.reference,300), date=workDue(data.date), qty=workAmount(data.qty,true);
 if(data.date&&!date||['order','ship'].includes(data.action)&&(!ref||!date)||data.action==='order'&&!qty||
  ['revise_sample','redo_qc','submit_sample','qc'].includes(data.action)&&!note)return json({error:'invalid'},400);
 const details=JSON.parse(row.details??'{}'), history=JSON.parse(row.history??'[]');
 const attachment=workText(data.attachment,500);
 if(attachment&&!/^https?:\/\//i.test(attachment))return json({error:'invalid'},400);
 const entry={action:data.action,note,reference:ref,date,qty,attachment,at:now};
 if(data.action==='order')details.order=entry;
 if(data.action==='ship')details.shipment=entry;
 if(data.action==='receive')details.received=entry;
 const result=await db.prepare(`INSERT INTO sourcing_delivery(work_id,stage,details,history,revision) VALUES(?,?,?,?,1)
  ON CONFLICT(work_id) DO UPDATE SET stage=excluded.stage,details=excluded.details,history=excluded.history,revision=sourcing_delivery.revision+1
  WHERE sourcing_delivery.revision=?`).bind(data.id,rule.to,JSON.stringify(details),JSON.stringify([...history,entry]),revision).run();
 return result.meta.changes?json({ok:true}):json({error:'conflict'},409);
}
