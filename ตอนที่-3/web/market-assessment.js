const channelNames=['HomePro','MegaHome','Marketplace'];
const emptyMarket=()=>({channels:{},evidence:[]});
let marketResults=[];
function assessOffer(row, settings){
 const {sale,gp,rate,freight,extra,fees}=settings;
 const pcs=number(row.pcs), volume=number(row.volume), quote=number(row.cny);
 const unitFreight=freight===0?0:row.pcsType==='carton'&&row.volumeType==='cbm'&&pcs>0&&volume>0?freight*volume/pcs:null;
 if(!(sale>0&&rate>0)||gp===''||unitFreight===null)return {ceiling:null,margin:null,verdict:'missing'};
 const ceiling=Math.floor(((sale*(1-(Number(gp)+fees)/100)-extra-unitFreight)/rate+1e-10)*100)/100;
 const margin=quote>0?(sale*(1-fees/100)-quote*rate-extra-unitFreight)/sale*100:null;
 return {ceiling,margin,verdict:ceiling<=0?'notViable':margin===null?'missing':quote<=ceiling?'pass':'negotiate'};
}
function findComparable(rows,index){
 const row=rows[index], normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/[\s-]/g,'');
 const model=normalize(row.model), name=normalize(row.name);
 const matches=rows.filter((other,i)=>i!==index&&(model&&normalize(other.model)===model||name&&normalize(other.name)===name));
 return matches.length;
}
function marketPage(){
 const data=read('ys-market-v2',emptyMarket()), channels=data.channels??{};
 const choices=channelNames.map(name=>{
  const cfg=channels[name]??{};
  return '<div class="detail row"><h3>'+name+'</h3>'+
   input(name+'-sale',t('ราคาขายสุทธิ (฿)','净售价 (฿)','Net selling price (฿)'),cfg.sale??'','number')+
   input(name+'-gp',t('กำไรเป้าหมาย (%)','目标利润率 (%)','Target margin (%)'),cfg.gp??'','number','max="100"')+
   input(name+'-fees',t('ค่าช่องทาง (% ของราคาขาย)','渠道费率 (%)','Channel fees (% of sale)'),cfg.fees??'0','number','required max="100"')+'</div>';
 }).join('');
 const rows=[...saved,...offerItems];
 const resultTable=marketResults.length?'<div class="scroll"><table><thead><tr>'+[
  t('ช่องทาง','渠道','Channel'),t('เพดานซื้อ ¥/ชิ้น','最高采购价 ¥/件','Buy ceiling ¥/unit'),t('กำไรหลังค่าช่องทาง','扣除渠道费后利润率','Margin after fees'),t('ประเมินจากต้นทุน','成本判断','Cost assessment')
 ].map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+marketResults.map(({name,ceiling,margin,verdict})=>'<tr><td>'+name+'</td><td>'+fmt(ceiling===null?null:Math.max(0,ceiling))+'</td><td>'+(margin===null?'—':fmt(margin)+'%')+'</td><td>'+({
  missing:t('ข้อมูลไม่พอ','信息不足','Missing inputs'),
  notViable:t('ต้นทุนอื่นเกินกรอบ','其他成本超出预算','Other costs exceed budget'),
  pass:t('กำไรถึงเป้า · ประเมินตลาดต่อ','达到利润目标，继续核实市场','Meets margin target · validate demand'),
  negotiate:t('ต่อราคาให้ไม่เกินเพดาน','议价至采购上限以内','Negotiate to the buy ceiling')
 })[verdict]+'</td></tr>').join('')+'</tbody></table></div>':'';
 return '<section class="card"><h2>'+t('ประเมินต้นทุนรายช่องทาง','按渠道评估成本','Channel cost assessment')+'</h2>'+
 '<p>'+t('คำนวณจากข้อมูลที่กรอก ค่าขนส่ง 0 หมายถึงยังไม่รวมค่าขนส่ง','按录入数据计算。运费为 0 表示未计入运费。','Calculated from your inputs. Freight of 0 excludes shipping.')+'</p>'+
 (rows.length?'<form id="market-cost"><label>'+t('เลือกรุ่น','选择型号','Select a model')+'<select name="row">'+rows.map((r,i)=>'<option value="'+i+'" '+(r.id===data.rowId?'selected':'')+'>'+esc([r.name,r.model,r.company||r.shop].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label>'+
 '<div class="fields">'+input('rate',t('บาทต่อหยวน','泰铢/人民币','THB/CNY'),data.rate??fx,'number','required min="0.0001"')+
 input('freight',t('ค่าขนส่ง ฿/CBM','运费 ฿/CBM','Freight ฿/CBM'),data.freight??shipping,'number','required')+
 input('extra',t('ค่าอื่น ฿/ชิ้น','其他费用 ฿/件','Other costs ฿/unit'),data.extra??other,'number','required')+'</div>'+
 '<div class="fields">'+choices+'</div><button class="primary">'+t('คำนวณเพดานและกำไร','计算采购上限及利润','Calculate ceilings and margins')+'</button></form>':
 '<p>'+t('เพิ่มสินค้าในคัดสินค้า หรือเปิดข้อเสนอ Vendor เพื่อโหลดรายการก่อน','请先添加商品或打开供应商报价','Add a product or open Vendor offers to load items first.')+'</p>')+
 (data.matches>0?t('พบชื่อหรือรหัสรุ่นตรงกัน '+data.matches+' รายการ กรุณาเทียบสเปก','发现 '+data.matches+' 条相同名称或型号，请核对规格','Found '+data.matches+' matching names or model codes. Verify specifications.'):'')+resultTable+'</section>'+
 '<section class="card"><h2>'+t('หลักฐานตลาดไทย','泰国市场证据','Thai market evidence')+'</h2><p>'+t('ระบุรุ่นและหลักฐานที่ตรวจได้ เช่น ยอดขายที่เผยแพร่หรืออันดับพร้อมช่วงเวลา','记录型号及可核实的销量或排名和对应时间','Record the model and verifiable sales or ranking, including the period.')+'</p><form id="market-evidence"><div class="fields">'+
 input('model',t('สินค้า / รุ่น','商品 / 型号','Product / Model'),'','text','required maxlength="150"')+
 pick('channel',t('ช่องทาง','渠道','Channel'),'HomePro',channelNames.map(v=>[v,v]))+
 input('source',t('ลิงก์แหล่งข้อมูล','来源链接','Source URL'),'','url','required maxlength="500"')+
 input('date',t('วันที่ตรวจสอบ','核查日期','Checked date'),'','date','required')+
 input('note',t('ยอดขาย / อันดับ / ช่วงเวลา','销量 / 排名 / 期间','Sales / Ranking / Period'),'','text','required maxlength="300"')+
 '</div><button>'+t('บันทึกหลักฐาน','保存证据','Save evidence')+'</button></form>'+
 '<section class="card"><h3>'+t('เตรียมคำสั่งให้ ChatGPT ช่วยค้นหรือแปล','准备 ChatGPT 搜索或翻译指令','Prepare a ChatGPT research or translation prompt')+'</h3>'+
 '<p>'+t('ใส่ชื่อรุ่นสำหรับค้นตลาด หรือข้อความที่ต้องการแปล แล้วนำคำสั่งไปใช้ใน ChatGPT','输入要查找的型号或待翻译文字，然后将指令粘贴到 ChatGPT','Enter a product model or the text to translate. Paste the prompt into ChatGPT.')+'</p>'+
 '<textarea id="market-ai-input" rows="3" aria-label="'+t('รุ่นสินค้าหรือข้อความ','商品型号或文字','Product model or text')+'"></textarea><div class="buttons">'+
 '<button data-market-prompt="research">'+t('สร้างคำสั่งค้นตลาด','创建市场搜索指令','Build market research prompt')+'</button>'+
 '<button data-market-prompt="translate">'+t('สร้างคำสั่งแปลจีน–ไทย','创建中泰翻译指令','Build Chinese–Thai translation prompt')+'</button></div>'+
 '<textarea id="market-ai-prompt" rows="6" readonly hidden aria-label="'+t('คำสั่งสำหรับ ChatGPT','ChatGPT 指令','ChatGPT prompt')+'"></textarea></section>'+
 data.evidence.map(row=>'<div class="detail row"><strong>'+esc(row.model)+' · '+esc(row.channel)+'</strong><p>'+esc(row.note)+' · '+esc(row.date)+'</p><a target="_blank" rel="noopener noreferrer" href="'+esc(row.source)+'">'+t('เปิดแหล่งข้อมูล','打开来源','Open source')+'</a></div>').join('')+'</section>';
}
document.addEventListener('submit',event=>{
 if(!['market-cost','market-evidence'].includes(event.target.id))return;
 event.preventDefault();
 if(accountState?.member?.status!=='approved'||accountState.member.role!=='homepro')return;
 const values=Object.fromEntries(new FormData(event.target)), data=read('ys-market-v2',emptyMarket());
 if(event.target.id==='market-evidence'){
  if(!/^https?:\/\//i.test(values.source))return;
  data.evidence.push(values);
 }else{
  const rows=[...saved,...offerItems], index=Number(values.row), row=rows[index];
  if(!row)return;
  const settings={rate:+values.rate,freight:+values.freight,extra:+values.extra};
  Object.assign(data,settings,{rowId:row.id,matches:findComparable(rows,index)});
  data.channels=Object.fromEntries(channelNames.map(name=>[name,{sale:values[name+'-sale'],gp:values[name+'-gp'],fees:+values[name+'-fees']}]));
  marketResults=channelNames.map(name=>({name,...assessOffer(row,{...settings,...data.channels[name]})}));
 }
 if(persist('ys-market-v2',data))render();
});

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-market-prompt]');
 if(!button||page!=='market'||accountState?.member?.role!=='homepro')return;
 const value=by('market-ai-input').value.trim();
 if(!value){message(t('กรอกชื่อรุ่นหรือข้อความก่อน','请先输入型号或文字','Enter a model or text first.'));return}
 const prompt=by('market-ai-prompt');
 prompt.value=button.dataset.marketPrompt==='research'
  ?'ค้นข้อมูลตลาดไทยสำหรับสินค้าหรือรุ่นด้านล่าง แยก HomePro, MegaHome และ Marketplace แสดงรุ่น ราคา ร้าน วันที่ตรวจ และ URL ที่เปิดตรวจได้ ยืนยันว่าขายดีเฉพาะเมื่อมีอันดับหรือยอดขายพร้อมช่วงเวลาที่แหล่งข้อมูลเผยแพร่ ถ้ามีแค่รีวิวให้รายงานว่าเป็นรีวิว แยกรุ่นตรงจากรุ่นใกล้เคียงและระบุหลักฐานที่ยังขาด\n\n'+value
  :'แปลข้อความจัดซื้อด้านล่างระหว่างไทยและจีนตัวย่อ เลือกภาษาปลายทางตรงข้ามกับภาษาต้นฉบับ รักษารหัสรุ่น สกุลเงิน ราคา จำนวน MOQ และเงื่อนไขทุกจุด ถ้าคำใดกำกวมให้ระบุแยกท้ายคำแปล\n\n'+value;
 prompt.hidden=false;prompt.focus();prompt.select();
});
