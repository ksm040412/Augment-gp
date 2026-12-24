// 검사 도구용: 연결 하나가 받은 글자·이진 메시지를 순서대로 읽는다.
import {createSnapshotDecoder} from '../../js/online/o1-wire.js';
export function createFrameReader(){
  let decode=null;
  return data=>{
    if(typeof data==='string')return welcome(JSON.parse(data));
    const bytes=data instanceof ArrayBuffer?new Uint8Array(data):data;
    if(bytes[0]===123)return welcome(JSON.parse(new TextDecoder().decode(bytes))); // '{' = JSON을 Buffer로 받은 경우
    const m=decode?.(bytes);if(!m)throw Error('읽을 수 없는 이진 스냅샷');return m;
  };
  function welcome(m){if(m.type==='welcome')decode=createSnapshotDecoder();return m;}
}
