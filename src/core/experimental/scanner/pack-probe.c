/* Isolated C/WASM feasibility probe, not a production codec or Rust build.
   Input/output ranges must be nonoverlapping and validated by the host. */
#include <stdint.h>
void pack_rows(const uint8_t *src,uint8_t *dst,uint32_t w,uint32_t h){
 uint32_t stride=(w+7)/8;
 for(uint32_t y=0;y<h;y++){
  const uint8_t *row=src+y*w;uint8_t *out=dst+y*stride;uint32_t x=0,j=0;
  for(;x+7<w;x+=8){out[j++]=(row[x]&128)|((row[x+1]&128)>>1)|((row[x+2]&128)>>2)|((row[x+3]&128)>>3)|((row[x+4]&128)>>4)|((row[x+5]&128)>>5)|((row[x+6]&128)>>6)|((row[x+7]&128)>>7);}
  if(x<w){uint8_t b=0;uint32_t shift=7;for(;x<w;x++,shift--)b|=(row[x]>>7)<<shift;out[j]=b;}
 }
}
