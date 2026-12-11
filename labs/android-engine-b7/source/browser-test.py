"""Chromium acceptance gate; independent render check using PyMuPDF.
Only synthetic fixtures; no upload. Desktop browser is not Android."""
import hashlib,json,pathlib,sys,time,zlib,threading,http.server,functools,tempfile
import fitz
from playwright.sync_api import sync_playwright
lab=pathlib.Path(sys.argv[1]).resolve()
out=pathlib.Path(sys.argv[2]).resolve();out.mkdir(parents=True,exist_ok=True)
def fixture(path,n):
 d=fitz.open()
 # Repeated simple image streams and repetitive vector operations. Save uncompressed.
 for i in range(n):
  p=d.new_page(width=160,height=200)
  p.insert_text((10,20),f'CUPE fixture page {i+1}')
  for j in range(30):p.draw_rect(fitz.Rect(10,30+j*3,145,32+j*3),color=(.2,.3,.4))
 d.save(path,garbage=0,deflate=False);d.close()
def verify(src,dst):
 with fitz.open(src) as a,fitz.open(dst) as b:
  assert not b.is_repaired and len(a)==len(b)
  def toc_semantics(d):
   return [[level,title,page,{k:str(v) for k,v in info.items() if k!='xref'}] for level,title,page,info in d.get_toc(simple=False)]
  assert toc_semantics(a)==toc_semantics(b), (toc_semantics(a),toc_semantics(b))
  assert a.metadata==b.metadata,(a.metadata,b.metadata)
  for key in ('ViewerPreferences','PageLayout','PageMode'):
   assert a.xref_get_key(a.pdf_catalog(),key)==b.xref_get_key(b.pdf_catalog(),key),key
  for p,q in zip(a,b):
   assert p.rect==q.rect and p.rotation==q.rotation and p.get_text()==q.get_text()
   assert hashlib.sha256(p.get_pixmap().samples).digest()==hashlib.sha256(q.get_pixmap().samples).digest()
  return len(a)
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(lab)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
rows=[]
try:
 with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
  tmp=pathlib.Path(tmp);src=tmp/'normal.pdf';large=tmp/'500.pdf';fixture(src,12);fixture(large,500)
  bookmarked=tmp/'bookmarked.pdf';external=tmp/'external-bookmark.pdf';named=tmp/'named-bookmark.pdf';
  with fitz.open(src) as d:
   d.set_toc([[1,'Chapter 1',1],[2,'Section A',2],[2,'Section B',3],[1,'Chapter 2',12]],collapse=1)
   x=d.get_outline_xrefs()[1];d.xref_set_key(x,'C','[0.2 0.4 0.6]');d.xref_set_key(x,'F','3')
   assert d.get_toc(simple=False)[1][3]['bold'] and d.get_toc(simple=False)[1][3]['italic']
   d.save(bookmarked,deflate=False)
  with fitz.open(bookmarked) as d:
   d.set_toc_item(0,kind=fitz.LINK_URI,uri='https://example.com/',title='External action')
   d.save(external)
  with fitz.open(bookmarked) as d:
   x=d.get_outline_xrefs()[0];d.xref_set_key(x,'A','null');d.xref_set_key(x,'Dest','/UnsupportedNamedDestination');d.save(named)
  passive=tmp/'passive-bookmarks.pdf';multi=tmp/'multiple-blockers.pdf';badpref=tmp/'invalid-preferences.pdf'
  with fitz.open(bookmarked) as d:
   d.xref_set_key(d.pdf_catalog(),'ViewerPreferences','<< /HideToolbar true /DisplayDocTitle true /Direction /L2R /PrintScaling /None /Duplex /DuplexFlipLongEdge /NumCopies 2 /PrintPageRange [1 3 5 6] >>')
   d.xref_set_key(d.pdf_catalog(),'PageLayout','/OneColumn')
   d.xref_set_key(d.pdf_catalog(),'PageMode','/UseOutlines')
   d.set_metadata({'title':'CUPE test document','author':'Fixture author','subject':'Preserve passive metadata','keywords':'CUPE, PDF','creator':'fixture','producer':'fixture','creationDate':'D:20261211000000Z','modDate':'D:20261211000000Z'})
   d.save(passive,deflate=False)
  with fitz.open(passive) as d:
   d.xref_set_key(d.pdf_catalog(),'ViewerPreferences','<< /HideToolbar /Invalid >>')
   d.save(badpref)
  with fitz.open(badpref) as d:
   d[0].add_text_annot((20,30),'annotation')
   d.xref_set_key(d.pdf_catalog(),'OpenAction','[0 /Fit]')
   d.save(multi)
  protected=tmp/'protected.pdf';encrypted=tmp/'encrypted.pdf';bad=tmp/'bad.pdf';bad.write_bytes(b'%PDF-1.4\ntruncated')
  with fitz.open(src) as d:
   d[0].add_text_annot((20,30),'annotation');d.save(protected)
  with fitz.open(src) as d:d.save(encrypted,encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='owner',user_pw='user')
  browser=pw.chromium.launch();ctx=browser.new_context(accept_downloads=True)
  # No external network requests allowed from the lab.
  ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url) else route.abort())
  page=ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',str(e),flush=True));page.on('requestfailed',lambda r:print('REQUESTFAILED',r.url,r.failure,flush=True));page.on('console',lambda m:print('BROWSER',m.type,m.text[:300],flush=True) if m.type in ('error','warning') else None);page.goto(url)
  def entries():return page.evaluate('''async()=>{let a=[];for await(const k of (await navigator.storage.getDirectory()).keys())a.push(k);return a.filter(x=>x.startsWith("cupe-"))}''')
  def report():
   page.wait_for_function("document.querySelector('#run').disabled === false && document.querySelector('#export').disabled === false",timeout=200000)
   return json.loads(page.locator('#status').inner_text())
  def run(path,effort=100):
   page.locator('#pdf').set_input_files(str(path));page.locator('#effort').select_option(str(effort));page.locator('#run').click();return report()
  for path,effort in [(src,0),(src,100),(large,0),(large,100),(bookmarked,0),(bookmarked,100),(passive,0),(passive,100),(src,100)]:
   r=run(path,effort);print(path.name,effort,json.dumps(r),flush=True);assert r['ok'],r
   assert [s['phase'] for s in r['stages']]==['wasm-loading','source-open','source-inspect','storage-open','compress','flush','output-verify'],r
   with page.expect_download() as event:page.locator('#download').click()
   dest=tmp/'output.pdf';event.value.save_as(dest)
   assert dest.stat().st_size==r['outputBytes']<path.stat().st_size
   assert r['outputIO']['written']==r['outputBytes'] and r['outputIO']['physicalWrites'] <= (r['outputBytes']+65535)//65536,r
   assert r['sourceIO']['transport']=='small-buffer' and r['sourceIO']['readCalls']==1,r
   r['pagesIndependentlyVerified']=verify(path,dest);assert r['bookmarksVerified']==(4 if path in (bookmarked,passive) else 0),r
   if path==passive:assert r['viewerPreferencesVerified'] and r['documentInfoVerified'],r
   rows.append({'fixture':path.name,**r})
   page.locator('#stop').click();assert report()['cleanup']=='complete';assert entries()==[]
  for path in (protected,encrypted,bad,external,named,badpref,multi):
   r=run(path);print(path.name,json.dumps(r),flush=True);assert not r['ok'] and r['cleanup']=='complete',r
   if path in (external,named):assert 'Outlines' in r['error'],r
   if path in (badpref,multi):assert 'ViewerPreferences/HideToolbar' in r['error'],r
   if path==multi:assert all(k in r['error'] for k in ('OpenAction','Annots')),r
   assert page.locator('#download').is_hidden() and entries()==[];rows.append({'fixture':path.name,**r})
  page.locator('#pdf').set_input_files(str(large));page.locator('#run').click();page.locator('#stop').click();r=report();assert not r['ok'] and r['cleanup']=='complete' and entries()==[],r
  rows.append({'fixture':'cancel',**r});browser.close()
finally:
 server.shutdown()
(out/'browser-report.json').write_text(json.dumps({'scope':'desktop Chromium; independent synthetic render/text checks; no Android or physical RAM measurement','rows':rows},indent=2))
print('PASS',len(rows),'cases')
