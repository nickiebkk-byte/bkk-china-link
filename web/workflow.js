const workMenus={
 field:['เดินงานจีน','中国走访','China fieldwork'],
 offer:['ข้อเสนอจาก Vendor','供应商报价','Vendor offers'],
 request:['ขอให้ Vendor หาสินค้า','委托找货','Sourcing requests']
};
let workDemo=false;
const selectedWork=new Set(), demoWorkChanges=new Map();
let workBatchBusy=false;
let workItems=[], workCompanies=[], workFilter='all', workCompanyFilter='', workBusy=false, workError='', workLoadId=0;
const workIsBuyer=()=>accountState.member.role==='homepro';
const workActionNames={
 capture:['บันทึกภาพ','记录商品','Captured'],assign:['Buyer ส่งงาน','采购员派单','Buyer assigned'],send:['Buyer ส่งโจทย์','采购员发出需求','Buyer sent request'],
 quote:['ส่งราคา','提交报价','Quote sent'],revise:['Revise · ขอแก้ไข','要求修改','Revise'],approve:['Approve · อนุมัติ','批准','Approve'],
 reject:['Reject · ไม่รับข้อเสนอ','拒绝','Reject'],cancel:['Cancel · ปิดงาน','取消','Cancel'],accept:['รับงาน','接受任务','Accept'],
 question:['ขอข้อมูลเพิ่ม','请求补充信息','Request details'],unavailable:['หาไม่พบ','未找到','Unavailable']
};
const workLabel=action=>t(...workActionNames[action]);
const workStatus=status=>({
 captured:t('บันทึกแล้ว','已记录','Captured'),vendor:t('รอ Vendor','待供应商','Waiting for vendor'),buyer:t('รอ HomePro','待 HomePro','Waiting for HomePro'),
 approved:t('อนุมัติแล้ว','已批准','Approved'),rejected:t('ไม่รับข้อเสนอ','已拒绝','Rejected'),cancelled:t('ปิดงานแล้ว','已取消','Cancelled')
})[status];
const finishedWork=status=>['approved','rejected','cancelled'].includes(status);
const bangkokDate=ms=>new Date(ms+7*3600000).toISOString().slice(0,10);
const elapsedWorkDays=(start,end)=>Math.max(0,(Date.parse(bangkokDate(end))-Date.parse(bangkokDate(start)))/86400000);
const overdueWork=(row,now)=>Boolean(row.due&&!finishedWork(row.status)&&row.due<bangkokDate(now));
function companyField(){
 return pick('companyId',t('บริษัท Vendor','供应商公司','Vendor company'),'',[
  ['',t('เลือกบริษัท','选择公司','Choose company')],...workCompanies.map(c=>[c.id,c.name])
 ]);
}
const workPhoto=required=>'<label>'+t('รูปสินค้า / รูปอ้างอิง','商品图片 / 参考图片','Product / reference photo')+
 '<input name="photo" type="file" accept="image/*" '+(required?'required':'')+'></label>';
function workCreate(kind){
 const buyer=workIsBuyer();
 if(kind==='offer'&&buyer||kind==='request'&&!buyer)return '';
 return '<section class="card"><h2>'+t('เพิ่มรายการ','新增记录','Add item')+'</h2>'+
 '<form data-work-create="'+kind+'">'+(kind==='request'?companyField():'')+
 '<div class="fields">'+input('name',t('ชื่อสินค้า','商品名称','Product name'),'','text','required maxlength="300"')+
 input('model',t('รหัสรุ่น','型号','Model'),'','text','maxlength="300"')+workPhoto(true)+'</div>'+
 (kind==='field'?'<div class="fields">'+input('shop',t('ชื่อร้าน','店铺','Shop'))+input('booth',t('เลขบูธ','摊位','Booth'))+'</div>':
 '<div class="fields">'+input('qty',t('จำนวน (ชิ้น)','数量（件）','Quantity (units)'),'','number','required min="1" step="1"')+
 input('cny',kind==='request'?t('ทุนเป้าหมาย ¥/ชิ้น','目标价 ¥/件','Target ¥/unit'):t('ทุนเสนอ ¥/ชิ้น','报价 ¥/件','Quoted ¥/unit'),'','number','required min="0.01"')+
 (kind==='request'?input('due',t('ครบกำหนด','截止日期','Due date'),'','date','required')+input('trial',t('จำนวนล็อตทดลอง','试单数量','Trial quantity'),'','number','min="1" step="1"'):input('moq','MOQ','','number','min="1" step="1"'))+'</div>')+
 input('note',kind==='request'?t('สเปกที่ต้องมี','必需规格','Required specs'):kind==='offer'?t('จุดขาย / เงื่อนไข','卖点 / 条件','Selling points / Terms'):t('โน้ต','备注','Note'),'','text','maxlength="1000"')+
 (kind==='request'?input('flexible',t('สเปกที่ยืดหยุ่นได้','可调整规格','Flexible specs')):'')+
 '<button class="primary">'+(kind==='field'?workLabel('capture'):kind==='offer'?workLabel('quote'):workLabel('send'))+'</button></form></section>';
}
function workForms(row){
 if(workDemo)return '';
 const buyer=workIsBuyer();
 if(row.status==='captured'&&buyer)return '<form data-work-id="'+esc(row.id)+'">'+companyField()+'<div class="fields">'+
 input('due',t('ครบกำหนด','截止日期','Due date'),'','date','required')+
 input('qty',t('จำนวนที่ต้องการ','所需数量','Requested quantity'),'','number','min="1" step="1"')+'</div>'+
 input('note',t('ข้อความถึง Vendor','给供应商的备注','Brief for vendor'))+'<button name="action" value="assign" class="primary">'+workLabel('assign')+'</button></form>';
 if(!buyer&&row.status==='vendor'){
  const q=row.details.quote??(row.kind==='offer'?row.details:{});
  return '<form data-work-id="'+esc(row.id)+'"><div class="fields">'+
   input('cny',t('ทุนเสนอ ¥/ชิ้น','报价 ¥/件','Quoted ¥/unit'),q.cny??'','number','required min="0.01"')+
   input('qty',t('จำนวนตามราคานี้','该报价对应数量','Quantity at this price'),q.qty??'','number','required min="1" step="1"')+
   input('moq','MOQ',q.moq??'','number','required min="1" step="1"')+
   input('lead',t('ระยะผลิต (วัน)','生产周期（天）','Lead time (days)'),q.lead??'','number','min="1" step="1"')+
   input('validity',t('ราคามีผลถึง','报价有效期','Quote valid until'),q.validity??'','date')+
   input('model',t('รุ่นที่เสนอ / รุ่นทดแทน','报价型号 / 替代型号','Quoted / substitute model'),q.model??'')+workPhoto(false)+'</div>'+
   input('note',t('รายละเอียด / เหตุผล','详情 / 原因','Details / Reason'),'','text','maxlength="1000"')+
   '<div class="buttons"><button name="action" value="quote" class="primary">'+workLabel('quote')+'</button>'+
   (row.kind==='request'?['accept','question','unavailable'].filter(a=>a!=='accept'||!row.history.some(e=>e.action==='accept')).map(a=>'<button name="action" value="'+a+'" formnovalidate>'+workLabel(a)+'</button>').join(''):'')+'</div></form>';
 }
 if(buyer&&['buyer','vendor'].includes(row.status)){
  const actions=['approve','revise','cancel',...(row.kind==='offer'?['reject']:[])].filter(action=>canDecideWork(row,action));
  return actions.length?'<form data-work-id="'+esc(row.id)+'">'+input('note',t('สิ่งที่ต้องแก้ / เหตุผล','修改事项 / 原因','Revision details / Reason'),'','text','maxlength="1000"')+
   (actions.includes('revise')?input('due',t('กำหนดใหม่เมื่อขอแก้ (ถ้ามี)','修改后新截止日期（可选）','New revision due date (optional)'),'','date'):'')+
   '<div class="buttons">'+actions.map(a=>'<button name="action" value="'+a+'">'+workLabel(a)+'</button>').join('')+'</div></form>':'';
 }
 return '';
}
function workDetail(row,now){
 const d=row.details,q=d.quote??(row.kind==='offer'?d:{}), end=finishedWork(row.status)?row.touched:now;
 const age=elapsedWorkDays(row.buyer_sent??row.created,end);
 const wait=elapsedWorkDays(row.touched,end);
 const fullHistory=row.history.map(e=>'<li>'+esc(bangkokDate(e.at))+' · '+esc(workLabel(e.action))+(e.note?' · '+esc(e.note):'')+
  (e.quote?' · ¥'+fmt(e.quote.cny)+' · '+fmt(e.quote.qty)+' PCS · MOQ '+fmt(e.quote.moq):'')+'</li>').join('');
 const children=workIsBuyer()?workItems.filter(r=>r.source_id===row.id):[];
 const compare=children.length?'<div class="scroll"><table><thead><tr><th>'+t('บริษัท','公司','Company')+'</th><th>¥/pc</th><th>PCS</th><th>MOQ</th><th>'+t('สถานะ','状态','Status')+'</th></tr></thead><tbody>'+
  children.map(c=>'<tr><td>'+esc(c.company)+'</td><td>'+fmt(c.details.quote?.cny)+'</td><td>'+fmt(c.details.quote?.qty)+'</td><td>'+fmt(c.details.quote?.moq)+'</td><td>'+workStatus(c.status)+'</td></tr>').join('')+'</tbody></table></div>':'';
 return '<article class="card"><h3>'+esc(d.name)+' <small>'+esc(d.model)+'</small></h3><p>'+esc(row.company??'HomePro')+' · <span class="pill">'+workStatus(row.status)+'</span>'+
  (overdueWork(row,now)?' · '+t('เกินกำหนด','已逾期','Overdue'):'')+'</p>'+
  '<p>'+ (row.buyer_sent?t('จาก Buyer','采购员发出后','Since Buyer sent'):row.kind==='offer'?t('จาก Vendor','供应商发出后','Since vendor sent'):t('จากวันบันทึก','自记录日起','Since capture'))+
  ' '+age+' '+t('วัน','天','days')+(!finishedWork(row.status)&&row.status!=='captured'?' · '+t('รอฝ่ายปัจจุบัน','当前等待','Current wait')+' '+wait+' '+t('วัน','天','days'):'')+
  (row.due?' · '+t('ครบกำหนด','截止','Due')+' '+esc(row.due):'')+'</p>'+
  (row.has_photo?'<a class="button" target="_blank" rel="noopener" href="/api/work/photo?id='+encodeURIComponent(row.id)+'">'+t('เปิดรูป','查看图片','View photo')+'</a>':'')+
  (row.has_quote_photo?'<a class="button" target="_blank" rel="noopener" href="/api/work/photo?type=quote&id='+encodeURIComponent(row.id)+'">'+t('เปิดรูปที่ Vendor เสนอ','查看报价图片','View quote photo')+'</a>':'')+
  '<p>'+esc([d.shop,d.booth,d.note,d.flexible].filter(Boolean).join(' · '))+'</p>'+
  (row.kind==='field'&&d.qty?'<p>'+t('จำนวนที่ต้องการ','所需数量','Requested quantity')+' '+fmt(d.qty)+' PCS</p>':'')+
  (row.kind==='request'?'<p>'+t('ทุนเป้าหมาย','目标成本','Target cost')+' ¥'+fmt(d.cny)+' · '+fmt(d.qty)+' PCS'+(d.trial?' · '+t('ล็อตทดลอง','试单','Trial')+' '+fmt(d.trial):'')+(q.cny?' · Δ ¥'+fmt(q.cny-d.cny):'')+'</p>':'')+
  (q.cny?'<p><strong>¥'+fmt(q.cny)+'</strong> · '+fmt(q.qty)+' PCS · MOQ '+fmt(q.moq)+(q.model?' · '+esc(q.model):'')+(q.lead?' · '+fmt(q.lead)+' '+t('วันผลิต','生产天数','lead days'):'')+(q.validity?' · '+esc(q.validity):'')+'</p>':'')+
  compare+(fullHistory?'<details><summary>'+t('ประวัติงาน','任务历史','History')+'</summary><ol>'+fullHistory+'</ol></details>':'')+workForms(row)+'</article>';
}
const workCompanyRows=()=>workItems.filter(r=>!workCompanyFilter||r.company_id===workCompanyFilter);
function canDecideWork(row,action){
 if(action==='cancel')return ['buyer','vendor'].includes(row.status);
 if(row.status!=='buyer')return false;
 if(action==='approve')return Boolean(row.details.quote||row.kind==='offer')&&!['unavailable','question'].includes(row.history.at(-1)?.action);
 return action==='revise'||(action==='reject'&&row.kind==='offer');
}
const canSelectWork=row=>canDecideWork(row,'cancel');
function visibleWorkRows(now=Date.now()){
 const status=workIsBuyer()?'buyer':'vendor';
 return workCompanyRows().filter(r=>workFilter==='all'||(workFilter==='mine'?(r.status===status||(workIsBuyer()&&r.status==='captured')):overdueWork(r,now)));
}
function workBatchForm(rows){
 const selected=rows.filter(row=>selectedWork.has(row.id));
 if(!workIsBuyer()||!rows.some(canSelectWork))return '';
 const ids=selected.length;
 return '<form data-work-batch class="work-batch"><div class="fields">'+
 input('note',t('เหตุผล / สิ่งที่ต้องแก้ (สำหรับ Cancel และ Revise)','原因 / 修改事项（取消或修改）','Reason / Revision details (Cancel and Revise)'),'','text','maxlength="1000"')+
 input('due',t('กำหนดใหม่เมื่อ Revise (ถ้ามี)','修改后新截止日期（可选）','New revision deadline (optional)'),'','date')+'</div>'+
 '<div class="buttons"><strong>'+t('เลือก '+ids+' รายการ','已选择 '+ids+' 项',ids+' selected')+'</strong>'+['approve','cancel','revise'].map(a=>
 '<button name="action" value="'+a+'" '+(!ids||workBatchBusy||!selected.every(r=>canDecideWork(r,a))?'disabled':'')+'>'+workLabel(a)+'</button>').join('')+'</div></form>';
}
function workflowItemList(rows,now){
 if(!rows.length)return '<section class="card"><p>'+t('ไม่มีรายการในตัวกรองนี้','此筛选条件下没有记录','No items match this filter.')+'</p></section>';
 const headers=['ID',t('รุ่นสินค้า','商品型号','Product model'),t('บริษัท','公司','Company'),t('ทุนเสนอ ¥/ชิ้น','报价 ¥/件','Quote ¥/unit'),t('สถานะ','状态','Status')];
 const selectable=workIsBuyer();
 const list=rows.map(row=>{
  const d=row.details, q=d.quote??(row.kind==='offer'?d:{});
  const status=overdueWork(row,now)?t('เกินกำหนด','已逾期','Overdue'):workStatus(row.status);
  return '<div class="work-list-entry">'+(selectable?'<input class="work-select" type="checkbox" data-work-select="'+esc(row.id)+'" aria-label="'+esc(row.reference_number??d.name)+'" '+(selectedWork.has(row.id)?'checked ':'')+(!canSelectWork(row)||workBatchBusy?'disabled':'')+'>':'')+
   '<details class="work-model"><summary class="work-list-line">'+
   '<span class="work-reference">'+esc(row.reference_number??'—')+'</span>'+
   '<span class="work-model-name" title="'+esc([d.name,d.model].filter(Boolean).join(' · '))+'">'+esc(d.name)+(d.model?' <small>· '+esc(d.model)+'</small>':'')+'</span>'+
   '<span class="work-model-company" title="'+esc(row.company??'HomePro')+'">'+esc(row.company??'HomePro')+'</span>'+
   '<span class="work-model-price">'+(q.cny?'¥'+fmt(q.cny):'—')+'</span>'+
   '<span class="work-model-status">'+esc(status)+'</span><span class="work-model-arrow" aria-hidden="true">›</span></summary>'+
   '<div class="work-model-details">'+workDetail(row,now)+'</div></details></div>';
 }).join('');
 const available=rows.filter(canSelectWork);
 return workBatchForm(rows)+'<div class="work-list '+(selectable?'work-list-selectable':'')+'"><div class="work-list-entry work-list-header">'+
  (selectable?'<input class="work-select" type="checkbox" data-work-select-all aria-label="'+t('เลือกทุกรายการที่ทำได้ในหน้านี้','选择当前页可操作的全部记录','Select all actionable rows on this page')+'" '+(available.length&&available.every(r=>selectedWork.has(r.id))?'checked ':'')+(!available.length||workBatchBusy?'disabled':'')+'>':'')+
  '<div class="work-list-line work-list-head" aria-hidden="true">'+headers.map(h=>'<span>'+h+'</span>').join('')+'<span></span></div></div>'+list+'</div>';
}
function workflowPage(){
 const now=Date.now(), myStatus=workIsBuyer()?'buyer':'vendor';
 const companyRows=workCompanyRows();
 const counters={all:companyRows.length,mine:companyRows.filter(r=>r.status===myStatus||(workIsBuyer()&&r.status==='captured')).length,late:companyRows.filter(r=>overdueWork(r,now)).length};
 const rows=visibleWorkRows(now);
 const labels={all:t('ทั้งหมด','全部','All'),mine:t('รอฉัน','待我处理','Waiting for me'),late:t('เกินกำหนด','已逾期','Overdue')};
 return (workDemo?'<section class="card" style="border-left:4px solid #c47720"><h2>'+t('ชุดข้อมูลตัวอย่าง · DEMO','示例数据 · DEMO','Sample data · DEMO')+'</h2><p>'+
 t('ใช้ดูสถานะ ตัวกรอง ประวัติ ทดลองเปลี่ยนสถานะหลายรายการ และส่งออกได้ บริษัท ราคา และรายการทั้งหมดเป็นข้อมูลสมมติ','可查看状态、筛选、历史、批量操作和导出。公司、价格和商品均为虚构。','Explore statuses, filters, history, bulk actions and exports. All companies, prices and products are fictional.')+'</p></section>':'')+
 '<section class="card">'+(page==='field'?'<img class="field-mascot" src="/artwork/mascot.webp" alt="">':'')+(workIsBuyer()&&workCompanies.length?'<div style="max-width:330px">'+
 pick('workCompany',t('กรองตามบริษัท','按公司筛选','Filter by company'),workCompanyFilter,[['',t('ทุกบริษัท','所有公司','All companies')],...workCompanies.map(c=>[c.id,c.name])])+'</div>':'')+'<div class="buttons">'+Object.keys(labels).map(k=>'<button class="'+(k===workFilter?'active':'')+'" data-work-filter="'+k+'">'+labels[k]+' · '+counters[k]+'</button>').join('')+
 '<button data-work-demo>'+ (workDemo?t('กลับไปงานจริง','返回真实任务','Back to live work'):t('ดูชุดข้อมูลตัวอย่าง','查看示例数据','View sample data'))+'</button>'+
 (!workDemo?'<button data-work-refresh>'+t('รีเฟรช','刷新','Refresh')+'</button>':'')+
 (page==='field'&&!workDemo?'<button data-page="scan">'+t('สแกนหลายรุ่น / ร่างในเครื่อง','批量扫描 / 本地草稿','Batch scan / Local drafts')+'</button>':'')+'</div>'+
 '<p role="status">'+esc(workBusy?t('กำลังโหลด…','加载中…','Loading…'):workError)+'</p>'+
 (rows.length?'<div class="buttons">'+[['png','PNG'],['pdf','PDF'],['xlsx','Excel'],['pptx','PowerPoint']].map(([k,l])=>'<button data-work-export="'+k+'">'+l+'</button>').join('')+'</div>':'')+'</section>'+
 (!workBusy?(workDemo?'':workCreate(page))+workflowItemList(rows,now):'');
}
async function fetchWork(kind){
 const token=++workLoadId;
 if(workDemo){
  const data=buildWorkDemo(kind,workIsBuyer());
  workItems=data.items.map(r=>demoWorkChanges.has(r.id)?{...r,...demoWorkChanges.get(r.id)}:r);workCompanies=data.companies;workBusy=false;workError='';render();return;
 }
 workBusy=true;workError='';workItems=[];workCompanies=[];render();
 try{
  const res=await fetch('/api/work?kind='+kind,{cache:'no-store'});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(token===workLoadId){workItems=data.items;workCompanies=data.companies}
 }catch{
  if(token===workLoadId)workError=t('โหลดรายการไม่ได้ กรุณารีเฟรช','无法加载，请刷新','Could not load items. Refresh to try again.');
 }finally{
  if(token===workLoadId){workBusy=false;if(page===kind)render()}
 }
}
async function postWork(path,body){
 const res=await fetch('/api/work'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(error.error||'unknown')}
 return res.json();
}
function workErrorLabel(error){
 return ({
  conflict:t('รายการนี้ถูกบันทึกแล้วหรือมีการเปลี่ยนแปลง กรุณารีเฟรช','已保存或状态已变更，请刷新','Already saved or changed. Refresh to see the latest status.'),
  company:t('กรุณาเลือกบริษัทและระบุวันครบกำหนด','请选择公司及截止日期','Choose a company and set a deadline.'),
  invalid:t('ตรวจข้อมูล ราคา จำนวน รูป หรือเหตุผลก่อนส่ง','请核对价格、数量、图片或原因后重试','Check the price, quantity, photo or reason and try again.')
 })[error.message]??t('ทำรายการไม่สำเร็จ กรุณาลองใหม่','操作失败，请重试','Could not complete this action. Try again.');
}
async function saveWorkForm(event){
 const form=event.target,button=event.submitter;
 const kind=form.dataset.workCreate, row=workItems.find(r=>r.id===form.dataset.workId);
 const action=button?.value;
 if(!kind&&!row)return;
 event.preventDefault();
 const values=Object.fromEntries(new FormData(form)),file=values.photo;
 for(const key of ['qty','cny','moq','trial','lead'])if(key in values)values[key]=values[key]?Number(values[key]):null;
 delete values.photo;
 if(button)button.disabled=true;
 try{
  if(file instanceof File&&file.size){
   const src=URL.createObjectURL(file);
   try{values.photo=await photoData(src)}finally{URL.revokeObjectURL(src)}
  }
  if(kind){
   form.dataset.workToken??=uid();
   await postWork('',{...values,id:form.dataset.workToken,kind});
  }else{
   if(action==='assign')form.dataset.workToken??=uid();
   await postWork('/action',{...values,id:row.id,revision:row.revision,action,assignmentId:form.dataset.workToken});
  }
  await fetchWork(page);
  message(t('บันทึกแล้ว','已保存','Saved.'));
 }catch(error){message(workErrorLabel(error))}
 finally{if(button)button.disabled=false}
}
document.addEventListener('submit',event=>{
 if(!workDemo&&accountState?.member?.status==='approved'&&!accountOpen&&Object.hasOwn(workMenus,page))void saveWorkForm(event);
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('button');
 if(!button||accountOpen||accountState?.member?.status!=='approved')return;
 if(button.hasAttribute('data-work-upload')){
  const rows=selectedOffers(matchingOffers()).filter(r=>photos[r.photoKey]);
  if(!rows.length){message(t('ยังไม่มีรายการพร้อมรูป','没有带图片的商品','No items with photos.'));return}
  button.disabled=true;
  let uploaded=0, failed=0;
  try{
   for(const row of rows){
    try{
     await postWork('',{id:row.id,kind:'field',name:row.name,model:row.model,shop:row.shop,booth:row.booth,photo:photos[row.photoKey]});
     uploaded++;
    }catch(error){if(error.message!=='conflict')failed++}
   }
   message(t('บันทึกขึ้นระบบ '+uploaded+' รายการ · ไม่สำเร็จ '+failed+' รายการ','已上传 '+uploaded+' 条 · 失败 '+failed+' 条','Uploaded '+uploaded+' items · '+failed+' failed.'));
  }finally{button.disabled=false}
  return;
 }
 if(!Object.hasOwn(workMenus,page))return;
 if(button.hasAttribute('data-work-demo')){
  workDemo=!workDemo;selectedWork.clear();demoWorkChanges.clear();workFilter='all';workCompanyFilter='';await fetchWork(page);return;
 }
 if(button.dataset.workFilter){selectedWork.clear();workFilter=button.dataset.workFilter;render()}
 if(button.hasAttribute('data-work-refresh')){selectedWork.clear();await fetchWork(page)}
 if(button.dataset.workExport){
  const myStatus=workIsBuyer()?'buyer':'vendor';
  const rows=workCompanyRows().filter(r=>workFilter==='all'||(workFilter==='mine'?(r.status===myStatus||(workIsBuyer()&&r.status==='captured')):overdueWork(r,Date.now())));
  const data=rows.map(r=>{
   const q=r.details.quote??(r.kind==='offer'?r.details:{});
   return {reference: r.reference_number,name:(workDemo?'DEMO · ':'')+r.details.name,model:q.model||r.details.model,shop:[r.company,workStatus(r.status)].filter(Boolean).join(' · '),booth:r.details.booth,cny:q.cny,pcs:q.qty,moq:q.moq};
  });
  button.disabled=true;
  try{await exportProductList(button.dataset.workExport,data,workDemo?'china-demo-product-list':undefined)}catch{message(t('ส่งออกไม่สำเร็จ','导出失败','Export failed.'))}
  finally{button.disabled=false}
 }
});

document.addEventListener('change',event=>{
 if(event.target.name==='workCompany'&&Object.hasOwn(workMenus,page)){
  selectedWork.clear();workCompanyFilter=event.target.value;render();
 }
});

async function loadMarketWork(){
 const scope=accountState.scope;
 try{
  const responses=await Promise.all(Object.keys(workMenus).map(kind=>fetch('/api/work?kind='+kind,{cache:'no-store'})));
  const data=await Promise.all(responses.map(async r=>r.ok?(await r.json()).items:[]));
  if(scope!==accountState?.scope||accountState?.member?.status!=='approved')return;
  offerItems=data.flat().filter(row=>row.details.quote||row.kind==='offer').map(row=>{
   const d=row.details,q=d.quote??d;
   return {...d,...q,id:row.id,name:d.name,company:row.company,pcs:q.pcs};
  });
 }catch{if(scope===accountState?.scope)offerItems=[]}
 if(page==='market'&&scope===accountState?.scope)render();
}

document.addEventListener('change',event=>{
 const box=event.target;
 if(!Object.hasOwn(workMenus,page)||accountState?.member?.role!=='homepro'||workBatchBusy)return;
 if(box.hasAttribute('data-work-select-all')){
  for(const row of visibleWorkRows().filter(canSelectWork)){
   if(box.checked)selectedWork.add(row.id);else selectedWork.delete(row.id);
  }
 }else if(box.dataset.workSelect){
  if(box.checked)selectedWork.add(box.dataset.workSelect);else selectedWork.delete(box.dataset.workSelect);
 }else return;
 render();
});
document.addEventListener('submit',async event=>{
 if(!event.target.hasAttribute('data-work-batch'))return;
 event.preventDefault();
 if(workBatchBusy||accountState?.member?.status!=='approved'||accountState.member.role!=='homepro')return;
 const action=event.submitter?.value,values=Object.fromEntries(new FormData(event.target));
 const selected=visibleWorkRows().filter(r=>selectedWork.has(r.id));
 if(!['approve','cancel','revise'].includes(action)||!selected.length||!selected.every(r=>canDecideWork(r,action)))return;
 const note=values.note?.trim(), due=action==='revise'?values.due:undefined;
 if(action!=='approve'&&!note){message(t('กรุณาระบุเหตุผลหรือสิ่งที่ต้องแก้','请填写原因或修改事项','Enter a reason or revision details.'));return}
 if(!confirm(workLabel(action)+' · '+selected.length+' '+t('รายการ','项','items')+'?'))return;
 const kind=page,scope=accountState.scope,demo=workDemo;
 const failed=[];
 workBatchBusy=true;render();
 try{
  for(const row of selected){
   if(scope!==accountState?.scope||accountState?.member?.status!=='approved'){failed.push(row);continue}
   try{
    if(demo){
     const now=Date.now(),status={approve:'approved',cancel:'cancelled',revise:'vendor'}[action];
     demoWorkChanges.set(row.id,{status,touched:now,buyer_sent:row.buyer_sent??now,due:due||row.due,history:[...row.history,{action,note,at:now,role:'homepro'}]});
    }else await postWork('/action',{id:row.id,revision:row.revision,action,note,due});
   }catch{failed.push(row)}
  }
 }finally{
  workBatchBusy=false;
  if(page===kind&&scope===accountState?.scope&&demo===workDemo){
   selectedWork.clear();await fetchWork(kind);
   message(t('สำเร็จ '+(selected.length-failed.length)+' จาก '+selected.length+' รายการ','已完成 '+(selected.length-failed.length)+' / '+selected.length+' 项',(selected.length-failed.length)+' of '+selected.length+' updated')+
   (failed.length?' · '+t('ไม่สำเร็จ','失败','Failed')+': '+failed.map(r=>r.reference_number??r.id).join(', '):''));
  }
 }
});
