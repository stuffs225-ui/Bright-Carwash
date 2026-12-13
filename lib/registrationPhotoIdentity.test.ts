import {describe,it,expect} from "vitest";
import {validImageSignature,registrationPhotoPath} from "./registrationPhotoIdentity";
describe("immutable registration photo identity",()=>{
 const jpeg=()=>{const b=new Uint8Array(100);b.set([255,216,255]);b.set([255,217],98);return b;};
 it("rejects nonimage data and wrong MIME signatures",()=>{expect(validImageSignature(jpeg(),"image/jpeg")).toBe(true);expect(validImageSignature(jpeg(),"image/png")).toBe(false);expect(validImageSignature(new Uint8Array(100),"image/jpeg")).toBe(false);});
 it("uses the same object path for identical replay bytes, distinct paths for changed bytes",()=>{const b=jpeg();const path=registrationPhotoPath("entry","request",b,"jpg");expect(registrationPhotoPath("entry","request",jpeg(),"jpg")).toBe(path);b[4]=7;expect(registrationPhotoPath("entry","request",b,"jpg")).not.toBe(path);});
});
