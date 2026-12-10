"""Compare trial-zero PDFs to source: every page at 96 DPI, decoded image samples,
text, geometry and document Info. No files leave the local runner."""
import hashlib,json,pathlib,sys
import fitz
root=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);parts=[pathlib.Path(x) for x in sys.argv[3:]]
def digest(b):return hashlib.sha256(b).hexdigest()
def snapshot(doc):
 imagecache={};pages=[]
 for p in doc:
  images=[]
  for im in p.get_images(full=True):
   xref=im[0]
   if xref not in imagecache:
    pix=fitz.Pixmap(doc,xref);imagecache[xref]=(pix.width,pix.height,pix.n,digest(pix.samples))
   images.append((im[7],imagecache[xref]))
  pix=p.get_pixmap(matrix=fitz.Matrix(4/3,4/3),alpha=False,annots=True)
  pages.append({'geometry':[list(p.rect),list(p.mediabox),list(p.cropbox),p.rotation],'text':p.get_text(),'image_pixels':sorted(images),'render':[pix.width,pix.height,pix.n,digest(pix.samples)]})
 return pages,{k:v for k,v in doc.metadata.items() if k not in ('format','encryption')}
records=[]
for part in parts:
 for r in json.loads((part/'results.json').read_text())['results']:
  name=r['fixture'];src=root/name; runs=[x for x in r['runs'] if x['trial']==0 and not x.get('rejected')]
  if not runs:continue
  with fitz.open(src) as d:source,info=snapshot(d)
  for run in runs:
   dest=part/(src.stem+'-'+run['config']+'.pdf')
   with fitz.open(dest) as d:actual,other=snapshot(d)
   matches={key:len(source)==len(actual) and all(x[key]==y[key] for x,y in zip(source,actual)) for key in ['geometry','text','image_pixels','render']}
   rec={'fixture':name,'config':run['config'],'pages':len(source),'checks':matches,'metadata':info==other,'sourceIdentical':src.read_bytes()==dest.read_bytes()}
   if not all(matches.values()) or not rec['metadata'] or (name=='annotated.pdf' and not rec['sourceIdentical']):raise AssertionError(rec)
   records.append(rec);print(name,run['config'],len(source),'PASS',flush=True)
out.write_text(json.dumps({'renderer':fitz.VersionBind,'dpi':96,'records':records,'pageComparisons':sum(r['pages'] for r in records)},indent=2))
