// Presentation adapter only. No race creation, solo controllers or storage reads.
// Rank, lap and flags are the server row; speed/map follow the same displayed poses as the 3D scene.
import {createAG06Hud} from '../ui/ag06-hud.js';
import {createRaceMinimap} from '../ui/race-minimap.js';
import {mountPaceRibbons} from '../ui/ag07-presentation.js';

export function mountO1RaceHud({root,track,selfId,otherId}){
  const slot=root.querySelector('#o1-map'),rear=root.querySelector('#o1-rear');
  const cars=[{id:selfId,isPlayer:true,finished:false},{id:otherId,isPlayer:false,finished:false}];
  const map=createRaceMinimap(track,{cars});
  map.node.querySelector('svg').setAttribute('aria-label',track.name+' 미니맵. 화살표는 내 차, 원은 상대방, S/F는 출발·결승선.');
  map.node.querySelector('.race-minimap__rival title').textContent='상대 차량';
  const title=document.createElement('span');title.className='ag07-race-type';title.textContent='ONLINE · 2인 대전';
  map.node.querySelector('.race-minimap__header').replaceChildren(title);
  slot.replaceChildren(map.node);
  const hud=createAG06Hud({root,minimapNode:slot,rearSlot:rear,trackName:track.name});
  const pace=mountPaceRibbons(root);
  return {
    update(p,rivalPoses,state){
      cars[0].finished=!!p.done;cars[1].finished=!!rivalPoses[0].done;
      map.update(p,rivalPoses,false);
      const grid=!state.go,lap=p.done?10:Number.isInteger(p.lap)?Math.min(10,p.lap+1):null;
      hud.update({view:state.view,lap,maxLaps:10,rank:p.rank,total:2,
        tick:state.tick,grid,locked:!p.launched,finished:!!p.done,spin:!!p.spinning,recoveries:p.recoveries,
        speed:Math.abs(p.speed??0)*3.6});
      pace.update(state.phase==='RACING'&&state.go,p.speed??0);
    },
    destroy(){hud.destroy();pace.destroy();slot.replaceChildren();}
  };
}
