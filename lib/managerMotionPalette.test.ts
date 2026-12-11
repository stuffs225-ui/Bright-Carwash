import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");
const contrast=(a:string,b:string)=>{
 const l=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0);
 const x=l(a),y=l(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
};
describe("muted palette and payment UI",()=>{
 it("uses contrast-safe primary and payment colors",()=>{
 for(const [fg,bg] of [["#ffffff","#46658e"],["#ffffff","#587b87"],["#142439","#9bb5d0"],["#047857","#ecfdf5"],["#7e22ce","#faf5ff"],["#405e84","#edf2f7"],["#6ee7b7","#12291f"],["#d8b4fe","#241734"],["#b3cbe3","#233349"]])expect(contrast(fg,bg)).toBeGreaterThanOrEqual(4.5);
 expect(css).toContain("--primary: #46658e");
 });
 it("respects reduced motion and disables transitions during drag",()=>{
 expect(css).toContain("@media(prefers-reduced-motion:reduce)");
 expect(css).toContain(".reorderable-tabs.reordering button.reorder-dragging{transition:none");
 });
});
