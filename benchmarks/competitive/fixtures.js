// CBS fixture format v1: deterministic row-major 8-bit grayscale.
export const FIXTURE_VERSION = 1;
export const FIXTURE_MAX_PIXELS = 16_777_216;
export const FIXTURE_KINDS = Object.freeze(["uniform","gradient","edge","noise","document","shadowed"]);
export const FIXTURE_SIZES = Object.freeze([
  Object.freeze({width:1,height:1}),
  Object.freeze({width:17,height:13}),
  Object.freeze({width:1000,height:1000}),
  Object.freeze({width:1500,height:2000}),
  Object.freeze({width:3072,height:4080})
]);
const clamp = n => Math.max(0,Math.min(255,n));

/** Mask, when requested, uses 1 = intended ink, 0 = background.
 * Only document and shadowed fixtures have a meaningful ink label.
 * Generator is synchronous and should run outside timed kernel sections.
 */
export function makeFixture({kind="document",width,height,seed=12345,withMask=false}={}) {
  if (!FIXTURE_KINDS.includes(kind)) throw new RangeError("Unknown fixture kind");
  if (!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
      width>FIXTURE_MAX_PIXELS||height>Math.floor(FIXTURE_MAX_PIXELS/width))
    throw new RangeError("Invalid fixture dimensions or pixel limit");
  if (!Number.isInteger(seed)||seed<1||seed>0xffffffff) throw new RangeError("Seed must be a nonzero uint32");
  if (typeof withMask!=="boolean") throw new TypeError("withMask must be boolean");
  const labeled = kind==="document"||kind==="shadowed";
  if(withMask&&!labeled) throw new RangeError("Ink labels are available only for document fixtures");
  const pixels=new Uint8Array(width*height);
  const mask=withMask?new Uint8Array(pixels.length):null;
  let state=seed>>>0;
  function randomByte(){
    state^=state<<13; state^=state>>>17; state^=state<<5;
    state>>>=0;
    return state&255;
  }
  const scale=Math.max(1,Math.floor(width/500));
  const margin=Math.floor(width/12);
  const ymargin=Math.floor(height/12);
  for(let y=0,i=0;y<height;y++){
    const sy=Math.floor(y/scale);
    for(let x=0;x<width;x++,i++){
      let value;
      switch(kind){
        case "uniform": value=128; break;
        case "gradient": value=Math.floor(255*(x+y)/Math.max(1,width+height-2)); break;
        case "edge": value=x<Math.ceil(width/2)?32:224; break;
        case "noise": value=randomByte(); break;
        default:{
          const sx=Math.floor(x/scale);
          const gx=sx%9, gy=sy%23, char=Math.floor(sx/9), row=Math.floor(sy/23);
          const inPage=x>=margin&&x<width-margin&&y>=ymargin&&y<height-ymargin;
          const ink=inPage&&gy>=3&&gy<=12&&gx<=5&&((char+row*3)%11!==0)&&
            (gx===0||gy===3||gy===12||(gx===5&&(char+row)%2===0)||(gy===7&&char%3===0));
          const shade=kind==="shadowed"?Math.floor(105*x/Math.max(1,width-1))+Math.floor(20*y/Math.max(1,height-1)):0;
          const noise=(randomByte()%17)-8;
          value=clamp((ink?35:240)-shade+noise);
          if(mask)mask[i]=ink?1:0;
        }
      }
      pixels[i]=value;
    }
  }
  return {version:FIXTURE_VERSION,kind,width,height,seed,pixels,mask};
}
