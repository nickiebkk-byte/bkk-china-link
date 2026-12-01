const ntfyBase='https://ntfy.sh';
const ntfyHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
async function ntfyTopic(db,scope){
 await db.prepare('CREATE TABLE IF NOT EXISTS ntfy_topics (scope TEXT PRIMARY KEY NOT NULL, topic TEXT NOT NULL)').run();
 const found=await db.prepare('SELECT topic FROM ntfy_topics WHERE scope=?').bind(scope).first();
 if(found)return found.topic;
 await db.prepare('INSERT INTO ntfy_topics (scope,topic) VALUES (?,?) ON CONFLICT(scope) DO NOTHING').bind(scope,'china-'+ntfyHex(12)).run();
 return (await db.prepare('SELECT topic FROM ntfy_topics WHERE scope=?').bind(scope).first()).topic;
}
const ntfyHeader=text=>'=?UTF-8?B?'+btoa(String.fromCharCode(...new TextEncoder().encode(text)))+'?=';
// never throws, never blocks a request for long
async function ntfyNotify(db,scope,title,message,click){
 try{
  if(!scope)return false;
  const topic=await ntfyTopic(db,scope);
  const headers={'Title':ntfyHeader(String(title).slice(0,120)),'Tags':'bell'};
  if(click)headers.Click=click;
  const res=await fetch(ntfyBase+'/'+topic,{method:'POST',body:String(message).slice(0,500),headers,signal:AbortSignal.timeout(2500)});
  return res.ok;
 }catch{return false}
}
const ntfyScope=member=>member?.role==='homepro'?'homepro':member?.company_id?'company:'+member.company_id:null;
async function notifyAPI({request,url,db,member,json}){
 if(member?.status!=='approved')return json({error:'forbidden'},403);
 const scope=ntfyScope(member);
 if(!scope)return json({error:'no_scope'},400);
 if(request.method==='GET')return json({server:ntfyBase,topic:await ntfyTopic(db,scope),scope:scope==='homepro'?'homepro':'company'});
 if(request.method==='POST'&&url.pathname==='/api/notify/test'){
  const ok=await ntfyNotify(db,scope,'BKK CHINA LINK','ทดสอบการแจ้งเตือน / Test notification / 测试通知');
  return json({ok},ok?200:502);
 }
 return json({error:'not_found'},404);
}
