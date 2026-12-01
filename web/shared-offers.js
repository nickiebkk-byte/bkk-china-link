let offerItems=[], offerOffset=0, offerMore=false, offerLoading=false, offerNotice='', offerRequest=0;
const reviewLabel=status=>status==='reviewed'?t('ตรวจแล้ว','已审核','Reviewed'):t('ส่งแล้ว รอตรวจ','已发送，待审核','Sent, awaiting review');
function sharedOffers(){
 const homepro=accountState.member.role==='homepro';
 const rows=offerItems.map(row=>'<tr><td><strong>'+esc(row.name)+'</strong><br><small>'+esc([row.model,row.shop,row.booth].filter(Boolean).join(' · '))+'</small></td>'+
  '<td>'+esc(row.company)+'</td><td>'+fmt(number(row.cny))+'</td><td>'+fmt(number(row.moq))+'</td>'+
  '<td>'+esc(new Date(row.sent_at).toLocaleDateString(language==='zh'?'zh-CN':language==='en'?'en-GB':'th-TH',{timeZone:'Asia/Bangkok'}))+'</td>'+
  '<td><span class="pill '+(row.status==='reviewed'?'ok':'')+'">'+reviewLabel(row.status)+'</span></td><td><div class="buttons">'+
  (row.photo_id?'<button data-offer-photo="'+esc(row.id)+'">'+t('เปิดรูป','查看照片','View photo')+'</button>':'')+
  (homepro&&row.status!=='reviewed'?'<button data-offer-review="'+esc(row.id)+'">'+t('ตรวจแล้ว','标记已审核','Mark reviewed')+'</button>':'')+
  '</div></td></tr>').join('');
 return '<section class="card"><div class="buttons"><button data-offer-offset="0">'+t('รีเฟรช','刷新','Refresh')+'</button>'+
  (offerOffset?'<button data-offer-offset="'+(offerOffset-50)+'">'+t('ก่อนหน้า','上一页','Previous')+'</button>':'')+
  (offerMore?'<button data-offer-offset="'+(offerOffset+50)+'">'+t('ถัดไป','下一页','Next')+'</button>':'')+
  '</div>'+(rows?'<div style="margin-top:12px"><h3>'+t('ส่งออกรายการหน้านี้','导出当前页','Export this page')+'</h3><div class="buttons">'+
   [['png','PNG'],['pdf','PDF'],['xlsx','Excel'],['pptx','PowerPoint']].map(([format,label])=>'<button data-report="'+format+'">'+label+'</button>').join('')+'</div></div>':'')+
  '<p role="status">'+esc(offerLoading?t('กำลังโหลด…','正在加载…','Loading…'):offerNotice)+'</p>'+
  (rows?'<div class="scroll"><table><thead><tr>'+[t('สินค้า','商品','Product'),t('บริษัท Vendor','供应商公司','Vendor company'),'¥/pc','MOQ',t('วันที่ส่ง','提交日期','Date sent'),t('สถานะ','状态','Status'),t('ดู / ตรวจ','查看 / 审核','View / review')].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>':
   '<p>'+t('ยังไม่มีข้อเสนอในหน้านี้','此页暂无报价','No offers on this page.')+'</p>')+
  '<dialog id="offer-photo"><form method="dialog"><button>'+t('ปิด','关闭','Close')+'</button></form><img style="display:block;max-width:80vw;max-height:72vh;margin-top:8px" alt="'+t('รูปประกอบข้อเสนอ','报价照片','Offer photo')+'"></dialog></section>';
}
async function loadOffers(offset=0){
 const token=++offerRequest;
 offerLoading=true;offerNotice='';
 if(page==='offers')render();
 try{
  const response=await fetch('/api/offers?offset='+offset,{cache:'no-store'});
  if(!response.ok)throw Error();
  const result=await response.json();
  if(token!==offerRequest)return;
  offerItems=result.items;offerMore=result.more;offerOffset=offset;
 }catch{
  if(token!==offerRequest)return;
  offerItems=[];offerMore=false;offerOffset=0;
  offerNotice=t('โหลดข้อเสนอไม่ได้ กรุณาลองใหม่','无法加载报价，请重试','Could not load offers. Try again.');
 }finally{
  if(token===offerRequest){offerLoading=false;if(page==='offers')render()}
 }
}
async function postOffer(path,data){
 const response=await fetch('/api/offers'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await response.json();
 if(!response.ok)throw Error(result.error);
 return result;
}
async function submitSelectedOffers(button){
 const items=selectedOffers(matchingOffers());
 if(!items.length)return;
 if(items.length>20){message(t('เลือกไม่เกิน 20 รายการต่อครั้ง','每次最多选择 20 件商品','Select up to 20 items per submission.'));return}
 if(!confirm(t('ส่ง '+items.length+' รายการพร้อมรูปที่แนบให้ทีม HomePro หรือไม่?','向 HomePro 提交 '+items.length+' 件商品及所附照片？','Send '+items.length+' offers and their attached photos to HomePro?')))return;
 const attachments=Object.fromEntries(items.filter(row=>row.photoKey&&photos[row.photoKey]).map(row=>[row.photoKey,photos[row.photoKey]]));
 const payload=items.map(row=>({...row,photoKey:Object.hasOwn(attachments,row.photoKey)?row.photoKey:''}));
 button.disabled=true;
 try{
  const result=await postOffer('',{items:payload,photos:attachments});
  message(result.submitted?t('ส่งข้อเสนอใหม่ '+result.submitted+' รายการแล้ว','已提交 '+result.submitted+' 条新报价','Sent '+result.submitted+' new offers.'):
   t('รายการเหล่านี้เคยส่งแล้ว','这些报价已提交','These offers were already submitted.'));
 }catch(error){
  message(error.message==='photo_invalid'||error.message==='too_large'?t('รูปใหญ่เกินไปหรือไม่ใช่ JPEG ลองส่งทีละน้อยหรือเพิ่มรูปใหม่','照片过大或非 JPEG 格式，请减少条数或替换照片','The photos are too large or not JPEG. Try fewer items or replace the photo.'):
   t('ส่งข้อเสนอไม่ได้ กรุณาลองใหม่','无法提交报价，请重试','Could not send offers. Try again.'));
 }finally{button.disabled=false}
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('button');
 if(!button||accountOpen||accountState?.member?.status!=='approved')return;
 if(button.hasAttribute('data-submit-offers')&&accountState.member.role==='vendor'){
  await submitSelectedOffers(button);
 }else if(button.dataset.offerOffset!=null){
  await loadOffers(Number(button.dataset.offerOffset));
 }else if(button.dataset.offerPhoto){
  const dialog=by('offer-photo');
  dialog.querySelector('img').src='/api/offers/photo/'+encodeURIComponent(button.dataset.offerPhoto);
  dialog.showModal();
 }else if(button.dataset.offerReview){
  button.disabled=true;
  try{await postOffer('/review',{id:button.dataset.offerReview});await loadOffers(offerOffset)}
  catch{button.disabled=false;offerNotice=t('บันทึกสถานะไม่ได้','无法保存审核状态','Could not save review status.');render()}
 }
});
