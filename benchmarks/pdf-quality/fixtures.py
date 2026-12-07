"""Small deterministic detail-rich fixtures, not a real-world handwriting corpus."""
import sys,pathlib,io,json,random
from PIL import Image,ImageDraw,ImageFont
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'large-pdf'))
from generate import PDF,stream,sha,make,W,H,PW,PH
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
# Two image-only pages with small letters, equations, low-contrast strokes and fine grids.
path=out/'scan-detail.pdf';pdf=PDF(path)
pdf.obj(1,b'<< /Type /Catalog /Pages 2 0 R >>')
pdf.obj(2,b'<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>')
for i,p in enumerate([3,6],1):
    im=Image.new('RGB',(W,H),(249,248,245));d=ImageDraw.Draw(im);rng=random.Random(73400+i)
    d.text((160,120),f'CUPE quality fixture {i}: fine details',font=ImageFont.load_default(size=54),fill=(18,18,18))
    y=260
    for size in (12,16,20,24,32,40):
        f=ImageFont.load_default(size=size)
        for k in range(4):
            d.text((180,y),f'{size}px: x^2 + y^2 = r^2; 0.001, 0.007, 1.01; I l 1 O 0; E=mc^2',font=f,fill=(30+k*35,30+k*35,30+k*35))
            y+=size+14
        y+=25
    for x in range(180,2250,27):d.line((x,1500,x,2300),fill=(150,175,190),width=1)
    for yy in range(1500,2301,27):d.line((180,yy,2250,yy),fill=(150,175,190),width=1)
    d.line([(180+x,1900+int(150*__import__('math').sin(x/80))) for x in range(2070)],fill=(25,55,150),width=2)
    for j in range(12):
        yy=2500+55*j
        d.line([(180+k*9,yy+rng.randint(-3,3)) for k in range(200)],fill=(90+j*6,90+j*6,90+j*6),width=1+j%2)
    b=io.BytesIO();im.save(b,format='JPEG',quality=95,subsampling=0)
    data=b.getvalue()
    pdf.obj(p,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PW:.6f} {PH:.6f}] /Resources << /XObject << /Im0 {p+2} 0 R >> >> /Contents {p+1} 0 R >>'.encode())
    stream(pdf,p+1,f'q {PW:.6f} 0 0 {PH:.6f} 0 0 cm /Im0 Do Q\n'.encode())
    stream(pdf,p+2,data,f'/Type /XObject /Subtype /Image /Width {W} /Height {H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode')
pdf.finish()
mixed=out/'mixed-2.pdf';make(mixed,'mixed',2)
files={p.name:{'kind':kind,'pages':2,'bytes':p.stat().st_size,'sha256':sha(p)} for p,kind in [(path,'scan'),(mixed,'mixed')]}
(out/'manifest.json').write_text(json.dumps({'revision':'quality-fixtures-v1','files':files},indent=2))
print(json.dumps(files))
