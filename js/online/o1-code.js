// 방 코드 규칙 한 벌. 서버와 화면이 함께 쓴다. 브라우저 기능을 쓰지 않는다.
// 헷갈리는 0·1·I·L·O·U를 뺀 30글자 8자리다. 경우의 수 약 6,561억(제안).
export const CODE_CHARS='23456789ABCDEFGHJKMNPQRSTVWXYZ',CODE_LENGTH=8;
const SHAPE=new RegExp('^['+CODE_CHARS+']{'+CODE_LENGTH+'}$');
export const isRoomCode=v=>typeof v==='string'&&SHAPE.test(v);
export const showCode=code=>code.slice(0,4)+'-'+code.slice(4);
// 사람이 적거나 붙여 넣은 글에서 코드를 읽는다. 초대 링크를 통째로 붙여 넣어도 된다. 읽을 수 없으면 null.
export function readCode(text){
  if(typeof text!=='string'||text.length>400)return null;
  const link=/#room=([^&\s]*)/i.exec(text);
  const code=(link?link[1]:text).replace(/[\s-]/g,'').toUpperCase();
  return isRoomCode(code)?code:null;
}
// 주소의 # 뒤는 서버로 전송되지 않는다. 초대 링크가 아니면 undefined, 망가진 링크면 null.
export const codeOfHash=hash=>/^#room=/i.test(hash??'')?readCode(hash):undefined;
export const inviteLink=(page,code)=>{const u=new URL(page);u.search='';u.hash='room='+code;return u.href;};
