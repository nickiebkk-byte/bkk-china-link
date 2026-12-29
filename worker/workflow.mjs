const workKinds=['field','offer','request'];
const workClosed=['approved','cancelled','rejected'];
const workText=(value,max=300)=>typeof value==='string'?value.trim().slice(0,max):'';
const workAmount=(value,whole=false)=>typeof value==='number'&&Number.isFinite(value)&&value>0&&(!whole||Number.isSafeInteger(value))?value:null;
const workDue=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:null;
const validPhoto=photo=>!photo||(typeof photo==='string'&&photo.length<=1400000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo));
const ratesTable="CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)";
async function readRates(db){await db.prepare(ratesTable).run();const r=await db.prepare("SELECT value FROM app_settings WHERE key='work_rates'").first();try{const v=JSON.parse(r?.value??'{}');return{fx:v.fx>0?v.fx:4.8,fee:v.fee>0?v.fee:1}}catch{return{fx:4.8,fee:1}}}
async function workflowAPI({request,url,db,member,userId,json,owner=false,trip}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const buyer=member.role==='homepro', company=member.company_id;
 const rowById=id=>db.prepare('SELECT * FROM sourcing_work WHERE id=? AND (?=\'ALL\' OR trip_id=?)'+(buyer?'':' AND company_id=?')).bind(id,trip.id,trip.id,...(buyer?[]:[company])).first();
 if(request.method==='GET'){
  if(url.pathname==='/api/work/rates'){if(!buyer)return json({error:'forbidden'},403);let cur='CNY';try{cur=(await db.prepare('SELECT cur FROM trips WHERE id=?').bind(trip.id).first())?.cur||'CNY'}catch{}return json({fx:trip.fx,fee:trip.fee,cur})}
  if(url.pathname==='/api/work/photo'){
   const id=url.searchParams.get('id'),row=await rowById(id);
   if(!row)return json({error:'not_found'},404);
   if(url.searchParams.get('type')==='quote'){
    if(!row.quote_photo)return json({error:'not_found'},404);
    return new Response(Uint8Array.from(atob(row.quote_photo.split(',')[1]),v=>v.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}});
   }
   if(url.searchParams.get('type')==='card'){
    const card=JSON.parse(row.details).card;
    if(!card)return json({error:'not_found'},404);
    return new Response(Uint8Array.from(atob(card.split(',')[1]),v=>v.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}});
   }
   let data=row.photo?.split(',')[1];
   if(!data&&row.source_id)data=(await db.prepare('SELECT photo FROM sourcing_work WHERE id=?').bind(row.source_id).first())?.photo?.split(',')[1];
   if(!data&&row.kind==='offer')data=(await db.prepare('SELECT p.jpeg FROM vendor_offers o JOIN offer_photos p ON p.company_id=o.company_id AND p.photo_id=o.photo_id WHERE o.id=?').bind(id).first())?.jpeg;
   return data?new Response(Uint8Array.from(atob(data),v=>v.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}}):json({error:'not_found'},404);
  }
  if(url.pathname!=='/api/work')return json({error:'not_found'},404);
  const kind=url.searchParams.get('kind');
  if(!workKinds.includes(kind))return json({error:'invalid'},400);
  const scope=buyer?'':'AND w.company_id=?'+(kind==='field'?" AND (json_extract(w.details,'$.upBy')='vendor' OR COALESCE(json_extract(w.details,'$.src'),'')<>'upload')":'');
  const [{results}, companies]=await Promise.all([
   db.prepare(`SELECT w.id,w.reference_number,w.source_id,w.kind,w.company_id,w.status,w.details,w.history,w.created,w.touched,w.buyer_sent,w.due,w.revision,c.name as company,
    (w.photo IS NOT NULL OR s.photo IS NOT NULL OR old.photo_id IS NOT NULL) AS has_photo, (w.quote_photo IS NOT NULL) AS has_quote_photo,(SELECT m.role FROM memberships m WHERE m.user_id=w.author_id LIMIT 1) AS author_role
    FROM sourcing_work w LEFT JOIN companies c ON c.id=w.company_id LEFT JOIN sourcing_work s ON w.source_id=s.id LEFT JOIN vendor_offers old ON w.id=old.id
    WHERE w.kind=? AND (?='ALL' OR w.trip_id=?) ${scope} ORDER BY w.touched DESC`).bind(kind,trip.id,trip.id,...(buyer?[]:[company])).all(),
   buyer?db.prepare('SELECT id,name FROM companies ORDER BY name').all():null
  ]);
  const hideFromVendor=['cny','moq','trial','shop','booth','vendor','sale','market','hpCny','hpQty','hpSale','vdCny','vdQty','vdSale','hpApproved','vdApproved'];
  return json({items:results.map(({details,history,...row})=>{
   const d=JSON.parse(details);
   if(d.card){d.hasCard=true;delete d.card}
   if(row.kind==='offer'&&!d.updRole&&row.author_role==='vendor'&&!['hpCny','hpQty','hpSale','hrCny','hrQty','hrSale','vdCny','vdQty','vdSale','hpApproved','vdApproved'].some(k=>d[k]))d.updRole='vd';
   if(['offer','request','field'].includes(row.kind)){const fobOk=(+d.vdCny>0||(row.kind==='request'&&+d.quote?.cny>0))&&(+d.vdQty>0||(row.kind==='request'&&+d.quote?.qty>0));d.stage=d.hpApproved&&d.vdApproved?'done':d.hpApproved?'vda':d.vdApproved?'hp':d.updRole==='hp'?'vd':d.updRole==='vd'?'start':!fobOk?'vd':'start'}
   const seeHp={};if(!buyer)for(const k of (row.kind==='request'?['hpCny','hpQty','hrCny','hrQty']:['hrCny','hrQty','hpCny','hpQty']))if(d[k]!==undefined)seeHp[k]=d[k];
   if(!buyer)for(const key of ['mc','shopee','lazada','wishMc','sale','market','landed','gp','hpCny','hpQty','hpSale','vdSale','v1Sale','hrCny','hrQty','hrSale','hpApproved','hpBy'])delete d[key];
   if(!buyer&&row.kind==='field')for(const key of hideFromVendor)if(!(d.upBy==='vendor'&&['cny','moq','vendor','shop','booth'].includes(key)))delete d[key];
   Object.assign(d,seeHp);
   return {...row,details:d,history:JSON.parse(history)};
  }),companies:companies?.results??[]});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 if(Number(request.headers.get('Content-Length'))>1_000_000)return json({error:'invalid'},413);
 const body=await request.text();
 if(body.length>1_600_000)return json({error:'invalid'},413);
 let data;try{data=JSON.parse(body)}catch{return json({error:'invalid'},400)}
 if(!data||typeof data!=='object')return json({error:'invalid'},400);
 if(url.pathname==='/api/work/rates'){
  if(!buyer)return json({error:'forbidden'},403);
  const fx=data.fx,fee=data.fee;
  if(!(typeof fx==='number'&&fx>0&&fx<=1000&&typeof fee==='number'&&fee>0&&fee<=100))return json({error:'invalid'},400);
  await db.prepare('UPDATE trips SET fx=?,fee=? WHERE id=?').bind(fx,fee,trip.id).run();
  return json({ok:true,fx,fee});
 }
 const now=Date.now(), note=workText(data.note,1000);
 let who='';try{const pr=await db.prepare('SELECT first_name,last_name FROM signup_profiles WHERE user_id=?').bind(userId).first();who=([pr?.first_name,pr?.last_name].filter(Boolean).join(' ')||String(member.email||'').split('@')[0]||'').slice(0,60)}catch{}
 const event=(action,other={})=>({action,note,at:now,role:member.role,...(who?{by:who}:{}),...other});
 if(url.pathname==='/api/work'){
  const {kind}=data, name=workText(data.name), model=workText(data.model), qty=workAmount(data.qty,true),cny=workAmount(data.cny),moq=workAmount(data.moq,true),stock=workAmount(data.stock,true);
  const photo=data.photo||null, due=workDue(data.due);
  if(!workKinds.includes(kind)||!name||!validPhoto(photo)||(data.due&&!due))return json({error:'invalid'},400);
  const upload=kind==='field'&&data.source==='upload';
  if(upload&&!await canUpload(db,userId,owner,member))return json({error:'forbidden'},403);
  if(kind==='field'&&!buyer&&!upload)return json({error:'forbidden'},403);
  if(upload&&!buyer&&!company)return json({error:'company'},400);
  if(upload&&buyer&&!workText(data.vendor,150))return json({error:'owner'},400);
  if((kind==='offer'&&(!photo||!qty||!cny))||(kind==='request'&&(!buyer||!photo||(data.wish!==true&&(!qty||!cny||!due)))))return json({error:'invalid'},400);
  const optionalCompany=kind==='field'&&!workText(data.companyId)&&!(upload&&!buyer);
  const companyId=upload&&!buyer?company:optionalCompany?null:kind==='request'||kind==='field'||(kind==='offer'&&buyer)?workText(data.companyId):company;
  if(!optionalCompany&&(kind==='request'||kind==='field'||(kind==='offer'&&buyer))&&!await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first())return json({error:'company'},400);
  const status=kind==='field'?'captured':kind==='offer'?'buyer':'vendor';
  const details={name,model,qty,cny,moq,note,...(data.wish===true&&kind==='request'?{wish:true,wishMc:workText(data.wishMc,40),wishSku:workAmount(data.wishSku,true)}:{}),...(kind==='offer'&&stock?{stock}:{}),vendor:workText(data.vendor,150),other:workText(data.other,600),shop:workText(data.shop),booth:workText(data.booth),flexible:workText(data.flexible,1000),trial:workAmount(data.trial,true),volume:workAmount(data.volume),...(upload?{src:'upload',upBy:member.role,upFile:workText(data.file,120),...(buyer&&workText(data.mc,40)?{mc:workText(data.mc,40)}:{})}:{})};
  if(upload&&!buyer)details.vendor=member.company||details.vendor;
  if(kind==='offer'&&!buyer)details.updRole='vd';
  // HomePro/Admin may type a vendor name: an existing vendor is reused, a new name creates the vendor, and the rows go into that vendor's workspace.
  let wsId=trip.id;
  if(upload&&buyer){
   const vname=workText(data.vendor,150);
   let c=await db.prepare('SELECT id,name FROM companies WHERE lower(name)=lower(?)').bind(vname).first();
   if(!c){await db.prepare('INSERT INTO companies (id,name) VALUES (?,?) ON CONFLICT(name) DO NOTHING').bind(crypto.randomUUID(),vname).run();c=await db.prepare('SELECT id,name FROM companies WHERE lower(name)=lower(?)').bind(vname).first()}
   if(!c)return json({error:'owner'},400);
   await ensureVendorTrips(db);wsId='vd-'+c.id;details.vendor=c.name;
  }
  if(wsId==='ALL')return json({error:'pick_vendor'},409);
  if(kind==='request'&&buyer&&workText(data.mc,40))details.mc=workText(data.mc,40);
  if((kind==='request'||kind==='offer')&&buyer){const sale=workAmount(data.sale),landed=workAmount(data.landed);if(sale)details.sale=sale;if(landed)details.landed=landed;if(typeof data.gp==='number'&&data.gp>=0&&data.gp<100)details.gp=data.gp}
  if(kind==='field'&&data.card){if(!validPhoto(data.card)||data.card.length>600000)return json({error:'invalid'},400);details.card=data.card;if(data.cardOnly===true)details.cardOnly=true;const cn=workText(data.cardNote,300);if(cn)details.cardNote=cn}
  const id=/^[a-f0-9-]{36}$/.test(data.id??'')?data.id:crypto.randomUUID();
  const result=await db.prepare('INSERT INTO sourcing_work (id,kind,company_id,author_id,status,details,photo,history,created,touched,buyer_sent,due,trip_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
   .bind(id,kind,companyId,userId,status,JSON.stringify(details),photo,JSON.stringify([event(status==='captured'?'capture':status==='buyer'?'quote':'send',kind==='offer'?{quote:{cny,qty,moq}}:{})]),now,now,kind==='request'?now:null,due,wsId).run();
  if(result.meta.changes){
   if(kind==='request'&&companyId)await ntfyNotify(db,'company:'+companyId,'Request ใหม่ / 新询价 / New request',name+' · '+qty+' pcs');
   else if(kind==='offer'&&!buyer)await ntfyNotify(db,'homepro','Offer ใหม่จาก Vendor / 供应商报价 / New vendor offer',name+(member.company?' · '+member.company:''));
   else if(kind==='offer'&&buyer&&companyId)await ntfyNotify(db,'company:'+companyId,'HomePro ส่งรายการ / 采购方发来 / HomePro sent an item',name);
  }
  return result.meta.changes?json({id,trip:wsId}):json({error:'conflict'},409);
 }
 if(url.pathname!=='/api/work/action')return json({error:'not_found'},404);
 const row=await rowById(data.id??'');
 if(!row)return json({error:'not_found'},404);
 const details=JSON.parse(row.details), history=JSON.parse(row.history);
 const action=data.action;
 if(action==='sample'){
  if(!buyer)return json({error:'forbidden'},403);
  if(data.on===true)details.sampleReq=true;else if(data.on===false)delete details.sampleReq;else return json({error:'invalid'},400);
  details.editedBy=who||undefined;details.editedRole=member.role;details.editedAt=now;
  await db.prepare('UPDATE sourcing_work SET details=?,touched=? WHERE id=?').bind(JSON.stringify(details),now,row.id).run();
  return json({ok:true});
 }
 if(action==='sale'){
  const vendorKeys=['v1Cny','v1Qty','vdCny','vdQty','vdApproved'];
  for(const k of Object.keys(data)){
   if(['id','action','note','dimW','dimL','dimH','desc'].includes(k))continue;
   const allowed=owner||(buyer?!vendorKeys.includes(k):(vendorKeys.includes(k)||k==='cny'||k==='qty'));
   if(!allowed)return json({error:'forbidden'},403);
  }
  let who=null;
  const actor=async()=>{if(who)return who;let prof=null;try{prof=await db.prepare('SELECT first_name,last_name FROM signup_profiles WHERE user_id=?').bind(userId).first()}catch{}
   who=workText([prof?.first_name,prof?.last_name].filter(Boolean).join(' ')||String(member.email||'').split('@')[0]||'-',60);return who};
  for(const key of ['hpApproved','vdApproved']){
   if(!(key in data))continue;
   if(data[key]===true){details[key]=true;details[key==='hpApproved'?'hpBy':'vdBy']=await actor()}else if(data[key]===null){delete details[key];delete details[key==='hpApproved'?'hpBy':'vdBy']}else return json({error:'invalid'},400);
  }
  if(['sale','market','landed','hpCny','hpQty','hpSale','vdCny','vdQty','vdSale','v1Cny','v1Qty','v1Sale','hrCny','hrQty','hrSale','cny','qty'].some(k=>k in data))details.updBy=await actor();
  for(const key of ['sale','market','landed','hpCny','hpQty','hpSale','vdCny','vdQty','vdSale','v1Cny','v1Qty','v1Sale','hrCny','hrQty','hrSale','cny','qty']){
   if((key==='cny'||key==='qty')&&row.kind!=='field')continue;
   if(!(key in data))continue;
   const raw=data[key];
   if(raw===null||raw===''){delete details[key];continue}
   const value=workAmount(raw,/qty$/i.test(key));
   if(!value)return json({error:'invalid'},400);
   details[key]=value;
  }
  // Competitor prices (HomePro only) and product dimension / description (HomePro or Vendor); none of them moves the stage.
  for(const key of ['shopee','lazada','dimW','dimL','dimH']){
   if(!(key in data))continue;
   if((key==='shopee'||key==='lazada')&&!buyer)return json({error:'forbidden'},403);
   const raw=data[key];
   if(raw===null||raw===''){delete details[key];continue}
   const value=workAmount(raw);
   if(!value)return json({error:'invalid'},400);
   details[key]=value;
  }
  if('desc' in data){
   const text=workText(data.desc,1000);
   if(text)details.desc=text;else delete details.desc;
  }
  if('mc' in data){
   if(!buyer)return json({error:'forbidden'},403);
   const mc=workText(data.mc,40);
   if(mc)details.mc=mc;else delete details.mc;
  }
  if(details.updBy&&['sale','market','landed','hpCny','hpQty','hpSale','vdCny','vdQty','vdSale','v1Cny','v1Qty','v1Sale','hrCny','hrQty','hrSale','cny','qty'].some(k=>k in data))details.updRole=buyer?'hp':'vd';
  if(data.vdApproved===true&&!((+details.vdCny>0||(row.kind==='request'&&+details.quote?.cny>0))&&(+details.vdQty>0||(row.kind==='request'&&+details.quote?.qty>0))))return json({error:'final_missing'},400);
  if(data.hpApproved===true&&!(+details.vdSale>0||(row.kind==='request'&&+details.sale>0)))return json({error:'sale_missing'},400);
  {const ts=details.ts&&typeof details.ts==='object'&&!Array.isArray(details.ts)?details.ts:{};
   for(const [n,ks] of [['shop',['v1Cny','v1Qty']],['hp',['hpCny','hpQty','hpSale']],['hr',['hrCny','hrQty','hrSale']],['vd',['vdCny','vdQty','vdSale']],['hpOk',['hpApproved']],['vdOk',['vdApproved']]]){
    if(!ts[n]&&ks.some(k=>k in data&&(details[k]===true||+details[k]>0)))ts[n]=now;
    if((n==='hpOk'||n==='vdOk')&&data[ks[0]]===null)delete ts[n];
   }
   details.ts=ts}
  details.editedBy=who||undefined;details.editedRole=member.role;details.editedAt=now;
  await db.prepare('UPDATE sourcing_work SET details=?,touched=? WHERE id=?').bind(JSON.stringify(details),now,row.id).run();
  return json({ok:true});
 }
 if(action==='delete'){
  const ownUpload=!buyer&&row.kind==='field'&&details.upBy==='vendor'&&row.company_id===company;
  if(!(buyer||ownUpload)||!['field','offer','request'].includes(row.kind))return json({error:'forbidden'},403);
  try{
   if(buyer)await db.prepare('DELETE FROM sourcing_work WHERE source_id=?').bind(row.id).run();
   else if(await db.prepare('SELECT id FROM sourcing_work WHERE source_id=?').bind(row.id).first())return json({error:'conflict'},409);
   const result=await db.prepare('DELETE FROM sourcing_work WHERE id=?').bind(row.id).run();
   return result.meta.changes?json({ok:true}):json({error:'not_found'},404);
  }catch{return json({error:'conflict'},409)}
 }
 if(action==='card-delete'||action==='card-edit'){
  if(!buyer||row.kind!=='field'||!details.card)return json({error:'forbidden'},403);
  const gk=(r,d)=>[r.company_id||'',(d.vendor||'').toLowerCase(),(d.shop||'').toLowerCase(),(d.booth||'').toLowerCase()].join('|'),key=gk(row,details);
  const edit=action==='card-edit'?{vendor:workText(data.vendor,150),shop:workText(data.shop),booth:workText(data.booth)}:null;
  if(edit&&!(edit.vendor||edit.shop))return json({error:'invalid'},400);
  const all=(await db.prepare("SELECT id,company_id,details FROM sourcing_work WHERE kind='field' AND trip_id=?").bind(trip.id).all()).results??[];
  let n=0;
  for(const r of all){
   const d=JSON.parse(r.details);
   if(!d.card||gk(r,d)!==key)continue;
   if(edit){d.vendor=edit.vendor;d.shop=edit.shop;d.booth=edit.booth}else delete d.card;
   await db.prepare('UPDATE sourcing_work SET details=?,touched=? WHERE id=?').bind(JSON.stringify(d),now,r.id).run();n++;
  }
  return json({ok:true,changed:n});
 }
 if(action==='assign'&&buyer&&row.kind==='field'&&row.status==='captured'){
  const companyId=workText(data.companyId), due=workDue(data.due);
  if(!due||!await db.prepare('SELECT id FROM companies WHERE id=?').bind(companyId).first())return json({error:'company'},400);
  const id=/^[a-f0-9-]{36}$/.test(data.assignmentId??'')?data.assignmentId:crypto.randomUUID();
  const shared={name:details.name,model:details.model,note,qty:workAmount(data.qty,true)};
  const result=await db.prepare("INSERT INTO sourcing_work (id,kind,company_id,author_id,source_id,status,details,history,created,touched,buyer_sent,due,trip_id) VALUES (?,'field',?,?,?,'vendor',?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
   .bind(id,companyId,userId,row.id,JSON.stringify(shared),JSON.stringify([event('assign')]),now,now,now,due,trip.id).run();
  if(result.meta.changes)await ntfyNotify(db,'company:'+companyId,'งานใหม่จาก HomePro / 新任务 / New task from HomePro',(details.name||details.model||'')+' · '+due);
  return result.meta.changes?json({id}):json({error:'conflict'},409);
 }
 if(data.revision!==row.revision||workClosed.includes(row.status))return json({error:'conflict'},409);
 let next=null, quote=null;
 if(!buyer&&row.status==='vendor'){
  if(action==='quote'){
   quote={cny:workAmount(data.cny),qty:workAmount(data.qty,true),moq:workAmount(data.moq,true),lead:workAmount(data.lead,true),validity:workDue(data.validity),model:workText(data.model),note};
   if(!quote.cny||!quote.qty||!quote.moq||(data.validity&&!quote.validity)||!validPhoto(data.photo))return json({error:'invalid'},400);
   quote.hasPhoto=Boolean(data.photo);
   next='buyer';
  }else if(row.kind==='request'&&['accept','question','unavailable'].includes(action)){
   if(action!=='accept'&&!note)return json({error:'invalid'},400);
   if(action==='accept'&&history.some(e=>e.action==='accept'))return json({error:'conflict'},409);
   next=action==='accept'?'vendor':'buyer';
  }
 }
 if(buyer&&row.status==='buyer'){
  if(action==='revise'&&note)next='vendor';
  if(action==='approve'&&(details.quote||row.kind==='offer')&&history.at(-1)?.action!=='unavailable'&&history.at(-1)?.action!=='question')next='approved';
  if(action==='reject'&&row.kind==='offer'&&note)next='rejected';
 }
 if(buyer&&['buyer','vendor'].includes(row.status)&&action==='reject'&&['offer','request'].includes(row.kind))next='rejected';
 if(buyer&&['buyer','vendor'].includes(row.status)&&action==='cancel'&&note)next='cancelled';
 if(!next)return json({error:'invalid'},400);
 const buyerSent=row.buyer_sent??(buyer?now:null), due=workDue(data.due)||row.due;
 if(action==='revise'&&data.due&&!workDue(data.due))return json({error:'invalid'},400);
 if(quote)details.quote=quote;
 const quotePhoto=quote&&data.photo?data.photo:row.quote_photo;
 const result=await db.prepare('UPDATE sourcing_work SET status=?,details=?,quote_photo=?,history=?,touched=?,buyer_sent=?,due=?,revision=revision+1 WHERE id=? AND revision=?')
  .bind(next,JSON.stringify(details),quotePhoto,JSON.stringify([...history,event(action,quote?{quote}:{})]),now,buyerSent,due,row.id,data.revision).run();
 if(result.meta.changes){
  const label=details.name||details.model||'';
  const titles={quote:'Vendor เสนอราคา / 供应商报价 / Vendor quoted',accept:'Vendor รับงาน / 供应商接受 / Vendor accepted',question:'Vendor ถามกลับ / 供应商提问 / Vendor question',unavailable:'Vendor ไม่มีสินค้า / 供应商无货 / Unavailable',revise:'HomePro ขอแก้ไข / 采购方要求修改 / HomePro asked for changes',approve:'HomePro อนุมัติ / 采购方批准 / HomePro approved',reject:'HomePro ปฏิเสธ / 采购方拒绝 / HomePro rejected',cancel:'HomePro ยกเลิก / 采购方取消 / HomePro cancelled'};
  if(titles[action])await ntfyNotify(db,buyer?'company:'+row.company_id:'homepro',titles[action],label+(!buyer&&member.company?' · '+member.company:'')+(note?' — '+note:''));
 }
 return result.meta.changes?json({ok:true}):json({error:'conflict'},409);
}
