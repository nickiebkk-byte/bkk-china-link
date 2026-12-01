const commercialChannels=['HomePro','MegaHome','Online','Marketplace'];
const commercialMenu=['ต้นทุนและราคาขาย','成本与售价','Costs and retail prices'];
const dashboardLabel=['Dashboard 360°','仪表板 360°','Dashboard 360°'];
let commercialData={companies:[],costs:[],products:[]}, dashboardData={work:[],delivery:[],sales:[]};
let commercialCompany='', dashboardChannel='', dashboardStatus='',dashboardVendor='',dashboardMonth='';
const marginValue=(sale,cost)=>sale>0&&cost!=null?(sale-cost)/sale*100:null;
const landedValue=(yuan,rate)=>rate&&yuan>0?yuan*rate.fx+rate.fee:null;
const displayBaht=v=>v==null?'—':v>100000?'฿'+(v/1000000).toFixed(2)+' MB':'฿'+fmt(v);
const displayGP=v=>v==null?'—':fmt(v)+'%';
const workEconomics=row=>commercialData.products.find(p=>p.work_id===(row.source_id??row.id));
const workQuote=row=>row.details.quote?.cny??(row.kind==='offer'?row.details.cny:null);
function economics(row){
 const p=workEconomics(row);
 const rate=commercialData.costs.find(c=>c.company_id===(row.company_id??commercialCompany));
 const recorded=landedValue(p?.recorded_cost??(row.kind==='field'&&!row.source_id?row.details.cny:null),rate);
 const offered=landedValue(workQuote(row),rate);
 return {p,recorded,offered};
}
function commercialRow(row){
 if(!workIsBuyer())return '';
 const {p,recorded,offered}=economics(row);
 const linked=row.kind==='field'||Boolean(row.source_id);
 const inputs=commercialChannels.map(ch=>input(ch,ch+' ฿',p?.prices[ch]??'','number'));
 const values=commercialChannels.filter(ch=>p?.prices[ch]>0).map(ch=>'<tr><td>'+ch+'</td><td>'+displayBaht(p.prices[ch])+'</td><td>'+displayGP(marginValue(p.prices[ch],recorded))+'</td><td>'+displayGP(marginValue(p.prices[ch],offered))+'</td></tr>').join('');
 return '<section class="card commercial"><h3>'+t('ต้นทุนและราคาขาย · HomePro','成本与售价 · HomePro','Costs and retail prices · HomePro')+'</h3>'+
 (!row.company_id?pick('commercial-company',t('บริษัทสำหรับประมาณต้นทุน','估算供应商','Company for estimate'),commercialCompany,[['',t('เลือกบริษัท','请选择公司','Choose company')],...commercialData.companies.map(c=>[c.id,c.name])]):'')+
 '<div class="fields"><div>'+t('Landed Cost จากทุนเดินงาน','走访到岸成本','Field landed cost')+'<br><strong>'+displayBaht(recorded)+'</strong></div><div>'+
 t('Landed Cost จากทุนเสนอ','报价到岸成本','Quoted landed cost')+'<br><strong>'+displayBaht(offered)+'</strong></div></div>'+
 (values?'<div class="scroll"><table><thead><tr><th>'+t('ช่องทาง','渠道','Channel')+'</th><th>'+t('ราคาก่อน VAT','税前售价','Price ex. VAT')+'</th><th>GP% · '+t('ทุนที่จด','走访成本','Field')+'</th><th>GP% · '+t('ทุนเสนอ','报价','Quote')+'</th></tr></thead><tbody>'+values+'</tbody></table></div>':'')+
 '<form data-commercial-product="'+esc(row.id)+'"><div class="fields">'+
 (linked?input('recorded_cost',t('ทุนที่จด ¥/ชิ้น','走访成本 ¥/件','Field cost ¥/unit'),p?.recorded_cost??'','number'):'')+inputs.join('')+
 '</div><small>'+t('ราคาขายก่อน VAT · เว้นว่างสำหรับช่องทางที่ไม่ขาย','税前售价 · 不销售渠道请留空','Prices exclude VAT · Leave unused channels blank')+'</small><div><button class="primary">'+t('บันทึกราคา','保存价格','Save prices')+'</button></div></form></section>';
}
function commercialPage(){
 if(!workIsBuyer())return '';
 return '<section class="card"><h2>'+t('เรทและค่าดำเนินการรายบริษัท','汇率与每件费用','Company exchange rates and fees')+'</h2>'+
 commercialData.companies.map(c=>{
  const rate=commercialData.costs.find(r=>r.company_id===c.id);
  return '<form class="card" data-commercial-company="'+esc(c.id)+'"><h3>'+esc(c.name)+'</h3><div class="fields">'+
  input('fx',t('บาทต่อหยวน','泰铢/人民币','THB per CNY'),rate?.fx??'','number','required')+
  input('fee',t('ค่าดำเนินการ บาท/ชิ้น','费用 ฿/件','Operations ฿/unit'),rate?.fee??'','number','required')+
  '</div><button class="primary">'+t('บันทึก','保存','Save')+'</button></form>';
 }).join('')+'</section>';
}
function demoCommercial(){
 const groups=Object.keys(workMenus).map(k=>buildWorkDemo(k,true));
 const companies=groups[0].companies;
 commercialData={companies,costs:companies.map((c,i)=>({company_id:c.id,fx:4.8,fee:12+i})),products:groups.flatMap(g=>g.items).filter(r=>!r.source_id).map(r=>({
  work_id:r.id,recorded_cost:r.kind==='field'?20:null,prices:{HomePro:169,MegaHome:159,Online:169,Marketplace:179}
 }))};
}
async function commercialLoad(){
 if(!workIsBuyer()||isOfflineBuild)return;
 const res=await fetch('/api/commercial',{cache:'no-store'});
 if(!res.ok)throw Error();
 commercialData=await res.json();
}
function dashboardPage(){
 if(!workIsBuyer())return '';
 if(isOfflineBuild)return '<iframe id="offline-dashboard" title="Dashboard 360°" style="width:100%;height:900px;border:0" sandbox="allow-scripts"></iframe>';
 const vendorOptions=[...new Set(dashboardData.work.map(r=>r.company).filter(Boolean))];
 const chosen=dashboardData.work.filter(r=>(!dashboardVendor||r.company===dashboardVendor)&&( !dashboardMonth||new Date(r.created).toISOString().slice(0,7)===dashboardMonth||dashboardData.sales.some(x=>x.work_id===r.id&&x.month===dashboardMonth))&&(!dashboardChannel||workEconomics(r)?.prices[dashboardChannel]>0||dashboardData.sales.some(s=>s.work_id===r.id&&s.channel===dashboardChannel)));
 const visible=chosen.filter(r=>!dashboardStatus||(dashboardStatus==='late'?overdueWork(r,Date.now()):r.status===dashboardStatus));
 const ids=new Set(visible.map(x=>x.id)),sales=dashboardData.sales.filter(r=>ids.has(r.work_id)&&(!dashboardMonth||r.month===dashboardMonth)&&(!dashboardChannel||r.channel===dashboardChannel));
 const active=dashboardData.delivery.filter(r=>ids.has(r.id));
 const values=commercialChannels.map(ch=>sales.filter(r=>r.channel===ch).reduce((n,r)=>n+r.revenue,0)),max=Math.max(1,...values);
 return '<section class="card"><div class="buttons">'+['',...commercialChannels].map(ch=>'<button data-dash-channel="'+ch+'" class="'+(ch===dashboardChannel?'active':'')+'">'+(ch||t('ทุกช่องทาง','全部渠道','All channels'))+'</button>').join('')+'</div>'+
 pick('dash-vendor',t('บริษัท','公司','Company'),dashboardVendor,[['',t('ทั้งหมด','全部','All')],...vendorOptions.map(x=>[x,x])])+
 pick('dash-month',t('เดือน','月份','Month'),dashboardMonth,[['',t('ทุกเดือน','全部月份','All months')],...[...new Set([...dashboardData.work.map(r=>new Date(r.created).toISOString().slice(0,7)),...dashboardData.sales.map(r=>r.month)])].sort().reverse().map(x=>[x,x])])+
 '<div class="fields">'+[['',t('สินค้าที่พบ','商品','Products'),chosen.length],['buyer',t('รออนุมัติ','待审批','Pending approval'),chosen.filter(r=>r.status==='buyer').length],['late',t('เกินกำหนด','逾期','Overdue'),chosen.filter(r=>overdueWork(r,Date.now())).length]].map(([k,l,n])=>'<button data-dash-status="'+k+'" class="'+(dashboardStatus===k?'active':'')+'">'+l+' · '+n+'</button>').join('')+'</div></section>'+
 '<div class="layout"><section class="card"><h2>'+t('ยอดขายรายช่องทาง','渠道销售','Sales by channel')+'</h2>'+commercialChannels.map((ch,i)=>'<p><button data-dash-channel="'+ch+'">'+ch+'</button> <strong>'+displayBaht(values[i])+'</strong><br><progress max="'+max+'" value="'+values[i]+'"></progress></p>').join('')+'</section>'+
 '<section class="card"><h2>'+t('สถานะสั่งซื้อ','订单状态','Order status')+'</h2>'+Object.keys(deliverySteps).filter(k=>active.some(r=>r.stage===k)).map(k=>'<p>'+lifeLabel(k)+' · '+active.filter(r=>r.stage===k).length+'</p>').join('')+'</section></div>'+
 '<section class="card scroll"><table><thead><tr><th>ID</th><th>'+t('สินค้า','商品','Product')+'</th><th>Landed Cost</th><th>'+t('ราคาก่อน VAT','税前售价','Price ex. VAT')+'</th><th>GP%</th></tr></thead><tbody>'+visible.map(r=>{
  const {p,recorded,offered}=economics(r),cost=offered??recorded;
  const channels=(dashboardChannel?[dashboardChannel]:commercialChannels).filter(c=>p?.prices[c]>0);
  return '<tr><td>'+esc(r.reference_number)+'</td><td>'+esc(r.details.name)+'</td><td>'+displayBaht(cost)+'</td><td>'+channels.map(c=>c+' '+displayBaht(p.prices[c])).join('<br>')+'</td><td>'+channels.map(c=>displayGP(marginValue(p.prices[c],cost))).join('<br>')+'</td></tr>';
 }).join('')+'</tbody></table></section>';
}
async function loadCommercialPage(target){
 try{
  if(target==='dashboard'&&!isOfflineBuild){
   const paths=['work?kind=field','work?kind=offer','work?kind=request','delivery','sales'];
   const result=await Promise.all(paths.map(async p=>{
    const res=await fetch('/api/'+p,{cache:'no-store'});if(!res.ok)throw Error();return res.json();
   }));
   dashboardData={work:result.slice(0,3).flatMap(r=>r.items),delivery:result[3].items,sales:result[4].sales};
  }
  await commercialLoad();
  if(page===target)render();
 }catch{if(page===target)message(t('โหลดข้อมูลไม่สำเร็จ','加载失败','Could not load data'))}
}
document.addEventListener('click',event=>{
 const b=event.target.closest('button');if(!b||page!=='dashboard')return;
 if(b.dataset.dashChannel!==undefined){dashboardChannel=b.dataset.dashChannel;render()}
 if(b.dataset.dashStatus!==undefined){dashboardStatus=b.dataset.dashStatus;render()}
});
document.addEventListener('change',event=>{
 if(page==='dashboard'&&event.target.name==='dash-vendor'){dashboardVendor=event.target.value;render()}
 if(page==='dashboard'&&event.target.name==='dash-month'){dashboardMonth=event.target.value;render()}
 if(event.target.name==='commercial-company'){commercialCompany=event.target.value;render()}
});
document.addEventListener('submit',async event=>{
 const form=event.target,id=form.dataset.commercialCompany??form.dataset.commercialProduct;
 if(!id||!workIsBuyer())return;
 event.preventDefault();
 const values=new FormData(form), asNumber=key=>values.get(key)?Number(values.get(key)):null;
 const payload=form.dataset.commercialCompany?{id,type:'company',fx:asNumber('fx'),fee:asNumber('fee')}:
 {id,type:'product',recorded_cost:asNumber('recorded_cost'),prices:Object.fromEntries(commercialChannels.map(ch=>[ch,asNumber(ch)]))};
 const validPrice=v=>v===null||Number.isFinite(v)&&v>0;
 if(payload.type==='company'?!(payload.fx>0&&payload.fee!==null&&payload.fee>=0):!validPrice(payload.recorded_cost)||!Object.values(payload.prices).every(validPrice)){
  message(t('ตรวจสอบตัวเลขก่อนบันทึก','请核对数值','Check the numeric values'));return;
 }
 try{
  if(isOfflineBuild||workDemo){
   if(payload.type==='company')commercialData.costs=[...commercialData.costs.filter(r=>r.company_id!==id),{company_id:id,fx:payload.fx,fee:payload.fee}];
   else{const row=workItems.find(r=>r.id===id);if(!row)return;const work_id=row.source_id??id;
    commercialData.products=[...commercialData.products.filter(r=>r.work_id!==work_id),{work_id,prices:payload.prices,recorded_cost:payload.recorded_cost}]}
  }else{
   const res=await fetch('/api/commercial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   if(!res.ok)throw Error();await commercialLoad();
  }
  render();message(t('บันทึกแล้ว','已保存','Saved'));
 }catch{message(t('บันทึกไม่สำเร็จ','保存失败','Save failed'))}
});
