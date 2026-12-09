self.onmessage=({data:{id,payload}})=>self.postMessage({id,ok:true,value:payload+1});
