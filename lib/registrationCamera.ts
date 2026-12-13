"use client";
import type {WorkerLocale} from "./workerI18n";
const copy={
 ar:{label:"صورة السيارة — إلزامية",capture:"التقاط صورة",retake:"إعادة التصوير",remove:"حذف الصورة",waiting:"جارٍ تشغيل الكاميرا…",unavailable:"اسمح بالكاميرا أو التقط صورة لإكمال التسجيل.",choose:"اختيار صورة",saved:"تم التقاط الصورة",open:"تشغيل الكاميرا",failed:"تم تسجيل السيارة، لكن تعذر إرفاق الصورة. يمكنك إضافتها من قائمة السيارات."},
 en:{label:"Car photo — required",capture:"Take photo",retake:"Retake",remove:"Remove photo",waiting:"Opening camera…",unavailable:"Allow camera access or take a photo to continue.",choose:"Choose photo",saved:"Photo captured",open:"Open camera",failed:"Car registered, but the photo could not be attached. Add it from the car list."},
 "ha-NG":{label:"Hoton mota — dole",capture:"Ɗauki hoto",retake:"Sake ɗauka",remove:"Cire hoto",waiting:"Ana buɗe kyamara…",unavailable:"Bada izinin kyamara ko ɗauki hoto don ci gaba.",choose:"Zaɓi hoto",saved:"An ɗauki hoto",open:"Buɗe kyamara",failed:"An yi rajistar mota, amma an kasa haɗa hoton. Za ka iya ƙara shi daga jerin motoci."}
};
export const registrationPhotoFailure=(locale:WorkerLocale)=>copy[locale].failed;
const MAX_DATA_URL=180000;
export function registrationPhotoFile(data:string):File{
 if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)||data.length>MAX_DATA_URL)throw Error("Invalid registration photo");
 const bytes=Uint8Array.from(atob(data.slice(23)),c=>c.charCodeAt(0));
 if(bytes.length<100)throw Error("Invalid registration photo");
 return new File([bytes],"carwash-registration.jpg",{type:"image/jpeg"});
}
function jpeg(source:CanvasImageSource,width:number,height:number){
 if(!width||!height)throw Error("Image unavailable");
 const scale=Math.min(1,1280/Math.max(width,height)),canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image unavailable");
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 for(let pass=0;pass<5;pass++){
  for(const quality of [.82,.72,.6,.48,.35]){
   const value=canvas.toDataURL("image/jpeg",quality);
   if(value.length<=MAX_DATA_URL){registrationPhotoFile(value);return value;}
  }
  canvas.width=Math.max(1,Math.round(canvas.width*.75));canvas.height=Math.max(1,Math.round(canvas.height*.75));
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
 }
 throw Error("Image too large");
}
// Worker explicitly opens registration; no audio, auto-capture, or background stream.
export function mountRegistrationCamera(parent:HTMLElement,locale:WorkerLocale,onChange:(hasPhoto:boolean)=>void){
 const t=copy[locale],torch=document.createElement("button"),root=document.createElement("section"),heading=document.createElement("strong"),preview=document.createElement("div"),video=document.createElement("video"),image=document.createElement("img"),status=document.createElement("p"),buttons=document.createElement("div"),capture=document.createElement("button"),remove=document.createElement("button"),choose=document.createElement("label"),file=document.createElement("input");
 root.dataset.testid="registration-camera";root.style.cssText="margin-top:6px;padding:0;border:0;min-width:0";
 const cameraStyle=document.createElement("style");cameraStyle.textContent='[data-testid="registration-camera"] [hidden]{display:none!important;} [data-testid="registration-camera"] video,[data-testid="registration-camera"] img{position:absolute!important;inset:0!important;display:block;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:cover!important;} [data-testid="registration-camera"] video[hidden],[data-testid="registration-camera"] img[hidden]{display:none!important;}';root.append(cameraStyle);
 heading.textContent=t.label;heading.style.cssText="display:block;font-size:12px;margin-bottom:5px";
 preview.dataset.testid="registration-camera-frame";preview.style.cssText="position:relative;display:block;width:100%;height:clamp(180px,64dvh,640px);background:#151b24;border-radius:12px;overflow:hidden;isolation:isolate";
 video.muted=true;video.autoplay=true;video.playsInline=true;video.setAttribute("playsinline","");video.dataset.testid="registration-camera-preview";video.style.cssText="position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:cover;display:block";
 image.alt=t.saved;image.dataset.testid="registration-captured-photo";image.style.cssText=video.style.cssText;image.hidden=true;preview.append(video,image);
 status.setAttribute("role","status");status.style.cssText="margin:3px 0;font-size:11px;color:var(--text-2,#596779)";
 buttons.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px";
 capture.type=remove.type="button";capture.dataset.testid="registration-take-photo";remove.dataset.testid="registration-remove-photo";
 for(const el of [capture,remove,choose])el.style.cssText="padding:6px 10px;min-height:44px;border-radius:9px;border:1px solid var(--border,#dbe3ed);background:var(--surface-2,#edf2f8);color:var(--text,#172337);font:inherit;font-size:13px;font-weight:700";
 remove.textContent=t.remove;remove.hidden=true;choose.textContent=t.choose;choose.style.cursor="pointer";file.type="file";file.accept="image/*";file.setAttribute("capture","environment");file.className="sr-only";file.dataset.testid="registration-photo-file";choose.append(file);choose.hidden=true;
 capture.style.cssText+=";width:64px;height:64px;min-height:64px;flex:none;margin-inline:auto;border-radius:50%;display:grid;place-items:center;padding:0;transition:background .18s,border-color .18s,box-shadow .18s";choose.style.cssText+=";min-height:54px;border-radius:14px;align-items:center;justify-content:center;gap:8px";torch.type="button";torch.hidden=true;torch.dataset.testid="registration-torch";torch.textContent="⚡";torch.style.cssText="min-height:44px;min-width:44px;border-radius:50%;background:#243b53;color:white;border:1px solid #fff8;font-size:20px";torch.setAttribute("aria-label",locale==="ar"?"إضاءة الكاميرا":locale==="en"?"Camera light":"Hasken kyamara");torch.setAttribute("aria-pressed","false");torch.style.position="absolute";torch.style.insetInlineEnd="10px";torch.style.top="10px";torch.style.zIndex="1";preview.append(torch);buttons.append(capture,remove,choose);root.append(heading,preview,status,buttons);parent.append(root);
 let stream:MediaStream|null=null,photo="",disposed=false,epoch=0,ready=false,reading=false,fileEpoch=0;
 const required=locale==="ar"?"صوّر السيارة أولًا":locale==="en"?"Take a photo first":"Ɗauki hoton mota da farko";
 function captureLabel(label:string,complete=false){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("width","24");svg.setAttribute("height","24");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","1.8");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.setAttribute("aria-hidden","true");const path=document.createElementNS(svg.namespaceURI,"path");path.setAttribute("d",complete?"m5 12 4 4L19 6":"M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm12 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z");svg.append(path);capture.setAttribute("aria-label",label);capture.title=label;capture.replaceChildren(svg);}
 const syncRequired=()=>{const has=!!photo;root.dataset.photoRequired=String(!has);capture.dataset.photoRequired=String(!has);capture.style.background=has?"#e7f4ed":"#243b53";capture.style.color=has?"#246b49":"#ffffff";capture.style.borderColor=has?"#b7dcca":"#243b53";capture.style.boxShadow=has?"none":"0 3px 9px #17233724";capture.style.fontWeight="800";onChange(has);};
 syncRequired();
 function stop(){++epoch;ready=false;torch.hidden=true;torch.style.background="#243b53";torch.setAttribute("aria-pressed","false");stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;}
 function unavailable(){if(disposed)return;stop();preview.hidden=true;status.textContent=t.unavailable;captureLabel(t.open);capture.disabled=false;choose.hidden=false;syncRequired();}
 function show(value:string){stop();photo=value;delete root.dataset.photoAttention;capture.style.outline="none";choose.style.outline="none";status.style.color="var(--text-2,#596779)";status.style.fontWeight="400";image.src=value;image.hidden=false;video.hidden=true;preview.hidden=false;status.textContent=t.saved+" · "+t.retake;captureLabel(t.retake,true);capture.disabled=false;remove.hidden=false;choose.hidden=true;syncRequired();}
 async function start(){
  if(disposed||document.hidden||photo||reading)return;stop();
  const run=epoch;preview.hidden=false;video.hidden=false;image.hidden=true;choose.hidden=true;remove.hidden=true;captureLabel(t.capture);capture.disabled=true;status.textContent=t.waiting;syncRequired();
  if(!navigator.mediaDevices?.getUserMedia){unavailable();return;}
  try{
   const next=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:960}}});
   if(disposed||run!==epoch||document.hidden){next.getTracks().forEach(track=>track.stop());return;}
   stream=next;video.srcObject=next;const track=next.getVideoTracks()[0];try{torch.hidden=!(track?.getCapabilities() as MediaTrackCapabilities&{torch?:boolean})?.torch;}catch{torch.hidden=true;}
   await video.play();
   if(disposed||run!==epoch)return;
   const enable=()=>{if(!disposed&&run===epoch&&video.videoWidth&&video.videoHeight){ready=true;capture.disabled=false;status.textContent=t.capture+" — "+required;}};
   enable();video.addEventListener("loadeddata",enable,{once:true});
  }catch{if(!disposed&&run===epoch)unavailable();}
 }
 torch.onclick=async()=>{const track=stream?.getVideoTracks()[0];if(!track||torch.hidden)return;const enabled=torch.getAttribute("aria-pressed")!=="true";try{await track.applyConstraints({advanced:[{torch:enabled} as MediaTrackConstraintSet]});if(stream?.getVideoTracks()[0]===track){torch.setAttribute("aria-pressed",String(enabled));torch.style.background=enabled?"#e0b948":"#243b53";}}catch{torch.hidden=true;}};
 capture.onclick=()=>{if(disposed)return;if(photo){photo="";image.removeAttribute("src");void start();return;}if(!ready){void start();return;}try{show(jpeg(video,video.videoWidth,video.videoHeight));}catch{unavailable();}};
 remove.onclick=()=>{photo="";image.removeAttribute("src");image.hidden=true;remove.hidden=true;void start();};
 file.onchange=()=>{const raw=file.files?.[0];if(!raw||disposed)return;stop();reading=true;capture.disabled=true;const run=++fileEpoch;const valid=()=>!disposed&&run===fileEpoch;const failed=()=>{if(valid()){reading=false;file.value="";unavailable();status.textContent=required+" — "+t.choose;}};const accept=(value:string)=>{if(!valid())return;registrationPhotoFile(value);reading=false;file.value="";show(value);};const decode=(value?:string)=>{if(!valid())return;const fallback=()=>{if(!valid())return;const img=new Image();let objectUrl="";const release=()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);};img.onerror=()=>{release();failed();};img.onload=()=>{try{accept(jpeg(img,img.naturalWidth,img.naturalHeight));}catch{failed();}finally{release();}};if(value){img.src=value;return;}const reader=new FileReader();reader.onerror=()=>{if(valid()){try{objectUrl=URL.createObjectURL(raw);img.src=objectUrl;}catch{failed();}}};reader.onload=()=>{if(valid()&&typeof reader.result==="string")img.src=reader.result;};reader.readAsDataURL(raw);};if(typeof createImageBitmap==="function"){void createImageBitmap(raw).then(bitmap=>{try{if(valid())accept(jpeg(bitmap,bitmap.width,bitmap.height));}catch{fallback();}finally{bitmap.close();}},fallback);}else fallback();};void raw.arrayBuffer().then(buffer=>{if(!valid())return;const bytes=new Uint8Array(buffer);if(raw.type==="image/jpeg"&&bytes.length>=100&&bytes.length<=134000&&bytes[0]===255&&bytes[1]===216&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217){try{let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));accept("data:image/jpeg;base64,"+btoa(binary));return;}catch{/* Normalize larger or invalid input. */}}decode();},()=>decode());};
 const visibility=()=>{if(document.hidden){stop();if(!photo&&!reading){capture.disabled=false;captureLabel(t.open);status.textContent=t.waiting;}}else if(!photo&&!reading)void start();};
 const pageHide=()=>stop();
 document.addEventListener("visibilitychange",visibility);window.addEventListener("pagehide",pageHide);
 return {start:()=>void start(),getPhoto:()=>photo,requestPhoto:()=>{if(photo||disposed)return;root.dataset.photoAttention="true";status.textContent=required;status.style.color="#a33c18";status.style.fontWeight="800";const target=choose.hidden?capture:choose;target.style.outline="2px solid #c65b32";target.style.outlineOffset="3px";target.scrollIntoView({block:"nearest",behavior:"auto"});if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)target.animate([{transform:"translateX(0)"},{transform:"translateX(-6px)"},{transform:"translateX(6px)"},{transform:"translateX(-3px)"},{transform:"translateX(0)"}],{duration:360});},dispose:()=>{disposed=true;++fileEpoch;reading=false;stop();document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pagehide",pageHide);image.removeAttribute("src");photo="";}};
}
