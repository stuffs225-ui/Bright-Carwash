import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
function boot(){
  const listeners=new Map<string,(event:any)=>void>();
  const caching=vi.fn(async()=>{});
  const mockResponse={ok:true,redirected:false,type:"basic",headers:new Headers({"content-type":"application/javascript"}),clone:()=>mockResponse};
  const fetching=vi.fn(async()=>mockResponse);
  const cache={match:vi.fn(async(_key?:unknown):Promise<unknown>=>null),put:caching,delete:vi.fn(async()=>true)};
  const caches={
    open:vi.fn(async()=>cache),
    keys:vi.fn(async()=>[]),
    delete:vi.fn(async()=>true),
  };
  const self={
    location:{origin:"https://carwash.example"},
    addEventListener:(name:string,fn:(event:any)=>void)=>listeners.set(name,fn),
    skipWaiting:()=>{},
    clients:{claim:()=>{}},
  };
  runInNewContext(source,{self,caches,fetch:fetching,URL,Request,Response});
  return {listeners,caching,fetching,cache};
}
function request(url:string,destination="document",headers=new Headers()){
  return {url,method:"GET",destination,headers};
}
describe("Carwash worker service worker private data isolation",()=>{
  it.each([
    "https://carwash.example/api/users",
    "https://carwash.example/api/backup",
    "https://carwash.example/worker",
    "https://carwash.example/",
    "https://carwash.example/_next/data/private.json",
  ])("never intercepts confidential GET: %s",async url=>{
    const {listeners,caching,fetching}=boot();
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:request(url),respondWith});
    expect(respondWith).not.toHaveBeenCalled();
    expect(caching).not.toHaveBeenCalled();
    expect(fetching).not.toHaveBeenCalled();
  });
  it("uses network-first navigation for / without ever caching private HTML",async()=>{
    const {listeners,caching,fetching}=boot();
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:{...request("https://carwash.example/"),mode:"navigate"},respondWith});
    expect(respondWith).toHaveBeenCalledTimes(1);
    await respondWith.mock.calls[0][0];
    expect(fetching).toHaveBeenCalledTimes(1);
    expect(caching).not.toHaveBeenCalled();
  });
  it("falls back ONLY to reviewed public manager offline shell if home network request fails",async()=>{
    const {listeners,cache,fetching,caching}=boot();
    fetching.mockRejectedValueOnce(Error("network disconnected"));
    const offline={status:200,body:"reviewed public offline HTML"};
    cache.match.mockResolvedValueOnce(offline);
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:{...request("https://carwash.example/"),mode:"navigate"},respondWith});
    expect(await respondWith.mock.calls[0][0]).toBe(offline);
    expect(caching).not.toHaveBeenCalled();
    expect(cache.match).toHaveBeenCalledWith("/offline-manager.html");
  });
  it("never stores a worker bearer URL; disconnected navigation transfers to the shared public shell",async()=>{
    const {listeners,cache,fetching,caching}=boot();
    const token="a".repeat(64),link="https://carwash.example/w/"+token;
    fetching.mockRejectedValueOnce(Error("offline"));
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:{...request(link),mode:"navigate"},respondWith});
    const response=await respondWith.mock.calls[0][0] as Response;
    const html=await response.text();
    expect(html).toContain('/w/offline#');
    expect(html).not.toContain(token);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(cache.match).not.toHaveBeenCalled();
    expect(caching).not.toHaveBeenCalled();
    expect(fetching).toHaveBeenCalledTimes(1);
    fetching.mockRejectedValueOnce(Error("offline"));
    const shell={status:200,body:"shared public app shell"};
    cache.match.mockResolvedValueOnce(shell);
    respondWith.mockClear();
    listeners.get("fetch")?.({request:{...request("https://carwash.example/w/offline"),mode:"navigate"},respondWith});
    expect(await respondWith.mock.calls[0][0]).toBe(shell);
    expect(cache.match).toHaveBeenCalledWith("/w/offline");
    expect(caching).not.toHaveBeenCalled();
  });
  it("serves only the generic cached offline JavaScript asset, not data APIs",async()=>{
    const {listeners,cache,caching}=boot();
    const cached={status:200,body:"public offline JS"};
    cache.match.mockResolvedValueOnce(cached);
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:request("https://carwash.example/worker-offline.js","script"),respondWith});
    expect(await respondWith.mock.calls[0][0]).toBe(cached);
    expect(cache.match).toHaveBeenCalledWith("/worker-offline.js");
    expect(caching).not.toHaveBeenCalled();
  });
  it("does cache a public static hashed JS asset",async()=>{
    const {listeners,caching}=boot();
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:request("https://carwash.example/_next/static/chunks/abc.js","script"),respondWith});
    expect(respondWith).toHaveBeenCalledTimes(1);
    await respondWith.mock.calls[0][0];
    expect(caching).toHaveBeenCalledTimes(1);
  });
  it("rejects caching credentials, even on static paths",()=>{
    const {listeners}=boot();
    const respondWith=vi.fn();
    listeners.get("fetch")?.({request:request("https://carwash.example/_next/static/test.js","script",new Headers({"Authorization":"Bearer FAKE"})),respondWith});
    expect(respondWith).not.toHaveBeenCalled();
  });
});


describe("static asset update safety",()=>{
 it("does not cache a successful HTML error response for a script",async()=>{
  const {listeners,fetching,caching}=boot();
  const html={ok:true,redirected:false,type:"basic",headers:new Headers({"content-type":"text/html"}),clone:()=>html};
  fetching.mockResolvedValueOnce(html);
  const respondWith=vi.fn();
  listeners.get("fetch")?.({request:request("https://carwash.example/_next/static/chunks/stale.js","script"),respondWith});
  expect(await respondWith.mock.calls[0][0]).toBe(html);
  expect(caching).not.toHaveBeenCalled();
 });
 it("discards poisoned cached HTML and refetches the real script",async()=>{
  const {listeners,cache,fetching,caching}=boot();
  cache.match.mockResolvedValueOnce({ok:true,headers:new Headers({"content-type":"text/html"})});
  const respondWith=vi.fn();
  listeners.get("fetch")?.({request:request("https://carwash.example/_next/static/chunks/stale.js","script"),respondWith});
  await respondWith.mock.calls[0][0];
  expect(cache.delete).toHaveBeenCalledTimes(1);
  expect(fetching).toHaveBeenCalledTimes(1);
  expect(caching).toHaveBeenCalledTimes(1);
 });
 it("returns network asset even when cache storage fails",async()=>{
  const {listeners,caching,fetching}=boot();
  caching.mockRejectedValueOnce(Error("quota exceeded"));
  const respondWith=vi.fn();
  listeners.get("fetch")?.({request:request("https://carwash.example/_next/static/chunks/fresh.js","script"),respondWith});
  const asset=await respondWith.mock.calls[0][0];
  expect(asset.ok).toBe(true);
  expect(fetching).toHaveBeenCalledTimes(1);
 });
});
