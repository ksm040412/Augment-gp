// Scope: pure 3-2 release gate for the canonical trial catalog, not a live race.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import {
  TRIAL_SELECTION_LAPS, TRIAL_TIER_SEQUENCES, trialTierOrder, createTrialSelection,
  openTrialOffer, rerollTrialOffer, confirmTrialOffer, trialSelectionView,
} from '../js/sim/augment-selection.js';

const CAR_IDS=['car-1','car-2','car-3','car-4','car-5','car-6','car-7','car-0'];
const code=tiers=>tiers.map(t=>t[0].toUpperCase()).join('');
const HARBOR=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring'];
const ZONE_FIXTURE=[{id:'fixture-only',brakeStart:740,brakeEnd:900,exitS:1080}];

export function auditTrialOffers({testZones=false,disableZones=false}={}) {
  assert.ok(!(testZones&&disableZones));
  const def=testZones?{...HARBOR,l05PowerZones:ZONE_FIXTURE}:disableZones?{...HARBOR,l05PowerZones:undefined}:HARBOR;
  const track=buildTrack(def);
  const zoneSource=testZones?'fixture':disableZones?'disabled':'official';
  // The first natural seed seen for each of the 78 patterns, unrelated to draws.
  const seeds=new Map();
  for(let seed=0;seed<20_000&&seeds.size<TRIAL_TIER_SEQUENCES.length;seed++) {
    const key=code(trialTierOrder(seed));
    if(!seeds.has(key)) seeds.set(key,seed);
  }
  assert.equal(seeds.size,78);
  const tally={tested:0,opened:0,shortage:0,blockedAfterShortage:0,rerollExhausted:0,shortagesByTier:{}};
  for(const [key,seed] of seeds){
    let state=createTrialSelection({raceId:'audit-'+key,seed});
    for(const carId of CAR_IDS){
      let priorShortage=false;
      for(const lap of TRIAL_SELECTION_LAPS){
        tally.tested++;
        const context={preStart:lap===1,initialOrder:CAR_IDS,order:CAR_IDS,track};
        const scope={raceId:state.raceId,carId,lap};
        const opened=openTrialOffer(state,{...scope,context});
        if(!opened.ok){
          assert.strictEqual(opened.state,state);
          if(priorShortage){
            assert.equal(opened.error,'unexpected-lap');
            tally.blockedAfterShortage++;
          } else {
            assert.equal(opened.error,'initial-pool-shortage');
            assert.equal(opened.releaseGate,'failed');
            assert.ok(opened.available<3);
            tally.shortage++;
            tally.shortagesByTier[opened.tier]=(tally.shortagesByTier[opened.tier]??0)+1;
            priorShortage=true;
          }
          continue;
        }
        tally.opened++;
        const {offer}=opened;
        assert.equal(new Set(offer.candidates).size,3);
        assert.equal(offer.candidates.length,3);
        assert.ok(offer.candidates.every(id=>TRIAL_AUGMENTS[id].tier===offer.tier&&!state.cars[carId].owned.includes(id)));
        const scopedOffer={...scope,offerId:offer.id};
        if(trialSelectionView(opened.state,carId).offer.rerollLocks.every(reason=>reason==='reroll-pool-exhausted')){
          const roll=rerollTrialOffer(opened.state,{...scopedOffer,index:1,expectedCardId:offer.candidates[1]});
          assert.equal(roll.error,'reroll-pool-exhausted');
          assert.strictEqual(roll.state,opened.state);
          tally.rerollExhausted++;
        }
        // Regular choices, not consuming L03 to paper over downstream shortage.
        const cardId=offer.candidates.find(id=>!['C02','L03'].includes(id));
        const confirm=confirmTrialOffer(opened.state,{...scopedOffer,cardId,context});
        assert.ok(confirm.ok,confirm.error);
        state=confirm.state;
      }
    }
  }
  return {zoneSource,...tally,releaseGate:testZones?'fixture-only':tally.shortage?'failed':'passed'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  if(args.length>1||(args.length===1&&!['--test-zones','--no-zones'].includes(args[0]))) {
    console.error('Usage: node tools/check-trial-offers.mjs [--test-zones|--no-zones]');
    process.exitCode=2;
  } else {
    const report=auditTrialOffers({testZones:args.includes('--test-zones'),disableZones:args.includes('--no-zones')});
    console.log(JSON.stringify(report,null,2));
    if(report.releaseGate==='failed') process.exitCode=1;
  }
}
