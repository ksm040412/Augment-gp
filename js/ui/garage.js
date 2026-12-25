// Presentation only. A preview has no storage-side effects; equip is a separate
// compare-and-swap in the career ledger, not an entitlement stored by the UI.
import {GARAGE_LIVERIES,findGarageLivery} from '../sim/garage-liveries.js?v=helmet4';
import {GARAGE_HELMETS,findGarageHelmet} from '../sim/garage-helmets.js';
import {claimGarageNotice,readGarage,equipGarageLivery,equipGarageHelmet} from './garage-storage.js?v=helmet4';

const $=id=>document.getElementById(id),root=$('garage');
let canvas=$('garage-canvas');
const tiers={basic:'기본',rare:'희귀',epic:'영웅',legendary:'전설'};
const NS=document.querySelector('.symbol-bank').namespaceURI;
const catalogs={car:GARAGE_LIVERIES,helmet:GARAGE_HELMETS};
const defaults={car:'original',helmet:'helmet-original'};
const modeNames={car:'리버리',helmet:'헬멧'};
const poseSet={car:[['front-quarter','전방 사선'],['rear-quarter','후방 사선'],['front','정면'],['side','측면'],['rear','후면'],['top','상단'],['driver','드라이버']],
  helmet:[['front-quarter','전방 사선'],['front','정면'],['left-side','좌측면'],['right-side','우측면'],['rear','후면'],['top','상단'],['rear-quarter','후방 사선']]};
let mode='car';
const num=id=>catalogs[mode].findIndex(x=>x.id===id)+1;
const small=matchMedia('(max-height: 490px) and (orientation: landscape)');
const presetButtons=[...document.querySelectorAll('button[data-preset]')];
const sceneButtons=[...presetButtons,...['garage-auto','garage-reset','garage-zoom-in','garage-zoom-out'].map($)];
let snapshot=readGarage(),selected=snapshot.equipped||'original',currentFilter='all',rows=new Map(),scene=null,sceneToken=0;
const preview={car:selected,helmet:snapshot.helmetEquipped||defaults.helmet},filters={car:'all',helmet:'all'};
const equipId=()=>mode==='car'?snapshot.equipped:(snapshot.helmetEquipped||defaults.helmet);
let auto=false,busy=false,panelTouched=false,live=true;
const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
const mark=(type)=>{const s=document.createElementNS(NS,'svg');s.setAttribute('class','lock-mark');s.setAttribute('aria-hidden','true');const use=document.createElementNS(NS,'use');use.setAttribute('href','#i-'+type);s.append(use);return s;};
const pad=n=>String(n).padStart(2,'0');
function feedback(text=''){const line=$('garage-feedback');line.textContent=text;line.hidden=!text;}
function controls(enabled){for(const el of sceneButtons)el.disabled=!enabled;}
function sceneMessage(text='',retry=false){
  $('garage-scene-text').textContent=text;$('garage-scene-message').hidden=!text;$('garage-retry').hidden=!retry;
}
function readRows(){
  // Unreadable/corrupt storage: the showroom remains a viewer, but must never
  // present inferred entitlements as committed or enable a destructive write.
  const data=new Map(((mode==='car'?snapshot.liveries:snapshot.helmets)??[]).map(x=>[x.id,x]));
  rows=new Map(catalogs[mode].map(def=>[def.id,data.get(def.id)??{...def,progress:0,target:def.condition.target,available:false}]));
}
function renderList(){
  const host=$('garage-list'),frag=document.createDocumentFragment(),focused=host.contains(document.activeElement)?document.activeElement?.dataset.itemId:null;
  const top=host.scrollTop;
  for(const [id,item] of rows){
    if(currentFilter!=='all'&&item.tier!==currentFilter)continue;
    const b=node('button','livery-card');b.type='button';b.dataset.itemId=id;if(mode==='car')b.dataset.liveryId=id;else b.dataset.helmetId=id;b.dataset.locked=String(!item.available);
    b.setAttribute('aria-pressed',String(id===selected));const state=!snapshot.ok?'저장 상태 미확인':equipId()===id?'장착 중':item.available?'해금':'잠금 · 미리보기 가능';
    b.setAttribute('aria-label',item.name+' · '+tiers[item.tier]+' · '+state);
    const topRow=node('span','card-top');topRow.append(node('span','',pad(num(id))));
    const swatch=node('span','stripe');swatch.setAttribute('aria-hidden','true');
    for(const color of item.colors.slice(0,3)){const chip=node('i');chip.style.backgroundColor=color;swatch.append(chip);}
    topRow.append(swatch);
    if(snapshot.ok&&!item.available)topRow.append(mark('lock'));else if(snapshot.ok&&id===equipId())topRow.append(mark('check'));
    b.append(topRow,node('span','card-name',item.name));frag.append(b);
  }
  host.replaceChildren(frag);host.scrollTop=top;
  if(focused){const replacement=[...host.children].find(b=>b.dataset.itemId===focused);replacement?.focus({preventScroll:true});}
}
function renderSelection(){
  const item=rows.get(selected)??rows.get(defaults[mode]),known=!!snapshot.ok,equipped=known&&item.id===equipId();
  root.dataset.preview=item.id;root.dataset.equipped=known?equipId():'';root.dataset.equippedLivery=known?snapshot.equipped:'';root.dataset.equippedHelmet=known?snapshot.helmetEquipped:'';
  $('garage-index').textContent=pad(num(item.id))+' / '+pad(rows.size);
  $('garage-livery-state').textContent=equipped?'장착 중':known?(item.available?'미리보기':'잠긴 '+modeNames[mode]+' 미리보기')+' · 장착 '+rows.get(equipId()).name:'미리보기';
  $('garage-selected-name').textContent=item.name;
  $('garage-tier').textContent=tiers[item.tier]+' '+modeNames[mode]+(mode==='helmet'?' · '+item.visor+' 바이저':'');$('garage-detail-tier').textContent=tiers[item.tier].toUpperCase()+' / '+item.tier.toUpperCase();
  $('garage-detail-status').textContent=equipped?'장착 중':!known?'미확인':item.available?'장착 가능':'잠금';
  $('garage-detail-name').textContent=item.name;$('garage-description').textContent=item.description;
  $('garage-palette').replaceChildren(...item.colors.map(c=>{const n=node('span');n.style.backgroundColor=c;return n;}));
  $('garage-rule').textContent=item.condition.label;
  const showBar=known&&item.condition.type!=='free';
  $('garage-progress-text').textContent=showBar?item.progress+' / '+item.target:'';
  $('garage-progress').max=item.target||1;$('garage-progress').value=item.progress||0;$('garage-progress').hidden=!showBar;
  const link=$('garage-achievement'),req=item.condition.achievementId;
  link.hidden=!req;if(req){link.href='./career.html?achievement='+encodeURIComponent(req)+'#achievements';link.setAttribute('aria-label',item.condition.label+' 도전과제 보기');}
  const equip=$('garage-equip');equip.disabled=busy||!known||!item.available||equipped;
  equip.textContent=busy?'저장 중…':!known?'저장 상태 미확인':equipped?'현재 장착 중':item.available?'이 '+modeNames[mode]+' 장착':'해금 후 장착 가능';
  for(const b of $('garage-list').children)b.setAttribute('aria-pressed',String(b.dataset.itemId===selected));
}
function refresh({reread=true}={}){
  if(reread)snapshot=readGarage();
  readRows();if(!rows.has(selected))selected=defaults[mode];
  if(snapshot.ok)scene?.setSeat(snapshot.helmetEquipped||defaults.helmet);
  $('garage-driver').textContent=snapshot.ok?snapshot.nickname:'기록을 읽을 수 없음';
  $('garage-level').textContent=snapshot.ok?'LV. '+snapshot.level:'';
  $('garage-count').textContent=(snapshot.ok?[...rows.values()].filter(x=>x.available).length:'—')+' / '+rows.size;
  renderList();renderSelection();
  if(!snapshot.ok)feedback('커리어 저장본을 확인할 수 없어 장착 상태는 변경하지 않습니다.');
}
function select(id){
  if(!rows.has(id))return;
  selected=id;preview[mode]=id;if(snapshot.ok)feedback();renderSelection();
  if(scene&&(mode==='car'?scene.setLivery(id):scene.setHelmet(id))===false)sceneMessage('외형을 표시하지 못했습니다.',true);
}
function setPanel(open){
  root.dataset.collection=open?'open':'closed';
  $('garage-panel-toggle').setAttribute('aria-expanded',String(open));
  $('garage-panel-label').textContent=open?'목록 접기':modeNames[mode]+' 목록';
}
function setUi(visible,focus=true){
  root.dataset.ui=visible?'shown':'hidden';$('garage-show-ui').hidden=visible;
  if(focus)(visible?$('garage-toggle-ui'):$('garage-show-ui')).focus({preventScroll:true});
}
function switchMode(next){
  if(!catalogs[next]||next===mode||busy)return;
  mode=next;root.dataset.mode=next;
  selected=preview[next];currentFilter=filters[next];$('garage-filter').value=currentFilter;
  const helmet=mode==='helmet',type=modeNames[mode];
  for(const b of document.querySelectorAll('.garage-modes button'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  $('garage-library-en').textContent=helmet?'HELMET COLLECTION':'LIVERY LIBRARY';
  $('garage-library-name').textContent=type+' 컬렉션';
  $('garage-bay-name').textContent=helmet?'DRIVER EQUIPMENT':'FACTORY GARAGE';
  $('garage-collection').setAttribute('aria-label',type+' 컬렉션');
  $('garage-progress').setAttribute('aria-label',type+' 해금 조건 진행도');
  $('garage-list').setAttribute('aria-label','미리볼 '+type+' 선택');
  $('garage-filter').setAttribute('aria-label',type+' 등급 필터');
  $('garage-palette').setAttribute('aria-label',type+' 색상');
  const object=helmet?'헬멧':'차량';
  $('garage-stage').setAttribute('aria-label','AG07 '+object+' 감상');
  canvas.setAttribute('aria-label','AG07 3D '+object+'. 드래그로 회전, 핀치 또는 휠로 확대·축소할 수 있습니다.');
  document.querySelector('.stage-tools').setAttribute('aria-label',object+' 감상 도구');
  $('garage-zoom-in').setAttribute('aria-label',object+' 확대');$('garage-zoom-out').setAttribute('aria-label',object+' 축소');
  for(const [i,button] of presetButtons.entries()){
    const pose=poseSet[mode][i];button.hidden=!pose;if(pose){button.dataset.preset=pose[0];button.textContent=pose[1];}else button.dataset.preset='rear-quarter-extra';
  }
  automatic(false);scene?.setMode(mode);
  if(scene){if(helmet)scene.setHelmet(selected);else scene.setLivery(selected);}
  const pose=scene?.metrics()?.camera.preset??'front-quarter';for(const b of presetButtons)b.setAttribute('aria-pressed',String(b.dataset.preset===pose));
  setPanel(root.dataset.collection==='open');feedback();refresh();$('garage-list').scrollTop=0;
}
function setPreset(p){
  if(p)scene?.setPreset(p);
  for(const b of presetButtons)b.setAttribute('aria-pressed',String(b.dataset.preset===p));
}
function automatic(to){
  auto=!!to;scene?.setAutoRotate(auto);$('garage-auto').setAttribute('aria-pressed',String(auto));
  if(auto)for(const b of presetButtons)b.setAttribute('aria-pressed','false');
}
const status=(s)=>{if(s==='lost'){document.documentElement.dataset.scene='lost';controls(false);sceneMessage('3D 화면을 복구하는 중입니다. 커리어 기록은 그대로 유지됩니다.',true);}
  if(s==='restored'){document.documentElement.dataset.scene='ready';controls(true);sceneMessage();}};
async function startScene(){
  const token=++sceneToken;scene?.dispose();scene=null;controls(false);
  // A disposed renderer explicitly releases its WebGL context. A BFCache
  // return or retry must not reacquire that lost context on the old node.
  // Separate nodes also isolate overlapping async loads across pagehide.
  const next=canvas.cloneNode(false);canvas.replaceWith(next);canvas=next;
  next.addEventListener('pointermove',e=>{if(e.buttons===1||next.hasPointerCapture?.(e.pointerId)){if(auto)automatic(false);setPreset(null);}});
  document.documentElement.dataset.scene='loading';sceneMessage('AG07 차량을 불러오는 중…');
  try{
    const {createGarageScene}=await import('../render/3d/ag07-garage-scene.js?v=driver1');
    if(token!==sceneToken||!live)return;
    const s=await createGarageScene({canvas:next,initialLivery:preview.car,initialHelmet:snapshot.helmetEquipped||defaults.helmet,onStatus:k=>{if(live&&token===sceneToken)status(k);}});
    if(token!==sceneToken||!live){s.dispose();return;}
    scene=s;s.setLivery(preview.car);s.setHelmet(preview.helmet);s.setSeat(snapshot.helmetEquipped||defaults.helmet);s.setMode(mode);automatic(false);setPreset('front-quarter');controls(true);
    document.documentElement.dataset.scene='ready';sceneMessage();
  }catch{
    if(token!==sceneToken||!live)return;
    document.documentElement.dataset.scene='error';sceneMessage('3D 차량을 불러오지 못했습니다. 컬렉션과 메인 메뉴는 계속 이용할 수 있습니다.',true);
  }
}
Object.defineProperty(window,'garageMetrics',{value:()=>scene?.metrics()??null,configurable:true});
$('garage-list').addEventListener('click',e=>{const target=e.target.closest('[data-item-id]');if(target)select(target.dataset.itemId);});
$('garage-filter').addEventListener('change',e=>{currentFilter=filters[mode]=e.target.value;renderList();$('garage-list').scrollTop=0;});
$('garage-equip').addEventListener('click',async()=>{
  const id=selected,row=rows.get(id);if(busy||!snapshot.ok||!row?.available||equipId()===id)return;
  const raw=snapshot.raw;busy=true;renderSelection();
  try{
    const res=await (mode==='car'?equipGarageLivery:equipGarageHelmet)(id,{expectedRaw:raw});
    if(!live)return;
    snapshot=res.ok?res:readGarage();refresh({reread:false});
    feedback(res.ok?(mode==='car'?findGarageLivery(id):findGarageHelmet(id)).name+' 장착 완료':(res.code==='conflict'?'다른 탭의 변경을 불러왔습니다. 확인한 뒤 다시 장착해 주세요.':(res.error||'저장하지 못했습니다. 장착 상태를 다시 확인해 주세요.')));
  }catch{if(live){refresh();feedback('저장하지 못했습니다. 기존 장착 상태를 확인해 주세요.');}}
  finally{busy=false;if(live)renderSelection();}
});
for(const b of document.querySelectorAll('.garage-modes button')){
  b.addEventListener('click',()=>switchMode(b.dataset.mode));
  b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const n=mode==='car'?'helmet':'car';switchMode(n);$('garage-'+n+'-tab').focus();});
}
$('garage-panel-toggle').addEventListener('click',()=>{panelTouched=true;setPanel(root.dataset.collection!=='open');});
$('garage-auto').addEventListener('click',()=>automatic(!auto));
$('garage-reset').addEventListener('click',()=>{automatic(false);scene?.reset();setPreset('front-quarter');});
$('garage-zoom-in').addEventListener('click',()=>scene?.zoomBy(.88));$('garage-zoom-out').addEventListener('click',()=>scene?.zoomBy(1/.88));
$('garage-toggle-ui').addEventListener('click',()=>setUi(false));$('garage-show-ui').addEventListener('click',()=>setUi(true));
$('garage-retry').addEventListener('click',startScene);
for(const b of presetButtons)b.addEventListener('click',()=>{automatic(false);setPreset(b.dataset.preset);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root.dataset.ui==='hidden')setUi(true);});
window.addEventListener('storage',()=>{if(!busy&&live)refresh();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&live&&!busy)refresh();});
small.addEventListener?.('change',()=>{if(!panelTouched)setPanel(!small.matches);});
window.addEventListener('pagehide',()=>{live=false;sceneToken++;scene?.dispose();scene=null;});
window.addEventListener('pageshow',e=>{if(e.persisted){live=true;refresh();startScene();}});
setPanel(!small.matches);refresh({reread:false});if(location.hash==='#helmet'||new URLSearchParams(location.search).get('mode')==='helmet')switchMode('helmet');startScene();

claimGarageNotice(snapshot)?.then(result=>{
  if(!live||!result.ok)return;
  refresh();
  const count=result.acknowledgedLiveries.length+result.acknowledgedHelmets.length;
  const notice=node('div','garage-unlock chrome','기존 기록으로 외형 '+count+'개 해금');
  notice.setAttribute('role','status');root.append(notice);
  setTimeout(()=>notice.remove(),5000);
});
