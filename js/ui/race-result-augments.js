// Nightly final-results presentation. Never read active effects, offer candidates,
// selection RNG, or opponent state: use only IDs archived in the settled result.
import { trialCatalog } from '../sim/augment-catalog.js';
import { teamOf } from '../sim/teams.js';
import { AG06_RARITIES, makeAG06OwnedIcon } from './ag06-augments.js';

const EMPTY = Object.freeze([]);

function trialRuleLabel(card,mode,overrides) {
  if(mode!=='candidate')return null;
  const e=card.effects[0];
  if(card.id==='L04'&&['a','b','c'].includes(overrides?.l04))
    return (e.durationTicks/60)+'초 · 가속 +'+(e.stats.engineAccel/100)+'%';
  if(card.id==='L08'&&['20','17','15'].includes(overrides?.l08))
    return '제동력 −'+(Math.abs(e.stats.brakeDecel)/100)+'%';
  return null;
}

export function raceResultAugmentRows(result, playerId, stage4 = false, catalog30 = false, readBuildArchive = null,legendaryTrial=null,legendaryOverrides=null,laps, { includePlayerOnly=false } = {}) {
  const catalog=trialCatalog(stage4,catalog30,legendaryTrial,legendaryOverrides,laps);
  if (!Array.isArray(result?.entries)) return EMPTY;
  const rows = result.entries.map(({ carId, rank, augments, retired }) => {
    const player = carId === playerId;
    // Complete results only: archived per-car records, never active candidates or rivals' live states.
    const archive=readBuildArchive?.(carId),evolved=(archive?.evolutions??[]).filter(e=>e.evolved&&Number.isSafeInteger(e.evolvedTick));
    const seen = new Set();
    const cards = [];
    for (const id of Array.isArray(augments) ? augments : EMPTY) {
      if (typeof id !== 'string' || !Object.hasOwn(catalog, id) || seen.has(id)) continue;
      const card=catalog[id];
      const { name, tier } = card;
      seen.add(id);
      const evo=evolved.find(x=>x.id===id),rule=trialRuleLabel(card,legendaryTrial,legendaryOverrides);
      cards.push(Object.freeze({ id, name, tier, tierLabel: AG06_RARITIES[tier].label, ...(evo?{evolvedName:evo.name}:{}),...(rule?{rule,description:card.desc}:{}) }));
    }
    return Object.freeze({ carId, rank, ...(retired ? { retired: true } : {}), player, name: player ? '내 차' : teamOf(carId)?.name ?? '차량', cards: Object.freeze(cards),
      ...(archive?{combos:Object.freeze((archive.combos??[]).filter(x=>typeof x.label==='string'&&x.ingredients?.length&&x.ingredients.every(id=>seen.has(id))).map(x=>Object.freeze({label:x.label+(x.stage===1?' 1단계':''),lap:x.completedLap,...(archive.iconForSynergy?.(x.id)?{iconUrl:archive.iconForSynergy(x.id)}:{})})))}:{}) });
  });
  return rows.some(row => (includePlayerOnly || !row.player) && row.cards.length) ? Object.freeze(rows) : EMPTY;
}

export function makeRaceResultAugmentList(doc, rows) {
  const el = (tag, className = '', value) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const list = el('ol', 'race-results-augment-list');
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', '완주 순위 순서로 본 차량별 증강 조합');
  for (const { carId, rank, player, name, cards, combos, retired } of rows) {
    const item = el('li', 'race-results-augment-car');
    item.dataset.carId = carId;
    if (player) item.classList.add('race-results-player');
    const heading = el('h4', 'race-results-augment-team');
    heading.append(el('span', 'race-results-augment-rank', rank + '위' + (retired ? ' · 리타이어' : '')), el('span', '', name));
    item.append(heading);
    if (cards.length) {
      const chips = el('ul', 'race-results-augment-cards');
      chips.setAttribute('role', 'list');
      for (const card of cards) {
        const chip = el('li', 'race-results-augment-chip');
        chip.dataset.tier = card.tier;
        chip.dataset.cardId = card.id;
        const text = el('span', 'race-results-augment-label');
        text.append(el('span', 'race-results-augment-tier', card.tierLabel), el('span', 'race-results-augment-name', card.name));
        if(card.evolvedName)text.append(el('small','race-results-evolution','◆ '+card.evolvedName));
        if(card.rule){chip.title=card.description;text.append(el('small','race-results-augment-rule',card.rule));}
        const icon = makeAG06OwnedIcon(doc, card);
        icon.loading = 'lazy';
        chip.append(icon, text);
        chips.append(chip);
      }
      item.append(chips);
    } else {
      item.append(el('p', 'race-results-augment-empty', '기록된 증강 없음'));
    }
    if(combos?.length){
      const links=el('p','race-results-combos','시너지');
      for(const x of combos){
        const chip=el('span','race-results-combo');
        if(x.iconUrl){
          const icon=el('img','ag07-synergy-icon');icon.alt='';icon.width=18;icon.height=18;icon.loading='lazy';icon.src=x.iconUrl;chip.append(icon);
        }
        chip.append(el('span','',x.label+' ('+x.lap+'랩)'));links.append(chip);
      }
      item.append(links);
    }
    list.append(item);
  }
  return list;
}
