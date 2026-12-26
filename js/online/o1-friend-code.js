// 친구 코드와 백업 코드의 모양. 서버와 화면이 함께 쓴다. 브라우저 기능을 쓰지 않는다.
// 글자는 방 코드와 같은 30글자(헷갈리는 0·1·I·L·O·U 제외)다. 길이는 제안이다.
// 친구 코드 8자리는 공개 이름표라 이것만으로는 아무것도 할 수 없다. 백업 코드 24자리(약 118비트)는 비밀이다.
import {CODE_CHARS} from './o1-code.js';
export const FRIEND_LENGTH=8,BACKUP_LENGTH=24;
const shape=n=>new RegExp('^['+CODE_CHARS+']{'+n+'}$'),FRIEND=shape(FRIEND_LENGTH),BACKUP=shape(BACKUP_LENGTH);
const groups=code=>code.match(/.{4}/g).join('-');
export const showFriendCode=code=>'AGP-'+groups(code);
export const showBackupCode=code=>'AGB-'+groups(code);
// 사람이 적거나 붙여 넣은 글을 읽는다. 앞 글자(AGP·AGB)는 길이로 구분하므로 빼고 적어도 된다. 읽을 수 없으면 null.
function read(text,prefix,length,ok){
  if(typeof text!=='string'||text.length>400)return null;
  let v=text.replace(/[\s-]/g,'').toUpperCase();
  if(v.length===length+prefix.length&&v.startsWith(prefix))v=v.slice(prefix.length);
  return ok.test(v)?v:null;
}
export function readFriendCode(text){
  const link=typeof text==='string'?/#friend=([^&\s]*)/i.exec(text):null;
  return read(link?link[1]:text,'AGP',FRIEND_LENGTH,FRIEND);
}
export const readBackupCode=text=>read(text,'AGB',BACKUP_LENGTH,BACKUP);
// 주소의 # 뒤는 서버로 전송되지 않는다. 친구 링크가 아니면 undefined, 망가진 링크면 null.
export const friendOfHash=hash=>/^#friend=/i.test(hash??'')?readFriendCode(hash):undefined;
export const friendLink=(page,code)=>{const u=new URL(page);u.search='';u.hash='friend='+showFriendCode(code);return u.href;};
