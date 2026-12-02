import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
const paths=['worker/index.mjs','web/index.html','web/sample.jpg','worker/offers.mjs','worker/workflow.mjs','worker/lifecycle.mjs','worker/commercial.mjs','web/artwork/index.json','worker/auth.mjs','worker/ocr.mjs','worker/trips.mjs','worker/notify.mjs','worker/kl.mjs','worker/wishlist.mjs','worker/pi.mjs','web/pi.html','worker/chat.mjs','web/chat.js','web/upload.js','worker/files.mjs','web/pdfpick.js'];
const [worker,html,sample,offers,workflow,lifecycle,commercial,index,auth,ocr,trips,notify,kl,wish,pi,piPage,chat,chatJs,uploadJs,files,pickJs]=await Promise.all(paths.map(path=>readFile(path)));
const artwork=Object.fromEntries(await Promise.all(JSON.parse(index).map(async item=>[
 item.key,{bytes:(await readFile('web/artwork/'+item.key+'.webp')).toString('base64'),reference:item.category==='Reference'}
])));
const icons=Object.fromEntries(await Promise.all((await readdir('web/icons')).filter(f=>f.endsWith('.png')).map(async f=>[f,(await readFile('web/icons/'+f)).toString('base64')])));
const loginAssets=Object.fromEntries(await Promise.all((await readdir('web/login-assets')).filter(f=>f.endsWith('.webp')).map(async f=>[f,(await readFile('web/login-assets/'+f)).toString('base64')])));
const vendorLibs=Object.fromEntries(await Promise.all((await readdir('web/vendor')).filter(f=>/\.m?js$/.test(f)).map(async f=>[f,(await readFile('web/vendor/'+f)).toString()])));
const vendorWasm=Object.fromEntries(await Promise.all((await readdir('web/vendor')).filter(f=>f.endsWith('.wasm')).map(async f=>[f,(await readFile('web/vendor/'+f)).toString('base64')])));
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js',worker.toString()
 .replace('/*__AUTH__*/',()=>auth.toString())
 .replace('/*__OCR_API__*/',()=>ocr.toString())
 .replace('/*__OFFER_API__*/',()=>offers.toString())
 .replace('/*__WORK_API__*/',()=>workflow.toString())
 .replace('/*__LIFECYCLE_API__*/',()=>lifecycle.toString())
 .replace('/*__COMMERCIAL_API__*/',()=>commercial.toString())
 .replace('/*__KL_API__*/',()=>kl.toString())
 .replace('/*__WISH_API__*/',()=>wish.toString())
 .replace('/*__PI_API__*/',()=>pi.toString())
 .replace('/*__CHAT_API__*/',()=>chat.toString())
 .replace('/*__FILES_API__*/',()=>files.toString())
 .replace('__CHAT_JS_ASSET__',()=>JSON.stringify(chatJs.toString()))
 .replace('__UPLOAD_JS_ASSET__',()=>JSON.stringify(uploadJs.toString()))
 .replace('__PDFPICK_JS_ASSET__',()=>JSON.stringify(pickJs.toString()))
 .replace('__PI_HTML_ASSET__',()=>JSON.stringify(piPage.toString()))
 .replace('/*__TRIPS_API__*/',()=>trips.toString()+'\n'+notify.toString())
 .replace('__HTML_ASSET__',()=>JSON.stringify(html.toString()))
 .replace('__VENDOR_ASSETS__',()=>JSON.stringify(vendorLibs))
 .replace('__VENDOR_WASM__',()=>JSON.stringify(vendorWasm))
 .replace('__ARTWORK_ASSETS__',()=>JSON.stringify(artwork))
 .replace('__ICON_ASSETS__',()=>JSON.stringify(icons))
 .replace('__LOGIN_ASSETS__',()=>JSON.stringify(loginAssets))
 .replace('__SAMPLE_ASSET__',()=>JSON.stringify(sample.toString('base64'))));
