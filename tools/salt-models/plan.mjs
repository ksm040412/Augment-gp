// 솔트 런 구간 계획. 거리 s 는 출발선부터 m, side 는 +1 이 진행 방향 오른쪽(두 직선 사이 안쪽 땅), row 는 벽 바깥면에서 모델 앞면까지 m.
//   본부 2600~300 · 첫 직선 300~650 · 소금물 650~980 · 채취장 980~2050 · 묻힌 열차 2050~2600. 모든 수치는 제안이다.
export const TINTS=[0xffffff,0xf4ece4,0xe9ecf2,0xe2503a,0x35b1b3,0xf4bb3c,0x3b5f86,0xf6e6e2];
const FLAG=[3,4,5,6,0],every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i));
// face: 다가오는 차 쪽으로 돌리는 각(라디안). slide: 막히면 바깥으로 이만큼까지 물러난다.
export const FIXED=[
  // 1. 기록 도전 본부: 왼쪽 천막 정비소, 오른쪽 관중석, 계측 탑, 속도 전광판
  ...[2684,2708,2732,2788,2812,2836].map(s=>['garage',s,-1,3.2,{slide:6}]),['marquee',2759,-1,5,{slide:8}],['timing',2866,-1,4,{slide:8,face:.35}],['marquee',2892,-1,7,{slide:8}],['garage',2918,-1,3.2,{slide:8}],
  ...[2796,2824,2852,2880].map(s=>['stand',s,1,2.6,{slide:6}]),['stand',2938,1,2.6,{slide:6}],['stand',20,1,3,{slide:14}],
  ['speedboard',118,-1,6,{slide:14,face:.8}],['speedboard',2742,1,7,{slide:14,face:.75}],
  ['hauler',2690,-1,17,{slide:10}],['hauler',2722,-1,18,{slide:10,face:.1}],['hauler',2800,-1,17,{slide:10}],['hauler',2830,-1,18,{slide:10}],['hauler',2915,-1,17,{slide:10}],['hauler',34,-1,6,{slide:12,face:.2}],
  ['crowd',66,-1,4,{slide:10}],['ministand',150,1,4,{slide:10}],['ministand',2650,1,4,{slide:10}],['marquee',92,1,6,{slide:12,tint:1}],['marquee',205,-1,8,{slide:12}],
  // 2. 첫 직선: 나무 감시탑, 거리 표지, 바람 자루
  ['watchtower',388,-1,5,{slide:14}],['dista',300,1,2.2,{slide:3,face:.5}],['distb',400,1,2.2,{slide:4,face:.5}],['windsock',335,1,4,{slide:8}],['windsock',455,-1,6,{slide:12}],['windsock',2630,-1,5,{slide:8}],
  ['islandb',470,1,20,{slide:16}],['camper',346,-1,7,{slide:10,face:.4}],['crowd',418,-1,6,{slide:10}],['tankhut',250,1,14,{slide:12}],
  // 3. 첫 코너: 바깥은 소금물과 전망 다리, 안쪽은 소금 결정
  ['pool',612,-1,7,{slide:14}],['poolb',668,-1,7,{slide:14}],['pool',735,-1,9,{slide:14}],['poolb',806,-1,9,{slide:14}],['pool',872,-1,9,{slide:14}],['poolb',935,-1,7,{slide:14}],
  ['pier',700,-1,3,{slide:5}],['crowd',772,-1,4,{slide:5}],['crystalb',640,-1,2.5,{slide:5}],['crystala',768,-1,38,{slide:20,scale:2}],['crystalb',700,-1,42,{slide:20,scale:2.3}],['crystalb',842,-1,42,{slide:20,scale:2.1}],
  ['crystalb',716,1,14,{slide:16,scale:1.7}],['crystala',780,1,12,{slide:18,scale:1.8}],['crystalb',850,1,14,{slide:20,scale:1.6}],['pool',760,1,26,{slide:14,scale:.7}],
  // 4. 소금 채취장: 멀리 대표 상징물, 풍차, 연못, 소금 산과 컨베이어
  ['telescope',1545,1,84,{slide:20,turn:.95}],
  ['saltmill',1085,-1,9,{slide:14,face:.5}],['saltmill',1398,1,10,{slide:14,face:.5}],['saltmill',1905,-1,10,{slide:14,face:.55}],
  ['works',1172,1,8,{slide:12}],['conveyor',1238,1,9,{slide:14}],['pile',1286,1,9,{slide:14}],['pile',1130,1,24,{slide:14}],['pileb',1052,1,10,{slide:14}],
  ['pondsa',1150,-1,7,{slide:10}],['pondsb',1206,-1,7,{slide:10}],['pondsa',1262,-1,7,{slide:10}],
  ['works',1498,-1,9,{slide:12}],['conveyor',1430,-1,9,{slide:14}],['pile',1376,-1,9,{slide:14}],['pileb',1560,-1,9,{slide:14}],
  ['pondsb',1480,1,7,{slide:10}],['pondsa',1600,1,7,{slide:10}],['pondsb',1656,1,7,{slide:10}],
  ['pondsa',1640,-1,7,{slide:10}],['pondsb',1760,-1,7,{slide:10}],['conveyor',1782,1,9,{slide:14}],['pile',1826,1,10,{slide:14}],['works',1880,1,10,{slide:12}],['pileb',1700,-1,9,{slide:14}],['pondsa',1822,-1,7,{slide:10}],['pile',1960,-1,9,{slide:14}],['works',2024,-1,12,{slide:14}],['pondsa',1950,1,14,{slide:10}],['pileb',2030,1,10,{slide:14}],
  ['cones',1330,1,4,{slide:8}],['cones',1030,-1,4,{slide:8}],['cones',1720,1,4,{slide:8}],['cones',1950,1,4,{slide:8}],['cones',1590,-1,4,{slide:8}],
  ['windpump',1010,1,7,{slide:10,face:.4}],['windpump',1322,-1,10,{slide:10,face:.4}],['windpump',1700,1,24,{slide:14,face:.4}],['windpump',1868,-1,24,{slide:12,face:.4}],['tankhut',1230,1,30,{slide:14}],['tankhut',1540,-1,8,{slide:12}],
  ['distc',1000,-1,2.2,{slide:3,face:.5}],['distd',2000,1,2.2,{slide:4,face:.5}],
  // 5. 연속 코너: 바깥으로 늘어선 묻힌 열차, 바위 섬, 작은 관중석
  ['oldloco',2098,-1,5,{scale:1.25,slide:14,face:.12}],['oldtank',2116,-1,6,{scale:1.25,slide:14}],['oldbox',2133,-1,6,{scale:1.25,slide:14,face:-.1}],['oldhopper',2150,-1,7,{scale:1.25,slide:14}],['oldbox',2168,-1,7,{scale:1.25,slide:14,face:.15}],['oldflat',2186,-1,9,{scale:1.25,slide:14,face:.4}],
  ['oldhopper',2356,1,5,{scale:1.25,slide:14}],['oldtank',2374,1,6,{scale:1.25,slide:14,face:.2}],['oldbox',2393,1,6,{scale:1.25,slide:14}],['oldbox',2428,-1,6,{scale:1.25,slide:14,face:-.15}],['oldhopper',2447,-1,6,{scale:1.25,slide:14}],
  ['islanda',2222,-1,10,{slide:20}],['islanda',2268,-1,22,{slide:20}],['islandb',2200,1,16,{slide:20}],['islanda',2412,1,14,{slide:20}],['islanda',2500,-1,14,{slide:20}],['islandb',2560,1,9,{slide:20}],['islandb',2318,-1,8,{slide:20}],['islandb',2050,-1,12,{slide:20}],['islanda',2602,-1,18,{slide:20}],
  ['ministand',2292,-1,4,{slide:12}],['ministand',2478,-1,4,{slide:12}],['ministand',2070,1,5,{slide:14}],['ministand',2580,-1,4,{slide:12}],
];
// 전신주: 직선에서만 40m 간격(기존 시설에 걸리면 줄 전체를 조금 옮긴다), 마지막은 전선 없는 기둥. [첫 기둥 s, 기둥 수, side, row]
export const POLES=[[985,27,-1,3.4],[235,8,-1,3.4],[2606,6,-1,31],[40,12,1,36]];
// 도로 옆 25m 안: 간격이 고르지 않게 이어지는 줄. gap 은 다음 것까지 거리의 범위(m)
const L=(name,from,to,side,set,gap,row,more={})=>({name,from,to,side,set,gap,row,...more});
export const LINES=[
  L('깃발',2606,290,-1,['flag','flag','feather'],[11,24],[1.2,2.2],{tints:FLAG,scale:[.85,1.05]}),L('깃발',2606,290,1,['flag','feather','flag'],[11,26],[1.2,2.2],{tints:FLAG,scale:[.85,1.05]}),
  L('깃발 2',300,560,1,['feather','stakes','feather'],[14,34],[1.2,3],{tints:FLAG}),L('깃발 3',1000,2040,1,['feather','stakes','twinlamp','stakes','flag'],[18,46],[1.2,3.4],{tints:FLAG}),L('깃발 4',1000,2040,-1,['stakes','feather','stakes','stakes'],[22,60],[1.2,2.4],{tints:FLAG}),
  L('깃발 5',2060,2600,-1,['feather','twinlamp','stakes'],[20,44],[1.2,3],{tints:FLAG}),L('깃발 6',2060,2600,1,['stakes','feather'],[20,48],[1.2,3],{tints:FLAG}),L('깃발 7',620,980,-1,['feather','twinlamp','stakes'],[22,44],[1.2,2.4],{tints:FLAG}),
  L('전등',300,560,-1,['twinlamp'],[38,46],[1.4,1.8]),L('전등 2',2620,280,1,['twinlamp'],[42,52],[1.3,1.6]),
  L('울타리',300,600,-1,['picket'],[12.2,30],[3,6]),L('울타리 2',300,560,1,['picket'],[12.2,34],[3,7]),L('울타리 3',2380,2600,1,['picket'],[14,40],[3,7]),L('울타리 4',1000,2040,1,['picket'],[24,90],[3,6]),
  L('본부 사람',2620,280,-1,['crew','gear','crew','gear'],[12,26],[1.6,3]),L('본부 사람 2',30,280,1,['gear','crew'],[14,30],[1.6,4]),L('채취 도구',1000,2040,1,['bags','cart','crew','bags'],[24,60],[1.8,6]),L('채취 도구 2',1000,2040,-1,['cart','bags'],[34,80],[1.8,6]),
  L('캠핑카',125,300,-1,['camper','silver','camper'],[12,18],[4,9],{turn:.5}),L('캠핑카 2',165,300,1,['silver','camper','hauler','camper'],[13,20],[5,11],{turn:.5}),L('캠핑카 3',2606,2680,1,['camper','silver'],[12,17],[5,9],{turn:.5}),L('캠핑카 4',150,300,-1,['camper','silver'],[16,30],[18,26],{turn:1.2}),
  L('소금 트럭',1040,2040,1,['dumper','loader','dumper'],[70,130],[2.6,5],{turn:.15}),L('소금 트럭 2',1040,2040,-1,['loader','dumper'],[90,170],[2.6,5],{turn:.15}),
];
// 비워 두는 곳: 전광판 앞 깃발(LINES 만), 물·연못·열차가 보이게 울타리를 트는 곳. [from, to, side]
export const CLEAR=[[60,122,-1],[2680,2746,1]];
export const OPEN=[[596,960,-1],[1118,1292,-1],[1446,1516,1],[1570,1690,1],[1610,1668,-1],[1732,1850,-1],[1924,1976,1],[2084,2196,-1],[340,372,-1],[2700,2712,-1]];
// 넓게 흩뿌리는 것. row 는 벽에서부터 거리 범위, power 가 크면 도로 쪽에 몰린다
const S=(name,from,to,count,models,row,more={})=>({name,from,to,count,models,row,...more});
export const SCATTER=[
  S('소금판',0,2955,60,['flata','flatb','flata'],[8,60],{turn:0,scale:[.8,1.15],tints:[0,1,2],power:1}),
  S('바위와 덤불',0,2955,130,['rocka','rockb'],[1.2,40],{scale:[1.2,2.4],tints:[0,1]}),
  S('덤불',0,2955,260,['shruba','shrubb','shruba'],[1,42],{scale:[1.2,2.1],tints:[0,1]}),
  S('소금 덩이',0,2955,260,['lumpa','lumpb','lumpc'],[1,38],{scale:[1.3,2.7],tints:[0,0,7]}),
  S('소금 결정',600,1040,44,['crystala','crystalb','crystalc'],[1.5,34],{scale:[.7,1.35]}),
  S('소금 결정 2',1040,2050,16,['crystalc','crystalb'],[2,26],{scale:[.8,1.2]}),
  S('먼 소금 산',980,2050,22,['pileb','pile','cones'],[42,80],{scale:[.8,1.1]}),
  S('먼 바위 섬',2050,980,16,['islandb','islanda'],[44,110],{scale:[.8,1.5]}),
];
// 먼 배경 산줄기. [모델, 가운데에서 거리(m), 개수, 크기, 엇갈림]
export const RING=[['rangea',1330,8,1.25,.1],['rangeb',1080,7,1.0,.45],['rangec',1950,13,1.7,0]];
// 마지막에 벽보다 높이 보이는 것이 24m 넘게 비는 곳을 메운다
export const FILL={gap:24,models:['shrubb','rockb','lumpb','stakes','feather'],row:[1.4,7],scale:[1.9,2.5]};
