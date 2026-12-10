import {parentPort} from 'node:worker_threads';
import {scanRequest} from './scanner-worker.mjs';
parentPort.on('message',m=>void scanRequest(m,(v,t)=>parentPort.postMessage(v,t)));
