const lifecycleMenus={delivery:['ติดตามการสั่งซื้อ','订单跟踪','Order tracking'],sales:['ผลขายและสั่งซ้ำ','销售与复购','Sales and reorder']};
const deliverySteps={
 sample_pending:['รอส่งตัวอย่าง','待提交样品','Awaiting sample'],sample_review:['รอตรวจตัวอย่าง','待审核样品','Sample review'],sample_revise:['แก้ตัวอย่าง','修改样品','Revise sample'],
 sample_approved:['ผ่านตัวอย่าง','样品通过','Sample approved'],ordered:['ออกใบสั่งซื้อแล้ว','已下单','Ordered'],production:['กำลังผลิต','生产中','In production'],
 qc_review:['รอตรวจ QC','待审核质检','QC review'],qc_passed:['ผ่าน QC','质检通过','QC passed'],shipped:['ส่งสินค้าแล้ว','已发货','Shipped'],received:['รับสินค้าแล้ว','已收货','Received']
};
const deliveryActions={
 vendor:{sample_pending:['submit_sample'],sample_revise:['submit_sample'],ordered:['production'],production:['qc'],qc_passed:['ship']},
 homepro:{sample_review:['approve_sample','revise_sample'],sample_approved:['order'],qc_review:['pass_qc','redo_qc'],shipped:['receive']}
};
const lifecycleLabels={
 submit_sample:['ส่งผลตรวจตัวอย่าง','提交样品','Submit sample'],approve_sample:['อนุมัติตัวอย่าง','批准样品','Approve sample'],revise_sample:['ขอแก้ตัวอย่าง','要求修改样品','Revise sample'],
 order:['บันทึกใบสั่งซื้อ','记录订单','Record PO'],production:['เริ่มผลิต','开始生产','Start production'],qc:['ส่งผล QC','提交质检结果','Submit QC'],pass_qc:['รับผล QC','通过质检','Pass QC'],
 redo_qc:['ให้แก้ QC','返工质检','Redo QC'],ship:['แจ้งส่งสินค้า','确认发货','Mark shipped'],receive:['ยืนยันรับสินค้า','确认收货','Confirm receipt'],
 review:['ติดตามผล','继续观察','Monitor'],reorder:['สั่งซ้ำ','再次订货','Reorder'],revise:['ปรับรุ่น / ช่องทาง','调整型号 / 渠道','Revise model or channel'],stop:['หยุดขาย','停售','Stop selling']
};
const lifeLabel=key=>t(...(lifecycleLabels[key]??deliverySteps[key]??[key,key,key]));
let lifeData={items:[],sales:[]}, lifeLoad=0,lifeMessage='',lifePending=false;
const lifeDate=ms=>bangkokDate(ms);
async function loadLifecycle(kind){
 const token=++lifeLoad;
 lifePending=true;lifeMessage='';lifeData={items:[],sales:[]};render();
 try{
  const res=await fetch('/api/'+kind,{cache:'no-store'});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(token===lifeLoad)lifeData=data;
 }catch{
  if(token===lifeLoad)lifeMessage=t('โหลดข้อมูลไม่ได้ กรุณาลองใหม่','加载失败，请重试','Could not load data. Try again.');
 }finally{if(token===lifeLoad){lifePending=false;if(page===kind)render()}}
}
function lifePost(kind,data){
 return fetch('/api/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}).then(res=>{if(!res.ok)throw Error(String(res.status));return res.json()});
}
function deliveryPage(){
 const role=accountState.member.role;
 const counts=Object.entries(deliverySteps).map(([key])=>[key,lifeData.items.filter(r=>r.stage===key).length]).filter(([,n])=>n>0);
 return '<section class="card"><div class="fields">'+counts.map(([key,n])=>'<div><strong>'+n+'</strong> · '+lifeLabel(key)+'</div>').join('')+'</div></section>'+
 lifeData.items.map(row=>{
  const actions=deliveryActions[role]?.[row.stage]??[];
  const details=[row.delivery.order,row.delivery.shipment].filter(Boolean).map(e=>'<p>'+lifeLabel(e.action)+' · '+esc(e.reference)+' · '+esc(e.date)+(e.qty?' · '+fmt(e.qty)+' PCS':'')+'</p>').join('');
  const form=actions.length?'<form data-delivery="'+esc(row.id)+'"><div class="fields">'+
   ((actions.includes('ship')||actions.includes('order'))?input('reference',t('เลข PO / เลขติดตาม','订单编号 / 物流单号','PO / tracking number'),'','text','required maxlength="300"')+
   input('date',t('วันที่คาดว่าจะถึง','预计到货日期','Expected arrival date'),'','date','required'):'')+
   (actions.includes('order')?input('qty',t('จำนวนใน PO','订单数量','PO quantity'),'','number','required'):'')+
   input('note',t('ผลตรวจ / สิ่งที่ต้องแก้ / หมายเหตุ','检查结果 / 修改事项 / 备注','Findings / Revision details / Notes'),'','text','maxlength="1000"')+
   input('attachment',t('ลิงก์รายงานหรือรูป (ถ้ามี)','报告或图片链接（可选）','Report or photo link (optional)'),'','url','maxlength="500"')+
   '</div><div class="buttons">'+actions.map(a=>'<button name="action" value="'+a+'">'+lifeLabel(a)+'</button>').join('')+'</div></form>':'';
  return '<details class="card"><summary><strong>'+esc([row.reference_number,row.product.name,row.company].filter(Boolean).join(' · '))+'</strong> · '+lifeLabel(row.stage)+'</summary>'+
   details+form+(row.history.length?'<ol>'+row.history.map(e=>'<li>'+lifeDate(e.at)+' · '+lifeLabel(e.action)+(e.note?' · '+esc(e.note):'')+
   (e.attachment?' · <a target="_blank" rel="noopener noreferrer" href="'+esc(e.attachment)+'">'+t('เปิดเอกสาร','查看附件','View attachment')+'</a>':'')+'</li>').join('')+'</ol>':'')+'</details>';
 }).join('');
}
const salesFields=['units','returns','revenue','cost','stock'];
const salesChannels=['HomePro','MegaHome','Marketplace'];
const salesDecisions=['review','reorder','revise','stop'];
const salesLabels=()=>[t('ขาย (ชิ้น)','销量（件）','Units sold'),t('คืน (ชิ้น)','退货（件）','Returns'),t('ยอดขายสุทธิ ฿','净销售额 ฿','Net revenue ฿'),t('ต้นทุนขาย ฿','销售成本 ฿','Cost of sales ฿'),t('สต็อกปลายเดือน','月末存货','Closing stock')];
const salesGp=(revenue,cost)=>revenue>0?(revenue-cost)/revenue*100:null;
const salesName=row=>[row.reference_number,row.product.name,row.company].filter(Boolean).join(' · ');
function salesPage(){
 const labels=salesLabels();
 const total=lifeData.sales.reduce((a,r)=>({revenue:a.revenue+r.revenue,cost:a.cost+r.cost,units:a.units+r.units,returns:a.returns+r.returns}),{revenue:0,cost:0,units:0,returns:0});
 const nameById=new Map(lifeData.items.map(r=>[r.id,salesName(r)]));
 const table=lifeData.sales.length?'<section class="card scroll"><table><thead><tr>'+[
  t('สินค้า','商品','Product'),t('เดือน','月份','Month'),t('ช่องทาง','渠道','Channel'),...labels,'GP%',t('การตัดสินใจ','决策','Decision')
 ].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+lifeData.sales.map(r=>'<tr><td>'+esc(nameById.get(r.work_id))+'</td><td>'+esc(r.month)+'</td><td>'+esc(r.channel)+'</td>'+
  salesFields.map(k=>'<td>'+fmt(r[k])+'</td>').join('')+'<td>'+fmt(salesGp(r.revenue,r.cost))+'</td><td>'+lifeLabel(r.decision)+(r.note?'<br><small>'+esc(r.note)+'</small>':'')+'</td></tr>').join('')+'</tbody></table></section>':'';
 return '<section class="card"><div class="fields">'+[fmt(total.revenue),fmt(salesGp(total.revenue,total.cost))+' %',fmt(total.units),fmt(total.returns)].map((v,i)=>'<div><strong>'+v+'</strong><br>'+[labels[2],'GP%',labels[0],labels[1]][i]+'</div>').join('')+'</div></section>'+
 (lifeData.items.length?'<section class="card"><h2>'+t('บันทึกผลขายรายเดือน','录入月度销售','Record monthly results')+'</h2><form id="sales-record"><div class="fields">'+
 pick('id',t('สินค้าที่รับแล้ว','已收货商品','Received product'),'',lifeData.items.map(r=>[r.id,salesName(r)]))+
 input('month',t('เดือนขาย','销售月份','Sales month'),lifeDate(Date.now()).slice(0,7),'month','required')+
 pick('channel',t('ช่องทาง','渠道','Channel'),'HomePro',salesChannels.map(c=>[c,c]))+'</div><div class="fields">'+
 salesFields.map((k,i)=>input(k,labels[i],'','number','required')).join('')+'</div><div class="fields">'+
 pick('decision',t('การตัดสินใจ','决策','Decision'),'review',salesDecisions.map(k=>[k,lifeLabel(k)]))+
 input('note',t('หมายเหตุ','备注','Notes'),'','text','maxlength="1000"')+'</div><button class="primary">'+t('บันทึกผลขาย','保存销售','Save results')+'</button></form>'+
 '<details><summary>'+t('นำเข้าจาก CSV','导入 CSV','Import CSV')+'</summary><p><code>ID,month,channel,units,returns,revenue,cost,stock,decision,note</code></p><p><code>month: YYYY-MM · decision: review / reorder / revise / stop</code></p><input id="life-csv" type="file" accept=".csv,text/csv" aria-label="CSV"></details></section>':'')+table;
}
function lifecyclePage(){
 return '<section class="card"><button data-life-refresh>'+t('รีเฟรช','刷新','Refresh')+'</button><p role="status">'+esc(lifePending?t('กำลังโหลด…','加载中…','Loading…'):lifeMessage)+'</p></section>'+
 (!lifePending?(lifeData.items.length?(page==='delivery'?deliveryPage():salesPage()):'<p>'+ (page==='delivery'?t('งานที่อนุมัติแล้วจะแสดงที่นี่','已批准的任务将在此显示','Approved work appears here.'):t('บันทึกผลขายได้เมื่อยืนยันรับสินค้า','收货后可记录销售','Confirm receipt before recording sales.'))+'</p>'):'');
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-life-refresh]')&&Object.hasOwn(lifecycleMenus,page))void loadLifecycle(page);
});
document.addEventListener('submit',async event=>{
 const form=event.target, kind=form.id==='sales-record'?'sales':form.dataset.delivery?'delivery':null;
 if(!kind||page!==kind||event.defaultPrevented)return;
 event.preventDefault();
 const button=event.submitter, sub=Object.fromEntries(new FormData(form));
 if(kind==='sales')for(const key of salesFields)sub[key]=Number(sub[key]);
 else{
  const row=lifeData.items.find(r=>r.id===form.dataset.delivery);
  if(!row)return;
  Object.assign(sub,{id:row.id,revision:row.revision,action:button?.value,qty:sub.qty?Number(sub.qty):null});
 }
 if(button)button.disabled=true;
 try{
  await lifePost(kind,sub);
  if(page===kind){await loadLifecycle(kind);message(t('บันทึกแล้ว','已保存','Saved.'))}
 }catch{message(t('บันทึกไม่ได้ กรุณาตรวจข้อมูลและสถานะล่าสุด','保存失败，请核对数据及状态','Could not save. Check the inputs and latest status.'))}
 finally{if(button)button.disabled=false}
});
function parseSalesCsv(text){
 const result=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){field+='"';i++}
   else if(c==='"')quoted=false;
   else field+=c;
  }else if(c==='"'&&!field)quoted=true;
  else if(c===','){row.push(field);field=''}
  else if(c==='\n'){
   row.push(field.replace(/\r$/,''));result.push(row);row=[];field='';
  }else field+=c;
 }
 if(quoted)throw Error();
 if(field||row.length){row.push(field.replace(/\r$/,''));result.push(row)}
 return result.filter(r=>r.some(v=>v.trim()));
}
document.addEventListener('change',async event=>{
 const field=event.target;
 if(field.id!=='life-csv'||!field.files?.[0]||page!=='sales')return;
 field.disabled=true;
 try{
  const [headers,...rows]=parseSalesCsv((await field.files[0].text()).replace(/^\uFEFF/,''));
  const expected=['ID','month','channel',...salesFields,'decision','note'];
  if(!headers||expected.some((v,i)=>headers[i]?.trim()!==v)||!rows.length)throw Error();
  if(!confirm(t('นำเข้า '+rows.length+' แถว? ข้อมูลสินค้า เดือน และช่องทางเดิมจะถูกอัปเดต','导入 '+rows.length+' 行？相同商品、月份及渠道将更新。','Import '+rows.length+' rows? Existing product, month and channel entries will be updated.')))return;
  const ids=new Map(lifeData.items.map(r=>[r.reference_number,r.id]));
  const failed=[];
  for(const [i,cells] of rows.entries()){
   const row=Object.fromEntries(expected.map((key,j)=>[key,cells[j]?.trim()??'']));
   if(!ids.has(row.ID)||salesFields.some(k=>row[k]==='')){failed.push(i+2);continue}
   for(const key of salesFields)row[key]=Number(row[key]);
   try{await lifePost('sales',{...row,id:ids.get(row.ID)})}catch{failed.push(i+2)}
  }
  if(page==='sales'){await loadLifecycle('sales');message(t('นำเข้าสำเร็จ '+(rows.length-failed.length)+' รายการ','已导入 '+(rows.length-failed.length)+' 条','Imported '+(rows.length-failed.length)+' rows')+(failed.length?' · '+t('แถวที่ไม่สำเร็จ','失败行','Failed rows')+' '+failed.join(', '):''))}
 }catch{message(t('อ่านไฟล์ไม่ได้ กรุณาตรวจหัวคอลัมน์ CSV','无法读取，请检查 CSV 表头','Could not read the CSV. Check the header.'))}
 finally{field.disabled=false;field.value=''}
});
