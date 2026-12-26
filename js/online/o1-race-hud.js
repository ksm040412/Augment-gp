// Presentation adapter only. No race creation, solo controllers or storage reads.
// Rank, lap and flags are the server row; speed/map follow the same displayed poses as the 3D scene.
import {createAG06Hud} from '../ui/ag06-hud.js';
import {createRaceMinimap} from '../ui/race-minimap.js';
import {mountPaceRibbons} from '../ui/ag07-presentation.js';

export function mountO1RaceHud({root,track,selfId,rivalIds,humanId,laps}){
  const slot=root.querySelector('#o1-map'),rear=root.querySelector('#o1-rear');
  const cars=[{id:selfId,isPlayer:true,finished:false},...rivalIds.map(id=>({id,isPlayer:false,finished:false}))],eight=cars.length===8;
  const map=createRaceMinimap(track,{cars});
  map.node.querySelector('svg').setAttribute('aria-label',track.name+' 미니맵. 화살표는 내 차, 원은 '+(eight?'상대와 AI 차':'상대방')+', S/F는 출발·결승선.');
  const rivalTitle=map.node.querySelector('[data-car-id="'+humanId+'"] title');
  const title=document.createElement('span');title.className='ag07-race-type';title.textContent=eight?'ONLINE · 2명 + AI 6대':'ONLINE · 2인 대전';
  map.node.querySelector('.race-minimap__header').replaceChildren(title);
  slot.replaceChildren(map.node);
  const hud=createAG06Hud({root,minimapNode:slot,rearSlot:rear,trackName:track.name});
  const pace=mountPaceRibbons(root);
  return {
    ownedNode:hud.ownedNode,
    setRival(name){rivalTitle.textContent=name+' 차량';},
    // 미니맵은 싱글처럼 3D 화면과 같은 장마다 옮긴다.
    move(p,rivalPoses){map.update(p,rivalPoses,false);},
    update(p,rivalPoses,state){
      cars[0].finished=!!p.done;rivalPoses.forEach((r,i)=>{cars[i+1].finished=!!r.done;});
      const grid=!state.go,max=laps(),lap=p.done?max:Number.isInteger(p.lap)?Math.min(max,p.lap+1):null;
      hud.update({view:state.view,lap,maxLaps:max,rank:p.rank,total:cars.length,
        tick:state.tick,grid,locked:!p.launched,finished:!!p.done,spin:!!p.spinning,recoveries:p.recoveries,
        speed:Math.abs(p.speed??0)*3.6});
      pace.update(state.phase==='RACING'&&state.go,p.speed??0);
    },
    destroy(){hud.destroy();pace.destroy();slot.replaceChildren();}
  };
}
