// 온라인 스냅샷의 작은 이진 형식. 서버와 화면이 같은 파일을 쓴다. 규칙이나 화면은 모른다.
// 매번 바뀌는 차 상태는 고정 칸에 담고, 순위·랩·파손처럼 가끔 바뀌는 값은 바뀐 것만 뒤에 JSON으로 붙인다.
// WebSocket은 순서를 지키므로 '바뀐 것만' 보내도 안전하다. 연결할 때마다 새 부호기로 전체를 한 번 보낸다.
export const WIRE_VERSION=5; // 형식을 바꾸거나 카드·시너지 규칙을 바꾸면 반드시 올린다(5 = 규칙 3). 다르면 서버와 화면이 서로 거절한다.
const HEAD=15, ROW=17, INPUT=4, OWN=10;
const KEY=1, SLOW=2;                                              // 머리 깃발
const LAUNCHED=1, AWAIT=2, SPIN=4, DONE=8, GRASS=16, INPUTS=32;   // 차 깃발
const TOP=['phase','seq','lights','go','deadline','seats'];
const PUBLIC=['lap','rank','recoveries','contacts','impactTick','damage'];
const NONE=0xffff, STEP=256, YAW=4000;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const i16=v=>clamp(Math.round(v),-32767,32767);
const mm=v=>{const n=Math.round(v*1000);if(!Number.isFinite(n)||Math.abs(n)>0x7fffff)throw new RangeError('wire position');return n;};
const put24=(d,at,n)=>{d.setInt16(at,n>>8);d.setUint8(at+2,n&255);};
const get24=(d,at)=>d.getInt16(at)*256+d.getUint8(at+2);

// 접속 하나에 하나. selfId의 차에만 예측 보정에 필요한 나머지 값을 싣는다.
export function createSnapshotEncoder(selfId){
  let roster=null,top={},rows=new Map();const text=new TextEncoder();
  const changed=(store,key,value)=>{const s=JSON.stringify(value??null);if(store[key]===s)return false;store[key]=s;return true;};
  return function encode(m){
    const ids=m.cars.map(c=>c.id),first=!roster||ids.length!==roster.length||ids.some(id=>!roster.includes(id));
    if(first){roster=[...ids].sort();top={};rows=new Map(roster.map(id=>[id,{}]));}
    const self=roster.indexOf(selfId);if(self<0)throw new Error('wire self');
    const people=new Set((m.seats??[]).map(s=>s.carId)),byId=new Map(m.cars.map(c=>[c.id,c]));
    const slow={};
    for(const k of TOP)if(changed(top,k,m[k]))(slow.t??={})[k]=m[k]??null;
    for(const [i,id] of roster.entries()){
      const c=byId.get(id),store=rows.get(id);let out=null;
      for(const k of PUBLIC)if(changed(store,k,c[k]))(out??={})[k]=c[k];
      if(i===self){
        const repair=c.repair?{...c.repair,remainingMeters:undefined}:null;
        if(changed(store,'repair',repair))(out??={}).repair=repair;
        if(changed(store,'params',c.params))(out??={}).params=c.params??null;
        if(changed(store,'plan',c.plan))(out??={}).plan=c.plan??null; // 8대: 예측용 수치표 (o1-drive-plan.js)
      }
      if(out)(slow.c??={})[i]=out;
    }
    if(first)slow.ids=roster;
    const tail=Object.keys(slow).length?text.encode(JSON.stringify(slow)):null;
    const inputs=roster.filter(id=>people.has(id)||id===selfId).length;
    const size=HEAD+roster.length*ROW+inputs*INPUT+OWN,out=new Uint8Array(size+(tail?.length??0)),d=new DataView(out.buffer);
    d.setUint8(0,WIRE_VERSION);d.setUint8(1,(first?KEY:0)|(tail?SLOW:0)|self<<4);
    d.setUint32(2,m.tick);d.setFloat64(6,m.serverNow);d.setUint8(14,roster.length);
    let at=HEAD;
    for(const id of roster){
      const c=byId.get(id),input=people.has(id)||id===selfId;
      d.setUint8(at,(c.launched?LAUNCHED:0)|(c.awaitRelease?AWAIT:0)|(c.spinning?SPIN:0)|(c.done?DONE:0)|(c.surface==='grass'?GRASS:0)|(input?INPUTS:0));
      put24(d,at+1,mm(c.x));put24(d,at+4,mm(c.y));d.setInt16(at+7,i16(c.heading/Math.PI*32767));
      d.setInt16(at+9,i16(c.vx*STEP));d.setInt16(at+11,i16(c.vy*STEP));d.setInt16(at+13,i16(c.steer*32767));d.setInt16(at+15,i16(c.yaw*YAW));
      at+=ROW;
      if(input){d.setInt16(at,i16(c.input.steer*32767));d.setUint8(at+2,Math.round(c.input.throttle*255));d.setUint8(at+3,Math.round(c.input.brake*255));at+=INPUT;}
    }
    const own=byId.get(selfId),left=own.repair?.remainingMeters??null;
    d.setInt32(at,own.ack);d.setUint16(at+4,own.idx<0?NONE:own.idx);
    d.setUint16(at+6,clamp(Math.round(own.reverseHold*1000),0,NONE));d.setUint16(at+8,left===null?NONE:Math.min(NONE-1,left));
    if(tail)out.set(tail,size);
    return out;
  };
}

// 받은 바이트를 예전 JSON 스냅샷과 같은 모양으로 되돌린다. 형식 버전이 다르거나 내용이 깨졌으면 null.
export function createSnapshotDecoder(){
  let roster=null,top={},rows=[];const text=new TextDecoder();
  return function decode(buffer){
    const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
    if(bytes.length<HEAD||bytes[0]!==WIRE_VERSION)return null;
    try{
      const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),flags=d.getUint8(1),self=flags>>4,count=d.getUint8(14);
      if(!(flags&KEY)&&!roster)return null;
      const cars=[];let at=HEAD;
      for(let i=0;i<count;i++){
        const f=d.getUint8(at),vx=d.getInt16(at+9)/STEP,vy=d.getInt16(at+11)/STEP;
        const c={id:null,x:get24(d,at+1)/1000,y:get24(d,at+4)/1000,heading:d.getInt16(at+7)/32767*Math.PI,speed:Math.hypot(vx,vy),vx,vy,
          steer:d.getInt16(at+13)/32767,yaw:d.getInt16(at+15)/YAW,surface:f&GRASS?'grass':'asphalt',
          launched:!!(f&LAUNCHED),awaitRelease:!!(f&AWAIT),spinning:!!(f&SPIN),done:!!(f&DONE)};
        at+=ROW;
        if(f&INPUTS){c.input={steer:d.getInt16(at)/32767,throttle:d.getUint8(at+2)/255,brake:d.getUint8(at+3)/255};at+=INPUT;}
        cars.push(c);
      }
      const own=cars[self],idx=d.getUint16(at+4),left=d.getUint16(at+8);
      Object.assign(own,{ack:d.getInt32(at),idx:idx===NONE?-1:idx,reverseHold:d.getUint16(at+6)/1000});at+=OWN;
      if(flags&SLOW){
        const s=JSON.parse(text.decode(bytes.subarray(at)));
        if(flags&KEY){roster=s.ids;top={};rows=roster.map(()=>({}));}
        Object.assign(top,s.t);for(const [i,v] of Object.entries(s.c??{}))Object.assign(rows[i],v);
      }
      if(roster.length!==count)return null;
      cars.forEach((c,i)=>{const {params,plan,repair,...rest}=rows[i];Object.assign(c,rest,{id:roster[i]});
        if(i===self){c.repair=repair?{...repair,remainingMeters:left===NONE?null:left}:null;if(params)c.params=params;if(plan)c.plan=plan;}});
      return {type:'snapshot',tick:d.getUint32(2),serverNow:d.getFloat64(6),...top,cars:cars.sort((a,b)=>a.rank-b.rank)};
    }catch{return null;}
  };
}
