// Tests Cloudflare Access JWT verification with a locally generated RSA key (no network).
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const kp=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...(await crypto.subtle.exportKey('jwk',kp.publicKey)),kid:'k1',alg:'RS256',use:'sig'};
const b64u=b=>Buffer.from(b).toString('base64url');
const sign=async(payload,kid='k1',key=kp.privateKey)=>{const h=b64u(JSON.stringify({alg:'RS256',kid})),p=b64u(JSON.stringify(payload));
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(h+'.'+p));return h+'.'+p+'.'+b64u(sig)};
let fetches=0;globalThis.fetch=async url=>{fetches++;assert.equal(String(url),'https://team.cloudflareaccess.com/cdn-cgi/access/certs');return Response.json({keys:[jwk]})};
const worker=(await import('data:text/javascript;base64,'+readFileSync('dist/server/index.js').toString('base64'))).default;
const env={DB:{prepare:()=>({bind(){return this},first:async()=>null,all:async()=>({results:[]}),run:async()=>({meta:{changes:0}})})},ACCESS_TEAM_DOMAIN:'team.cloudflareaccess.com',ACCESS_AUD:'aud123',OWNER_EMAILS:'boss@example.com'};
const now=Math.floor(Date.now()/1000), base={aud:['aud123'],iss:'https://team.cloudflareaccess.com',exp:now+600,email:'Boss@Example.com'};
const status=async(token,hdr='Cf-Access-Jwt-Assertion')=>(await worker.fetch(new Request('https://t.example/api/account',{headers:token?{[hdr]:token}:{}}),env));
const other=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign']);
const cases=[
 ['valid token accepted',await sign(base),200],
 ['no token rejected',null,401],
 ['wrong audience rejected',await sign({...base,aud:['x']}),401],
 ['wrong issuer rejected',await sign({...base,iss:'https://evil.cloudflareaccess.com'}),401],
 ['expired rejected',await sign({...base,exp:now-10}),401],
 ['forged signature rejected',await sign(base,'k1',other.privateKey),401],
 ['unknown kid rejected',await sign(base,'zzz'),401],
 ['token without email rejected',await sign({...base,email:undefined}),401],
];
for(const [name,token,expected] of cases){const res=await status(token);assert.equal(res.status,expected,name);console.log('  ✓',name)}
const cookie=await worker.fetch(new Request('https://t.example/api/account',{headers:{Cookie:'a=b; CF_Authorization='+await sign(base)}}),env);
assert.equal(cookie.status,200);console.log('  ✓ token via CF_Authorization cookie accepted');
const spoof=await worker.fetch(new Request('https://t.example/api/account',{headers:{'x-dev-user-email':'boss@example.com','oai-authenticated-user-id':'x','oai-authenticated-user-email':'boss@example.com'}}),env);
assert.equal(spoof.status,401);console.log('  ✓ spoofed dev/oai headers ignored in cf-access mode');
console.log('JWKS fetches (cached):',fetches);console.log('AUTH TESTS PASSED');
