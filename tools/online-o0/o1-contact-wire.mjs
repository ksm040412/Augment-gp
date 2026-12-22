// Online observation only. Never step physics, resolve a contact, apply damage,
// or build a second health ledger. The wire fence is a tick, not an impulse.
import { CONTACT } from '../../js/sim/contact.js';
import { DAMAGE_PARTS, archivedDamage } from '../../js/sim/damage.js';
import { archivedRepair, readRepair } from '../../js/sim/damage-recovery.js';

const publicRepair = e => !e ? null : (e.type === 'reset'
  ? {type:e.type,tick:e.tick,reason:e.reason}
  : {type:e.type,tick:e.tick,part:e.part,before:e.before,after:e.after});

export class O1ContactWire {
  constructor() {
    this.tickByCar = new Map();
    this.pairTotals = new WeakMap();
    this.historyCache = new WeakMap();
  }
  // 2-human O1 has at most one stock contact pair. The prior pair reference
  // also sees a final impact if finish/ghost cleanup removed it in this tick.
  afterStep(race, prior) {
    const observe = pair => {
      if (!pair) return;
      const total = pair.total, impulse = total - (this.pairTotals.get(pair) ?? 0);
      this.pairTotals.set(pair, total);
      if (impulse > 0 && (pair.start === race.tick || impulse >= CONTACT.spinNewHit)) {
        this.tickByCar.set(race.cars[pair.a].id, race.tick);
        this.tickByCar.set(race.cars[pair.b].id, race.tick);
      }
    };
    observe(prior);
    for (const pair of race.contact.pairs.values()) if (pair !== prior) observe(pair);
    // New pair created AND removed inside one stock step (e.g. finish line).
    for (const car of race.cars) {
      const last = car.contact.last;
      if (last?.tick === race.tick && last.impulse > 0) this.tickByCar.set(car.id,race.tick);
    }
  }
  row(race,id) {
    const archived = archivedDamage(race)?.cars[id];
    const r = archived ? archivedRepair(race)[id] : readRepair(race,id);
    const parts = archived?.parts ?? r.parts;
    const damage = DAMAGE_PARTS.map(k=>parts[k]);
    const h = r.history;
    let repair = null;
    if (h.length || damage.some(n=>n>0)) {
      // Stock history is immutable and replaced only by a real event.
      let autoCount = this.historyCache.get(h);
      if (autoCount === undefined) {
        autoCount = h.reduce((n,e)=>n+Number(e.type==='auto'),0);
        this.historyCache.set(h,autoCount);
      }
      repair = {remainingMeters:!race.byId[id].finished && r.target ? Math.ceil(r.remainingMeters) : null,
        autoCount, emergencyUses:r.emergencyUses,last:publicRepair(h.at(-1))};
    }
    return {impactTick:this.tickByCar.get(id)??0,damage,repair};
  }
  privateHistory(race,id) {
    const h = (archivedRepair(race)?.[id] ?? readRepair(race,id)).history;
    // Full authority ledger stays on server. Cap reconnect frames even after a
    // long race; disclose truncation, never replay these as state mutations.
    return {type:'serviceHistory',carId:id,total:h.length,events:h.slice(-32).map(publicRepair)};
  }
}
