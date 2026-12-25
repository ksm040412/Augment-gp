import {setRows} from './garage-sets.js';
// Cosmetic definitions; these numbers describe only verified career unlocks.
const free=()=>({type:'free',target:1,label:'기본 제공'});
const level=n=>({type:'level',target:n,label:'드라이버 레벨 '+n});
const award=(achievementId,target,label)=>({type:'achievement',achievementId,target,label});
const rows=[
 ['helmet-original','AG ORIGINAL','basic',['#00CCCA','#F4F7FA','#16232A','#B7D1D7'],'실버 미러',free(),'화이트 중심선과 AG 크레스트, 카본 턱 마감.'],
 ['polar','POLAR','basic',['#F4F7FA','#C6D3DB','#17BEBB','#ABDAEC'],'아이스 블루',free(),'빙백색 등판 위의 각진 옅은 회색 조각.'],
 ['midnight','MIDNIGHT','basic',['#151A22','#26343B','#00CCCA','#40505A'],'스모크',free(),'무광 먹색과 탄소 패턴을 잇는 가는 청록선.'],
 ['redline','REDLINE','rare',['#AF1537','#1C1D27','#FF5254','#A8324E'],'레드 미러',level(2),'진홍색 사선이 셸 뒤로 흐르는 스프린트 도장.'],
 ['voltage','VOLTAGE','rare',['#176BFF','#142D69','#DDFAFF','#2C88D7'],'블루 미러',level(4),'청백색 번개의 분기와 푸른 반사면.'],
 ['inferno','INFERNO','rare',['#FF7518','#291C22','#FFB626','#E1973D'],'골드 오렌지',award('a16',1,'공식 경기 단독 최속 랩 최초 달성'),'각진 화염의 끝이 관자에서 뒤통수까지 이어진다.'],
 ['emerald','EMERALD','rare',['#007653','#F1F6EA','#CEA851','#428978'],'그린 미러',award('a13',10,'공식 확정 추월 누적 10회'),'골드 핀스트라이프와 흰색 후방 번호 패널.'],
 ['supernova','SUPERNOVA','epic',['#6436CE','#AD3286','#8CE8EC','#A199D3'],'오로라',level(8),'보라와 마젠타가 겹치는 방사형 별빛.'],
 ['phantom','PHANTOM','epic',['#AEBCCB','#485763','#ECF4F6','#293941'],'다크 미러',award('a11',3,'같은 시즌 3연승'),'비대칭 은회색 장갑판을 닮은 표면 분할.'],
 ['venom','VENOM','epic',['#BEF232','#182126','#798A43','#BCDD49'],'라임 미러',award('a09',10,'공식 경기 누적 10승'),'라임색 송곳니가 바이저 양쪽으로 내려온다.'],
 ['crown','CROWN','legendary',['#D9AD53','#20232A','#F6DB92','#C79C48'],'골드 미러',award('a22',1,'첫 시즌 종합 우승'),'챔피언 왕관, 측면 월계수와 샴페인 골드 바이저.'],
 ['ascension','ASCENSION','legendary',['#101726','#00CCCA','#E3BA60','#90CED8'],'프리즘',award('a30',1,'어려움 난이도 시즌 종합 우승'),'비대칭 결정체와 청록·금색 AG 모노그램.'],
 ...setRows(true,free,level,award)
];
export const GARAGE_HELMETS=Object.freeze(rows.map(([id,name,tier,colors,visor,condition,description])=>
 Object.freeze({id,name,tier,colors:Object.freeze(colors),visor,condition:Object.freeze(condition),description})));
const index=new Map(GARAGE_HELMETS.map(row=>[row.id,row]));
export const findGarageHelmet=id=>index.get(id)??GARAGE_HELMETS[0];
