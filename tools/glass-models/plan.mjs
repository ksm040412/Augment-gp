// 글라스 게이트 구간 계획. 거리 s 는 출발선부터 m, side -1 왼쪽 | 1 오른쪽, w 는 벽 바깥면에서 모델 앞면까지 m. 모든 수치는 제안이다.
//   출발 3300~300 · 열대 온실 300~900 · 꽃 정원 900~1500 · 연못 1500~2100 · 사막과 숲 2100~2700 · 유리 회랑 2700~3300
// put(모델, s, side, w, {turn, scale, petal 꽃 색 번호, slide 자리가 없으면 옆으로 찾는 거리, on 다른 것 위에 겹쳐도 됨, lift 바닥에서 띄우는 높이})
export const PETALS=[0xe8322a,0xff7f2a,0xffc93a,0xf25c9a,0x9b5fd0,0xffffff,0xf7a8c4,0x5b7ee0];
const RED=0,ORANGE=1,GOLD=2,PINK=3,VIOLET=4,WHITE=5,BLUSH=6,BLUE=7;
const every=(from,to,step,f)=>{let i=0;for(let s=from;s<to;s+=step)f(s,i++);};
export function start(put,chain,rnd){
  // 오른쪽: 피트 건물 넷과 분수 광장. 왼쪽: 관중석과 유리 입구 건물
  for(const s of [3478,3504,3530,3556])put('pit',s,1,4,{});
  for(const s of [3474,3500])put('stand',s,-1,3,{});for(const s of [3532,3558])put('stand',s,-1,3,{});
  put('palmhouse',44,-1,9,{});put('fountain',56,1,3,{scale:1.45,slide:6});put('palmhouse',118,1,17,{slide:9});put('orangery',112,-1,7,{});put('fountain',170,-1,3,{scale:1.15,slide:12});
  put('orangery',3440,-1,8,{slide:12});put('orangery',206,1,9,{slide:12});put('orangery',262,-1,9,{slide:14});put('orangery',20,1,30,{});put('rotunda',92,1,12,{slide:6});put('rotunda',152,1,6,{slide:6});
  put('orangery',3512,-1,26,{});put('orangery',3552,-1,26,{});put('palmhouse',3400,-1,22,{slide:15});put('palmhouse',222,-1,30,{slide:20});put('orangery',3488,1,26,{});put('orangery',3528,1,26,{});
  every(8,190,13,(s,i)=>{put(i%2?'topia':'topib',s,-1,2.2,{});put(i%2?'topib':'topia',s+5,1,2.2,{});});
  every(14,300,18,(s,i)=>{put('beda',s,-1,2.6,{petal:[RED,WHITE,GOLD][i%3],slide:3});put('bedb',s+6,1,2.6,{petal:[GOLD,RED,WHITE][i%3],slide:3});});
  every(3330,3470,16,(s,i)=>{put('beda',s,-1,2.4,{petal:[BLUSH,WHITE][i%2],slide:4});put('cypress',s+8,-1,3,{});put('cypress',s+8,1,3,{});});
  every(180,344,9,(s,i)=>put(i%2?'palma':'cypress',s,i%4<2?1:-1,3.4,{scale:.9+.2*rnd()}));
}
export function house(put,chain,rnd){
  // 폭포 넷은 코너 바깥에서 정면으로 보이는 자리
  put('cascade',428,1,1.6,{slide:14,scale:.96});put('cascade',628,1,1.6,{slide:14});put('cascade',806,-1,1.6,{slide:16,scale:1.05});put('cascade',520,-1,1.6,{slide:14,scale:.9});put('cascade',716,-1,1.6,{slide:16,scale:.84});
  every(350,900,12.5,(s,i)=>{for(const side of [-1,1])put(['palma','palmc','palmb'][(i+(side>0))%3],s+(side>0?5:0)+3*rnd(),side,1.6+5.5*rnd(),{turn:rnd()*6,scale:.92+.28*rnd(),slide:4});});
  every(348,902,3.3,(s,i)=>{for(const side of [-1,1]){
    const k=(i*5+(side>0?3:0))%11;
    put(['hibiscus','bigleaf','plume','hibiscus','banana','bigleaf','hibiscus','plume','bigleaf','hibiscus','bigleaf'][k],s+rnd(),side,.7+.9*rnd(),{turn:(rnd()-.5)*.7,scale:.95+.4*rnd(),petal:[RED,RED,ORANGE,RED,PINK][(i>>2)%5]});}});
  every(349,902,6.6,(s,i)=>{for(const side of [-1,1])put(['banana','bigleaf','rocks','banana','plume'][(i+(side>0?2:0))%5],s+2*rnd(),side,5+2.5*rnd(),{turn:rnd()*6,scale:1.1+.5*rnd(),petal:i%2?RED:GOLD});});
  every(350,900,10,(s,i)=>{for(const side of [-1,1])put(['treeb','palmb','banana'][(i+(side>0))%3],s+3*rnd(),side,10+2*rnd(),{turn:rnd()*6,scale:.8+.3*rnd()});});
  every(350,900,8,(s,i)=>put('fern',s+3*rnd(),i%2?1:-1,.7+.4*rnd(),{scale:1+.5*rnd()}));
}
export function flowers(put,chain,rnd){
  put('maze',985,-1,16,{slide:14});put('maze',1248,1,15,{slide:16});put('maze',1420,-1,15,{slide:16});put('maze',1050,1,16,{slide:14});
  put('gazebo',930,-1,9,{slide:10,scale:1.2});put('gazebo',1118,1,8,{slide:12,scale:1.2});put('gazebo',1336,-1,9,{slide:12,scale:1.25});put('gazebo',1476,-1,9,{slide:12,scale:1.2});put('fountain',1180,1,8,{slide:16,scale:.8});
  for(const [s,side] of [[958,-1],[1016,-1],[1090,-1],[1150,1],[1206,1],[1290,1],[1312,1],[1376,-1],[1448,-1],[1130,-1]])put('flowerarch',s,side,3,{slide:9,turn:1.571,scale:1.15,petal:[RED,PINK,WHITE,BLUSH][s%4]});
  const blocks=[[RED,'beda'],[GOLD,'bedb'],[VIOLET,'bedc'],[ORANGE,'beda'],[PINK,'bedc'],[WHITE,'bedb'],[BLUE,'beda']];
  every(898,1500,13.6,(s,i)=>{for(const side of [-1,1]){const [petal,bed]=blocks[(Math.floor((s-898)/68)+(side>0?3:0))%7];put(bed,s,side,1.6,{petal,slide:2});if(i%2)put(bed,s+2,side,11.5,{petal:(petal+2)%8,slide:4});}});
  every(904,1500,17,(s,i)=>{for(const side of [-1,1])put(['blossom','cypress','topia','blossom','topib'][(i+(side>0?2:0))%5],s,side,9+3*rnd(),{petal:[BLUSH,PINK,WHITE][i%3],scale:.95+.3*rnd()});});
  every(900,1500,11,(s,i)=>put(i%3?'hedge':'topia',s,i%2?1:-1,20+3*rnd(),{}));
}
export function ponds(put,chain,rnd){
  const water=[[1532,1],[1566,-1],[1624,-1],[1642,1],[1690,1],[1716,-1],[1790,-1],[1846,1],[1906,1],[1938,-1],[1962,1],[2000,1],[2032,-1],[2078,-1]];
  water.forEach(([s,side],i)=>{
    const at=put(i%2?'pondb':'ponda',s,side,2.2,{petal:[PINK,WHITE,BLUSH,GOLD][i%4],slide:16});
    if(!at)return;
    if(i%2===0)put('bridge',at.s+3,side,at.w+7,{on:true,lift:.25});
    put('willow',at.s-16,side,at.w+15,{scale:1.1+.25*rnd(),slide:6});put('willow',at.s+14,side,at.w+19,{scale:1+.3*rnd(),slide:6});
    if(i%2)put('deck',at.s,side,at.w+21,{slide:4});
  });
  put('gazebo',1750,1,8,{slide:16,scale:1.15});put('gazebo',1880,-1,8,{slide:16,scale:1.15});put('gazebo',1600,1,9,{slide:16});
  every(1504,2100,7,(s,i)=>{for(const side of [-1,1])put(['lotus','reeds','lotus','bigleaf','reeds'][(i+(side>0?2:0))%5],s+2*rnd(),side,.7+.8*rnd(),{petal:[PINK,WHITE,BLUSH][i%3],scale:1+.4*rnd()});});
  every(1508,2100,19,(s,i)=>{for(const side of [-1,1])put(['willow','treeb','willow','blossom'][(i+(side>0?1:0))%4],s+4*rnd(),side,4+8*rnd(),{petal:BLUSH,slide:8,scale:.95+.3*rnd()});});
}
export function desert(put,chain,rnd){
  put('mesa',2168,-1,7,{slide:20});put('mesa',2300,1,8,{slide:20,scale:1.15});put('mesa',2428,1,10,{slide:22});put('mesa',2226,-1,16,{slide:20,scale:1.2});
  put('geodome',2128,-1,4,{slide:16});put('geodome',2258,1,4,{slide:18,scale:1.15});put('geodome',2350,1,5,{slide:18,scale:.9});put('geodome',2396,1,4,{slide:18,scale:1.2});put('geodome',2204,1,6,{slide:18});put('geodome',2444,-1,6,{slide:18});
  every(2104,2474,5.2,(s,i)=>{for(const side of [-1,1])put(['cacta','agave','barrels','redrocks','cactb','prickly','agave'][(i*3+(side>0?2:0))%7],s+2*rnd(),side,.8+2.5*rnd(),{turn:rnd()*6,scale:.95+.35*rnd(),petal:[PINK,GOLD,ORANGE][i%3]});});
  every(2106,2470,9,(s,i)=>{for(const side of [-1,1])put(['cacta','redrocks','cactb','agave'][(i+(side>0?1:0))%4],s+3*rnd(),side,6+7*rnd(),{turn:rnd()*6,scale:1.2+.6*rnd(),petal:PINK});});
  // 숲: 나무 위 산책로
  put('treehouse',2560,-1,9,{slide:10});put('treehouse',2664,-1,9,{slide:10});put('treehouse',2612,1,10,{slide:14});
  chain('walkway',2574,2652,-1,10);chain('walkway',2496,2548,-1,10);
  every(2474,2712,8,(s,i)=>{for(const side of [-1,1])for(const w of [3,13])put(['treec','treea','treec','treeb'][(i+(side>0?1:0)+(w>9?2:0))%4],s+3*rnd()+(w>9?4:0),side,w+3*rnd(),{scale:.9+.35*rnd(),slide:3});});
  every(2474,2712,4.6,(s,i)=>{for(const side of [-1,1])put(['bigleaf','rocks','plume','bigleaf'][(i+(side>0?2:0))%4],s+rnd(),side,.7+1.5*rnd(),{scale:.9+.4*rnd(),petal:ORANGE,turn:rnd()*6});});
}
export function gallery(put,chain,rnd){
  put('rotunda',2738,-1,4,{slide:10});chain('gallery',2746,2820,-1,4.4);put('rotunda',2832,-1,4,{slide:10});
  chain('gallery',2906,2992,1,4.4);chain('gallery',2888,2972,-1,4.4);put('rotunda',2984,-1,4,{slide:10});put('rotunda',2876,-1,4,{slide:10});
  chain('gallery',3056,3148,1,4.4);put('rotunda',3044,1,4,{slide:10});put('rotunda',3162,1,4,{slide:10});chain('gallery',3228,3300,-1,4.4);put('rotunda',3214,-1,4,{slide:8});put('rotunda',3312,-1,4,{slide:10});
  for(const [s,side,p] of [[2852,-1,RED],[2766,1,GOLD],[3002,-1,GOLD],[3022,1,RED],[3180,1,RED],[3196,-1,GOLD],[3336,1,RED]]){put('cafe',s,side,7.5,{petal:p,slide:12});put('terrace',s+2,side,1.6,{petal:p,slide:8});}
  put('orangery',2790,-1,14,{slide:14});put('orangery',2940,-1,14,{slide:14});put('orangery',3100,1,14,{slide:16});put('orangery',3260,-1,14,{slide:16});put('orangery',2712,1,12,{slide:16});
  every(2706,3320,8.5,(s,i)=>{for(const side of [-1,1]){put('fruit',s,side,2+1.2*rnd(),{scale:.95+.2*rnd()});if(i%2===0)put('fruit',s+3,side,12+3*rnd(),{scale:1+.2*rnd()});}});
  every(2708,3310,15,(s,i)=>put(i%2?'beda':'bedc',s,i%4<2?1:-1,2,{petal:[ORANGE,WHITE,RED][i%3],slide:2}));
}
// 모든 구간: 신호원 초소와 뒤쪽 나무
export function common(put,chain,rnd){
  for(const [s,side] of [[222,-1],[486,1],[708,1],[902,-1],[1122,1],[1338,-1],[1738,1],[1822,-1],[2046,-1],[2262,1],[2500,1],[2760,1],[3016,1],[3222,1],[3428,1]])put('marshal',s,side,1.6,{slide:6});
  const back={start:['treea','cypress','blossom','treeb'],house:['treec','palmc','treea','palma'],flowers:['treea','blossom','cypress','treeb'],pond:['willow','treea','treeb','treec'],desert:['cacta','redrocks','palmb','treeb'],forest:['treec','treea','treec','treeb'],gallery:['fruit','treea','cypress','treeb']};
  every(0,3582,8.5,(s,i)=>{for(const side of [-1,1])for(const w of [26,42,58]){
    let k;    const z=s<300||s>=3300?'start':s<900?'house':s<1500?'flowers':s<2100?'pond':s<2470?'desert':s<2700?'forest':'gallery';
    if(rnd()<.78)put(w<30?back[z][Math.floor(rnd()*4)]:({treea:'woodsa',treeb:'woodsb',treec:'woodsc',blossom:'woodsp'})[k=back[z][Math.floor(rnd()*4)]]??k,s+6*rnd(),side,w+10*rnd(),{scale:.95+.55*rnd(),turn:rnd()*6,petal:[BLUSH,PINK,WHITE][i%3],back:true});}});
}
// 작은 장식. 한꺼번에 끌 수 있다
export function trims(put,chain,rnd){
  every(6,3582,27,(s,i)=>put('lamp',s,i%2?1:-1,.8,{}));
  const kinds={start:['walkersa','urn','walkersb','bench','tuftb','urn'],flowers:['tuftb','tuftc','bench','tuftc','walkersb','tuftb'],pond:['tufta','reeds','tuftc','bench'],house:['fern','tufta'],desert:['tufta'],forest:['fern','tufta','fern'],gallery:['walkersa','urn','crates','bench','walkersb','tuftb']};
  every(0,3582,5,(s,i)=>{const z=s<300||s>=3300?'start':s<900?'house':s<1500?'flowers':s<2100?'pond':s<2470?'desert':s<2700?'forest':'gallery',k=kinds[z];for(const side of [-1,1])put(k[(i*2+(side>0?1:0))%k.length],s+3*rnd(),side,.7+2.4*rnd()**2,{petal:Math.floor(rnd()*7),scale:.95+.35*rnd(),turn:(rnd()-.5)*.6});});
}
// 먼 배경: [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['peaks',1330,13,1.35,.3],['hills',930,17,1.15,0],['foresta',640,27,1.05,.5],['forestb',520,0,1,0]];
export const DOMES=[[930,-150,1.15],[-330,330,1.0],[420,-210,1.0],[1010,470,1.2],[330,760,1.05],[-420,20,.9]];   // 바깥 온실 돔 마을 [x, z, 크기]
export const INNER=[[330,270,.9,'biome'],[120,250,.62,'biome'],[560,330,.62,'biome'],[250,330,.8,'forestb'],[430,220,.8,'forestb'],[60,150,.6,'forestb'],[640,180,.7,'forestb']];
