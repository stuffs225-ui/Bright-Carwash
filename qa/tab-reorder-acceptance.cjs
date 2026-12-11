const {chromium,webkit,devices}=require("playwright");const assert=require("node:assert/strict");
(async()=>{const browser=await (process.env.BROWSER==="webkit"?webkit:chromium).launch({headless:true});try{
 const context=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"block"});const page=await context.newPage();
 await page.goto("http://localhost:3000/qa-tabs-test");const main=page.getByTestId("qa-main"),inner=page.getByTestId("qa-inner");
 await main.locator("button").first().waitFor();
 const ids=nav=>nav.locator("button").evaluateAll(els=>els.map(e=>e.dataset.reorderId));
 async function drag(nav,from,to){const source=nav.locator('[data-reorder-id="'+from+'"]'),target=nav.locator('[data-reorder-id="'+to+'"]');const a=await source.boundingBox(),b=await target.boundingBox();if(process.env.BROWSER!=="webkit"){const cdp=await context.newCDPSession(page);const x=a.x+a.width/2,y=a.y+a.height/2,tx=b.x+b.width/2,ty=b.y+b.height/2;await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});await page.waitForTimeout(2100);for(let i=1;i<=6;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+(tx-x)*i/6,y:y+(ty-y)*i/6}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();return;}await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(2100);await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:6});await page.mouse.up();}
 assert.deepEqual(await ids(main),["car","dashboard","expenses","workers","settlement","settings"]);
 await main.locator('[data-reorder-id="dashboard"]').tap();assert.equal(await page.getByTestId("selected").innerText(),"dashboard:daily");
 await drag(main,"car","workers");assert.deepEqual(await ids(main),["workers","dashboard","expenses","car","settlement","settings"]);assert.equal(await page.getByTestId("selected").innerText(),"dashboard:daily");
 await drag(inner,"daily","monthly");assert.deepEqual(await ids(inner),["monthly","daily"]);assert.equal(await page.getByTestId("selected").innerText(),"dashboard:daily");
 await page.reload();await page.waitForFunction(()=>document.querySelector('[data-testid="qa-main"] button')?.getAttribute("data-reorder-id")==="workers");assert.deepEqual(await ids(main),["workers","dashboard","expenses","car","settlement","settings"]);assert.deepEqual(await ids(inner),["monthly","daily"]);
 await main.locator('[data-reorder-id="car"]').tap();assert.equal(await page.getByTestId("selected").innerText(),"car:daily");
 console.log("TAB REORDER: DEFAULT, TAP, HOLD, SWAP, INDEPENDENT GROUPS, PERSISTENCE PASSED");
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
