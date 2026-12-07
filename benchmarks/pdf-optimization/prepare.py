"""Research-only extension of the frozen cleanup diagnostic. No production patch."""
import argparse, pathlib, subprocess, sys
p=argparse.ArgumentParser();p.add_argument('--out',default='step0-optimized-lab');a=p.parse_args()
out=pathlib.Path(a.out).resolve()
original=pathlib.Path(__file__).resolve().parents[1]/'large-pdf'/'prepare.py'
subprocess.run([sys.executable,str(original),'--out',str(out)],check=True)
def replace_once(s,old,new):
    if s.count(old)!=1:raise RuntimeError('Diagnostic anchor changed: '+old)
    return s.replace(old,new,1)
path=out/'baseline.js';code=path.read_text(encoding='utf-8')
start=code.index('async function rasterizePdfCleanup(');ref=code[start:]
transfer=replace_once(ref,'async function rasterizePdfCleanup(','async function rasterizePdfTransfer(')
transfer=replace_once(transfer,'loadPdfDoc(buf.slice())','loadPdfDoc(buf)')
transfer=replace_once(transfer,'stage("document-loaded",0,pdf.numPages);','stage("document-loaded",0,pdf.numPages);recordTransfer(buf.byteLength);')
early=replace_once(transfer,'async function rasterizePdfTransfer(','async function rasterizePdfEarlyDestroy(')
early=replace_once(early,'const out=await PDFDocument.create();','let destroyed=false;const out=await PDFDocument.create();')
early=replace_once(early,'stage("serialize",pdf.numPages,pdf.numPages);return await out.save();','stage("source-destroy-before-save",pdf.numPages,pdf.numPages);await pdf.destroy();destroyed=true;stage("serialize",pdf.numPages,pdf.numPages);return await out.save();')
early=replace_once(early,'try{await pdf.destroy()}','try{if(!destroyed)await pdf.destroy()}')
path.write_text(code+'\n'+transfer+'\n'+early,encoding='utf-8')
path=out/'lab.js';lab=path.read_text(encoding='utf-8')
lab=replace_once(lab,"function recordCleanup(value,page)","function recordTransfer(remaining){report.inputBytesAfterLoad=remaining;}\nfunction recordCleanup(value,page)")
lab=replace_once(lab,"(variant==='page-cleanup'?rasterizePdfCleanup:rasterizePdf)", "(variant==='cleanup-transfer'?rasterizePdfTransfer:variant==='cleanup-transfer-early-destroy'?rasterizePdfEarlyDestroy:variant==='page-cleanup'?rasterizePdfCleanup:rasterizePdf)")
lab=replace_once(lab,"revision:'alpha6-step0-v2-per-page'","revision:'alpha6-input-transfer-diagnostic-v1'")
path.write_text(lab,encoding='utf-8')
print('Prepared variants: page-cleanup, cleanup-transfer, cleanup-transfer-early-destroy')
