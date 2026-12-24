// 리지 파크 구간 계획. s 는 출발선부터 m. 옆 거리 d 는 벽 바깥면에서 모델 앞면까지 m 이고 +가 진행 방향 오른쪽(안쪽), -가 왼쪽(바깥)이다. 모든 수치는 제안이다.
//   축제장 2560~220 · 깊은 숲 220~770 · 폭포 협곡 770~1200 · 빙하 호수 1200~1660 · 황금 낙엽송 1660~2130 · 산장 마을 2130~2560
export const TINTS=[0xffffff,0xf3e9d6,0xe2f0d8,0xdce8f4,0xffe9cf,0xeaf5cc,0xd9d2c8];
export const every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
const WALL=['wall-a','wall-d','wall-b','wall-a','wall-c','wall-b','wall-d'];
// [모델, s, d, {turn, scale, tint, slide 뒤로 미루기, hard 겹침 허용, base 높이, origin d 를 모델 원점으로, over 도로 위를 지남}]
const at=(name,x,z,yaw,o={})=>[name,0,0,{at:[x,z,yaw],hard:true,...o}];   // 코스가 아니라 땅 좌표로 놓기
const HOUSE=['chalet-a','chalet-d','chalet-c','chalet-b','chalet-e','chalet-f'];
const GIANT=['giant-a','giant-c','giant-b','giant-a','giant-b'];
export const FIXED=[
  // 축제장: 왼쪽 꽉 찬 관중석, 오른쪽 목조 피트, 첫 코너 정면에 큰 산장과 구조 헬기장
  ...every(2592,2592+37*10,37,s=>['stand',s,-8.5,{slide:7}]),...every(2606,2606+41*6,41,s=>['pit',s,10,{slide:14}]),
  ['grandlodge',318,-22,{mark:true,turn:.62,slide:12,steep:4}],['helicopter',258,-9,{mark:true,turn:.9,slide:8,steep:4}],
  ...[2622,2705,40,150].map((s,i)=>['tents',s,30+i%2*3,{slide:14,steep:3}]),...[2660,8,178].map(s=>['pole',s,36,{slide:14}]),['tents',196,14,{slide:14,steep:3}],['tents',160,8,{slide:14,steep:3}],
  ...every(2574,2574+37*10,37,(s,i)=>['flags-'+'ab'[i%2],s,-2.6,{slide:3}]),...every(2586,2586+41*6,41,(s,i)=>['flags-'+'ba'[i%2],s,4,{slide:4}]),
  ...every(2600,2600+44*8,44,(s,i)=>[HOUSE[i%6],s,-46,{slide:14,steep:4.5,turn:.2*((i%3)-1)}]),...every(2620,2620+46*6,46,(s,i)=>[HOUSE[(i*5+1)%6],s,48,{slide:16,steep:4.5,turn:.2*((i%3)-1)}]),
  // 깊은 숲: 개울가 제재소와 물레방아, 도로 바로 옆 거목
  ['sawmill',414,10,{mark:true,turn:-.62,slide:10,steep:4}],['chalet-d',552,-14,{turn:.5,slide:12,steep:4}],['chalet-b',372,30,{slide:14}],
  ...every(338,744,15,(s,i)=>[GIANT[i%5],s,(i%2?1:-1)*(3+i%3*2.4),{slide:9,turn:i*1.7,steep:9,gap:-4,scale:.82+.09*(i%5)}]),...every(345,744,22,(s,i)=>['mossrock-'+'ab'[i%2],s,(i%2?-1:1)*2.4,{slide:6,turn:i*2.1,rock:1,scale:.7+.12*(i%4)}]),
  // 협곡: 돌 아치 철교와 열차, 큰 폭포와 가는 폭포, 도로 바로 옆 절벽
  ['viaduct',768,0,{over:true,base:0,turn:Math.PI/2}],['train',768,0,{over:true,base:22.55,turn:-Math.PI/2}],
  ['falls-main',886,-37,{origin:true,hard:true,base:0,turn:.62}],['falls-veil',1084,-27,{origin:true,hard:true,base:0,turn:.86}],
  ...every(790,850,20,(s,i)=>[WALL[i],s,-2.2,{hard:true,base:-1}]),
  ['wall-c',908,-33,{hard:true,base:-3}],['wall-b',905,-21,{hard:true,base:-3,turn:.35}],['wall-a',1064,-24,{hard:true,base:-3}],['mesa-c',1050,-17,{hard:true,base:-3}],
  ...every(926,1040,19,(s,i)=>[WALL[(i+2)%7],s,-15,{hard:true,base:-3}]),...every(1112,1188,19,(s,i)=>[WALL[(i+4)%7],s,-15,{hard:true,base:-3,scale:i>2?.8:1}]),
  // 빙하 호수: 보트하우스, 선착장, 예배당 섬, 요트. 오른쪽은 캠핑장과 관중
  ['boathouse',1254,-6,{mark:true,base:-1.05,hard:true}],['boathouse',1452,-5,{mark:true,base:-1.05,hard:true,tint:1}],['dock',1322,-4,{mark:true,base:-1,hard:true}],['dock',1500,-3.6,{mark:true,base:-1,hard:true}],['dock',1612,-4,{mark:true,base:-1,hard:true}],
  ['island',1436,54,{mark:true,origin:true,base:-3.4,hard:true,turn:.5}],['boathouse',1545,7,{mark:true,base:-1.05,hard:true}],['dock',1392,5,{mark:true,base:-1,hard:true}],['dock',1500,5,{mark:true,base:-1,hard:true}],
  ...[[1395,46],[1470,30],[1488,66],[1530,46],[1412,82]].map(([s,d],i)=>['sail-'+'ab'[i%2],s,d,{origin:true,base:-.7,hard:true,turn:i*1.3}]),
  ...[[486,356],[352,330],[330,392],[470,452],[418,516],[548,430],[300,470],[524,372]].map(([x,z],i)=>at('sail-'+'ab'[i%2],x,z,i*1.3,{base:-1})),
  ...[1226,1262,1300,1338,1382].map((s,i)=>['camp',s,9+i%2*5,{slide:12,turn:.15*((i%3)-1),steep:2.4}]),...[1216,1244,1282,1320,1358,1396,1566,1590,1616].map((s,i)=>['crowd-'+'ab'[i%2],s,2.6,{slide:4,steep:2.4}]),
  ...[1612,1649].map(s=>['stand',s,7,{slide:10,steep:3}]),...[1232,1312,1376,1424,1534,1580].map((s,i)=>['flags-'+'ab'[i%2],s,3.6,{slide:6,steep:3}]),
  ...[1274,1350,1610].map((s,i)=>[HOUSE[i+2],s,32,{slide:14,steep:3}]),['tents',1634,10,{slide:14,steep:2.4}],['tents',1412,24,{slide:14,steep:2.4}],
  // 황금 낙엽송: 붉은 헛간과 저장탑, 소, 울타리, 건초
  ['barn',1806,-15,{mark:true,turn:.62,slide:14,steep:4}],['barn',2064,13,{mark:true,turn:-.62,slide:14,steep:4}],['chalet-d',1716,-18,{slide:14,steep:3}],['chalet-b',1962,-20,{slide:14,steep:3}],
  ...every(1688,1988,12.15,s=>['fence',s,-3,{row:1,gap:-.4}]),...every(1676,1976,11.6,s=>['fence',s,3.4,{row:1,gap:-.4}]),...every(2016,2124,12.8,s=>['fence',s,3,{row:1,gap:-.4}]),
  ...[[1694,-7],[1742,-8],[1846,-8],[1884,-10],[1924,-7],[1690,9],[1738,10],[1790,12],[1850,11],[1912,10],[2030,8],[2104,8]].map(([s,d],i)=>['herd-'+'ab'[i%2],s,d,{slide:10,steep:2.4,turn:i*1.1}]),
  ...[[1708,-9],[1764,-9],[1868,-9],[1904,-12],[1946,-8],[1714,12],[1764,8],[1822,9],[1880,8],[1940,9],[2018,9],[2088,9],[2116,14]].map(([s,d],i)=>['bales-a',s,d,{slide:10,steep:2.4,turn:i*.8}]),
  ...[[1754,-16],[1896,18],[2046,9]].map(([s,d],i)=>['wagon',s,d,{slide:12,steep:2.4,turn:.6+i}]),
  // 산장 마을: 도로 가까이 늘어선 집, 교회 종탑, 장터, 케이블카
  ['church',2238,-9,{mark:true,turn:.62,slide:10,steep:4}],['ropeway',2392,0,{over:true,base:0}],
  ...every(2142,2212,17.2,(s,i)=>[HOUSE[(i*5+4)%6],s,-4.6,{slide:10,steep:4,turn:.12*((i%3)-1),tint:[0,1,4][i%3]}]),...every(2264,2356,17,(s,i)=>[HOUSE[(i+2)%6],s,-4.6,{slide:10,steep:4,turn:.12*((i%3)-1),tint:[1,0,4][i%3]}]),...every(2418,2552,17.4,(s,i)=>[HOUSE[(i*5)%6],s,-4.6,{slide:10,steep:4,turn:.12*((i%3)-1),tint:[0,4,1][i%3]}]),
  ...every(2136,2550,17,(s,i)=>[HOUSE[(i*3+1)%6],s,-24,{slide:12,steep:4.5,turn:.16*((i%3)-1),tint:[4,0,1][i%3]}]),...every(2144,2540,19,(s,i)=>[HOUSE[(i*5+3)%6],s,-43,{slide:12,steep:5,turn:.2*((i%3)-1),tint:[1,4,0][i%3]}]),
  ...every(2306,2394,17.4,(s,i)=>[HOUSE[(i*5+3)%6],s,4.6,{slide:12,steep:4,turn:.12*((i%3)-1),tint:[0,1,4][i%3]}]),...every(2140,2540,18,(s,i)=>[HOUSE[(i*5+2)%6],s,27,{slide:16,steep:4,turn:.16*((i%3)-1),tint:[1,0,4][i%3]}]),
  ['stalls',2146,8,{slide:16,steep:3}],['stalls',2330,20,{slide:10,steep:3}],['fountain',2172,14,{slide:12,steep:3}],['fountain',2256,-7,{slide:8,steep:3}],['stalls',2436,16,{slide:14,steep:3}],['pole',2404,-14,{slide:12,steep:3}],
  ...[2150,2198,2256,2322,2376,2420,2470,2520].map((s,i)=>['crowd-'+'ab'[i%2],s,-2.4,{slide:3,steep:3}]),...[2134,2220,2300,2410,2500].map((s,i)=>['flags-'+'ab'[i%2],s,-3,{slide:4,steep:3}]),
];
const S=(name,from,to,side,count,models,d,more={})=>({name,from,to,side,count,models,d,...more});
const WOOD={gap:-3,steep:9};                             // 숲: 가지 끝끼리 겹치고 비탈에도 선다
const FIR=['pine-a','pine-b','pine-d','pine-a'],LARCH=['larch-a','larch-b','larch-c','larch-a'],ROCK=['boulder-a','boulder-b','boulder-c'],DOT={tiny:true};
export const SCATTER=[
  S('축제장 뒤 숲',2560,2960,-1,120,FIR,[42,110],{scale:[.85,1.3],...WOOD}),S('축제장 안쪽 나무',2560,2960,1,90,['pine-b','pine-c','pine-a'],[44,110],{scale:[.8,1.2],...WOOD}),
  S('축제장 꽃',2560,2962,1,60,['blossom-c','blossom-a'],[1.4,9],DOT),S('축제장 꽃 왼쪽',2560,2962,-1,46,['blossom-c','blossom-a'],[1.4,6],DOT),S('첫 코너 꽃밭',222,330,1,40,['blossom-c','blossom-a','bush-b'],[1.4,26],DOT),
  S('숲 거목',226,770,-1,60,GIANT,[10,60],{scale:[.7,1.1],...WOOD,gap:-5}),S('숲 거목 오른쪽',330,770,1,60,GIANT,[10,66],{scale:[.7,1.1],...WOOD,gap:-5}),
  S('숲 나무',226,770,-1,150,FIR,[6,95],{scale:[.6,1.35],power:1.2,...WOOD}),S('숲 나무 오른쪽',330,770,1,150,FIR,[8,100],{scale:[.6,1.35],power:1.2,...WOOD}),
  S('이끼 바위',330,770,-1,26,['mossrock-a','mossrock-b','mossrock-a'],[3,34],{scale:[.4,1.2],rock:1}),S('이끼 바위 오른쪽',330,770,1,26,['mossrock-a','mossrock-b','mossrock-a'],[3,34],{scale:[.4,1.2],rock:1}),
  S('숲 덤불',226,770,-1,80,['bush-fern','bush-fern','bush-b'],[1.4,16],{...DOT,scale:[.7,1.2]}),S('숲 덤불 오른쪽',226,770,1,90,['bush-fern','bush-fern','bush-b'],[1.4,18],{...DOT,scale:[.7,1.2]}),
  S('안쪽 바위 언덕',800,1190,1,16,['mesa-a','mesa-b','mesa-c'],[34,80],{scale:[.8,1.1],sink:2,rock:1}),S('안쪽 협곡 바위',776,1196,1,50,ROCK,[2.2,30],{scale:[.7,1.7],rock:1}),S('강가 바위',880,1210,-1,34,ROCK,[4,13],{scale:[.45,1.],rock:1}),
  S('협곡 안쪽 나무',776,1196,1,120,['pine-b','pine-c','pine-d'],[12,84],{scale:[.6,1.15],...WOOD}),S('절벽 위 나무',776,1196,-1,120,FIR,[34,90],{scale:[.8,1.2],...WOOD}),S('협곡 덤불',776,1196,1,60,['bush-fern','blossom-d'],[1.4,20],DOT),
  S('호숫가 바위',1200,1656,-1,50,ROCK,[2,5],{scale:[.35,.8],rock:1}),S('호숫가 언덕 숲',1200,1660,1,190,FIR,[24,110],{scale:[.7,1.25],...WOOD}),S('호숫가 나무',1200,1660,1,26,['pine-c','pine-b'],[5,24],{scale:[.7,1.1],...WOOD}),
  S('호숫가 꽃',1200,1660,1,90,['blossom-a','blossom-b','blossom-d'],[1.4,26],DOT),S('호숫가 바위 오른쪽',1200,1660,1,16,ROCK,[3,30],{scale:[.5,1.1],rock:1}),
  S('낙엽송 숲',1660,2130,-1,170,LARCH,[13,100],{scale:[.8,1.35],...WOOD}),S('낙엽송 숲 오른쪽',1660,2130,1,150,LARCH,[13,100],{scale:[.75,1.3],...WOOD}),S('길가 낙엽송',1664,2126,-1,22,LARCH,[4,12],{scale:[.75,1.1],...WOOD}),
  S('가을 덤불',1660,2130,-1,60,['bush-gold','bush-gold','blossom-a'],[1.4,18],DOT),S('가을 덤불 오른쪽',1660,2130,1,80,['bush-gold','bush-gold','blossom-a'],[1.4,24],DOT),
  S('마을 나무',2130,2560,-1,60,['pine-b','pine-c','pine-a'],[8,60],{scale:[.6,1],...WOOD,gap:-1}),S('마을 뒤 숲',2130,2560,-1,120,FIR,[56,120],{scale:[.9,1.3],...WOOD}),S('마을 안쪽 나무',2130,2560,1,110,['pine-b','pine-c','pine-a'],[12,110],{scale:[.7,1.15],...WOOD,gap:-1}),
  S('마을 꽃',2130,2560,-1,60,['blossom-c','blossom-b','bush-b'],[1.4,5],DOT),S('마을 꽃밭',2130,2560,1,120,['blossom-c','blossom-b','blossom-a','bush-b'],[1.4,24],DOT),
];
// 숲속 빛줄기 [s, d, 바닥에서 높이, 너비, 길이, 돌림]
export const SHAFTS=[...every(346,740,17,(s,i)=>[s,(i%2?1:-1)*(5+i*3.7%14),-1,5+i%3*1.6,30,.35*((i%3)-1)])];
// 대표물이 보여야 하는 길 [부터, 까지, 대표물 s, d, 반폭, 낮은 높이, 높은 높이]
export const VIEWS=[[60,250,318,-34,20,5,20],[130,215,258,-20,6,3,6],[310,385,414,18,15,3,9],[1700,1775,1806,-28,9,3,11],[1985,2050,2064,26,9,3,11],[2110,2215,2238,-15,5,6,28],[1200,1290,1322,-60,30,1,8],[1210,1356,1436,54,21,1,16]];
// 설산 [모델, x, z, 앞 방향, 크기, 바닥 높이]
export const PEAKS=[
  ['peak-c',1170,-70,.4,1,4],['peak-a',1190,390,2.1,1,4],['peak-b',760,-360,1.2,1,4],['peak-a',330,-400,.3,.9,4],['peak-c',-90,-470,2.6,.85,4],['peak-b',-480,-300,.9,1,4],
  ['peak-c',-660,120,1.9,.95,4],['peak-a',-570,520,.2,.95,4],['peak-b',-210,860,1.4,1,4],['peak-c',330,1060,.7,1.1,0],['peak-a',760,930,2.9,1,0],['peak-b',1080,790,.6,.95,4],
  // 앞층: 숲 능선
  ['ridge-e',1190,110,1.1,1,0],['ridge-e',560,-350,2.4,1,0],['ridge-e',-20,-340,.4,.9,0],['ridge-e',-590,250,3.1,1,0],['ridge-e',60,880,1.8,1,0],['ridge-e',620,880,.2,.9,0],
];
