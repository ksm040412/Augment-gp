import {setRows} from './garage-sets.js';
// Cosmetic catalogue only. Persistent state contains stable IDs, never performance data.
const free=()=>({type:'free',target:1,label:'기본 제공'});
const level=n=>({type:'level',target:n,label:'드라이버 레벨 '+n});
const award=(achievementId,target,label)=>({type:'achievement',achievementId,target,label});
const rows=[
 ['original','AG ORIGINAL','basic',['#00CCCA','#F6F7F8','#078F95','#66FCED'],free(),'청록 차체와 화이트 크라운. 공식 AG07 원형 그대로.'],
 ['arctic-white','ARCTIC WHITE','basic',['#F4F7FA','#182A33','#00CCC5','#8CB8C4'],free(),'빙백색 차체를 가르는 얇은 청록선과 검은 윙.'],
 ['carbon-black','CARBON BLACK','basic',['#15191E','#334149','#00DDD2','#79979E'],free(),'무광 흑연 패널 위에 절제된 직조 무늬와 청록 엣지.'],
 ['crimson-edge','CRIMSON EDGE','rare',['#DC2445','#191923','#FAF1ED','#811536'],level(3),'진홍색 노즈와 사이드포드를 자르는 세 개의 검은 칼날.'],
 ['electric-blue','ELECTRIC BLUE','rare',['#176BFF','#102B64','#48F3FF','#C4D9E8'],level(5),'코발트 블루 도장과 시안색 방전 궤적.'],
 ['solar-flare','SOLAR FLARE','rare',['#FF7518','#241B20','#FFD84C','#BB391A'],award('a07',1,'공식 경기 첫 포디움'),'오렌지 보디와 뒤로 흩어지는 황금색 분사선.'],
 ['jade-racing','JADE RACING','rare',['#006B50','#073F33','#D8AF5F','#F5F6EE'],award('a02',10,'공식 경기 10회 완주'),'옥색 패널과 골드 핀스트라이프, 흰색 번호판.'],
 ['nebula','NEBULA','epic',['#713BFF','#271449','#E952CE','#42ECE9'],level(10),'자주색과 시안색 삼각 평면이 겹치는 성운 그래픽.'],
 ['ghost','GHOST','epic',['#B9C4D0','#4C5969','#EEF4F7','#80939F'],award('a08',1,'공식 경기 첫 우승'),'은회색 기체를 분할하는 낮은 대비의 스텔스 패널.'],
 ['apex-hunter','APEX HUNTER','epic',['#161E21','#354339','#CBFF00','#EBF4BD'],award('a14',100,'공식 추월 100회'),'전진 방향으로 정렬된 형광 라임 화살촉.'],
 ['world-champion','WORLD CHAMPION','legendary',['#D9AD53','#171C23','#F7DC90','#9F783E'],award('a22',1,'시즌 첫 종합 우승'),'샴페인 골드 엔드플레이트와 검은 새시 위 월계수.'],
 ['augment-legend','AUGMENT LEGEND','legendary',['#101726','#164856','#00D5C7','#E3B75B'],award('a24',10,'한 시즌 10경기 전승'),'미드나이트 네이비, 금색 AG 모노그램과 청록 결정체.'],
 ...setRows(false,free,level,award)
];
export const GARAGE_LIVERIES=Object.freeze(rows.map(([id,name,tier,colors,condition,description])=>
 Object.freeze({id,name,tier,colors:Object.freeze(colors),condition:Object.freeze(condition),description})));
const index=new Map(GARAGE_LIVERIES.map(row=>[row.id,row]));
export function findGarageLivery(id){return index.get(id)??GARAGE_LIVERIES[0];}
