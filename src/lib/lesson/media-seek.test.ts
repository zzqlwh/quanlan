import assert from "node:assert/strict";
import {it} from "node:test";
import {needsBufferedSeekRecovery, readSeekBlob, SEEK_MAX_BYTES} from "./media-seek.ts";
const ranges = (r: number[][]) => ({length:r.length,start:(i:number)=>r[i][0],end:(i:number)=>r[i][1]});
it("only recover on explicit buffered cue outside seekable ranges",()=>{
  assert.equal(needsBufferedSeekRecovery(4,ranges([[0,0]]),ranges([[0,26]]),19.67),true);
  assert.equal(needsBufferedSeekRecovery(4,ranges([[0,26]]),ranges([[0,26]]),19.67),false);
  assert.equal(needsBufferedSeekRecovery(1,ranges([]),ranges([[0,26]]),19.67),false);
  assert.equal(needsBufferedSeekRecovery(4,ranges([]),ranges([[0,10]]),19.67),false);
  assert.equal(needsBufferedSeekRecovery(4,ranges([]),ranges([[0,26]]),0),false);
});
it("recovery reads exact bounded same-origin public bytes without credentials",async()=>{
  const bytes = new Uint8Array([0,1,2,3]);
  const c = new AbortController();
  const blob = await readSeekBlob("/app/videos/demo.mp4","https://example.test",c.signal,async (url,init)=>{
    assert.equal(url,"https://example.test/app/videos/demo.mp4");
    assert.equal(init?.credentials,"omit"); assert.equal(init?.cache,"force-cache");
    assert.equal(init?.redirect,"error"); assert.equal(init?.signal,c.signal);
    return new Response(bytes,{headers:{"Content-Type":"video/mp4","Content-Length":"4"}});
  });
  assert.equal(blob.type,"video/mp4");assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),bytes);
});
it("rejects wrong content, oversized or incomplete responses, cross-origin, and cancellation",async()=>{
  const c = new AbortController(), origin="https://example.test", file="/app/videos/demo.mp4";
  await assert.rejects(readSeekBlob("https://other.test/a.mp4",origin,c.signal,async()=>assert.fail("must not fetch")));
  await assert.rejects(readSeekBlob(file,origin,c.signal,async()=>new Response("not video",{headers:{"Content-Type":"text/html"}})));
  await assert.rejects(readSeekBlob(file,origin,c.signal,async()=>new Response("x",{headers:{"Content-Type":"video/mp4","Content-Length":String(SEEK_MAX_BYTES+1)}})));
  await assert.rejects(readSeekBlob(file,origin,c.signal,async()=>new Response(new Uint8Array([1]),{headers:{"Content-Type":"video/mp4","Content-Length":"2"}})));
  c.abort();await assert.rejects(readSeekBlob(file,origin,c.signal,async()=>new Response(new Uint8Array([1]),{headers:{"Content-Type":"video/mp4"}})));
});
