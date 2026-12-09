import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {render,sitemap} from './render-shell.mjs';
const root=new URL('../../',import.meta.url);
const reg=JSON.parse(await readFile(new URL('labs/shared/registry.json',root),'utf8'));
test('registry paths are unique and registered pages exist',async()=>{
 assert.equal(new Set(reg.pages.map(p=>p.path)).size,reg.pages.length);
 for(const p of reg.pages){assert.match(p.path,/^(labs|benchmarks|playground|image-lab|scan-lab)\/[a-zA-Z0-9_./-]+\.html$/);assert.ok(!p.path.split('/').includes('..'));await access(new URL(p.path,root));}
});
test('all registered shells, catalog and sitemap are synchronized',async()=>{
 for(const p of reg.pages){const html=await readFile(new URL(p.path,root),'utf8');assert.equal(render(reg,p.path,html),html,p.path);}
 assert.equal(await readFile(new URL('labs/sitemap.xml',root),'utf8'),sitemap(reg));
});
