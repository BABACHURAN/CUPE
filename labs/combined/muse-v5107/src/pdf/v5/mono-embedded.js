// Ordinary-PDF monochrome admission. Explicitly bounded, direct dictionaries
// and standard Group 4 only. Non-default color mappings remain unchanged.
import {decodeG4} from './fax-g4.js';
const MiB=1048576,allowed=new Set(['/Type','/Subtype','/Width','/Height','/BitsPerComponent','/ColorSpace','/Filter','/Length','/Name','/Interpolate','/DecodeParms','/Decode']);
function validFax(p,w,h){return p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>['/K','/Columns','/Rows','/BlackIs1','/EndOfLine','/EncodedByteAlign','/EndOfBlock','/DamagedRowsBeforeError'].includes(k))&&Number.isInteger(p['/K'])&&p['/K']<0&&p['/Columns']===w&&[undefined,0,h].includes(p['/Rows'])&&[undefined,false,true].includes(p['/BlackIs1'])&&[undefined,false].includes(p['/EndOfLine'])&&[undefined,false].includes(p['/EncodedByteAlign'])&&[undefined,true,false].includes(p['/EndOfBlock'])&&[undefined,0].includes(p['/DamagedRowsBeforeError']);}
export function monoSpec(id,d){
 if(!/^obj:[1-9][0-9]* 0 R$/.test(id)||!d||d['/Subtype']!=='/Image'||d['/BitsPerComponent']!==1||d['/ColorSpace']!=='/DeviceGray'||Object.keys(d).some(k=>!allowed.has(k)))return null;
 const w=d['/Width'],h=d['/Height'];if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>20000||h>20000||Math.ceil(w/8)*h>8*MiB||w*h>40*MiB)return null;
 const decode=d['/Decode'];if(decode!==undefined&&(!Array.isArray(decode)||decode.length!==2||!((decode[0]===0&&decode[1]===1)||(decode[0]===1&&decode[1]===0))))return null;
 let filter=d['/Filter']??null,dp=d['/DecodeParms'],ascii85=false,predictor=1;
 if(Array.isArray(filter)&&filter.length===2&&filter[0]==='/ASCII85Decode'&&filter[1]==='/CCITTFaxDecode'&&Array.isArray(dp)&&dp.length===2&&dp[0]===null){ascii85=true;filter=filter[1];dp=dp[1];}
 if(filter==='/CCITTFaxDecode'){if(!validFax(dp,w,h))return null;}
 else if(filter==='/FlateDecode'&&dp!==undefined){if(!dp||typeof dp!=='object'||Array.isArray(dp)||Object.keys(dp).some(k=>!['/Predictor','/Colors','/BitsPerComponent','/Columns'].includes(k))||dp['/Predictor']!==15||(dp['/Colors']??1)!==1||dp['/BitsPerComponent']!==1||dp['/Columns']!==w)return null;predictor=15;}
 else if((filter===null||filter==='/FlateDecode')&&dp===undefined){}
 else return null;
 return {id,w,h,c:1,bits:1,decodedBytes:Math.ceil(w/8)*h,filter,dict:d,predictor,ascii85,blackIs1:dp?.['/BlackIs1']===true};
}
export function eligibleMonoImages(j){
 const refs=new Map();let visits=0;
 function walk(v,resource=false,depth=0){if(++visits>1500000||depth>64)throw Error('mono-reference-budget');if(typeof v==='string'&&/^[1-9][0-9]* 0 R$/.test(v)){const r=refs.get(v)??{ok:0,bad:0};r[resource?'ok':'bad']++;refs.set(v,r);}else if(Array.isArray(v)){for(const x of v)walk(x,false,depth+1);}else if(v&&typeof v==='object'){for(const [k,x] of Object.entries(v))walk(x,k==='/XObject'||(resource&&typeof x==='string'),depth+1);}}
 const objects=j?.qpdf?.[1]??{};for(const obj of Object.values(objects))walk(obj);const out=[];
 for(const [id,obj] of Object.entries(objects)){const s=monoSpec(id,obj?.stream?.dict),r=refs.get(id.slice(4));if(s&&r?.ok&&!r.bad)out.push(s);}
 return out.sort((a,b)=>b.decodedBytes-a.decodedBytes||a.id.localeCompare(b.id));
}
export function decodeAscii85(input,maxBytes=8*MiB){const out=new Uint8Array(Math.min(maxBytes,input.length*4)),group=[];let n=0,ended=false;
 const emit=(count)=>{while(group.length<5)group.push(84);let v=0;for(const d of group)v=v*85+d;if(v>4294967295||n+count>out.length)throw Error('ascii85-bound');for(let k=0;k<count;k++)out[n++]=(v>>>(24-8*k))&255;group.length=0;};
 const ws=b=>[0,9,10,12,13,32].includes(b);
 for(let i=0;i<input.length;i++){const b=input[i];if(ws(b))continue;if(ended)throw Error('ascii85-trailing');if(b===126){if(input[++i]!==62)throw Error('ascii85-eod');
  // V5.10.5: a lone final character before ~> carries zero bytes. Real-world
  // producer quirk — NASA Apollo 11 flight plan obj 107 ends "...ea;5~>"
  // (15,321 non-whitespace chars, mod 5 = 1). Strict decoders reject it;
  // Poppler renders the page, and dropping the lone char yields G4 bytes
  // that decode to exactly Width*Height packed samples. Any other
  // group.length (2-4) still emits group.length-1 bytes as before.
  if(group.length===1){group.length=0;}else if(group.length)emit(group.length-1);
  ended=true;continue;}if(b===122){if(group.length||n+4>out.length)throw Error('ascii85-z');n+=4;continue;}if(b<33||b>117)throw Error('ascii85-digit');group.push(b-33);if(group.length===5)emit(4);}
 if(!ended)throw Error('ascii85-missing-eod');return out.slice(0,n);
}
export function decodeFaxSamples(bytes,spec){const data=spec.ascii85?decodeAscii85(bytes):bytes;const raw=decodeG4(data,spec.w,spec.h);if(spec.blackIs1)for(let i=0;i<raw.length;i++)raw[i]^=255;return raw;}
