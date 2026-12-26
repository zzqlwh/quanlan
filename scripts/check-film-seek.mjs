import assert from 'node:assert/strict';
// Local-only player recovery regression. Requires the same media-complete SITE_DIR as test:course-media.
import {chromium} from 'playwright';
import {homePreview} from './home-preview.mjs';
import http from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
const root=path.resolve(process.env.SITE_DIR||'site/www.yanghat.cn');
const out=process.env.SHOT_DIR?path.resolve(process.env.SHOT_DIR):await mkdtemp(path.join(tmpdir(),'film-seek-evidence-'));
await mkdir(out,{recursive:true});
const media=await readFile(root+'/app/videos/r3-fcd04ba9.mp4');
const home=await homePreview(root);const modes=[['normal',390,844],['no-range',390,844],['cancel',390,844],['timeout',390,844],['normal',1365,936],['no-range',1365,936]];const results=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
for(const [mode,width,height] of modes) {
 const requests=[],abort=[];
 const outer=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/e'){res.writeHead(204).end();return}
  if(url.pathname==='/api/help'){res.writeHead(403).end();return}
  if(url.pathname==='/app/videos/r3-fcd04ba9.mp4'){
    const dest=req.headers['sec-fetch-dest']??'',key={range:req.headers.range??null,dest,time:Date.now()};requests.push(key);
    if(mode!=='normal'){
      const delay=(dest!=='video'&&mode==='cancel')?4000:((dest!=='video'&&mode==='timeout')?15000:0);
      let sent=false,t=setTimeout(()=>{if(res.destroyed)return;sent=true;res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':media.length,'Cache-Control':'no-store'});res.end(media)},delay);
      res.on('close',()=>{if(!sent){abort.push(key);clearTimeout(t)}});return;
    }
  }
  const upstream=http.request(home.base+req.url,{method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
  upstream.on('error',()=>res.writeHead(500).end());req.pipe(upstream);
 });
 await new Promise(r=>outer.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+outer.address().port;
 const context=await browser.newContext({viewport:{width,height},isMobile:width===390,hasTouch:width===390,locale:'zh-CN',serviceWorkers:'block'});
 const page=await context.newPage();page.setDefaultTimeout(25000);const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===base||['blob:','data:'].includes(u.protocol))return route.continue();return route.abort()});
 // Observation only: preserve original object-URL implementation and count actual allocation/release.
 await page.addInitScript(()=>{const realCreate=URL.createObjectURL.bind(URL),realRevoke=URL.revokeObjectURL.bind(URL);window.__seekBlobs={made:[],freed:[]};URL.createObjectURL=b=>{const u=realCreate(b);if(b.type==='video/mp4')window.__seekBlobs.made.push(u);return u};URL.revokeObjectURL=u=>{window.__seekBlobs.freed.push(u);return realRevoke(u)}});
 const app=page.frameLocator('#practice-frame'),button=(w,n)=>w.getByRole('button',{name:n,exact:true});
 const modal=app.locator('dialog.lesson-spotlight[open]'),video=modal.locator('video');
 const snapshot=()=>video.evaluate(v=>({t:v.currentTime,paused:v.paused,duration:v.duration,ready:v.readyState,network:v.networkState,seekable:Array.from({length:v.seekable.length},(_,i)=>[v.seekable.start(i),v.seekable.end(i)]),buffered:Array.from({length:v.buffered.length},(_,i)=>[v.buffered.start(i),v.buffered.end(i)]),source:v.currentSrc}));
 const wait=async(kind)=>video.evaluate((v,mode)=>new Promise((resolve,reject)=>{let t=setTimeout(()=>reject(Error(mode+' at '+v.currentTime+'/'+v.currentSrc+' '+v.readyState)),23000);function step(){const yes=mode==='start'?v.videoWidth&&v.readyState>=2&&v.currentTime>.25&&v.currentTime<8:mode==='cue'?v.videoWidth&&v.readyState>=2&&v.paused&&Math.abs(v.currentTime-19.67)<.4:mode==='after'?v.videoWidth&&v.readyState>=2&&!v.paused&&v.currentTime>20.2&&v.currentTime<25:mode==='reopen'?v.videoWidth&&v.readyState>=2&&v.currentTime>.15&&v.currentTime<8&&!v.currentSrc.startsWith('blob:'):mode==='resumeOriginal'?v.videoWidth&&v.readyState>=2&&!v.paused&&!v.currentSrc.startsWith('blob:')&&v.currentTime>.3:false;if(yes){clearTimeout(t);resolve()}else requestAnimationFrame(step)}step()}),kind);
 const frame=()=>video.evaluate(v=>{const c=document.createElement('canvas');c.width=40;c.height=72;const x=c.getContext('2d');x.drawImage(v,0,0,40,72);let z=2166136261;for(const n of x.getImageData(0,0,40,72).data)z=Math.imul(z^n,16777619);return z});
 const open=async()=>{const card=app.locator('[data-directory-unit="pep24-3b-3"]');await card.waitFor();if(await card.locator('.unit-summary').getAttribute('aria-expanded')!=='true')await card.locator('.unit-summary').click();await card.locator('[data-lesson-film="R3"]').click();await wait('start')};
 try {
  await page.goto(base+'/?practice=1&grade=3&view=class&unit=pep24-3b-3');await open();const initial=await snapshot();let before=requests.filter(x=>x.dest!=='video').length;
  if(mode!=='normal')assert.deepEqual(initial.seekable,[[0,0]]);
  if(mode!=='normal')assert.deepEqual(initial.buffered,[[0,26]]);
  await button(modal,'想一想').click();
  let outcome={mode,width,height,initial};
  if(mode==='normal'||mode==='no-range'){
    await wait('cue');const cue=await snapshot();const sig=await frame();outcome.cue=cue;outcome.frame=sig;
    assert.equal(cue.source.startsWith('blob:'),mode==='no-range');
    assert.equal(requests.filter(x=>x.dest!=='video').length-before,mode==='no-range'?1:0);
    await page.screenshot({path:path.join(out,width+'-'+mode+'-cue.png')});
    await button(modal,'接着看').click();await wait('after');outcome.continued=await snapshot();
    await button(modal,'关闭视频').click();await modal.waitFor({state:'detached'});await open();await wait('reopen');outcome.reopened=await snapshot();
    const blobs=await app.locator('body').evaluate(e=>e.ownerDocument.defaultView.__seekBlobs);outcome.blobs=blobs;assert.equal(blobs.made.length,mode==='no-range'?1:0);assert.ok(blobs.made.every(u=>blobs.freed.includes(u)));
  } else if(mode==='cancel'){
    await modal.getByText('正在定位讲解画面，请稍等。',{exact:true}).waitFor();await new Promise(r=>setTimeout(r,250));await button(modal,'关闭视频').click();await modal.waitFor({state:'detached'});await open();await wait('reopen');await new Promise(r=>setTimeout(r,4000));outcome.reopened=await snapshot();assert.ok(!outcome.reopened.source.startsWith('blob:'));assert.ok(abort.length>=1);
    const blobs=await app.locator('body').evaluate(e=>e.ownerDocument.defaultView.__seekBlobs);assert.deepEqual(blobs.made,[]);outcome.blobs=blobs;
    // Switching away from the active film after opening a delayed fallback also cancels it.
    await button(modal,'想一想').click();await modal.getByText('正在定位讲解画面，请稍等。',{exact:true}).waitFor();await page.goto(base+'/?practice=1&grade=4&view=class&unit=pep24-4a-1');await app.locator('[data-directory-unit="pep24-4a-1"]').waitFor();assert.equal(await app.locator('dialog.lesson-spotlight[open]').count(),0);await new Promise(r=>setTimeout(r,450));outcome.switchClosed=true;
  } else {
    await modal.getByText('暂时无法跳转，可以接着看或继续动手。',{exact:true}).waitFor({timeout:16000});outcome.timedOut=await snapshot();assert.ok(!outcome.timedOut.source.startsWith('blob:'));assert.ok(abort.length>=1);await button(modal,'接着看').click();await wait('resumeOriginal');outcome.resumed=await snapshot();await page.screenshot({path:path.join(out,width+'-timeout-resume.png')});
  }
  outcome.requests=requests;outcome.aborted=abort;outcome.errors=errors;assert.deepEqual(errors,[]);results.push(outcome);console.log(JSON.stringify({...outcome,blobs:outcome.blobs?{made:outcome.blobs.made.length,freed:outcome.blobs.freed.length}:undefined}));
 }catch(e){await page.screenshot({path:path.join(out,width+'-'+mode+'-failure.png')}).catch(()=>{});console.error(mode,e.message,requests,errors);throw e}
 finally{await context.close();await new Promise(r=>outer.close(r))}
}
for(const width of [390,1365])assert.equal(results.find(r=>r.width===width&&r.mode==='normal').frame,results.find(r=>r.width===width&&r.mode==='no-range').frame,'normal and recovery must show identical actual target frame');
await writeFile(path.join(out,'results.json'),JSON.stringify(results,null,2));await browser.close();await home.close();console.log('PASS four real HTTP modes and identical decoded cue frame, 2 viewports; evidence '+out);
