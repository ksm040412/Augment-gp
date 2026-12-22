// AG07 private presentation. No new renderer or game state; one optional
// composited speed cue and a quick native audio toggle.
export { ag07Ahead } from './ag07-ahead.js';
export const AG07_SETTINGS = Object.freeze([
  {key:'ag07Sound',title:'경기 사운드',icon:'sound',initial:true},
  {key:'ag07SoundTest',title:'오디오 확인',icon:'sound',action:'소리 테스트',
    hint:'누르면 확인음이 나고 경기 사운드가 켜집니다. 들리지 않으면 미디어 음량과 블루투스 출력을 확인하세요.'},
  {key:'ag07Volume',title:'사운드 크기',icon:'sound',initial:'normal',
    options:[['quiet','작게'],['normal','보통'],['loud','크게']]},
  {key:'ag07Motion',title:'속도감 표시',icon:'motion',initial:true},
]);
export const AG07_VOLUME=Object.freeze({quiet:.35,normal:.65,loud:.9});

export function acquireAG07Styles() {
  return new Promise((resolve,reject)=>{
    const el=document.createElement('link');
    el.rel='stylesheet';el.href=new URL('../../css/ag07-race.css',import.meta.url).href;
    el.addEventListener('load',()=>resolve(()=>el.remove()),{once:true});
    el.addEventListener('error',()=>{el.remove();reject(Error('AG07 styles not available'));},{once:true});
    document.head.append(el);
  });
}

// Shared AG07 speed cue. No audio, gameplay state, or extra render pass.
export function mountPaceRibbons(root) {
  const aura=document.createElement('div');
  aura.className='ag07-pace-ribbons';
  aura.setAttribute('aria-hidden','true');
  for (let i=0;i<6;i++)aura.append(document.createElement('i'));
  root.append(aura);
  let prior=-1;
  function update(active,speed){
    const level=active?Math.round(Math.max(0,Math.min(1,(speed*3.6-110)/150))*16)/16:0;
    if(prior===level)return;
    prior=level;
    aura.toggleAttribute('data-active',level>0);
    aura.style.setProperty('--ag07-intensity',level);
    aura.style.setProperty('--ag07-cycle',(1.16-level*.67)+'s');
  }
  return {update,destroy:()=>aura.remove()};
}

export function mountAG07Hud(root,driveBar,{practice,free=false,catalogSize=0,onAudio}) {
  root.classList.add('ag07');
  const pace=mountPaceRibbons(root);
  const raceType=document.createElement('span');
  raceType.className='ag07-race-type';
  raceType.textContent=free?'자유주행 · AI 없음':practice?'연습 · 증강 없음':catalogSize>0?'증강 '+catalogSize+'종':'AG07';
  const mapHeader=root.querySelector('.race-minimap__header');
  const blueFlag=document.createElement('span');
  blueFlag.className='ag07-blue-flag';
  blueFlag.hidden=true;
  blueFlag.setAttribute('role','status');
  if(mapHeader){mapHeader.removeAttribute('aria-hidden');mapHeader.replaceChildren(raceType,blueFlag);}
  const sound=document.createElement('button');
  sound.id='ag07-sound';
  sound.type='button';
  sound.title='경기 사운드 켜기';
  sound.setAttribute('aria-label','경기 사운드 켜기');
  sound.setAttribute('aria-pressed','false');
  sound.addEventListener('click',event=>{if(event.isTrusted)onAudio(event);});
  driveBar.append(sound);
  function update({managed=true,audible=false,starting=false,waiting=false,retry=false,active=false,enabled=true,speed=0,blue=null}={}){
    if(blue){
      const side=blue.direction==='left'?'좌':blue.direction==='right'?'우':'';
      const label='BLUE FLAG · '+(blue.phase==='passing'?'통과 중':side+'후방 양보')+(blue.count>1?' ×'+blue.count:'');
      if(blueFlag.textContent!==label)blueFlag.textContent=label;
      blueFlag.toggleAttribute('data-urgent',blue.urgent);
    }
    if(blueFlag.hidden===!!blue){blueFlag.hidden=!blue;raceType.hidden=!!blue;}
    sound.hidden=!managed;
    const on=String(audible&&!retry);
    if(sound.getAttribute('aria-pressed')!==on)sound.setAttribute('aria-pressed',on);
    const label=starting?'경기 사운드 연결 중':waiting?'경기 사운드 시작':retry?'경기 사운드 다시 연결':audible?'경기 사운드 끄기':'경기 사운드 켜기';
    if(sound.getAttribute('aria-label')!==label){
      sound.setAttribute('aria-label',label);
      sound.title=label;
    }
    if(sound.getAttribute('aria-busy')!==String(starting))sound.setAttribute('aria-busy',String(starting));
    sound.toggleAttribute('data-ag07-retry',retry&&!starting);
    pace.update(active&&enabled,speed);
  }
  return {sound,update};
}
