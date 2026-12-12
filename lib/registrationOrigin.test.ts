import {describe,it,expect} from "vitest";
import {registrationOrigin} from "./registrationOrigin";
const row={id:"a",created_by:"m",client_mutation_id:"x",legacy_ref:null,device_id:null};
describe("registration provenance",()=>{
 it("uses the immutable worker receipt even when the issuing manager owns the entry",()=>expect(registrationOrigin(row,true,"m",true)).toBe("worker"));
 it("labels manager only with matching audit and membership evidence",()=>{expect(registrationOrigin(row,false,"m",true)).toBe("manager");expect(registrationOrigin(row,false,null,true)).toBe("unknown");expect(registrationOrigin(row,false,"other",true)).toBe("unknown");expect(registrationOrigin(row,false,"m",false)).toBe("unknown");});
 it("does not guess imported or device-backed historical registrations",()=>{expect(registrationOrigin({...row,legacy_ref:"sheet"},false,"m",true)).toBe("unknown");expect(registrationOrigin({...row,device_id:"d"},false,"m",true)).toBe("unknown");});
});
