// 리지 파크 구간 계획. 거리 s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽. 모든 수치는 제안이다.
//   출발 2560~220 · 숲 220~770 · 암벽 770~1200 · 전망 1200~1660 · 낙엽송 숲 1660~2130 · 산장 마을 2130~2560
export const TINTS=[0xffffff,0xe6f2d8,0xfff2d6,0xd2e6dc,0xf3e0cf,0xd9dfe6];
export const PLAN={noRail:[[2620,125]]};
const W=['pine-a','pine-b','pine-d','pine-a','pine-c'],T=[0,1,3,0];
export const FIXED=[
  // 출발: 산장풍 피트 세 동(왼쪽), 목조 관중석 셋(오른쪽), 깃발
  ['pit',2742-58,-22.6,{free:true,base:-.4}],['pit',2742-13,-22.6,{free:true,base:-.4}],['pit',32,-22.6,{free:true,base:-.4}],
  ['stand',2742-55,20.6,{free:true,base:-.4}],['stand',2742-15,20.6,{free:true,base:-.4}],['stand',25,20.6,{free:true,base:-.4}],
  ['flags',70,-19,{slide:6}],['flags',92,-19,{slide:6}],['flags',62,20,{slide:6}],['flags',86,20,{slide:6}],['flags',2612,-20,{slide:8}],['flags',2630,21,{slide:8}],
  ['cabin',118,31,{turn:.3,slide:12}],['cabin',150,-29,{turn:-.25,slide:12}],
  // 숲: 오두막과 통나무 더미
  ['cabin',455,-27,{turn:.35,slide:14}],['logs',474,-24,{turn:.2,slide:10}],['sign',300,-19,{slide:8}],['logs',640,23,{turn:-.3,slide:12}],['cabin',668,29,{turn:-.4,slide:14}],
  // 암벽: 바깥쪽 절벽 줄, 낙석 방지망, 바위 봉우리
  ...[782,798,814,830,846,862,878,894,910,1002,1018,1034,1050,1066,1082,1098,1114,1130,1146].map((s,i)=>[i%3===1?'cliff-b':'cliff-a',s,-26,{turn:i%2?.12:-.1,slide:16,sink:.6,near:.42,scale:1+.12*(i%4)}]),
  ...[800,810.5,821,831.5,1020,1030.5,1041,1051.5,1062].map(s=>['net',s,-16.6,{near:.1,slide:4}]),
  ['spire',955,-34,{slide:22,scale:1.15}],['spire',1172,-30,{slide:18,scale:.9,turn:.6}],['rock-b',905,30,{slide:14}],['rock-b',1090,28,{slide:14,turn:2}],
  // 전망: 나무를 비운 자리에 전망대와 관중
  ['deck',1452,28,{slide:14}],['crowd',1422,26,{slide:8}],['crowd',1484,26,{slide:10}],['crowd',1290,-25,{slide:8}],['flags',1330,-22,{slide:8}],['sign',1236,-20,{slide:8}],
  // 낙엽송 숲
  ['logs',1756,-24,{turn:.25,slide:12}],['cabin',1880,-28,{turn:.3,slide:16}],['rock-a',1990,24,{slide:10}],['sign',2010,-20,{slide:8}],
  // 산장 마을과 케이블카
  ['station',2352,52,{free:true}],
  ['lodge',2420,34,{slide:16,turn:-.2}],['cabin',2385,38,{slide:12,turn:.2}],['lodge',2250,-34,{slide:22,scale:.85,turn:.15}],['cabin',2215,-28,{slide:16,turn:-.2}],['cabin',2290,-29,{slide:16,turn:.3}],['chairs',2404,24,{slide:8}],
  ['cabin',2495,28,{slide:12}],['cabin',2450,-27,{slide:14,turn:.25}],['lodge',2505,-36,{slide:20,scale:.75,turn:-.2}],['chairs',2478,-23,{slide:8}],['logs',2540,-24,{slide:10}],['flags',2445,-22,{slide:10}],['crowd',2478,26,{slide:10}],
];
export const SCATTER=[
  {name:'숲 앞줄',from:225,to:770,side:0,count:150,models:W,lat:[2,13],scale:[.55,1.0],tints:T,power:1.1},
  {name:'숲 뒷줄',from:215,to:775,side:0,count:190,models:['pine-a','pine-d','pine-b'],lat:[12,48],scale:[.8,1.3],tints:T},
  {name:'숲 덤불',from:225,to:770,side:0,count:110,models:['bush-a','bush-b'],lat:[1.2,7],scale:[.6,1.15],tints:T,power:1},
  {name:'숲 바위',from:240,to:760,side:0,count:16,models:['rock-a'],lat:[2,16],scale:[.5,1],tints:[0,3]},
  {name:'암벽 바위',from:775,to:1200,side:0,count:46,models:['rock-a','rock-b','rock-a'],lat:[1.5,15],scale:[.45,1.05],tints:[0,4,5],power:1.2},
  {name:'암벽 나무',from:775,to:1200,side:0,count:75,models:['pine-c','pine-b','pine-d'],lat:[6,46],scale:[.5,1.05],tints:T},
  {name:'암벽 덤불',from:775,to:1200,side:0,count:36,models:['bush-a','bush-b'],lat:[1.2,8],scale:[.5,.9],tints:[1,2]},
  {name:'전망 어린나무',from:1205,to:1655,side:0,count:40,models:['pine-c','bush-a','bush-b'],lat:[2,30],scale:[.45,.85],tints:[1,2,0]},
  {name:'전망 바위',from:1205,to:1655,side:0,count:26,models:['rock-a'],lat:[1.5,18],scale:[.35,.8],tints:[0,2]},
  {name:'전망 뒤 나무',from:1540,to:1660,side:0,count:36,models:W,lat:[8,45],scale:[.7,1.1],tints:T},
  {name:'낙엽송',from:1660,to:2130,side:0,count:170,models:['larch','larch','pine-b','larch','pine-c'],lat:[2.5,42],scale:[.6,1.15],tints:[0,2,4,0],power:1.6},
  {name:'낙엽송 덤불',from:1660,to:2130,side:0,count:70,models:['bush-a','bush-b'],lat:[1.2,8],scale:[.55,1.05],tints:[2,1,4],power:1},
  {name:'낙엽송 바위',from:1660,to:2130,side:0,count:18,models:['rock-a','rock-b'],lat:[2,18],scale:[.4,.8]},
  {name:'마을 앞줄',from:2360,to:2570,side:0,count:44,models:W,lat:[2,12],scale:[.5,.95],tints:T,power:1},
  {name:'마을 나무',from:2130,to:2570,side:0,count:120,models:W,lat:[4,46],scale:[.6,1.1],tints:T,power:1.2},
  {name:'마을 덤불',from:2130,to:2570,side:0,count:56,models:['bush-a','bush-b'],lat:[1.2,8],scale:[.55,1]},
  {name:'출발 나무',from:2570,to:225,side:0,count:90,models:W,lat:[16,50],scale:[.7,1.15],tints:T,power:1},
  {name:'출발 덤불',from:55,to:225,side:0,count:26,models:['bush-a','bush-b'],lat:[1.2,7],scale:[.55,.95]},
  // 도로 옆 풀밭의 벽 쪽 끝에 핀 들꽃: 높이 0.35m 이하의 그림이라 판정·주행과 관계없다
  {name:'들꽃',from:0,to:2741,side:0,count:560,models:['flower-y','flower-w','flower-p','flower-y'],lat:[-3.2,-1.45],scale:[.8,1.15],base:.0,sink:0,free:true,power:.8},
];

// Added after the original placements so the established forest/mountain lap
// keeps the exact same seeded arrangement outside the new valley.
export const DETAIL_FIXED=[
  ['valley-lake',1315,46,{base:.92,near:0,surface:true}],
  ['cabin',1204,-29,{turn:.22,slide:8,near:.5,sink:.15}],
  ['camping',1360,-34,{turn:.32,slide:15,near:.45,sink:.25}],
  ['cabin',1394,-36,{turn:-.38,slide:14,near:.5,sink:.15}],
  ['logs',1381,-29,{slide:10,near:.45}],
  ['sign',1345,-21,{slide:6,near:.55}],
  ['cabin',1455,33,{turn:-.3,slide:10,near:.52,sink:.2}],
];
export const DETAIL_SCATTER=[
  {name:'고산 호숫가 야생화',from:1155,to:1488,side:-1,count:125,models:['flower-w','flower-y','flower-p'],lat:[-3,-1.5],scale:[.8,1.15],base:0,sink:0,free:true,power:.8},
  {name:'숲의 고사리',from:235,to:760,side:0,count:90,models:['flower-fern','flower-duff','flower-fern'],lat:[-3.25,-1.5],scale:[.85,1.1],base:0,sink:0,free:true,power:1.2},
  {name:'암벽 마른 풀',from:780,to:1120,side:0,count:44,models:['flower-duff','flower-fern','flower-duff'],lat:[-3.1,-1.6],scale:[.8,1.05],base:0,sink:0,free:true,power:.9},
  {name:'낙엽송 솔잎',from:1660,to:2130,side:0,count:76,models:['flower-duff','flower-duff','flower-fern'],lat:[-3.2,-1.45],scale:[.85,1.1],base:0,sink:0,free:true,power:1.4},
];

// Keep the established cliff footprints; change only the repeated panels of
// the requested rock-sector interval. The spring lies at the 862m panel.
export const CLIFF_REPLACEMENTS={814:'granite-c',830:'granite-e',846:'granite-d',862:'cliff-falls',878:'granite-e',894:'granite-d',910:'granite-c',1002:'granite-e',1018:'granite-d',1034:'granite-c',1050:'granite-e'};
