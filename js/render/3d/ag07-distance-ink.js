// Heavy, font-independent braking-board numerals. Points live in a 100×160
// design cell. Large counters and broad strokes retain identity in mipmaps.
const INK={
 '0':[
   [[18,0],[82,0],[100,18],[100,142],[82,160],[18,160],[0,142],[0,18]],
   [[30,29],[70,29],[73,32],[73,128],[70,131],[30,131],[27,128],[27,32]],
 ],
 '1':[
   [[5,28],[39,0],[71,0],[71,132],[98,132],[98,160],[5,160],
    [5,132],[41,132],[41,36],[5,63]],
 ],
 '5':[
   [[0,0],[100,0],[100,28],[29,28],[29,60],[80,60],[100,80],
    [100,140],[80,160],[0,160],[0,132],[67,132],[73,126],
    [73,94],[68,88],[0,88]],
 ],
};
const supported=new Set(['150','100','50']);
export const BOARD_DIGIT_HEIGHT=176;
const CELL_WIDTH=256, TOP=28;
export function ag07DistanceInk(label,tileX=0) {
  const text=String(label);
  if(!supported.has(text))throw new RangeError('Unsupported AG07 distance board '+text);
  const three=text.length===3, width=three?59:76, gap=three?12:14;
  const start=tileX+(CELL_WIDTH-(width*text.length+gap*(text.length-1)))/2+3;
  return [...text].map((char,i)=>INK[char].map(ring=>ring.map(([x,y])=>[
    start+i*(width+gap)+x*width/100,TOP+y*BOARD_DIGIT_HEIGHT/160,
  ])));
}
export function paintAG07DistanceInk(context,label,tileX=0){
  context.fillStyle='#17262b';
  for(const glyph of ag07DistanceInk(label,tileX)){
    context.beginPath();
    for(const [first,...ring] of glyph){
      context.moveTo(...first);
      for(const point of ring)context.lineTo(...point);
      context.closePath();
    }
    context.fill('evenodd'); // keep the closed counter of 0 and same alpha coverage on all devices
  }
}
