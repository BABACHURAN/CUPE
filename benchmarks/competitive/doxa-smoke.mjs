import {readFile,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {makeFixture,FIXTURE_KINDS} from "./fixtures.js";
import {doxaSauvola,DOXA_REVISION} from "./doxa-adapter.js";
import {comparePixels,sha256} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling} from "../../src/image/sauvola.js";
const dir=resolve(process.argv[2]??"doxa-build");
const wasm=await readFile(resolve(dir,"doxa.wasm"));
const glue=await readFile(resolve(dir,"doxa.mjs"));
const factory=(await import(pathToFileURL(resolve(dir,"doxa.mjs")).href)).default;
const module=await factory({wasmBinary:wasm});
const hash=b=>createHash("sha256").update(b).digest("hex");
const rows=[];
for(const kind of FIXTURE_KINDS){
  const {pixels,width,height}=makeFixture({kind,width:47,height:39,seed:42});
  const {output:cupe}=await createRuntime().run(ctx=>sauvolaRolling(pixels,width,height,ctx));
  // Independent direct-window oracle for the CUPE numerical contract.
  const oracle=new Uint8Array(pixels.length);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let sum=0,squares=0,n=0;
    for(let yy=Math.max(0,y-15);yy<=Math.min(height-1,y+15);yy++)
      for(let xx=Math.max(0,x-15);xx<=Math.min(width-1,x+15);xx++){
        const v=pixels[yy*width+xx];sum+=v;squares+=v*v;n++;
      }
    const mean=sum/n,variance=Math.max(0,squares/n-mean*mean);
    oracle[y*width+x]=pixels[y*width+x]>mean*(1+.2*(Math.sqrt(variance)/128-1))?255:0;
  }
  const {output:doxa,wasmHeapBytes}=doxaSauvola(module,pixels,width,height);
  let border=0,interior=0;
  for(let i=0;i<doxa.length;i++){
    if(doxa[i]!==0&&doxa[i]!==255)throw Error("Doxa returned nonbinary pixels");
    if(doxa[i]!==oracle[i]){
      const x=i%width,y=Math.floor(i/width);
      if(x<15||y<15||x>=width-15||y>=height-15)border++;else interior++;
    }
  }
  rows.push({kind,width,height,inputSha256:await sha256(pixels),cupeVsOracle:comparePixels(cupe,oracle),
    doxaVsOracle:comparePixels(doxa,oracle),borderMismatches:border,interiorMismatches:interior,wasmHeapBytes});
}
const report={doxaRevision:DOXA_REVISION,wasmSha256:hash(wasm),glueSha256:hash(glue),
  wasmBytes:wasm.length,glueBytes:glue.length,node:process.version,rows,
  exactOnFixtures:rows.every(r=>!r.cupeVsOracle.mismatchedPixels&&!r.doxaVsOracle.mismatchedPixels),
  note:"Small-fixture compatibility only; not a speed or physical RAM benchmark. WASM heap capacity is not PSS."};
await writeFile(resolve(dir,"compatibility.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
if(!report.exactOnFixtures)process.exitCode=1;
