#!/usr/bin/env python3
"""Generate deterministic synthetic large PDF inputs locally, never commit PDFs."""
import argparse, hashlib, json, pathlib, random, shutil, subprocess, zlib, io
from PIL import Image, ImageDraw, ImageFont, __version__ as pillow_version
from datetime import datetime, timezone
W,H=2480,3508
PW,PH=W*72/300,H*72/300
def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
class PDF:
    def __init__(self,path):
        self.f=path.open('wb');self.f.write(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');self.offsets={}
    def obj(self,i,body,stream=None):
        self.offsets[i]=self.f.tell();self.f.write(f'{i} 0 obj\n'.encode()+body)
        if stream is not None:self.f.write(b'\nstream\n'+stream+b'\nendstream')
        self.f.write(b'\nendobj\n')
    def finish(self):
        x=self.f.tell();n=max(self.offsets)+1
        self.f.write(f'xref\n0 {n}\n0000000000 65535 f \n'.encode())
        for i in range(1,n):self.f.write((f'{self.offsets[i]:010} 00000 n \n' if i in self.offsets else '0000000000 00000 f \n').encode())
        self.f.write(f'trailer\n<< /Size {n} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode());self.f.close()
def stream(pdf,i,data,extra=''):
    pdf.obj(i,f'<< /Length {len(data)} {extra} >>'.encode(),data)
def image_page(i,bitonal=False):
    rng=random.Random(64000+i);im=Image.new('L',(W,H),255 if bitonal else 236);d=ImageDraw.Draw(im)
    font=ImageFont.load_default(size=38)
    d.text((180,120),f'CUPE synthetic document - page {i:04}',font=font,fill=0)
    for y in range(245,H-160,90):
        x=180
        for _ in range(14):
            length=rng.randint(34,120)
            d.rectangle((x,y,x+length,y+11),fill=0 if bitonal else rng.randint(12,75));x+=length+rng.randint(12,30)
    if bitonal:
        packed=im.convert('1',dither=Image.Dither.NONE).tobytes();stride=(W+7)//8
        data=zlib.compress(b''.join(b'\0'+packed[y*stride:(y+1)*stride] for y in range(H)))
        return data,f'/Filter /FlateDecode /BitsPerComponent 1 /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 1 /Columns {W} >>'
    # Mild paper texture, deterministic per page. Not real scanned documents.
    noise=Image.frombytes('L',(310,439),rng.randbytes(310*439)).resize((W,H))
    im=Image.blend(im,noise,.055);b=io.BytesIO();im.save(b,format='JPEG',quality=85,optimize=False)
    return b.getvalue(),'/Filter /DCTDecode /BitsPerComponent 8'
def make(path,kind,count):
    pdf=PDF(path);pdf.obj(1,b'<< /Type /Catalog /Pages 2 0 R >>')
    ids=[4+3*i for i in range(count)]
    pdf.obj(2,('<< /Type /Pages /Count '+str(count)+' /Kids ['+' '.join(f'{i} 0 R' for i in ids)+'] >>').encode())
    pdf.obj(3,b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    for i,p in enumerate(ids,1):
        photo=kind in ('scan','bitonal') or (kind=='mixed' and i%2==0)
        rotate=90 if kind=='mixed' and i%10==0 else 0
        if photo:
            data,extra=image_page(i,kind=='bitonal')
            resources=f'<< /XObject << /Im0 {p+2} 0 R >> >>'
            commands=f'q {PW:.6f} 0 0 {PH:.6f} 0 0 cm /Im0 Do Q\n'.encode()
            stream(pdf,p+2,data,f'/Type /XObject /Subtype /Image /Width {W} /Height {H} /ColorSpace /DeviceGray {extra}')
        else:
            resources='<< /Font << /F1 3 0 R >> >>'
            commands=(f'BT /F1 14 Tf 35 {PH-45:.3f} Td (CUPE searchable page {i}) Tj ET\n'+''.join(f'BT /F1 10 Tf 35 {PH-80-14*j:.3f} Td (Line {j} - vector document page {i}) Tj ET\n' for j in range(45))+'0 0 1 RG 40 30 100 15 re S\n').encode()
        pdf.obj(p,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PW:.6f} {PH:.6f}] /Rotate {rotate} /Resources {resources} /Contents {p+1} 0 R >>'.encode())
        stream(pdf,p+1,commands)
    pdf.finish()
def main():
    p=argparse.ArgumentParser();p.add_argument('--out',default='fixtures-alpha6');p.add_argument('--pages',type=int,default=500);p.add_argument('--kind',choices=['all','scan','vector','mixed','bitonal'],default='all');a=p.parse_args()
    if not 1<=a.pages<=500:p.error('pages must be 1..500')
    out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True);files={}
    for kind in (['scan','vector','mixed','bitonal'] if a.kind=='all' else [a.kind]):
        path=out/f'{kind}-{a.pages}.pdf';make(path,kind,a.pages);files[path.name]={'kind':kind,'pages':a.pages,'bytes':path.stat().st_size,'sha256':sha(path)};print(path,files[path.name],flush=True)
    if a.kind=='all':
        src=out/f'vector-{a.pages}.pdf';broken=out/'truncated.pdf'
        with src.open('rb') as f,broken.open('wb') as g:g.write(f.read(min(src.stat().st_size//2,1024*1024)))
        files[broken.name]={'kind':'truncated','bytes':broken.stat().st_size,'sha256':sha(broken)}
        # Small controlled high-expansion fixture: 4 MiB decoded upper bound, no runaway bomb.
        path=out/'bounded-expansion.pdf';pdf=PDF(path);pdf.obj(1,b'<< /Type /Catalog /Pages 2 0 R >>');pdf.obj(2,b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');pdf.obj(3,b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> /Contents 4 0 R >>');stream(pdf,4,zlib.compress(b' '* (4*1024*1024)),'/Filter /FlateDecode');pdf.finish()
        files[path.name]={'kind':'bounded-expansion','pages':1,'decoded_content_bytes':4*1024*1024,'bytes':path.stat().st_size,'sha256':sha(path)}
        if shutil.which('qpdf'):
            path=out/'encrypted.pdf';subprocess.run(['qpdf','--encrypt','fixture-user','fixture-owner','256','--',str(src),str(path)],check=True);files[path.name]={'kind':'encrypted','pages':a.pages,'bytes':path.stat().st_size,'sha256':sha(path),'synthetic_password':'fixture-user'}
        else:print('qpdf not installed: encrypted fixture skipped',flush=True)
    (out/'manifest.json').write_text(json.dumps({'revision':'alpha6-step0-fixtures-v1','pillow':pillow_version,'pages':a.pages,'image_dimensions':[W,H],'dpi':300,'files':files},indent=2),encoding='utf-8')
if __name__=='__main__':main()
