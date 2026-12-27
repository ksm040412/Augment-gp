// Read-only result presentation. No race advancement, persistence, or season admission.
import { makeAG06OwnedIcon } from './ag06-augments.js';

const known = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function resultTime(seconds) {
  if (!known(seconds)) return '—';
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
}
export const finalTime = entry => known(entry?.adjustedElapsedTime) ? entry.adjustedElapsedTime : entry?.elapsedTime;
export function resultGap(entry, leader) {
  const t = finalTime(entry), first = finalTime(leader);
  if (!known(t) || !known(first)) return '—';
  return entry === leader ? '선두' : t < first ? '—' : '+' + (t - first).toFixed(3) + '초';
}
export function fastestResultLap(entries) {
  const times = entries.filter(r => known(r.bestLap) && r.bestLap > 0).map(r => r.bestLap);
  return times.length ? Math.min(...times) : null;
}
export function resultLapSeries(times, count) {
  if (!Number.isSafeInteger(count) || count < 1) return [];
  const valid = Array.from({length:count}, (_, i) => known(times?.[i]) && times[i] > 0 ? times[i] : null);
  const numbers = valid.filter(t => t !== null), best = numbers.length ? Math.min(...numbers) : null;
  const slow = numbers.length ? Math.max(...numbers) : null;
  return valid.map((time,i) => ({ lap:i+1, time, fastest:time!==null && time===best,
    height: time===null ? 0 : (slow===best ? 100 : 32+68*(slow-time)/(slow-best)) }));
}
export function gridChange(slot, rank) {
  if (!Number.isInteger(slot) || slot < 1 || !Number.isInteger(rank) || rank < 1) return '—';
  return slot + ' → ' + rank + (slot>rank?'  ▲'+(slot-rank):slot<rank?'  ▼'+(rank-slot):'  유지');
}

// Reusable with a future online server's confirmed entries. It does not
// read local storage, drive the race, or assign points/ranks.
export function makeResultStandings(doc, course) {
  const el=(tag,cls='',text='')=>{const n=doc.createElement(tag);n.className=cls;n.textContent=text;return n;};
  const table=el('table'), rows=el('tbody'), head=el('thead'), line=el('tr');
  for(const label of ['순위','차량','완주 기록','차이','최고 랩','점수']){
    const th=el('th','',label);th.scope='col';line.append(th);
  }
  head.append(line);table.append(head,rows);table.setAttribute('aria-label',course+' 경기 결과');
  function render(entries,playerId,nameFor){
    const leader=entries[0],fastest=fastestResultLap(entries);
    rows.replaceChildren(...entries.map(r=>{
      const own=r.carId===playerId, rank=el('th','',Number.isInteger(r.rank)?String(r.rank):'—');rank.scope='row';
      if(own)rank.append(el('span','result-you','YOU'));
      const who=el('td','result-table-driver');
      const name=el('span','result-driver-name',nameFor(r.carId)??'—');
      name.title=name.textContent;name.setAttribute('aria-label',name.textContent);who.append(name);
      const time=el('td');time.append(el('span',r.retired?'result-retired':'',r.retired?'리타이어':resultTime(finalTime(r))));
      if(r.sportingReview)time.append(el('small','race-results-penalty',r.sportingReview.seconds?'추돌 +'+r.sportingReview.seconds+'초':'추돌 경고'));
      const best=el('td',fastest!==null&&r.bestLap===fastest?'result-best-lap':'',resultTime(r.bestLap));
      const tr=el('tr',own?'race-results-player':'');
      tr.append(rank,who,time,el('td','',resultGap(r,leader)),best,el('td','',known(r.points)?String(r.points):'—'));
      return tr;
    }));
  }
  return {table,rows,render};
}

export function makeResultPresentation(doc, { nickname, carLabel, season, lapCount }) {
  const el=(tag, cls='', text='')=>{const n=doc.createElement(tag);n.className=cls;n.textContent=text;return n;};
  const field=(label, value)=>{const box=el('div','result-field');box.append(el('span','result-label',label),value);return box;};
  const rank=el('strong','result-rank','—');
  const rankLabel=el('span','result-rank-label','완주 순위');
  const hero=el('header','result-rank-hero');hero.append(rank,rankLabel);
  const identity=el('strong','result-nickname',typeof nickname==='string'&&nickname?nickname:'—');
  identity.title=identity.textContent;identity.setAttribute('aria-label',identity.textContent);
  const driver=el('div','result-driver');driver.append(el('span','result-label','드라이버'),identity,el('span','result-car',carLabel??'—'));
  const points=el('strong','result-points','—'), progress=el('span','result-progress','—');
  progress.setAttribute('role','status');
  const scoring=el('div','result-scoring');scoring.append(points,el('span','result-label','획득 점수'));
  const intro=el('div','result-intro');intro.append(driver,scoring,progress);
  const elapsed=el('strong','result-time','—'), gap=el('span','result-gap','—'), best=el('strong','result-time','—');
  const elapsedField=field('완주 기록',elapsed);
  const metrics=el('div','result-metrics');metrics.append(elapsedField,field('최고 랩',best),gap);
  // 단일 경기에서만 채운다. 시즌은 보상 칸이, 온라인은 기록이 없어 비워 둔다
  const record=el('section','result-record');record.hidden=true;record.setAttribute('role','status');
  const setRecord=saved=>{
    if(!saved)return;
    const lines=[];
    if(saved.ok)for(const [name,change] of [['개인 베스트 랩',saved.lap],[saved.laps+'랩 완주',saved.finish]]){
      if(change.kind==='first')lines.push(el('p','',name+' 첫 기록'));
      if(change.kind==='improved')lines.push(el('p','result-record-new','NEW RECORD · '+name+' '+(change.deltaMs/1000).toFixed(3)+'초 단축'));
    }else lines.push(el('p','','이번 개인 기록을 저장하지 못했습니다.'));
    record.replaceChildren(...lines);record.hidden=!lines.length;
  };
  const chart=el('div','result-lap-chart');chart.setAttribute('aria-label','랩별 실제 기록');
  const lapDetails=el('details','result-lap-details'), lapList=el('ol');
  const lapSummary=el('summary'),lapCaption=el('span','result-lap-caption');
  lapCaption.append(el('strong','','랩별 기록'),el('small','','상세 ▾'));lapSummary.append(lapCaption,chart);
  lapDetails.append(lapSummary,lapList);
  const lapSection=el('section','result-laps');lapSection.append(lapDetails);
  const augments=el('section','result-own-augments');augments.hidden=true;
  const reviews=el('section','result-reviews');reviews.hidden=true;
  const content=el('div','result-card-content');content.append(intro,metrics,record,lapSection,augments,reviews);
  const card=el('section','result-player-card');card.append(hero,content);
  const extras=el('section','result-extras');extras.hidden=true;
  const rail=el('div','result-player-rail');rail.append(card,extras);rail.tabIndex=0;rail.setAttribute('aria-label','내 성적 및 경기 상세 기록');
  const fastest=el('span','result-fastest','최속 랩 —');
  const tableHead=el('div','result-table-heading');tableHead.append(el('h3','','최종 순위표'),fastest);

  const setSeason = (outcome, pending=false) => {
    if (!season) return;
    progress.textContent=pending?'시즌 점수 저장 중…':outcome?.ok && Number.isFinite(outcome.seasonPoints)
      ? '시즌 누적 '+outcome.seasonPoints+'점'+(outcome.seasonVolatile?' · 임시 저장':'') : outcome?.ok?'시즌 점수 —':'시즌 점수 미확정'+(outcome?.retry?' · 저장 실패':'');
  };
  function render({entries, playerId, slot, lapTimes, augmentRows, nameFor}) {
    const mine=entries.find(r=>r.carId===playerId);
    const leader=entries[0];
    if(!mine)return;
    card.dataset.podium=mine.rank<=3&&!mine.retired?String(mine.rank):'none';
    rank.textContent='P'+mine.rank+' // '+mine.rank+'위';
    rankLabel.textContent=mine.retired?'리타이어':mine.rank===1?'우승':mine.rank<=3?'포디움':'완주 순위';
    points.textContent=known(mine.points)?'+'+mine.points+'점':'—';
    if(season)setSeason(null,true);
    else progress.textContent=mine.retired?'완료 '+(mine.laps??0)+'/'+lapCount+'랩 · 시간 안에 못 들어옴':'출발 → 완주  '+gridChange(slot,mine.rank);
    elapsed.textContent=mine.retired?'리타이어':resultTime(finalTime(mine)); gap.textContent='1위와 차이 '+(mine===leader?'0.000초':resultGap(mine,leader));
    best.textContent=resultTime(mine.bestLap);
    const series=resultLapSeries(lapTimes,lapCount);
    chart.replaceChildren(...series.map(l=>{
      const bar=el('div','result-lap'+(l.fastest?' fastest':''));
      bar.title=l.lap+'랩 · '+resultTime(l.time)+(l.fastest?' · 최고 랩':'');
      bar.setAttribute('aria-label',bar.title);
      const fill=el('span','result-lap-fill');fill.style.height=l.height+'%';
      bar.append(el('span','result-lap-track'),el('span','result-lap-number',String(l.lap)));
      bar.firstChild.append(fill);
      return bar;
    }));
    lapList.replaceChildren(...series.map(l=>el('li',l.fastest?'fastest':'',resultTime(l.time)+(l.fastest?' · 최고':'') )));
    const fastestLap=fastestResultLap(entries);
    fastest.textContent='전체 최속 랩 '+resultTime(fastestLap);
    const own=augmentRows.find(r=>r.player);
    augments.hidden=!own?.cards.length;
    augments.replaceChildren();
    if(!augments.hidden){
      augments.append(el('h3','','장착 증강'));
      const chips=el('div','result-own-cards');
      for(const c of own.cards){
        const chip=el('span','result-own-chip');chip.dataset.cardId=c.id;chip.dataset.tier=c.tier;
        const label=el('span','',c.evolvedName??c.name);label.className='result-own-name';label.title=label.textContent;label.setAttribute('aria-label',label.textContent);
        chip.append(makeAG06OwnedIcon(doc,c),label);chips.append(chip);
      }
      augments.append(chips);
      for(const synergy of own.combos??[]){
        const label=el('div','result-own-synergy');
        if(synergy.iconUrl){const icon=el('img');icon.src=synergy.iconUrl;icon.alt='';label.append(icon);}
        label.append(el('span','','시너지 · '+synergy.label));augments.append(label);
      }
    }
    const penalized=entries.filter(r=>r.sportingReview);
    reviews.hidden=!penalized.length;
    reviews.replaceChildren();
    if(penalized.length){
      reviews.append(el('h3','','경기 심사'));
      for(const r of penalized)reviews.append(el('p','result-review',nameFor(r.carId)+' · '+(r.sportingReview.seconds?
        '주행 기록 '+resultTime(r.elapsedTime)+' · 추돌 페널티 +'+r.sportingReview.seconds+'초':'위험 추돌 경고 · 시간 가산 없음')));
    }
  }
  return {rail, extras, tableHead, render, setSeason, setRecord, fastest};
}
