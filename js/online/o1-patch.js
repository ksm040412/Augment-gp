// 바뀐 값만 보내기. 서버와 화면이 같은 파일을 쓴다. 문자열·수·참거짓·null·배열·일반 객체만 다룬다.
// 모양이 같은 칸은 바뀐 자식만, 모양이 달라진 칸은 {$:새 값}으로 통째로 바꾼다. 같으면 undefined.
const kids=v=>v!==null&&typeof v==='object'?Object.keys(v):null;
export function diff(a,b){
  if(Object.is(a,b))return undefined;
  const p=kids(a),q=kids(b);
  if(!p||!q||Array.isArray(a)!==Array.isArray(b)||p.length!==q.length||q.some(k=>!Object.hasOwn(a,k)))return {$:b};
  const out={};
  for(const k of q){const d=diff(a[k],b[k]);if(d!==undefined)out[k]=d;}
  return Object.keys(out).length?out:undefined;
}
export function patch(a,d){
  if(d===undefined)return a;
  if(Object.hasOwn(d,'$'))return d.$;
  const out=Array.isArray(a)?[...a]:{...a};
  for(const k of Object.keys(d))out[k]=patch(a[k],d[k]);
  return out;
}
