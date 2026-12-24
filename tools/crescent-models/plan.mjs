// 크레센트 베이 구간 계획. s 는 출발선부터 m, 옆 위치는 +가 진행 방향 오른쪽(언덕), -가 왼쪽(바다). 모든 수치는 제안이다.
//   광장 2200~300 · 등대 300~850 · 모래사장 850~1100 · 절벽 마을 1100~1480 · 소나무 숲 1480~1850 · 돌 아치 1850~2200
export const TINTS=[0xffffff,0xf4ead8,0xe6efdc,0xdfe9f2,0xfbe7d2,0xe9f5cf];
const every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
// [모델, s, 옆 거리, {turn, scale, tint, slide 뒤로 미루기, hard 겹침 허용, base 높이, sea 바다에 섬}]
const sea=(name,s,lat,scale=1,turn=0)=>[name,s,lat,{sea:true,scale,turn}];
const HOUSE=['cot-a','cot-g','cot-b','cot-d','cot-c','cot-f','cot-e','cot-a','cot-d','cot-b','cot-c','cot-g','cot-h','cot-f'];
export const FIXED=[
  // 등대 곶: 바위 곶이 뭍 끝에 붙고 그 위에 등대
  ['cape',600,-76,{sea:true,hard:true,turn:.2}],['lighthouse',600,-76,{base:11.1,hard:true,scale:1.12,turn:-.5}],
  sea('stack-c',318,-62,.9),sea('stack-d',352,-104,1.05,.6),sea('islet-b',430,-52),sea('stack-a',452,-112,1.05),sea('islet-a',508,-66,1.1,.5),sea('stack-b',542,-134,.9),
  sea('islet-a',668,-74,1.2),sea('stack-a',696,-96,1.1,1),sea('stack-d',742,-66,.95,2),sea('head-b',772,-128,1.1),sea('islet-b',806,-78,1.2),sea('stack-c',838,-104,1.1),
  // 모래사장: 배 창고, 선착장, 뭍에 올린 배, 물 위 요트
  ['boathouse-a',888,-32,{slide:8}],['boathouse-b',898,-35,{slide:8}],['boathouse-a',986,-36,{slide:8,tint:4}],['boathouse-b',1046,-31,{slide:8}],['boathouse-b',905,30,{slide:20}],['boathouse-a',1012,25,{slide:20}],
  ['pier',944,-43,{base:-1.1,hard:true}],['pier',1062,-36,{base:-1.3,hard:true}],
  ...[[876,-22],[918,-24],[932,-30],[968,-24],[1000,-25],[1008,-33],[1030,-22],[1072,-24],[884,-23.5]].map(([s,lat],i)=>['dinghy-'+'abc'[i%3],s,lat,{slide:6,turn:(i*1.7)%3-1.5}]),
  ...[[862,-84],[900,-104],[926,-72],[962,-92],[996,-74],[1030,-100],[1070,-78]].map(([s,lat],i)=>['yacht-'+'ab'[i%2],s,lat,{water:true,scale:2.1+.2*(i%3),turn:.7*i}]),
  sea('islet-b',1098,-60,1.1),
  // 절벽 마을: 계단식 땅 세 줄. 돌계단, 예배당, 정자
  ['chapel',1294,53,{hard:true}],
  ...[1146,1262,1374,1452].map(s=>['stairs-a',s,27.2,{base:0,hard:true}]),
  ...every(1106,1476,14.6,(s,i)=>[HOUSE[i%HOUSE.length],s,35.6+(i%3)*.5,{turn:.1*((i%3)-1),row:1,tint:[0,0,1,4][i%4]}]),
  ...every(1112,1478,14.2,(s,i)=>[HOUSE[(i*3+5)%HOUSE.length],s,54+(i%2),{turn:.12*((i%3)-1),row:2,tint:[0,1,0,4][i%4]}]),
  ...every(1118,1476,15.8,(s,i)=>[HOUSE[(i*5+2)%HOUSE.length],s,73.5+(i%2)*2,{turn:.12*((i%3)-1),row:3,tint:[1,0,4,0][i%4]}]),
  ...every(1113,1476,17.2,(s,i)=>['vine-'+'ab'[i%2],s,28.6,{hard:true,drop:1.4}]),...every(1120,1470,17.2,(s,i)=>['vine-'+'ab'[(i+1)%2],s,47.2,{hard:true,drop:1.4}]),
  ['pergola',1228,-22.5,{slide:3,hard:true}],['viewer',1210,-26,{slide:6,turn:3.14}],
  sea('stack-b',1142,-74,1,.4),sea('stack-c',1178,-112,1.15),sea('islet-a',1246,-62),sea('stack-d',1284,-96,1.05,1.3),sea('head-a',1338,-136,1.05,.4),sea('islet-b',1356,-58,1.1),sea('stack-a',1396,-84,.95),sea('stack-b',1452,-108,1.1,2),sea('islet-a',1474,-66,1,2),
  // 소나무 숲: 돌 성벽과 망루, 피크닉장
  ...every(1626,1690,16,(s,i)=>['rampart-'+(i%3===1?'b':'a'),s,31,{hard:true,drop:.3}]),['watchtower',1711,35,{hard:true,drop:.6}],...every(1734,1766,16,(s,i)=>['rampart-'+'ba'[i%2],s,33,{hard:true,drop:.3}]),
  ['picnic',1532,26,{slide:8}],['picnic',1588,27,{slide:8,turn:.5}],['picnic',1800,29,{slide:14}],['picnic',1506,-25,{slide:5}],['viewer',1612,-26,{slide:4,turn:3.14}],
  sea('stack-c',1540,-76),sea('stack-d',1590,-118,1.1),sea('islet-a',1642,-64),sea('stack-a',1676,-102,1),sea('head-b',1764,-92,1,1),sea('islet-b',1796,-56,1.1),sea('stack-b',1836,-104,.9),sea('stack-c',1868,-70,.9),
  // 바다 다리 풍경
  sea('islet-a',1908,-78,1.1),sea('stack-d',1946,-120,1),sea('islet-b',1978,-58),sea('islet-a',2126,-70,1,2),sea('stack-b',2160,-96,1),sea('stack-c',2196,-66,.95),sea('islet-b',2236,-72,1.2),
  sea('stack-a',118,-86,.95),sea('islet-a',146,-56),sea('head-a',214,-88,.95,2),sea('stack-c',258,-60,1),sea('stack-b',292,-108,.95),
  // 전망대 광장: 난간, 파라솔, 깃발, 매점, 망원경. 오른쪽은 관중석과 피트
  ...every(2254,2442,12,s=>['balustrade',s,s>2380?-43.4:-44.6,{hard:true}]),
  ...[2256,2280,2306,2338,2390,2412,2430].map((s,i)=>['parasols-'+'ab'[i%2],s,-34,{slide:5}]),['kiosk',2322,-35,{slide:5}],['kiosk',2398,-36,{slide:5}],
  ...[2262,2292,2322,2352,2400,2424].map((s,i)=>['flags-'+'ab'[i%2],s,-26.5,{slide:5}]),...[2268,2296,2350,2378,2420,2438].map(s=>['viewer',s,-39.5,{slide:0,turn:3.14}]),
  ['stand',2268,30,{slide:6}],['stand',2304,30,{slide:6}],['stand',2341,30,{slide:6}],['pits',2384,31,{slide:6}],['pits',2432,31,{slide:6}],
  ['cot-e',108,34,{slide:14}],['cot-b',132,34,{slide:14}],['cot-a',160,36,{slide:14}],['cot-f',190,35,{slide:14}],['cot-h',222,33,{slide:14}],['cot-e',2226,38,{slide:16}],['cot-a',2246,42,{slide:16}],
];
export const ARCH={x:-352,z:36,yaw:1.24,scale:1.05};           // 자연 돌 아치: 1850~2050m 정면
// 먼 배경 [모델, x, z, 앞쪽 방향, 크기]. 바다 위 높이는 자동
export const FAR=[
  ['bay-arm',690,622,1.0,1],['bridge',-262,-372,1.47,1],
  ['isle-b',-476,-352,.6,.62],['isle-b',-62,-420,2.2,.6],['isle-c',900,-470,2.3,1],['isle-a',1330,150,2.9,1],['isle-b',1120,560,.4,1],['isle-c',150,1130,1.4,1],['isle-a',-330,880,1.9,.8],['isle-a',-900,560,2.6,1],['isle-b',-860,60,.2,1.1],['isle-a',-930,-480,.9,1],['isle-b',300,-640,1.7,1],['isle-a',560,-900,1.5,.9],
];
// 갈매기 [s, 옆 거리, 높이]
export const GULLS=[[330,-44,17],[520,-60,24],[640,-52,30],[790,-46,16],[920,-48,14],[1040,-44,17],[1240,-40,16],[1400,-46,18],[1660,-44,18],[1880,-40,13],[1960,-50,20],[2020,-62,27],[2080,-44,15],[2180,-42,17],[60,-52,17]];
// 흩어 놓는 것. d = 벽 바깥에서부터 거리. 작은 장식(tiny)은 나중에 한꺼번에 끌 수 있다
const S=(name,from,to,side,count,models,d,more={})=>({name,from,to,side,count,models,d,...more});
const WOOD={gap:-3,steep:4};                             // 숲: 나무 끝끼리 겹치고 비탈에도 선다
const PINE=['pine-a','pine-b','pine-c'],FIR=['fir-a','fir-b','fir-c','fir-a'];
export const SCATTER=[
  S('절벽 덩어리',300,850,1,22,['bluff-a','bluff-b','bluff-c'],[17,24],{turn:.25,scale:[.8,1.15],sink:1.2,rock:1}),S('언덕 바위',300,850,1,26,['boulder-a','boulder-b','boulder-c'],[5,46],{scale:[.8,1.7],rock:1}),
  S('등대 숲',300,850,1,130,[...FIR,'pine-b'],[13,66],{scale:[.75,1.25],tints:[0,2,5],...WOOD}),S('등대 덤불',300,850,1,70,['bush-a','bush-b','broom'],[3,34],{tints:[0,5]}),
  S('절벽 끝 바위',96,850,-1,44,['boulder-a','boulder-b','boulder-c'],[2.4,9],{scale:[.7,1.15],rock:1}),S('절벽 끝 나무',300,850,-1,16,['pine-b','fir-c','pine-a'],[7,26],{scale:[.6,.9],...WOOD}),
  S('모래 언덕 나무',850,1100,1,34,[...PINE,'fir-c'],[26,70],{scale:[.7,1.1]}),S('해변',860,1092,-1,13,['beach-a','beach-b'],[4,22],{turn:.4}),S('해변 오른쪽',856,1090,1,8,['beach-a','beach-b'],[6,26],{turn:.4}),S('배 더',860,1096,1,7,['dinghy-a','dinghy-b','dinghy-c'],[8,28],{turn:1.5}),
  S('마을 바위벽',1102,1478,1,34,['bluff-a','bluff-b','bluff-c'],[9.2,11],{turn:.12,scale:[.8,1.1],rock:1,sink:.6,loose:1}),S('마을 나무',1102,1478,1,44,['pine-b','fir-c','pine-a'],[27,84],{scale:[.45,.8]}),S('마을 덤불',1102,1478,1,80,['bush-a','bush-b','broom','flower-b'],[3,62]),
  S('마을 바다 쪽',1104,1478,-1,20,['pine-b','boulder-b','boulder-c','fir-c'],[3,16],{scale:[.6,.95],rock:1}),
  S('숲 앞줄 2',1786,1846,1,16,PINE,[9,26],{scale:[.8,1.1],...WOOD}),S('성벽 앞',1622,1776,1,16,['bush-a','boulder-c','bush-b','broom'],[5,17],{gap:.1}),S('숲 앞줄',1484,1606,1,56,['pine-a','pine-b','pine-c','fir-a','fir-b'],[7,24],{scale:[.8,1.15],tints:[0,2,5],...WOOD}),S('숲 2',1606,1786,1,110,[...FIR,...PINE],[31,84],{scale:[.8,1.3],tints:[0,2,5],...WOOD}),S('숲 3',1786,1846,1,34,[...FIR,...PINE],[24,84],{scale:[.8,1.2],...WOOD}),S('숲',1484,1606,1,100,[...FIR,...PINE],[22,84],{scale:[.8,1.3],tints:[0,2,5],...WOOD}),S('숲 바위',1484,1846,1,30,['boulder-a','boulder-b','bluff-c'],[6,44],{scale:[.8,1.5],rock:1,sink:.5}),
  S('바다 쪽 소나무',1486,1790,-1,48,[...PINE,'fir-c'],[4.5,26],{scale:[.6,1],...WOOD}),S('바다 쪽 바위',1486,1846,-1,18,['boulder-a','boulder-b','boulder-c'],[2.6,18],{scale:[.7,1.1],rock:1}),S('숲 덤불',1484,1846,1,60,['bush-a','bush-b'],[3,30]),
  S('초원 돌담',1866,2196,1,20,['wall-a','wall-b'],[10,34],{turn:.2}),S('초원 나무',1860,2200,1,40,['pine-a','pine-c','fir-a','fir-c'],[20,84],{scale:[.7,1.15],...WOOD}),S('초원 덤불',1856,2200,1,60,['broom','bush-a','broom'],[3,44]),S('초원 바위',1856,2200,1,22,['boulder-a','boulder-c','boulder-b'],[8,50],{scale:[.8,1.6],rock:1}),
  S('초원 바다 쪽',1856,2230,-1,22,['boulder-a','boulder-b','boulder-c'],[2.6,14],{scale:[.7,1.15],rock:1}),
  S('광장 뒤 숲',2210,2670,1,70,[...PINE,'fir-a'],[30,84],{scale:[.7,1.1],tints:[0,2],...WOOD}),S('광장 뒤 덤불',96,300,1,46,['bush-b','broom','bush-a'],[4,32]),S('길가 돌담',96,300,1,9,['wall-a','wall-b'],[5,14],{turn:.05}),S('광장 뒤 바위',96,300,1,12,['boulder-a','boulder-b'],[8,40],{scale:[.8,1.4],rock:1}),
  S('언덕 위 숲',0,2371,1,120,[...FIR,'pine-c'],[70,120],{scale:[.9,1.4],tints:[0,2],...WOOD}),
  S('관중',2246,2446,-1,16,['crowd-a','crowd-b'],[3,24],{turn:.3}),S('등대 구경',430,560,-1,3,['crowd-b'],[2.5,4],{turn:.2}),S('마을 사람',1106,1476,1,18,['crowd-b','crowd-a'],[11.5,24],{turn:.3}),
  S('꽃',96,850,1,150,['flower-a','flower-b','flower-a'],[1.6,18],{tiny:true,power:1.4}),S('꽃 2',1856,2230,1,130,['flower-a','flower-a','flower-b'],[1.6,24],{tiny:true,power:1.4}),S('마을 꽃',1104,1478,1,120,['flower-b','flower-b','flower-a'],[1.2,7.6],{tiny:true}),
  S('절벽 꽃',96,850,-1,60,['flower-a','flower-b'],[1.4,8],{tiny:true}),S('풀',96,850,1,170,['tuft-a','tuft-b'],[1.4,26],{tiny:true}),S('풀 2',1484,2240,1,240,['tuft-a','tuft-b','tuft-a'],[1.4,26],{tiny:true}),S('모래 풀',852,1100,1,120,['tuft-b'],[2,34],{tiny:true}),S('모래 풀 2',852,1100,-1,60,['tuft-b'],[2,24],{tiny:true}),S('바다 쪽 풀',1484,2240,-1,110,['tuft-a','tuft-b'],[1.3,16],{tiny:true}),
];
