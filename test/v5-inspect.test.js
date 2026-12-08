import {test} from 'node:test';import assert from 'node:assert/strict';import {inspectPdfJson,sameInventory} from '../src/pdf/v5/inspect.js';
const doc=()=>({version:2,encrypt:{encrypted:false},pages:[{object:'3 0 R',images:[]}],outlines:[],qpdf:[{}, {'obj:2 0 R':{value:{'/MediaBox':[0,0,612,792]}},'obj:3 0 R':{value:{'/Parent':'2 0 R'}}}]});
test('geometry preserved and signature/form flags fail closed',()=>{const a=inspectPdfJson(doc()),b=doc();assert.equal(sameInventory(a,inspectPdfJson(b)),true);b.qpdf[1]['obj:3 0 R'].value['/Annots']=[];assert.equal(sameInventory(a,inspectPdfJson(b)),false);});
test('encrypted rejected',()=>{const d=doc();d.encrypt.encrypted=true;assert.throws(()=>inspectPdfJson(d));});
test('page geometry change rejected',()=>{const a=doc(),b=doc();b.qpdf[1]['obj:2 0 R'].value['/MediaBox']=[0,0,600,792];assert.equal(sameInventory(inspectPdfJson(a),inspectPdfJson(b)),false);});
