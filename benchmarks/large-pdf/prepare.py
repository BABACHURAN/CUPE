"""Prepare local lab with exact pinned Toolbox raster function plus stage probes."""
import argparse, hashlib, pathlib, shutil, urllib.request
PIN='5624c662bf3d7289bf19c4ed0b282301d2525ed2'
BASE=f'https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/{PIN}/'
def blobsha(b):return hashlib.sha1(f'blob {len(b)}\0'.encode()+b).hexdigest()
p=argparse.ArgumentParser();p.add_argument('--out',default='step0-lab');a=p.parse_args();out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
here=pathlib.Path(__file__).parent
for name,expected in [('lib-3.js','edb12c72cdaa11b608eb5967cf1531892b7f3b31'),('lib-6.mjs','58e7bd3b0cf792ac2c42a46ed4ee2a88076cddbf'),('lib-7.mjs','57c75fb49e9045a8313ecd782a8042e2bf903aca'),('tool-pdf-tools.js','b3e39d8ddbf72d6191faf0713b0f66891cabf56e')]:
    data=urllib.request.urlopen(BASE+'assets/'+name,timeout=60).read()
    if expected and blobsha(data)!=expected:raise RuntimeError('Git blob mismatch '+name)
    print(name,hashlib.sha256(data).hexdigest(),flush=True)
    if name=='tool-pdf-tools.js':source=data.decode()
    else:(out/name).write_bytes(data)
start=source.index('async function rasterizePdf(');end=source.index('RENDER["compress"]',start)
code=source[start:end]
for old,new in [
('await libPdfJs();','stage("load-pdfjs"); await libPdfJs();'),
('await libPdfLib();','stage("load-pdflib"); await libPdfLib();'),
('assertPdfBytes(buf);const pdf=await loadPdfDoc(buf.slice());','assertPdfBytes(buf);stage("copy-and-load");const pdf=await loadPdfDoc(buf.slice());stage("document-loaded",0,pdf.numPages);'),
('const page=await pdf.getPage(i);','stage("get-page",i,pdf.numPages);const page=await pdf.getPage(i);'),
('await page.render({','stage("render",i,pdf.numPages);await page.render({'),
('const blob=await new Promise','stage("jpeg",i,pdf.numPages);const blob=await new Promise'),
('const img=await out.embedJpg','stage("embed",i,pdf.numPages);const img=await out.embedJpg'),
('return await out.save();','stage("serialize",pdf.numPages,pdf.numPages);return await out.save();'),
('try{await pdf.destroy()}','stage("cleanup",pdf.numPages,pdf.numPages);try{await pdf.destroy()}')]:
    if code.count(old)!=1:raise RuntimeError('Probe anchor changed: '+old)
    code=code.replace(old,new)
# Separate diagnostic variant; baseline bytes and settings stay unchanged.
anchor='}finally{releaseCanvas(cv)}'
if code.count(anchor)!=1:raise RuntimeError('Cleanup anchor changed')
variant=code.replace('async function rasterizePdf(', 'async function rasterizePdfCleanup(',1).replace(anchor, '}finally{releaseCanvas(cv);stage("page-cleanup",i,pdf.numPages);const cleaned=page.cleanup();recordCleanup(cleaned,i)}',1)
(out/'baseline.js').write_text(code+'\n'+variant,encoding='utf-8')
for name in ['index.html','lab.js','serve.py']:shutil.copyfile(here/name,out/name)
print('Lab ready:',out.resolve())
