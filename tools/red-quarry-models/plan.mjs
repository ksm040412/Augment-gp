// 레드 쿼리 구간 계획. 거리 s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽. 모든 수치는 제안이다.
//   본부 2500~230 · 채석 계단 230~800 · 분쇄 공장 800~1150 · 협곡 1150~1700 · 돌 아치 1700~2300 · 장비 전시장 2300~2500
export const TINTS=[0xffffff,0xfff0e2,0xf3e2dc,0xffe6cf,0xe9d9e6,0xddcadf];
export const ARCH=1748;                                      // 도로 위 자연 돌 아치. T4 제동판(1850~1950m)보다 앞의 직선
export const BRIDGES=[['conveyorbridge',858,19.4,27],['woodbridge',1530,19.6,32.4]];   // 도로 위를 지나는 것: [모델, 거리, 안쪽 기둥, 바깥 기둥]
const every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
export const FIXED=[
  // 본부: 관중석(왼쪽), 본부·사무동·정비소(오른쪽), 물탱크, 작업 차량 주차장
  ['stand',2605,-20.5,{hard:true}],['stand',2643,-20.5,{hard:true}],['stand',40,-20.5,{hard:true,slide:16}],
  ['pit',2700,24,{hard:true}],['pit',50,24,{slide:12}],['office',96,26,{slide:14}],['workshop',136,30,{slide:14}],['workshop',2640,30,{slide:14}],['office',2596,26,{slide:14}],
  ['watertower',114,-25,{slide:16}],['watertower',2566,30,{slide:16}],['watertower',20,42,{slide:16}],['gate',2538,-22,{slide:12}],['fuel',172,25,{slide:14}],['flagrow',2672,-19.5,{slide:8}],['flagrow',100,-19.5,{slide:8}],['flagrow',2752,24,{slide:8}],
  ...every(0,5,1,i=>[['pickupw','pickupo'][i%2],136+i*3.4,-24,{turn:1.45,slide:6}]),['hauler',176,-28,{turn:.35,slide:10}],['haulerempty',194,-26,{turn:.35,slide:10}],['tanker',196,24,{turn:.1,slide:12}],['camp',2578,-26,{slide:14}],['loader',160,-26,{turn:-.6,slide:10}],
  // 채석 계단: 첫 헤어핀 바깥(왼쪽)과 둘째 헤어핀 바깥(오른쪽)은 STREETS 의 채석 벽. 여기는 그 앞의 장비
  ['hauler',470,24,{turn:.4,slide:14}],['shovel',498,27,{turn:-.5,slide:16}],['loader',455,-22,{turn:.5,slide:12}],['scaffold',236,-22,{slide:10}],['blast',262,-19,{slide:6}],['blast',560,-19,{slide:8}],['blockpile',520,-21,{slide:10}],['blockpile',540,23,{slide:12}],['scaffold',636,24,{slide:14}],['blast',690,20,{slide:8}],['hauler',782,24,{turn:-.3,slide:14}],
  // 분쇄 공장
  ...every(908,1041,26.4,s=>['conveyor',s,46,{join:true}]),['crusher',1078,46,{slide:10}],['crusher',884,-30,{slide:14}],['silos',918,-27,{slide:16}],['conveyorup',952,-32,{slide:16}],['silos',914,24,{slide:8}],['heapa',938,28,{slide:6}],['screener',962,28,{slide:8}],['heapb',984,28,{slide:8}],['heapc',1008,31,{slide:8}],['crusher',990,-30,{slide:16}],['conveyorup',1034,-30,{slide:16}],['silos',1066,-28,{slide:16}],
  ['headframe',1104,-26,{slide:16}],['loader',1026,21,{turn:.5,slide:8}],['hauler',1046,22,{turn:.2,slide:10}],['hauler',834,-23,{turn:-.3,slide:12}],
  // 협곡
  ['lookout',1366,-19.6,{slide:10}],['windpump',1590,20,{slide:10}],['headframe',1655,26,{slide:16}],
  // 돌 아치와 강
  ['spireb',1808,30,{slide:14}],['lookout',1786,-24,{slide:10}],['spirea',1910,-24,{slide:12}],['spirea',2262,-24,{slide:12}],['spireb',2100,27,{slide:20}],['windpump',2262,22,{slide:12}],
  // 장비 전시장: 받침대 위에 나란히 세운 광산 트럭과 굴착기
  ...every(0,8,1,i=>['showpad',2306+i*21,-24.2,{hard:true,slide:14,step:21,show:['hauler','shovel','haulerempty','dozer','digger','hauler','drill','shovel','loader'][i]}]),
  ['flagrow',2316,20,{slide:8}],['flagrow',2470,20,{slide:8}],['stand',2392,23,{slide:14}],['camp',2440,24,{slide:14}],
];
// 거리처럼 줄지어 세우는 것. row = 벽 바깥에서 앞면까지, set = 되풀이하는 순서, tight = 서로 물리게 붙임
const CLIFF=['cliffa','cliffc','cliffb','cliffd'],BENCH=['bencha','benchc','benchb'];
export const STREETS=[
  {from:226,to:462,side:-1,row:5,set:BENCH,tight:3,top:true},{from:600,to:792,side:1,row:5,set:['benchc','bencha','benchb'],tight:3,top:true},
  {from:300,to:470,side:1,row:8,set:['benchd','rockc','blockpile'],tight:0},{from:470,to:606,side:-1,row:7,set:['benchd','rockc','heapa'],tight:0},{from:480,to:600,side:1,row:16,set:['benchb','benchd'],tight:2,top:true},{from:700,to:830,side:-1,row:9,set:['benchd','heapb','rockc'],tight:0},
  {from:1112,to:1520,side:-1,row:3.4,set:CLIFF,tight:6},{from:1540,to:1722,side:-1,row:3.6,set:CLIFF,tight:6},{from:1330,to:1520,side:1,row:3.8,set:['cliffb','cliffd','cliffa','cliffc'],tight:6},{from:1542,to:1726,side:1,row:3.8,set:['cliffc','cliffa','cliffd','cliffb'],tight:6},
  {from:1108,to:1330,side:1,row:9,set:['lowcliff','cliffb','spirea','cliffc'],tight:3},
  {from:1112,to:1720,side:-1,row:30,set:['mesaa','cliffd','mesab','cliffa'],tight:8,scale:1.25},
  {from:1770,to:2300,side:1,row:9,set:['lowcliff','cliffc','spirea','cliffb','rockc'],tight:2},{from:1774,to:1850,side:-1,row:8,set:['lowcliff','rockc'],tight:0},
  // 뒷줄: 구역을 감싸는 절벽
  {from:2500,to:226,side:-1,row:34,set:CLIFF,tight:5,scale:1.2},{from:2540,to:250,side:1,row:38,set:['cliffb','cliffa','lowcliff','cliffc'],tight:4},
  {from:226,to:470,side:-1,row:34,set:['mesaa','cliffd','cliffa'],tight:8,scale:1.3},{from:620,to:800,side:1,row:36,set:['mesab','cliffd','cliffa'],tight:6,scale:1.2},
  {from:800,to:1110,side:-1,row:40,set:CLIFF,tight:5,scale:1.1},{from:800,to:1110,side:1,row:56,set:['cliffa','cliffd','lowcliff','cliffc'],tight:5,scale:1.15},
  {from:1770,to:2300,side:1,row:36,set:['cliffd','mesab','cliffa','cliffb'],tight:6,scale:1.15},{from:2300,to:2500,side:-1,row:22,set:CLIFF,tight:5},{from:2300,to:2520,side:1,row:8,set:['rockc','lowcliff','heapa'],tight:0},{from:2300,to:2540,side:1,row:34,set:['cliffa','cliffb','cliffd'],tight:5,scale:1.15},
  {from:480,to:620,side:1,row:44,set:['cliffb','cliffa'],tight:5},
];
// 사이를 메우는 것. lat 은 벽 바깥에서부터의 거리. trim 모델은 나중에 한꺼번에 끌 수 있다
const S=(name,from,to,count,models,lat,more={})=>({name,from,to,count,models,lat,...more});
export const SCATTER=[
  S('선인장 1',1110,2300,54,['cactusa','cactusb','cactusc'],[2.2,22],{scale:[.8,1.25]}),S('선인장 2',2300,1110,34,['cactusa','cactusb','cactusc'],[3,34],{scale:[.75,1.15]}),
  S('덤불 1',1110,2310,240,['busha','bushb','agavea','busha'],[1.3,20],{scale:[.8,1.5],tints:[0,1]}),S('덤불 2',2310,1110,170,['busha','agavea','bushb'],[1.6,26],{scale:[.7,1.3],tints:[0,1]}),
  S('부채 선인장',1100,2320,34,['pear'],[1.4,12],{scale:[.8,1.3]}),S('향나무',1150,2540,40,['juniper'],[3,26],{scale:[.8,1.35]}),
  S('바위 1',1100,2310,70,['rocka','rockb','rockc'],[1.8,18],{scale:[.5,1.1],tints:[0,1,3]}),S('바위 2',2310,1100,80,['rocka','rockb'],[2,24],{scale:[.5,1.05],tints:[0,1,3]}),
  S('흙더미',240,1110,24,['heapa','heapb','blockpile'],[4,22],{scale:[.5,.9]}),
  S('장비',240,1130,22,['digger','loader','dozer','tanker','digger','drill'],[4,20],{turn:.6,scale:[1,1]}),S('차량',2500,1130,34,['pickupw','pickupo','pickupw','tanker','lightmast'],[3.5,18],{turn:.3,scale:[1,1]}),
  S('타이어',2520,1130,14,['tyres','fuel','camp'],[4,20],{turn:.15,scale:[1,1]}),S('표지',235,800,10,['blast','lightmast'],[1.8,7],{turn:0,scale:[1,1]}),
  S('작업자',2310,1150,64,['crew'],[2.2,12],{turn:.5,scale:[1,1]}),S('고깔',2310,1150,30,['cones'],[1.4,5],{turn:.05,scale:[1,1]}),
  S('상자',2310,1150,70,['cratesq','drumsq'],[2,14],{tints:[0,1]}),S('전봇대',2510,1150,34,['pole'],[2.4,4.4],{turn:0,scale:[1,1]}),
  S('자갈',0,2752,330,['pebbles'],[.9,16],{scale:[.7,1.8],tiny:true,tints:[0,1,3]}),S('마른 풀',0,2752,900,['strawa','strawb'],[.9,26],{tints:[0,1,3],power:1.5,scale:[.7,1.5],tiny:true}),
];
// 먼 배경: 보랏빛 분홍 산줄기. [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['rangea',860,15,1.2,0],['rangeb',650,14,.85,.5]];
// 따로 선 바위산과 강가 절벽: [모델, x, z, 방향, 크기, 색]
export const OPEN=[1950,2130,-1,1.7];                          // 강이 보이는 창: [부터, 까지, 옆, 이보다 높은 것은 두지 않음]
export const LONE=[
  // 강 건너(아치 구간에서 정면으로 보이는 곳)
  ['mesab',-590,160,.5,1.25,1],['mesaa',-690,360,2.2,1.1,2],['mesac',-560,372,2.6,.95,0],['mesab',-760,300,2.4,1.5,4],['mesac',-810,70,.4,1.3,4],['cliffa',-500,408,2.3,1.1,0],['cliffd',-530,180,.5,1.1,0],['mesaa',-480,470,2.5,1.15,1],['mesab',-400,545,2.8,1.2,1],['mesac',-300,610,2.9,1.15,2],['mesaa',-170,630,3.1,1.2,1],['mesab',-60,660,3.1,1.1,2],['mesaa',60,690,3.1,1.25,2],
  ['mesaa',-480,140,1.3,1,1],['mesac',-440,20,1.2,1.1,2],['mesab',-400,-90,.9,1.2,1],
  // 바깥 둘레
  ['mesaa',-230,-150,.3,1.2,1],['mesab',-90,-175,.1,1.1,2],['mesac',60,-190,0,1.2,1],['mesab',210,-170,-.1,1.25,2],['mesaa',360,-150,-.4,1.2,1],['mesac',500,-70,-.8,1.3,2],['mesab',520,90,-1.3,1.2,1],['mesaa',620,220,-1.5,1.3,2],['mesac',660,370,-1.7,1.2,1],['mesab',620,500,-2.2,1.2,2],['mesaa',500,630,-2.6,1.2,1],['mesac',360,680,3,1.2,2],
  ['mesac',-640,-60,1,1.5,4],['mesaa',-480,-300,.6,1.6,4],['mesab',-160,-380,.2,1.6,4],['mesac',200,-400,0,1.6,4],['mesaa',560,-300,-.6,1.6,4],['mesab',800,-60,-1.2,1.6,4],['mesac',860,300,-1.6,1.6,4],['mesaa',780,680,-2.3,1.6,4],['mesac',420,880,3,1.6,4],['mesaa',-80,890,3.1,1.6,4],['mesab',-420,800,2.6,1.6,4],
];
