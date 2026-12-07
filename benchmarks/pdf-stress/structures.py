"""Orthogonal document-structure stress cases; bounded synthetic fixtures only."""
import argparse,io,json,pathlib,random,subprocess,sys,zlib
from PIL import Image,ImageDraw,ImageFont
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'large-pdf'))
from generate import PDF,stream,sha
p=argparse.ArgumentParser();p.add_argument('--out',required=True);a=p.parse_args()
out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
def make_image(w,h,mode,seed):
    im=Image.new('RGB',(w,h),(244,242,236));d=ImageDraw.Draw(im)
    rng=random.Random(seed)
    f=ImageFont.load_default(size=max(12,w//55))
    d.text((w//20,h//20),f'CUPE detail {seed} x^2 + y^2 = r^2',font=f,fill=(25,25,25))
    for j in range(28):
        y=h//8+j*h//40
        d.text((w//20,y),f'{j:02}  0.001  I l 1  O 0  {rng.randrange(100000):05}',font=f,fill=(20+j%4*30,30,45))
        d.line((w//2,y,w*9//10,y),fill=(20+j*6,80,150),width=max(1,w//2000))
    for j in range(16):
        x=w//20+j*w//20
        d.line((x,h*8//10,x,h*9//10),fill=(j*14,70,200-j*8),width=max(1,w//1500))
    if mode!='RGB':
        converted=im.convert(mode);im.close();im=converted
    return im
def embed(pdf,obj,w,h,mode,encoding,seed,mask=None):
    im=make_image(w,h,mode,seed)
    colors={'RGB':'DeviceRGB','L':'DeviceGray','CMYK':'DeviceCMYK','1':'DeviceGray'}
    bits=1 if mode=='1' else 8
    extra=''
    if encoding=='jpeg':
        b=io.BytesIO();im.save(b,format='JPEG',quality=94);data=b.getvalue()
        filt='/Filter /DCTDecode'
        if mode=='CMYK':extra+=' /Decode [1 0 1 0 1 0 1 0]'
    else:
        data=zlib.compress(im.tobytes(),6);filt='/Filter /FlateDecode'
    im.close()
    if mask is not None:
        # Soft mask: actual per-pixel varying transparency, not an unused object.
        alpha=Image.linear_gradient('L').resize((w,h))
        stream(pdf,mask,zlib.compress(alpha.tobytes(),6),f'/Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode')
        alpha.close();extra+=f' /SMask {mask} 0 R'
    stream(pdf,obj,data,f'/Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /{colors[mode]} /BitsPerComponent {bits} {filt}{extra}')
def make(case,pages):
    folder=out/case;folder.mkdir(exist_ok=True);path=folder/'document.pdf'
    pdf=PDF(path);ids=[10+5*i for i in range(pages)]
    interactive=case=='interactive'
    catalog='<< /Type /Catalog /Pages 2 0 R'
    if interactive:catalog+=' /Outlines 4 0 R /PageMode /UseOutlines'
    pdf.obj(1,(catalog+' >>').encode())
    pdf.obj(2,('<< /Type /Pages /Count '+str(pages)+' /Kids ['+' '.join(f'{i} 0 R' for i in ids)+'] >>').encode())
    pdf.obj(3,b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    if interactive:
        pdf.obj(4,b'<< /Type /Outlines /First 5 0 R /Last 5 0 R /Count 1 >>')
        pdf.obj(5,f'<< /Title (CUPE bookmark) /Parent 4 0 R /Dest [{ids[0]} 0 R /Fit] >>'.encode())
    if case=='shared1000':embed(pdf,6,120,170,'RGB','jpeg',88)
    for i,obj in enumerate(ids):
        pw,ph=595.2,841.92;rot=0;crop='';mask=None
        w,h=1800,2546;mode='RGB';encoding='jpeg'
        if case=='geometry':
            pw,ph=[(595.2,841.92),(841.92,595.2),(612,792),(420,595),(842,1191),(595.2,841.92)][i]
            rot=[0,0,90,180,270,0][i];w,h=round(pw*2),round(ph*2)
            if i in (2,5):crop=f' /CropBox [10 12 {pw-10} {ph-12}]'
        elif case=='colors':
            mode,encoding=[('RGB','jpeg'),('L','jpeg'),('CMYK','jpeg'),('RGB','flate'),('L','flate'),('1','flate')][i]
        elif case=='alpha':mask=obj+3;encoding='flate'
        elif case=='bigpixel':w,h=6000,8000
        elif case=='shared1000':pw,ph=144,204
        if case=='shared1000':imref=6
        else:
            imref=obj+2;embed(pdf,imref,w,h,mode,encoding,seed=10000+i,mask=mask)
        text=''
        if interactive:
            text=f'BT /F1 14 Tf 30 30 Td (Searchable text page {i+1}) Tj ET\n'
        commands=f'q {pw} 0 0 {ph} 0 0 cm /Im0 Do Q\n'+text
        annotation=''
        if interactive:
            annotation=f' /Annots [{obj+4} 0 R]'
            pdf.obj(obj+4,b'<< /Type /Annot /Subtype /Link /Rect [20 20 200 50] /Border [0 0 0] /A << /S /URI /URI (https://example.com/) >> >>')
        pdf.obj(obj,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw} {ph}] /Rotate {rot}{crop}{annotation} /Resources << /Font << /F1 3 0 R >> /XObject << /Im0 {imref} 0 R >> >> /Contents {obj+1} 0 R >>'.encode())
        stream(pdf,obj+1,commands.encode())
    pdf.finish()
    meta={'kind':'scan','case':case,'pages':pages,'bytes':path.stat().st_size,'sha256':sha(path)}
    (folder/'manifest.json').write_text(json.dumps({'revision':'structure-stress-v1','files':{path.name:meta}},indent=2))
    print('STRUCTURE_FIXTURE '+json.dumps(meta),flush=True)
    return path
for case,pages in [('geometry',6),('colors',6),('alpha',2),('bigpixel',1),('interactive',3),('shared1000',1000)]:make(case,pages)
# Protected and corrupt inputs are deliberately handled by the external preflight,
# not passed to the unsupported raster path. Not a production protection test.
src=out/'interactive'/'document.pdf';protected=out/'encrypted.pdf';broken=out/'truncated.pdf'
subprocess.run(['qpdf','--encrypt','fixture-user','fixture-owner','256','--',str(src),str(protected)],check=True)
with src.open('rb') as f:broken.write_bytes(f.read(src.stat().st_size//2))
(out/'preflight-manifest.json').write_text(json.dumps({x.name:{'bytes':x.stat().st_size,'sha256':sha(x)} for x in (protected,broken)},indent=2))
