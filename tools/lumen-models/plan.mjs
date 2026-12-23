// 루멘 시티 구간 계획. 거리 s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽, row·lat 은 벽 바깥에서부터의 거리. 모든 수치는 제안이다.
//   번화가 2800~400 · 시장 400~900 · 강변 900~1500 · 벚꽃 공원 1500~2000 · 교통 2000~2800
export const TINTS=[0xffffff,0xeef0ff,0xf6e6e2,0xe2ecf2,0xf2e6f6,0xe9efe2];
const every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
export const TOWER=[118,292];                               // 대표 상징물. 강변 직선 정면에서 조금 왼쪽
// [모델, s, 벽에서부터 옆 거리(부호 = 쪽), 옵션]. slide = 자리가 막혔을 때 밀어 볼 거리
export const FIXED=[
  // 번화가: 피트(왼쪽)와 관중석(오른쪽), 대형 화면, 시계탑
  ['pit',2960,-13,{slide:6}],['pit',2992,-13,{slide:6}],['pit',3040,-13,{slide:8}],['stand',2968,8,{slide:8}],['stand',3000,8,{slide:8}],['stand',36,8,{slide:8}],['stand',68,8,{slide:8}],
  ['bigscreen',118,-16,{slide:14}],['clocktower',96,12,{slide:12}],['bigscreen',318,18,{slide:16}],
  // 시장: 입구 문과 줄 조명 거리
  ['marketgate',420,-17,{slide:12}],
  ...every(438,558,12.6,s=>['string',s,-13.5,{join:true,over:true}]),...every(432,510,12.6,s=>['string',s,13.5,{join:true,over:true}]),
  ...every(770,800,12.6,s=>['string',s,-15,{over:true,slide:6}]),
  // 강변: 나무 산책로, 매표소, 가로등
  ...[966.4,1014.8,1075,1160,1208,1390.2,1438.6,1475].flatMap(s=>[['cherrya',s-2.6,-4.3,{turn:1,slide:3,scale:.8}],['cherryc',s+2.8,-4.3,{turn:2,scale:.8,slide:3}]]),
  ...every(918,1230,12.1,s=>['quayseat',s,-6.2,{join:true}]),...every(1366,1500,12.1,s=>['quayseat',s,-6.2,{join:true}]),
  ...every(912,1236,24.2,s=>['riverlamp',s,-3.1,{turn:3.1416,join:true}]),...every(1372,1500,24.2,s=>['riverlamp',s,-3.1,{turn:3.1416,join:true}]),
  // 벚꽃 공원: 연못, 정자, 찻집
  ['pond',1622,-19,{slide:14}],['pavilion',1652,-15,{slide:16}],['teahouse',1830,-17,{slide:18}],['pavilion',1892,-13,{slide:14}],
  ['teahouse',1600,24,{slide:24,turn:.3}],['pond',1812,22,{slide:20}],['pavilion',1846,20,{slide:18}],
  // 교통: 지하철 입구, 주차 건물, 정류장
  ['subway',2030,-7,{slide:8}],['subway',2136,7,{slide:8}],['subway',2420,8,{slide:12}],
  ['parking',2080,17,{slide:14}],['parking',2610,-19,{slide:24}],['busstop',2064,5,{slide:5}],['busstop',2500,6,{slide:10}],
];
// 강 위: [모델, x, z, 강 폭에서의 위치 0~1(물 높이), 방향, 크기, 구역 0 동쪽 | 1 북쪽]
export const AFLOAT=[
  ['bridge',446,301.5,.36,0,1,0],['bridge',306,560,.36,Math.PI/2,1.36,1],
  ['ferry',560,262,.3,-Math.PI/2,1,0],['ferry',312,436,.45,2.85,1,1],['ferry',700,318,.6,Math.PI/2,1.1,0],
  ['rowboat',500,246,.12,-1.3,1,0],['rowboat',384,252,.16,1.9,1,0],['rowboat',354,268,.3,.6,1,0],['rowboat',272,404,.16,3.0,1,1],['rowboat',266,470,.2,2.6,1,1],['rowboat',620,252,.15,-1.7,1,0],
];
// 고가 철도: 세계 좌표의 곧은 선 (x 가 줄어드는 쪽이 진행 방향)
export const RAIL={z:501,from:72,to:-660,step:12,station:-338,trains:[[-196,4],[-452,3]],branch:{from:2372,to:2420,back:300,ahead:150,train:-46}};
// 거리처럼 줄지어 세우는 큰 건물. set 은 되풀이하는 순서(바로 앞과 같은 것은 건너뛴다)
const LOW=['blocka','blockd','blockc','blockb','blocke','blockf'],HIGH=['towera','towerb','towerc','towerd','towere'];
export const STREETS=[
  {from:2806,to:404,side:-1,row:7,set:['towera','blockd','towerc','blocka','towerb','blocke']},{from:2830,to:404,side:1,row:7,set:['blockb','towerd','blockc','towere','blocka','towerb','blockd']},
  {from:2806,to:404,side:-1,row:36,set:HIGH},{from:2850,to:404,side:1,row:36,set:['towerd','towerb','towera','towere','towerc']},
  {from:404,to:890,side:-1,row:20,set:LOW},{from:404,to:560,side:1,row:20,set:['blockb','blockf','blocka','blockc','blockd']},{from:560,to:890,side:1,row:9,set:['blockf','blocka','blockb','blockc','blockd']},
  {from:404,to:890,side:-1,row:42,set:['towere','blockd','towerb','blocke','towera']},{from:404,to:890,side:1,row:42,set:['blockd','towerc','blockb','towerd']},
  {from:890,to:1500,side:1,row:7,set:['blockc','towere','blockb','blocke','towerc','blockd']},{from:890,to:1500,side:1,row:36,set:['towerd','towera','blockd','towerb','towere']},
  {from:1500,to:1990,side:1,row:42,set:['blocke','towerb','blockc','towere','blockd']},{from:1545,to:1700,side:-1,row:46,set:['blockc','blocke','blockb']},{from:1700,to:1980,side:-1,row:60,set:['towerd','blockd','towera','blocke']},
  {from:1990,to:2806,side:-1,row:7,set:['blocke','towerc','blockd','towera','blockc']},{from:1990,to:2806,side:1,row:7,set:['towerb','blocke','towere','blockc','towerd','blockb']},
  {from:1990,to:2806,side:-1,row:54,set:['towera','towerd','towerb','towerc']},{from:1990,to:2806,side:1,row:37,set:['towerd','towerc','blockd','towera']},
];
// 사이를 메우는 작은 것. lat 은 벽 바깥에서부터의 거리. trim 모델은 한꺼번에 끌 수 있다
const S=(name,from,to,count,models,lat,more={})=>({name,from,to,count,models,lat,...more});
export const SCATTER=[
  S('노점',404,612,30,['stalla','stallb','stallc','stalld'],[6,9],{turn:.05,scale:[1,1],tints:[0]}),S('노점 2',700,900,26,['stalld','stalla','stallb','stallc'],[6,14],{turn:.2,scale:[1,1],tints:[0]}),
  S('먹자골목',410,890,24,['foodyard'],[6.5,18],{turn:.4,scale:[1,1]}),S('스쿠터',404,890,24,['scooters'],[2.2,12],{turn:.15,scale:[1,1]}),
  S('벚나무',1496,2004,190,['cherrya','cherryb','cherryc'],[2.6,34],{scale:[.95,1.5],power:1.25}),S('강변 벚나무',905,1500,26,['cherrya','cherryc'],[2.5,6],{scale:[.9,1.2],side:1}),S('거리 벚나무',2380,2790,18,['cherryb','cherryc'],[3,20],{scale:[.9,1.2]}),
  S('등불',1500,2000,70,['stonelamp'],[2.4,18],{scale:[1,1.15],tints:[0]}),S('화단',1500,2000,34,['flowers'],[2.2,14],{turn:.2,scale:[1,1],tints:[0]}),S('화단 2',560,2790,30,['flowers'],[2.2,10],{turn:.1,scale:[1,1],tints:[0]}),
  S('가로수',2806,2790,150,['tree'],[2.6,40],{scale:[.7,1.2],tints:[0,3,5]}),S('안쪽 나무',600,2790,120,['tree'],[24,62],{scale:[1,1.6],tints:[0,3,5]}),
  S('세운 차',2806,1480,56,['carsa','carsb'],[2.4,14],{turn:.06,scale:[1,1],tints:[0]}),S('세운 차 2',2010,2790,34,['carsa','carsb'],[2.4,16],{turn:.06,scale:[1,1],tints:[0]}),S('뒷길 차',2806,2790,60,['carsa','carsb'],[27.5,30],{turn:0,scale:[1,1],tints:[0]}),
  S('사람',2806,2790,150,['walkersa','walkersb','walkersc'],[1.7,7],{turn:.5,scale:[1,1],tints:[0]}),S('시장 사람',404,890,60,['walkersa','walkersb','walkersc'],[2,16],{turn:3.1,scale:[1,1],tints:[0]}),
  S('자판기',2806,2790,34,['vending'],[4,12],{turn:.1,scale:[1,1],tints:[0]}),S('화분',2806,2790,130,['planter'],[1.6,6],{turn:.1,scale:[1,1],tints:[0]}),
  S('의자',1500,2000,40,['parkbench'],[2.4,14],{turn:.6,scale:[1,1],tints:[0]}),S('꽃잎',1496,2004,150,['petals'],[1.2,16],{scale:[.9,1.6],tints:[0],tiny:true}),
  S('번화가 등',2806,404,36,['lampgold'],[2.6,5],{turn:0,scale:[1,1],tints:[0]}),S('시장 등',404,890,20,['lampwarm'],[6.6,9],{turn:0,scale:[1,1],tints:[0]}),
  S('강변 등',900,1500,16,['lampgold'],[2.6,5],{turn:0,scale:[1,1],tints:[0],side:1}),S('공원 등',1500,2000,30,['lamprose'],[2.6,9],{turn:0,scale:[1,1],tints:[0]}),S('교통 등',2000,2806,40,['lamplilac'],[2.6,6],{turn:0,scale:[1,1],tints:[0]}),
];
// 먼 배경: 강 건너 빌딩 줄과 지평선 도시. [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['skylinea',640,15,1.1,0],['skylineb',820,16,1.55,.5]];
// 노란·청록 불빛이 낮게 달린 모델: 제동 예고·출구 표시 30m 안에서는 벽에서 7m 넘게 떨어진다
export const HOT=/^(stall.|marketgate|string|foodyard|lampwarm|lampgold|riverlamp|quayseat)$/;
// 땅에 번지는 불빛: 모델 → [색, 반지름, 세기]
export const POOL={lampgold:[0xffd99a,9,1],lampwarm:[0xffb06a,9,1],lamprose:[0xff9cc8,9,1],lamplilac:[0xc0a4ff,9,1],stonelamp:[0xffa6cc,6,.8],stalla:[0xffb060,8,.9],stallb:[0xffa050,8,.9],stallc:[0xffb868,8,.9],stalld:[0xffb050,8,.9],
  riverlamp:[0x9ff0f2,9,.9],string:[0xffb870,9,.7],subway:[0xb79aff,9,.9],busstop:[0xcfd4ff,7,.7],teahouse:[0xffb67a,14,.8],pavilion:[0xffc98a,10,.8],station:[0xb9a6ff,20,.7],vending:[0xc7ccff,4,.6],
  blocka:[0xffbe7c,15,.55],blockb:[0xffc88c,14,.55],blockc:[0xffbe80,16,.55],blockd:[0xffb0a8,14,.55],blocke:[0xc9b4ff,15,.55],blockf:[0xffb46c,14,.55],towera:[0xcbb0ff,17,.55],towerb:[0xff9fd0,16,.55],towerc:[0xffd08a,18,.55],towerd:[0xcab6ff,16,.55],towere:[0xffd2a0,17,.55],bigscreen:[0xb48cff,18,.8],pit:[0xdfe6ff,16,.6],stand:[0xb79aff,14,.5]};
