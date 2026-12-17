// Local browser regression with synthetic API fixtures; never targets production.
const {chromium,webkit,devices}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const engine=process.env.BROWSER==='webkit'?webkit:chromium;
 const browser=await engine.launch({headless:true});
 const context=await browser.newContext({...devices['iPhone 13'],serviceWorkers:'block'});
 await context.addInitScript(()=>{
  window.__vibrations=[];window.__cameraTracks=[];window.__fakeCamera=false;window.__successSounds=0;
  const OriginalAudio=window.AudioContext||window.webkitAudioContext;if(OriginalAudio){class QAContext extends OriginalAudio{createOscillator(){const osc=super.createOscillator();const start=osc.start.bind(osc);osc.start=(...args)=>{window.__successSounds++;return start(...args);};return osc;}}Object.defineProperty(window,"AudioContext",{configurable:true,value:QAContext});}
  if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,"getUserMedia",{configurable:true,value:async constraints=>{
   if(!window.__fakeCamera)throw new DOMException("Mock permission denied","NotAllowedError");
   if(constraints.audio!==false||constraints.video.facingMode.ideal!=="environment")throw Error("Incorrect capture constraints");
   const canvas=document.createElement("canvas");canvas.width=240;canvas.height=320;const ctx=canvas.getContext("2d");ctx.fillStyle="#4477aa";ctx.fillRect(0,0,320,240);const stream=canvas.captureStream(5);const track=stream.getVideoTracks()[0];window.__cameraTracks.push(track);ctx.fillStyle="#223344";ctx.fillRect(0,0,150,150);return stream;
  }});Object.defineProperty(navigator,"vibrate",{configurable:true,value:n=>{window.__vibrations.push(n);return true;}});
  Object.defineProperty(navigator,"canShare",{configurable:true,value:p=>p.files?.length===1});
  Object.defineProperty(navigator,"share",{configurable:true,value:async p=>{
   window.__share={name:p.files[0].name,mime:p.files[0].type,caption:p.text,size:p.files[0].size};
  }});
 });
 // Legacy cash/offline test intentionally runs in Arabic; a separate fixture
 // verifies that untouched devices start in Hausa and remembers last choice.
 await context.addInitScript(()=>localStorage.setItem('bright_carwash_worker_lang_v1','ar'));
 const page=await context.newPage();
 const recorded=new Map();let releaseFirst;const firstReceipt=new Promise(resolve=>{releaseFirst=resolve;});let writes=0;let deliveryWrites=0;const correctionWrites=[],photoWrites=[],photos=new Set();const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date());
 const preset={id:'11111111-1111-4111-8111-111111111111',car_type:'سيارة صغيرة',service_type:'غسيل كامل',amount:25};const bigPreset={...preset,id:'11111111-1111-4111-8111-111111111112',car_type:'سيارة كبيرة',amount:30};
 const car={registrationOrigin:'manager',collectionSource:'oil_invoice',id:'22222222-2222-4222-8222-222222222222',carType:'سيارة صغيرة',serviceType:'غسيل كامل',date:today,occurredAt:new Date().toISOString(),cash:20,card:0,updatedAt:new Date().toISOString(),oilAllowed:true,discount:0,phone:'+966500000000',consent:true,status:'washing',photoAvailable:false};
 const confirmedCars=()=>[car,...[...recorded.values()].map(p=>({...car,registrationOrigin:'worker',id:p.mutationId,cash:p.cash,card:p.card,collectionSource:p.collectionSource,occurredAt:p.recordedAt,photoAvailable:photos.has(p.mutationId)}))];
 const totals=()=>{const rows=confirmedCars();return {cars:rows.length,cash:rows.reduce((n,r)=>n+r.cash,0),card:rows.reduce((n,r)=>n+r.card,0),crew:rows.reduce((n,r)=>n+(r.cash+r.card===15?5:10),0)};};
 await page.route('**/api/worker-links/**',async route=>{
  const url=route.request().url();
  if(url.endsWith('/photo')){const raw=route.request().postDataBuffer().toString('latin1'),id=raw.match(/name="entryId"\r\n\r\n([^\r\n]+)/)?.[1],mutation=raw.match(/name="registrationMutationId"\r\n\r\n([^\r\n]+)/)?.[1];assert.ok(id&&recorded.has(id));assert.equal(mutation,id);assert.match(raw,/Content-Type: image\/jpeg/i);photoWrites.push(id);photos.add(id);return route.fulfill({json:{ok:true,photoAvailable:true}});}
  const body=route.request().postDataJSON();let json={};
  if(url.endsWith('/catalog'))json={label:'اختبار اصطناعي',presets:[preset,bigPreset],addons:[],discountLimit:10,manualServiceEnabled:true};
  else if(url.endsWith('/summary'))json={matchedRegistrationIds:(body.registrationIds||[]).filter(id=>recorded.has(id)),days:[{date:today,status:'open',...totals()}],today};
  else if(url.endsWith('/record')){assert.equal(body.photoDataUrl,undefined,'JPEG must not enter financial API');writes++;if(writes===1)await firstReceipt;recorded.set(body.mutationId,body);json={ok:true,id:body.mutationId};}
  else if(url.endsWith('/correction')){
   correctionWrites.push(body);assert.equal(body.entryId,car.id);assert.equal(body.expectedUpdatedAt,car.updatedAt);assert.equal(body.method,'card');assert.equal(body.amount,15);
   car.corrections=[{id:'1',at:new Date().toISOString(),actor:'worker',before:{cash:20,card:0,method:'oil'},after:{cash:0,card:15,method:'card'}}];car.cash=0;car.card=15;car.collectionSource='direct';car.updatedAt=new Date().toISOString();json={ok:true,id:car.id};
  }
  else if(url.endsWith('/active')){
   if(body.op==='today_summary')json={ok:true,today,matchedRegistrationIds:(body.registrationIds||[]).filter(id=>recorded.has(id)),acceptsLocal:true,counts:{washing:car.status==='washing'?1:0,
    ready:car.status==='ready'?1:0,delivered:car.status==='delivered'?1:0},
    ...totals(),truncated:false};
   if(body.op==='share_opened')car.status='ready';
   if(body.op==='delivered'){deliveryWrites++;await new Promise(resolve=>setTimeout(resolve,250));car.status='delivered';}
    // Reproduce slow refresh after delivery acknowledgement.
    if((body.op==='list'||body.op==='daily_list')&&car.status==='delivered')await new Promise(resolve=>setTimeout(resolve,500));
   if(body.op!=='today_summary')
    json=(body.op==='list'||body.op==='daily_list')?{cars:confirmedCars(),openDates:[today],matchedRegistrationIds:(body.registrationIds||[]).filter(id=>recorded.has(id)),todaySummary:{ok:true,today,counts:{washing:1,ready:0,delivered:0},...totals(),truncated:false,acceptsLocal:true,matchedRegistrationIds:(body.registrationIds||[]).filter(id=>recorded.has(id))},readyMessage:'سيارتك جاهزة للاستلام'}:body.op==='delivered'?{ok:true,status:'delivered'}:body.op==='photo'?{ok:true,url:'https://photo.test/'+body.entryId+'.jpg'}:{ok:true};
  }
  await route.fulfill({json});
 });
 await context.route("https://wa.me/**",route=>route.fulfill({status:200,contentType:"text/html",body:"WhatsApp mocked"}));
 const checks=[];
 await context.route("https://photo.test/**",route=>route.fulfill({status:200,contentType:"image/jpeg",body:sample}));
 let sample;
 await page.goto('http://localhost:3000/w/'+'a'.repeat(64));
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).waitFor();
 await page.getByTestId('worker-settings-tab').click();
 const settings=page.getByTestId('worker-settings');await settings.waitFor();assert.equal(await settings.getByTestId('worker-pref-sound').getAttribute('aria-checked'),'true');
 assert.equal(await page.locator('form.modern-registration').isVisible(),false);
 await settings.getByTestId('worker-pref-sunlight').click();await settings.getByTestId('worker-accent-teal').click();await settings.getByTestId('worker-pref-large').click();
 assert.equal(await page.locator('html').getAttribute('data-worker-sun'),'true');assert.equal(await page.locator('html').getAttribute('data-worker-accent'),'teal');
 await settings.getByTestId('worker-pref-sound').click();assert.equal(await settings.getByTestId('worker-pref-sound').getAttribute('aria-checked'),'false');
 await page.reload();await page.getByTestId('worker-settings-tab').click();assert.equal(await settings.getByTestId('worker-pref-sound').getAttribute('aria-checked'),'false');assert.equal(await settings.getByTestId('worker-pref-sunlight').getAttribute('aria-checked'),'true');
 await settings.getByRole('button',{name:'استعادة الإعدادات'}).click();assert.equal(await settings.getByTestId('worker-pref-sound').getAttribute('aria-checked'),'true');
 await page.getByTestId('worker-main-tabs').getByRole('button',{name:/تسجيل السيارات/}).click();
 assert.equal(await page.locator('form.modern-registration').isVisible(),true);assert.equal(await settings.count(),0);
 checks.push('Worker settings separate from registration; default sound, saved preferences, reset');
 sample=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=100;c.height=100;const x=c.getContext("2d");x.fillStyle="#527693";x.fillRect(0,0,100,100);return c.toDataURL("image/jpeg").split(",")[1];}),"base64");
 const fixtureDir=fs.mkdtempSync(path.join(os.tmpdir(),'bright-car-photo-'));const fixturePath=path.join(fixtureDir,'car.jpg');fs.writeFileSync(fixturePath,sample);process.once('exit',()=>fs.rmSync(fixtureDir,{recursive:true,force:true}));
 const capturePhoto=async(forceFile=false)=>{const camera=page.getByTestId('registration-camera');await camera.waitFor();if(forceFile||process.env.BROWSER==='webkit'){await camera.getByTestId('registration-photo-file').locator('..').waitFor({state:'visible'});await camera.getByTestId('registration-photo-file').setInputFiles(fixturePath);}else{await page.getByTestId('registration-take-photo').click();}try{await page.getByTestId('registration-captured-photo').waitFor({state:'visible'});}catch(e){console.error('Camera state',await camera.innerText(),await camera.getByTestId('registration-photo-file').evaluate(el=>({files:el.files?.length,size:el.files?.[0]?.size,type:el.files?.[0]?.type,online:navigator.onLine})));throw e;}assert.match(await page.getByTestId('registration-captured-photo').getAttribute('src'),/^data:image\/jpeg;base64,/);};
 await page.getByTestId('car-type-choices').waitFor({state:'visible'});assert.equal(await page.getByTestId('quick-vehicle-services').count(),0,'Worker quick registration shortcuts must be absent');
 assert.equal(await page.getByTestId('service-choices').count(),0,'Service menu stays hidden before car type selection');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'شاحنة',exact:true}).click();
 await page.getByTestId('service-choices').getByRole('button',{name:'غسيل كامل',exact:true}).click();
 assert.equal(await page.getByLabel(/السعر لهذه السيارة/).inputValue(),'');
 await page.getByLabel(/السعر لهذه السيارة/).fill('55');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة صغيرة',exact:true}).click();
 const priceGrid=page.getByTestId('fixed-price-grid');const amounts=await priceGrid.locator('button').evaluateAll(els=>els.map(e=>e.dataset.price));assert.deepEqual(amounts,['10','15','20','25','30','35','40','45','50']);assert.equal(await priceGrid.locator('[data-price="25"]').getAttribute('aria-pressed'),'true');
 await priceGrid.locator('[data-price="15"]').click();assert.equal(await priceGrid.locator('[data-price="15"]').getAttribute('aria-pressed'),'true');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة كبيرة',exact:true}).click();assert.deepEqual(await priceGrid.locator('button').evaluateAll(els=>els.map(e=>e.dataset.price)),amounts);assert.equal(await priceGrid.locator('[data-price="30"]').getAttribute('aria-pressed'),'true');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة صغيرة',exact:true}).click();assert.equal(await priceGrid.locator('[data-price="25"]').getAttribute('aria-pressed'),'true');
 await page.getByText('أسعار أخرى (34)').click();assert.equal(await page.getByTestId('historical-price-grid').locator('[data-price="130"]').count(),1);await page.getByText('أسعار أخرى (34)').click();
 checks.push('Fixed nine prices, historical choices, switching sizes resets historical default');
 assert.equal(await page.getByTestId('registration-action-dock').evaluate(el=>getComputedStyle(el).position),'static');
 checks.push('Price selection reveals all three payment choices without dock obstruction');
 const dayDetails=page.getByTestId('worker-day').first();
 await dayDetails.waitFor({state:'attached'});
 assert.equal(await page.locator('details[open]').count(),0,'All collapsible sections must start closed');
 await dayDetails.locator('summary').click();
 assert.equal(await dayDetails.evaluate(el=>el.open),true,'Tapping a day opens it');
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await page.waitForTimeout(300);
 assert.equal(await dayDetails.evaluate(el=>el.open),true,'Live summary refresh must preserve manual toggle');
 await dayDetails.locator('summary').click();
 assert.equal(await dayDetails.evaluate(el=>el.open),false,'Tapping again closes the day');
 checks.push('Shared manager and worker day accordions start closed and respect manual toggles');
 assert.equal(await page.getByText('إضافة خاصة لمرة واحدة').count(),0);
 assert.equal(await page.getByText('وافق العميل على استخدام رقمه').count(),0);checks.push('Removed fields absent');
 await page.getByText('معلومات إضافية (اختيارية)').click();
 await page.getByPlaceholder('ملاحظات عن السيارة').fill('مسودة اختبار تحديث الصفحة');
 await page.getByPlaceholder('05XXXXXXXX').fill('0500000000');
 await page.waitForTimeout(700);
 await page.reload();
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).waitFor();
 await page.getByTestId('worker-day').first().waitFor({state:'attached'});
 assert.equal(await page.locator('details[open]').count(),0,'Accordions must reset closed after reload');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة صغيرة',exact:true}).click();
 await page.getByTestId('fixed-price-grid').locator('[data-price="25"]').click();
 await page.getByText('معلومات إضافية (اختيارية)').click();
 assert.equal(await page.getByPlaceholder('ملاحظات عن السيارة').inputValue(),'');
 assert.equal(await page.getByPlaceholder('05XXXXXXXX').inputValue(),'');
 checks.push('Unsubmitted form does not survive reload (owner requirement)');
 const paymentChoices=page.getByTestId('payment-method-choices');
 assert.equal(await paymentChoices.getByRole('button').count(),3);
 assert.equal(await paymentChoices.locator('[data-method=mixed]').count(),0);
 const cashBox=await paymentChoices.locator('[data-method=cash]').boundingBox(),cardBox=await paymentChoices.locator('[data-method=card]').boundingBox(),oilBox=await paymentChoices.locator('[data-method=oil]').boundingBox();assert.ok(Math.abs(cashBox.y-cardBox.y)<2&&Math.abs(cashBox.y-oilBox.y)<2&&Math.abs(oilBox.width-cashBox.width)<4);
 assert.equal(await paymentChoices.locator('[data-method=oil]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 244, 232)');
 for(const key of ['cash','card','oil']){
  const option=paymentChoices.locator('[data-method="'+key+'"]');
  assert.equal(await option.locator('svg[aria-hidden="true"]').count(),2);
  assert.ok((await option.boundingBox()).height>=44,'Payment choices must remain touch-friendly');
 }
 assert.equal(await paymentChoices.locator('[aria-pressed="true"]').count(),0,'No remembered payment after reload');
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();assert.equal(await page.getByTestId('payment-section').getAttribute('data-payment-attention'),'true');assert.equal(await page.getByRole('dialog').count(),0);
 await page.locator('form.modern-registration').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(await page.getByRole('dialog').count(),0);assert.equal(writes,0);
 await paymentChoices.getByRole('button',{name:'شبكة',exact:true}).click();
 assert.equal(await paymentChoices.locator('[data-method="card"]').getAttribute('aria-pressed'),'true');
 assert.equal(await paymentChoices.locator('[aria-pressed="true"]').count(),1);
 assert.equal(await page.locator('.mixed-payment-fields').count(),0);
 checks.push('Three payment methods, orange oil option and selected state');
 if(process.env.BROWSER!=='webkit')await page.evaluate(()=>{window.__fakeCamera=true;});
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();
 await page.getByRole('dialog').waitFor();assert.match(await page.getByRole('dialog').innerText(),/25/);const dialog=page.getByRole('dialog');assert.equal(await dialog.getByTestId('confirmation-payment-row').count(),1);assert.equal(await dialog.getByTestId("confirmation-total").count(),0);assert.equal(await dialog.locator('[data-testid=confirmation-payment-row] strong').count(),1);assert.equal(await dialog.locator('[data-method=cash]').count(),0);assert.equal(await dialog.locator('[data-method=card] svg').count(),1);if(process.env.BROWSER!=='webkit'){await page.getByTestId('registration-take-photo').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-testid=registration-take-photo]')?.disabled);const size=await page.getByTestId('registration-camera-preview').evaluate(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height,expected:(()=>{const p=document.createElement("div");p.style.cssText="position:absolute;visibility:hidden;height:clamp(180px,64dvh,640px)";document.body.append(p);const height=p.getBoundingClientRect().height;p.remove();return height;})(),fit:getComputedStyle(el).objectFit,hidden:getComputedStyle(el.nextElementSibling).display}));assert.ok(size.w>=300&&size.h>=size.expected-2&&size.h>size.w,JSON.stringify(size));assert.equal(size.fit,'cover');assert.equal(size.hidden,'none');}await page.getByTestId('registration-confirm').click();assert.equal(await page.getByTestId('registration-camera').getAttribute('data-photo-attention'),'true');assert.equal(await page.getByTestId('registration-confirm').getAttribute('data-photo-required'),'true');assert.equal(await page.getByTestId('registration-take-photo').getAttribute('data-photo-required'),'true');await capturePhoto();assert.equal(await page.getByTestId('registration-confirm').getAttribute('data-photo-required'),'false');const frame=await page.getByTestId('registration-camera-frame').boundingBox();const image=await page.getByTestId('registration-captured-photo').boundingBox();assert.ok(frame.width>=300&&frame.height>frame.width);assert.ok(Math.abs(image.width-frame.width)<2&&Math.abs(image.height-frame.height)<2);assert.equal(await page.getByTestId('registration-camera-preview').isVisible(),false);assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+2));await page.getByTestId('registration-cancel').click();assert.equal(writes,0);assert.equal(photoWrites.length,0);assert.ok(await page.evaluate(()=>window.__cameraTracks.every(t=>t.readyState==='ended')));assert.deepEqual(await page.evaluate(()=>window.__vibrations.filter(v=>v===30)),[]);
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();
 await capturePhoto();await page.getByTestId('registration-confirm').click();
 await page.getByText('حُفظت السيارة على الجهاز؛ بانتظار تأكيد التسجيل.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__successSounds),1,'Default sound after durable local save');assert.equal(recorded.size,0);await page.locator('.modern-car-record [data-method=card]').waitFor();await page.locator('.modern-car-record').filter({has:page.locator('[data-method=card]')}).getByTestId('registration-origin').waitFor();assert.equal(await page.locator('.modern-car-record').filter({has:page.locator('[data-method=card]')}).getByTestId('registration-origin').getAttribute('data-source'),'worker');await page.waitForFunction(()=>document.querySelector('[data-testid=today-status-summary] .collection-summary-main .metric-card:nth-child(2) .metric-value')?.textContent?.trim().startsWith('45'));assert.deepEqual(await page.evaluate(()=>window.__vibrations.filter(v=>v===30)),[30]);await page.getByTestId('car-photo-thumbnail').waitFor();assert.match(await page.getByTestId('car-photo-thumbnail').getAttribute('src'),/^data:image\/jpeg/);releaseFirst();for(let i=0;i<100&&recorded.size!==1;i++)await page.waitForTimeout(100);assert.equal(recorded.size,1);assert.equal([...recorded.values()][0].cash,0);assert.equal([...recorded.values()][0].card,25);for(let i=0;i<100&&photoWrites.length!==1;i++)await page.waitForTimeout(100);assert.equal(photoWrites.length,1);assert.equal(photoWrites[0],[...recorded.keys()][0]);const savedCard=page.locator('.modern-car-record').filter({has:page.locator('[data-method=card]')});await savedCard.getByTestId('car-photo-toggle').scrollIntoViewIfNeeded();await page.waitForFunction(()=>document.querySelector('[data-testid=car-photo-thumbnail]')?.getAttribute('src')?.startsWith('https://photo.test/'));checks.push('Required photo capture/cancel, stopped camera, correct receipt attachment, local and private thumbnail');checks.push('Card payment saved once');
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة صغيرة',exact:true}).click();
 assert.equal(await page.getByTestId('fixed-price-grid').locator('[data-price="25"]').getAttribute('aria-pressed'),'true',
  'Historically common service must be selected for this car size');
 checks.push('Common historical service preselected with current official price');
 await page.getByTestId('today-status-summary').waitFor();
 const todayCenter=page.getByTestId('today-status-summary');
 assert.equal(await todayCenter.locator('button').count(),1,
  'Current-day center shows only total cars');
 assert.equal(await todayCenter.getByTestId('collection-summary').count(),1,
  'Combined collection totals must stay visible');
 checks.push('Current-day collection summary has no delivery states');
 await page.evaluate(()=>{window.__fakeCamera=false;});
 await context.setOffline(true);
 // WebKit's inspector offline switch may deny the local file/blob loader itself.
 // Diagnose independently of the application, then emulate an HTTP outage
 // instead if the browser cannot read a disk-backed file in inspector mode.
 // The alternate test blocks ALL HTTP(S) requests, keeps navigator.onLine false,
 // and still performs the real file selection, JPEG validation and encryption.
 const offlineHttp=/^https?:/;
 const abortNetwork=route=>route.abort('internetdisconnected');
 let networkOnly=false;
 if(process.env.BROWSER==='webkit'){
  await page.evaluate(()=>{const input=document.createElement('input');input.type='file';input.id='offline-file-probe';document.body.append(input);});
  await page.locator('#offline-file-probe').setInputFiles(fixturePath);
  const probe=await page.locator('#offline-file-probe').evaluate(async el=>{
   const file=el.files[0];if(!file)return {ok:false,error:'No native file'};
   return await Promise.race([file.arrayBuffer().then(buf=>({ok:buf.byteLength===file.size,bytes:buf.byteLength}),e=>({ok:false,error:String(e)})),new Promise(resolve=>setTimeout(()=>resolve({ok:false,error:'Local read timed out'}),3000))]);
  });
  await page.locator('#offline-file-probe').evaluate(el=>el.remove());
  console.log('Independent offline local-file probe:',JSON.stringify(probe));
  if(!probe.ok){
   await page.route(offlineHttp,abortNetwork);
   await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
   await context.setOffline(false);
   await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
   networkOnly=true;
   checks.push('WebKit local-file inspector failure reproduced independently; all HTTP blocked during mandatory capture');
  }
 }
 assert.equal(await page.evaluate(()=>navigator.onLine),false);
 const networkProbe=await page.evaluate(async()=>{try{await fetch('/__offline_camera_probe__?'+Date.now(),{cache:'no-store'});return false;}catch{return true;}});
 assert.equal(networkProbe,true,'HTTP must fail during offline camera registration');
 assert.equal(await page.getByTestId('payment-method-choices').locator('[aria-pressed="true"]').count(),0,'New car requires a new payment choice');
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();assert.equal(await page.getByTestId('payment-section').getAttribute('data-payment-attention'),'true');assert.equal(await page.getByRole('dialog').count(),0);
 await page.getByRole('button',{name:'فاتورة الزيت',exact:true}).click();
 assert.equal(await page.getByTestId('fixed-price-grid').locator('[data-price="20"]').getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();
 await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('dialog').getByTestId('confirmation-payment-row').count(),1);assert.equal(await page.getByRole('dialog').locator('[data-method=oil]').count(),1);
 await page.getByTestId('registration-confirm').click();assert.equal(await page.getByTestId('registration-camera').getAttribute('data-photo-attention'),'true');assert.equal(await page.getByTestId('registration-confirm').getAttribute('data-photo-required'),'true');await capturePhoto(true);await page.getByTestId('registration-confirm').click();
 await page.getByText('حُفظت السيارة على الجهاز؛ بانتظار تأكيد التسجيل.',{exact:true}).waitFor();assert.equal(photoWrites.length,1);assert.equal(await page.getByTestId('worker-sync-status').getByText('عمليات لم يصل تأكيدها بعد: 1').count(),1);assert.equal(recorded.size,1);assert.deepEqual(await page.evaluate(()=>window.__vibrations.filter(v=>v===30)),[30,30]);checks.push('Offline write stored with ordinary confirmation');
 if(networkOnly){await page.unroute(offlineHttp,abortNetwork);await page.evaluate(()=>{delete navigator.onLine;});}
 await context.setOffline(false);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 for(let i=0;i<120&&recorded.size!==2;i++)await page.waitForTimeout(100);assert.equal(recorded.size,2);assert.equal(writes,2);const oil=[...recorded.values()].find(x=>x.collectionSource==='oil_invoice');assert.ok(oil);assert.equal(oil.cash,20);assert.equal(oil.card,0);assert.deepEqual(oil.addons,[]);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.waitForTimeout(300);assert.equal(writes,2);await page.waitForFunction(()=>document.querySelector('[data-testid=today-status-summary] .collection-summary-main .metric-card:nth-child(2) .metric-value')?.textContent?.trim().startsWith('65'));assert.equal(await page.locator('.modern-car-record').count(),3);assert.equal(await page.locator('[data-testid=registration-origin][data-source=worker]').count(),2);assert.equal(await page.locator('[data-testid=registration-origin][data-source=manager]').count(),1);checks.push('Reconnect and repeated online event do not duplicate');
 assert.equal(await page.locator('.modern-car-status').count(),0);
 assert.equal(await page.getByRole('button',{name:'تم التسليم',exact:true}).count(),0);
 await page.getByTestId('today-operations-center').locator('.modern-car-record').first().waitFor();
 const cardRow=page.locator('.modern-car-record[data-collection-source=oil_invoice]').filter({has:page.locator('[data-source=manager]')});await cardRow.waitFor();assert.equal(await cardRow.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 244, 232)');assert.equal(await cardRow.getByTestId('car-total').count(),1);assert.equal(await cardRow.getByTestId('car-payment-compact').locator('svg').count(),1);assert.equal(await cardRow.getByTestId('car-photo-options').isVisible(),false);await cardRow.getByTestId('car-photo-toggle').click();await cardRow.getByTestId('car-photo-options').waitFor({state:'visible'});assert.equal(await cardRow.getByTestId('car-photo-options').isVisible(),true);await cardRow.getByTestId('car-photo-toggle').click();
 const original=page.locator('.modern-car-record').filter({has:page.locator('[data-source=manager]')});await original.getByTestId('worker-car-details').click();
 const edit=page.getByRole('dialog',{name:'تعديل العملية',exact:true});await edit.waitFor();await edit.getByTestId('worker-correction-payment').locator('[data-method=card]').click();await edit.getByLabel('المبلغ الصحيح (ر.س)').fill('15');await edit.getByRole('button',{name:'حفظ التعديل',exact:true}).click();
 await page.getByTestId('financial-confirmation-cancel').click();assert.equal(correctionWrites.length,0);await edit.getByRole('button',{name:'حفظ التعديل',exact:true}).click();await page.getByTestId('financial-confirmation-accept').click();await edit.waitFor({state:'hidden'});assert.equal(correctionWrites.length,1);await original.getByTestId('vehicle-correction-note').waitFor();assert.match(await original.getByTestId('vehicle-correction-note').innerText(),/20.*15/);await page.waitForFunction(()=>document.querySelector('[data-testid=today-status-summary] .collection-summary-main .metric-card:nth-child(2) .metric-value')?.textContent?.trim().startsWith('60'));assert.equal(await page.locator('.modern-car-record').count(),3);checks.push('Worker confirmation, cancellation, amount/method update, note, and totals');
 assert.equal(deliveryWrites,0);
 checks.push('Today car list visible by default; no delivery state or action');
 // A cross-size amount without an official preset must use the existing audited
 // exception route, not borrow a small-car preset or invent an official tariff.
 await page.getByTestId('car-type-choices').getByRole('button',{name:'سيارة كبيرة',exact:true}).click();
 await page.getByTestId('fixed-price-grid').locator('[data-price="25"]').click();
 await page.getByTestId('payment-method-choices').locator('[data-method=cash]').click();
 await page.getByRole('button',{name:'تسجيل السيارة',exact:true}).click();
 const exceptionDialog=page.getByRole('dialog');await exceptionDialog.waitFor();assert.match(await exceptionDialog.innerText(),/25/);assert.equal(await exceptionDialog.getByTestId('confirmation-payment-row').count(),1);assert.equal(await exceptionDialog.locator('[data-method=cash]').count(),1);
 await capturePhoto(true);await page.getByTestId('registration-confirm').click();
 for(let i=0;i<100&&recorded.size!==3;i++)await page.waitForTimeout(100);
 assert.equal(recorded.size,3);assert.equal(writes,3);
 const exceptional=[...recorded.values()].find(p=>p.oneTime?.enabled);
 assert.ok(exceptional);assert.equal(exceptional.presetId,'');assert.equal(exceptional.oneTime.carType,'سيارة كبيرة');assert.equal(exceptional.oneTime.service,'غسيل كامل');assert.equal(exceptional.oneTime.price,25);assert.equal(exceptional.cash,25);assert.equal(exceptional.card,0);assert.equal(exceptional.discount,0);
 for(let i=0;i<100&&photoWrites.length!==3;i++)await page.waitForTimeout(100);assert.equal(photoWrites.length,3);checks.push('Cross-size fixed price uses authorized one-time service and exactly one cash registration');
 console.log(JSON.stringify({browser:(process.env.BROWSER||'chromium')+' iPhone 13 emulation',checks,uniqueOperations:recorded.size,recordRequests:writes},null,2));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
