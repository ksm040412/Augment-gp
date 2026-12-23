// 하버 링 배치 계획: 구간별로 무엇을 어디에 놓을지 여기에서만 고친다. 숫자는 모두 **제안**.
// put(모델, 랩 거리 s, 방향 -1 왼쪽|1 오른쪽, 벽 바깥 거리 w, {turn 방향 더하기, face 'road'|'sea'|'ahead'|'back', base 바닥 높이, scale, tint, free 시선·겹침 검사 제외})
export const TINTS=['#ffffff','#fff1dc','#e6f0f4','#f7e2d6','#e4efe0','#d8dde0'];
const PI=Math.PI;
export const DECOR=['tables','tables-b','bench','planter-a','planter-b','walkers-a','walkers-b','bunting','kiosk-a','kiosk-b','buoy-red','buoy-green','car-a','car-b','car-c','van','forklift','pit-wall'];

export function marina(put){
  // 오른쪽(안쪽 만): 잔교 다섯, 배는 모양을 바꿔 가며. 왼쪽: 카페 거리와 큰 요트
  const fleet=[['yacht-a','sail-a','cat','yacht-b','sail-b','yacht-c','speed','sail-up'],['sail-b','yacht-b','yacht-c','sail-a','speed','yacht-a','sail-up','cat'],['yacht-c','speed','sail-b','yacht-a','cat','sail-up','yacht-b','sail-a'],['cat','yacht-a','sail-up','speed','yacht-c','sail-a','yacht-b','sail-b']];
  const jetty=(s,side,w,k,mirror=1)=>{
    const j=put('jetty',s,side,w,{base:.0});if(!j)return;
    const L={'yacht-a':19,'yacht-b':15,'yacht-c':23,'sail-a':13,'sail-b':11,'sail-up':13,cat:13,speed:7.2};
    fleet[k%4].forEach((name,i)=>{
      const e=i%2?1:-1,v=[-7.1,-13.4,-19.6,-25.9][Math.floor(i/2)];
      j.on(name,e*mirror*(1.6+2+L[name]/2),v,{turn:e*mirror>0?PI/2:-PI/2,base:-.84,water:true,tint:(i+k)%5===3?1:0});
    });
  };
  [[1240,1],[1340,2],[1389,3],[1437,0],[1487,2]].forEach(([s,k],i)=>jetty(s,1,9.5,k,i%2?-1:1));
  [[1356,3],[1424,1],[1494,2]].forEach(([s,k],i)=>jetty(s,-1,24,k,i%2?1:-1));
  put('clubhouse',1290,1,11,{});
  put('cafe-a',1335,-1,14,{});put('cafe-b',1392,-1,13.5,{});put('cafe-a',1455,-1,14,{tint:4});put('cafe-b',1522,-1,13.5,{tint:3});
  for(const [s,n] of [[1322,''],[1348,'-b'],[1381,''],[1404,'-b'],[1441,'-b'],[1469,''],[1510,''],[1534,'-b']])put('tables'+n,s,-1,5.6,{});
  let i=0;
  for(let s=1140;s<1560;s+=14){                             // 야자수 산책로(양쪽 어긋나게)
    i++;if(s<1270||s>1308)put(['palm-a','palm-c','palm-b'][i%3],s,1,3.1+(i%2)*.6,{turn:i*2.1,scale:.92+.07*(i%4)});
    if(s>1180)put(['palm-b','palm-a','palm-c'][i%3],s+7,-1,2.6,{turn:i*1.7,scale:.9+.08*(i%3)});
    if(i%2)put('lamp',s+7,1,2.2,{});else if(s>1180)put('lamp',s,-1,2.4,{});
    if(i%3===0){put('planter-'+(i%2?'a':'b'),s+4,1,5.6,{});put('bench',s+9.5,1,5.4,{face:'sea'});}
    if(i%3===1)put('walkers-'+(i%2?'a':'b'),s+3,1,6.4,{});
    if(i%4===1&&s>1180&&s<1320)put('planter-a',s,-1,4.6,{});
  }
  for(const s of [1300,1418,1486])put('walkers-b',s,-1,5.2,{});
}
export function port(put){
  // 왼쪽: 관중석 → 정문 → 야적장 → 안벽 크레인 넷 → 대형 컨테이너선
  put('stand-a',-22,-1,11.5,{});put('stand-c',22,-1,11.5,{});put('stand-b',63,-1,11.5,{});
  put('gantry-start',41,1,-30,{gantry:true});put('gantry-ring',152,1,-30,{gantry:true});
  for(const [s,n] of [[128,0],[212,1],[330,2],[440,3]])put('sts-crane',s,-1,63,{});
  put('ship',330,-1,95,{turn:-PI/2,base:-.84,water:true});
  put('ship',690,-1,118,{turn:PI/2-.16,base:-.84,water:true,tint:3});
  put('tug',470,-1,99,{turn:PI/2-.3,base:-.84,water:true});
  put('gate-house',98,-1,16,{});put('port-tower',118,-1,33,{});
  // 컨테이너선 둘: 하나는 크레인 아래 부두(330m)에 대고, 하나는 방파제 앞바다(690m)로 들어온다. 330~470m 야적장은 낮게 비워 배가 보인다
  put('stack-d',148,-1,12,{});put('stack-a',186,-1,25,{});put('stack-b',228,-1,12,{tint:2});put('stack-e',146,-1,40,{tint:4});put('stack-c',290,-1,13,{});put('stack-e',262,-1,33,{});put('stack-d',300,-1,31,{tint:3});
  put('stack-d',472,-1,12,{tint:2});
  put('yard-crane',262,-1,33,{});put('yard-crane',186,-1,25,{});
  put('warehouse',62,-1,45,{});put('warehouse',14,-1,45,{tint:3});put('silo',-36,-1,46,{});
  for(const [m,s,w,t] of [['port-truck-a',330,9,PI/2],['port-truck-b',352,15,-PI/2],['port-truck-a',124,9,PI/2],['port-truck-b',428,33,PI/2],['port-truck-a',398,22,-PI/2]])put(m,s,-1,w,{turn:t});
  for(const [s,w,t] of [[250,22,.6],[372,12,2],[206,34,-1],[436,9,1.2]])put('forklift',s,-1,w,{turn:t});
  for(const s of [110,206,300,390,478])put('floodlight',s,-1,4.4,{});
  for(const s of [106,170,250,276,334,440])put(s%4?'palm-b':'palm-a',s,-1,2.6,{turn:s});
  // 오른쪽: 피트 열여섯 칸, 경기 통제탑, 패독
  for(let k=0;k<16;k++)put('pit-'+[0,3,1,5,2,4][(k*5+(k>>2))%6],8+12.05*k,1,14.4,{near:true});
  for(const s of [26,74,122,170])put('pit-wall',s,1,2.4,{face:'sea'});
  put('port-tower',212,1,16,{tint:2});
  for(const [m,s,w,t] of [['port-truck-a',240,12,PI/2],['port-truck-b',240,17,PI/2],['port-truck-a',262,14,PI/2],['van',282,8,PI/2],['car-a',292,8,PI/2],['car-b',300,8,PI/2],['car-c',308,8,PI/2],['van',318,9,-PI/2]])put(m,s,1,w,{turn:t});
  put('cafe-a',350,1,17,{tint:1});put('tables',350,1,8.6,{});put('tables-b',366,1,9,{});
  put('stand-c',402,1,12,{tint:2});
  for(const [i,s] of [222,236,250,264,278,294,310,326,336,372,430,444,458,472].entries())put(['palm-a','tree-a','palm-c','tree-b'][i%4],s,1,3.4+(i%3)*.7,{turn:i*1.9});
  for(const s of [230,290,340,436,466])put('planter-'+(s%4?'a':'b'),s,1,6.4,{});
  for(const s of [244,300,360,450])put('walkers-'+(s%8?'a':'b'),s,1,10.8,{});
  put('clubhouse',455,1,20,{tint:3});
}
export function breakwater(put){
  // 바다 전망을 살리려고 테트라포드는 무리 지어 놓고 사이를 비운다
  let i=0;
  for(const [a,b,side] of [[502,540,-1],[588,620,-1],[676,740,-1],[796,850,-1],[512,544,1],[620,668,1],[748,796,1]])for(let s=a;s<=b;s+=18)put('tetra-'+(i++%2?'a':'b'),s,side,7.4,{base:.55,near:true,water:true});
  put('beacon-red',658,-1,12.5,{base:.4,water:true});put('beacon-green',842,1,13,{base:.4,water:true});
  put('rocks-a',640,-1,40,{water:true,base:-.6});put('rocks-b',716,1,24,{water:true,base:-.6});put('rocks-a',768,-1,46,{turn:2,water:true,base:-.6});
  for(const [m,s,side,w,t] of [['fishing-a',524,-1,24,1.2],['fishing-b',566,-1,27,1.8],['tug',622,-1,26,1.4],['fishing-b',690,-1,28,-1.1],['sail-up',742,-1,62,.8],['ferry',850,-1,80,1.75],['fishing-a',752,-1,24,1.9],['sail-up',560,1,26,-.6],['fishing-b',600,1,20,1.3],['cat',664,1,29,-1.2],['sail-a',698,1,38,.5],['fishing-a',776,1,24,-1.5],['yacht-b',822,1,30,1.1]])put(m,s,side,w,{turn:t,base:-.84,water:true});
  for(const [k,s,side,w] of [['red',500,-1,30],['green',596,-1,30],['red',672,-1,58],['green',740,-1,48],['red',820,-1,40],['green',532,1,14],['red',684,1,19],['green',806,1,17]])put('buoy-'+k,s,side,w,{base:-.84,water:true});
  for(let s=490;s<860;s+=37){put('lamp',s,-1,2,{});if(s>510)put('lamp',s+18,1,2,{});}
  put('marshal',572,-1,3.4,{});put('marshal',733,1,3.2,{});
  for(const s of [508,652,770])put('walkers-a',s,-1,3.4,{});
}
export function hairpin(put){
  put('lighthouse',986,-1,24.5,{turn:-.35,base:-.1,water:true});
  put('stand-b',900,-1,12,{base:.1});put('stand-c',1058,-1,12,{base:.1,tint:2});put('stand-a',1108,-1,12,{base:.1,tint:1});
  put('rocks-b',938,-1,17,{water:true,base:-.5});put('rocks-a',1026,-1,24,{water:true,base:-.5});put('rocks-b',958,-1,34,{turn:2.2,water:true,base:-.6});
  put('beacon-green',1016,-1,58,{base:.4,water:true});
  put('marshal',926,-1,5.4,{});put('marshal',1034,-1,3.6,{});
  for(const [i,s] of [918,944,1014,1080,1130].entries())put(['palm-b','palm-a','palm-c'][i%3],s,-1,3.9,{turn:i});
  for(const [i,s] of [874,892,1066,1084,1102,1122].entries())put(i%2?'palm-a':'palm-c',s,1,4.4,{turn:i*2});
  for(const s of [884,1074,1094,1114])put('planter-'+(s%4?'a':'b'),s,1,3.6,{});
  for(const s of [936,1022])put('walkers-b',s,-1,4.6,{});
  for(const [m,s,side,w,t] of [['fishing-a',1150,-1,26,1.3],['sail-up',1176,-1,58,.9],['ferry',1246,-1,66,1.7],['sail-a',1206,-1,34,-1.2],['tug',1290,-1,46,1.5],['fishing-b',1080,1,20,1]])put(m,s,side,w,{turn:t,base:-.84,water:true});
}
export function town(put){
  // 연달아 같은 집이 오지 않게 순서를 정해 둔다. 폭을 더해 가며 붙여 놓는다
  const W={a:13,b:9,c:17,d:11,e:16.5,f:8,g:19,h:12,i:10,j:17.5},D={a:10,b:10,c:11,d:11,e:10,f:9,g:12,h:10,i:9,j:11};
  const row=(from,to,side,order,w0,stretch)=>{
    let s=from,n=0;
    while(s<to){const k=order[n%order.length],len=W[k]*stretch(s);put('house-'+k,s+len/2,side,w0+D[k]/2+(n%3===1?.8:0),{tint:[0,1,0,3,0,4,2][n%7],near:true});s+=len+(n%4===3?5.5:1.7);n++;}
  };
  row(1579,2092,1,[...'baicdfjhegbiafcjdhe'],7.2,s=>s>1600&&s<2100?1.10:1.02);   // 안쪽 굽이라 뒤가 좁아진다
  row(1586,1716,-1,[...'fgbhiaj'],7.2,()=>1);row(1768,1846,-1,[...'dibef'],7.2,()=>1);
  put('clock-tower',1742,-1,17,{});put('fountain',1742,-1,7.4,{decor:true});
  put('wheel-ride',1984,-1,17,{});put('kiosk-a',1962,-1,6.5,{});put('kiosk-b',2006,-1,6.5,{});
  let i=0;
  for(let s=1572;s<2120;s+=12){
    i++;
    if(i%3===0)put('lamp',s,1,1.8,{});else if(i%3===1)put('tree-'+(i%2?'a':'b'),s,1,2.2,{turn:i,scale:.9});else if(i%2)put(['car-a','car-b','van','car-c'][(i>>1)%4],s,1,4.6,{face:i%4<2?'ahead':'back'});else put(['walkers-a','walkers-b'][(i>>2)%2],s,1,5.2,{});
    const sea=s>1850,o=s+5;
    if(i%3===1)put('lamp',o,-1,1.8,{});else if(i%3===2)put(sea?['palm-a','palm-c'][i%2]:'tree-'+(i%2?'a':'b'),o,-1,2.4,{turn:i*1.3,scale:.95});else if(s<1720||s>1760){if(sea)put(i%2?'planter-a':'bench',o,-1,4.6,{});else put(['car-c','van','car-a','car-b'][i%4],o,-1,4.6,{face:i%4<2?'ahead':'back'});}
  }
  for(const s of [1622,1690,1812,1905,2048])put('bunting',s,s%2?-1:1,5.6,{});
  for(const [m,s,w,t] of [['yacht-a',1880,24,1.5],['sail-a',1908,34,1.2],['fishing-a',1932,26,-1.4],['sail-up',2034,52,.9],['yacht-b',2050,27,1.7],['cat',2088,34,-1.2],['fishing-b',2112,24,1.5]])put(m,s,-1,w,{turn:t,base:-.84,water:true});
  // 안쪽 만에서 도시 뒤를 채우는 배
  for(const [m,s,w,t] of [['yacht-c',1640,70,1],['sail-up',1760,80,2],['sail-a',1930,66,.4],['yacht-a',2040,58,-.8]])put(m,s,1,w,{turn:t,base:-.84,water:true});
}
export function lastCorner(put){
  put('stand-b',2170,-1,12,{tint:1});put('stand-a',2212,-1,12.5,{});
  put('marshal',2192,-1,5.6,{});put('marshal',2234,-1,5.6,{});
  put('fountain',2212,1,14,{decor:true});
  for(const [i,s] of [2132,2146,2160,2274,2288].entries())put(['palm-a','palm-c','palm-b'][i%3],s,1,4,{turn:i*2});
  for(const s of [2138,2176,2204,2232,2262])put('planter-'+(s%4?'a':'b'),s,1,3.4,{});
  for(const [i,s] of [2128,2142,2150,2182,2226,2246].entries())put(['palm-c','palm-a'][i%2],s,-1,4,{turn:i});
  for(const s of [2184,2222])put('walkers-a',s,1,7,{});
  put('planter-a',2240,-1,4,{});put('walkers-b',2252,-1,5,{});put('kiosk-a',2242,-1,10,{});
  put('sail-up',2150,-1,48,{turn:1,base:-.84,water:true});put('ferry',2200,-1,86,{turn:2.4,base:-.84,water:true});
}
// 먼 배경 [모델, 방위 묶음, x, z, 바닥, 앞쪽 방향(라디안), 배율, 색]
export const BACKDROP=[
  ['hill-main','e',1270,-290,-1.2,1.9,1,0],['sky-tower','e',1270,-290,88,.4,1,0],['far-town-c','e',1130,-172,1,1.9,.9,0],['hill-low','e',1560,40,-1.2,1.5,1,2],
  ['hill-cape','n',560,-560,-1.2,1.57,1.1,2],['far-town-a','n',250,-500,0,1.57,1,2],
  ['far-town-a','s',60,398,.6,-1.57,1,0],['far-town-c','s',210,384,.6,-1.57,1,1],['far-town-b','s',352,410,.6,-1.57,1,0],['far-town-a','s',520,396,.6,-1.57,1,3],['far-town-c','s',660,400,.6,-1.5,1,0],['far-town-b','s',780,420,.6,-1.45,.85,4],
  ['hill-low','s',150,640,-1,-1.57,1.15,2],['hill-cape','s',760,640,-1,-1.4,1.2,2],
  ['hill-low','w',-430,160,-1,0,1,2],['far-town-c','w',-300,70,.4,.1,.9,3],
];
// 벽 바깥 난간 [시작, 끝, 방향, 벽 바깥 거리, 0 흰 난간 | 1 안전 철망]
export const FENCES=[[-60,100,-1,.7,1],[100,490,-1,.8,1],[490,880,-1,.8,0],[880,1010,-1,3.1,0],[1036,1130,-1,.8,1],[1130,1580,-1,.8,0],[1580,1850,-1,.8,1],[1850,2150,-1,.8,0],[2150,2242,-1,3.1,1],
  [200,500,1,.8,0],[500,860,1,.8,0],[1110,1580,1,.8,0],[1580,2116,1,.8,1]];
const C={quay:'#b3b2aa',walk:'#d6cdb8',warm:'#d9bf9a',stone:'#c4bcab',yard:'#8d9396',lawn:'#6f9a48',bed:'#7c9150',wood:'#c39a68',sand:'#e2d0a2',brick:'#c98f72'};
// 땅 띠 [시작, 끝, 방향, 벽 바깥 시작 w, 끝 w, 높이, 무늬 0 콘크리트 1 포장돌 2 흙·모래 3 나무, 색, 옆벽 깊이, 바깥쪽 높이]
export const BANDS=[
  [-60,490,-1,0,5.4,.02,1,C.walk,0],[-60,490,-1,5.4,77,.02,0,C.yard,2.2],
  [-60,206,1,0,24,.03,0,C.quay,2.2],[206,500,1,0,5,.03,2,C.lawn,0],[206,500,1,5,32,.03,1,C.warm,2.2],
  [490,884,-1,0,5,.16,0,C.stone,2.4],[500,858,1,0,4.6,.16,0,C.stone,2.4],
  [884,1010,-1,0,6.4,.10,1,C.walk,2.4],[1010,1136,-1,0,19,.10,1,C.walk,2.4],[884,918,-1,6.4,19,.10,1,C.walk,2.4],
  [858,1130,1,0,5.6,.06,2,C.lawn,0],[858,1130,1,5.6,9.6,.05,2,C.sand,.2,-1.1],
  [1130,1572,1,0,4.6,.05,1,C.walk,0],[1130,1572,1,4.6,9.6,.07,3,C.wood,2.4],
  [1136,1306,-1,0,5.2,.05,2,C.lawn,0],[1136,1306,-1,5.2,9,.05,1,C.walk,2.4],[1306,1572,-1,0,3.6,.05,2,C.lawn,0],[1306,1572,-1,3.6,24,.05,1,C.warm,2.4],
  [1572,2120,1,0,6.6,.08,1,C.walk,0],[1572,2120,1,6.6,24,.06,0,C.stone,2.4],
  [1572,1852,-1,0,6.6,.08,1,C.walk,0],[1572,1852,-1,6.6,30,.06,1,C.brick,2.4],[1852,2124,-1,0,3.6,.05,2,C.lawn,0],[1852,2124,-1,3.6,8,.08,3,C.wood,2.4],[1956,2014,-1,8,26,.08,1,C.warm,2.4],
  [2124,2242,-1,0,20,.08,1,C.walk,2.4],[2120,-60,1,0,20,.05,2,C.lawn,1.6],
];
// 넓은 바닥 [높이, 무늬, 색, 옆벽 깊이, x, z, …]
export const PLATES=[
  [.5,2,C.sand,2,-60,350,120,342,700,352,900,378,1010,470,1010,700,-300,700,-300,372],
  [.55,1,C.walk,0,-40,366,700,366,880,392,960,480,960,690,-280,690,-280,388],
  [.3,2,C.bed,2,-250,-40,-236,180,-300,320,-700,320,-700,-140,-300,-120],
];
// 간판 [랩 거리, 방향, w, 가운데 높이, 폭, 높이, 글(번호는 ag07-harbor-signs.js), 보는 쪽 'road'|'ahead'(달려오는 차)]
export const SIGNS=[
  [41,0,0,6.29,25,3.2,0,'back',.52],[152,0,0,5.78,19.8,2.1,1,'back',.52],
  ...Array.from({length:16},(_,k)=>[8+12*k,1,6.32,4.02,k%2?5.2:7.6,.62,[0,2,1,6,7,3,5,4][k%8],'road']),
  [98,-1,12.9,5.15,9,.55,3,'road'],[62,-1,37.6,5.9,12,1.5,3,'road'],[14,-1,37.6,5.9,12,1.5,4,'road'],[350,1,12.36,4.83,4.6,.62,9,'road'],
  [1335,-1,9.36,4.83,4.6,.62,9,'road'],[1392,-1,9.4,4.83,4.6,.62,10,'road'],[1455,-1,9.36,4.83,4.6,.62,13,'road'],[1522,-1,9.4,4.83,4.6,.62,11,'road'],[1290,1,4.7,4.42,7,.3,5,'road'],
  [292,-1,4.2,2.1,7,1.75,4,'back',0,1],[508,-1,4.4,2.1,7,1.75,6,'back',0,1],[1164,-1,4.4,2.1,7,1.75,5,'back',0,1],[1592,1,3.2,2.1,6.4,1.6,7,'back',0,1],[1862,-1,4.4,2.1,7,1.75,8,'back',0,1],[2126,-1,5,2.1,7,1.75,1,'back',0,1],
];
export const SHOP_SIGNS=[9,10,11,12,13,14,8,7];
// 헤어핀·마지막 코너 방향 화살표 [랩 거리, 방향, w]. 난간·철망(3.1m)보다 앞에 둔다
export const ARROWS=[898,916,934,952,970,2180,2200,2220].map(s=>[s,-1,1.6]);
