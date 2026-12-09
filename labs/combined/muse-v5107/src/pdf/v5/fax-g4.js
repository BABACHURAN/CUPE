// CUPE experimental T.6 Group 4 codec. Standard code words from ITU-T T.6
// Tables 1–3; original JS implementation. Input/output DeviceGray packed
// MSB-first, 0=black, 1=white, zero padding ignored. No external library.
// Encode pass / vertical / horizontal, decode bounded rows and code words.
const whiteTerm='00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100'.split(' ');
const blackTerm='0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111'.split(' ');
const whiteMake='11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011'.split(' ');
const blackMake='0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101'.split(' ');
const ext='00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111'.split(' ');
const terms=[blackTerm,whiteTerm],make=[blackMake,whiteMake].map(a=>a.concat(ext));
const vertical=['0000010','000010','010','1','011','000011','0000011'];
function layout(w,h){if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||w>20000||h<1||h>20000||Math.ceil(w/8)*h>8*1048576)throw Error('fax-layout');return Math.ceil(w/8);}
function changes(raw,off,w){const a=[];let color=1;for(let x=0;x<w;x++){const b=(raw[off+(x>>3)]>>(7-(x&7)))&1;if(b!==color){a.push(x);color=b;}}a.push(w,w);return a;}
function reference(ref,a0,color,initial,w){let l=0,r=ref.length;while(l<r){const m=(l+r)>>1;if(ref[m]<a0||(!initial&&ref[m]===a0))l=m+1;else r=m;}if((l&1)!==(color===1?0:1))l++;return [ref[l]??w,ref[l+1]??w];}
export function encodeG4(raw,w,h,{maxBytes=8*1048576,signal=new AbortController().signal}={}){
 const stride=layout(w,h);if(!(raw instanceof Uint8Array)||raw.length!==stride*h||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>8*1048576)throw Error('fax-input');
 const out=new Uint8Array(maxBytes);let n=0,byte=0,bits=0;const emit=s=>{for(let i=0;i<s.length;i++){byte=(byte<<1)|(s.charCodeAt(i)&1);if(++bits===8){if(n===out.length)throw Error('fax-output-cap');out[n++]=byte;bits=byte=0;}}};
 const run=(len,c)=>{while(len>=64){const k=Math.min(40,Math.floor(len/64));emit(make[c][k-1]);len-=k*64;}emit(terms[c][len]);};
 let ref=[w,w],modes={pass:0,vertical:0,horizontal:0};
 try{for(let y=0;y<h;y++){signal.throwIfAborted();const a=changes(raw,y*stride,w);let a0=0,i=0,c=1,initial=true;
  while(a0<w){const a1=a[i]??w,a2=a[i+1]??w,[b1,b2]=reference(ref,a0,c,initial,w);initial=false;
   if(b2<a1){emit('0001');a0=b2;modes.pass++;}
   else if(Math.abs(a1-b1)<=3){emit(vertical[a1-b1+3]);a0=a1;c^=1;i++;modes.vertical++;}
   else{emit('001');run(a1-a0,c);run(a2-a1,c^1);a0=a2;i+=2;modes.horizontal++;}
  }ref=a;
 }emit('000000000001000000000001');if(bits)emit('0'.repeat(8-bits));return {bytes:out.slice(0,n),modes};}catch(e){if(e.message==='fax-output-cap')return null;throw e;}
}
const tables=terms.map((t,c)=>new Map([...t.map((s,i)=>[s,i]),...make[c].map((s,i)=>[s,(i+1)*64])]));
const modeTable=new Map([['0001','p'],['001','h'],...vertical.map((v,i)=>[v,i-3])]);
export function decodeG4(data,w,h,{signal=new AbortController().signal}={}){
 const stride=layout(w,h);if(!(data instanceof Uint8Array)||!data.length||data.length>8*1048576)throw Error('fax-input');let bit=0;const next=()=>{if(bit>=data.length*8)throw Error('fax-truncated');const v=(data[bit>>3]>>(7-(bit&7)))&1;bit++;return v;};
 function code(table,max){let s='';for(let i=0;i<max;i++){s+=next();if(table.has(s))return table.get(s);}throw Error('fax-code');}
 function run(c,limit){let n=0;for(;;){const a=code(tables[c],13);n+=a;if(n>limit)throw Error('fax-run');if(a<64)return n;}}
 const raw=new Uint8Array(stride*h);let ref=[w,w];for(let y=0;y<h;y++){signal.throwIfAborted();let x=0,c=1,initial=true,steps=0;
  const paint=(end,color)=>{if(end<x||end>w)throw Error('fax-position');if(color)for(let i=x;i<end;i++)raw[y*stride+(i>>3)]|=128>>(i&7);x=end;};
  while(x<w){if(++steps>2*w+4)throw Error('fax-loop');const [b1,b2]=reference(ref,x,c,initial,w);initial=false;const m=code(modeTable,7);
   if(m==='p'){if(b2<=x)throw Error('fax-pass');paint(b2,c);}
   else if(m==='h'){const n=run(c,w-x),k=run(c^1,w-x-n);if(!n&&!k)throw Error('fax-empty');paint(x+n,c);paint(x+k,c^1);}
   else{paint(b1+m,c);c^=1;}
  }ref=changes(raw,y*stride,w);
 }return raw;
}
export function equalPacked(a,b,w,h){const s=layout(w,h),mask=w%8?255<<(8-w%8)&255:255;if(a.length!==s*h||b.length!==s*h)return false;for(let i=0;i<a.length;i++){const m=i%s===s-1?mask:255;if((a[i]&m)!==(b[i]&m))return false;}return true;}
