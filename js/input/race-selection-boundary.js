// The actual 3D selection and the road use separate presses; these listeners
// are installed only for that route. Focus/capture retargeting cannot finish
// a press on the other side of a phase transition.
export function bindRaceSelectionBoundary({ showing, onKey, preparing = () => false }) {
  const keys=new Set(),oldKeys=new Set(),pointers=new Set(),oldPointers=new Set();
  let oldRelease=null,spaceOrigin=null;
  const stop=(e)=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  const samePoint=(e,p)=>Math.hypot(e.clientX-p.x,e.clientY-p.y)<=24;
  const transition=()=>{
    for(const k of keys)oldKeys.add(k);
    for(const p of pointers)oldPointers.add(p);
    spaceOrigin=null;
  };
  window.addEventListener('keydown',e=>{
    keys.add(e.code);
    if(oldKeys.has(e.code)){
      if(e.repeat){stop(e);return;}
      oldKeys.delete(e.code); // genuine new press after a keyup outside this tab
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.repeat&&(showing()||preparing())){stop(e);return;}
    if(!showing())return;
    if(e.code==='Space')spaceOrigin=e.composedPath()[0];
    const handled=onKey(e);
    if(handled)stop(e);else e.stopImmediatePropagation(); // keep the browser's first native button activation
  },true);
  window.addEventListener('keyup',e=>{
    keys.delete(e.code);
    if(oldKeys.delete(e.code)){stop(e);return;}
    if(!showing())return;
    if(e.code==='Space'&&spaceOrigin!==e.composedPath()[0])stop(e);
    else e.stopImmediatePropagation();
    if(e.code==='Space')spaceOrigin=null;
  },true);
  window.addEventListener('pointerdown',e=>{
    oldPointers.delete(e.pointerId); // real fresh press (including an OS-reused pointer ID)
    pointers.add(e.pointerId);
    if(oldRelease&&samePoint(e,oldRelease))oldRelease=null;
  },true);
  const released=e=>{
    pointers.delete(e.pointerId);
    if(!oldPointers.delete(e.pointerId))return;
    oldRelease={x:e.clientX,y:e.clientY,until:performance.now()+700};
    stop(e);
  };
  window.addEventListener('pointerup',released,true);
  window.addEventListener('pointercancel',released,true);
  window.addEventListener('click',e=>{
    if(oldRelease&&(e.detail>0||e.pointerType)&&performance.now()<oldRelease.until&&samePoint(e,oldRelease))stop(e);
  },true);
  window.addEventListener('blur',transition);
  return {transition};
}
