import argparse, functools, http.server, pathlib, json, time, threading
p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8080);p.add_argument('--dir',default='.');p.add_argument('--events',default='step0-events.jsonl');a=p.parse_args()
lock=threading.Lock()
class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path!='/events':self.send_error(404);return
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=65536:raise ValueError()
            data=json.loads(self.rfile.read(n));data['hostReceivedMs']=int(time.time()*1000)
            with lock:
                with open(a.events,'a',encoding='utf-8') as f:f.write(json.dumps(data)+'\n')
            self.send_response(204);self.end_headers()
        except Exception:self.send_error(400)
http.server.ThreadingHTTPServer(('127.0.0.1',a.port),functools.partial(Handler,directory=a.dir)).serve_forever()
