// QPDF JSON v2 inspection; no raw document strings exported in reports.
// Conservative admission, not an exhaustive PDF safety/semantic proof.
const protectedKeys=new Set(['/AcroForm','/ByteRange','/Perms','/Annots','/EmbeddedFiles','/EF','/JavaScript','/JS','/OpenAction','/AA','/XFA','/RichMedia','/Collection','/Encrypt','/StructTreeRoot','/OCProperties']);
export function inspectPdfJson(j,{large=false}={}){
 if(j?.version!==2||!Array.isArray(j.pages)||!Array.isArray(j.qpdf)||j.qpdf.length!==2||j.encrypt?.encrypted!==false)throw Error('unverified-or-encrypted');
 const objects=j.qpdf[1],entries=Object.entries(objects);if(entries.length>(large?30000:12000)||j.pages.length<1||j.pages.length>500)throw Error('object-or-page-budget');
 const reasons=new Set(),filters={},images=[];let visits=0;
 function walk(v,depth=0){if(++visits>(large?1500000:500000)||depth>64)throw Error('graph-budget');if(Array.isArray(v)){for(const x of v)walk(x,depth+1);}else if(v&&typeof v==='object'){for(const [k,x] of Object.entries(v)){if(protectedKeys.has(k)&&x!==null)reasons.add(k);if(k==='/Type'&&x==='/Sig'||k==='/FT'&&x==='/Sig')reasons.add('signature');walk(x,depth+1);}}}
 for(const [k,v] of entries){walk(v);const d=v?.stream?.dict;if(d?.['/Subtype']==='/Image'){const f=d['/Filter']??'raw';const key=Array.isArray(f)?f.join('+'):String(f);filters[key]=(filters[key]??0)+1;images.push([d['/Width'],d['/Height'],d['/BitsPerComponent']]);}}
 function inherited(ref,key,def=null){const seen=new Set();for(let i=0;i<32;i++){if(typeof ref!=='string'||seen.has(ref))throw Error('page-tree');seen.add(ref);const d=objects['obj:'+ref]?.value;if(!d)throw Error('missing-page');if(Object.hasOwn(d,key))return d[key];if(!d['/Parent'])return def;ref=d['/Parent'];}throw Error('page-depth');}
 const pages=j.pages.map(p=>{const media=inherited(p.object,'/MediaBox'),crop=inherited(p.object,'/CropBox',media),rotate=inherited(p.object,'/Rotate',0);if(![media,crop].every(b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite))||!Number.isFinite(rotate))throw Error('page-geometry');return {media,crop,rotate:((rotate%360)+360)%360,images:p.images?.length??0};});
 const imageGeometry=images.map(x=>JSON.stringify(x)).sort();
 return {pageCount:pages.length,pages,imageCount:images.length,imageGeometry,filters,objectCount:entries.length,protectedFeatures:[...reasons].sort(),outlineCount:j.outlines?.length??0};
}
export function sameInventory(a,b){return a.protectedFeatures.length===0&&b.protectedFeatures.length===0&&a.pageCount===b.pageCount&&a.outlineCount===b.outlineCount&&JSON.stringify(a.pages)===JSON.stringify(b.pages)&&JSON.stringify(a.imageGeometry)===JSON.stringify(b.imageGeometry);}
