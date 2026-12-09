import {handleP32Request} from './p32-driver.mjs';
self.onmessage=({data})=>void handleP32Request(data,(value,transfer)=>self.postMessage(value,transfer));
