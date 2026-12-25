// 온라인 입장 절차(HTTPS) 한 벌. 방 코드와 연결 주소만 돌려준다.
// 접속 키는 본문으로만 받고 주소·응답·기록에 넣지 않는다.
import { isRoomCode } from '../../js/online/o1-code.js';
import { WIRE_VERSION } from '../../js/online/o1-wire.js';
export const ENTRY_PATH='/online/enter', ENTRY_MAX_BYTES=1024;
export const roomPath=code=>'/online/room/'+code;
export function codeOfPath(pathname){
  const m=/^\/online\/room\/([^/]+)$/.exec(pathname);return m&&isRoomCode(m[1])?m[1]:null;
}
// 실패: {reason}. 성공: {action, code, access, closed}
// 방에 들어가는 요청은 화면의 형식 버전을 먼저 본다. 옛 화면은 방을 차지하기 전에 새로 고침 안내를 받는다.
export function readEntry(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>ENTRY_MAX_BYTES)return {reason:'invalid-message'};
  let m;try{m=JSON.parse(text);}catch{return {reason:'invalid-json'};}
  if(!m||typeof m!=='object'||Array.isArray(m)||!['create','join','resume','probe','switch'].includes(m.action))return {reason:'invalid-message'};
  const code=m.code??null;
  if(['join','resume'].includes(m.action)){if(!isRoomCode(code))return {reason:'invalid-room'};}
  else if(code!==null)return {reason:'invalid-message'};
  if(['create','join','resume'].includes(m.action)&&m.wire!==WIRE_VERSION)return {reason:'wire-version'};
  if(m.action==='switch'&&![undefined,true,false].includes(m.closed))return {reason:'invalid-message'};
  return {action:m.action,code,access:m.access,...(m.closed===undefined?{}:{closed:m.closed})};
}
export const entryStatus=reason=>({'invalid-access':403,'forbidden-origin':403,'invalid-room':404,'room-full':409,'wire-version':409,'too-many-tries':429,'too-many-rooms':429,'rooms-closed':503,'room-limit':429,'daily-limit':429,
  'not-configured':503,'server-busy':503,'drive-disabled':503,'server-restarted':410,'room-ended':410}[reason]??400);
