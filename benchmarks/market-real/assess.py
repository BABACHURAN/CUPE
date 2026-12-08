"""Same-source quality measurements, including actual Adobe output if separately supplied.
No invented competitor data. All pages at 100dpi; deterministic spread at 300dpi.
Scanned originals can contain OCR text: text equality is recorded, not hidden.
"""
import argparse,hashlib,json,math,pathlib,subprocess
import fitz,numpy as np,pypdfium2 as pdfium
from skimage.metrics import structural_similarity
p=argparse.ArgumentParser()
p.add_argument('source',type=pathlib.Path);p.add_argument('candidate',type=pathlib.Path);p.add_argument('--arm',required=True);p.add_argument('--out',type=pathlib.Path,required=True)
a=p.parse_args()
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
r={'arm':a.arm,'sourceBytes':a.source.stat().st_size,'outputBytes':a.candidate.stat().st_size,'sourceSha256':sha(a.source),'outputSha256':sha(a.candidate),'measurements':[]}
r['savedPercent']=100*(1-r['outputBytes']/r['sourceBytes'])
for label,f in [('source',a.source),('candidate',a.candidate)]:
    q=subprocess.run(['qpdf','--check',str(f)],capture_output=True)
    r[label+'QpdfExit']=q.returncode
try:
    s=fitz.open(a.source);d=fitz.open(a.candidate);u=pdfium.PdfDocument(a.source);v=pdfium.PdfDocument(a.candidate)
    r['sourcePages']=len(s);r['outputPages']=len(d)
    r['pageCountMatch']=len(s)==len(d)==len(u)==len(v)
    if not r['pageCountMatch']:raise RuntimeError('page-count-mismatch')
    r['textEqualPages']=0;r['geometryEqualPages']=0;r['sourceTextChars']=0;r['outputTextChars']=0
    spread=set(round((len(s)-1)*i/4) for i in range(5))
    for i in range(len(s)):
        x,y=s[i],d[i];tx,ty=x.get_text(),y.get_text()
        r['sourceTextChars']+=len(tx);r['outputTextChars']+=len(ty)
        r['textEqualPages']+=tx==ty
        r['geometryEqualPages']+=all(abs(z-t)<.05 for z,t in zip(x.rect,y.rect))
        for dpi in ([100,300] if i in spread else [100]):
            for engine in ('mupdf','pdfium'):
                if engine=='mupdf':
                    px=x.get_pixmap(dpi=dpi,colorspace=fitz.csGRAY);py=y.get_pixmap(dpi=dpi,colorspace=fitz.csGRAY)
                    A=np.frombuffer(px.samples,np.uint8).reshape(px.height,px.width);B=np.frombuffer(py.samples,np.uint8).reshape(py.height,py.width)
                else:
                    px=u[i];py=v[i];bx=px.render(scale=dpi/72,grayscale=True);by=py.render(scale=dpi/72,grayscale=True)
                    A=np.array(bx.to_pil().convert('L'));B=np.array(by.to_pil().convert('L'));bx.close();by.close();px.close();py.close()
                m={'page':i+1,'dpi':dpi,'renderer':engine,'shapeMatch':A.shape==B.shape}
                if A.shape==B.shape:
                    err=A.astype(np.int16)-B.astype(np.int16);mx=int(np.abs(err).max());m['maxError']=mx;m['exact']=mx==0
                    if mx:
                        mse=float(np.mean(err.astype(np.float64)**2));m['psnr']=10*math.log10(255**2/mse)
                        m['ssim']=float(structural_similarity(A,B,data_range=255,gaussian_weights=True,sigma=1.5,use_sample_covariance=False))
                    else:m.update(psnr=None,ssim=1.)
                r['measurements'].append(m)
    z=r['measurements'];r['worstPsnr']=min((m['psnr'] for m in z if m.get('psnr') is not None),default=None);r['worstSsim']=min((m['ssim'] for m in z if 'ssim' in m),default=None);r['allRenderedExact']=all(m.get('exact',False) for m in z);r['allShapesMatch']=all(m['shapeMatch'] for m in z)
    r['sameText']=r['textEqualPages']==len(s);r['samePhysicalGeometry']=r['geometryEqualPages']==len(s)
    r['status']='complete';r['highQualityGate']=r['allShapesMatch'] and r['sameText'] and r['samePhysicalGeometry'] and r['candidateQpdfExit']==0 and r['worstSsim'] is not None and r['worstSsim']>=.98 and (r['worstPsnr'] is None or r['worstPsnr']>=35)
    s.close();d.close();u.close();v.close()
except Exception as e:r.update(status='failed',error=str(e))
a.out.write_text(json.dumps(r,indent=2,allow_nan=False));print('MARKET_QUALITY '+json.dumps({k:v for k,v in r.items() if k!='measurements'},allow_nan=False),flush=True)
