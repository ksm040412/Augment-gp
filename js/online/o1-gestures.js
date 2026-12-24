// 온라인 주행 화면의 확대 막기. 싱글과 같은 blockPageGestures를 쓰고, 두 손가락 움직임은 스크롤 칸 안에서도 막는다.
import {blockPageGestures} from '../input/dom-bindings.js';
export function blockO1Zoom(){
  blockPageGestures();
  const stop=e=>{if(e.cancelable)e.preventDefault();};
  document.addEventListener('touchmove',e=>{if(e.touches.length>1)stop(e);},{passive:false});
  for(const type of ['gesturechange','gestureend'])document.addEventListener(type,stop,{passive:false});
}
