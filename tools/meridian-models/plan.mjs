// 메리디언 GP 구간 계획. 거리 s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽. 모든 수치는 제안이다.
//   출발 2900~400 · 첫 코너 축제 400~950 · 스타디움 950~1500 · 공원 1500~2150 · 팀 마을 2150~2900
// 팀 색: 게임 속 여덟 차 색에서 고른 값(청록·빨강·주황·노랑·파랑·보라·분홍·남색). 실제 팀과 무관하다.
export const TEAMS=[0x14a99a,0xd93a34,0xf08a2c,0xf0c53a,0x2f6fd8,0x8a58d0,0xdb5a9c,0x27427c];
export const BRIDGES=[2545,452];                            // 보행교
const L=3247.58,every=(from,n,step,f)=>Array.from({length:n},(_,i)=>f(from+i*step,i)),H={hard:true};
const START=-23.3,PIT=24.2;
export const FIXED=[
  ...BRIDGES.map((s,i)=>['footbridge',s,0,{bridge:true,turn:Math.PI/2,tint:i?1:4}]),
  // 출발 왼쪽: 2층 대형 관중석. 네댓 동씩 묶고 사이에 계단탑
  ...every(L-203,5,30,(s,i)=>['grand',s,START,{...H,tint:(i*3)%8}]),['stairs',L-64,START,{...H,tint:4}],
  ...every(L-45,4,30,(s,i)=>['grand',s,START,{...H,tint:(i*3+2)%8}]),['stairs',94,START,{...H,tint:1}],
  ...every(113,4,30,(s,i)=>['grand',s,START,{...H,tint:(i*3+5)%8}]),['stairs',222,START,{...H,tint:0}],
  ...every(241,4,30,(s,i)=>['grand',s,START,{...H,tint:(i*3+1)%8}]),['stairs',350,START,{...H,tint:5}],
  // 출발 오른쪽: 유리 피트 건물, 시상대, 관제탑, 대형 화면
  ...every(L-172,5,30,(s,i)=>['pit',s,PIT,{...H,tint:i}]),['podium',L-10,PIT+1,{...H,tint:3}],...every(15,4,30,(s,i)=>['pit',s,PIT,{...H,tint:(i+5)%8}]),
  ['tower',131,PIT+1,{...H,tint:4}],...every(158,3,30,(s,i)=>['pit',s,PIT,{...H,tint:(i+2)%8}]),['screena',250,29,{...H,tint:1}],
  ...every(L-138,4,31,(s,i)=>['pitwall',s,16.4,{tint:i,slide:2}]),...every(52,5,31,(s,i)=>['pitwall',s,16.4,{tint:(i+4)%8,slide:2}]),
  ['screenb',3038,31,{slide:20,tint:4}],
  // 첫 코너: 축제 광장(오른쪽)과 코너 정면 화면
  ['gate',330,28,{slide:12,tint:1}],['stage',392,44,{slide:10,tint:5}],['bigtop',300,46,{slide:14,tint:0}],['bigtop',505,50,{slide:14,tint:2}],['stage',572,40,{slide:16,tint:1}],
  ['screena',748,-34,{slide:24,tint:4}],['screenb',955,-32,{slide:20,tint:1}],['gate',520,-24,{slide:12,tint:4}],
  ...[[318,64,24,1],[372,82,38,3],[455,60,21,4],[528,84,33,5],[600,58,27,0],[640,96,44,6],[410,-74,30,2],[520,-62,22,1],[655,-78,34,3],[735,-86,26,5],[860,-88,36,0],[975,-80,25,4],[1100,96,40,2],[1640,-78,34,1],[1890,-90,28,3],[2050,86,32,5]].map(([s,lat,base,tint])=>['balloon',s,lat,{base,tint,on:true,turn:s%6}]),
  // 스타디움: 직선 끝 정면에 트로피, 진입로에 금색 띠
  ['ribbon',1385,-28,{slide:12,tint:1}],['screena',1180,34,{slide:24,tint:4}],
  // 공원: 호수와 분수, 언덕 관중
  ['lake',1628,-32,{slide:26}],['lake',1752,33,{slide:26}],['fountain',1555,30,{slide:26}],['fountain',1905,-34,{slide:30}],
  // 팀 마을: 헬기장, 중계차, 안테나
  ['heli',2640,-40,{slide:20,tint:1}],['heli',2215,40,{slide:26,tint:4}],['mast',2505,-34,{slide:16}],['mast',2180,-30,{slide:16}],['obvan',2492,-23,{slide:12}],['obvan',2470,-36,{slide:12}],['obvan',2196,-22,{slide:12}],['screena',2350,-34,{slide:22,tint:1}],['screenb',2820,-34,{slide:20,tint:3}],
];
// 시선 띠 뒤의 사선 줄(세계 좌표): 스타디움 안쪽 관중석은 T7 제동판 시선을 비켜 선다
export const LINES=[
  {name:'trophy',from:[803,622],to:[841,622],face:[817,480],w:38},           // 직선 끝 정면의 대표 상징물
  {name:'arena',from:[782,392],to:[668,574],face:[817,480],w:30},
];
// 코너 바깥을 감싸는 줄. row = 벽 바깥에서 앞면까지, w = 앞면 폭
export const CURVES=[
  {name:'arena',from:1432,to:1590,side:-1,row:4.6,w:30},
  {name:'arena',from:1246,to:1392,side:-1,row:4.6,w:30},{name:'arena',from:985,to:1060,side:-1,row:3.4,w:30},{name:'arena',from:985,to:1075,side:1,row:3.4,w:30},{name:'arena',from:1165,to:1245,side:1,row:3.4,w:30},
  {name:'bowl',from:545,to:742,side:-1,row:3.6,w:12},{name:'bowl',from:738,to:815,side:1,row:3.6,w:12},{name:'bowl',from:790,to:962,side:-1,row:3.6,w:12},{name:'bowl',from:1070,to:1165,side:-1,row:3.6,w:12},
  {name:'bowl',from:2775,to:3020,side:-1,row:3.6,w:12},{name:'bowl',from:2245,to:2330,side:-1,row:3.6,w:12},
  {name:'hill',from:1520,to:1690,side:-1,row:2.6,w:39},{name:'hill',from:1690,to:1810,side:1,row:2.6,w:39},{name:'hill',from:1830,to:1945,side:-1,row:2.6,w:39},{name:'hill',from:1965,to:2110,side:1,row:2.6,w:39},{name:'hill',from:2360,to:2460,side:1,row:2.6,w:39},
];
// 거리처럼 줄지어 세우는 것. row 는 벽 바깥에서 앞면까지, set 은 되풀이하는 순서(바로 앞과 같은 것은 건너뛴다)
export const STREETS=[
  // 축제 광장
  {from:285,to:640,side:1,row:3.4,set:['burger','kiosk','marquee','fans','icecream','marquee','drinks','fans']},{from:285,to:640,side:1,row:20,set:['marquee','fans','drinks','kiosk','burger','marquee','fans','icecream']},{from:285,to:640,side:1,row:40,set:['bigtop','marquee','fans','burger','oak']},
  {from:372,to:545,side:-1,row:3.4,set:['flags','marquee','fans','burger','kiosk','fans','drinks']},{from:372,to:545,side:-1,row:22,set:['bigtop','marquee','fans','marquee']},{from:560,to:960,side:-1,row:24,set:['marquee','fans','flags','marquee','burger','oak']},
  {from:640,to:960,side:1,row:3.4,set:['marquee','fans','kiosk','flags','hedge']},{from:760,to:980,side:1,row:24,set:['bigtop','marquee','fans','icecream','oak']},
  // 스타디움 둘레
  {from:960,to:1250,side:-1,row:3.4,set:['flags','hedge','fans']},{from:960,to:1250,side:1,row:3.4,set:['flags','fans','hedge']},{from:960,to:1250,side:-1,row:30,set:['marquee','goldtree','burger','oak']},{from:1000,to:1250,side:1,row:30,set:['bigtop','goldtree','marquee','oak']},
  {from:1392,to:1520,side:-1,row:3.4,set:['flags','fans','hedge','fans']},{from:1250,to:1420,side:-1,row:34,set:['goldtree','marquee','oak']},{from:1480,to:1600,side:1,row:3.4,set:['hedge','fans','goldtree','flags']},
  // 공원
  {from:1520,to:2150,side:-1,row:3.4,set:['tents','camper','oak','caravan','fans','poplar']},{from:1520,to:2150,side:1,row:3.4,set:['camper','tents','oakb','caravan','hedge','fans']},
  {from:1520,to:2150,side:-1,row:34,set:['oak','camper','pine','oakb','caravan','poplar']},{from:1600,to:2150,side:1,row:34,set:['oakb','tents','poplar','camper','oak','pine']},
  // 팀 마을
  {from:2110,to:2370,side:1,row:3.4,set:['hauler','paddocktent','flags','motorhome']},{from:2110,to:2250,side:-1,row:3.4,set:['paddocktent','hauler','flags']},{from:2330,to:2470,side:-1,row:3.4,set:['hauler','fans','paddocktent']},
  {from:2470,to:2760,side:1,row:3.4,set:['motorhome','hauler','paddocktent','motorhome','flags']},{from:2470,to:2790,side:1,row:24,set:['hauler','motorhome','hauler','paddocktent']},{from:2470,to:2770,side:1,row:46,set:['paddocktent','hauler','motorhome']},
  {from:2470,to:2780,side:-1,row:3.4,set:['paddocktent','obvan','motorhome','hauler','fans']},{from:2420,to:2790,side:-1,row:26,set:['hauler','motorhome','oak','hauler','bigtop']},{from:2110,to:2420,side:-1,row:28,set:['oak','hauler','bigtop','poplar']},{from:2110,to:2370,side:1,row:26,set:['motorhome','hauler','paddocktent','hauler']},
  // 출발 뒤쪽
  {from:2800,to:3040,side:1,row:3.4,set:['hedge','flags','goldtree','marquee']},{from:2900,to:3060,side:1,row:20,set:['oak','bigtop','goldtree']},{from:3000,to:360,side:-1,row:27,set:['oak','poplar','oakb']},
];
// 사이를 메우는 것. lat 은 벽 바깥에서부터의 거리. 작은 장식(trim)은 한꺼번에 끌 수 있다
const S=(name,from,to,count,models,lat,more={})=>({name,from,to,count,models,lat,...more});
export const SCATTER=[
  // 시선 때문에 높은 것을 둘 수 없는 코너 안쪽: 벽보다 낮은 무늬 정원
  S('안쪽 정원',1300,1530,26,['parterre'],[1.5,70],{scale:[.9,1.15],side:1}),S('안쪽 정원 2',1940,2090,12,['parterre'],[1.5,50],{scale:[.8,1.1],side:-1}),
  S('안쪽 정원 5',845,930,14,['parterre'],[1.2,45],{scale:[.5,.8],side:1}),S('안쪽 화단',845,930,10,['flowers','parasols'],[1.2,30],{side:1}),
  S('안쪽 정원 6',1715,1785,12,['parterre'],[1.2,45],{scale:[.5,.8],side:-1}),
  S('안쪽 정원 7',1840,1925,14,['parterre'],[1.2,45],{scale:[.5,.8],side:1}),S('안쪽 정원 8',2790,2995,26,['parterre'],[1.2,60],{scale:[.5,.9],side:1}),S('안쪽 정원 9',1615,1685,10,['parterre'],[1.2,45],{scale:[.5,.8],side:1}),S('안쪽 정원 10',2250,2330,10,['parterre'],[1.2,45],{scale:[.5,.8],side:1}),S('안쪽 정원 11',2370,2465,10,['parterre'],[1.2,45],{scale:[.5,.8],side:-1}),
  S('안쪽 정원 3',640,1140,22,['parterre'],[1.5,50],{scale:[.8,1.1]}),S('안쪽 정원 4',1560,3030,40,['parterre'],[1.5,50],{scale:[.8,1.1]}),
  S('조명탑',0,L-1,22,['floodlight'],[14,30],{turn:0,scale:[1,1],tints:[0]}),
  S('관중',285,1500,46,['fans'],[3,30],{turn:.3,scale:[1,1]}),S('관중 2',1500,2900,34,['fans'],[3,26],{turn:.3,scale:[1,1]}),
  S('야영',1500,2140,40,['camper','tents','caravan'],[4,46],{turn:.5,scale:[1,1]}),
  S('공원 나무',1500,2150,130,['oak','oakb','poplar','pine','goldtree'],[3.5,60],{scale:[.8,1.3],power:.9}),
  S('나무',380,1500,80,['oak','oakb','goldtree','poplar'],[6,60],{scale:[.75,1.15],power:.8}),S('나무 2',2150,3040,80,['oak','poplar','oakb'],[8,62],{scale:[.75,1.2],power:.8}),
  S('울타리 나무',20,L-1,46,['hedge'],[1.6,6],{turn:0,scale:[1,1]}),
  S('깃발',20,L-1,26,['flags'],[2,12],{turn:0,scale:[1,1]}),
  S('가로등',20,L-1,80,['lamp'],[2,7],{turn:0,scale:[1,1]}),S('화단',285,L-1,90,['flowers'],[2,20],{}),
  S('탁자',285,1500,44,['parasols'],[3,24],{}),S('탁자 2',2150,2900,30,['parasols'],[3,24],{}),
  S('행사 울타리',285,2900,60,['barrier'],[1.8,8],{turn:0,scale:[1,1]}),S('야영 도구',1500,2150,56,['camp'],[2.4,30],{}),S('카트',2150,2900,36,['carts'],[2.4,22],{}),
];
// 먼 배경: 도시 윤곽, 숲, 푸른 언덕, 산. [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['cityline',720,9,1.5,0],['woods',560,34,1.2,.5],['hills',900,20,1.35,0],['mountains',1240,15,1.45,.3]];
