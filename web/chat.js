/* Trip chat widget — shared by the main app and the PI app. One room per vendor company inside the chosen trip. */
(()=>{
if(window.__ck)return;window.__ck=1;
const L={
 th:{chat:'แชท',rooms:'ห้องแชทของ vendor',empty:'ยังไม่มีข้อความ เริ่มคุยได้เลย',ph:'พิมพ์ข้อความ…',send:'ส่ง',save:'บันทึก',edit:'แก้ไข',del:'ลบ',tr:'แปล',untr:'ซ่อนคำแปล',edited:'แก้ไขแล้ว',editing:'กำลังแก้ข้อความ',cancel:'ยกเลิก',clear:'ล้างห้อง',clearQ:'ล้างข้อความและรูปทั้งหมดในห้องนี้? ย้อนกลับไม่ได้',delQ:'ลบข้อความนี้?',auto:'แปลอัตโนมัติ',noai:'ยังไม่เปิดใช้งานการแปลบนเซิร์ฟเวอร์',closed:'Trip ปิดแล้ว — อ่านได้อย่างเดียว',hp:'HP',vd:'VD',photo:'รูป',tlang:'แปลเป็นภาษา (กดเพื่อเปลี่ยน)',pick:'เลือกรูปโปรไฟล์ของคุณ',online:'ออนไลน์',offline:'ออฟไลน์',you:'คุณ',cam:'ถ่ายรูป',noroom:'ยังไม่มี vendor ใน Trip นี้',newMsg:'ข้อความใหม่',err:'ส่งไม่สำเร็จ ลองอีกครั้ง',back:'กลับ',close:'ปิด',imgBig:'รูปใหญ่เกินไป'},
 zh:{chat:'聊天',rooms:'供应商聊天室',empty:'暂无消息，开始聊天吧',ph:'输入消息…',send:'发送',save:'保存',edit:'编辑',del:'删除',tr:'翻译',untr:'隐藏翻译',edited:'已编辑',editing:'正在编辑消息',cancel:'取消',clear:'清空聊天室',clearQ:'清空此聊天室的所有消息和图片？无法恢复',delQ:'删除这条消息？',auto:'自动翻译',noai:'服务器尚未启用翻译',closed:'行程已关闭 — 仅可阅读',hp:'HP',vd:'VD',photo:'图片',tlang:'翻译成（点击切换）',pick:'选择你的头像',online:'在线',offline:'离线',you:'你',cam:'拍照',noroom:'此行程暂无供应商',newMsg:'新消息',err:'发送失败，请重试',back:'返回',close:'关闭',imgBig:'图片太大'},
 en:{chat:'Chat',rooms:'Vendor chat rooms',empty:'No messages yet — say hello',ph:'Type a message…',send:'Send',save:'Save',edit:'Edit',del:'Delete',tr:'Translate',untr:'Hide translation',edited:'edited',editing:'Editing message',cancel:'Cancel',clear:'Clear room',clearQ:'Delete every message and photo in this room? This cannot be undone.',delQ:'Delete this message?',auto:'Auto-translate',noai:'Translation is not enabled on the server',closed:'Trip closed — read only',hp:'HP',vd:'VD',photo:'Photo',tlang:'Translate into (tap to change)',pick:'Choose your avatar',online:'Online',offline:'Offline',you:'you',cam:'Take photo',noroom:'No vendors in this trip yet',newMsg:'New message',err:'Could not send — try again',back:'Back',close:'Close',imgBig:'Image too large'}
};
const lang=()=>{let v='';try{v=JSON.parse(localStorage.getItem('ys-lang'))}catch{}if(!['th','zh','en'].includes(v))v=document.documentElement.lang;return ['th','zh','en'].includes(v)?v:'th'};
// translation target: its own choice (cycles th → zh → en), default = the app language
const tlang=()=>{let v='';try{v=localStorage.getItem('ck-tlang')||''}catch{}return ['th','zh','en'].includes(v)?v:lang()};
const tcode={th:'ไทย',zh:'中文',en:'EN'};
const T=k=>(L[lang()][k]||L.th[k]||k);
const trip=()=>{try{return localStorage.getItem('china-trip')||''}catch{return ''}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,body){
 const h={},t=trip();if(t)h['X-Trip']=t;
 const o={credentials:'same-origin',headers:h};
 if(body!==undefined){o.method='POST';h['Content-Type']='application/json';o.body=JSON.stringify(body)}
 try{const r=await fetch(path,o);let d=null;try{d=await r.json()}catch{}return {status:r.status,data:d||{}}}catch{return {status:0,data:{}}}
}
const S={members:[],sum:null,room:null,msgs:[],me:'',sel:null,editing:null,pending:null,open:false,tr:new Map(),shown:new Set(),sig:'',auto:false,busy:false,base:null};
try{S.auto=localStorage.getItem('ck-auto')==='1'}catch{}
const css=`
.ck-fab{position:fixed;right:14px;bottom:calc(86px + env(safe-area-inset-bottom));z-index:9000;width:54px;height:54px;border-radius:50%;border:0;background:#fff;color:#fff;box-shadow:0 8px 22px rgba(30,50,160,.45),inset 0 0 0 2px #dfe5ff;display:none;place-items:center;cursor:pointer;padding:0}
.ck-fab.on{display:grid}
#trip-bar .tb-ck{display:none!important}html.ck-ready #trip-bar .tb-ck{display:inline-flex!important}.ck-fab img{width:38px;height:38px;display:block}.ck-ic{width:22px;height:22px;display:block;flex:none}.ck-ib .ck-ic{width:28px;height:28px}.ck-act button{display:inline-flex!important;align-items:center;gap:5px}.ck-act .ck-ic{width:18px;height:18px}.ck-comp .ph .ck-ic{width:30px;height:30px}.ck-comp .go .ck-ic{width:36px;height:36px}.ck-comp .go.txt{background:#2F5BFF;color:#fff;padding:0 16px}.ck-empty .ck-ic{width:72px;height:72px;margin:0 auto 10px}
.ck-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#e5322d;color:#fff;font:700 12px/20px system-ui,sans-serif;text-align:center;padding:0 5px;box-sizing:border-box}
.ck-wrap{position:fixed;inset:0;z-index:9100;background:rgba(10,16,50,.45);display:none;align-items:flex-end;justify-content:center}
.ck-wrap.on{display:flex}
.ck-box{position:relative;background:#f2f4fb;width:100%;max-width:460px;height:min(88vh,760px);height:min(88dvh,760px);border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden;font-family:inherit;color:#0B0F14;text-transform:none}
@media(min-width:700px){.ck-wrap{align-items:flex-end;justify-content:flex-end;background:transparent;pointer-events:none}.ck-box{pointer-events:auto;margin:0 16px 16px 0;border-radius:22px;box-shadow:0 18px 50px rgba(10,16,50,.35);height:min(80vh,680px)}}
.ck-head{display:flex;align-items:center;gap:8px;padding:12px 12px 10px;background:#0B1A5C;color:#fff}
.ck-head h3{flex:1;margin:0;color:#fff;font-weight:800;font-size:1rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ck-head small{display:block;font-weight:400;opacity:.7;font-size:.72rem}
.ck-ib{display:inline-flex;align-items:center;justify-content:center;border:0;background:rgba(255,255,255,.14);color:#fff;border-radius:12px;min-width:38px;height:38px;font-size:1.05rem;cursor:pointer;padding:0 10px;font-family:inherit}
.ck-ib.on{background:#D4F53C;color:#0B1A5C}
.ck-who i.hp{background:#D4F53C;color:#0B1A5C}.ck-head{border-bottom:3px solid #D4F53C}
.ck-mem{display:flex;gap:10px;overflow-x:auto;padding:9px 12px 7px;background:#fff;border-bottom:1px solid #e3e8f2;flex:none}
.ck-mm{flex:none;display:grid;justify-items:center;gap:3px;width:56px}
.ck-av{position:relative;width:42px;height:42px;border-radius:50%;display:block;background:#d9e2ff;box-shadow:0 0 0 2px #d9e2ff}.ck-av.hp{background:#D4F53C;box-shadow:0 0 0 2px #D4F53C}.ck-av img{width:100%;height:100%;border-radius:50%;object-fit:cover;object-position:50% 20%;display:block}.ck-av[data-a]{cursor:pointer}
.ck-wa{display:inline-block;vertical-align:middle;width:22px;height:22px;border-radius:50%;background:#d9e2ff;margin-right:5px;overflow:hidden}.ck-wa.hp{background:#D4F53C}.ck-wa img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;display:block}
.ck-pick{position:absolute;inset:0;z-index:5;background:#f2f4fb;display:flex;flex-direction:column}.ck-pick .grid{overflow:auto;padding:12px;display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.ck-pick button.av{padding:3px;border-radius:50%;background:#fff;border:2px solid #e3e8f2;cursor:pointer;display:block;aspect-ratio:1}.ck-pick button.av.sel{border-color:#2F5BFF;box-shadow:0 0 0 3px #D4F53C}.ck-pick button.av img{width:100%;height:100%;border-radius:50%;object-fit:cover;object-position:50% 20%;display:block}
.ck-dot{position:absolute;right:-2px;bottom:-2px;width:13px;height:13px;border-radius:50%;border:2px solid #fff;background:#b3bad0;box-sizing:border-box}.ck-dot.on{background:#1fbf6b}
.ck-mn{font-size:.68rem;color:#5b6785;max-width:56px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ck-mm.off .ck-av{opacity:.7}
.ck-who,.ck-t{display:block}.ck-room{font-weight:400}.ck-fab svg{display:block}
.ck-rooms{overflow:auto;padding:12px;display:grid;gap:8px;align-content:start;flex:1}
.ck-room{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e3e8f2;border-radius:16px;padding:12px;text-align:left;cursor:pointer;font-family:inherit;color:inherit;width:100%}
.ck-room b{display:block;font-weight:800;font-size:.95rem}.ck-room span{display:block;color:#5b6785;font-size:.8rem;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ck-room>div{flex:1;min-width:0}
.ck-list{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.ck-empty{margin:auto;color:#5b6785;font-size:.9rem;text-align:center;padding:20px}
.ck-m{max-width:84%;display:flex;flex-direction:column;gap:3px}.ck-m.me{align-self:flex-end;align-items:flex-end}
.ck-who{font-size:.7rem;color:#5b6785}.ck-who i{font-style:normal;background:#d9e2ff;color:#1f46e6;border-radius:6px;padding:0 5px;margin-right:4px;font-weight:700}
.ck-b{background:#fff;border:1px solid #e3e8f2;border-radius:16px 16px 16px 4px;padding:8px 11px;font-size:.92rem;line-height:1.4;white-space:pre-wrap;word-break:break-word;cursor:pointer;text-align:left}
.ck-m.me .ck-b{background:#2F5BFF;color:#fff;border-color:#2F5BFF;border-radius:16px 16px 4px 16px}
.ck-b img{display:block;max-width:100%;max-height:220px;border-radius:10px;margin:2px 0 4px}
.ck-tr{margin-top:6px;padding-top:6px;border-top:1px dashed rgba(120,130,180,.5);font-size:.88rem;opacity:.95}
.ck-t{font-size:.66rem;color:#8a92b8}
.ck-act{display:flex;gap:6px;flex-wrap:wrap}.ck-act button{display:inline-block;border:1px solid #d9e2ff;background:#fff;color:#0B1A5C;border-radius:10px;padding:4px 10px;font-size:.78rem;font-family:inherit;cursor:pointer}
.ck-act button.d{color:#b3261e;border-color:#e3b7b7}
.ck-comp{background:#fff;border-top:1px solid #e3e8f2;padding:8px 10px calc(8px + env(safe-area-inset-bottom));display:grid;gap:6px}
.ck-comp .row{display:flex;gap:8px;align-items:flex-end}
.ck-comp textarea{display:block;flex:1;min-width:0;resize:none;border:1px solid #d9e2ff;border-radius:14px;padding:9px 11px;font:inherit;font-size:16px;max-height:110px;background:#f6f8ff;color:#0B0F14;box-sizing:border-box;text-transform:none}
.ck-comp .go{display:inline-flex;align-items:center;justify-content:center;flex:none;border:0;background:transparent;color:#fff;border-radius:14px;height:44px;padding:0 4px;font-weight:700;font-family:inherit;cursor:pointer}
.ck-comp .go:disabled{opacity:.5}
.ck-comp .ph{display:inline-flex;align-items:center;justify-content:center;flex:none;border:1px solid #d9e2ff;background:#fff;border-radius:14px;height:40px;width:42px;font-size:1.1rem;cursor:pointer;padding:0}
.ck-chip{display:flex;align-items:center;gap:8px;background:#eef2ff;border-radius:12px;padding:6px 8px;font-size:.8rem}
.ck-chip img{height:44px;border-radius:8px}.ck-chip button{display:inline-block;cursor:pointer;margin-left:auto;border:0;background:none;font-size:1.1rem;cursor:pointer;color:#5b6785}
.ck-note{text-align:center;color:#8a4b00;background:#fff5db;padding:8px;font-size:.82rem}
.ck-toast{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);z-index:9200;width:min(92vw,420px);background:#0B1A5C;color:#fff;border-radius:16px;padding:11px 14px;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:pointer;font-size:.88rem;display:none;font-family:inherit}
.ck-toast.on{display:block}.ck-toast b{display:block;font-size:.8rem;color:#D4F53C}
.ck-lb{position:fixed;inset:0;z-index:9300;background:rgba(0,0,0,.88);display:none;place-items:center}.ck-lb.on{display:grid}.ck-lb img{max-width:96vw;max-height:92vh}
`;
const reset='html #trip-bar .tb-ck .ck-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#e5322d!important;color:#fff!important;font:700 12px/20px system-ui,sans-serif;text-align:center;padding:0 5px;box-sizing:border-box;display:block}#ck-root,#ck-root *{text-transform:none!important;letter-spacing:normal!important}#ck-root button,#ck-root textarea,#ck-root h3,#ck-root small,#ck-root span,#ck-root b,#ck-root i,#ck-root input{all:unset;box-sizing:border-box}#ck-root .ck-badge{display:block}#ck-root [hidden],#trip-bar .ck-badge[hidden]{display:none!important}#ck-root h3,#ck-root small,#ck-root b,#ck-root span.blk{display:block}#ck-root img{box-sizing:border-box;max-width:100%}';
const scoped=css.replace(/(^|[{}])\s*(\.[^{}@]+)\{/g,(m,a,sel)=>a+sel.split(',').map(x=>'#ck-root '+x.trim()).join(',')+'{');
const st=document.createElement('style');st.textContent=reset+scoped;document.head.appendChild(st);
const root=document.createElement('div');root.id='ck-root';
root.innerHTML=`<button class="ck-fab" type="button" aria-label="chat"><img src="/login-assets/ck-chat.webp" alt="" draggable="false"><span class="ck-badge" hidden></span></button><div class="ck-wrap"><div class="ck-box"></div></div><div class="ck-toast"></div><div class="ck-lb"><img alt=""></div>`;
document.body.appendChild(root);
const fab=root.querySelector('.ck-fab'),badge=root.querySelector('.ck-badge'),wrap=root.querySelector('.ck-wrap'),box=root.querySelector('.ck-box'),toast=root.querySelector('.ck-toast'),lb=root.querySelector('.ck-lb');
const fmtT=ms=>{const d=new Date(ms),n=new Date(),h=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');return d.toDateString()===n.toDateString()?h:d.getDate()+'/'+(d.getMonth()+1)+' '+h};
const ic=n=>'<img class="ck-ic" src="/login-assets/ck-'+n+'.webp" alt="" draggable="false">';
const avOf=(id,a)=>a>=1&&a<=34?a:(Array.from(String(id||'')).reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7)%34)+1;
const avImg=(id,a)=>`<img src="/login-assets/ck-av-${String(avOf(id,a)).padStart(2,'0')}.webp" alt="" draggable="false">`;
const roleTag=r=>`<i class="${r==='homepro'?'hp':'vd'}">${r==='homepro'?T('hp'):T('vd')}</i>`;
let ready=false,total=0;
// the main app has a trip bar with a [data-ck] button; elsewhere (PI app) a floating button is used
function paint(){
 const slots=document.querySelectorAll('[data-ck]');
 document.documentElement.classList.toggle('ck-ready',ready);
 fab.classList.toggle('on',ready&&!slots.length);
 for(const el of [badge,...document.querySelectorAll('[data-ck] .ck-badge')]){el.hidden=!total;el.textContent=total>99?'99+':String(total||'')}
}
function setBadge(n){total=n||0;paint()}
window.ckPaint=paint;
const imgSrc=id=>'/api/chat/image?id='+encodeURIComponent(id);
// ---- summary polling (badge + pop-up toast) ----
async function pollSummary(){
 if(document.hidden||!trip())return;
 const r=await api('/api/chat/summary');
 if(r.status!==200||!r.data.rooms){ready=false;S.sum=null;paint();return}
 const prev=S.base,sum=r.data;S.sum=sum;S.me=sum.me;
 ready=true;setBadge(sum.total);
 if(prev&&prev.trip===sum.trip.id){
  const up=sum.rooms.filter(x=>x.unread>(prev.map.get(x.id)||0)&&!(S.open&&S.room===x.id));
  if(up.length){const x=up.sort((a,b)=>(b.last?.at||0)-(a.last?.at||0))[0];showToast(x)}
 }
 S.base={trip:sum.trip.id,map:new Map(sum.rooms.map(x=>[x.id,x.unread]))};
 if(S.open&&!S.room)renderRooms();
}
let toastTimer=0;
function showToast(x){
 const l=x.last;toast.dataset.room=x.id;
 toast.innerHTML='<b>💬 '+esc(S.sum?.hp?x.name:T('hp'))+' · '+esc(T('newMsg'))+'</b>'+esc((l?.sender?l.sender+': ':'')+(l?.body||(l?.img?'📷':'')));
 toast.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('on'),7000);
}
toast.addEventListener('click',()=>{toast.classList.remove('on');openChat(toast.dataset.room)});
// ---- rooms list ----
function head(title,sub,back,extra){
 return `<div class="ck-head">${back?`<button class="ck-ib" data-a="back" aria-label="${esc(T('back'))}">‹</button>`:''}<h3>${esc(title)}${sub?`<small>${esc(sub)}</small>`:''}</h3>${extra||''}<button class="ck-ib" data-a="close" aria-label="${esc(T('close'))}">✕</button></div>`;
}
function renderRooms(){
 const s=S.sum;if(!s)return;
 box.innerHTML=head(T('chat'),s.trip.name,false)+`<div class="ck-rooms">`+(s.rooms.length?s.rooms.map(x=>`<button class="ck-room" data-room="${esc(x.id)}"><div><b>${esc(x.name)}</b><span>${x.last?esc(x.last.sender+': '+(x.last.body||'📷')):'—'}</span></div>${x.unread?`<span class="ck-badge" style="position:static">${x.unread}</span>`:''}</button>`).join(''):`<div class="ck-empty">${esc(T('noroom'))}</div>`)+`</div>`;
}
// ---- one room ----
function sigOf(){return S.msgs.map(m=>m.id+':'+(m.edited||0)).join(',')+'|'+[...S.shown].join(',')+'|'+S.sel+'|'+S.editing+'|'+S.auto+'|'+S.tr.size}
function bubble(m){
 const mine=m.user_id===S.me,tr=S.tr.get(m.id),sel=S.sel===m.id;
 return `<div class="ck-m${mine?' me':''}" data-id="${esc(m.id)}"><div class="ck-who"><span class="ck-wa ${m.role==='homepro'?'hp':''}">${avImg(m.user_id,S.members.find(x=>x.id===m.user_id)?.avatar)}</span>${roleTag(m.role)}${esc(m.sender)}</div><div class="ck-b" data-b="${esc(m.id)}">${m.img?`<img src="${imgSrc(m.id)}" data-img="${esc(m.id)}" alt="${esc(T('photo'))}" loading="lazy">`:''}${esc(m.body)}${S.shown.has(m.id)&&tr&&tr.trim()!==m.body.trim()?`<div class="ck-tr">${esc(tr)}</div>`:''}</div><div class="ck-t">${fmtT(m.created)}${m.edited?' · '+esc(T('edited')):''}</div>${sel?`<div class="ck-act"><button data-a="edit">${ic('edit')}${esc(T('edit'))}</button>${m.body?`<button data-a="tr">${ic('translate')}${esc(S.shown.has(m.id)?T('untr'):T('tr'))}</button>`:''}<button class="d" data-a="del">${ic('trash')}${esc(T('del'))}</button></div>`:''}</div>`;
}
function drawMembers(){
 const el=box.querySelector('.ck-mem');if(!el)return;
 el.innerHTML=S.members.map(m=>`<div class="ck-mm${m.online?'':' off'}" title="${esc(m.name+' · '+(m.online?T('online'):T('offline')))}"><div class="ck-av ${m.role==='homepro'?'hp':''}"${m.id===S.me?' data-a="pick"':''}>${avImg(m.id,m.avatar)}<span class="ck-dot${m.online?' on':''}"></span></div><span class="ck-mn">${esc(m.id===S.me?T('you'):m.name.split(' ')[0])}</span></div>`).join('');
 el.hidden=!S.members.length;
}
function renderRoom(keepComposer){
 const s=S.sum,room=s?.rooms.find(x=>x.id===S.room)||{name:'',id:S.room};
 const closed=s?.trip.closed;
 const tools=`<button class="ck-ib" data-a="tl" title="${esc(T('tlang'))}" style="min-width:56px">${esc(tcode[tlang()])}</button><button class="ck-ib${S.auto?' on':''}" data-a="auto" title="${esc(T('auto'))}">${ic('translate')}</button>`+(s?.hp?`<button class="ck-ib" data-a="clear" title="${esc(T('clear'))}">${ic('trash')}</button>`:'');
 const list=S.msgs.length?S.msgs.map(bubble).join(''):`<div class="ck-empty">${ic('chat')}${esc(T('empty'))}</div>`;
 const old=box.querySelector('.ck-list'),atEnd=!old||old.scrollHeight-old.scrollTop-old.clientHeight<80;
 if(!keepComposer||!box.querySelector('.ck-comp')){
  box.innerHTML=head(room.name||T('chat'),s?.trip.name,!!s?.hp,tools)+`<div class="ck-mem" hidden></div><div class="ck-list"></div>`+(closed?`<div class="ck-note">${esc(T('closed'))}</div>`:`<div class="ck-comp"><div class="ck-chipbox"></div><div class="row"><input type="file" accept="image/*" hidden data-k="gal"><input type="file" accept="image/*" capture="environment" hidden data-k="cam"><button class="ph" data-a="gallery" aria-label="${esc(T('photo'))}">${ic('gallery')}</button><button class="ph" data-a="camera" aria-label="${esc(T('cam'))}">${ic('camera')}</button><textarea rows="1" placeholder="${esc(T('ph'))}"></textarea><button class="go" data-a="send" aria-label="${esc(T('send'))}">${ic('send')}</button></div></div>`);
 }else{
  const h=box.querySelector('.ck-head');h.outerHTML=head(room.name||T('chat'),s?.trip.name,!!s?.hp,tools);
 }
 const l=box.querySelector('.ck-list');l.innerHTML=list;
 if(atEnd)l.scrollTop=l.scrollHeight;
 S.sig=sigOf();
 drawChip();drawMembers();
}
function drawChip(){
 const c=box.querySelector('.ck-chipbox');if(!c)return;
 const go=box.querySelector('.go');if(go){go.className=S.editing?'go txt':'go';go.innerHTML=S.editing?esc(T('save')):ic('send')}
 c.innerHTML=S.editing?`<div class="ck-chip">✎ ${esc(T('editing'))}<button data-a="cancel" aria-label="${esc(T('cancel'))}">✕</button></div>`:S.pending?`<div class="ck-chip"><img src="${S.pending}" alt=""><button data-a="unphoto" aria-label="${esc(T('cancel'))}">✕</button></div>`:'';
}
async function loadRoom(){
 if(!S.room)return;
 const r=await api('/api/chat?room='+encodeURIComponent(S.room)+'&read=1');
 if(r.status!==200||!S.open)return;
 S.me=r.data.me||S.me;S.msgs=r.data.messages||[];S.members=r.data.members||[];drawMembers();
 if(S.base)S.base.map.set(S.room,0);
 const sr=S.sum?.rooms.find(x=>x.id===S.room);if(sr&&S.sum){S.sum.total-=sr.unread;sr.unread=0;setBadge(Math.max(0,S.sum.total))}
 if(S.auto)await autoTranslate();
 if(sigOf()!==S.sig)renderRoom(true);
}
async function translate(ids){
 const L2=tlang(),need=ids.map(id=>S.msgs.find(m=>m.id===id)).filter(m=>m&&m.body&&!S.tr.has(m.id+'|'+L2+'|'+m.body));
 if(!need.length)return true;
 const r=await api('/api/translate',{texts:need.map(m=>m.body),to:L2});
 if(r.status!==200||!r.data.translated)return false;
 need.forEach((m,i)=>S.tr.set(m.id+'|'+L2+'|'+m.body,r.data.texts[i]));
 return true;
}
// tr map keyed by id for rendering: resolve lazily
const origGet=S.tr.get.bind(S.tr);
S.tr.get=id=>{const m=S.msgs.find(x=>x.id===id);return m?origGet(id+'|'+tlang()+'|'+m.body):undefined};
async function autoTranslate(){const ok=await translate(S.msgs.filter(m=>m.user_id!==S.me).map(m=>m.id));if(ok)S.msgs.forEach(m=>{if(m.user_id!==S.me)S.shown.add(m.id)});else{S.auto=false;try{localStorage.setItem('ck-auto','0')}catch{}flash(T('noai'))}}
function flash(t){toast.dataset.room='';toast.innerHTML=esc(t);toast.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('on'),3500)}
let pollTimer=0;
function openChat(roomId){
 if(!S.sum)return;
 S.open=true;wrap.classList.add('on');
 S.sel=null;S.editing=null;S.pending=null;
 if(roomId||!S.sum.hp){S.room=roomId||S.sum.rooms[0]?.id||null;S.msgs=[];S.members=[];S.sig='';renderRoom(false);loadRoom()}
 else{S.room=null;renderRooms()}
 clearInterval(pollTimer);pollTimer=setInterval(()=>{if(S.open&&!document.hidden&&S.room)loadRoom()},4000);
}
function closeChat(){S.open=false;wrap.classList.remove('on');clearInterval(pollTimer);S.room=null;pollSummary()}
fab.addEventListener('click',()=>openChat());
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('[data-ck]')){e.preventDefault();openChat()}});
wrap.addEventListener('click',e=>{if(e.target===wrap&&window.innerWidth<700)closeChat()});
lb.addEventListener('click',()=>lb.classList.remove('on'));
const toJpeg=file=>new Promise((ok,no)=>{const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{const m=1000,k=Math.min(1,m/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);let q=.8,d=c.toDataURL('image/jpeg',q);while(d.length>650000&&q>.35){q-=.1;d=c.toDataURL('image/jpeg',q)}d.length>690000?no():ok(d)};img.onerror=()=>{URL.revokeObjectURL(u);no()};img.src=u});
async function send(){
 const ta=box.querySelector('textarea');if(!ta||S.busy)return;
 const body=ta.value.trim();
 if(S.editing){
  S.busy=true;const r=await api('/api/chat/edit',{id:S.editing,body});S.busy=false;
  if(r.status!==200){flash(T('err'));return}
  S.editing=null;ta.value='';ta.style.height='';await loadRoom();drawChip();return;
 }
 if(!body&&!S.pending)return;
 S.busy=true;const go=box.querySelector('.go');if(go)go.disabled=true;
 const r=await api('/api/chat/send',{room:S.room,body,image:S.pending||undefined});
 S.busy=false;if(go)go.disabled=false;
 if(r.status!==200){flash(T('err'));return}
 ta.value='';ta.style.height='';S.pending=null;drawChip();
 const l=box.querySelector('.ck-list');await loadRoom();if(l)l.scrollTop=l.scrollHeight;
}
box.addEventListener('input',e=>{if(e.target.matches('textarea')){e.target.style.height='auto';e.target.style.height=Math.min(110,e.target.scrollHeight)+'px'}});
box.addEventListener('keydown',e=>{if(e.target.matches('textarea')&&e.key==='Enter'&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){e.preventDefault();send()}});
box.addEventListener('change',async e=>{
 if(!e.target.matches('input[type=file]')||!e.target.files[0])return;
 const f=e.target.files[0];e.target.value='';
 try{S.pending=await toJpeg(f);S.editing=null;drawChip()}catch{flash(T('imgBig'))}
});
box.addEventListener('click',async e=>{
 const pk=e.target.closest('.ck-pick [data-n]');
 if(pk){const n=Number(pk.dataset.n);box.querySelector('.ck-pick')?.remove();await api('/api/chat/avatar',{n});await loadRoom();drawMembers();renderRoom(true);return}
 const room=e.target.closest('[data-room]');if(room){openChat(room.dataset.room);return}
 const img=e.target.closest('[data-img]');if(img){lb.querySelector('img').src=imgSrc(img.dataset.img);lb.classList.add('on');return}
 const b=e.target.closest('[data-b]');
 if(b){S.sel=S.sel===b.dataset.b?null:b.dataset.b;renderRoom(true);return}
 const a=e.target.closest('[data-a]')?.dataset.a;if(!a)return;
 if(a==='close')return closeChat();
 if(a==='pick'){
  const mine=S.members.find(m=>m.id===S.me),cur=avOf(S.me,mine?.avatar),w=document.createElement('div');w.className='ck-pick';
  w.innerHTML=head(T('pick'),'',false).replace('data-a="close"','data-a="pickx"')+'<div class="grid">'+Array.from({length:34},(_,i)=>`<button class="av${i+1===cur?' sel':''}" data-n="${i+1}"><img src="/login-assets/ck-av-${String(i+1).padStart(2,'0')}.webp" alt="" draggable="false"></button>`).join('')+'</div>';
  box.appendChild(w);return;
 }
 if(a==='pickx'){box.querySelector('.ck-pick')?.remove();return}
 if(a==='back'){S.room=null;S.msgs=[];S.sig='';S.sel=null;S.editing=null;S.pending=null;await pollSummary();renderRooms();return}
 if(a==='send')return send();
 if(a==='gallery')return box.querySelector('input[data-k=gal]').click();
 if(a==='camera')return box.querySelector('input[data-k=cam]').click();
 if(a==='unphoto'){S.pending=null;return drawChip()}
 if(a==='cancel'){S.editing=null;box.querySelector('textarea').value='';return drawChip()}
 if(a==='tl'){
  const order=['th','zh','en'],next=order[(order.indexOf(tlang())+1)%3];
  try{localStorage.setItem('ck-tlang',next)}catch{}
  const ids=S.auto?S.msgs.filter(m=>m.user_id!==S.me).map(m=>m.id):[...S.shown];
  if(ids.length){const ok=await translate(ids);if(!ok)flash(T('noai'))}
  renderRoom(true);return;
 }
 if(a==='auto'){
  S.auto=!S.auto;try{localStorage.setItem('ck-auto',S.auto?'1':'0')}catch{}
  if(S.auto)await autoTranslate();else S.shown.clear();
  renderRoom(true);return;
 }
 if(a==='clear'){if(confirm(T('clearQ'))){await api('/api/chat/clear',{room:S.room});await loadRoom();renderRoom(true)}return}
 const m=S.msgs.find(x=>x.id===S.sel);if(!m)return;
 if(a==='edit'){S.editing=m.id;S.pending=null;S.sel=null;renderRoom(true);const ta=box.querySelector('textarea');if(ta){ta.value=m.body;ta.focus()}drawChip();return}
 if(a==='del'){if(confirm(T('delQ'))){await api('/api/chat/delete',{id:m.id});S.sel=null;await loadRoom();renderRoom(true)}return}
 if(a==='tr'){
  if(S.shown.has(m.id)){S.shown.delete(m.id)}
  else{const ok=await translate([m.id]);if(!ok){flash(T('noai'));return}S.shown.add(m.id)}
  S.sel=null;renderRoom(true);return;
 }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){pollSummary();if(S.open&&S.room)loadRoom()}});
window.addEventListener('storage',e=>{if(e.key==='china-trip'){S.base=null;pollSummary()}});
window.ckOpen=openChat;
pollSummary();setInterval(pollSummary,12000);
})();
