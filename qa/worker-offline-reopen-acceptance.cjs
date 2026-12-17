// Actual Chromium service worker, no mock HTML. All API data is synthetic.
const {chromium,devices}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"allow"});
 const token="b".repeat(64),url="http://localhost:3000/w/"+token,preset={id:"11111111-1111-4111-8111-111111111111",car_type:"سيارة صغيرة",service_type:"غسيل كامل",amount:25};
 const accepted=new Map();let attempts=0,allowReceipt=false;
 await context.addInitScript(()=>localStorage.setItem("bright_carwash_worker_lang_v1","en"));
 await context.route("**/api/worker-links/**",async route=>{const u=route.request().url();if(u.endsWith("/photo"))return route.fulfill({json:{ok:true,photoAvailable:true}});const body=route.request().postDataJSON();let json={};
  if(u.endsWith("/catalog"))json={label:"QA",presets:[preset],addons:[],manualServiceEnabled:true};
  else if(u.endsWith("/record")){attempts++;accepted.set(body.mutationId,body);json=!allowReceipt?{ok:false}:{ok:true,id:body.mutationId};}
  else if(u.endsWith("/summary"))json={days:[],matchedRegistrationIds:[]};
  else if(u.endsWith("/active"))json={cars:[]};
  await route.fulfill({json});
 });
 let page=await context.newPage();await page.goto(url);
 await page.getByRole("heading",{name:/Register cars/}).waitFor();
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await page.waitForFunction(async()=>!!(await caches.match("/w/offline")));
 const cached=await page.evaluate(async()=>{const keys=await caches.keys();const paths=[];for(const k of keys){for(const r of await(await caches.open(k)).keys())paths.push(new URL(r.url).pathname);}return paths;});assert.ok(cached.includes("/w/offline"));assert.ok(!cached.includes("/w/"+token));
 await page.waitForFunction(async()=>{const req=indexedDB.open("bright-carwash-worker-encrypted-outbox-v1",2);return new Promise(resolve=>{req.onsuccess=()=>{const d=req.result,g=d.transaction("catalogs","readonly").objectStore("catalogs").count();g.onsuccess=()=>{d.close();resolve(g.result>0);};};req.onerror=()=>resolve(false);});});
 await context.setOffline(true);await page.close();
 page=await context.newPage();await page.goto(url);
 await page.getByRole("heading",{name:/Register cars/}).waitFor();
 // Chromium can reuse the original document from its own navigation cache.
 // Either document must mount the identical React controls. Explicitly open
 // the uncached, token-free shell as well while the network remains offline.
 assert.equal(await page.evaluate(()=>navigator.onLine),false);
 await page.getByTestId("worker-main-tabs").waitFor();
 if(new URL(page.url()).pathname!=="/w/offline")await page.goto("http://localhost:3000/w/offline#"+token);
 await page.getByTestId("worker-main-tabs").waitFor();
 assert.equal(new URL(page.url()).pathname,"/w/offline");
 assert.equal(await page.evaluate(()=>navigator.onLine),false);
 await page.getByTestId("worker-main-tabs").waitFor();assert.equal(await page.locator("#worker-settings-tab").count(),0);await page.getByRole("button",{name:"Small car",exact:true}).click();
 // The browser may reuse the application shell and hashed assets instead of
 // the public fallback; both must support durable offline registration.
 if(await page.getByTestId("fixed-price-grid").count())await page.getByTestId("fixed-price-grid").locator('[data-price="25"]').click();
  else if(await page.getByTestId("service-choices").count())await page.getByTestId("service-choices").getByRole("button",{name:/Full wash/}).first().click();
 else if(await page.locator("#preset").count())await page.locator("#preset").selectOption(preset.id);
 await page.getByRole("button",{name:"Register car",exact:true}).click();assert.equal(await page.getByRole("dialog").count(),0);assert.ok(await page.locator("[data-payment-attention=true]").count());
 await page.locator('button[data-method="cash"]').first().click();
 await page.getByRole("button",{name:"Register car",exact:true}).click();
 await page.getByTestId("registration-confirm").click();assert.ok(await page.locator("[data-photo-attention=true]").count());assert.equal(await page.getByTestId("registration-confirm").getAttribute("data-photo-required"),"true");
 const jpeg=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=100;c.height=100;c.getContext("2d").fillRect(0,0,100,100);return c.toDataURL("image/jpeg").split(",")[1];}),"base64");
 await page.getByTestId("registration-photo-file").setInputFiles({name:"car.jpg",mimeType:"image/jpeg",buffer:jpeg});await page.getByTestId("registration-captured-photo").waitFor();
 await page.getByTestId("registration-confirm").click();
 await page.getByText("Saved on this device; waiting for registration confirmation.",{exact:true}).waitFor();
 const getRows=()=>page.evaluate(async()=>{const req=indexedDB.open("bright-carwash-worker-encrypted-outbox-v1",2);return new Promise((resolve,reject)=>{req.onsuccess=()=>{const d=req.result,g=d.transaction("records","readonly").objectStore("records").getAll();g.onsuccess=()=>{d.close();resolve(g.result);};g.onerror=()=>reject(g.error);};req.onerror=()=>reject(req.error);});});
 const before=await getRows();assert.equal(before.length,1);assert.ok(before[0].cipher.length>0);assert.equal(accepted.size,0);
 await page.close();page=await context.newPage();await page.goto(url);
 await page.getByRole("heading",{name:/Register cars/}).waitFor();await page.getByTestId("worker-main-tabs").waitFor();assert.equal((await getRows())[0].id,before[0].id);
 await context.setOffline(false);
 // First HTTP 200 with no valid receipt must retain the operation. Automatic retry
 // after the backoff must use the very same mutation ID.
 for(let i=0;i<300&&attempts<1;i++)await page.waitForTimeout(100);
 assert.ok(attempts>=1);assert.equal((await getRows()).length,1);
 await page.evaluate(async()=>{await navigator.serviceWorker.register("/sw-upgrade-qa.js",{scope:"/"});});
 await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith("/sw-upgrade-qa.js"));
 const upgraded=await getRows();assert.equal(upgraded.length,1);assert.equal(upgraded[0].id,before[0].id);assert.deepEqual(upgraded[0].cipher,before[0].cipher);allowReceipt=true;
 for(let i=0;i<350&&(await getRows()).length>0;i++)await page.waitForTimeout(100);
 assert.equal((await getRows()).length,0);assert.equal(accepted.size,1);assert.ok(accepted.has(before[0].id));assert.equal(accepted.get(before[0].id).cash,25);
 await browser.close();console.log("REAL SERVICE WORKER: offline close/reopen, actual service-worker upgrade retaining encrypted record, and same-ID confirmed automatic retry passed");
})().catch(e=>{console.error(e);process.exit(1)});
