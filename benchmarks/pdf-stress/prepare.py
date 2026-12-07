"""Prepare research variants and a guarded copy of the benchmark driver."""
import argparse,pathlib,subprocess,sys
p=argparse.ArgumentParser();p.add_argument('--out',required=True);a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
out=pathlib.Path(a.out).resolve()
subprocess.run([sys.executable,str(root/'pdf-optimization'/'prepare.py'),'--out',str(out)],check=True)
def one(s,old,new):
    if s.count(old)!=1:raise RuntimeError('Changed anchor '+old)
    return s.replace(old,new,1)
path=out/'lab.js';s=path.read_text()
s=one(s,"const [dpi,q]=mode==='small'?[110,.6]:[150,.75];","const quality=new URLSearchParams(location.search).get('quality')||'balanced';const profiles={high:[300,.95],balanced:[150,.75],q90:[300,.90],q85:[300,.85],q80:[300,.80],q75:[300,.75],dpi250:[250,.95],dpi200:[200,.95]};if(!Object.hasOwn(profiles,quality))throw Error('Unknown quality');const [dpi,q]=profiles[quality];report.qualityProfile=quality;report.dpi=dpi;report.jpegQuality=q;")
path.write_text(s)
# Keep the historical desktop driver unchanged. Copy beside it for package resolution.
s=(root/'large-pdf'/'desktop.mjs').read_text()
s=one(s,'const results=[];',"""const results=[];
const limitKiB=Number(process.env.CUPE_PSS_LIMIT_KIB||6291456);
if(!Number.isFinite(limitKiB)||limitKiB<262144)throw Error('Invalid PSS guard');
""")
s=one(s,'let last=null,stopped=false;','let last=null,stopped=false,guard=null,phase="browser-ready";')
s=one(s,'record.samples.push({wallMs:t,endWallMs:Date.now(),checkpointBefore:before,checkpointAfter:last,...pss});',"""const meminfo=await readFile('/proc/meminfo','utf8');
const availableKiB=Number(/^MemAvailable:\\s+(\\d+) kB/m.exec(meminfo)?.[1]);
record.samples.push({wallMs:t,endWallMs:Date.now(),checkpointBefore:before,checkpointAfter:last,availableKiB,...pss});
if(!stopped&&!guard&&((pss.pssKiB!==null&&pss.pssKiB>=limitKiB)||(Number.isFinite(availableKiB)&&availableKiB<2097152))){
 guard={reason:pss.pssKiB!==null&&pss.pssKiB>=limitKiB?'sampled-pss-limit':'host-low-memory',limitKiB,availableKiB,pssKiB:pss.pssKiB,wallMs:Date.now(),phase,last};
 console.log('STRESS_GUARD '+JSON.stringify(guard));
 await server.kill().catch(()=>{});
}""")
s=one(s,"await page.goto(url.href,{timeout:60000});await page.locator('#file').setInputFiles(resolve(dir,name));const start=Date.now();record.startWallMs=start;","phase='navigate';await page.goto(url.href,{timeout:60000});phase='set-input-file';record.fileSelectionStartMs=Date.now();await page.locator('#file').setInputFiles(resolve(dir,name),{timeout:120000});phase='compress';const start=Date.now();record.startWallMs=start;")
s=one(s,"if(captureDir&&record.status==='complete'){","if(captureDir&&record.status==='complete'){\n   phase='capture-output';")
s=one(s,"record.status=record.crashed?'crash':","record.status=guard?'guard-stop':record.crashed?'crash':")
s=one(s,"finally{record.last=last;","finally{record.guard=guard;record.phase=phase;record.last=last;")
s=one(s,"record.endWallMs??=Date.now();stopped=true;","record.endWallMs??=Date.now();stopped=true;")
s=one(s,"await browser.close().catch(()=>{});await server.close().catch(()=>{});","await browser.close().catch(()=>{});await server.close().catch(()=>{});")
s=one(s,"results.push(record);","record.guardLimitKiB=limitKiB;record.sampledPeakAllPhasesPssKiB=record.samples.some(x=>x.pssKiB!==null)?Math.max(...record.samples.filter(x=>x.pssKiB!==null).map(x=>x.pssKiB)):null;results.push(record);")
s=one(s,"revision:'alpha6-cleanup-diagnostic-v1'","revision:'alpha6-size-stress-v1'")
s=one(s,"errors:record.errors.slice(-2)","phase:record.phase,guard:record.guard,peakAllPhasesPssKiB:record.sampledPeakAllPhasesPssKiB,errors:record.errors.slice(-2)")
(root/'large-pdf'/'stress-generated.mjs').write_text(s)
print('Stress lab ready; sampled PSS guard is not a hard memory limit.')
