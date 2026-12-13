"use client";
import {mountRegistrationCamera} from "./registrationCamera";
import type {WorkerLocale} from "./workerI18n";
export type RegistrationConfirmation={variant?:"expense"|"financial";dir:"rtl"|"ltr";title:string;totalLabel:string;total:string;rows:[string,string,("cash"|"card"|"oil")?][];cancel:string;accept:string;onAccept?:()=>void;camera?:{locale:WorkerLocale;onPhoto:(data:string)=>void}};
export function confirmRegistration(copy:RegistrationConfirmation):Promise<boolean>{
 if(document.querySelector('[data-registration-confirm]'))return Promise.resolve(false);
 return new Promise(resolve=>{
  const previous=document.activeElement;
  const dialog=document.createElement("dialog");
  dialog.setAttribute("data-registration-confirm","");
  dialog.setAttribute("aria-labelledby","registration-confirm-title");
  dialog.setAttribute("aria-modal","true");dialog.setAttribute("role","dialog");dialog.dir=copy.dir;
  const expense=copy.variant==="expense",financial=copy.variant==="financial";
  const compact=!!copy.camera&&!expense&&!financial;
  const singlePayment=compact&&copy.rows.length===1&&!!copy.rows[0][2];
  dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(92vw,410px);max-height:85dvh;overflow:auto;padding:24px;box-sizing:border-box;border:1px solid var(--border,#dbe3ed);border-radius:24px;background:var(--surface,#fff);color:var(--text,#172337);box-shadow:0 24px 80px #0004;font:inherit;text-align:start";
  if(compact){dialog.style.width="min(98vw,480px)";dialog.style.maxHeight="98dvh";dialog.style.padding="12px";dialog.style.borderRadius="18px";dialog.style.margin="auto";}
  const style=document.createElement("style");style.textContent="dialog[data-registration-confirm]::backdrop{background:rgba(15,23,42,.52);backdrop-filter:blur(3px)}";dialog.append(style);
  const mark=document.createElement("div");mark.textContent=expense?"−":financial?"!":"✓";mark.style.cssText="margin:0 auto 12px;width:48px;height:48px;display:grid;place-items:center;border-radius:16px;background:#e3f2eb;color:#257553;font-size:28px;font-weight:800";if(expense){mark.style.background="#fbe9e5";mark.style.color="#a54636";}else if(financial){mark.style.background="#fff4e8";mark.style.color="#a3541f";}if(!compact)dialog.append(mark);
  const heading=document.createElement("h2");heading.id="registration-confirm-title";heading.textContent=copy.title;heading.style.cssText="font-size:21px;font-weight:800;text-align:center;margin:0 0 16px";if(compact){heading.style.fontSize="16px";heading.style.margin="0 0 8px";}dialog.append(heading);
  const hero=document.createElement("div");hero.style.cssText="padding:16px;border-radius:16px;background:var(--surface-2,var(--surface2,#f0f5f9));text-align:center;margin-bottom:12px";
  const label=document.createElement("div");label.textContent=copy.totalLabel;label.style.cssText="font-size:13px;opacity:.8";
  const total=document.createElement("strong");total.dir="ltr";total.textContent=copy.total;total.style.cssText="display:block;font-size:36px;font-weight:850;margin-top:5px;color:var(--text,#172337)";if(expense){hero.style.background="#fbe9e5";label.style.color="#79382e";total.style.color="#a54636";}if(compact){hero.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:10px;background:var(--surface-2,#f0f5f9);margin-bottom:5px";label.style.fontSize="12px";total.style.fontSize="21px";total.style.marginTop="0";}hero.append(label,total);if(!singlePayment){hero.dataset.testid="confirmation-total";dialog.append(hero);}
  for(const [label,value,method] of copy.rows){
   const line=document.createElement("div");line.dataset.testid="confirmation-payment-row";
   if(method)line.dataset.method=method;
   const color=method==="cash"?"var(--cash,#287957)":method==="card"?"var(--card,#7950ac)":method==="oil"?"#a3541f":"var(--tone-blue-fg,#456182)";
   const bg=method==="cash"?"var(--tone-green-bg,#eaf6ef)":method==="card"?"var(--tone-purple-bg,#f3eefb)":method==="oil"?"#fff4e8":"var(--tone-blue-bg,#edf2f8)";
   line.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 10px;margin-top:8px;border-radius:14px;background:"+bg+";color:"+color;
   const name=document.createElement("span");name.style.cssText="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:750;min-width:0";
   if(method){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 36 30");svg.setAttribute("aria-hidden","true");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","2");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.style.cssText="width:40px;height:36px;flex:none";
    const paths={"cash":["M5 20v4h27V10h-4","M2 5h27v16H2z","M7 13h1m15 0h1","M19.1 13a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0"],"card":["M3 5h30v20H3z","M3 11h30","M7 15h6v4H7zM23 20h5"],"oil":["M3 13h13l4 5v7H3zM6 13V8h7v5M20 18l5-5h4M27 4h7v16l-2-1-2 1-2-1-2 1V4zM28 8h4m-4 4h4","M11 16c-4 5 4 7 4 3 0-1-2-3-2-4z"]};
    for(const d of paths[method]){const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d",d);svg.append(p);}
    name.append(svg);
   }
   name.append(document.createTextNode(label));const amount=document.createElement("strong");amount.dir=expense||financial?"auto":"ltr";amount.textContent=value;amount.style.cssText=expense||financial?"font-size:16px;font-weight:750;overflow-wrap:anywhere;min-width:0;max-width:65%;text-align:end":"font-size:20px;font-weight:850;white-space:nowrap";if(compact){line.style.padding=singlePayment?"10px 12px":"5px 9px";line.style.marginTop="0";line.style.borderRadius="12px";name.style.fontSize=singlePayment?"16px":"13px";amount.style.fontSize=singlePayment?"23px":"14px";const svg=name.querySelector("svg");if(svg){svg.style.width=singlePayment?"32px":"25px";svg.style.height=singlePayment?"29px":"23px";}if(singlePayment){amount.textContent=copy.total;amount.setAttribute("aria-label",copy.totalLabel+" "+copy.total);}}line.append(name,amount);dialog.append(line);
  }
  let photoReady=false;
  const camera=copy.camera&&!expense&&!financial?mountRegistrationCamera(dialog,copy.camera.locale,has=>{photoReady=has;const button=dialog.querySelector<HTMLButtonElement>('[data-testid="registration-confirm"]');if(button){button.dataset.photoRequired=String(!has);button.style.opacity=has?"1":".72";}}):null;
  const actions=document.createElement("div");actions.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px";
  const cancel=document.createElement("button"),accept=document.createElement("button");
  cancel.type=accept.type="button";cancel.textContent=copy.cancel;accept.textContent=copy.accept;
  cancel.dataset.testid=expense?"expense-confirmation-cancel":financial?"financial-confirmation-cancel":"registration-cancel";accept.dataset.testid=expense?"expense-confirmation-accept":financial?"financial-confirmation-accept":"registration-confirm";
  cancel.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:1px solid var(--border,#dbe3ed);background:var(--surface-2,var(--surface2,#f3f6fa));color:var(--text,#172337);font:inherit;font-weight:700";
  accept.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:0;background:var(--brand,var(--blue,#456182));color:#fff;font:inherit;font-weight:800";
  if(compact){actions.style.position="sticky";actions.style.bottom="0";actions.style.background="var(--surface,#fff)";actions.style.paddingTop="4px";actions.style.marginTop="6px";actions.style.gap="8px";accept.style.minHeight="46px";cancel.style.minHeight="46px";accept.style.fontSize="14px";cancel.style.fontSize="14px";}
  if(camera){accept.dataset.photoRequired=String(!photoReady);accept.style.opacity=photoReady?"1":".72";}
  actions.append(accept,cancel);dialog.append(actions);
  let settled=false;
  const finish=(ok:boolean)=>{if(settled)return;if(ok&&camera&&!camera.getPhoto()){camera.requestPhoto();return;}settled=true;if(ok){try{copy.onAccept?.();}catch{}}if(ok&&camera&&copy.camera)copy.camera.onPhoto(camera.getPhoto());camera?.dispose();dialog.remove();if(previous instanceof HTMLElement)previous.focus({preventScroll:true});resolve(ok);};
  cancel.onclick=()=>finish(false);accept.onclick=()=>finish(true);
  dialog.addEventListener("cancel",e=>{e.preventDefault();finish(false);});
  dialog.addEventListener("close",()=>finish(false));
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(false);}});
  document.body.append(dialog);
  try{dialog.showModal();cancel.focus({preventScroll:true});camera?.start();}catch{finish(false);}
 });
}
