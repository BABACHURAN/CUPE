"""Automatic MRC feasibility on synthetic grayscale only.
No oracle mask is passed into segmentation. Known marks are used only for evaluation.
Desktop research, no phone integration. Fail closed on quality or size.
"""
import argparse, io, json, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from skimage.metrics import structural_similarity
import fitz
import pypdfium2 as pdfium
p=argparse.ArgumentParser();p.add_argument('--out',required=True,type=Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
W,H=512,700
def pdf(images,commands):
 b=bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');off=[0]
 def obj(i,v):
  assert i==len(off);off.append(len(b));b.extend(f'{i} 0 obj\n'.encode()+v+b'\nendobj\n')
 obj(1,b'<< /Type /Catalog /Pages 2 0 R >>');obj(2,b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>')
 resources=' '.join(f'/I{i} {5+i} 0 R' for i in range(len(images)))
 obj(3,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Resources << /XObject << {resources} >> >> /Contents 4 0 R >>'.encode())
 cmd=commands.encode();obj(4,f'<< /Length {len(cmd)} >>\nstream\n'.encode()+cmd+b'\nendstream')
 for i,(payload,dictionary) in enumerate(images,5):
  obj(i,f'<< /Type /XObject /Subtype /Image /Length {len(payload)} {dictionary} >>\nstream\n'.encode()+payload+b'\nendstream')
 x=len(b);b.extend(('xref\n0 '+str(len(off))+'\n0000000000 65535 f \n'+''.join(f'{v:010d} 00000 n \n' for v in off[1:])+'trailer\n<< /Size '+str(len(off))+' /Root 1 0 R >>\nstartxref\n'+str(x)+'\n%%EOF\n').encode());return bytes(b)
def gray(w,h,bits=8):return f'/Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent {bits}'
def draw(i):return f'q {W} 0 0 {H} 0 0 cm /I{i} Do Q\n'
def save(name,data):
 f=a.out/(name+'.pdf');f.write_bytes(data);return f
def jpeg(arr,q):
 buf=io.BytesIO();Image.fromarray(arr).save(buf,format='JPEG',quality=q,optimize=True);return buf.getvalue()
def render(f,e):
 if e=='mupdf':
  with fitz.open(f) as d:
   assert len(d)==1 and not d.is_repaired
   r=d[0].get_pixmap(colorspace=fitz.csGRAY,alpha=False);return np.frombuffer(r.samples,np.uint8).reshape(r.height,r.width).copy()
 d=pdfium.PdfDocument(str(f))
 try:
  page=d[0];bm=page.render(scale=1,grayscale=True)
  try:return np.array(bm.to_pil().convert('L'))
  finally:bm.close();page.close()
 finally:d.close()
def segment(src):
 # Morphological closing estimates bright paper beneath thin dark strokes.
 # Never supplied the known fixture mask. This is not a general segmentation algorithm.
 im=Image.fromarray(src);bg=np.array(im.filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.MinFilter(15)).filter(ImageFilter.GaussianBlur(2)))
 contrast=bg.astype(np.int16)-src.astype(np.int16)
 mask=contrast>=40
 # Reject large dark regions/photos rather than turn them into a monochrome mask.
 if mask.mean()>.25 or mask.mean()<.001:return None
 low=np.array(Image.fromarray(bg).resize((W//4,H//4),Image.Resampling.LANCZOS))
 # Foreground luminance from observed pixels, not the ground truth.
 ink=int(np.median(src[mask]))
 return low,mask,ink
def assess(path,source,marks):
 metrics=[]
 for e in ['mupdf','pdfium']:
  x,y=render(source,e),render(path,e);assert x.shape==y.shape==(H,W)
  delta=np.abs(x.astype(np.int16)-y.astype(np.int16));mse=float(np.mean(delta.astype(np.float64)**2))
  s=float(structural_similarity(x,y,data_range=255,gaussian_weights=True,sigma=1.5,use_sample_covariance=False))
  detail=float(np.max(delta[marks])) if marks.any() else 0
  metrics.append({'renderer':e,'psnr':None if mse==0 else float(10*np.log10(255**2/mse)),'ssim':s,'maxAbsoluteError':int(delta.max()),'maxKnownMarkError':detail})
 ok=all((v['psnr'] is None or v['psnr']>=35) and v['ssim']>=.98 and v['maxAbsoluteError']<=24 and v['maxKnownMarkError']<=12 for v in metrics)
 return {'bytes':path.stat().st_size,'metrics':metrics,'qualityPass':ok}
y,x=np.indices((H,W));dark=(y%37<3)&(x>35)&(x<W-35)&(((x+y//37*7)%87)<62)
bg=np.clip(232+12*np.sin(x/70)+7*np.cos(y/90),0,255).astype(np.uint8)
faint=(y%137==19)&(x>42)&(x<W-42)&~dark
rng=np.random.default_rng(42)
rows=[]
for kind in ['clean','faint','noisy','photo-like']:
 src=np.where(dark,0,bg).astype(np.uint8);marks=dark.copy()
 if kind=='faint':
  src[faint]=np.maximum(0,src[faint].astype(np.int16)-22);marks|=faint
 if kind=='noisy':
  src=np.clip(src.astype(np.int16)+rng.integers(-10,11,size=src.shape),0,255).astype(np.uint8)
 if kind=='photo-like':
  src=np.clip(130+90*np.sin(x/23)*np.cos(y/29)+rng.integers(-5,6,size=src.shape),0,255).astype(np.uint8);marks=np.zeros_like(dark)
 source=save(kind+'-source',pdf([(src.tobytes(),gray(W,H))],draw(0)))
 exact=save(kind+'-flate',pdf([(zlib.compress(src.tobytes()),gray(W,H)+' /Filter /FlateDecode')],draw(0)))
 exactStats=assess(exact,source,marks);assert all(v['psnr'] is None for v in exactStats['metrics'])
 candidates=[{'codec':'flate',**exactStats}]
 for q in [75,90,95]:
  f=save(kind+'-jpeg-'+str(q),pdf([(jpeg(src,q),gray(W,H)+' /Filter /DCTDecode')],draw(0)))
  candidates.append({'codec':'jpeg-'+str(q),**assess(f,source,marks)})
 segmented=segment(src)
 if segmented is not None:
  low,mask,ink=segmented
  # PDF stencil paints pixels whose mask bit decodes to zero: /Decode [1 0].
  packed=zlib.compress(np.packbits(mask,axis=1).tobytes())
  f=save(kind+'-auto-mrc',pdf([(jpeg(low,85),gray(W//4,H//4)+' /Filter /DCTDecode'),(packed,f'/Width {W} /Height {H} /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Filter /FlateDecode')],draw(0)+f'{ink/255:.8f} g\n'+draw(1)))
  candidates.append({'codec':'auto-mrc',**assess(f,source,marks),'maskFraction':float(mask.mean()),'foregroundGray':ink})
 else:candidates.append({'codec':'auto-mrc','qualityPass':False,'reason':'mask-coverage-reject'})
 accepted=[c for c in candidates if c['qualityPass'] and c['bytes']<source.stat().st_size]
 selected=min(accepted,key=lambda c:c['bytes'])['codec'] if accepted else 'original'
 row={'kind':kind,'sourceBytes':source.stat().st_size,'selected':selected,'candidates':candidates};rows.append(row);print('MRC_AUTO_RESULT '+json.dumps(row),flush=True)
(a.out/'mrc-results.json').write_text(json.dumps(rows,indent=2))
