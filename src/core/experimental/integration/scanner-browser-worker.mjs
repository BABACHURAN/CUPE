import {scanRequest} from './scanner-worker.mjs';
self.onmessage=e=>void scanRequest(e.data,(v,t)=>self.postMessage(v,t));
