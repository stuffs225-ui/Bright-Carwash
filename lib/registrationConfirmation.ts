"use client";
export type RegistrationConfirmation={dir:"rtl"|"ltr";title:string;totalLabel:string;total:string;rows:[string,string][];cancel:string;accept:string};
export function confirmRegistration(copy:RegistrationConfirmation):Promise<boolean>{
 if(document.querySelector('[data-registration-confirm]'))return Promise.resolve(false);
 return new Promise(resolve=>{
  const previous=document.activeElement;
  const dialog=document.createElement("dialog");
  dialog.setAttribute("data-registration-confirm","");
  dialog.setAttribute("aria-labelledby","registration-confirm-title");
  dialog.setAttribute("aria-modal","true");dialog.dir=copy.dir;
  dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(92vw,410px);max-height:85dvh;overflow:auto;padding:24px;box-sizing:border-box;border:1px solid var(--border,#dbe3ed);border-radius:24px;background:var(--surface,#fff);color:var(--text,#172337);box-shadow:0 24px 80px #0004;font:inherit;text-align:start";
  const style=document.createElement("style");style.textContent="dialog[data-registration-confirm]::backdrop{background:rgba(15,23,42,.52);backdrop-filter:blur(3px)}";dialog.append(style);
  const mark=document.createElement("div");mark.textContent="✓";mark.style.cssText="margin:0 auto 12px;width:48px;height:48px;display:grid;place-items:center;border-radius:16px;background:#e3f2eb;color:#257553;font-size:28px;font-weight:800";dialog.append(mark);
  const heading=document.createElement("h2");heading.id="registration-confirm-title";heading.textContent=copy.title;heading.style.cssText="font-size:21px;font-weight:800;text-align:center;margin:0 0 16px";dialog.append(heading);
  const hero=document.createElement("div");hero.style.cssText="padding:16px;border-radius:16px;background:var(--surface-2,var(--surface2,#f0f5f9));text-align:center;margin-bottom:12px";
  const label=document.createElement("div");label.textContent=copy.totalLabel;label.style.cssText="font-size:13px;opacity:.8";
  const total=document.createElement("strong");total.dir="ltr";total.textContent=copy.total;total.style.cssText="display:block;font-size:30px;font-weight:850;margin-top:5px;color:var(--text,#172337)";hero.append(label,total);dialog.append(hero);
  for(const [label,value] of copy.rows){const line=document.createElement("div");line.style.cssText="display:flex;justify-content:space-between;gap:12px;padding:10px 2px;border-bottom:1px solid var(--border,#dbe3ed)";const name=document.createElement("span");name.textContent=label;const amount=document.createElement("strong");amount.dir="ltr";amount.textContent=value;line.append(name,amount);dialog.append(line);}
  const actions=document.createElement("div");actions.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px";
  const cancel=document.createElement("button"),accept=document.createElement("button");
  cancel.type=accept.type="button";cancel.textContent=copy.cancel;accept.textContent=copy.accept;
  cancel.dataset.testid="registration-cancel";accept.dataset.testid="registration-confirm";
  cancel.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:1px solid var(--border,#dbe3ed);background:var(--surface-2,var(--surface2,#f3f6fa));color:var(--text,#172337);font:inherit;font-weight:700";
  accept.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:0;background:var(--brand,var(--blue,#456182));color:#fff;font:inherit;font-weight:800";
  actions.append(accept,cancel);dialog.append(actions);
  let settled=false;
  const finish=(ok:boolean)=>{if(settled)return;settled=true;dialog.remove();if(previous instanceof HTMLElement)previous.focus({preventScroll:true});resolve(ok);};
  cancel.onclick=()=>finish(false);accept.onclick=()=>finish(true);
  dialog.addEventListener("cancel",e=>{e.preventDefault();finish(false);});
  dialog.addEventListener("close",()=>finish(false));
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(false);}});
  document.body.append(dialog);
  try{dialog.showModal();cancel.focus({preventScroll:true});}catch{finish(false);}
 });
}
