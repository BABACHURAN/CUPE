import {readFile,writeFile} from 'node:fs/promises';
import {render,sitemap} from './render-shell.mjs';
const root=new URL('../../',import.meta.url),reg=JSON.parse(await readFile(new URL('labs/shared/registry.json',root),'utf8')),check=process.argv.includes('--check');
const seen=new Set();for(const p of reg.pages){if(seen.has(p.path)||!(/^(labs|benchmarks|playground|image-lab|scan-lab)\/[a-zA-Z0-9_./-]+\.html$/.test(p.path))||p.path.split('/').includes('..'))throw Error('Invalid registry path '+p.path);seen.add(p.path);}
const results=[];for(const p of reg.pages){const url=new URL(p.path,root),old=await readFile(url,'utf8'),next=render(reg,p.path,old);results.push({url,old,next});}
const xml=new URL('labs/sitemap.xml',root);results.push({url:xml,old:await readFile(xml,'utf8'),next:sitemap(reg)});
const changes=results.filter(r=>r.old!==r.next);if(check&&changes.length){console.error('Generated markup drift:',changes.map(r=>r.url.pathname));process.exitCode=1;}else if(!check){for(const r of changes)await writeFile(r.url,r.next);console.log('Updated '+changes.length+' files.');}else console.log('Registry and '+results.length+' generated files are consistent.');
