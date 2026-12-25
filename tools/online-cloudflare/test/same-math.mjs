// 검사 전용. V8 판마다 마지막 자리가 다를 수 있는 Math 함수를 사칙연산만 쓰는 같은 함수로 잠시 바꾼다(사칙연산과 sqrt는 어디서나 같은 비트).
// 이 상태에서 Node와 workerd 결과가 비트까지 같으면, 평소의 차이는 수학 함수 마지막 자리에서만 온 것이다. 제품은 쓰지 않는다.
const PI=Math.PI,LN2=Math.LN2;
const wrap=x=>x-Math.round(x/(2*PI))*2*PI;
const series=(x,term,n)=>{let sum=term;for(let i=n;i<n+30;i+=2){term*=-x*x/(i*(i+1));sum+=term;}return sum;};
const sin=x=>{x=wrap(x);return series(x,x,2);},cos=x=>series(wrap(x),1,1);
// 반각으로 두 번 줄인 뒤 급수
const atan=x=>{let k=1;for(;k<4;k*=2)x=x/(1+Math.sqrt(1+x*x));let sum=0,p=x;for(let i=1;i<60;i+=2,p*=-x*x)sum+=p/i;return sum*k;};
const atan2=(y,x)=>x>0?atan(y/x):x<0?(y<0||Object.is(y,-0)?atan(y/x)-PI:atan(y/x)+PI):y>0?PI/2:y<0?-PI/2:Object.is(x,-0)?(Object.is(y,-0)?-PI:PI):y;
const exp=x=>{if(x>709)return Infinity;if(x<-745)return 0;const k=Math.round(x/LN2),r=x-k*LN2;let t=1,sum=1;for(let i=1;i<25;i++){t*=r/i;sum+=t;}for(let i=0;i<Math.abs(k);i++)sum=k>0?sum*2:sum/2;return sum;};
const log=x=>{if(!(x>0)||x===Infinity)return x===0?-Infinity:x===Infinity?x:NaN;let k=0;while(x>1.5){x/=2;k++;}while(x<.75){x*=2;k--;}const u=(x-1)/(x+1);let p=u,sum=0;for(let i=1;i<60;i+=2,p*=u*u)sum+=p/i;return 2*sum+k*LN2;};
const tanh=x=>{if(Math.abs(x)>20)return Math.sign(x);if(Math.abs(x)<1e-3)return x-x*x*x/3;const e=exp(2*x);return (e-1)/(e+1);};
const hypot=(...v)=>{let sum=0;for(const x of v)sum+=x*x;return Math.sqrt(sum);};
export const SAME={sin,cos,atan,atan2,exp,log,tanh,hypot};
export function withSameMath(run){
  const old=Object.fromEntries(Object.keys(SAME).map(k=>[k,Math[k]]));
  Object.assign(Math,SAME);try{return run();}finally{Object.assign(Math,old);}
}
