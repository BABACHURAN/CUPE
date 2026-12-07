"""Inspect the specific structural features used in the synthetic stress corpus."""
import argparse,json,pathlib,subprocess
p=argparse.ArgumentParser()
p.add_argument('source');p.add_argument('candidate');p.add_argument('--out',required=True);a=p.parse_args()
def inspect(path):
    d=json.loads(subprocess.check_output(['qpdf','--json',path]))
    objs=d['qpdf'][1]
    def value(ref):return objs['obj:'+ref]['value']
    def inherited(page,key,default=None):
        node=page
        for _ in range(32):
            if key in node:return node[key]
            parent=node.get('/Parent')
            if parent is None:return default
            node=value(parent)
        raise RuntimeError('Page tree too deep')
    rows=[]
    for p in d['pages']:
        v=value(p['object']);media=inherited(v,'/MediaBox')
        crop=inherited(v,'/CropBox',media);rotation=inherited(v,'/Rotate',0)%360
        rows.append({'mediaBox':media,'cropBox':crop,'rotation':rotation,'annotationCount':len(v.get('/Annots',[]))})
    return {'pages':rows,'outlines':len(d.get('outlines',[])),'formFields':len(d.get('acroform',{}).get('fields',[]))}
src,dst=inspect(a.source),inspect(a.candidate)
def eqbox(x,y):return len(x)==len(y) and all(abs(u-v)<=.05 for u,v in zip(x,y))
fail=[]
if len(src['pages'])!=len(dst['pages']):fail.append('page count')
for i,(x,y) in enumerate(zip(src['pages'],dst['pages']),1):
    for k in ('mediaBox','cropBox'):
        if not eqbox(x[k],y[k]):fail.append(f'page {i} {k}')
    for k in ('rotation','annotationCount'):
        if x[k]!=y[k]:fail.append(f'page {i} {k}')
for k in ('outlines','formFields'):
    if src[k]!=dst[k]:fail.append(k)
r={'passed':not fail,'failures':fail,'source':src,'candidate':dst}
pathlib.Path(a.out).write_text(json.dumps(r,indent=2))
print('STRUCTURE_RESULT '+json.dumps({'passed':r['passed'],'failureCount':len(fail),'firstFailures':fail[:15],'sourceOutlines':src['outlines'],'candidateOutlines':dst['outlines']}))
