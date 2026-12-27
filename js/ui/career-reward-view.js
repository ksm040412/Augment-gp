// DOM only: confirmed receipts arrive after saving. The animation never awards XP.
import { savedFormat } from '../sim/race-format.js';
import { ACHIEVEMENTS, CAREER_TITLES } from '../sim/career-achievements.js?v=helmet4';
import { GARAGE_LIVERIES } from '../sim/garage-liveries.js?v=helmet4';
import { GARAGE_HELMETS } from '../sim/garage-helmets.js?v=helmet4';
const helmetById=new Map(GARAGE_HELMETS.map(h=>[h.id,h]));
function helmetIcon(doc,id,size=36){
  const item=helmetById.get(id);if(!item)return null;
  const icon=doc.createElement('img');icon.className='career-helmet-icon';
  icon.src=new URL('../../art/ag07/helmets/'+item.id+'.webp',import.meta.url).href;
  icon.alt='';icon.title=item.name;icon.width=size;icon.height=size;icon.decoding='async';return icon;
}
const liveryById=new Map(GARAGE_LIVERIES.map(l=>[l.id,l]));
const titles=new Map(CAREER_TITLES.map(t=>[t.id,t.name]));
const awards=new Map(ACHIEVEMENTS.map(a=>[a.id,a]));
const grade={bronze:'브론즈',silver:'실버',gold:'골드',platinum:'플래티넘'};
export function makeCareerIdentity(doc,nickname,titleId,helmetId){
  careerStyles(doc);
  const p=text(doc,'p','career-awards-identity',nickname);
  const icon=helmetIcon(doc,helmetId);if(icon)p.prepend(icon);
  const title=titles.get(titleId);
  if(title)p.append(text(doc,'span','career-awards-title',title));
  return p;
}
function makeAwardNotice(doc,ids,animate){
  const rows=[...new Set(ids)].map(id=>awards.get(id)).filter(Boolean);
  if(!rows.length)return null;
  const section=text(doc,'section','career-achievement-notice'+(animate?' newly-earned':''),'');
  section.dataset.careerAchievementsNew=String(rows.length);
  section.append(text(doc,'h4','',`도전과제 달성 · ${rows.length}개`));
  const list=text(doc,'ul','career-achievement-list','');
  for(const a of rows){
    const item=text(doc,'li','',''),icon=doc.createElement('img');
    icon.src=new URL('../../art/ag07/achievements/'+a.id+'.svg',import.meta.url).href;
    icon.alt='';icon.width=32;icon.height=32;
    const info=text(doc,'div','','');
    info.append(text(doc,'strong','',a.name+' · '+grade[a.tier]),text(doc,'span','',a.description+(a.title?' · 칭호: '+a.title.name:'')));
    item.append(icon,info);list.append(item);
  }
  if(rows.length>2){
    const details=text(doc,'details','','');
    details.append(text(doc,'summary','','달성 조건과 해금 칭호 보기'),list);section.append(details);
  }else section.append(list);
  return section;
}
const text=(doc,type,cls,value)=>{const node=doc.createElement(type);node.className=cls;node.textContent=value;return node;};
const n=x=>Number(x).toLocaleString('ko-KR');
const time=ms=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;
const stylesheet=new URL('../../css/ag07-career-progress.css?v=helmet4',import.meta.url);
export function careerStyles(doc){
  if(!doc.querySelector('link[data-career-progress-css]')){
    const link=doc.createElement('link');link.rel='stylesheet';link.href=stylesheet.href;
    link.dataset.careerProgressCss='';doc.head.append(link);
  }
}
export function makeCareerMeter(doc,p){
  const track=text(doc,'div','career-xp-track','');
  track.setAttribute('role','progressbar');track.setAttribute('aria-label','다음 드라이버 레벨');
  track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
  track.setAttribute('aria-valuenow',String(Math.round(100*p.ratio)));
  track.setAttribute('aria-valuetext',p.level===100?'최대 레벨':n(p.toNext)+' XP 남음');
  const fill=text(doc,'span','career-xp-fill','');fill.style.width=(100*p.ratio)+'%';track.append(fill);
  return {track,fill};
}
export function makeCareerStrip(doc,overview,scope){
  careerStyles(doc);
  const strip=text(doc,'section','career-inline','');strip.setAttribute('aria-label','드라이버 커리어');
  const header=text(doc,'div','career-inline-head','');
  const go=text(doc,'a','career-inline-link','커리어');go.href='./career.html';
  if(!overview){header.append(text(doc,'strong','',scope==='preview'?'시험 커리어':'드라이버 커리어'),go);strip.append(header);return strip;}
  const {nickname,progress,titleId,helmetId}=overview;
  const identity=text(doc,'strong','career-inline-name',nickname+' · Lv. '+progress.level);identity.title=nickname;
  const icon=helmetIcon(doc,helmetId,30);if(icon)identity.prepend(icon);
  header.append(identity,go);
  const track=makeCareerMeter(doc,progress).track;
  strip.append(header,...(titles.has(titleId)?[text(doc,'span','career-awards-title',titles.get(titleId))]:[]),track,text(doc,'p','career-inline-meta',`${scope==='preview'?'시험 기록 · ':''}${n(progress.totalXp)} XP · ${progress.level===100?'최대 레벨':n(progress.toNext)+' XP 남음'}`));
  return strip;
}
export function makeCareerReward(doc,detail,{animate=false}={}){
  careerStyles(doc);
  const {reward,before,after,levelsGained,lapRecord,finishRecord,trophy}=detail;
  const panel=text(doc,'section','career-inline career-reward','');panel.dataset.careerReward='';
  panel.setAttribute('aria-label','커리어 경험치 및 개인 기록');
  const heading=text(doc,'div','career-inline-head','');
  heading.append(text(doc,'h3','career-reward-title','커리어 · +'+n(reward.total)+' XP'));
  if(levelsGained>0)heading.append(text(doc,'strong','career-reward-gold','레벨 업 '+before.level+' → '+after.level));
  panel.append(heading);
  if(detail.nickname)panel.append(makeCareerIdentity(doc,detail.nickname,detail.titleId,detail.helmetId));
  const {track,fill}=makeCareerMeter(doc,after);panel.append(track);
  const parts=['완주 '+reward.finish,'순위 '+reward.position];
  if(reward.fastest)parts.push('최속 랩 '+reward.fastest);
  const mult=Number(reward.multiplier); if(mult!==1)parts.push('난이도 ×'+mult);
  if(reward.lengthMultiplier)parts.push('경기 길이 ×'+reward.lengthMultiplier);
  if(reward.season)parts.push('시즌 완주 +'+reward.season);
  if(reward.champion)parts.push('시즌 챔피언 +'+reward.champion);
  panel.append(text(doc,'p','career-inline-meta','Lv. '+after.level+' · '+parts.join(' · ')));
  for(const [name,record] of [['시즌 베스트 랩',lapRecord],['시즌 '+savedFormat(detail.event?.laps).laps+'랩 완주',finishRecord]]){
    if(record?.kind==='first')panel.append(text(doc,'p','career-record-flag',name+' 첫 기록 · '+time(record.currentMs)));
    if(record?.kind==='improved')panel.append(text(doc,'p','career-record-flag','NEW RECORD · '+name+' '+time(record.currentMs)+' · '+n(record.deltaMs)+'ms 단축'));
  }
  if(trophy)panel.append(text(doc,'p','career-reward-gold','시즌 챔피언 트로피 획득'));
  const awards=makeAwardNotice(doc,detail.awardIds??[],animate);if(awards)panel.append(awards);
  const liveries=(detail.newLiveries??[]).map(id=>liveryById.get(id)).filter(Boolean);
  const helmets=(detail.newHelmets??[]).map(id=>helmetById.get(id)).filter(Boolean);
  if(liveries.length||helmets.length){
    const box=text(doc,'section','career-achievement-notice career-cosmetic-notice','');
    box.append(text(doc,'h4','',`외형 해금 · ${liveries.length+helmets.length}개`));
    if(liveries.length){
      const notice=text(doc,'p','career-record-flag','리버리 해금 · '+liveries.map(l=>l.name).join(' / '));
      notice.dataset.careerLiveriesNew=String(liveries.length);box.append(notice);
    }
    if(helmets.length){
      const list=text(doc,'ul','career-achievement-list','');list.dataset.careerHelmetsNew=String(helmets.length);
      for(const item of helmets){
        const row=text(doc,'li','',''),icon=helmetIcon(doc,item.id,42);
        const copy=text(doc,'div','','');copy.append(text(doc,'strong','','헬멧 · '+item.name));
        if(item.condition?.label)copy.append(text(doc,'span','',item.condition.label));
        if(icon)row.append(icon);row.append(copy);list.append(row);
      }
      box.append(list);
    }
    const link=text(doc,'a','career-inline-link','차고에서 보기');link.href='./garage.html'+(helmets.length?'?mode=helmet':'');box.append(link);panel.append(box);
  }
  if(animate&&fill.animate&&!doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches){
    const anim=fill.animate([{width:(before.level===after.level?before.ratio*100:0)+'%'},{width:after.ratio*100+'%'}],{duration:550,easing:'ease-out'});
    const skip=text(doc,'button','career-xp-skip','연출 건너뛰기');skip.type='button';
    skip.addEventListener('click',()=>{anim.finish();skip.hidden=true;});anim.onfinish=()=>{skip.hidden=true;};panel.append(skip);
  }
  return panel;
}
