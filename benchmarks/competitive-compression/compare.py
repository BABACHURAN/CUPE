"""Desktop-only codec comparison, not CUPE runtime code.
Requires Pillow (JPEG/OpenJPEG), PyMuPDF, PDFium, NumPy and scikit-image.
Only run on trusted canonical two-page synthetic 2660x3760 grayscale fixture.
Usage: python compare.py --lossless cupe-lossless.pdf --source-sha256 HASH --out evidence [--toolbox file --adobe file]
"""
import argparse, hashlib, io, json, time, zlib
from pathlib import Path
import fitz
import numpy as np
import pypdfium2 as pdfium
from PIL import Image, features
from skimage.metrics import structural_similarity

p=argparse.ArgumentParser()
p.add_argument('--lossless',type=Path,required=True)
p.add_argument('--source-sha256',required=True)
p.add_argument('--out',type=Path,required=True)
p.add_argument('--toolbox',type=Path)
p.add_argument('--adobe',type=Path)
a=p.parse_args()
a.out.mkdir(parents=True,exist_ok=True)
W,H=2660,3760
with fitz.open(a.lossless) as d:
    assert len(d)==2 and not d.is_encrypted and not d.is_repaired
    raw=[]
    for page in d:
        images=page.get_images(full=True)
        assert len(images)==1 and images[0][1]==0 and images[0][2:6]==(W,H,8,'DeviceGray')
        assert abs(page.rect.width-595.2)<.01 and abs(page.rect.height-841.92)<.01
        pixels=d.xref_stream(images[0][0])
        assert len(pixels)==W*H
        raw.append(pixels)

def pdf(payloads,w,h,filter='',version='1.4'):
    b=bytearray(('%PDF-'+version+'\n').encode()+b'%\xe2\xe3\xcf\xd3\n')
    off=[0]
    def obj(i,body):
        assert i==len(off)
        off.append(len(b))
        b.extend(f'{i} 0 obj\n'.encode()+body+b'\nendobj\n')
    obj(1,b'<< /Type /Catalog /Pages 2 0 R >>')
    obj(2,b'<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>')
    for i,payload in zip((3,6),payloads):
        obj(i,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2 841.92] /Resources << /XObject << /Im0 {i+2} 0 R >> >> /Contents {i+1} 0 R >>'.encode())
        cmd=b'q 595.2 0 0 841.92 0 0 cm /Im0 Do Q\n'
        obj(i+1,f'<< /Length {len(cmd)}  >>\nstream\n'.encode()+cmd+b'\nendstream')
        obj(i+2,f'<< /Length {len(payload)} /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent 8 {filter} >>\nstream\n'.encode()+payload+b'\nendstream')
    x=len(b)
    b.extend(('xref\n0 9\n0000000000 65535 f \n'+''.join(f'{o:010d} 00000 n \n' for o in off[1:])+f'trailer\n<< /Size 9 /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n').encode())
    return bytes(b)

original=pdf(raw,W,H)
assert hashlib.sha256(original).hexdigest()==a.source_sha256, 'Source identity mismatch; do not compare'
source=a.out/'original.pdf'
source.write_bytes(original)

def render(path,engine):
    if engine=='mupdf':
        with fitz.open(path) as d:
            out=[]
            for page in d:
                p=page.get_pixmap(dpi=300,colorspace=fitz.csGRAY,alpha=False)
                out.append(np.frombuffer(p.samples,np.uint8).reshape(p.height,p.width))
            return out
    d=pdfium.PdfDocument(str(path));out=[]
    try:
        for page in d:
            bm=page.render(scale=300/72,grayscale=True)
            out.append(np.array(bm.to_pil().convert('L')))
            bm.close();page.close()
    finally:
        d.close()
    return out

refs={e:render(source,e) for e in ('mupdf','pdfium')}
rows=[]
def report(name,path,ms=None):
    values=[]
    for engine,reference in refs.items():
        candidate=render(path,engine)
        assert len(candidate)==len(reference)==2
        for page,(x,y) in enumerate(zip(reference,candidate),1):
            assert x.shape==y.shape
            mse=np.mean((x.astype(np.float32)-y)**2)
            psnr=None if not mse else float(10*np.log10(255**2/mse))
            values.append({'engine':engine,'page':page,'psnr':psnr,'ssim':float(structural_similarity(x,y,data_range=255))})
    row={'name':name,'bytes':path.stat().st_size,'encodeMs':ms,'worstPSNR':min((v['psnr'] for v in values if v['psnr'] is not None),default=None),'worstSSIM':min(v['ssim'] for v in values),'exact':all(v['psnr'] is None for v in values),'renders':values}
    rows.append(row);print(json.dumps(row),flush=True)
    (a.out/'results.json').write_text(json.dumps(rows,indent=2))

for name,path in [('Toolbox',a.toolbox),('Adobe',a.adobe),('CUPE',a.lossless)]:
    if path:report(name,path)
for codec,dpi,quality in [('JPEG',150,75),('JPEG',150,90),('JPEG',200,85),('JPEG',250,90),('JPEG',300,85),('JPEG',300,95),('JPEG2000',150,8),('JPEG2000',250,8)]:
    if codec=='JPEG2000' and not features.check('jpg_2000'):
        print('SKIP JPEG2000 unavailable');continue
    t=time.perf_counter()
    w,h=min(W,round(595.2*dpi/72)),min(H,round(841.92*dpi/72))
    payload=[]
    for pixels in raw:
        im=Image.frombytes('L',(W,H),pixels).resize((w,h),Image.Resampling.LANCZOS)
        buf=io.BytesIO()
        if codec=='JPEG':
            im.save(buf,format=codec,quality=quality,optimize=True)
        else:
            im.save(buf,format=codec,quality_mode='rates',quality_layers=[quality],irreversible=True)
        payload.append(buf.getvalue())
    name=f'{codec.lower()}-{dpi}dpi-{quality}'
    path=a.out/(name+'.pdf')
    path.write_bytes(pdf(payload,w,h,'/Filter /DCTDecode' if codec=='JPEG' else '/Filter /JPXDecode','1.4' if codec=='JPEG' else '1.5'))
    report(name,path,round((time.perf_counter()-t)*1000))

predictors=[]
for mode in ['plain','sub','up','adaptive']:
    total=0
    for pixels in raw:
        x=np.frombuffer(pixels,np.uint8).reshape(H,W)
        sub=x.copy();sub[:,1:]=x[:,1:]-x[:,:-1]
        up=x.copy();up[1:]=x[1:]-x[:-1]
        if mode=='plain':
            z=zlib.compress(pixels,6);assert zlib.decompress(z)==pixels
        else:
            arows=np.empty((H,W+1),np.uint8)
            for y in range(H):
                opts=[x[y],sub[y],up[y]]
                k={'sub':1,'up':2}.get(mode)
                if k is None:k=min(range(3),key=lambda j:np.minimum(opts[j].astype(np.int16),256-opts[j].astype(np.int16)).sum())
                arows[y,0]=k;arows[y,1:]=opts[k]
            z=zlib.compress(arows.tobytes(),6)
            decoded=np.frombuffer(zlib.decompress(z),np.uint8).reshape(arows.shape)
            prev=np.zeros(W,np.uint8)
            for y,r in enumerate(decoded):
                cur=r[1:].copy();k=r[0]
                cur=np.cumsum(cur,dtype=np.uint8) if k==1 else cur+prev if k==2 else cur
                assert np.array_equal(cur,x[y]);prev=cur
        total+=len(z)
    predictors.append({'mode':mode,'payloadBytes':total,'exact':True})
(a.out/'predictor-results.json').write_text(json.dumps(predictors,indent=2))
