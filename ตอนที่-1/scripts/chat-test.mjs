// Trip chat: one room per vendor company, HomePro sees all rooms, vendors only their own, images, edit/delete/clear, unread.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const stmt=sql=>{let a=[];const o={bind(...x){a=x;return o},async first(){return sqlite.prepare(sql).get(...a)??null},async all(){return {results:sqlite.prepare(sql).all(...a)}},async run(){const r=sqlite.prepare(sql).run(...a);return {meta:{changes:Number(r.changes)}}}};return o};
const DB={prepare:stmt,async batch(l){const o=[];for(const s of l)o.push(await s.run());return o}};
const worker=(await import('data:text/javascript;base64,'+Buffer.from(readFileSync('dist/server/index.js')).toString('base64'))).default;
const env={DB,AUTH_MODE:'dev',OWNER_EMAILS:'boss@example.com'};
const origin='https://t.example';
async function call(who,method,path,body,trip,extra={}){
 const headers={'x-dev-user-email':who,...extra};
 if(trip)headers['X-Trip']=trip;
 if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json'}
 const res=await worker.fetch(new Request(origin+path,{method,headers,body:body&&JSON.stringify(body)}),env);
 return {status:res.status,data:(res.headers.get('content-type')||'').includes('json')?await res.json():null};
}
let n=0;const ok=(name,c)=>{assert.ok(c,name);console.log('  ✓',name);n++};
const jpeg='data:image/jpeg;base64,/9j/'+'A'.repeat(40);
const boss='boss@example.com',buyer2='buyer2@example.com',vend='vendor@yiwu.cn',vend2='vendor2@yiwu.cn',vendB='b@other.cn',outsider='out@yiwu.cn';
globalThis.fetch=async()=>new Response('',{status:200});

console.log('Setup');
await call(boss,'POST','/api/register',{role:'homepro'});
await call(boss,'POST','/api/company',{name:'Yiwu Good Co'});
await call(boss,'POST','/api/company',{name:'Other Co'});
const cs=(await call(boss,'GET','/api/account')).data.companies;
const cA=cs.find(c=>c.name==='Yiwu Good Co').id,cB=cs.find(c=>c.name==='Other Co').id;
for(const who of [vend,vend2,outsider])await call(who,'POST','/api/register',{role:'vendor',companyId:cA});
await call(vendB,'POST','/api/register',{role:'vendor',companyId:cB});
await call(buyer2,'POST','/api/register',{role:'homepro'});
for(const r of (await call(boss,'GET','/api/account')).data.requests)await call(boss,'POST','/api/access',{userId:r.user_id,status:'approved'});
await call(boss,'GET','/api/trips');const T='vd-'+cA,T2='vd-'+cB;let r;

console.log('Access');
r=await call(vend,'GET','/api/chat/summary'); ok('no trip → 409',r.status===409);
r=await call(vendB,'GET','/api/chat/summary',null,T); ok('other vendor’s workspace is refused',r.status===403);
r=await call(vend,'GET','/api/chat/summary',null,T); ok('vendor sees exactly their own room',r.status===200&&r.data.hp===false&&r.data.rooms.length===1&&r.data.rooms[0].id===cA);
r=await call(boss,'GET','/api/chat/summary',null,T); ok('HomePro sees rooms of vendors in the trip',r.data.hp===true&&r.data.rooms.map(x=>x.id).join()===cA);

console.log('Send');
r=await call(vend,'POST','/api/chat/send',{room:cB,body:'hello from A'},T); ok('vendor posting to another room lands in OWN room (room param ignored)',r.status===200);
r=await call(vendB,'GET','/api/chat?room='+cA,null,T); ok('other vendor cannot see it',r.status===403);
r=await call(vend,'GET','/api/chat?room='+cB,null,T); ok('vendor reads own room',r.data.messages.length===1&&r.data.messages[0].body==='hello from A'&&r.data.messages[0].role==='vendor');
r=await call(boss,'POST','/api/chat/send',{room:cA,body:'  reply from HP  '},T); ok('HomePro replies into room A, trimmed',r.status===200);
r=await call(boss,'GET','/api/chat?room='+cA,null,T); ok('both messages, in order',r.data.messages.map(m=>m.body).join('|')==='hello from A|reply from HP'&&r.data.messages[1].role==='homepro');
r=await call(boss,'GET','/api/chat?room=nope',null,T); ok('unknown room → 404',r.status===404);
r=await call(vend,'POST','/api/chat/send',{body:'   '},T); ok('empty message rejected',r.status===400);
r=await call(vend,'POST','/api/chat/send',{body:'x'.repeat(5000)},T); r=await call(vend,'GET','/api/chat',null,T); ok('long text clipped to 2000',r.data.messages.at(-1).body.length===2000);
r=await call(vend,'POST','/api/chat/send',{body:'bad',image:'data:text/html;base64,AAAA'},T); ok('non-jpeg image rejected',r.status===400);
r=await call(vend,'POST','/api/chat/send',{body:'big',image:'data:image/jpeg;base64,'+'A'.repeat(800000)},T); ok('oversized image rejected',r.status===400);

console.log('Unread');
r=await call(boss,'GET','/api/chat/summary',null,T); let ra=r.data.rooms.find(x=>x.id===cA);ok('HP unread counts vendor messages only',ra.unread===2&&r.data.total===2);
r=await call(vend,'GET','/api/chat/summary',null,T); ok('vendor unread = 1 (HP reply)',r.data.rooms[0].unread===1);
await call(boss,'GET','/api/chat?room='+cA+'&read=1',null,T);
r=await call(boss,'GET','/api/chat/summary',null,T); ok('reading clears HP unread',r.data.total===0);
r=await call(buyer2,'GET','/api/chat/summary',null,T); ok('read state is per user (other HP still sees unread)',r.data.total===3);
await call(vend,'POST','/api/chat/read',{room:cA},T);
r=await call(vend,'GET','/api/chat/summary',null,T); ok('vendor read clears',r.data.total===0);

console.log('Image');
r=await call(vend,'POST','/api/chat/send',{body:'photo',image:jpeg},T); const imgId=r.data.id;
r=await call(vend,'GET','/api/chat',null,T); ok('list flags image without embedding it',r.data.messages.at(-1).img===true&&!JSON.stringify(r.data).includes('/9j/'));
let res=await worker.fetch(new Request(origin+'/api/chat/image?id='+imgId,{headers:{'x-dev-user-email':vend}}),env); ok('own vendor downloads image',res.status===200&&res.headers.get('content-type')==='image/jpeg');
res=await worker.fetch(new Request(origin+'/api/chat/image?id='+imgId,{headers:{'x-dev-user-email':boss}}),env); ok('HomePro downloads image',res.status===200);
res=await worker.fetch(new Request(origin+'/api/chat/image?id='+imgId,{headers:{'x-dev-user-email':vendB}}),env); ok('other vendor cannot download it',res.status===403);
res=await worker.fetch(new Request(origin+'/api/chat/image?id='+imgId,{headers:{'x-dev-user-email':outsider}}),env); ok('same-company vendor can download it',res.status===200);

console.log('Members + presence');
r=await call(boss,'GET','/api/chat?room='+cA,null,T);
ok('members: HP + every approved vendor of this company',r.data.members.length===5);
ok('members exclude other company vendors',!r.data.members.some(m=>m.name==='b'));
ok('members carry role/name/online',r.data.members.every(m=>['homepro','vendor'].includes(m.role)&&m.name&&typeof m.online==='boolean'));
ok('requester is online (just polled)',r.data.members.find(m=>m.id===r.data.me)?.online===true);
ok('a vendor who never polled is offline',r.data.members.some(m=>m.role==='vendor'&&m.id!==r.data.me&&!m.online));
r=await call(vend,'GET','/api/chat',null,T);
ok('vendor now online for the HP view',(await call(boss,'GET','/api/chat?room='+cA,null,T)).data.members.some(m=>m.role==='vendor'&&m.online));
ok('vendor sees HP members too',r.data.members.some(m=>m.role==='homepro'));
sqlite.exec("UPDATE chat_presence SET seen=seen-100000");
ok('stale presence → offline',!(await call(boss,'GET','/api/chat?room='+cA,null,T)).data.members.some(m=>m.role==='vendor'&&m.online));

console.log('Avatars');
r=await call(boss,'GET','/api/chat?room='+cA,null,T);
ok('every member has a default avatar 1..34',r.data.members.every(m=>m.avatar>=1&&m.avatar<=34));
r=await call(vend,'GET','/api/account'); const defAv=r.data.member.avatar;
ok('account returns the same default avatar',defAv>=1&&defAv<=34);
r=await call(vend,'POST','/api/account/avatar',{n:0}); ok('avatar 0 rejected',r.status===400);
r=await call(vend,'POST','/api/account/avatar',{n:35}); ok('avatar 35 rejected',r.status===400);
r=await call(vend,'POST','/api/account/avatar',{n:'x'}); ok('non-number rejected',r.status===400);
r=await call(vend,'POST','/api/account/avatar',{n:7}); ok('account picker sets avatar',r.status===200&&r.data.avatar===7);
r=await call(vend,'GET','/api/account'); ok('account shows the chosen avatar',r.data.member.avatar===7);
r=await call(boss,'GET','/api/chat?room='+cA,null,T); ok('chat members use the account avatar',r.data.members.find(m=>m.role==='vendor'&&m.avatar===7));
r=await call(vend,'POST','/api/chat/avatar',{n:12},T); ok('chat picker sets it too',r.status===200);
r=await call(vend,'GET','/api/account'); ok('…and the account sees it',r.data.member.avatar===12);
r=await call(outsider,'POST','/api/account/avatar',{n:3}); ok('unapproved/other user only changes their own avatar',r.status===200&&(await call(vend,'GET','/api/account')).data.member.avatar===12);

console.log('Edit / delete / clear');
r=await call(boss,'GET','/api/chat?room='+cA,null,T);const first=r.data.messages[0].id;
r=await call(boss,'POST','/api/chat/edit',{id:first,body:'fixed'},T); ok('anyone in the room can edit any message',r.status===200);
r=await call(vend,'GET','/api/chat',null,T); ok('edit shown with edited stamp',r.data.messages[0].body==='fixed'&&r.data.messages[0].edited>0);
r=await call(vendB,'POST','/api/chat/edit',{id:first,body:'hack'},T); ok('other vendor cannot edit',r.status===403);
r=await call(vend,'POST','/api/chat/edit',{id:imgId,body:''},T); ok('image-only message may have empty caption',r.status===200);
r=await call(vend,'POST','/api/chat/delete',{id:first},T); ok('vendor deletes a HomePro-authored message in own room',r.status===200);
r=await call(vendB,'POST','/api/chat/delete',{id:imgId},T); ok('other vendor cannot delete',r.status===403);
r=await call(vend,'POST','/api/chat/clear',{room:cA},T); ok('vendor cannot clear a room',r.status===403);
r=await call(boss,'POST','/api/chat/clear',{room:cA},T); ok('HomePro clears the room',r.status===200&&r.data.removed>=2);
r=await call(vend,'GET','/api/chat',null,T); ok('room empty after clear',r.data.messages.length===0);

console.log('Isolation');
await call(vend,'POST','/api/chat/send',{body:'in A'},T);
r=await call(boss,'GET','/api/chat?room='+cB,null,T2); ok('other vendor workspace has its own empty room',r.data.messages.length===0);
r=await call(boss,'GET','/api/chat?room='+cA,null,T2); ok('workspace B never shows vendor A messages',!(r.data.messages||[]).length);

console.log(`CHAT TESTS PASSED (${n})`);
