// Sampled fingerprint only indexes candidates. A match MUST compare every byte.
// Store bounded source offsets rather than retaining image payloads.
const chunk=256*1024;
export async function fingerprint(blob,layout,signal){let h=2166136261;const n=blob.size;for(const at of new Set([0,Math.max(0,Math.floor(n/2)-128),Math.max(0,n-256)])){signal?.throwIfAborted();const a=new Uint8Array(await blob.slice(at,Math.min(n,at+256)).arrayBuffer());for(const b of a)h=Math.imul(h^b,16777619)>>>0;}return layout+':'+n+':'+h.toString(16);}
export async function sameBlob(a,b,signal){if(a.size!==b.size)return false;for(let at=0;at<a.size;at+=chunk){signal?.throwIfAborted();const x=new Uint8Array(await a.slice(at,at+chunk).arrayBuffer()),y=new Uint8Array(await b.slice(at,at+chunk).arrayBuffer());for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;}return true;}
