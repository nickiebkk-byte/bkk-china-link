const retailChannels=['HomePro','MegaHome','Online','Marketplace'];
async function commercialAPI({request,url,db,member,json,trip}){
 if(member?.status!=='approved'||member.role!=='homepro')return json({error:'forbidden'},403);
 if(request.method==='GET'){
  const [companies,costs,products]=await Promise.all([
   db.prepare('SELECT id,name FROM companies ORDER BY name').all(),
   db.prepare('SELECT company_id,fx,fee FROM sourcing_company_cost').all(),
   db.prepare('SELECT c.work_id,c.prices,c.recorded_cost FROM sourcing_commercial c JOIN sourcing_work w ON w.id=c.work_id WHERE (?=\'ALL\' OR w.trip_id=?)').bind(trip.id,trip.id).all()
  ]);
  return json({companies:companies.results,costs:costs.results,products:products.results.map(p=>({...p,prices:JSON.parse(p.prices)}))});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 const data=await request.json().catch(()=>null);
 if(typeof data?.id!=='string')return json({error:'invalid'},400);
 if(data.type==='company'){
  if(!Number.isFinite(data.fx)||data.fx<=0||!Number.isFinite(data.fee)||data.fee<0)return json({error:'invalid'},400);
  if(!await db.prepare('SELECT id FROM companies WHERE id=?').bind(data.id).first())return json({error:'not_found'},404);
  await db.prepare('INSERT INTO sourcing_company_cost VALUES (?,?,?) ON CONFLICT(company_id) DO UPDATE SET fx=excluded.fx,fee=excluded.fee').bind(data.id,data.fx,data.fee).run();
 }else if(data.type==='product'){
  if(!data.prices||Object.entries(data.prices).some(([ch,v])=>!retailChannels.includes(ch)||v!==null&&(!Number.isFinite(v)||v<=0))||
   data.recorded_cost!==null&&(!Number.isFinite(data.recorded_cost)||data.recorded_cost<=0))return json({error:'invalid'},400);
  const row=await db.prepare('SELECT id,source_id,kind FROM sourcing_work WHERE id=? AND trip_id=?').bind(data.id,trip.id).first();
  if(!row)return json({error:'not_found'},404);
  await db.prepare('INSERT INTO sourcing_commercial VALUES (?,?,?) ON CONFLICT(work_id) DO UPDATE SET prices=excluded.prices,recorded_cost=excluded.recorded_cost')
   .bind(row.source_id??row.id,JSON.stringify(data.prices),row.kind==='field'?data.recorded_cost:null).run();
 }else return json({error:'invalid'},400);
 return json({ok:true});
}
