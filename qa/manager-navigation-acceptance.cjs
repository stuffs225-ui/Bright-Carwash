// Isolated browser acceptance. All owner, Supabase, and vehicle responses are synthetic.
const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
(async()=>{
 const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
 try {
  const context = await browser.newContext({...devices["iPhone 13"],colorScheme:"dark",serviceWorkers:"block"});
  const user={id:"11111111-1111-4111-8111-111111111111",email:"manager@example.test"};
  const requests={catalog:0,finance:0,expenses:0};
  await context.addInitScript(({user})=>{
   localStorage.setItem("sb-placeholder-auth-token",JSON.stringify({
    access_token:"synthetic-access",refresh_token:"synthetic-refresh",
    expires_at:Math.floor(Date.now()/1000)+3600,user
   }));
  },{user});
  await context.route("https://placeholder.supabase.co/**",async route=>{
   const url=new URL(route.request().url());
   let json=[];
   if(url.pathname.endsWith("/auth/v1/user"))json=user;
   if(url.pathname.endsWith("/app_members"))json={role:"manager",active:true};
   if(url.pathname.endsWith("/entries"))requests.finance++;
   if(url.pathname.endsWith("/expenses"))requests.expenses++;
   await route.fulfill({json,headers:{"content-range":"*/0"}});
  });
  await context.route("**/api/worker-links/**",async route=>{
   const op=route.request().postDataJSON()?.op;
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith("/catalog")){
    requests.catalog++;
    return route.fulfill({json:{label:"اختبار",presets:[],addons:[]}});
   }
   if(path.endsWith("/summary"))return route.fulfill({json:{days:[]}});
   if(op==="today_summary")return route.fulfill({json:{ok:true,today:"2026-12-01",counts:{washing:0,ready:0,delivered:0},cash:0,card:0,crew:0}});
   return route.fulfill({json:{reportedDates:[]}});
  });
  const page=await context.newPage();
  const nav=page.getByRole("navigation",{name:"الصفحات الرئيسية"});
  const registration=nav.getByRole("button",{name:"تسجيل سيارة",exact:true});
  const settings=nav.getByRole("button",{name:"الإعدادات",exact:true});
  const expenses=nav.getByRole("button",{name:"المصروفات",exact:true});
  const input=page.getByPlaceholder("ملاحظات عن السيارة");
  await page.goto("http://localhost:3000/");
  await page.getByRole("button",{name:"سيارة صغيرة",exact:true}).waitFor();
  assert.equal(await registration.getAttribute("aria-current"),"page");
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await page.getByText("معلومات إضافية (اختيارية)").click();
  await input.fill("draft remains in memory");
  await page.waitForFunction(()=>document.querySelector('[aria-label="المصروفات والمخزون"]'));
  assert.ok(requests.finance>=1&&requests.expenses>=1,"Dashboard and expenses start fetching before navigation");
  await expenses.click();
  await registration.click();
  assert.equal(await input.inputValue(),"draft remains in memory");
  assert.equal(requests.catalog,1);
  await settings.click();
  await page.getByRole("button",{name:"داكن",exact:true}).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
  await page.goto("http://localhost:3000/");
  await settings.waitFor();
  await page.getByRole("button",{name:"داكن",exact:true}).waitFor();
  assert.equal(await settings.getAttribute("aria-current"),"page");
  assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
  console.log("Manager defaults, background data, mounted draft, and saved tab and theme passed.");
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
