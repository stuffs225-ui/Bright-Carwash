// Real manager components, fake network and session only. No production data or writes.
const {chromium,webkit,devices}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
(async()=>{
 const browser=await(process.env.BROWSER==="webkit"?webkit:chromium).launch({headless:true});
 const context=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"block"});
 const id="22222222-2222-4222-8222-222222222222",exp=Math.floor(Date.now()/1000)+7200;
 const jwt=[Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),Buffer.from(JSON.stringify({sub:id,exp,role:"authenticated",aud:"authenticated"})).toString("base64url"),"synthetic"].join(".");
 const user={id,aud:"authenticated",role:"authenticated",email:"qa@example.invalid",app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
 const session={access_token:jwt,refresh_token:"qa-only",expires_at:exp,expires_in:7200,token_type:"bearer",user};
 await context.addInitScript(s=>{localStorage.setItem("sb-placeholder-auth-token",JSON.stringify(s));if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,"getUserMedia",{configurable:true,value:async()=>{throw new DOMException("Synthetic permission denied","NotAllowedError");}});},session);
 const page=await context.newPage();let errors=[];const expenseWrites=[],correctionWrites=[],archiveWrites=[];
 const snapshots={},timings={};
 const capture=async(name,locator)=>{if(!process.env.CLEAN_CORE_PARITY)return;await locator.waitFor({state:"visible"});await page.evaluate(()=>document.fonts.ready);const shot=await locator.screenshot({animations:"disabled",caret:"hide"});snapshots[name]=createHash("sha256").update(shot).digest("hex");};page.on("pageerror",e=>errors.push(e.message));
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh"}).format(new Date());
 const yesterday=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 const preset={id:"11111111-1111-4111-8111-111111111111",car_type:"سيارة صغيرة",service_type:"غسيل كامل",amount:25,active:true,sort_order:1};
 let oilFixture=false;
 const entry={id:"33333333-3333-4333-8333-333333333333",business_date:today,car_type:"سيارة صغيرة",service_type:"غسيل كامل",cash_paid:25,card_paid:0,gross:25,discount_amount:0,collection_source:"direct",addon_ids:[],one_time_service_name:null,one_time_base_price:null,occurred_at:today+"T12:00:00+03:00",updated_at:new Date().toISOString(),deleted_at:null};
 const earlierMonth=Date.parse(today.slice(0,7)+"-01T12:00:00Z")-86400000;
 const earlier=new Date(earlierMonth).toISOString().slice(0,10);
 const expenses=[{id:"exp-1",expense_type:"اخرى",amount:80,notes:"اختبار شراء أدوات",occurred_at:today+"T09:00:00+03:00",payment_source:"cash"},{id:"exp-2",expense_type:"اخرى",amount:50,notes:"اختبار رسوم أخرى",occurred_at:today+"T10:00:00+03:00",payment_source:"bank"},{id:"exp-3",expense_type:"كهرباء",amount:105,notes:"اختبار فاتورة الكهرباء",occurred_at:today+"T11:00:00+03:00"},{id:"exp-4",expense_type:"اخرى",amount:20,notes:"اختبار الشهر السابق",occurred_at:earlier+"T12:00:00+03:00"}].map(e=>({...e,deleted_at:null,updated_at:new Date().toISOString()}));
 const payroll={startsOn:yesterday,opening:0,earned:40,wages:10,bonusTotal:30,paid:50,balance:-10,days:[{date:today,cars:1,earned:10,status:"open"}],payments:[{id:"44444444-4444-4444-8444-444444444444",date:today,cash:50,bank:0,at:new Date().toISOString()}],bonuses:[{id:"55555555-5555-4555-8555-555555555555",date:today,amount:30,reason:"مكافأة اختبار",at:new Date().toISOString(),paid:30}]};
 const cors={"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"*","access-control-expose-headers":"content-range","content-type":"application/json"};
 await page.route("https://placeholder.supabase.co/**",async route=>{
  const req=route.request(),u=new URL(req.url());if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
  if(u.pathname==="/auth/v1/user")return route.fulfill({headers:cors,json:user});
  if(req.method()==="POST"&&u.pathname==="/rest/v1/expenses"){expenseWrites.push(req.postDataJSON());return route.fulfill({status:201,headers:cors,body:""});}
  if(req.method()==="POST"&&u.pathname==="/rest/v1/rpc/carwash_correct_payment"){const p=req.postDataJSON();correctionWrites.push(p);entry.cash_paid=p.p_method==="card"?0:entry.gross;entry.card_paid=p.p_method==="card"?entry.gross:0;entry.collection_source=p.p_method==="oil"?"oil_invoice":"direct";return route.fulfill({headers:cors,json:{ok:true,id:entry.id,day:today}});}
  if(req.method()==="POST"&&u.pathname==="/rest/v1/rpc/carwash_archived_vehicle_impact"){const p=req.postDataJSON();return route.fulfill({headers:cors,json:{day:p.p_day,day_status:"approved",period:p.p_day.slice(0,7),month_status:"open",month_version:0,cars:1,cash:25,card:0,add_cash:p.p_cash,add_card:p.p_card,crew_delta:10,settlement_exists:false,cash_difference_after:null,card_difference_after:null}});}
  if(req.method()==="POST"&&u.pathname==="/rest/v1/rpc/carwash_add_archived_oil"){const p=req.postDataJSON();archiveWrites.push(p);return route.fulfill({headers:cors,json:{ok:true,day:p.p_day,period:p.p_day.slice(0,7),month_reapproved:false,month_version:0,crew_delta:10,settlement_exists:false}});}
  if(req.method()!=="GET"&&req.method()!=="HEAD")return route.fulfill({status:403,headers:cors,json:{message:"synthetic reads only"}});
  const table=u.pathname.split("/").pop();let rows=table==="expenses"?expenses:table==="entries"?(oilFixture?[entry,{...entry,id:"33333333-3333-4333-8333-333333333334",cash_paid:20,card_paid:0,gross:20,collection_source:"oil_invoice"}]:[entry]):table==="entry_presets"?[preset]:table==="carwash_days"?[{business_date:today,status:"open"},{business_date:yesterday,status:"approved"}]:table==="crew_shift_bonuses"?[{id:payroll.bonuses[0].id,shift_date:today,amount:30,reason:"مكافأة اختبار",created_at:new Date().toISOString(),deleted_at:null}]:[];
  if(table==="entries"&&u.searchParams.get("id")?.startsWith("eq."))rows=rows.filter(r=>r.id===u.searchParams.get("id").slice(3));
  if(table==="carwash_days"&&u.searchParams.get("business_date")?.startsWith("eq."))rows=rows.filter(r=>r.business_date===u.searchParams.get("business_date").slice(3));
  return route.fulfill({headers:{...cors,"content-range":rows.length?"0-"+(rows.length-1)+"/"+rows.length:"*/0"},json:rows});
 });
 await page.route("**/api/worker-links/**",async route=>{
  const u=new URL(route.request().url());let data={};
  if(u.pathname.endsWith("/catalog"))data={label:"QA",presets:[preset],addons:[],discountLimit:0,manualServiceEnabled:true};
  if(u.pathname.endsWith("/summary"))data={today,days:[{date:today,status:"open",cars:1,cash:25,card:0,crew:10,undelivered:0}]};
  if(u.pathname.endsWith("/active")&&route.request().postDataJSON()?.op==="registration_sources")data={ok:true,sources:{[entry.id]:"manager","33333333-3333-4333-8333-333333333334":"worker"},corrections:{}};
  else if(u.pathname.endsWith("/active"))data={ok:true,cars:[],todaySummary:{ok:true,today,counts:{washing:0,ready:0,delivered:1},cash:25,card:0,crew:10,cars:1,truncated:false}};
  if(u.pathname.endsWith("/payroll")){
   data={statement:payroll};
   if(route.request().postDataJSON()?.token==="qa-worker-only"){
    const last=new Date(Date.parse(today.slice(0,7)+"-01T12:00:00Z")-86400000).toISOString().slice(0,10);
    data={statement:{startsOn:last,opening:0,earned:100,paid:70,balance:30,days:[{date:last,cars:8,earned:80,status:"approved"},{date:today,cars:2,earned:20,status:"open"}],bonuses:[],payments:[{id:"old-pay",date:last,cash:40,bank:30,at:last+"T12:00:00Z"}]}};
   }
  }
  if(u.pathname.endsWith("/day-report"))data={reportedDates:[],report:null,corrections:[],correctionsReady:true};
  await route.fulfill({json:data});
 });
 await page.route("**/api/manager-analytics-assumptions",route=>route.fulfill({json:{config:{materials:{},plans:[]}}}));
 await page.route("**/api/manager-overview",route=>route.fulfill({json:{alerts:[],todayStatus:null}}));
 const go=async(key,selector)=>{const started=Date.now();await page.getByTestId("qa-page-"+key).click();await selector.waitFor({state:"visible"});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+4);assert.equal(overflow,false,key+" overflows viewport");timings[key]=Date.now()-started;};
 await page.goto("http://localhost:3000/qa-modern-manager");
 await page.getByTestId("registration-action-dock").waitFor();
 // The manager now uses the same vehicle-first flow as the worker. The baseline also supports this path.
 await page.getByTestId("car-type-choices").getByRole("button",{name:"سيارة صغيرة",exact:true}).click();
 if(await page.getByTestId("fixed-price-grid").count())await page.getByTestId("fixed-price-grid").locator('[data-price="25"]').click();else await page.getByTestId("service-choices").getByRole("button",{name:/غسيل كامل/}).first().click();
 const paymentCount=await page.getByTestId("payment-method-choices").getByRole("button").count();assert.equal(paymentCount,3);
 if(!process.env.CLEAN_CORE_PARITY){
  assert.equal(await page.getByTestId("quick-vehicle-services").count(),0);
  assert.equal(await page.locator("[data-testid=payment-method-choices] [data-method=mixed]").count(),0);
  await page.getByTestId("payment-method-choices").scrollIntoViewIfNeeded();
  assert.equal(await page.getByTestId("registration-action-dock").evaluate(el=>getComputedStyle(el).position),"static");
  const choices=page.getByTestId("payment-method-choices");await page.waitForFunction(()=>{const grid=document.querySelector('[data-testid="payment-method-choices"]');if(!grid)return false;const [cash,card,oil]=["cash","card","oil"].map(m=>grid.querySelector("[data-method="+m+"]")?.getBoundingClientRect());return !!(cash&&card&&oil&&Math.abs(cash.y-card.y)<2&&Math.abs(cash.y-oil.y)<2&&Math.abs(oil.width-cash.width)<4);});
  assert.equal(await choices.locator('[data-method=oil]').evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 244, 232)");
  assert.equal(await choices.locator('[aria-pressed="true"]').count(),0);await page.getByTestId("registration-action-dock").getByRole("button",{name:"تسجيل السيارة",exact:true}).click();assert.equal(await page.getByTestId("payment-section").getAttribute("data-payment-attention"),"true");assert.equal(await page.getByRole("dialog").count(),0);
   await choices.locator('[data-method=oil]').click();await page.getByTestId("registration-action-dock").getByRole("button",{name:"تسجيل السيارة",exact:true}).click();
  const dialog=page.getByRole("dialog");await dialog.waitFor();assert.match(await dialog.innerText(),/20/);assert.equal(await dialog.locator('[data-method=oil] svg').count(),1);assert.equal(await dialog.getByTestId('confirmation-payment-row').count(),1);assert.equal(await dialog.getByTestId('confirmation-total').count(),0);await dialog.getByTestId('registration-confirm').click();assert.equal(await dialog.getByTestId('registration-camera').getAttribute('data-photo-attention'),'true');assert.equal(await dialog.getByTestId('registration-confirm').getAttribute('data-photo-required'),'true');await dialog.getByTestId('registration-camera').waitFor();assert.equal(await dialog.getByTestId('registration-take-photo').getAttribute('data-photo-required'),'true');const file=dialog.getByTestId('registration-photo-file');await file.locator('..').waitFor({state:'visible'});const jpeg=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=100;c.height=100;c.getContext("2d").fillRect(0,0,100,100);return c.toDataURL("image/jpeg").split(",")[1];}),"base64");await file.setInputFiles({name:"car.jpg",mimeType:"image/jpeg",buffer:jpeg});await dialog.getByTestId('registration-captured-photo').waitFor();assert.equal(await dialog.getByTestId('registration-confirm').getAttribute('data-photo-required'),'false');await dialog.getByTestId('registration-remove-photo').click();await dialog.getByTestId('registration-confirm').click();assert.equal(await dialog.getByTestId('registration-camera').getAttribute('data-photo-attention'),'true');assert.equal(await dialog.getByTestId('registration-confirm').getAttribute('data-photo-required'),'true');await page.getByTestId("registration-cancel").click();
  console.log("Manager and worker share compact registration, auto-scroll, three tenders and orange oil confirmation");
 }
 await go("dashboard",page.getByRole("button",{name:/إيرادات اليوم/}));await page.getByTestId("executive-analytics").waitFor();const dashboardTabs=page.getByTestId("dashboard-section-tabs");assert.equal(await dashboardTabs.getByRole("button").count(),4);await capture("dashboard-tabs",dashboardTabs);await dashboardTabs.getByRole("button",{name:"الأداء والتحليلات",exact:true}).click();await page.getByText("مقارنة الفترات",{exact:true}).waitFor();assert.equal(await page.getByTestId("dashboard-overview").count(),0);await dashboardTabs.getByRole("button",{name:"الربحية والتكاليف",exact:true}).click();await page.getByLabel("شهر التحليل المالي").waitFor();await page.getByText("نقطة التعادل",{exact:true}).click();await page.getByLabel("الثابت شهريًا").fill("9000");await dashboardTabs.getByRole("button",{name:"التقارير والسجل",exact:true}).click();await page.getByTestId("dashboard-reports").waitFor();await page.getByRole("button",{name:"⬇ تصدير Excel",exact:true}).waitFor();assert.equal(await page.getByTestId("executive-analytics").count(),0);await dashboardTabs.getByRole("button",{name:"الربحية والتكاليف",exact:true}).click();await page.getByText("نقطة التعادل",{exact:true}).click();assert.equal(await page.getByLabel("الثابت شهريًا").inputValue(),"9000");await dashboardTabs.getByRole("button",{name:"نظرة عامة",exact:true}).click();await page.getByRole("button",{name:"تخصيص البطاقات"}).click();
 assert.equal(await page.getByRole("checkbox").count(),4);
 await page.getByRole("button",{name:"تخصيص البطاقات"}).click();
 await page.getByRole("button",{name:/إيرادات اليوم/}).click();await page.getByRole("dialog").waitFor();await page.getByRole("button",{name:"إغلاق",exact:true}).click();await page.getByRole("dialog").waitFor({state:"hidden"});
 for(const [label,summary] of [["الأسبوع","ملخص الأسبوع"],["الشهر","ملخص الشهر"],["السنة","ملخص السنة"]]){
  await page.getByRole("button",{name:new RegExp("إيرادات "+label)}).click();
  await page.getByTestId("period-summary").getByRole("heading",{name:summary,exact:true}).waitFor();
  if(label==="السنة"){await page.getByRole("button",{name:/عرض أيام الشهر/}).first().click();await page.getByTestId("period-summary").getByRole("heading",{name:"ملخص الشهر",exact:true}).waitFor();}
  await page.getByRole("button",{name:/عرض العمليات/}).first().click();
  await page.getByTestId("period-summary").getByRole("heading",{name:"ملخص اليوم",exact:true}).waitFor();
  await page.getByRole("button",{name:"إغلاق",exact:true}).click();await page.getByRole("dialog").waitFor({state:"hidden"});
 }

 await go("expenses",page.getByRole("button",{name:"إضافة مصروف",exact:true}));await page.getByRole("button",{name:"إضافة مصروف",exact:true}).click();await page.getByRole("dialog",{name:"تسجيل مصروف"}).waitFor();
 if(!process.env.CLEAN_CORE_PARITY){
  const form=page.getByRole("dialog",{name:"تسجيل مصروف"});await form.getByRole("button",{name:"كهرباء",exact:true}).click();await form.getByLabel("المبلغ (ر.س)",{exact:true}).fill("105");await form.getByLabel("طريقة دفع المصروف").selectOption("bank");await form.getByRole("button",{name:"حفظ المصروف",exact:true}).click();const duplicate=page.getByRole("dialog",{name:"تأكيد تسجيل المصروف"});await duplicate.waitFor();assert.match(await duplicate.innerText(),/مصروف مشابه/);assert.equal(expenseWrites.length,0);await page.getByTestId("expense-confirmation-cancel").click();await form.getByLabel("المبلغ (ر.س)",{exact:true}).fill("123.45");
  await form.getByRole("button",{name:"حفظ المصروف",exact:true}).click();const confirm=page.getByRole("dialog",{name:"تأكيد تسجيل المصروف"});await confirm.waitFor();assert.match(await confirm.innerText(),/123\.45/);assert.match(await confirm.innerText(),/كهرباء/);assert.match(await confirm.innerText(),/تحويل/);assert.equal(expenseWrites.length,0);
  await page.getByTestId("expense-confirmation-cancel").click();assert.equal(expenseWrites.length,0);assert.equal(await form.getByLabel("المبلغ (ر.س)",{exact:true}).inputValue(),"123.45");
  await form.getByRole("button",{name:"حفظ المصروف",exact:true}).click();await confirm.waitFor();await page.keyboard.press("Escape");await confirm.waitFor({state:"hidden"});assert.equal(expenseWrites.length,0);await form.waitFor();
  await form.getByRole("button",{name:"حفظ المصروف",exact:true}).click();await confirm.waitFor();await page.getByTestId("expense-confirmation-accept").click();await form.waitFor({state:"hidden"});assert.equal(expenseWrites.length,1);assert.equal(expenseWrites[0].amount,123.45);assert.equal(expenseWrites[0].payment_source,"bank");console.log("Expense confirmation: cancel and Escape preserve form, accept inserts exactly once");
 }else await page.getByRole("button",{name:"إغلاق",exact:true}).click();
 await page.getByRole("dialog").waitFor({state:"hidden"});
 assert.equal(await page.getByTestId("expense-section-tabs").getByRole("button").count(),2);
 const expenseTabs=page.getByTestId("expense-section-tabs");await capture("expense-tabs",expenseTabs);const widths=await expenseTabs.getByRole("button").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().width));assert.ok(Math.abs(widths[0]-widths[1])<2);const occupied=widths.reduce((s,n)=>s+n,0),available=(await expenseTabs.boundingBox()).width;assert.ok(occupied>available*.90,"expense tabs must fill the two-column grid");
 assert.equal(await page.getByTestId("expense-section-tabs").getByRole("button",{name:"مراجعة المصروفات"}).count(),0);
 await page.locator("summary").filter({hasText:"توزيع المصروفات حسب النوع"}).click();
 await page.getByRole("button",{name:"تفاصيل مصروفات أخرى",exact:true}).click();
 const cd=page.getByTestId("expense-category-detail");
 await cd.waitFor();
 assert.match(await cd.getByTestId("category-expense-total").innerText(),/130\.00/);
 assert.equal(await cd.getByTestId("category-expense-count").innerText(),"2");
 assert.equal(await cd.getByTestId("category-expense-record").count(),2);await capture("expense-category",cd);
 await cd.getByText("اختبار شراء أدوات",{exact:true}).waitFor();
 assert.equal(await cd.getByText("اختبار فاتورة الكهرباء",{exact:true}).count(),0);
 await cd.getByRole("button",{name:"خلال السنة",exact:true}).click();
 const sameYear=earlier.slice(0,4)===today.slice(0,4);
 assert.match(await cd.getByTestId("category-expense-total").innerText(),sameYear?/150\.00/:/130\.00/);
 assert.equal(await cd.getByTestId("category-expense-record").count(),0);
 await cd.locator('[data-testid="category-month"][data-month="'+today.slice(0,7)+'"]').click();
 assert.equal(await cd.getByTestId("category-expense-record").count(),2);
 await cd.getByRole("button",{name:"خلال الشهر",exact:true}).click();
 await cd.getByLabel("شهر تفاصيل المصروف").selectOption(earlier.slice(0,7));
 assert.match(await cd.getByTestId("category-expense-total").innerText(),/20\.00/);
 await cd.getByText("اختبار الشهر السابق",{exact:true}).waitFor();
 await page.getByRole("button",{name:"إغلاق",exact:true}).click();await page.getByRole("dialog").waitFor({state:"hidden"});
 await page.getByRole("button",{name:"تفاصيل كهرباء",exact:true}).click();
 await cd.getByText("اختبار فاتورة الكهرباء",{exact:true}).waitFor();
 assert.match(await cd.getByTestId("category-expense-total").innerText(),/105\.00/);
 await page.getByRole("button",{name:"إغلاق",exact:true}).click();await page.getByRole("dialog").waitFor({state:"hidden"});
 await page.getByTestId("expense-section-tabs").getByRole("button",{name:"المخزون والمواد"}).click();await page.getByRole("heading",{name:"توقع نفاد المواد"}).waitFor();
 await go("workers",page.getByTestId("crew-section-tabs"));await page.getByTestId("crew-section-tabs").getByRole("button",{name:"أجور الفريق",exact:true}).click();const balance=page.locator(".carwash-inner-panel:not([hidden]) .modern-payroll-balance:visible");await balance.waitFor({state:"visible"});assert.equal(await balance.count(),1);await balance.getByText("زيادة في الصرف",{exact:true}).waitFor();assert.equal(await balance.getAttribute("data-negative"),"true");assert.match(await balance.locator("strong").innerText(),/[-−]/);await capture("manager-payroll-balance",balance);
 await page.getByTestId("crew-section-tabs").getByRole("button",{name:"مكافآت الفريق",exact:true}).click();await page.getByRole("heading",{name:"مكافأة للفريق"}).waitFor();await page.getByText(/سجل المكافآت الإضافية/).click();await page.getByLabel("حالة المكافأة").selectOption("paid");
 oilFixture=!process.env.CLEAN_CORE_PARITY;await go("settlement",page.getByRole("heading",{name:"تقويم الموازنات"}));if(!process.env.CLEAN_CORE_PARITY){await page.getByRole("button",{name:today+" غير معتمد",exact:true}).click();const oil=page.getByTestId("oil-day-breakdown");await oil.waitFor();assert.match(await oil.innerText(),/20/);assert.match(await oil.innerText(),/45/);assert.match(await oil.innerText(),/25/);console.log("Oil invoice source subtotal: 25 ordinary cash + 20 oil = 45 total cash");
 await page.locator("summary").filter({hasText:"العمليات (2)"}).click();
 await page.getByTestId("settlement-selected-details").locator("[data-testid=registration-origin][data-source=manager]").waitFor();await page.getByTestId("settlement-selected-details").locator("[data-testid=registration-origin][data-source=worker]").waitFor();
 await page.getByTestId("settlement-selected-details").getByRole("button",{name:/سيارة صغيرة · غسيل كامل.*25/}).first().click();
 await page.getByRole("button",{name:"تصحيح طريقة الدفع",exact:true}).click();
 const correction=page.getByRole("dialog",{name:"تصحيح طريقة الدفع",exact:true});await correction.getByTestId("correction-payment-choices").waitFor();
 assert.equal(await correction.getByTestId("correction-payment-choices").locator("[data-method=oil]").isDisabled(),true);
 await correction.getByTestId("correction-payment-choices").locator("[data-method=card]").click();
 await correction.getByLabel("سبب التصحيح").fill("خطأ اختيار الدفع أثناء التسجيل");
 await correction.getByRole("button",{name:"مراجعة التصحيح"}).click();
 const cc=page.getByRole("dialog",{name:"تأكيد تصحيح طريقة الدفع"});await cc.waitFor();assert.match(await cc.innerText(),/25/);assert.equal(correctionWrites.length,0);
 await page.getByTestId("financial-confirmation-cancel").click();await correction.getByRole("button",{name:"مراجعة التصحيح"}).click();await cc.waitFor();
 await page.getByTestId("financial-confirmation-accept").click();await correction.waitFor({state:"hidden"});assert.equal(correctionWrites.length,1);assert.equal(correctionWrites[0].p_method,"card");assert.equal(correctionWrites[0].p_entry,entry.id);
 console.log("Payment correction UI confirms fixed total and documented reason");
 await page.route("**/api/worker-links/day-report?date=*",r=>r.fulfill({status:503,json:{error:"Synthetic report unavailable"}}));await page.getByRole("button",{name:yesterday+" معتمد",exact:true}).click();await page.getByTestId("add-archived-vehicle").waitFor({state:"visible"});await page.getByTestId("add-archived-vehicle").click();const archived=page.getByRole("dialog",{name:"إضافة سيارة ليوم معتمد"});await archived.waitFor();await archived.getByTestId("archived-car-types").getByRole("button",{name:"سيارة صغيرة",exact:true}).click();await archived.getByTestId("archived-service-choices").getByRole("button",{name:/غسيل كامل/}).click();await archived.getByTestId("archived-payment-choices").locator("[data-method=oil]").click();assert.match(await archived.innerText(),/20/);await archived.getByLabel("سبب الإضافة المتأخرة").fill("نسينا تسجيل فاتورة الزيت");await archived.getByRole("button",{name:"مراجعة أثر الإضافة"}).click();await archived.getByTestId("archived-vehicle-impact").waitFor();assert.match(await archived.getByTestId("archived-vehicle-impact").innerText(),/فاتورة الزيت/);await archived.getByRole("button",{name:"أوافق — تحديث اليومية والشهر"}).click();await archived.waitFor({state:"hidden"});assert.equal(archiveWrites.length,1);assert.equal(archiveWrites[0].p_cash,20);assert.equal(archiveWrites[0].p_card,0);assert.equal(archiveWrites[0].p_day,yesterday);console.log("Archived oil UI preserves prior date, 20 cash and explicit reviewed impact");await page.unroute("**/api/worker-links/day-report?date=*");}await capture("settlement-tabs",page.getByTestId("settlement-section-tabs"));await page.getByTestId("settlement-section-tabs").getByRole("button",{name:"الموازنة الشهرية"}).click();await page.getByRole("heading",{name:"إقفال واعتماد الشهور"}).waitFor();
 await go("settings",page.getByTestId("settings-control-center"));await capture("settings-heading",page.getByTestId("settings-control-center").locator("section").first());await page.getByLabel("حجم الخط").selectOption("large");assert.equal(await page.locator("html").getAttribute("data-bright-scale"),"large");
 await page.getByLabel("حجم الخط").selectOption("normal");await page.getByLabel("لون الهوية").selectOption("teal");assert.equal(await page.locator("html").getAttribute("data-bright-accent"),"teal");
 await page.getByTestId("qa-sheet").click();await page.getByRole("dialog",{name:"QA modal"}).waitFor();assert.equal(await page.evaluate(()=>document.body.style.overflow),"hidden");await page.getByTestId("qa-sheet-last").focus();await page.keyboard.press("Tab");assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-label")),"إغلاق");await page.keyboard.press("Escape");assert.equal(await page.getByRole("dialog").count(),0);
 await go("worker-payroll",page.getByTestId("worker-monthly-payroll"));
 const wp=page.getByTestId("worker-monthly-payroll");
 await wp.getByText("Earned this month",{exact:true}).waitFor();
 assert.match(await wp.getByText("Earned this month",{exact:true}).locator("..").innerText(),/20\.00/);
 assert.match(await wp.getByText("Received this month",{exact:true}).locator("..").innerText(),/0\.00/);
 const archive=wp.getByRole("region",{name:"Previous months"});
 await archive.getByRole("button").click();
 assert.match(await archive.getByText("Cash",{exact:true}).locator("..").innerText(),/40\.00/);
 assert.match(await archive.getByText("Transfer",{exact:true}).locator("..").innerText(),/30\.00/);
 await archive.getByText("Payment history (1)",{exact:true}).click();
 assert.match(await archive.innerText(),/Cash 40\.00 SAR/);
 await archive.getByRole("button").click();
 assert.equal(await archive.getByText("Payment history (1)",{exact:true}).count(),0);
 if(process.env.CLEAN_CORE_PARITY){fs.mkdirSync(path.dirname(process.env.CLEAN_CORE_PARITY),{recursive:true});fs.writeFileSync(process.env.CLEAN_CORE_PARITY,JSON.stringify({snapshots,timings},null,2));}
 assert.deepEqual(errors,[]);console.log("MODERN MANAGER: six actual page groups, expense sheet, payroll, settings, mobile width and modal keyboard checks passed");
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
