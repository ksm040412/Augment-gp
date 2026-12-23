// 코퍼 웍스 구간 계획. 거리 s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽. 모든 수치는 제안이다.
//   출발 2620~300 · 저장 300~760 · 배관 760~1390 · 제련 1390~1925 · 화물 1925~2390 · 굴뚝 2390~2620
export const TINTS=[0xffffff,0xf2ece2,0xe4e9ec,0xf6e2d2,0xdfe6dc,0xe9d9cc];
export const WIND=.35;                                      // 연기가 흐르는 방향(라디안, 세계 좌표)
export const BRIDGES=[1231,888];                            // 배관 다리. 앞이 대표 상징물
const every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
// 배관 선반·철로처럼 이어지는 것은 직선에서만 12m 간격으로 놓는다
export const FIXED=[
  // 배관 다리
  ...BRIDGES.map(s=>['pipebridge',s,0,{bridge:true}]),
  // 출발: 피트 세 동(왼쪽), 관중석 넷(오른쪽), 시계탑, 연기 나는 벽돌 굴뚝
  ['pit',2829-64,-24,{hard:true}],['pit',2829-18,-24,{hard:true}],['pit',28,-24,{hard:true}],
  ['stand',2829-78,20.5,{hard:true}],['stand',2829-40,20.5,{hard:true}],['stand',2829-2,20.5,{hard:true}],['stand',36+4,20.5,{hard:true}],
  ['clock',72,25,{slide:12}],['chimneyb',96,-46,{slide:14,smoke:1}],['chimneyb',2700,46,{slide:14,smoke:.9}],
  ['hall',2829-40,-52,{slide:16}],['hall',14,-54,{slide:16}],['mill',2829-20,48,{slide:16}],
  // 저장: 첫 코너 바깥에서 정면으로 보이는 사일로와 대형 탱크
  ['silos',322,25,{slide:14}],['bigtank',384,-31,{slide:16}],['silos',478,-31,{slide:26}],['bigtank',520,-33,{slide:26}],['silos',556,-28,{slide:26}],
  ['bigtank',372,33,{slide:20}],['bullets',420,24,{slide:20}],['silos',612,27,{slide:26}],['bigtank',705,30,{slide:30}],
  // 배관: 높은 선반(오른쪽)과 굵은 낮은 관(왼쪽), 증류탑
  ...every(1250,1274,12,s=>['rack',s,21.5,{join:true}]),['rackend',1286,21.5,{join:true}],
  ...every(1250,1286,12,s=>['lowpipe',s,-19,{join:true}]),['lowend',1298,-19,{join:true}],
  ['column',800,-27,{slide:18}],['column',862,-28,{slide:16}],['column',1060,-30,{slide:24}],['column',1180,-30,{slide:14}],['pumps',1330,-24,{slide:14}],['silos',1100,-34,{slide:24}],
  // 제련: 긴 직선 끝에서 보이는 용광로, 코일 더미
  ['furnace',1402,-44,{slide:36,turn:-.5}],['smelter',1662,-29,{slide:14}],['furnace',1770,-42,{slide:14}],['casthouse',1716,24,{slide:12}],['smelter',1830,32,{slide:14}],
  ['coilrow',1652,20,{slide:10}],['coilrow',1700,-19.5,{slide:8}],['coilrow',1792,20,{slide:10}],['coils',1505,24,{slide:20}],['ingots',1876,-20,{slide:12}],['coilrow',1846,-19.5,{slide:10}],['slag',1480,-26,{slide:20}],['chimneyb',1610,38,{slide:20,smoke:.8}],
  // 화물: 철로와 열차, 문형 크레인, 컨테이너
  ...every(2150,2234,12,s=>['track',s,21.5,{join:true}]),...every(2150,2270,12,s=>['track',s,27.2,{join:true}]),
  ...['loco','boxred','tankcar','flatcar','boxgreen','tankcar','boxred'].map((n,i)=>[n,2152+i*12.2,21.5,{on:true,base:.42}]),
  ...['tankcar','flatcar','boxgreen','boxred'].map((n,i)=>[n,2196+i*12.2,27.2,{on:true,base:.42}]),
  ['gantry',2206,43,{slide:14}],['stacka',2262,40,{slide:12}],['stackb',2160,40,{slide:14}],['gantry',2322,-34,{slide:16}],['stackb',2352,-24,{slide:20}],['tower',1962,-36,{slide:22}],['stacka',1985,-28,{slide:24}],['stackc',2075,26,{slide:18}],['freight',2226,-40,{slide:12}],['stacka',2330,-30,{slide:24}],
  // 굴뚝: 마지막 코너 바깥과 직선 입구
  ['chimney',2430,-46,{slide:26,smoke:1.25}],['chimney',2462,-52,{slide:26,smoke:1.05}],['chimney',2536,38,{slide:20,smoke:1.2}],['chimney',2572,-44,{slide:18,smoke:1.1}],['cooling',2392,-84,{slide:40}],
];
// 거리처럼 줄지어 세우는 큰 건물. row 는 벽 바깥에서 앞면까지의 거리, set 은 되풀이하는 순서(바로 앞과 같은 것은 건너뛴다)
export const STREETS=[
  {from:92,to:300,side:-1,row:7,set:['sawtooth','boiler','hall','mill','booth']},{from:92,to:300,side:1,row:7,set:['mill','hall','tree','boiler','sawtooth']},
  {from:92,to:460,side:-1,row:38,set:['mill','hall','drums','sawtooth']},{from:80,to:460,side:1,row:38,set:['hall','silos','mill','sawtooth','bigtank']},
  {from:300,to:760,side:-1,row:7,set:['drums','substation','boiler','bullets','pumps','bigtank']},{from:300,to:760,side:1,row:7,set:['bullets','boiler','drums','mill','substation']},
  {from:470,to:760,side:-1,row:36,set:['bigtank','mill','silos','hall']},{from:560,to:760,side:1,row:34,set:['hall','bigtank','silos']},
  {from:760,to:1390,side:-1,row:8,set:['pumps','boiler','column','sawtooth','drums','substation']},{from:760,to:1390,side:1,row:13,set:['drums','boiler','column','bullets','hall','pumps']},
  {from:760,to:1390,side:-1,row:34,set:['hall','silos','mill','bigtank','sawtooth']},{from:900,to:1390,side:1,row:36,set:['mill','silos','hall','bigtank']},
  {from:1390,to:1925,side:-1,row:7,set:['coils','boiler','ingots','mill','slag','substation']},{from:1390,to:1925,side:1,row:7,set:['ingots','boiler','coils','sawtooth','slag','pumps']},
  {from:1400,to:1925,side:-1,row:34,set:['smelter','hall','silos','mill']},{from:1500,to:1925,side:1,row:36,set:['hall','smelter','mill','drums']},
  {from:1925,to:2390,side:-1,row:8,set:['stackc','pipepile','freight','stackb','substation']},{from:1925,to:2390,side:1,row:7,set:['stackb','freight','pipepile','stacka','booth']},
  {from:1925,to:2390,side:-1,row:36,set:['sawtooth','stacka','mill','hall']},{from:2120,to:2390,side:1,row:38,set:['sawtooth','hall','mill']},
  {from:2390,to:2690,side:-1,row:7,set:['boiler','mill','pipepile','hall','booth']},{from:2390,to:2700,side:1,row:7,set:['boiler','sawtooth','drums','hall','mill']},
  // 셋째 줄: 옛 상자 건물 대신 멀리서 보이는 지붕선. 대부분 먼 모델로만 그려진다
  {from:60,to:800,side:-1,row:66,set:['mill','sawtooth','silos','hall']},{from:900,to:1390,side:-1,row:66,set:['sawtooth','bigtank','mill','hall']},{from:1390,to:1930,side:-1,row:66,set:['mill','smelter','hall','silos']},{from:1930,to:2820,side:-1,row:70,set:['hall','mill','sawtooth','silos']},{from:560,to:1330,side:1,row:66,set:['mill','hall','silos']},{from:1560,to:1900,side:1,row:68,set:['sawtooth','mill']},
  {from:2390,to:2740,side:-1,row:36,set:['hall','mill','sawtooth']},{from:2420,to:2740,side:1,row:36,set:['mill','hall','silos']},
];
// 사이를 메우는 작은 것. lat 은 벽 바깥에서부터의 거리. trim 모델은 나중에 한꺼번에 끌 수 있다
const S=(name,from,to,count,models,lat,more={})=>({name,from,to,count,models,lat,...more});
export const SCATTER=[
  S('담장',95,2740,70,['yardwall'],[4.5,9],{turn:0,scale:[1,1]}),
  S('나무',60,2790,110,['tree'],[4,46],{scale:[.7,1.25],tints:[0,1,4]}),
  S('차량',80,2780,30,['truck'],[4,24],{turn:.25,scale:[1,1]}),
  S('강관',300,2600,26,['pipepile'],[3.5,22],{turn:.12,scale:[.8,1]}),
  S('자갈',300,2600,34,['gravel','slag'],[3.5,26],{scale:[.6,1]}),
  S('코일',1395,1925,16,['ingots','coilrow'],[3.5,14],{turn:.1,scale:[1,1]}),
  S('관중',60,440,8,['crowd'],[3,24],{turn:0,scale:[1,1]}),S('관중 2',2520,2760,5,['crowd'],[3,24],{turn:0,scale:[1,1]}),
  S('드럼통',60,2790,120,['barrels','barrels','crates'],[2.2,14],{tints:[0,1,2]}),
  S('팔레트',60,2790,90,['pallets','crates'],[2.2,16],{tints:[0,1]}),
  S('말뚝',60,2790,60,['bollards'],[1.8,5],{turn:0,scale:[1,1]}),
  S('작업자',60,2790,70,['crew','crew','forklift'],[2.6,13],{turn:.5,scale:[1,1]}),
  S('가로등',30,2800,64,['lamp'],[2.2,4],{turn:0,scale:[1,1]}),
  S('마른 풀',0,2828,620,['weeda','weedb'],[1.1,30],{tints:[0,1,4],power:1.6,scale:[.7,1.4],tiny:true}),
];
// 먼 배경: 지평선 공장 줄과 언덕. [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['skyline',690,30,1.15,0],['skyline',560,22,.9,.5],['hills',1010,19,1.35,0]];
