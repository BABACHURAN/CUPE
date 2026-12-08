// Exact color palette packing. Standard PDF Indexed colorspace; no custom reader.
// A full pixel-by-pixel roundtrip audit is required. Row padding is zero.
export function exactPalette(raw,w,h,c){
 if(!(raw instanceof Uint8Array)||![1,3].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||raw.length!==w*h*c||raw.length>8*1048576)throw Error('palette-layout');
 const colors=[],lookup=new Map(),value=i=>c===1?raw[i]:raw[i]*65536+raw[i+1]*256+raw[i+2];
 for(let i=0;i<raw.length;i+=c){const v=value(i);if(!lookup.has(v)){if(colors.length===256)return null;lookup.set(v,colors.length);colors.push(v);}}
 const bits=colors.length<=2?1:colors.length<=4?2:colors.length<=16?4:8,stride=Math.ceil(w*bits/8),packed=new Uint8Array(stride*h);
 if(bits===8&&c===1)return null;
 const palette=new Uint8Array(colors.length*c);for(let i=0;i<colors.length;i++){const v=colors[i];if(c===1)palette[i]=v;else{palette[i*3]=v>>16;palette[i*3+1]=v>>8;palette[i*3+2]=v;}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*c,p=x*bits,idx=lookup.get(value(i));packed[y*stride+(p>>3)]|=idx<<(8-bits-(p&7));}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*c,p=x*bits,idx=(packed[y*stride+(p>>3)]>>(8-bits-(p&7)))&((1<<bits)-1);if(idx>=colors.length)throw Error('palette-index');for(let k=0;k<c;k++)if(palette[idx*c+k]!==raw[i+k])throw Error('palette-roundtrip');}
 return {packed,palette,bits,colors:colors.length,stride,explicitArrayBytes:raw.byteLength+packed.byteLength+palette.byteLength};
}
