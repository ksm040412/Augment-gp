// 온라인 입장 절차(HTTPS) 한 벌. 방 코드와 연결 주소만 돌려준다.
// 접속 키는 본문으로만 받고 주소·응답·기록에 넣지 않는다.
import { isRoomCode } from './room-host.mjs';
export const ENTRY_PATH='/online/enter', ENTRY_MAX_BYTES=1024;
export const roomPath=code=>'/online/room/'+code;
export function codeOfPath(pathname){
  const m=/^\/online\/room\/([0-9A-F]{8})$/.exec(pathname);return m?m[1]:null;
}
// 실패: {reason}. 성공: {action, code, access}
export function readEntry(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>ENTRY_MAX_BYTES)return {reason:'invalid-message'};
  let m;try{m=JSON.parse(text);}catch{return {reason:'invalid-json'};}
  if(!m||typeof m!=='object'||Array.isArray(m)||!['create','join','resume','probe'].includes(m.action))return {reason:'invalid-message'};
  const code=m.code??null;
  if(['join','resume'].includes(m.action)){if(!isRoomCode(code))return {reason:'invalid-room'};}
  else if(code!==null)return {reason:'invalid-message'};
  return {action:m.action,code,access:m.access};
}
export const entryStatus=reason=>({'invalid-access':403,'forbidden-origin':403,'invalid-room':404,'room-limit':429,'daily-limit':429,
  'not-configured':503,'server-busy':503,'drive-disabled':503,'server-restarted':410,'room-ended':410}[reason]??400);
