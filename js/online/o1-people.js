// 온라인에서 서로 보여 주는 운전자 정보: 닉네임, 차량 스킨, 헬멧 세 가지뿐이다. 서버와 화면이 함께 쓴다.
// 서버는 받은 값을 여기서 검사하고, 틀린 칸만 기본값으로 바꾼다. 모르는 칸은 버린다.
import {DEFAULT_CAREER_NICKNAME,careerNickname} from '../sim/career.js';
import {GARAGE_LIVERIES,findGarageLivery} from '../sim/garage-liveries.js';
import {GARAGE_HELMETS,findGarageHelmet} from '../sim/garage-helmets.js';
export const DEFAULT_PERSON=Object.freeze({nickname:DEFAULT_CAREER_NICKNAME,livery:GARAGE_LIVERIES[0].id,helmet:GARAGE_HELMETS[0].id});
const nameOf=v=>{try{return careerNickname(v);}catch{return DEFAULT_PERSON.nickname;}};
const idOf=(v,find,base)=>typeof v==='string'&&v.length<=64&&find(v)?.id===v?v:base;
export function cleanPerson(raw){
  const v=raw!==null&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  return Object.freeze({nickname:nameOf(v.nickname),livery:idOf(v.livery,findGarageLivery,DEFAULT_PERSON.livery),helmet:idOf(v.helmet,findGarageHelmet,DEFAULT_PERSON.helmet)});
}
