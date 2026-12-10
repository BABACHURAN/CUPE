// C24: Linux-only recovery of job-owned temporary directories. Private local
// root, same boot and PID namespace; trusted single-process adapters only.
// No age-based deletion, no recovery of unmarked or unverifiable scopes.
import {mkdir,mkdtemp,readFile,writeFile,readlink,lstat,open,rm,opendir,unlink,rmdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join,basename} from 'node:path';
const marker='owner-v1.json', prefix='cupe-c24-', validName=/^cupe-c24-[A-Za-z0-9]{6}$/;
const missing=e=>e?.code==='ENOENT';
async function startTime(pid){
 const raw=await readFile(`/proc/${pid}/stat`,'utf8');
 const end=raw.lastIndexOf(')');if(end<0)throw Error('Invalid proc stat');
 const fields=raw.slice(end+2).trim().split(/\s+/), start=fields[19];
 if(!/^\d+$/.test(start??''))throw Error('Invalid proc start time');return start;
}
async function localIdentity(){
 if(process.platform!=='linux')throw Error('C24 requires Linux procfs');
 const boot=(await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim(),namespace=await readlink('/proc/self/ns/pid');
 if(!/^[a-f0-9-]{36}$/i.test(boot)||!/^pid:\[\d+\]$/.test(namespace))throw Error('Unverified process environment');
 return {boot,namespace,pid:process.pid,start:await startTime(process.pid)};
}
async function rootPath(root){
 if(typeof root!=='string'||!root.length)throw TypeError('Dedicated recovery root required');
 const p=resolve(root);await mkdir(p,{recursive:true,mode:0o700});const s=await lstat(p);
 if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))throw Error('Recovery root must be private and owned');return p;
}
function validOwner(o,name){return o&&o.version===1&&o.scope===name&&Number.isSafeInteger(o.pid)&&o.pid>0&&o.pid<=2147483647&&typeof o.start==='string'&&/^\d+$/.test(o.start)&&typeof o.boot==='string'&&/^[a-f0-9-]{36}$/i.test(o.boot)&&typeof o.namespace==='string'&&/^pid:\[\d+\]$/.test(o.namespace);}
async function readOwner(path,name){
 const h=await open(join(path,marker),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=await h.stat();if(!s.isFile()||s.size<1||s.size>2048||s.uid!==process.getuid())throw Error('Invalid owner marker');const b=Buffer.alloc(2049);const {bytesRead}=await h.read(b,0,b.length,0);if(bytesRead!==s.size||bytesRead>2048)throw Error('Unstable owner marker');const o=JSON.parse(b.subarray(0,bytesRead).toString('utf8'));if(!validOwner(o,name))throw Error('Invalid owner record');return o;}finally{await h.close();}
}
// Keep the owner marker until all scratch data has been removed. If a deletion
// fails mid-sweep, a later recovery still has the original ownership proof.
async function removeOwnedContents(path){
 let dir;try{dir=await opendir(path);}catch(e){if(missing(e))return;throw e;}
 for await(const entry of dir){if(entry.name===marker)continue;await rm(join(path,entry.name),{recursive:true,force:true});}
 // Directory iteration during deletion may miss entries on some filesystems.
 // Verify emptiness before unlinking the only persistent ownership proof.
 let check;try{check=await opendir(path);}catch(e){if(missing(e))return;throw e;}
 for await(const entry of check){if(entry.name!==marker)throw Error('Scratch entries remain; retry cleanup');}
 try{await unlink(join(path,marker));}catch(e){if(!missing(e))throw e;}
 try{await rmdir(path);}catch(e){if(!missing(e))throw e;}
}
export async function createRecoveryScope({root}={}){
 const owner=await localIdentity(),parent=await rootPath(root),path=await mkdtemp(join(parent,prefix)),scope=basename(path);
 try{await writeFile(join(path,marker),JSON.stringify({version:1,scope,...owner}),{flag:'wx',mode:0o600});}
 catch(e){try{await rm(path,{recursive:true,force:true});}catch(cleanup){throw new AggregateError([e,cleanup],'Scope initialization cleanup failed');}throw e;}
 let closed=false,closing=null;
 return Object.freeze({path,scope,get closed(){return closed;},close(){if(closed)return Promise.resolve();if(closing)return closing;closing=removeOwnedContents(path).then(()=>{closed=true;}).finally(()=>{closing=null;});return closing;}});
}
// Recovery refuses any uncertainty; no recursive traversal outside managed scopes.
// Trusted local root: no hostile concurrent path replacement, no shared mounts.
export async function recoverScopes({root,limit=256,signal}={}){
 if(!Number.isSafeInteger(limit)||limit<1||limit>4096)throw RangeError('Invalid recovery scan limit');
 signal?.throwIfAborted();const self=await localIdentity(),parent=await rootPath(root),report={scanned:0,removed:[],retained:[],failed:[],truncated:false};
 // opendir streams entries rather than materializing an unbounded listing.
 const dir=await opendir(parent);
 for await(const entry of dir){
  signal?.throwIfAborted();if(report.scanned>=limit){report.truncated=true;break;}report.scanned++;
  if(!validName.test(entry.name))continue;
  const name=entry.name,path=join(parent,name);let initial,owner;
  try{initial=await lstat(path);if(!initial.isDirectory()||initial.isSymbolicLink()||initial.uid!==process.getuid()||(initial.mode&0o077))throw Error('Unverified scope directory');owner=await readOwner(path,name);}catch(e){report.retained.push({scope:name,reason:'unverified-scope'});continue;}
  if(owner.boot!==self.boot||owner.namespace!==self.namespace){report.retained.push({scope:name,reason:'foreign-boot-or-namespace'});continue;}
  let dead=false;try{dead=await startTime(owner.pid)!==owner.start;}catch(e){if(missing(e))dead=true;else{report.retained.push({scope:name,reason:'unknown-owner'});continue;}}
  if(!dead){report.retained.push({scope:name,reason:'owner-live'});continue;}
  signal?.throwIfAborted();
  try{const now=await lstat(path);if(now.dev!==initial.dev||now.ino!==initial.ino)throw Error('Scope identity changed');const check=await readOwner(path,name);if(JSON.stringify(check)!==JSON.stringify(owner))throw Error('Owner changed');await removeOwnedContents(path);report.removed.push(name);}catch(e){if(missing(e)){report.retained.push({scope:name,reason:'scope-disappeared'});}else report.failed.push({scope:name,reason:String(e.message??e).slice(0,160)});}
 }
 return report;
}
