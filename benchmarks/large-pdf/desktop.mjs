import {chromium} from '@playwright/test';
import {readFile,writeFile,readdir,stat,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import os from 'node:os';
const [base='http://127.0.0.1:8080/',dir='fixtures-alpha6',out='desktop-step0.json',kindFilter='all',variant='baseline',captureDir='']=process.argv.slice(2);
const manifest=JSON.parse(await readFile(resolve(dir,'manifest.json'),'utf8'));
const results=[];
if(captureDir)await mkdir(captureDir,{recursive:true});
const url=new URL(base);url.searchParams.set('variant',variant);if(captureDir)url.searchParams.set('capture','1');
async function treePss(root){
 const seen=new Set([root]),rows=[];
 const ids=(await readdir('/proc')).filter(x=>/^\d+$/.test(x));
 const pairs=await Promise.all(ids.map(async id=>{try{const s=await readFile('/proc/'+id+'/status','utf8');return [+id,+(/^PPid:\s+(\d+)/m.exec(s)?.[1]??-1)];}catch{return null;}}));
 let change=true;while(change){change=false;for(const p of pairs)if(p&&seen.has(p[1])&&!seen.has(p[0])){seen.add(p[0]);change=true;}}
 for(const id of seen){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8'),p=Number(/^Pss:\s+(\d+) kB/m.exec(s)?.[1]);if(Number.isFinite(p))rows.push({pid:id,pssKiB:p});}catch{}}
 return {processCount:seen.size,observed:rows.length,pssKiB:rows.length===seen.size?rows.reduce((a,x)=>a+x.pssKiB,0):null,processes:rows};
}
for(const kind of (kindFilter==='all'?['scan','vector','mixed']:[kindFilter])){
 const entry=Object.entries(manifest.files).find(([,v])=>v.kind===kind);if(!entry)continue;
 const [name,meta]=entry,server=await chromium.launchServer({headless:true}),browser=await chromium.connect(server.wsEndpoint()),page=await browser.newPage();
 const record={variant,kind,fixture:name,...meta,mode:'balanced',status:'not-started',events:[],samples:[],errors:[],browser:browser.version()};
 let last=null,stopped=false;const sample=async()=>{while(!stopped){const t=Date.now();try{const before=last;const pss=await treePss(server.process().pid);record.samples.push({wallMs:t,endWallMs:Date.now(),checkpointBefore:before,checkpointAfter:last,...pss});}catch(e){record.errors.push(String(e));}await new Promise(r=>setTimeout(r,2000));}};const sampling=sample();
 page.on('console',msg=>{const t=msg.text();if(t.startsWith('STEP0 ')){last=JSON.parse(t.slice(6));record.events.push(last);}else if(msg.type()==='error')record.errors.push(t.slice(0,2000));});
 page.on('crash',()=>{record.crashed=true;});page.on('pageerror',e=>record.errors.push(String(e)));
 try{
  await page.goto(url.href,{timeout:60000});await page.locator('#file').setInputFiles(resolve(dir,name));const start=Date.now();record.startWallMs=start;
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#export')&&!document.querySelector('#export').disabled,null,{timeout:600000});
  record.report=JSON.parse(await page.locator('#status').textContent());record.status=record.report.complete?'complete':'error';record.wallMs=Date.now()-start;
   record.endWallMs=Date.now();
  if(captureDir&&record.status==='complete'){
   const pending=page.waitForEvent('download',{timeout:60000});
   await page.evaluate(()=>window.saveDiagnosticOutput());
   const download=await pending;await download.saveAs(resolve(captureDir,kind+'.pdf'));
  }
 }catch(e){record.status=record.crashed?'crash':String(e).includes('Timeout')?'timeout':'error';record.errors.push(String(e));}
 finally{record.last=last;record.endWallMs??=Date.now();stopped=true;await sampling;await browser.close().catch(()=>{});await server.close().catch(()=>{});}
 const valid=record.samples.filter(s=>s.pssKiB!==null&&s.wallMs>=record.startWallMs&&s.wallMs<=record.endWallMs);
 record.sampledPeakPssKiB=valid.length?Math.max(...valid.map(s=>s.pssKiB)):null;
 results.push(record);await writeFile(out,JSON.stringify({revision:'alpha6-cleanup-diagnostic-v1',environment:{platform:os.platform(),cpu:os.cpus()[0]?.model,totalMemoryBytes:os.totalmem(),node:process.version},note:'Fixed-order single sessions, Linux browser process-tree sampled PSS, not instantaneous peak; core function instrumented, not entire Toolbox UI; no warmups or comparison.',manifest,results},null,2));
 console.log('STEP0_CURVE '+JSON.stringify({variant,kind,fixture:name,samples:valid.map(s=>({wallMs:s.wallMs,endWallMs:s.endWallMs,pssKiB:s.pssKiB,checkpointBefore:s.checkpointBefore,checkpointAfter:s.checkpointAfter}))}));
 console.log('STEP0_RESULT '+JSON.stringify({variant,kind,status:record.status,sourceBytes:record.bytes,outputBytes:record.report?.outputBytes,wallMs:record.wallMs,last:record.last,peakPssKiB:record.sampledPeakPssKiB,errors:record.errors.slice(-2)}));
}
