// Same-file competitive benchmark; execute from prepared Playwright installation.
// Current pinned Toolbox compression core, not entire production UI.
// Independent browser per engine/mode; Linux process-tree PSS, no Android claim.
import {chromium} from '@playwright/test';
import {readFile,writeFile,readdir,stat,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const [source,outDir,arm,base='http://127.0.0.1:8080']=process.argv.slice(2);
if(!source||!outDir||!['cupe-exact','cupe-guarded','cupe-layered','toolbox-light','toolbox-balanced','toolbox-small'].includes(arm))throw Error('usage: run.mjs source output-directory arm');
await mkdir(outDir,{recursive:true});
const sha=async f=>createHash('sha256').update(await readFile(f)).digest('hex');
const src=resolve(source),dest=resolve(outDir,arm+'.pdf'),json=resolve(outDir,arm+'.json');
const record={arm,sourceBytes:(await stat(src)).size,sourceSha256:await sha(src),toolboxCommit:'5624c662bf3d7289bf19c4ed0b282301d2525ed2',status:'starting',samples:[],errors:[],deviceMemoryHintGiB:4};
let server,browser,page,stop=false,sampler;
async function pss(root){const ids=(await readdir('/proc')).filter(x=>/^[0-9]+$/.test(x));const pairs=await Promise.all(ids.map(async id=>{try{const s=await readFile('/proc/'+id+'/status','utf8');return [+id,+(/^PPid:\s+([0-9]+)/m.exec(s)?.[1]??-1)];}catch{return null;}}));const seen=new Set([root]);let added=true;while(added){added=false;for(const p of pairs){if(p&&seen.has(p[1])&&!seen.has(p[0])){seen.add(p[0]);added=true;}}}const vals=await Promise.all([...seen].map(async id=>{try{return Number(/^Pss:\s+([0-9]+) kB/m.exec(await readFile('/proc/'+id+'/smaps_rollup','utf8'))?.[1]);}catch{return NaN;}}));return vals.every(Number.isFinite)?vals.reduce((a,b)=>a+b,0):null;}
const finish=async()=>{stop=true;if(sampler)await sampler.catch(()=>{});record.endMs??=Date.now();const samples=record.samples.filter(s=>s.at>=record.startMs&&s.at<=record.endMs&&s.pssKiB!==null);record.sampledPeakPssKiB=samples.length?Math.max(...samples.map(s=>s.pssKiB)):null;await browser?.close().catch(()=>{});await server?.close().catch(()=>{});await writeFile(json,JSON.stringify(record,null,2));console.log('MARKET_RESULT '+JSON.stringify({...record,samples:undefined,engineReport:undefined}));};
try{
 server=await chromium.launchServer({headless:true});browser=await chromium.connect(server.wsEndpoint());page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});record.browser=browser.version();
 await page.addInitScript(()=>Object.defineProperty(navigator,'deviceMemory',{get:()=>4,configurable:true}));
 page.on('pageerror',e=>record.errors.push(String(e).slice(0,250)));page.on('crash',()=>{record.crashed=true;});
 const cupe=arm.startsWith('cupe-');
 if(cupe){await page.goto(base+'/benchmarks/real-pdf-v53/');await page.locator('#setup').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Engine ready'),null,{timeout:90000});await page.evaluate(async()=>await navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.context().setOffline(true);await page.locator('#profile').selectOption(arm.slice(5));if(record.sourceBytes>16*1048576)await page.locator('#large').setChecked(true);}
 else{await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());await page.goto(base+'/benchmarks/market-toolbox/?variant=baseline&capture=1');await page.locator('#mode').selectOption(arm.slice(8));}
 record.idlePssKiB=await pss(server.process().pid);
 sampler=(async()=>{while(!stop){const at=Date.now();try{record.samples.push({at,pssKiB:await pss(server.process().pid)});}catch{}await new Promise(r=>setTimeout(r,500));}})();
 await page.locator('#file').setInputFiles(src);record.startMs=Date.now();await page.locator('#run').click();
 await page.waitForFunction(sel=>!document.querySelector(sel).disabled,cupe?'#report':'#export',{timeout:600000});record.endMs=Date.now();record.wallMs=record.endMs-record.startMs;
 if(cupe){const p=page.waitForEvent('download');await page.locator('#report').click();await(await p).saveAs(resolve(outDir,arm+'-engine.json'));record.engineReport=JSON.parse(await readFile(resolve(outDir,arm+'-engine.json'),'utf8'));const r=record.engineReport;record.status=r.status;record.selected=r.selected;record.reason=r.reason;record.engineMs=r.wallMs;
  if(r.selected==='original'&&['complete','retained-budget'].includes(r.status)){await copyFile(src,dest);record.originalRetained=true;}else if(r.status==='complete'){const p=page.waitForEvent('download');await page.locator('#pdf').click();await(await p).saveAs(dest);}
 }else{record.engineReport=JSON.parse(await page.locator('#status').textContent());const r=record.engineReport;record.status=r.complete?'complete':'failed';record.reason=r.error?.message??null;record.engineMs=r.elapsedMs;if(r.complete){const p=page.waitForEvent('download');await page.evaluate(()=>window.saveDiagnosticOutput());await(await p).saveAs(dest);}}
 if(['complete','retained-budget'].includes(record.status)){record.outputBytes=(await stat(dest)).size;record.outputSha256=await sha(dest);record.savedPercent=100*(1-record.outputBytes/record.sourceBytes);record.originalRetained??=record.outputSha256===record.sourceSha256;}
}catch(e){record.status=record.crashed?'crashed':String(e).includes('Timeout')?'timeout':'failed';record.errors.push(String(e).slice(0,500));}finally{await finish();}
