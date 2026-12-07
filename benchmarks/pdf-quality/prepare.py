"""Quality-only lab; never changes a production setting."""
import argparse,pathlib,subprocess,sys
p=argparse.ArgumentParser();p.add_argument('--out',required=True);a=p.parse_args()
out=pathlib.Path(a.out).resolve()
subprocess.run([sys.executable,str(pathlib.Path(__file__).resolve().parents[1]/'large-pdf'/'prepare.py'),'--out',str(out)],check=True)
path=out/'lab.js';s=path.read_text(encoding='utf-8')
anchor="const [dpi,q]=mode==='small'?[110,.6]:[150,.75];"
assert s.count(anchor)==1
s=s.replace(anchor,"const profile=new URLSearchParams(location.search).get('quality')||'balanced';const profiles={high:[300,.95],balanced:[150,.75],maximum:[110,.60]};if(!Object.hasOwn(profiles,profile))throw Error('Invalid quality profile');const [dpi,q]=profiles[profile];report.qualityProfile=profile;report.dpi=dpi;report.jpegQuality=q;")
path.write_text(s,encoding='utf-8')
