import {chromium} from '@playwright/test';
import {readFile,writeFile,readdir,stat} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [source,kind,mode]=process.argv.slice(2),dir='/tmp/evidence';let server,browser,stop=false,sampleTask;const samples=[];
async function pss(root){const ids=(await readdir('/proc')).filter(x=>/^[0-9]+$/.test(x));const pairs=await Promise.all(ids.map(async id=>{try{return [+id,+(/^PPid:\s+([0-9]+)/m.exec(await readFile('/proc/'+id+'/status','utf8'))?.[1]??-1)];}catch{return null;}}));const seen=new Set([root]);let more=true;while(more){more=false;for(const p of pairs){if(p&&seen.has(p[1])&&!seen.has(p[0])){seen.add(p[0]);more=true;}}}let sum=0;for(const id of seen){try{const n=Number(/^Pss:\s+([0-9]+) kB/m.exec(await readFile('/proc/'+id+'/smaps_rollup','utf8'))?.[1]);if(!Number.isFinite(n))return null;sum+=n;}catch{return null;}}return sum;}
try{
 server=await chromium.launchServer({headless:true});browser=await chromium.connect(server.wsEndpoint());const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:8080/benchmarks/real-pdf-v60/');await page.evaluate(async()=>await navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.context().setOffline(true);await page.reload();await page.locator('#profile').selectOption(mode);await page.locator('#route').selectOption(kind==='truncated'?'canonical':'auto');await page.locator('#large').setChecked(true);
 await page.locator('#file').setInputFiles(source);
 sampleTask=(async()=>{while(!stop){const n=await pss(server.process().pid).catch(()=>null);samples.push({at:Date.now(),pssKiB:n});if(n!==null&&n>1572864){await browser.close().catch(()=>{});break;}await new Promise(r=>setTimeout(r,500));}})();
 await page.locator('#run').click();await page.waitForFunction(()=>!document.querySelector('#report').disabled,null,{timeout:660000});
 const dl=async(sel,name)=>{const p=page.waitForEvent('download');await page.locator(sel).click();await(await p).saveAs(dir+'/'+name);};
 await dl('#report','report.json');const r=JSON.parse(await readFile(dir+'/report.json','utf8'));const peak=Math.max(0,...samples.map(x=>x.pssKiB??0));
 console.log('V60_CANONICAL_RESULT '+JSON.stringify({kind,mode,status:r.status,reason:r.reason,selected:r.selected,sourceBytes:r.sourceBytes,outputBytes:r.outputBytes,batches:r.batches?.length,wallMs:r.wallMs,peakPssKiB:peak,codecs:r.decisions?.reduce((a,d)=>(a[d.selected]=(a[d.selected]??0)+1,a),{})}));
 assert.deepEqual(errors,[]);assert.equal(r.status,'complete');assert.ok(peak>0&&peak<=1572864);
 if(kind==='truncated'){assert.equal(r.selected,'original');}
 else{assert.equal(r.route,'canonical');assert.equal(r.selected,'v59-canonical-candidate');assert.ok(r.outputBytes<r.sourceBytes);if(kind.includes('gib'))assert.ok(r.sourceBytes>=1073741824);if(kind==='dedup'||kind==='duplicate-gib')assert.ok(r.decisions.some(x=>x.selected==='dedup'));if(kind==='resize'){assert.ok(r.decisions.some(x=>x.selected==='resize-guarded'));assert.ok(r.decisions.some(x=>x.attempts.some(y=>y.reason==='reconstruction-error')));}await dl('#pdf','candidate.pdf');await page.locator('#clear').click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Temporary output released.');}
}finally{stop=true;await sampleTask?.catch(()=>{});await writeFile(dir+'/pss.json',JSON.stringify(samples));await browser?.close().catch(()=>{});await server?.close().catch(()=>{});}
