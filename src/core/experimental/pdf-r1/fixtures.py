"""Deterministic synthetic corpus; no personal PDFs. Requires Pillow and PyMuPDF."""
import pathlib,random,zlib,io,sys
from PIL import Image,ImageDraw
import fitz
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
def make(name,pages,kind,w=320,h=480):
 objs=[b'',b'',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];kids=[]
 def add(x):objs.append(x);return len(objs)
 def stream(d,b):return b'<< '+d+b' /Length '+str(len(b)).encode()+b' >>\nstream\n'+b+b'\nendstream'
 for i in range(pages):
  mode=kind if kind!='mixed' else ['raw','jpeg','vector','flate'][i%4];res='';draw='';
  if mode!='vector':
   rng=random.Random(i+4321)
   if mode=='mono':
    rowbytes=(w+7)//8;raw=bytes(0 if ((j//rowbytes+i)%24<3 and 4<=j%rowbytes<rowbytes-4) else 255 for j in range(rowbytes*h));bpc=1;cs='DeviceGray';enc=raw;f=''
   elif mode=='jpeg':
    # Gradient + deterministic texture, JPEG already compressed.
    raw=bytes((x*3+y*2+rng.randrange(18))%256 for y in range(h) for x in range(w));im=Image.frombytes('L',(w,h),raw);buf=io.BytesIO();im.save(buf,format='JPEG',quality=88);enc=buf.getvalue();bpc=8;cs='DeviceGray';f='/Filter /DCTDecode'
   else:
    raw=bytes(30 if (y+i)%27<3 and 15<x<w-15 else (238+(x+y+i)%12) for y in range(h) for x in range(w));bpc=8;cs='DeviceGray';enc=zlib.compress(raw,1) if mode=='flate' else raw;f='/Filter /FlateDecode' if mode=='flate' else ''
   im=add(stream(f'/Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /{cs} /BitsPerComponent {bpc} {f}'.encode(),enc));res=f'/XObject << /Im0 {im} 0 R >>';draw='q 270 0 0 405 15 40 cm /Im0 Do Q\n'
  else:draw=''.join(f'{j%10/10:.1f} 0.3 0.6 RG {20+j} {50+j*3} 200 10 re S\n' for j in range(100))
  c=add(stream(b'',(draw+f'BT /F1 12 Tf 20 20 Td (Page {i+1} - PDF-R1 fixture) Tj ET').encode()));kids.append(add(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 460] /Resources << {res} /Font << /F1 3 0 R >> >> /Contents {c} 0 R >>'.encode()))
 objs[0]=b'<< /Type /Catalog /Pages 2 0 R >>';objs[1]=f'<< /Type /Pages /Count {pages} /Kids [{" ".join(f"{i} 0 R" for i in kids)}] >>'.encode();info=add(b'<< /Title (PDF-R1 synthetic) /Author (CUPE fixtures) >>')
 out=bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');offs=[0]
 for i,o in enumerate(objs,1):offs.append(len(out));out.extend(f'{i} 0 obj\n'.encode()+o+b'\nendobj\n')
 xref=len(out);out.extend(f'xref\n0 {len(offs)}\n0000000000 65535 f \n'.encode());out.extend(''.join(f'{x:010} 00000 n \n' for x in offs[1:]).encode());out.extend(f'trailer\n<< /Root 1 0 R /Info {info} 0 R /Size {len(offs)} >>\nstartxref\n{xref}\n%%EOF\n'.encode());(root/name).write_bytes(out)
make('gray-raw.pdf',12,'raw');make('gray-flate.pdf',30,'flate');make('mono-340.pdf',340,'mono',256,384);make('jpeg-24.pdf',24,'jpeg');make('mixed-40.pdf',40,'mixed');make('vector-500.pdf',500,'vector');make('gray-large.pdf',80,'raw',320,480)
with fitz.open(root/'mixed-40.pdf') as d:
 d[0].add_text_annot((20,40),'Protected note');d.save(root/'annotated.pdf')
with fitz.open(root/'gray-raw.pdf') as d:d.save(root/'encrypted.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='owner-test',user_pw='user-test')
(root/'truncated.pdf').write_bytes((root/'gray-raw.pdf').read_bytes()[:400])
