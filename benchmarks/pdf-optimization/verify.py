"""Compare two rasterized PDF outputs at exact 100 DPI in MuPDF and PDFium.
Development-only. Never compares a lossy output to its source as lossless.
"""
import argparse, hashlib, json, pathlib, subprocess, tempfile
import pypdfium2 as pdfium
from PIL import Image
p=argparse.ArgumentParser()
p.add_argument('pdf',type=pathlib.Path)
p.add_argument('--pages',type=int,required=True)
p.add_argument('--out',type=pathlib.Path,required=True)
p.add_argument('--reference',type=pathlib.Path)
a=p.parse_args()
def digest(im):
    im=im.convert('RGB')
    h=hashlib.sha256()
    h.update(f'{im.width}x{im.height}:RGB:'.encode())
    h.update(im.tobytes())
    return h.hexdigest()
subprocess.run(['qpdf','--check',str(a.pdf)],check=True)
d=pdfium.PdfDocument(str(a.pdf))
rows=[]
try:
    assert len(d)==a.pages, (len(d),a.pages)
    for i in range(len(d)):
        pg=d[i]
        try:
            b=pg.render(scale=100/72)
            try: rows.append({'page':i+1,'pdfium':digest(b.to_pil())})
            finally: b.close()
        finally: pg.close()
finally:d.close()
with tempfile.TemporaryDirectory() as td:
    subprocess.run(['mutool','draw','-q','-r','100','-c','rgb','-F','png','-o',str(pathlib.Path(td)/'page-%04d.png'),str(a.pdf)],check=True)
    imgs=sorted(pathlib.Path(td).glob('page-*.png'))
    assert len(imgs)==a.pages
    for row,img in zip(rows,imgs):
        with Image.open(img) as im:row['mupdf']=digest(im)
a.out.write_text(json.dumps(rows,indent=2))
if a.reference:
    ref=json.loads(a.reference.read_text())
    assert len(ref)==len(rows)
    for old,new in zip(ref,rows):
        if old!=new:raise RuntimeError(f'Exact raster parity failure at page {new["page"]}: {old} != {new}')
print('TWO_RENDERER_PARITY '+json.dumps({'pages':a.pages,'comparison':bool(a.reference),'exact':True if a.reference else None}))
