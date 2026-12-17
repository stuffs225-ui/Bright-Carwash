const {webkit,devices}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
(async()=>{
 const browser=await webkit.launch({headless:true});
 const context=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"block"});
 const page=await context.newPage(),token="a".repeat(64),origin="http://localhost:3000",url=origin+"/w/"+token;
 const preset={id:"11111111-1111-4111-8111-111111111111",car_type:"سيارة صغيرة",service_type:"غسيل كامل",amount:25};
 let fail=false;const sent=[];
 await context.route("**/api/worker-links/**",async route=>{
  const u=route.request().url();if(fail)return route.abort("internetdisconnected");
  let json={};if(u.endsWith("/catalog"))json={label:"QA",presets:[preset],addons:[],manualServiceEnabled:true};
  else if(u.endsWith("/summary"))json={days:[],matchedRegistrationIds:[]};
  else if(u.endsWith("/active"))json={cars:[],matchedRegistrationIds:[]};
  else if(u.endsWith("/photo"))json={ok:true};
  else if(u.endsWith("/record")){sent.push(route.request().postDataJSON());json={ok:true,id:sent.at(-1).mutationId};}
  await route.fulfill({json});
 });
 await page.goto(url);await page.getByTestId("worker-main-tabs").waitFor();
 await page.getByRole("button",{name:"Hausa",exact:true}).click();await page.getByRole("heading",{name:/Rijistar motoci/}).waitFor();
 await page.waitForFunction(async()=>{const r=indexedDB.open("bright-carwash-worker-encrypted-outbox-v1",2);return new Promise(resolve=>{r.onsuccess=()=>{const db=r.result,q=db.transaction("catalogs","readonly").objectStore("catalogs").count();q.onsuccess=()=>{db.close();resolve(q.result>0);};};});});
 fail=true;await page.goto(origin+"/w/offline#"+token);await page.getByRole("heading",{name:/Rijistar motoci/}).waitFor();await page.getByTestId("worker-main-tabs").waitFor();
 await page.getByTestId("worker-settings-tab").click();await page.getByTestId("worker-pref-sunlight").click();assert.equal(await page.locator("html").getAttribute("data-worker-sun"),"true");
 await page.getByRole("button",{name:"English",exact:true}).click();await page.getByTestId("worker-main-tabs").getByRole("button",{name:/Register cars/}).click();
 await page.getByRole("button",{name:"Small car",exact:true}).click();await page.getByTestId("fixed-price-grid").locator("[data-price='25']").click();
 await page.getByRole("button",{name:"Register car",exact:true}).click();assert.equal(await page.getByTestId("payment-section").getAttribute("data-payment-attention"),"true");
 await page.locator("[data-method=card]").first().click();await page.getByRole("button",{name:"Register car",exact:true}).click();await page.getByTestId("registration-confirm").click();assert.equal(await page.getByTestId("registration-confirm").getAttribute("data-photo-required"),"true");
 const jpeg=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=100;c.height=100;c.getContext("2d").fillRect(0,0,100,100);return c.toDataURL("image/jpeg").split(",")[1];}),"base64");
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"bright-unified-"));const photo=path.join(dir,"car.jpg");fs.writeFileSync(photo,jpeg);
 await page.getByTestId("registration-photo-file").setInputFiles(photo);await page.getByTestId("registration-captured-photo").waitFor();await page.getByTestId("registration-confirm").click();
 await page.getByText("Saved on this device; waiting for registration confirmation.",{exact:true}).waitFor();
 const rows=()=>page.evaluate(async()=>{const r=indexedDB.open("bright-carwash-worker-encrypted-outbox-v1",2);return new Promise(resolve=>{r.onsuccess=()=>{const db=r.result,q=db.transaction("records","readonly").objectStore("records").getAll();q.onsuccess=()=>{db.close();resolve(q.result);};};});});
 const before=await rows();assert.equal(before.length,1);assert.ok(before[0].cipher.length>0);assert.equal(sent.length,0);
 await page.reload();await page.getByTestId("worker-main-tabs").waitFor();assert.equal((await rows())[0].id,before[0].id);assert.equal(await page.locator("html").getAttribute("dir"),"ltr");
 fail=false;await page.evaluate(()=>window.dispatchEvent(new Event("online")));for(let i=0;i<300&&(await rows()).length;i++)await page.waitForTimeout(100);
 assert.equal((await rows()).length,0);assert.equal(new Set(sent.map(p=>p.mutationId)).size,1);assert.equal(sent[0].mutationId,before[0].id);assert.equal(sent[0].card,25);
 fs.rmSync(dir,{recursive:true,force:true});await browser.close();console.log("Shared React worker shell: settings, language, mandatory photo and encrypted replay passed");
})().catch(e=>{console.error(e);process.exit(1)});
