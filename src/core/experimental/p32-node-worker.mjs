import {parentPort} from 'node:worker_threads';
import {handleP32Request} from './p32-driver.mjs';
parentPort.on('message',msg=>void handleP32Request(msg,(value,transfer)=>parentPort.postMessage(value,transfer)));
