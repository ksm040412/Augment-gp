// AG06 separately mountable presentation. Application physics, WebGL
// cameras, control devices and clocks remain owned by the existing race view.
import { createAG06Hud } from './ag06-hud.js';
import { createAG06Menu } from './ag06-menu.js?v=nav1';
import { createAG06OwnedHud, createAG06OwnedDetails, readAG06Owned, recordAG06Receipt } from './ag06-augments.js';
export { ag06Settings, acceptedAG06Setting, ag06Telemetry } from './ag06-race-state.js';
export { readAG06Owned, recordAG06Receipt };

export async function acquireAG06Styles(){
  const names=['ag06-hud.css','ag06-menu.css','ag06-augments.css'];
  const links=[];
  const release=()=>{for(const link of links)link.remove();};
  try{
    await Promise.all(names.map(name=>new Promise((resolve,reject)=>{
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href=new URL('../../css/'+name,import.meta.url).href;
      links.push(link);
      link.onload=resolve;
      link.onerror=()=>reject(new Error('AG06 stylesheet missing: '+name));
      document.head.append(link);
    })));
    return release;
  }catch(e){release();throw e;}
}

export function mountAG06({root,visual,onResume,onSetting,onRestart,onReturn,onMain,onPage,menuOptions}) {
  root.classList.add('ag06');
  const hud=createAG06Hud({root,...visual});
  const owned=createAG06OwnedHud(hud.ownedNode);
  const menu=createAG06Menu({host:root,onResume,onSetting,onRestart,onReturn,onMain,onPage,createDetails:createAG06OwnedDetails,...menuOptions});
  return {hud,owned,menu};
}
