// workerd에는 node:test 실행기가 없다. 기존 검사 파일이 쓰는 기능만 같은 이름으로 준다.
export const registered=[];
export function test(name,fn){registered.push({name,fn});}
export default test;
export async function runAll(){
  const out=[];
  for(const {name,fn} of registered){
    const undo=[],notes=[];const from=Date.now();
    const real=globalThis.setInterval,realClear=globalThis.clearInterval;
    const t={after:f=>undo.push(f),diagnostic:v=>notes.push(v),mock:{timers:{list:[],
      enable(){this.list=[];globalThis.setInterval=(f,ms)=>{const x={f,ms,left:ms};this.list.push(x);return x;};
        globalThis.clearInterval=x=>{const i=this.list.indexOf(x);if(i>=0)this.list.splice(i,1);else realClear(x);};
        undo.push(()=>{globalThis.setInterval=real;globalThis.clearInterval=realClear;});},
      tick(ms){for(const x of [...this.list]){x.left-=ms;while(x.left<=0&&this.list.includes(x)){x.left+=x.ms;x.f();}}}}}};
    let error=null;
    try{await fn(t);}catch(e){error=String(e?.stack??e);}
    for(const f of undo.reverse())try{await f();}catch(e){error??='정리 실패: '+String(e?.stack??e);}
    out.push({name,ok:!error,error,notes,ms:Date.now()-from});
  }
  return out;
}
