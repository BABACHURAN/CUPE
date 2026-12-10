import {createRecoveryScope} from './recovery-scope.mjs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const scope=await createRecoveryScope({root:process.argv[2]});
await writeFile(join(scope.path,'scratch.bin'),Buffer.alloc(4096,7));
process.send?.({scope:scope.scope});
setInterval(()=>{},1000);
