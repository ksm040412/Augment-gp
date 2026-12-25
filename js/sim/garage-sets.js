// Matched cosmetics share a prerequisite, never an equipment slot or a claim ID.
export const sets=[
 ['bubblegum','basic',['#FF619F','#65F5D3','#FFFFFF','#BD245D'],'민트 미러','#42ccb2',null,'핑크 버블 사이로 번지는 민트와 흰색 원.'],
 ['retro-sunset','basic',['#FFF1CF','#FF8B17','#DE3425','#60241D'],'앰버','#db782b',null,'크림색 바탕에 노을빛 삼색 띠.'],
 ['citrus','rare',['#FFEE12','#11151B','#FFFFFF','#CDFF32'],'레몬 미러','#e1ce22',7,'레몬빛 조각과 검은색 반원.'],
 ['checkered','rare',['#191C24','#FFFFFF','#B7C7DA','#525869'],'흑진주','#515872',['a21',1,'공식 시즌 정상 완주'],'뒤로 갈수록 흩어지는 흑백 체커.'],
 ['tidal','rare',['#102658','#1479CF','#3BE0ED','#FFFFFF'],'라군 블루','#2199cc',['a19',10,'서로 다른 공식 서킷 10곳에서 완주'],'남색 바다 위 겹겹이 부서지는 파도.'],
 ['sakura-night','epic',['#261948','#FF70AE','#FFDFEA','#9554BB'],'벚꽃 미러','#df669d',15,'밤하늘에 흩날리는 분홍 겹벚꽃.'],
 ['prism','legendary',['#F7F6FF','#8DF5E9','#BFACFF','#FFBCDB'],'오팔','#97a4ee',['a20',10,'서로 다른 공식 서킷 10곳에서 우승'],'시선에 따라 청록, 보라, 분홍으로 빛나는 진주 결정.'],
 ['dragon','legendary',['#11131D','#B41030','#FFCF62','#FF3541'],'불꽃 골드','#e29836',['a23',3,'공식 시즌 종합 우승 3회'],'검정과 진홍 비늘을 감싼 황금 테두리.']
];
export function setRows(helmet,free,level,award){
 return sets.map(([id,tier,colors,visor,,goal,text])=>[
   (helmet?'helmet-':'')+id,id.replaceAll('-',' ').toUpperCase(),tier,colors,...(helmet?[visor]:[]),
   goal===null?free():Array.isArray(goal)?award(...goal):level(goal),text
 ]);
}
