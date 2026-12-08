"""Generate actual disk-backed canonical PDF stress inputs; synthetic, not market samples."""
import argparse,pathlib,hashlib,json,numpy as np,zlib
p=argparse.ArgumentParser();p.add_argument('kind',choices=['mono','resize','dedup','gray-gib','rgb-500mb','duplicate-gib','mixed','truncated']);p.add_argument('out',type=pathlib.Path);a=p.parse_args()
a.out.parent.mkdir(parents=True,exist_ok=True)
kind=a.kind
pages,w,h,c,bits={'mono':(8,1729,2048,1,1),'resize':(3,1024,1024,1,8),'dedup':(12,1024,1408,1,8),'gray-gib':(108,2660,3760,1,8),'rgb-500mb':(40,2048,2048,3,8),'duplicate-gib':(108,2660,3760,1,8),'mixed':(8,1024,1024,1,8),'truncated':(2,1024,1024,1,8)}[kind]
if kind=='resize':pw,ph='144','144'
else:pw,ph='595.2','841.92'
ids=[3+3*i for i in range(pages)];off=[0]
with a.out.open('wb') as f:
    f.write(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    def obj(i,b,data=None):
        assert i==len(off);off.append(f.tell());f.write(f'{i} 0 obj\n'.encode()+b)
        if data is not None:f.write(b'\nstream\n');f.write(data);f.write(b'\nendstream')
        f.write(b'\nendobj\n')
    obj(1,b'<< /Type /Catalog /Pages 2 0 R >>');obj(2,f'<< /Type /Pages /Count {pages} /Kids [{" ".join(str(i)+" 0 R" for i in ids)}] >>'.encode())
    for i,id in enumerate(ids):
        rng=np.random.default_rng(5900+(i%3 if kind=='dedup' else 0 if kind=='duplicate-gib' else i))
        bpc=bits;channels=c
        if kind=='mixed':bpc=1 if i%3==0 else 8;channels=3 if i%3==2 else 1
        if bpc==1:
            if i==0:raw=np.ones((h,w),np.uint8)
            elif i==1:raw=np.zeros((h,w),np.uint8)
            elif i==2:raw=rng.integers(0,2,(h,w),dtype=np.uint8)
            else:
                raw=np.ones((h,w),np.uint8)
                for y in range(h):
                    shift=y//8%13
                    for x in range(20+shift,w-30,80):raw[y,x:x+8]=0 if y%64<48 else 1
            data=np.packbits(raw,axis=1).tobytes()
        elif kind=='resize':
            raw=np.full((h,w),242,np.uint8)
            if i==0:raw+=rng.integers(0,3,(h,w),dtype=np.uint8)
            elif i==1:raw[:,w//2]=10
            else:raw[:]=rng.integers(0,256,(h,w),dtype=np.uint8)
            data=raw.tobytes()
        else:
            # deterministic texture, distinct pages except deliberate exact repeats
            small=rng.integers(220,250,(max(1,h//16),max(1,w//16)),dtype=np.uint8)
            raw=np.resize(np.repeat(np.repeat(small,16,0),16,1),(h,w)).copy()
            for y in range(100,h-20,80):
                x=int(rng.integers(20,max(21,w//4)));raw[y:y+3,x:w-50]=32
            if channels==3:raw=np.stack([raw,np.minimum(raw.astype(np.uint16)+3,255).astype(np.uint8),np.maximum(raw.astype(np.int16)-4,0).astype(np.uint8)],axis=-1)
            data=raw.tobytes()
        filt=''
        if kind=='mixed' and i%2: data=zlib.compress(data,1);filt='/Filter /FlateDecode'
        obj(id,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw} {ph}] /Resources << /XObject << /Im0 {id+2} 0 R >> >> /Contents {id+1} 0 R >>'.encode())
        cmd=f'q {pw} 0 0 {ph} 0 0 cm /Im0 Do Q\n'.encode();obj(id+1,f'<< /Length {len(cmd)}  >>'.encode(),cmd)
        obj(id+2,f'<< /Length {len(data)} /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /{"DeviceGray" if channels==1 else "DeviceRGB"} /BitsPerComponent {bpc} {filt} >>'.encode(),data)
    x=f.tell();n=len(off);f.write((f'xref\n0 {n}\n0000000000 65535 f \n'+''.join(f'{o:010d} 00000 n \n' for o in off[1:])+f'trailer\n<< /Size {n} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n').encode())
if kind=='truncated':
    with a.out.open('r+b') as f:f.truncate(a.out.stat().st_size-100)
digest=hashlib.sha256()
with a.out.open('rb') as f:
    for b in iter(lambda:f.read(1024*1024),b''):digest.update(b)
print(json.dumps({'kind':kind,'pages':pages,'bytes':a.out.stat().st_size,'sha256':digest.hexdigest(),'synthetic':True}),flush=True)
