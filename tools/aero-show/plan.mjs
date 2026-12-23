// 에어로 필드 구간 계획: 에어쇼가 열리는 날의 비행장. 모든 수치는 제안이다.
//   출발 2450~340 · 활주로 옆 340~800 · 터미널 800~1450 · 정비 1450~2000 · 에어쇼 전시장 2000~2450
// 자리: [모델, 출발선부터 m, ±벽 바깥면에서 가장 가까운 곳까지 m(+가 진행 방향 오른쪽), {turn, tint, accent, slide}]
//   turn 0 = 앞면이 도로를 본다. +면 다가오는 차 쪽으로 돈다. π/2 = 다가오는 차를 마주 봄, π = 도로를 등짐.
import {RUNWAYS,STRIPS} from '../../js/render/3d/ag07-aero-field-land.js';
export const TINTS=[0xffffff,0xf1ede2,0xe2ebf0,0xf6e6d6,0xdde6da];
export const ACCENTS=[0x12a39a,0xf07a1c,0x1f5fd0,0xd9302a,0xf2bd1e,0x2f9e4f,0x7a45b8,0xf4f4f0];   // 청록 주황 파랑 빨강 노랑 초록 보라 흰색
const PI=Math.PI,every=(from,to,step,f)=>Array.from({length:Math.floor((to-from)/step+1e-6)+1},(_,i)=>f(from+i*step,i)).flat(1).filter(Boolean);
const L=2698.94,list=(...a)=>a.flatMap(x=>Array.isArray(x[0])?x:[x]);
const pick=(a,i)=>a[i%a.length];

// ---- 1. 출발: 오른쪽 격납고 피트와 관제탑, 왼쪽 관중석과 깃발 ----
const START=list(
  every(L-162,L+72,46,(s,i)=>[['pit',s,9.5,{accent:i%4,slide:10}]]),
  ['hangar',L-218,12,{turn:.25,accent:1,slide:10}],['hangarc',L-268,16,{turn:.3,accent:2,slide:14}],
  ['tower',L+126,14,{slide:10}],['hangar',L+172,12,{turn:.45,accent:0,slide:12}],['hangar',L+222,14,{turn:.45,accent:3,slide:12}],['office',L+262,22,{turn:.3,slide:14}],
  every(L-196,L+200,37,(s,i)=>[['stand',s,13,{accent:i%6,slide:8}]]),
  every(L-240,L+320,20,(s,i)=>[['bunting',s,2.2,{on:true,slide:8}]]),
  every(L-250,L+330,15,(s,i)=>[['feather',s,4.4,{accent:i%7,slide:3,on:true}]]),
  every(L-150,L+110,23,(s,i)=>[['feather',s,4.4,{accent:(i+3)%7,slide:3,on:true,side:1}]]).map(([n,s,r,o])=>[n,s,Math.abs(r),{...o,keep:1}]),
  every(L-190,L+190,29,(s,i)=>[[i%2?'crowd':'crowdb',s,6.4,{slide:5}]]),
  every(L-160,L+190,50,(s,i)=>[[pick(['tent','stall','stall'],i),s,29,{accent:i%6,slide:10}]]),
  ['tent',L+232,9,{accent:2,slide:12}],['stall',L+256,8,{accent:3,slide:12}],['tent',L+282,9,{accent:4,slide:12}],['crowd',L+244,4,{slide:6}],['crowdb',L+300,4,{slide:6}],
  ['flood',L-120,28,{slide:6}],['flood',L+20,28,{slide:6}],['flood',L+160,28,{slide:6}],
);
// 왼쪽(관중석·깃발·천막)과 오른쪽(피트·격납고)을 한 번에 나눈다
const LEFT=/^(stand|bunting|crowdb?|tent|stall|flood)$/;
const start=START.map(([n,s,r,o])=>[n,s%L,LEFT.test(n)||(n==='feather'&&!o.keep)?-r:r,o]);

// ---- 2. 활주로 옆: 이륙 대기 비행기 줄, 유도등, 바람 자루, 표지판 ----
const runway=list(
  every(346,418,18,(s,i)=>[[pick(['light','warbirds','light','light'],i),s,-7,{turn:.95,accent:pick([3,1,2,4],i),slide:14}]]),
  every(372,760,43,(s,i)=>[[pick(['twinprop','light','jet','light','twinprop','biplane','light'],i),s,pick([11,13],i),{turn:PI/2,accent:(i*3+1)%7,slide:10}]]),
  // 피트와 유도로 사이 오른쪽
  ['shed',292,26,{turn:.4,accent:4,slide:16}],['light',288,10,{turn:.7,accent:3,slide:14}],['twinprop',316,11,{turn:.7,accent:5,slide:16}],['warbirdb',340,10,{turn:.7,slide:14}],['crowd',304,3.6,{slide:8}],['crowdb',332,3.6,{slide:8}],['stall',350,20,{accent:2,slide:14}],
  ['windsock',352,-3.2,{slide:10}],['windsock',604,-6,{slide:10}],['windsock',470,3.5,{slide:12}],['windsock',745,5,{slide:12}],
  ['signb',392,-3.4,{turn:.5,slide:8}],['signa',430,3.2,{turn:.5,slide:8}],['signc',520,-3.6,{turn:.5,slide:8}],['signa',560,-5,{turn:.5,slide:8}],['signb',620,4,{turn:.5,slide:8}],['signc',700,-5,{turn:.5,slide:10}],['signa',780,4,{turn:.5,slide:10}],
  ['fueltruck',384,8,{turn:PI/2,accent:1,slide:10}],['pushback',452,-6,{turn:PI/2,slide:12}],['firetruck',752,-8,{turn:.7,slide:20}],['firetruck',766,-9,{turn:.7,slide:20}],['bus',575,7,{turn:PI/2,accent:2,slide:14}],
  // 비행기를 보러 나온 사람들. 1번 코너 거리판 뒤는 비워 둔다
  every(438,542,17,(s,i)=>[[pick(['crowd','crowdb'],i),s,-3.6,{slide:7}]]),every(446,540,31,(s,i)=>[[pick(['stall','tent'],i),s,-12,{accent:i%6,slide:12}]]),every(432,548,15,(s,i)=>[['feather',s,-2.4,{accent:i%7,slide:6,on:true}]]),
  every(392,560,42,(s,i)=>[[pick(['crowdb','crowd'],i),s,3.6,{slide:7}]]),
  ['shed',410,40,{turn:.4,accent:1,slide:20}],['shed',462,42,{turn:.4,accent:2,slide:20}],['shed',528,46,{turn:.4,accent:0,slide:20}],['hangar',596,34,{turn:.5,accent:3,slide:26}],['hangarc',676,34,{turn:.5,accent:1,slide:26}],
  ['radar',740,-26,{slide:26}],['radar',560,38,{slide:24}],['localizer',790,-26,{turn:.3,slide:24}],
  ['bleacher',640,-22,{slide:20}],['bleacher',690,-20,{slide:20}],['crowd',676,-18,{slide:18}],['crowdb',716,-20,{slide:18}],['stall',668,-32,{accent:4,slide:20}],['tent',728,-34,{accent:1,slide:20}],
  ['feather',632,-14,{accent:1,slide:9}],['feather',648,-14,{accent:4,slide:9}],['feather',664,-14,{accent:2,slide:9}],['feather',700,-13,{accent:3,slide:9}],['feather',716,-13,{accent:5,slide:9}],
);
// ---- 3. 터미널: 코를 건물에 댄 여객기와 지상 차량, 오른쪽은 작은 비행기 주기장 ----
const gates=[838,889,940,991,1042,1093,1144,1195,1246,1297,1348,1399],terminal=list(
  // 짝수 자리는 탑승교가 여객기 문에 닿는 한 벌(dock), 나머지는 유리 통로동 앞에 세운다
  gates.flatMap((s,i)=>i%2===0?[['terminal',s,-37,{accent:pick([0,1,2],i/2),dock:pick([1,3,0,6,2,5],i/2),slide:18}]]:[['airliner',s,-(i%4===1?9:7),{turn:i%4===1?.35:PI,accent:pick([2,5,0],i>>1),slide:14}],['concourse',s,-54,{accent:pick([0,1,2],i),slide:16}]]),
  ['tower',1068,-62,{slide:20}],['bus',860,-3,{turn:-PI/2,accent:0,slide:9}],
  gates.flatMap((s,i)=>[[pick(['fueltruck','stairs','catering'],i),s+24,-pick([5,11,7],i),{turn:pick([PI/2,2.6,PI/2],i),accent:(i+2)%7,slide:16}],[pick(['baggage','pushback','baggage','bus'],i),s+24.5,-pick([15,20,16,5],i),{turn:pick([.8,PI,PI/2,PI/2],i),accent:(i+4)%7,slide:18}],[pick(['stairs','baggage','fueltruck'],i),s+25,-28,{turn:pick([2.6,.6,PI/2],i),accent:i%7,slide:16}]]),
  gates.map((s,i)=>i%2?['flood',s+25,-40,{slide:10}]:null).filter(Boolean),
  // 오른쪽 주기장
  every(1018,1232,21,(s,i)=>[[pick(['light','twinprop','light','biplane','light','heli'],i),s,pick([22,20,25],i),{turn:.6,accent:(i*2+1)%7,slide:16}]]),
  every(1022,1226,24,(s,i)=>[[pick(['light','light','twinprop'],i),s,42,{turn:.6,accent:(i*3+2)%7,slide:12}]]),
  ['hangar',1030,64,{turn:.2,accent:4,slide:20}],['hangarc',1080,66,{turn:.1,accent:2,slide:20}],['shed',1118,66,{accent:1,slide:20}],['shed',1142,66,{accent:0,slide:20}],['hangar',1182,66,{accent:3,slide:20}],
  ['fueltruck',1052,9,{turn:PI/2,accent:3,slide:14}],['pushback',1128,9,{turn:PI/2,slide:14}],['bus',1205,8,{turn:PI/2,accent:4,slide:14}],
  // 양 끝의 트인 잔디
  ['windsock',830,5,{slide:12}],['signa',868,4,{turn:.5,slide:10}],['signb',955,5,{turn:.5,slide:12}],['signa',1008,4,{turn:.5,slide:10}],['signc',1262,4,{turn:.5,slide:10}],['signa',1332,4,{turn:.5,slide:10}],['windsock',1300,8,{slide:14}],
  ['fueltruck',938,10,{turn:PI/2,accent:2,slide:22}],['stairs',958,12,{turn:.8,accent:4,slide:22}],['twinprop',984,16,{turn:.6,accent:1,slide:26}],['shed',930,46,{turn:.4,accent:5,slide:30}],['light',965,34,{turn:.6,accent:0,slide:26}],
  every(1246,1440,38,(s,i)=>[[pick(['crowd','bleacher','crowdb'],i),s,pick([9,14],i),{accent:i%6,slide:14}]]),
  ['biplane',792,14,{turn:.6,accent:2,slide:26}],['light',818,16,{turn:.6,accent:4,slide:26}],['warbirds',842,18,{turn:.7,slide:26}],['crowdb',806,6,{slide:16}],['stall',832,34,{accent:1,slide:20}],
  ['warbird',868,24,{turn:.7,accent:1,slide:16}],['jet',900,26,{turn:.7,accent:3,slide:16}],['light',932,22,{turn:.7,accent:5,slide:18}],
  ['heli',1290,20,{turn:.7,accent:1,slide:16}],['heli',1322,20,{turn:.7,accent:2,slide:16}],['heli',1354,20,{turn:.7,accent:4,slide:16}],['firehouse',1392,20,{turn:.4,slide:20}],['firetruck',1370,10,{turn:.6,slide:14}],['firetruck',1384,9,{turn:.6,slide:14}],['radar',1425,28,{slide:18}],
);
// ---- 4. 정비: 문이 열린 격납고, 엔진 정비대, 연료 탱크 ----
const service=list(
  [[1486,0],[1532,1],[1610,4],[1656,2],[1740,3],[1786,0],[1880,1],[1926,2]].map(([s,a])=>['hangar',s,-22,{turn:.3,accent:a,slide:16}]),
  [[1500,2],[1546,3],[1752,1],[1798,5],[1900,4],[1946,0]].map(([s,a],i)=>[i===3?'hangarc':'hangar',s,24,{turn:.35,accent:a,slide:22}]),
  ['tanks',1572,-13,{turn:.2,slide:20}],['tanks',1700,-13,{turn:.2,slide:20}],['tanks',1834,-14,{turn:.2,slide:20}],['tanks',1600,24,{turn:.2,slide:22}],['tanks',1850,20,{turn:.2,slide:22}],
  ['office',1455,-14,{turn:.3,slide:18}],['firehouse',1974,-14,{turn:.4,slide:20}],['firetruck',1952,-6,{turn:.7,slide:14}],['firetruck',1964,-6,{turn:.7,slide:14}],['office',1650,28,{turn:.3,slide:20}],['shed',1690,30,{turn:.4,accent:1,slide:22}],
  every(1476,1970,62,(s,i)=>[['enginestand',s,-pick([4.5,8],i),{turn:.9,accent:i%6,slide:14}]]),every(1500,1970,70,(s,i)=>[['enginestand',s,pick([5,8],i),{turn:.9,accent:(i+2)%6,slide:14}]]),
  every(1508,1960,56,(s,i)=>[[pick(['light','jet','twinprop','warbirds'],i),s,-10,{turn:pick([.5,.9],i),accent:(i+1)%7,slide:14}]]),
  every(1526,1980,48,(s,i)=>[[pick(['twinprop','light','jet','warbirdb','light'],i),s,11,{turn:.7,accent:(i+3)%7,slide:16}]]),
  every(1470,1980,61,(s,i)=>[[pick(['fueltruck','pushback','fueltruck','baggage'],i),s,pick([4,-4],i),{turn:PI/2,accent:i%7,slide:16}]]),
  ['airliner',1716,-14,{turn:.5,accent:1,slide:24}],['radar',1810,-16,{slide:30}],['flood',1590,-14,{slide:14}],['flood',1720,12,{slide:18}],['flood',1868,-14,{slide:14}],['tower',1996,40,{slide:20}],
);
// ---- 5. 전시장: 지어낸 옛 프로펠러기·복엽기·곡예기·헬리콥터와 관람객, 기둥 위의 비행기 ----
const FLEET=['warbird','biplane','warbirdb','heli','warbirds','jet','biplane','warbird','light','heli','warbirdb','twinprop'],show=list(
  ['monument',2296,-17,{turn:.9,accent:3,hard:true,slide:14}],
  every(2020,2440,19,(s,i)=>[[pick(FLEET,i),s,pick([11,14],i),{turn:.75,accent:pick([3,4,2,1,6,0,5],i),slide:14}]]),
  every(2016,2272,19.5,(s,i)=>[[pick(FLEET,i+5),s,-pick([10,13],i),{turn:.75,accent:pick([1,2,4,3,0,5,6],i),slide:14}]]),
  every(2030,2440,42,(s,i)=>[[pick(FLEET,i*5+2),s,31,{turn:.6,accent:pick([2,3,4,1],i),slide:12}]]),
  every(2024,2440,31,(s,i)=>[[pick(['crowd','crowdb'],i),s,4,{slide:6}]]),every(2032,2290,33,(s,i)=>[[pick(['crowdb','crowd'],i),s,-4,{slide:6}]]),
  every(2040,2440,40,(s,i)=>[[pick(['tent','stall','tent'],i),s,45,{accent:i%6,slide:14}]]),every(2030,2280,36,(s,i)=>[[pick(['stall','tent'],i),s,-30,{accent:(i+2)%6,slide:14}]]),
  every(2010,2446,26,(s,i)=>[[ 'feather',s,3.4,{accent:i%7,slide:6,on:true}]]),every(2018,2440,26,(s,i)=>[['feather',s,-3.4,{accent:(i+3)%7,slide:6,on:true}]]),
  every(2040,2440,60,s=>[['bunting',s,3,{on:true,slide:8}]]),every(2060,2440,60,s=>[['bunting',s,-3,{on:true,slide:8}]]),
  ['bleacher',2060,24,{accent:1,slide:14}],['bleacher',2150,24,{accent:2,slide:14}],['bleacher',2250,24,{accent:3,slide:14}],['bleacher',2350,24,{accent:4,slide:14}],['bleacher',2100,-24,{accent:3,slide:14}],['bleacher',2200,-24,{accent:0,slide:14}],
  ['hangar',2046,-46,{turn:.35,accent:2,slide:24}],['hangarc',2130,-48,{turn:.35,accent:3,slide:24}],['hangar',2215,-48,{turn:.35,accent:4,slide:24}],
  ['stand',2400,-14,{accent:1,slide:16}],['stand',2436,-14,{accent:4,slide:16}],['crowd',2340,-8,{slide:14}],['tent',2350,-16,{accent:3,slide:20}],['stall',2378,-14,{accent:1,slide:20}],
  ['windsock',2110,3.6,{slide:12}],['windsock',2308,3.6,{slide:12}],['flood',2170,-20,{slide:14}],['flood',2300,26,{slide:14}],
);
export const FIXED=[...start,...runway,...terminal,...service,...show];

// ---- 활주로와 유도로를 따라가는 것(세계 좌표): [모델, x, z, 방향, {accent}] ----
const on=(r,d,u)=>[r.x+Math.cos(r.a)*d-Math.sin(r.a)*u,r.z+Math.sin(r.a)*d+Math.cos(r.a)*u];
const [A,B]=RUNWAYS;
export const WORLD=[
  // 바깥 활주로 끝에서 이륙을 기다리는 여객기와 그 뒤의 줄
  ['airliner',...on(A,34,0),A.a,{accent:0}],['twinprop',292,-57.5,-.24,{accent:1}],['light',258,-49,-.24,{accent:3}],
  ['airliner',430,115.3,PI+.02,{accent:2}],['airliner',240,111.2,PI+.02,{accent:1}],['twinprop',120,108.7,PI+.02,{accent:4}],['airliner',...on(B,60,0),B.a,{accent:3}],['light',...on(B,420,0),B.a,{accent:4}],
  // 활주로 위를 달리는 비행기와 옆에서 차례를 기다리는 비행기
  ['airliner',...on(A,300,0),A.a+PI,{accent:5}],['jet',...on(A,232,-4),A.a,{accent:3}],['jet',...on(A,212,6),A.a,{accent:2}],
  ['signc',...on(A,190,24),A.a+PI/2+.5,{scale:1.5}],['signb',...on(A,290,24),A.a+PI/2+.5,{scale:1.5}],['signa',...on(A,390,24),A.a+PI/2+.5,{scale:1.5}],['windsock',...on(A,190,-27),2.4,{scale:1.7}],['windsock',...on(A,360,-27),2.4,{scale:1.7}],
  ...every(30,A.length-30,24,(d,i)=>[-1,1].map(k=>['edgelight',...on(A,d,k*(A.width/2+1.6)),A.a,{scale:1.6}])),
  ...every(30,B.length-30,40,(d,i)=>[-1,1].map(k=>['edgelight',...on(B,d,k*(B.width/2+1.6)),B.a,{}])),
  ['papi',...on(A,150,-26),A.a+PI,{}],['papi',...on(A,150,26),A.a+PI,{}],['papi',...on(B,150,-30),B.a+PI,{}],
  ...[24,48,72,96].map(d=>['approach',...on(A,-d,0),A.a+PI,{}]),
];
export const TAXI=STRIPS.filter(r=>r[0]==='taxi');                    // 파란 유도등을 양쪽에 세운다
// 사이를 메우는 작은 것. lat 은 벽 바깥에서부터의 거리. 작은 장식(trim)은 한 번에 끌 수 있다
const S=(name,from,to,count,models,lat,more={})=>({name,from,to,count,models,lat,...more});
export const SCATTER=[
  S('나무',30,2690,120,['tree','tree','pine'],[46,120],{scale:[.8,1.35],tints:[0,1,4],power:.8}),
  S('가까운 나무',790,2440,26,['tree'],[14,46],{scale:[.7,1.05],tints:[0,4]}),
  S('작업자',820,1990,54,['crew','crew','power'],[3,26],{turn:.8,scale:[1,1],paved:true}),
  S('작업자 2',350,800,16,['crew','barrier'],[4,24],{turn:.5,scale:[1,1],paved:true}),
  S('울타리',2005,2445,30,['barrier'],[5,24],{turn:.15,scale:[1,1],paved:true}),
  S('들꽃',330,2010,240,['flowera','flowerb','flowerc'],[1.2,30],{power:1.9,scale:[.9,1.7],tiny:true}),
  S('들꽃 2',2010,2698,70,['flowera','flowerb','flowerc'],[1.2,14],{power:1.6,scale:[.9,1.6],tiny:true}),
  S('풀',0,2698,420,['tuft'],[1,26],{power:1.8,scale:[.8,1.6],tints:[0,1,4],tiny:true}),
];
// 하늘과 지평선. [모델, x, z, 높이, 방향, 크기, 칠]
export const SKYWARD=[
  ['flight',330,-250,96,.25,1.15],['flight',-330,520,118,-.6,1.1],['flight',900,520,130,2.3,1.2],
  ['balloona',560,-150,64,0,1.25],['balloonb',900,60,82,1,1.35],['balloonc',930,430,58,2,1.2],['balloonb',250,640,74,1,1.3],['balloona',-60,690,96,2,1.35],['balloonc',-420,560,66,0,1.2],
  ['balloona',-520,250,60,1,1.2],['balloonb',-500,20,92,1,1.3],['balloonc',-260,-210,70,2,1.25],['balloonb',120,-300,104,0,1.35],['balloonc',330,330,120,0,1.1],
];
// [모델, 가운데에서 거리, 개수, 크기, 엇갈림, 높이]
export const RING=[['peaka',1720,7,1.15,.1,-6],['peakb',1560,7,1.05,.6,-6],['ridgea',1130,8,1.05,.2,-5],['ridgeb',980,8,.95,.7,-5],['woods',560,26,1.1,0,-1.2],['farm',640,9,1.1,.4,-1.2]];
