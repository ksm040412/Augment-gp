// 이 기기의 온라인 번호표 보관. 온라인 파일 가운데 브라우저 저장소를 쓰는 곳은 여기 하나뿐이고, 이 열쇠 말고는 읽거나 지우지 않는다.
// 번호표는 비밀번호와 같다. 주소·화면·기록·진단 글에 넣지 않는다. 싱글 기록과는 이어져 있지 않다.
export const ONLINE_ID_KEY='augment-gp.online-id.v1';
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const browser=()=>{try{return globalThis.localStorage??null;}catch{return null;}};
export function createIdStore(storage=browser()){
  const read=()=>{try{const v=JSON.parse(storage.getItem(ONLINE_ID_KEY))?.token;return typeof v==='string'&&TOKEN.test(v)?v:null;}catch{return null;}};
  return {
    // 다른 탭에서 바뀌었을 수 있으므로 쓸 때마다 새로 읽는다.
    read,
    save(token){try{storage.setItem(ONLINE_ID_KEY,JSON.stringify({token}));}catch{}return read()===token;},
    clear(token){if(read()===token)try{storage.removeItem(ONLINE_ID_KEY);}catch{}},
    // 서버가 이 기기를 끊었다. 번호표는 버리고, 나중에 화면을 열었을 때 이유를 알릴 수 있게 표시만 남긴다.
    drop(token){if(read()===token)try{storage.setItem(ONLINE_ID_KEY,'{"lost":true}');}catch{}},
    lost(){try{return JSON.parse(storage.getItem(ONLINE_ID_KEY))?.lost===true;}catch{return false;}},
    // 저장이 막힌 브라우저에서는 ID를 만들지 않는다. 화면을 닫는 순간 되찾을 수 없는 ID가 되기 때문이다.
    works(){const probe=ONLINE_ID_KEY+'.probe';try{storage.setItem(probe,'1');const ok=storage.getItem(probe)==='1';storage.removeItem(probe);return ok;}catch{return false;}},
  };
}
