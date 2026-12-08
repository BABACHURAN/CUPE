"""Desktop-only codec feasibility; never shipped in browser runtime.
CCITT G4 exact binary test, JP2 vs JPEG, oracle-mask MRC upper-bound.
Synthetic small input; no real-document segmentation or mobile benchmarks.
"""
import argparse, io, json, time, zlib
from pathlib import Path
import numpy as np
import fitz
import pypdfium2 as pdfium
from PIL import Image, features
from skimage.metrics import structural_similarity
p=argparse.ArgumentParser();p.add_argument('--out',required=True,type=Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
W,H=512,700
def pdf(images,commands,version='1.4'):
    b=bytearray(('%PDF-'+version+'\n').encode()+b'%\xe2\xe3\xcf\xd3\n');off=[0]
    def obj(i,v):
        assert i==len(off);off.append(len(b));b.extend(f'{i} 0 obj\n'.encode()+v+b'\nendobj\n')
    obj(1,b'<< /Type /Catalog /Pages 2 0 R >>');obj(2,b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>')
    resources=' '.join(f'/I{i} {5+i} 0 R' for i in range(len(images)))
    obj(3,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Resources << /XObject << {resources} >> >> /Contents 4 0 R >>'.encode())
    cmd=commands.encode();obj(4,f'<< /Length {len(cmd)} >>\nstream\n'.encode()+cmd+b'\nendstream')
    for i,(payload,dictionary) in enumerate(images,5):
        obj(i,f'<< /Type /XObject /Subtype /Image /Length {len(payload)} {dictionary} >>\nstream\n'.encode()+payload+b'\nendstream')
    x=len(b);b.extend(('xref\n0 '+str(len(off))+'\n0000000000 65535 f \n'+''.join(f'{v:010d} 00000 n \n' for v in off[1:])+'trailer\n<< /Size '+str(len(off))+' /Root 1 0 R >>\nstartxref\n'+str(x)+'\n%%EOF\n').encode())
    return bytes(b)
def gray(w,h,bits=8):return f'/Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent {bits}'
def draw(i):return f'q {W} 0 0 {H} 0 0 cm /I{i} Do Q\n'
def write(name,data):
    path=a.out/(name+'.pdf');path.write_bytes(data);return path
def render(path,engine):
    if engine=='mupdf':
        with fitz.open(path) as d:
            p=d[0].get_pixmap(colorspace=fitz.csGRAY,alpha=False)
            return np.frombuffer(p.samples,np.uint8).reshape(p.height,p.width).copy()
    d=pdfium.PdfDocument(str(path))
    try:
        page=d[0];bm=page.render(scale=1,grayscale=True)
        try:return np.array(bm.to_pil().convert('L'))
        finally:bm.close();page.close()
    finally:d.close()
def assess(name,path,source):
    metrics=[]
    for e in ['mupdf','pdfium']:
        x,y=render(source,e),render(path,e);assert x.shape==y.shape==(H,W)
        mse=float(np.mean((x.astype(np.float64)-y)**2))
        metrics.append({'renderer':e,'exact':mse==0,'psnr':None if mse==0 else 10*np.log10(255**2/mse),'ssim':float(structural_similarity(x,y,data_range=255))})
    row={'name':name,'bytes':path.stat().st_size,'metrics':metrics};print('FEASIBILITY_RESULT '+json.dumps(row),flush=True);return row
y,x=np.indices((H,W));mask=((y%37)<3)&(x>35)&(x<W-35)&(((x+y//37*7)%87)<62)
binary=np.where(mask,0,255).astype(np.uint8)
packed=np.packbits(binary==255,axis=1).tobytes()
source=write('binary-source',pdf([(binary.tobytes(),gray(W,H))],draw(0)))
rows=[assess('packed-flate',write('packed-flate',pdf([(zlib.compress(packed),gray(W,H,1)+' /Filter /FlateDecode')],draw(0))),source)]
assert all(m['exact'] for m in rows[-1]['metrics'])
# TIFF Group4 is a desktop reference encoder. Require a single valid strip.
buf=io.BytesIO();Image.fromarray(binary).convert('1').save(buf,format='TIFF',compression='group4',tiffinfo={278:H})
data=buf.getvalue()
with Image.open(io.BytesIO(data)) as im:
    assert np.array_equal(np.array(im.convert('L')),binary)
    assert im.tag_v2[259]==4 and im.tag_v2.get(266,1)==1
    offsets,lengths=im.tag_v2[273],im.tag_v2[279]
    assert len(offsets)==len(lengths)==1, 'single strip required'
    fax=data[offsets[0]:offsets[0]+lengths[0]]
valid=[]
for black in ['true','false']:
    path=write('ccitt-'+black,pdf([(fax,gray(W,H,1)+f' /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns {W} /Rows {H} /BlackIs1 {black} >>')],draw(0)))
    r=assess('ccitt-'+black,path,source)
    if all(m['exact'] for m in r['metrics']):valid.append(r)
assert len(valid)==1,'CCITT polarity exact gate';rows.extend(valid)
# Oracle mask MRC: known foreground mask, NOT a real segmentation algorithm.
bg=np.clip(232+12*np.sin(x/70)+7*np.cos(y/90),0,255).astype(np.uint8)
mixed=np.where(mask,0,bg).astype(np.uint8)
source=write('mixed-source',pdf([(mixed.tobytes(),gray(W,H))],draw(0)))
def encode(arr,codec,**opts):
    b=io.BytesIO();Image.fromarray(arr).save(b,format=codec,**opts);return b.getvalue()
for q in [75,90]:
    jpeg=encode(mixed,'JPEG',quality=q,optimize=True)
    rows.append(assess('jpeg-'+str(q),write('jpeg-'+str(q),pdf([(jpeg,gray(W,H)+' /Filter /DCTDecode')],draw(0))),source))
if features.check('jpg_2000'):
    for rate in [8,16]:
        jp2=encode(mixed,'JPEG2000',quality_mode='rates',quality_layers=[rate],irreversible=True)
        rows.append(assess('jp2-'+str(rate),write('jp2-'+str(rate),pdf([(jp2,gray(W,H)+' /Filter /JPXDecode')],draw(0),'1.5')),source))
else:print('FEASIBILITY_SKIP JPEG2000 codec unavailable')
low=np.array(Image.fromarray(bg).resize((W//4,H//4),Image.Resampling.LANCZOS))
background=encode(low,'JPEG',quality=75,optimize=True)
maskz=zlib.compress(np.packbits(mask,axis=1).tobytes())
for decode in ['1 0','0 1']:
    path=write('mrc-'+decode.replace(' ','-'),pdf([(background,gray(W//4,H//4)+' /Filter /DCTDecode'),(maskz,f'/Width {W} /Height {H} /ImageMask true /BitsPerComponent 1 /Decode [{decode}] /Filter /FlateDecode')],draw(0)+'0 g\n'+draw(1)))
    r=assess('oracle-mrc-'+decode,path,source)
    if all(m['ssim']>.95 for m in r['metrics']):rows.append(r)
(a.out/'results.json').write_text(json.dumps({'scope':'synthetic desktop feasibility, oracle mask, no phone implementation','rows':rows},indent=2))
