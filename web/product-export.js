const reportEncoder = new TextEncoder();
const reportBytes = value => typeof value === 'string' ? reportEncoder.encode(value) : value;
const xml = value => String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
const crcTable = Uint32Array.from({length:256}, (_, index) => {
 let value = index;
 for(let bit=0;bit<8;bit++) value = value & 1 ? 0xedb88320 ^ (value>>>1) : value>>>1;
 return value;
});
function zipReport(entries, type){
 const files=[], directory=[];
 let offset=0, directoryLength=0;
 const header=(size, signature)=>{
  const view = new DataView(new ArrayBuffer(size));
  view.setUint32(0,signature,true);
  return view;
 };
 for(const [path,value] of entries){
  const name=reportBytes(path), bytes=reportBytes(value);
  let crc=0xffffffff;
  for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8);
  crc ^= 0xffffffff;
  const local=header(30,0x04034b50), central=header(46,0x02014b50);
  for(const [view,start] of [[local,4],[central,6]]){
   view.setUint16(start,20,true);
   view.setUint16(start+8,33,true);
   view.setUint32(start+10,crc,true);
   view.setUint32(start+14,bytes.length,true);
   view.setUint32(start+18,bytes.length,true);
   view.setUint16(start+22,name.length,true);
  }
  central.setUint16(4,20,true);
  central.setUint32(42,offset,true);
  files.push(local.buffer,name,bytes);
  directory.push(central.buffer,name);
  offset+=30+name.length+bytes.length;
  directoryLength+=46+name.length;
 }
 const end=header(22,0x06054b50);
 end.setUint16(8,entries.length,true);
 end.setUint16(10,entries.length,true);
 end.setUint32(12,directoryLength,true);
 end.setUint32(16,offset,true);
 return new Blob([...files,...directory,end.buffer],{type});
}
const relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const declarations='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const rels=items=>declarations+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([id,type,target])=>`<Relationship Id="${id}" Type="${relNS}/${type}" Target="${target}"/>`).join('')+'</Relationships>';
const types=(defaults,overrides)=>declarations+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+defaults.map(([ext,type])=>`<Default Extension="${ext}" ContentType="${type}"/>`).join('')+overrides.map(([path,type])=>`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('')+'</Types>';
function excelReport(rows){
 const sheetRows=rows.map((row,index)=>'<row r="'+(index+1)+'">'+row.map((value,col)=>{
  if(value===null||value==='')return '';
  const ref=String.fromCharCode(65+col)+(index+1);
  return Number.isFinite(value)?`<c r="${ref}"><v>${value}</v></c>`:`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
 }).join('')+'</row>').join('');
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 return zipReport([
  ['[Content_Types].xml',types([], [['xl/workbook.xml','spreadsheetml.sheet.main'],['xl/worksheets/sheet1.xml','spreadsheetml.worksheet']])],
  ['_rels/.rels',rels([['rId1','officeDocument','xl/workbook.xml']])],
  ['xl/workbook.xml',declarations+`<workbook xmlns="${ns}" xmlns:r="${relNS}"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels',rels([['rId1','worksheet','worksheets/sheet1.xml']])],
  ['xl/worksheets/sheet1.xml',declarations+`<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="4" width="24" customWidth="1"/><col min="5" max="${rows[0].length}" width="21" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${String.fromCharCode(64+rows[0].length)}${rows.length}"/></worksheet>`]
 ],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
const reportPresentationParts=__POWERPOINT_LAYOUT__;
function powerpointReport(images){
 const p='http://schemas.openxmlformats.org/presentationml/2006/main',a='http://schemas.openxmlformats.org/drawingml/2006/main';
 const width=12192000,height=6858000;
 const names=images.map((_,i)=>`ppt/slides/slide${i+1}.xml`);
 const master='ppt/slideMasters/slideMaster1.xml';
 const layout='ppt/slideLayouts/slideLayout1.xml';
 const theme='ppt/theme/theme1.xml';
 const entries=[
  ['[Content_Types].xml',types([['png','image/png']],[['ppt/presentation.xml','presentationml.presentation.main'],[master,'presentationml.slideMaster'],[layout,'presentationml.slideLayout'],[theme,'theme'],...names.map(path=>[path,'presentationml.slide'])])],
  ...Object.entries(reportPresentationParts),
  ['ppt/slideMasters/_rels/slideMaster1.xml.rels',rels([['rId1','slideLayout','../slideLayouts/slideLayout1.xml'],['rId2','theme','../theme/theme1.xml']])],
  ['ppt/slideLayouts/_rels/slideLayout1.xml.rels',rels([['rId1','slideMaster','../slideMasters/slideMaster1.xml']])],
  ['_rels/.rels',rels([['rId1','officeDocument','ppt/presentation.xml']])],
  ['ppt/presentation.xml',declarations+`<p:presentation xmlns:p="${p}" xmlns:r="${relNS}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:sldIdLst>${names.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${width}" cy="${height}" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
  ['ppt/_rels/presentation.xml.rels',rels([['rIdMaster','slideMaster',master.slice(4)],...names.map((path,i)=>['rId'+(i+1),'slide',path.slice(4)])])]
 ];
 images.forEach((bytes,i)=>{
  const id=i+1, media=`report${id}.png`;
  entries.push(
   [names[i],declarations+`<p:sld xmlns:p="${p}" xmlns:a="${a}" xmlns:r="${relNS}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:pic><p:nvPicPr><p:cNvPr id="2" name="Product list"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`],
   [`ppt/slides/_rels/slide${id}.xml.rels`,rels([['rId1','image','../media/'+media],['rId2','slideLayout','../slideLayouts/slideLayout1.xml']])],
   ['ppt/media/'+media,bytes]
  );
 });
 return zipReport(entries,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}
function pdfReport(images){
 const chunks=[], offsets=[0];
 let length=0;
 function push(...parts){for(const part of parts){const bytes=reportBytes(part);chunks.push(bytes);length+=bytes.length}}
 function object(id,...parts){offsets[id]=length;push(id+' 0 obj\n',...parts,'\nendobj\n')}
 push('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_,i)=>(3+i*3)+' 0 R').join(' ')}] >>`);
 images.forEach((bytes,i)=>{
  const page=3+i*3, drawing='q\n 841.89 0 0 473.56 0 60.86 cm\n /Image Do\n Q\n';
  object(page,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Image ${page+2} 0 R >> >> /Contents ${page+1} 0 R >>`);
  object(page+1,`<< /Length ${drawing.length} >>\nstream\n`,drawing,'endstream');
  object(page+2,`<< /Type /XObject /Subtype /Image /Width 1600 /Height 900 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,bytes,'\nendstream');
 });
 const xref=length;
 push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`,...offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n'),`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
 return new Blob(chunks,{type:'application/pdf'});
}
function reportLabels(){
 return [
  t('สินค้า','商品','Product'),t('รหัสรุ่น','型号','Model code'),t('ร้าน / ซัพพลายเออร์','供应商','Supplier'),t('เลขบูธ','摊位','Booth'),
  t('ทุน (¥/ชิ้น)','采购价 (¥/件)','Cost (¥/unit)'),t('จำนวนที่จด (PCS)','记录数量 (PCS)','Recorded qty (PCS)'),
  t('ประเภท PCS','数量类型','PCS type'),t('ปริมาตรที่จด','记录体积','Recorded volume'),t('หน่วยปริมาตร','体积单位','Volume unit'),'MOQ',
  t('ต้นทุนถึงไทย (฿/ชิ้น)','到岸成本 (฿/件)','Landed (฿/unit)'),t('เงินลงทุน (฿)','采购金额 (฿)','Order cost (฿)'),'GP %'
 ];
}
function exportRows(rows){
 return rows.map(r=>{
  const [landed,investment,gp]=costs(r,fx,shipping,other,retail);
  return [r.name,r.model,r.shop,r.booth,number(r.cny),number(r.pcs),
   r.pcsType==='carton'?t('ชิ้นต่อลัง','件/箱','Per carton'):r.pcsType==='record'?t('จำนวนที่จด','记录数量','Recorded qty'):'',
   number(r.volume),r.volumeType==='cbm'?t('CBM ต่อลัง','CBM/箱','CBM/carton'):'',
   number(r.moq),landed,investment,gp===null?null:Math.round(gp*100)/100];
 });
}
function drawReport(rows,page,total){
 const canvas=document.createElement('canvas');
 canvas.width=1600;canvas.height=900;
 const ctx=canvas.getContext('2d');
 const navy='#112044', muted='#52617a';
 function text(value,x,y,size,color,maxWidth,weight=400){
  ctx.font=weight+' '+size+'px Prompt, Arial, sans-serif';ctx.fillStyle=color;
  let str=String(value??'');
  if(ctx.measureText(str).width>maxWidth){
   const glyphs=Array.from(str);
   while(glyphs.length&&ctx.measureText(glyphs.join('')+'…').width>maxWidth)glyphs.pop();
   str=glyphs.join('')+'…';
  }
  ctx.fillText(str,x,y);
 }
 ctx.fillStyle='#fff';ctx.fillRect(0,0,1600,900);
 ctx.fillStyle='#b83c00';ctx.fillRect(0,0,1600,12);
 text('CHINA SOURCING',55,64,23,'#9a380e',1450,700);
 text(t('รายการสินค้า','商品清单','Product list'),55,124,52,navy,1450,700);
 const notes=[
  t('บาท/หยวน','泰铢/人民币','฿/¥')+' '+fmt(fx),
  t('ขนส่ง ฿/CBM','运费 ฿/CBM','Freight ฿/CBM')+' '+fmt(shipping),
  t('ค่าอื่น ฿/ชิ้น','其他费用 ฿/件','Other ฿/unit')+' '+fmt(other),
  t('ราคาขายสุทธิ ฿','净售价 ฿','Net sale ฿')+' '+(retail>0?fmt(retail):'—')
 ].join('   ·   ');
 text(notes,55,167,20,muted,1490);
 const labels=reportLabels();
 const columns=[[0,65,420],[4,505,136],[5,651,152],[9,813,105],[10,928,208],[11,1146,201],[12,1357,175]];
 ctx.fillStyle=navy;ctx.fillRect(55,201,1490,58);
 columns.forEach(([i,x,w])=>text(labels[i],x,238,20,'#fff',w,600));
 rows.forEach((row,i)=>{
  const y=259+i*72;
  ctx.fillStyle=i%2?'#f2f5fa':'#fff';ctx.fillRect(55,y,1490,72);
  text(row[0],65,y+30,24,navy,420,600);
  text([row[13],row[1],row[2],row[3]].filter(Boolean).join(' · '),65,y+56,18,muted,420);
  const cells={4:fmt(row[4]),5:fmt(row[5])+(row[6]&&row[5]!==null?' · '+row[6]:''),9:fmt(row[9]),10:fmt(row[10]),11:fmt(row[11]),12:fmt(row[12])};
  columns.slice(1).forEach(([key,x,w])=>text(cells[key],x,y+42,key===5?17:23,navy,w,500));
 });
 text(page+' / '+total,55,871,19,muted,450);
 return canvas;
}
function canvasReportBytes(canvas,type){
 return new Promise((resolve,reject)=>canvas.toBlob(async blob=>{
  try{if(!blob)throw Error('Canvas export failed');resolve(new Uint8Array(await blob.arrayBuffer()))}catch(error){reject(error)}
 },type,.9));
}
function downloadReport(blob,name){
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60_000);
}
async function exportProductList(format,rows,stem='china-product-list'){
 const includeId=rows.some(row=>row.reference);
 const data=exportRows(rows).map((row,i)=>includeId?[...row,rows[i].reference??null]:row);
 if(format==='xlsx'){downloadReport(excelReport([includeId?[...reportLabels(),'ID']:reportLabels(),...data]),stem+'.xlsx');return}
 if(document.fonts){
  await Promise.race([Promise.all([400,500,600,700].map(weight=>document.fonts.load(weight+' 22px Prompt','รายการสินค้า'))),
   new Promise(resolve=>setTimeout(resolve,2000))]).catch(()=>{});
 }
 const png=format!=='pdf', mime=png?'image/png':'image/jpeg', count=Math.ceil(data.length/8),images=[];
 for(let i=0;i<count;i++){
  const canvas=drawReport(data.slice(i*8,(i+1)*8),i+1,count);
  images.push(await canvasReportBytes(canvas,mime));
  canvas.width=0;canvas.height=0;
 }
 if(format==='pdf')downloadReport(pdfReport(images),stem+'.pdf');
 if(format==='pptx')downloadReport(powerpointReport(images),stem+'.pptx');
 if(format==='png'){
  if(images.length===1)downloadReport(new Blob(images,{type:mime}),stem+'.png');
  else downloadReport(zipReport(images.map((image,i)=>[stem+'-'+(i+1)+'.png',image]),'application/zip'),stem+'-png.zip');
 }
}
