"""Generate actual displayed image streams (no padding) for controlled size/pixel stress.
Raw and Flate streams encode identical grayscale pixels. Fixtures are synthetic,
not a representative corpus of real camera photos. Sizes are measured, not assumed.
"""
import argparse, json, pathlib, random, sys, zlib
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'large-pdf'))
from generate import PDF,stream,sha
p=argparse.ArgumentParser()
p.add_argument('--out',required=True)
p.add_argument('--pages',type=int,required=True)
p.add_argument('--raw-pages',type=int,required=True)
p.add_argument('--resolution',choices=['standard','600dpi'],default='standard')
a=p.parse_args()
if not 1<=a.pages<=100 or not 0<=a.raw_pages<=a.pages:p.error('bounded fixture: 1..100 pages, raw-pages <= pages')
w,h=(2660,3760) if a.resolution=='standard' else (4960,7016)
if w*h*a.pages>1_100_000_000:p.error('decoded fixture exceeds 1.1 GB')
pw,ph=595.2,841.92
out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
path=out/'scan-stress.pdf';pdf=PDF(path)
ids=[3+3*i for i in range(a.pages)]
pdf.obj(1,b'<< /Type /Catalog /Pages 2 0 R >>')
pdf.obj(2,('<< /Type /Pages /Count '+str(a.pages)+' /Kids ['+' '.join(f'{i} 0 R' for i in ids)+'] >>').encode())
# Interleave raw pages so encoding changes do not correlate with page position.
raw_indices={i for i in range(a.pages) if (i+1)*a.raw_pages//a.pages!=i*a.raw_pages//a.pages}
for i,p in enumerate(ids):
    rng=random.Random(61923+i)
    # Fine real displayed content, deterministic grayscale page texture and detail.
    texture=Image.frombytes('L',(133,188),rng.randbytes(133*188)).resize((w,h),Image.Resampling.BILINEAR)
    im=Image.blend(Image.new('L',(w,h),247),texture,.035);texture.close()
    d=ImageDraw.Draw(im)
    scale=w/2660
    font=ImageFont.load_default(size=round(40*scale));small=ImageFont.load_default(size=round(22*scale))
    d.text((round(150*scale),round(120*scale)),f'CUPE size stress page {i+1:03}',font=font,fill=10)
    for j in range(45):
        y=round((250+j*62)*scale)
        d.text((round(150*scale),y),f'{j:02}  x^2 + y^2 = r^2    0.001   {rng.randrange(100000):05}   I l 1 O 0',font=small,fill=25+j%4*20)
        d.line((round(1450*scale),y,round((1650+rng.randrange(700))*scale),y),fill=65+j%3*30,width=max(1,round(scale)))
    for j in range(12):
        y=round((3200+j*35)*scale)
        d.line([(round((150+k*11)*scale),y+round(rng.randint(-3,3)*scale)) for k in range(190)],fill=90+j*7,width=max(1,round(scale)))
    raw=im.tobytes();im.close()
    payload=raw if i in raw_indices else zlib.compress(raw,6)
    filt='' if i in raw_indices else '/Filter /FlateDecode'
    pdf.obj(p,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw} {ph}] /Resources << /XObject << /Im0 {p+2} 0 R >> >> /Contents {p+1} 0 R >>'.encode())
    stream(pdf,p+1,f'q {pw} 0 0 {ph} 0 0 cm /Im0 Do Q\n'.encode())
    stream(pdf,p+2,payload,f'/Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent 8 {filt}')
    del raw,payload
pdf.finish()
meta={'kind':'scan','pages':a.pages,'bytes':path.stat().st_size,'sha256':sha(path),'width':w,'height':h,'rawPages':a.raw_pages,'flatePages':a.pages-a.raw_pages,'decodedImageBytes':w*h*a.pages,'effectiveDpi':w*72/pw}
(out/'manifest.json').write_text(json.dumps({'revision':'size-pixel-stress-v1','files':{path.name:meta}},indent=2))
print('SIZE_FIXTURE '+json.dumps(meta),flush=True)
