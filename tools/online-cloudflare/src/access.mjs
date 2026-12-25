// 허용 출처와 접속 키. 경기 방은 키 없이 들어가고, 키는 연결 시험과 비상 스위치에만 쓴다.
// 키 값은 Cloudflare 비밀 값에만 있다. 키가 없어도 경기는 열린다.
import { createO0TransportConfig } from '../../online-o0/config.mjs';
export const GAME_ORIGIN='https://ksm040412.github.io'; // 공식 게임 주소(GitHub Pages). 이 서버 자신의 주소와 이것만 받는다
export const acceptsOrigin=(origin,self)=>origin===self||origin===GAME_ORIGIN;
// 키가 저장되지 않았거나 형식이 틀리면 null이다.
export function keyCheck(env,self){
  try{return createO0TransportConfig({bindHost:'0.0.0.0',publicOrigin:self,accessToken:env.ONLINE_ACCESS_KEY}).verifyAccess;}catch{return null;}
}
// 반복 제한에 쓰는 '같은 사람' 기준은 접속한 인터넷 주소다. IPv6는 한 집이 통째로 받는 앞 64비트까지만 본다.
export function clientOf(request){
  const ip=(request.headers.get('CF-Connecting-IP')??'').trim().toLowerCase();
  if(!ip.includes(':'))return ip||'unknown';
  if(ip.startsWith('::ffff:')&&ip.includes('.'))return ip.slice(7);
  const [head,tail='']=ip.split('::'),left=head?head.split(':'):[],right=tail?tail.split(':'):[];
  const full=ip.includes('::')?[...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right]:left;
  return full.slice(0,4).map(v=>v.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}
