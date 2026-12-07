"""External, fail-closed quality assessment: source vs candidate, not a production validator."""
import argparse,hashlib,json,math,pathlib,subprocess,tempfile
import numpy as np
import pypdfium2 as pdfium
from PIL import Image
from skimage.metrics import structural_similarity
p=argparse.ArgumentParser();p.add_argument('source',type=pathlib.Path);p.add_argument('candidate',type=pathlib.Path);p.add_argument('--profile',choices=['lossless','high','balanced','maximum'],required=True);p.add_argument('--out',type=pathlib.Path,required=True);p.add_argument('--detail',action='store_true');a=p.parse_args()
floors={'high':(35,.98),'balanced':(30,.95),'maximum':(25,.90)}
failures=[];rows=[]
def cmd(*args):return subprocess.check_output(args)
def text(path):return cmd('pdftotext','-layout',str(path),'-')
def score(x,y):
    if x.shape!=y.shape:return {'dimensionsMatch':False,'exact':False,'psnrDb':None,'ssim':None}
    exact=bool(np.array_equal(x,y))
    mse=float(np.mean((x.astype(np.float32)-y.astype(np.float32))**2,dtype=np.float64))
    # Evaluate SSIM channel-by-channel with standard Gaussian weighting and explicit 8-bit range.
    s=1.0 if exact else float(np.mean([structural_similarity(x[:,:,c],y[:,:,c],data_range=255,gaussian_weights=True,sigma=1.5,use_sample_covariance=False) for c in range(3)]))
    return {'dimensionsMatch':True,'exact':exact,'psnrDb':None if exact else float(10*math.log10(255**2/mse)),'ssim':s}
def check(metric,where):
    if not metric['dimensionsMatch']:failures.append(where+': raster size differs');return
    if a.profile=='lossless':
        if not metric['exact']:failures.append(where+': pixels differ')
    else:
        psnr,ssim=floors[a.profile]
        if (not metric['exact'] and (metric['psnrDb'] is None or metric['psnrDb']<psnr)) or metric['ssim']<ssim:failures.append(where+': below quality floor')
def compare(x,y,renderer,dpi,page):
    m=score(x,y);where=f'{renderer}/{dpi}dpi/page{page}';check(m,where)
    row={'renderer':renderer,'dpi':dpi,'page':page,'full':m}
    if a.detail and x.shape==y.shape:
        # Known fine-text and grid regions of the synthetic detailed fixture.
        h,w=x.shape[:2];regions={'fine-text':(.06,.07,.93,.39),'fine-grid':(.06,.42,.93,.66),'faint-strokes':(.06,.71,.84,.91)}
        row['regions']={}
        for label,(l,t,r,b) in regions.items():
            z=(slice(int(t*h),int(b*h)),slice(int(l*w),int(r*w)))
            m=score(x[z],y[z]);row['regions'][label]=m;check(m,where+'/'+label)
    rows.append(row)
for path in (a.source,a.candidate):subprocess.run(['qpdf','--check',str(path)],check=True)
src=pdfium.PdfDocument(str(a.source));dst=pdfium.PdfDocument(str(a.candidate))
try:
    if len(src)!=len(dst):raise RuntimeError('Page count mismatch')
    for i in range(len(src)):
        x=src[i];y=dst[i]
        try:
            if any(abs(u-v)>1e-4 for u,v in zip(x.get_size(),y.get_size())):failures.append(f'page{i+1}: physical dimensions differ')
            for dpi in (100,300):
                xb=x.render(scale=dpi/72);yb=y.render(scale=dpi/72)
                try:compare(np.array(xb.to_pil().convert('RGB')),np.array(yb.to_pil().convert('RGB')),'PDFium',dpi,i+1)
                finally:xb.close();yb.close()
        finally:x.close();y.close()
    count=len(src)
finally:src.close();dst.close()
with tempfile.TemporaryDirectory() as td:
    d=pathlib.Path(td)
    for dpi in (100,300):
        for label,path in [('src',a.source),('dst',a.candidate)]:
            subprocess.run(['mutool','draw','-q','-r',str(dpi),'-c','rgb','-F','png','-o',str(d/(label+'-%04d.png')),str(path)],check=True)
        for i in range(1,count+1):
            with Image.open(d/f'src-{i:04d}.png') as x,Image.open(d/f'dst-{i:04d}.png') as y:compare(np.array(x.convert('RGB')),np.array(y.convert('RGB')),'MuPDF',dpi,i)
        for f in d.glob('*.png'):f.unlink()
source_text=text(a.source);candidate_text=text(a.candidate)
if source_text!=candidate_text:failures.append('Extractable text differs')
if a.candidate.stat().st_size>a.source.stat().st_size:failures.append('Candidate larger than original')
r={'profile':a.profile,'qualityFloor':None if a.profile=='lossless' else dict(zip(['psnrDb','ssim'],floors[a.profile])),'sourceBytes':a.source.stat().st_size,'candidateBytes':a.candidate.stat().st_size,'sourceSha256':hashlib.sha256(a.source.read_bytes()).hexdigest(),'candidateSha256':hashlib.sha256(a.candidate.read_bytes()).hexdigest(),'pages':count,'textMatches':source_text==candidate_text,'passed':not failures,'disposition':'candidate-eligible-for-further-validation' if not failures else 'reject-return-original','failures':failures,'measurements':rows}
a.out.write_text(json.dumps(r,indent=2,allow_nan=False))
all_metrics=[m for row in rows for m in [row['full'],*row.get('regions',{}).values()]]
print('QUALITY_RESULT '+json.dumps({'profile':a.profile,'candidate':a.candidate.name,'sourceBytes':r['sourceBytes'],'candidateBytes':r['candidateBytes'],'passed':r['passed'],'textMatches':r['textMatches'],'worstPsnrDb':min((m['psnrDb'] for m in all_metrics if m['psnrDb'] is not None),default=None),'worstSsim':min((m['ssim'] for m in all_metrics if m['ssim'] is not None),default=None),'failures':failures}))
