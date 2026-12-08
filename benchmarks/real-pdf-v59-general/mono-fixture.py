"""Derived route-coverage images; one independent TIFF Group4 strip per image."""
import pathlib,fitz,numpy as np,io,zlib,base64
from PIL import Image
root=pathlib.Path('/tmp/evidence')
doc=fitz.open()
w,h=257,128
for i in range(5):
    a=np.ones((h,w),dtype=np.uint8)*255
    for y in range(h):
        if y%32<25:
            for x in range(8+y//9,w-10,32):a[y,x:x+5]=0
    a[4:50,5]=0
    a[1:3,10+i*5:13+i*5]=0  # unique PNG prevents PyMuPDF object reuse
    if i==3:a=255-a
    im=Image.fromarray(a).convert('1',dither=Image.Dither.NONE)
    packed=im.tobytes()
    png=io.BytesIO();im.save(png,format='PNG')
    p=doc.new_page(width=w*72/100,height=h*72/100);x=p.insert_image(p.rect,stream=png.getvalue())
    extra=''
    if i==0:
        payload=packed
    elif i==1:
        stride=(w+7)//8
        payload=zlib.compress(b''.join(b'\0'+packed[j*stride:(j+1)*stride] for j in range(h)),1)
        extra=f'/Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 1 /Columns {w} >>'
    else:
        tif=io.BytesIO();im.save(tif,format='TIFF',compression='group4')
        b=tif.getvalue();t=Image.open(io.BytesIO(b));offsets=t.tag_v2[273];counts=t.tag_v2[279];assert len(offsets)==len(counts)==1
        payload=b[offsets[0]:offsets[0]+counts[0]]
        fax=f'<< /K -1 /Columns {w} /Rows {h} /BlackIs1 {"true" if i==3 else "false"} >>'
        if i==2:extra=f'/Filter /CCITTFaxDecode /DecodeParms {fax}'
        else:
            # Deliberately whitespace-heavy ASCII85 to ensure the replacement route
            # has a meaningful byte-saving opportunity; source still valid PDF.
            payload=b' '.join(bytes([v]) for v in base64.a85encode(payload))+b'~>'
            extra=f'/Filter [/ASCII85Decode /CCITTFaxDecode] /DecodeParms [null {fax}]'
            if i==3:extra+=' /Decode [1 0]'
    doc.update_stream(x,payload,compress=False)
    doc.update_object(x,f'<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /BitsPerComponent 1 /ColorSpace /DeviceGray {extra} /Length {len(payload)} >>')
doc.save(root/'mono.pdf',deflate=False)
