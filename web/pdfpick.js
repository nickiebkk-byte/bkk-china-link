// In-app viewer for a stored catalog PDF: browse pages, mark the area of a model, collect the picks and send them to a vendor as requests.
(()=>{
let lib=null,S=null;
const pdfjs=async()=>lib||(lib=await import('/vendor/pdf.min.mjs').then(m=>{m.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';return m}));
const $=sel=>document.querySelector('#pdf-pick '+sel);
const vendorsNow=()=>{const cur=(()=>{try{return localStorage.getItem('china-trip')||''}catch{return ''}})();const list=window.__vds||[];
 if(/^vd-/.test(cur)){const v=list.find(x=>x.id===cur);return {fixed:true,list:[v||{id:cur,name:''}],cur}}
 let tgt='';try{tgt=localStorage.getItem('china-target-vd')||''}catch{}
 return {fixed:false,list,cur:tgt}};
function ui(){
 let el=document.getElementById('pdf-pick');
 if(!el){el=document.createElement('div');el.id='pdf-pick';document.body.appendChild(el);document.body.style.overflow='hidden'}
 return el;
}
function close(){document.getElementById('pdf-pick')?.remove();document.body.style.overflow='';S=null}
function shell(){
 const el=ui();
 el.innerHTML='<div class="pp-head"><b class="pp-title"></b><button type="button" data-pp="close" aria-label="Close">✕</button></div>'+
 '<div class="pp-bar"><div class="pp-nav"><button type="button" data-pp="prev"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span><input class="pp-no" type="number" min="1" value="1" inputmode="numeric"> / <span class="pp-total">–</span></span><button type="button" data-pp="next"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button><button type="button" data-pp="zout"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M8 11h6M16.5 16.5L21 21"/></svg></button><span class="pp-zoom">100%</span><button type="button" data-pp="zin"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M8 11h6M11 8v6M16.5 16.5L21 21"/></svg></button></div><div class="pp-steps"><button type="button" data-pp="crop" class="pp-croptog pp-tile"><i class="pp-num">1</i><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8l11 9M8.5 16l11-9"/></svg><b>'+t('ลากกรอบ','框选','Crop')+'</b><small>'+t('วาดกรอบรอบรุ่น','框住型号','Draw a box')+'</small></button><button type="button" data-pp="add" class="primary pp-tile"><i class="pp-num">2</i><img class="pp-ic" alt="" src="/login-assets/nav10-field.webp?v=10"><b>'+t('เพิ่มรุ่น','添加型号','Add')+'</b><small>'+t('ใส่ในรายการที่เลือก','加入已选','Put in picks')+'</small></button><button type="button" data-pp="send" class="pp-send pp-tile"><i class="pp-num">3</i><img class="pp-ic" alt="" src="/login-assets/nav10-request.webp?v=10"><b>SAVE (<span class="pp-n">0</span>)</b><small>'+t('บันทึกรุ่นที่เลือกทั้งหมด','保存全部已选','Save all picks')+'</small></button></div></div>'+
 '<div class="pp-sub"><div class="pp-hint"></div><div class="pp-tray"></div></div>'+
 '<div class="pp-scroll"><div class="pp-wrap"><canvas class="pp-canvas"></canvas><div class="pp-sel" hidden></div></div></div>';
 el.querySelector('.pp-title').textContent=S.name;
}
async function draw(){
 if(!S)return;
 const page=await S.doc.getPage(S.page);
 const box=$('.pp-scroll'),base=page.getViewport({scale:1}),fit=Math.max(200,box.clientWidth-8)/base.width;
 S.fit=fit;const vp=page.getViewport({scale:fit*S.zoom}),dpr=Math.min(2,window.devicePixelRatio||1);
 const cv=$('.pp-canvas');cv.width=Math.round(vp.width*dpr);cv.height=Math.round(vp.height*dpr);cv.style.width=vp.width+'px';cv.style.height=vp.height+'px';
 const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
 S.render?.cancel?.();S.render=page.render({canvasContext:ctx,viewport:page.getViewport({scale:fit*S.zoom*dpr})});
 try{await S.render.promise}catch{}
 $('.pp-no').value=S.page;$('.pp-zoom').textContent=Math.round(S.zoom*100)+'%';$('.pp-total').textContent=S.doc.numPages;clearSel();
}
function clearSel(){S.rect=null;const s=$('.pp-sel');if(s)s.hidden=true;hint()}
function hint(){$('.pp-hint').textContent=S.rect?t('✔ มีกรอบแล้ว — กด ② เพิ่มรุ่น','已框选 — 点 ② 添加','Area set — tap ② Add'):t('① ลากกรอบรอบรุ่น (ข้าม = ใช้ทั้งหน้า) → ② เพิ่มรุ่น → ③ SAVE เก็บเข้า CATALOG','① 框选型号（跳过=整页）→ ② 添加 → ③ SAVE 存入 CATALOG','① Crop the model (skip = whole page) → ② Add → ③ SAVE to CATALOG')}
function tray(){
 $('.pp-n').textContent=S.picks.length;
 $('.pp-tray').innerHTML=S.picks.map((p,i)=>'<span class="pp-chip"><img alt="" src="'+p.photo+'"><i>'+esc(p.name)+(p.model?' · '+esc(p.model):'')+(p.cny?' · ¥'+esc(p.cny):'')+'</i><button type="button" data-pp-del="'+i+'" aria-label="Remove">✕</button></span>').join('');
}
function cropPhoto(){
 const cv=$('.pp-canvas');let x=0,y=0,w=cv.width,h=cv.height;
 if(S.rect){const k=cv.width/cv.clientWidth;x=S.rect.x*k;y=S.rect.y*k;w=S.rect.w*k;h=S.rect.h*k}
 const k=Math.min(1,1200/Math.max(w,h)),o=document.createElement('canvas');o.width=Math.max(1,Math.round(w*k));o.height=Math.max(1,Math.round(h*k));
 o.getContext('2d').drawImage(cv,x,y,w,h,0,0,o.width,o.height);
 let q=.82,d=o.toDataURL('image/jpeg',q);while(d.length>1300000&&q>.4){q-=.12;d=o.toDataURL('image/jpeg',q)}
 return d;
}
function ask(html,ok){
 const m=document.createElement('div');m.className='pp-modal';m.innerHTML='<form class="pp-form">'+html+'<div class="pp-fb"><button type="button" data-pp-x>'+t('ยกเลิก','取消','Cancel')+'</button><button class="primary">'+t('ตกลง','确定','OK')+'</button></div></form>';
 document.getElementById('pdf-pick').appendChild(m);
 m.querySelector('[data-pp-x]').onclick=()=>m.remove();
 m.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));if(await ok(f)!==false)m.remove()};
 m.querySelector('input,select')?.focus();
}
function addPick(){
 ask('<label>'+t('ชื่อสินค้า *','商品名称 *','Product name *')+'<input name="name" required maxlength="300"></label><label>'+t('รุ่น','型号','Model')+'<input name="model" maxlength="300"></label><label>'+t('จำนวนที่ต้องการ (ชิ้น)','数量（件）','Quantity (pcs)')+'<input name="qty" type="number" min="1" inputmode="numeric"></label>'+(workIsBuyer()?'':'<label>FOB ¥<input name="cny" type="number" min="0.01" step="any" inputmode="decimal"></label>'),f=>{
  if(!String(f.name||'').trim())return false;
  S.picks.push({name:f.name.trim(),model:(f.model||'').trim(),qty:Math.round(Number(f.qty))||null,cny:Number(f.cny)>0?Number(f.cny):null,photo:cropPhoto(),page:S.page});tray();clearSel();
 });
}
async function sendPicks(){
 if(!S.picks.length){message(t('ยังไม่ได้เลือกรุ่น กด “เพิ่มรุ่นที่เลือก” ก่อน','还没有选择型号','No models picked yet'));return}
 if(!workIsBuyer()){
  if(!confirm(t('เก็บ '+S.picks.length+' รุ่นเข้า CATALOG ของคุณ ? จากนั้นเลือกแล้วกด “ส่งเสนอ Offer” ได้','将 '+S.picks.length+' 个型号存入您的 CATALOG？之后可选择并发送报价','Save '+S.picks.length+' models to your CATALOG? You can then select them and send as offers.')))return;
  const btn=$('[data-pp=send]');btn.disabled=true;let ok=0,bad=0,why='';const left=[];
  (async()=>{
   for(const p of [...S.picks]){
    try{await postWork('',{id:crypto.randomUUID(),kind:'field',name:p.name,model:p.model,qty:p.qty||undefined,cny:p.cny||undefined,source:'upload',file:S.name,photo:p.photo});ok++;if(S){S.picks=S.picks.filter(x=>x!==p);tray()}}catch(e){bad++;left.push(p);why=e&&e.message||''}
   }
   if(S){S.picks=S.picks.filter(x=>left.includes(x));tray()}btn.disabled=false;
   if(bad)alert(t('เก็บไม่สำเร็จ '+bad+' รุ่น'+(why?' — สาเหตุ: '+why:''),'有 '+bad+' 个型号保存失败'+(why?' — '+why:''),bad+' failed'+(why?' — '+why:'')));
   message(t('เก็บเข้า CATALOG แล้ว '+ok+' รุ่น'+(bad?' · ไม่สำเร็จ '+bad:''),'已存入 CATALOG '+ok+' 个型号'+(bad?'，失败 '+bad:''),'Saved '+ok+' models to CATALOG'+(bad?' · '+bad+' failed':'')));
   if(typeof fetchWork==='function')fetchWork('field').then(()=>{if(ok&&!bad&&S){close();const g=document.querySelector('[data-page=catalog]');if(g&&page!=='catalog')g.click();else render()}else if(page==='catalog')render()});
  })();
  return;
 }
 const v=vendorsNow(),due=new Date(Date.now()+7*86400000+7*3600000).toISOString().slice(0,10);
  const run=async f=>{
  const vd=f.vd;if(!/^vd-/.test(vd||'')){message(t('กรุณาเลือก Vendor','请选择供应商','Choose a vendor'));return false}
  const name=(S&&S.coName&&vd==='vd-'+S.co?S.coName:'')||(window.__vds||[]).find(x=>x.id===vd)?.name||(v.fixed?v.list[0]?.name:'')||'';
  if(!name){message(t('ไม่พบชื่อ Vendor ของไฟล์นี้','找不到该文件的供应商名称','Vendor name not found for this file'));return false}
  const btn=$('[data-pp=send]');btn.disabled=true;let ok=0,bad=0,why='',wsTo='';const left=[];
  for(const p of [...S.picks]){
   try{const nid=crypto.randomUUID();const rs=await postWork('',{id:nid,kind:'field',name:p.name,model:p.model,qty:p.qty||undefined,source:'upload',file:S.name,vendor:name,companyId:vd.slice(3),photo:p.photo});
    if(rs&&rs.trip)wsTo=rs.trip;ok++;if(S){S.picks=S.picks.filter(x=>x!==p);tray()}}catch(e){bad++;left.push(p);why=e&&e.message||''}
  }
  if(S){S.picks=S.picks.filter(x=>left.includes(x));tray()}btn.disabled=false;
  message(t('เก็บเข้า CATALOG (Vendor '+name+') แล้ว '+ok+' รุ่น'+(bad?' · ไม่สำเร็จ '+bad+(why?' ('+why+')':''):''),'已存入 CATALOG（'+name+'）'+ok+' 个型号'+(bad?'，失败 '+bad:''),'Saved '+ok+' models to CATALOG ('+name+')'+(bad?' · '+bad+' failed':'')));
  if(bad)alert(t('เก็บไม่สำเร็จ '+bad+' รุ่น (เก็บแล้ว '+ok+')'+(why?' — สาเหตุ: '+why:''),'有 '+bad+' 个型号保存失败（已保存 '+ok+'）'+(why?' — '+why:''),bad+' model(s) failed to save ('+ok+' saved)'+(why?' — '+why:'')));
  const cur=(()=>{try{return typeof curTrip==='function'?curTrip():''}catch{return ''}})();
  if(ok&&wsTo&&cur&&cur!=='ALL'&&cur!==wsTo){bad=bad||0;alert(t('บันทึกแล้ว แต่รุ่นไปอยู่ใน workspace ของ '+name+' ('+wsTo+') ไม่ใช่ที่เปิดอยู่ ('+cur+') จึงไม่ขึ้นในรายการนี้','已保存，但型号在 '+name+' 的工作区（'+wsTo+'），不在当前工作区（'+cur+'）','Saved, but the models went to another workspace ('+wsTo+'), not the open one ('+cur+')'))}
  if(typeof fetchWork==='function')fetchWork('field').then(()=>{if(ok&&!bad&&S){close();const g=document.querySelector('[data-page=catalog]');if(g&&page!=='catalog')g.click();else render()}else if(page==='catalog')render()});
 };
 const known=S.co?'vd-'+S.co:(v.fixed?v.cur:'');
 if(/^vd-/.test(known)){await run({vd:known});return}
 ask((v.fixed?'<p><b>Vendor:</b> '+esc(v.list[0]?.name||'')+'</p><input type="hidden" name="vd" value="'+esc(v.cur)+'">':'<label>Vendor<select name="vd" required><option value="">'+t('— เลือก Vendor —','— 选择供应商 —','— Select vendor —')+'</option>'+v.list.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===v.cur?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>')+
  '<p class="muted">'+t('เก็บเข้า CATALOG ก่อน แล้วกด “ยืนยันส่ง Vendor” ในหน้า CATALOG เพื่อส่งไป REQUEST','先存入 CATALOG，再在 CATALOG 点“确认发给供应商”发送到询价','Saved to CATALOG first; press “Confirm send to vendor” there to send it to REQUEST')+' · '+S.picks.length+' '+t('รุ่น','个型号','models')+'</p>',run);
}
function bindSel(){
 const wrap=$('.pp-wrap'),sel=$('.pp-sel');let st=null;
 const pt=e=>{const r=wrap.getBoundingClientRect();return {x:Math.min(Math.max(0,e.clientX-r.left),r.width),y:Math.min(Math.max(0,e.clientY-r.top),r.height)}};
 wrap.addEventListener('pointerdown',e=>{if(!S.crop)return;st=pt(e);wrap.setPointerCapture(e.pointerId);sel.hidden=false;Object.assign(sel.style,{left:st.x+'px',top:st.y+'px',width:'0px',height:'0px'});e.preventDefault()});
 wrap.addEventListener('pointermove',e=>{if(!st)return;const p=pt(e);const x=Math.min(st.x,p.x),y=Math.min(st.y,p.y);Object.assign(sel.style,{left:x+'px',top:y+'px',width:Math.abs(p.x-st.x)+'px',height:Math.abs(p.y-st.y)+'px'})});
 const end=e=>{if(!st)return;const p=pt(e),x=Math.min(st.x,p.x),y=Math.min(st.y,p.y),w=Math.abs(p.x-st.x),h=Math.abs(p.y-st.y);st=null;
  if(w<20||h<20){clearSel();return}S.rect={x,y,w,h};hint()};
 wrap.addEventListener('pointerup',end);wrap.addEventListener('pointercancel',()=>{st=null});
}
window.pdfThumb=async data=>{
 const m=await pdfjs(),doc=await m.getDocument({data,wasmUrl:'/vendor/'}).promise;
 try{const page=await doc.getPage(1),b=page.getViewport({scale:1}),vp=page.getViewport({scale:400/b.width}),cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
  const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);await page.render({canvasContext:ctx,viewport:vp}).promise;
  let q=.8,d=cv.toDataURL('image/jpeg',q);while(d.length>280000&&q>.3){q-=.1;d=cv.toDataURL('image/jpeg',q)}
  return d.split(',')[1]}finally{doc.destroy?.()}
};
window.openPdfPicker=async(id,name,co,coName)=>{
 S={id,name,co:co||'',coName:coName||'',page:1,zoom:1,picks:[],rect:null,crop:false,doc:null};shell();$('.pp-hint').textContent=t('กำลังโหลดไฟล์…','正在加载文件…','Loading file…');
 try{
  const m=await pdfjs(),res=await fetch('/api/files/get?id='+encodeURIComponent(id));if(!res.ok)throw Error();
  S.doc=await m.getDocument({data:new Uint8Array(await res.arrayBuffer()),wasmUrl:'/vendor/'}).promise;
  bindSel();tray();await draw();
 }catch{$('.pp-hint').textContent=t('เปิดไฟล์ไม่ได้ ลองใหม่อีกครั้ง','无法打开文件，请重试','Could not open the file. Try again.')}
};
document.addEventListener('click',e=>{
 const b=e.target.closest&&e.target.closest('#pdf-pick [data-pp],#pdf-pick [data-pp-del]');if(!b||!S)return;
 if(b.dataset.ppDel!==undefined){S.picks.splice(+b.dataset.ppDel,1);tray();return}
 const a=b.dataset.pp;
 if(a==='close'){if(S.picks.length&&!confirm(t('ยังมีรุ่นที่ยังไม่ได้ส่ง ปิดแล้วจะหาย ปิดเลย?','还有未发送的型号，关闭将丢失，确定关闭？','Picked models are not sent yet. Close anyway?')))return;close();return}
 if(!S.doc)return;
 if(a==='prev'&&S.page>1){S.page--;draw()}
 else if(a==='next'&&S.page<S.doc.numPages){S.page++;draw()}
 else if(a==='zin'){S.zoom=Math.min(4,S.zoom<.5?Math.round((S.zoom+.1)*10)/10:S.zoom+.25);draw()}
 else if(a==='zout'){S.zoom=Math.max(.1,S.zoom<=.5?Math.round((S.zoom-.1)*10)/10:S.zoom-.25);draw()}
 else if(a==='crop'){S.crop=!S.crop;b.classList.toggle('on',S.crop);$('.pp-wrap').style.touchAction=S.crop?'none':'auto';if(!S.crop)clearSel()}
 else if(a==='add')addPick();
 else if(a==='send')sendPicks();
});
document.addEventListener('change',e=>{if(S?.doc&&e.target.classList?.contains('pp-no')){const n=Math.max(1,Math.min(S.doc.numPages,Math.round(Number(e.target.value))||1));S.page=n;draw()}});
})();
