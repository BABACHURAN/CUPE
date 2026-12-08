"""Independent native and scaled renderer comparison. Exact routes require native equality.
Resize uses separate strict visual gate; no relaxing failures to get a pass.
"""
import argparse,pathlib,json,fitz,numpy as np,pypdfium2 as pdfium,subprocess
from skimage.metrics import structural_similarity
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('candidate');p.add_argument('report');a=p.parse_args()
r=json.load(open(a.report));s=fitz.open(a.source);d=fitz.open(a.candidate);u=pdfium.PdfDocument(a.source);v=pdfium.PdfDocument(a.candidate)
assert len(s)==len(d)==len(u)==len(v);assert pathlib.Path(a.candidate).stat().st_size<pathlib.Path(a.source).stat().st_size
subprocess.run(['qpdf','--check',a.candidate],check=True)
dec={x['page']:x for x in r['decisions']};worst=0;psnr=100.;ssim=1.;native=0;renders=0
for i in range(len(s)):
    x,y=s[i],d[i];assert x.rect==y.rect and x.rotation==y.rotation and x.get_text()==y.get_text()
    im=x.get_images(full=True);jm=y.get_images(full=True);assert len(im)==len(jm)==1
    decision=dec[i+1]['selected'];resize=decision=='resize-guarded'
    if not resize:
        A=fitz.Pixmap(s,im[0][0]);B=fitz.Pixmap(d,jm[0][0])
        assert A.width==B.width and A.height==B.height and A.n==B.n and A.samples==B.samples,(i,decision,'native mismatch')
        native+=1
    for dpi in ([100,300] if i in {0,len(s)//2,len(s)-1} else [100]):
        for engine in ('mupdf','pdfium'):
            if engine=='mupdf':
                pa=x.get_pixmap(dpi=dpi,colorspace=fitz.csRGB);pb=y.get_pixmap(dpi=dpi,colorspace=fitz.csRGB)
                A=np.frombuffer(pa.samples,np.uint8).reshape(pa.height,pa.width,3);B=np.frombuffer(pb.samples,np.uint8).reshape(pb.height,pb.width,3)
            else:
                pa=u[i];pb=v[i];ra=pa.render(scale=dpi/72);rb=pb.render(scale=dpi/72);A=np.array(ra.to_pil().convert('RGB'));B=np.array(rb.to_pil().convert('RGB'));ra.close();rb.close();pa.close();pb.close()
            assert A.shape==B.shape
            e=A.astype(np.int16)-B.astype(np.int16);mx=int(np.abs(e).max());worst=max(worst,mx);renders+=1
            if not resize:assert mx==0,(i,decision,engine,dpi,mx)
            elif mx:
                pv=10*np.log10(255**2/np.mean(e.astype(np.float64)**2));sv=structural_similarity(A,B,data_range=255,channel_axis=2,gaussian_weights=True);psnr=min(psnr,pv);ssim=min(ssim,sv)
                assert mx<=8 and pv>=40 and sv>=.98,(i,engine,dpi,mx,pv,sv)
print('V59_EXTERNAL_PASS '+json.dumps({'pages':len(s),'nativeExactPages':native,'renders':renders,'maxError':worst,'worstPsnr':psnr,'worstSsim':ssim}),flush=True)
