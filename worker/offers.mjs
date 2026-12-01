function cleanOffer(raw){
 if(!raw||typeof raw!=='object'||typeof raw.id!=='string'||!raw.id||raw.id.length>100)return null;
 const text=key=>typeof raw[key]==='string'?raw[key].trim().slice(0,300):'';
 const number=key=>{
  const value=raw[key];
  return ['string','number'].includes(typeof value)&&String(value).trim()&&Number.isFinite(+value)&&+value>=0?+value:null;
 };
 const row={
  name:text('name'),model:text('model'),shop:text('shop'),booth:text('booth'),
  cny:number('cny'),pcs:number('pcs'),volume:number('volume'),moq:number('moq'),
  pcsType:['carton','record'].includes(raw.pcsType)?raw.pcsType:'',
  volumeType:raw.volumeType==='cbm'?'cbm':''
 };
 return row.name&&row.cny>0?row:null;
}
async function offersAPI({request,url,db,member,userId,json}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const buyer=member.role==='homepro', company=member.company_id;
 if(request.method==='GET'&&url.pathname==='/api/offers'){
  const offset=Number(url.searchParams.get('offset')||0);
  if(!Number.isSafeInteger(offset)||offset<0)return json({error:'invalid'},400);
  const scope=buyer?'':'WHERE o.company_id=?';
  const result=await db.prepare(`SELECT o.id,o.details,o.photo_id,o.sent_at,o.status,c.name AS company
   FROM vendor_offers o JOIN companies c ON c.id=o.company_id ${scope}
   ORDER BY o.sent_at DESC,o.id ASC LIMIT 51 OFFSET ?`).bind(...(buyer?[]:[company]),offset).all();
  return json({items:result.results.slice(0,50).map(({details,...record})=>({...JSON.parse(details),...record})),more:result.results.length>50});
 }
 if(request.method==='GET'&&url.pathname.startsWith('/api/offers/photo/')){
  const id=url.pathname.split('/').at(-1);
  const scope=buyer?'':'AND o.company_id=?';
  const photo=await db.prepare(`SELECT p.jpeg FROM vendor_offers o JOIN offer_photos p ON p.company_id=o.company_id AND p.photo_id=o.photo_id WHERE o.id=? ${scope}`).bind(id,...(buyer?[]:[company])).first();
  return photo?new Response(Uint8Array.from(atob(photo.jpeg),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}}):json({error:'not_found'},404);
 }
 if(request.method!=='POST')return json({error:'not_found'},404);
 if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'forbidden'},403);
 if(Number(request.headers.get('Content-Length'))>8_000_000)return json({error:'too_large'},413);
 const body=await request.text();
 if(body.length>8_000_000)return json({error:'too_large'},413);
 let data;
 try{data=JSON.parse(body)}catch{return json({error:'invalid'},400)}
 if(buyer&&url.pathname==='/api/offers/review'){
  if(typeof data?.id!=='string')return json({error:'invalid'},400);
  const result=await db.prepare("UPDATE vendor_offers SET status='reviewed' WHERE id=?").bind(data.id).run();
  return result.meta.changes?json({ok:true}):json({error:'not_found'},404);
 }
 if(buyer||url.pathname!=='/api/offers')return json({error:'forbidden'},403);
 if(!Array.isArray(data?.items)||data.items.length<1||data.items.length>20)return json({error:'invalid'},400);
 const photos=new Map(), offers=[];
 for(const raw of data.items){
  const details=cleanOffer(raw);
  if(!details)return json({error:'invalid'},400);
  const photoKey=typeof raw.photoKey==='string'?raw.photoKey:'';
  let photoId=null;
  if(photoKey){
   if(!photos.has(photoKey)){
    const image=Object.hasOwn(data.photos??{},photoKey)?data.photos[photoKey]:null;
    if(typeof image!=='string'||image.length>800000||!/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+={0,2}$/i.test(image))return json({error:'photo_invalid'},400);
    photos.set(photoKey,{id:await hash(image),jpeg:image.split(',')[1]});
   }
   photoId=photos.get(photoKey).id;
  }
  offers.push({clientId:raw.id,details,photoId});
 }
 const now=Date.now();
 const result=await db.batch([
  ...[...photos.values()].map(p=>db.prepare('INSERT INTO offer_photos (company_id,photo_id,jpeg) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(company,p.id,p.jpeg)),
  ...offers.map(o=>db.prepare('INSERT INTO vendor_offers (id,company_id,sender_id,client_id,details,photo_id,sent_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(sender_id,client_id) DO NOTHING')
   .bind(crypto.randomUUID(),company,userId,o.clientId,JSON.stringify(o.details),o.photoId,now))
 ]);
 return json({submitted:result.slice(photos.size).reduce((sum,r)=>sum+r.meta.changes,0)});
}
