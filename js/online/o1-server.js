// 온라인 서버 주소. 배포 파일에서 외부 주소를 적을 수 있는 곳은 이 줄 하나뿐이다(tests/static.test.mjs가 검사).
// Cloudflare에서 받은 주소만 적는다. 비어 있으면 멀티플레이 화면이 '아직 설정되지 않았다'고 안내한다.
export const ONLINE_SERVER='https://augment-gp-online.smk040412.workers.dev';
const local=name=>['localhost','127.0.0.1','[::1]'].includes(name);
// 공식 게임 주소(GitHub Pages)에서 열면 위 서버로, 서버가 직접 준 화면이나 내 컴퓨터 시험 화면이면 그 주소 그대로 연결한다.
export function serverFor(page,server=ONLINE_SERVER){
  const u=new URL(page);
  if(u.hostname.endsWith('.github.io'))return server?server.replace(/^https:/,'wss:')+'/':'';
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&local(u.hostname)))return '';
  return (u.protocol==='https:'?'wss://':'ws://')+u.host+'/';
}
