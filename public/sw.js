/* Shared worker registration: cache a public, token-free Next.js shell and its
 * public build assets only. Never cache worker capability URLs, authenticated
 * HTML, API responses or financial rows. IndexedDB outbox is not changed.
 */
const ASSETS_CACHE="carwash-static-v6";
const OFFLINE_CACHE="carwash-offline-shell-v26-unified-worker";
const WORKER_APP="/w/offline";
const FALLBACK="/offline.html";

function isUsableAsset(response,destination){
 if(!response||!response.ok||response.redirected||response.type==="opaque")return false;
 const mime=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
 if(destination==="script")return /^(application|text)\/(javascript|ecmascript|x-javascript)$/.test(mime);
 if(destination==="style")return mime==="text/css";
 if(destination==="image")return mime.startsWith("image/");
 if(destination==="font")return mime.startsWith("font/")||["application/font-woff","application/font-woff2","application/vnd.ms-fontobject","application/octet-stream"].includes(mime);
 return false;
}
function publicRequest(path){return new Request(new URL(path,self.location.origin),{credentials:"omit",cache:"reload",redirect:"error"});}
function isPublicHTML(response){return response&&response.ok&&!response.redirected&&(response.headers.get("content-type")||"").includes("text/html");}
async function cacheWorkerApp(){
 const cache=await caches.open(OFFLINE_CACHE),assets=await caches.open(ASSETS_CACHE);
 const response=await fetch(publicRequest(WORKER_APP));
 if(!isPublicHTML(response))throw Error("Public worker app unavailable");
 const html=await response.clone().text();
 // Only executable public hashed Next assets. Reject cross-origin URLs and
 // do not persist the worker link or API payloads.
 const paths=new Set();
 for(const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)){
  const url=new URL(match[1].replace(/&amp;/g,"&"),self.location.origin);
  if(url.origin===self.location.origin&&url.pathname.startsWith("/_next/static/")&&/\.(js|css)$/.test(url.pathname))paths.add(url.pathname+url.search);
 }
 if(!paths.size)throw Error("Public worker app assets missing");
 await Promise.all([...paths].map(async path=>{
  const destination=new URL(path,self.location.origin).pathname.endsWith(".css")?"style":"script";
  const existing=await assets.match(path);
  if(isUsableAsset(existing,destination))return;
  const res=await fetch(publicRequest(path));
  if(!isUsableAsset(res,destination))throw Error("Worker asset unavailable");
  await assets.put(path,res);
 }));
 // Commit the shell only after all its required assets exist.
 await cache.put(WORKER_APP,response);
}
self.addEventListener("install",event=>{
 event.waitUntil(Promise.all([
  caches.open(OFFLINE_CACHE).then(cache=>cache.addAll([FALLBACK,"/offline-manager.html","/worker-offline.js","/locales/ar.json","/locales/en.json","/locales/ha-NG.json"])),
  cacheWorkerApp()
 ]).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>(key.startsWith("carwash-static-")||key.startsWith("carwash-offline-shell-"))&&key!==ASSETS_CACHE&&key!==OFFLINE_CACHE).map(key=>caches.delete(key))
 )).then(()=>self.clients.claim()));
});
const noStore={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
function workerRedirect(){
 // No capability is embedded or stored in this response. Fragment is kept
 // by the browser and not sent with the generic document request.
 return new Response('<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"></head><body><script>location.replace("/w/offline#"+location.pathname.split("/").pop())</script></body></html>',{headers:noStore});
}
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(url.origin!==self.location.origin||request.method!=="GET")return;
 if(request.mode==="navigate"&&/^\/w\/[a-f0-9]{64}$/.test(url.pathname)){
  event.respondWith(fetch(request).catch(()=>workerRedirect()));
  return;
 }
 if(request.mode==="navigate"&&url.pathname===WORKER_APP){
  event.respondWith((async()=>{
   try{
    const response=await fetch(request);
    if(isPublicHTML(response)){// Refresh only through the token-free installer; avoid mixing build versions.
     return response;
    }
    throw Error("Worker app unavailable");
   }catch{
    const cache=await caches.open(OFFLINE_CACHE);
    return (await cache.match(WORKER_APP))||Response.error();
   }
  })());return;
 }
 if(url.pathname.startsWith("/locales/")&&["/locales/ar.json","/locales/en.json","/locales/ha-NG.json"].includes(url.pathname)){
  event.respondWith(caches.open(OFFLINE_CACHE).then(async cache=>(await cache.match(url.pathname))||fetch(request)));return;
 }
 if(url.pathname==="/worker-offline.js"&&request.destination==="script"&&!request.headers.has("authorization")&&!request.headers.has("cookie")){
  event.respondWith(caches.open(OFFLINE_CACHE).then(async cache=>(await cache.match("/worker-offline.js"))||fetch(request)));return;
 }
 // Keep the existing manager offline workflow intact.
 if(request.mode==="navigate"&&url.pathname==="/"){
  event.respondWith(fetch(request).catch(async()=>{
   const cache=await caches.open(OFFLINE_CACHE);
   return (await cache.match("/offline-manager.html"))||Response.error();
  }));return;
 }
 const publicHashedAsset=url.pathname.startsWith("/_next/static/")&&["script","style","font","image"].includes(request.destination);
 if(!publicHashedAsset||request.headers.has("authorization")||request.headers.has("cookie"))return;
 event.respondWith(caches.open(ASSETS_CACHE).then(async cache=>{
  const existing=await cache.match(request);
  if(isUsableAsset(existing,request.destination))return existing;
  if(existing)await cache.delete(request).catch(()=>{});
  const response=await fetch(request);
  if(isUsableAsset(response,request.destination))await cache.put(request,response.clone()).catch(()=>{});
  return response;
 }));
});
