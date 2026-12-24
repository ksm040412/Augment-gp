// Presentation registry only. Adding artwork never makes a recipe attainable.
// Unknown/future recipes retain their descriptive text without a synthetic icon.
const groups={
  family:['engine','acceleration','cornering','overtaking','defense','gambling','growth'],
  special:['redzone','overcharge','perfect-machine','comeback'],
  ultimate:['hunting-season','final-sprint','corner-master'],
};
export const SYNERGY_BADGES=Object.freeze(Object.fromEntries(Object.entries(groups).flatMap(([type,ids])=>
  ids.map(id=>[id,Object.freeze({id,type,url:new URL('../../art/ag07/synergy-icons/'+id+'.svg',import.meta.url).href})]))));
export function synergyIconUrl(id){return Object.hasOwn(SYNERGY_BADGES,id)?SYNERGY_BADGES[id].url:null;}
export function synergyGlyph(doc,id){
  const url=synergyIconUrl(id);if(!url)return null;
  const img=doc.createElement('img');img.className='ag07-synergy-icon';img.src=url;
  img.alt='';img.setAttribute('aria-hidden','true');img.width=22;img.height=22;img.draggable=false;
  return img;
}

// Called with an authoritative vehicle view at HUD cadence. Reuse the same
// nodes for the whole race, including on/off cycles of conditional effects.
const strips=new WeakMap();
export function syncComboStrip(dock,view){
  if(!dock)return;
  const entries=!view?.finished&&view?.completed;
  let memo=strips.get(dock);
  if(!entries?.length){
    if(memo){memo.row.remove();dock.parentNode?.removeAttribute('data-has-synergy');strips.delete(dock);}
    return;
  }
  if(!memo){
    const row=dock.ownerDocument.createElement('div');
    row.className='ag07-combo-strip';row.setAttribute('role','list');row.setAttribute('aria-label','완성한 시너지');
    memo={row,items:new Map()};strips.set(dock,memo);
  }
  for(const entry of entries){
    let chip=memo.items.get(entry.id);
    if(!chip){
      const img=synergyGlyph(dock.ownerDocument,entry.id);
      if(!img)continue;
      chip=dock.ownerDocument.createElement('span');chip.setAttribute('role','listitem');
      chip.dataset.synergyId=entry.id;chip.dataset.kind=SYNERGY_BADGES[entry.id].type;chip.append(img);
      memo.items.set(entry.id,chip);memo.row.append(chip);
    }
    const active=entry.active===true?'on':'off',stage=entry.stage===1?'1':'2';
    if(chip.dataset.active!==active||chip.dataset.stage!==stage){
      chip.dataset.active=active;chip.dataset.stage=stage;chip.title=entry.label+(stage==='1'?' 1단계':'')+' · '+(active==='on'?'효과 적용 중':'효과 미발동');
      chip.setAttribute('aria-label',chip.title);
    }
  }
  for(const [id,chip] of memo.items)if(!entries.some(x=>x.id===id)){chip.remove();memo.items.delete(id);}
  if(memo.items.size&&!memo.row.parentNode){dock.before(memo.row);dock.parentNode?.setAttribute('data-has-synergy','');}
  else if(!memo.items.size){memo.row.remove();dock.parentNode?.removeAttribute('data-has-synergy');strips.delete(dock);}
}
