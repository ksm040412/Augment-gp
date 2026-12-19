// Offline-only study. No browser/runtime imports this file; each variant replays A's exact input tape.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { createSession } from '../js/sim/session.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { buildTrack, deltaS } from '../js/sim/track.js';
import { CONTACT } from '../js/sim/contact.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
import { forwardSpeed, speedOf } from '../js/sim/car.js';
import { createTestDriver } from '../tests/helpers/driver.mjs';

const track = buildTrack(JSON.parse(fs.readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const steerFor = createTestDriver(track, P);
const cm = n => +n.toFixed(2);
const validThreat = (gap, closing) => gap > 0 && closing >= 6 && gap / closing <= 1.4;
const modest = { loss: 0.40, ticks: 60 };
const low = { loss: 0.30, ticks: 48 };
const high = { loss: 0.50, ticks: 90 };
export const VARIANTS = Object.freeze({
  A: {}, B: { speedLoss: true }, C: modest, D: { ...modest, speedLoss: true },
  C_low: low, D_low: { ...low, speedLoss: true },
  C_high: high, D_high: { ...high, speedLoss: true },
});
export const FIXTURES = Object.freeze({
  'hairpin-warmup': { s: 840, gap: 24, u: 43, v: 23, ai: true, exitS: 1100 },
  'hairpin-entry': { s: 880, gap: 18, u: 52, v: 27, ai: true, exitS: 1100 },
  'return-bend': { s: 2040, gap: 24, u: 52, v: 27, ai: true, exitS: 2290 },
  'steady-lead': { s: 840, gap: 24, u: 43, v: 23, ai: false, exitS: 1100 },
  'side-offset': { s: 790, gap: 5.3, u: 44, v: 22, offset: 1.8 },
  'sudden-lead-brake': { s: 790, gap: 7.8, u: 35, v: 35, hardLeadBrake: true },
  'chain': { s: 790, gap: 5.2, u: 50, v: 24, thirdGap: 10.4, thirdSpeed: 0 },
  'gentle': { s: 790, gap: 5.02, u: 20, v: 17 },
});
function setPose(race, id, s, speed, lateral = 0) {
  const v = createSession(track, { carId: id, start: { s, lateral } });
  v.car.vx = Math.cos(v.car.heading) * speed;
  v.car.vy = Math.sin(v.car.heading) * speed;
  v.wallContact = Infinity;
  race.byId[id].session = v;
}
function shape(a, b) {
  const hx = Math.cos(a.car.heading), hy = Math.sin(a.car.heading);
  const dx = b.car.x - a.car.x, dy = b.car.y - a.car.y;
  return { align: Math.cos(a.car.heading - b.car.heading), lateral: Math.abs(-dx * hy + dy * hx), forward: dx * hx + dy * hy, hx, hy };
}
function classify(hit, pair, history) {
  const { joined, brakingFromCalm, warnTicks, adequate, largestRisk } = history;
  if (joined) return 'chain';
  if (hit.soft || pair.align < .92 || pair.lateral > 1.15 || pair.forward < 2.8 || Math.abs(hit.nx * pair.hx + hit.ny * pair.hy) < .88) return 'side-or-ambiguous';
  const closing = hit.impulse * 2 / (1 + CONTACT.restitution);
  if (closing < 8) return 'low-energy';
  if (brakingFromCalm && !largestRisk) return 'lead-braking';
  // Not a responsibility finding: only select controlled high closing, clear lane, sustained throttle,
  // and an observed pre-impact point at which ordinary braking still had space.
  if (warnTicks >= 12 && adequate) return 'avoidable-rear-candidate';
  return 'insufficient-evidence';
}
const summaryState = v => ({ dist: cm(v.dist), kmh: cm(speedOf(v.car) * 3.6), lateral: cm(v.lateral), surface: v.surface, recoveries: v.recoveries });
const selectInput = f => ({ steer: f.steer, throttle: f.throttle, brake: f.brake });
const isPair = (e,a,b) => (e.a===a && e.b===b) || (e.a===b && e.b===a);
const reverse = (e,id) => e.a===id || e.b===id;

export function runFixture(o, { variant = 'A', tape = null, swapped = false, seed = 1, ticks = o.exitS ? 720 : 120 } = {}) {
  const cfg = VARIANTS[variant] || (variant === 'brake' ? {} : null);
  if (!cfg) throw Error('Unknown variant: ' + variant);
  if (!['A','brake'].includes(variant) && !tape) throw Error('An A tape is required for every perturbation');
  if (tape && tape.length !== ticks) throw Error('Replay duration mismatch');
  const race = createRace(track, { seed, startLights: false });
  const rearId = swapped ? 'car-1' : 'car-0', leadId = swapped ? 'car-0' : 'car-1';
  const third = 'car-2';
  race.cars.filter(c => ![rearId,leadId].includes(c.id)).forEach((c,i) => setPose(race,c.id,80+i*200,0,-5));
  setPose(race,rearId,o.s,o.u);
  setPose(race,leadId,o.s+o.gap,o.v,o.offset ?? 0);
  if (o.thirdGap != null) setPose(race,third,o.s+o.thirdGap,o.thirdSpeed ?? 0);
  const rear = race.byId[rearId], lead = race.byId[leadId], a = rear.session, b = lead.session;
  const rd = createHumanDriver(rearId), ld = createHumanDriver(leadId);
  setDriver(race,rearId,rd,{ log:false });
  let aiInput = null;
  if (o.ai && !tape) {
    const d = createAiDriver(leadId,track,{ pace:.84 });
    setDriver(race,leadId,{...d,peek(view){ const f=d.peek(view);aiInput=selectInput(f);return f; }},{ log:false });
  } else setDriver(race,leadId,ld,{ log:false });
  const commands = [], samples = {};
  let first = null, gate110 = null, exit = null, latest = null, heldUntil = 0, grassTicks = 0, brakeTicks = 0, wallTicks = 0;
  let warnTicks = 0, adequate = false, brakingFromCalm = false, largestRisk = false, limitedTicks = 0;
  for (let i=0; i<ticks; i++) {
    const fwd = forwardSpeed(a.car), lfwd = forwardSpeed(b.car), closing = fwd-lfwd;
    const gap = deltaS(track,a.s,b.s)-CONTACT.length, geom = shape(a,b);
    const rGuide = steerFor(a), lGuide = steerFor(b);
    const target = Math.sqrt(lfwd**2 + 2 * P.brakeDecel * .9 * Math.max(0,gap-2)) - (gap<3 ? 1 : 0);
    const follow = fwd>target ? { throttle:0,brake:1 } :
      fwd<target-.9&&!rGuide.brake ? { throttle:1,brake:0 } : { throttle:0,brake:rGuide.brake };
    const leadControl = o.hardLeadBrake ? { throttle:0,brake:1 } :
      { throttle:lfwd < o.v + .02*i - .05 ? .25 : 0,brake:0 };
    const frame = tape?.[i] || [
      { steer:rGuide.steer, ...(variant==='brake'?follow:{ throttle:1,brake:0 }) },
      { steer:lGuide.steer, throttle:leadControl.throttle,brake:leadControl.brake },
    ];
    if (frame[0].brake > 0) brakeTicks++;
    if (validThreat(gap,closing) && geom.lateral < 1.15 && frame[0].throttle >= .6 && frame[0].brake === 0) {
      if (warnTicks === 0) adequate = gap > closing**2/(2*P.brakeDecel)+.5;
      warnTicks++;
    } else { warnTicks=0; adequate=false; }
    // Fixture telemetry only: a hard brake before any appreciable closing speed is a
    // different sequence than a rear car already closing at speed. It is excluded conservatively.
    if (!o.ai && frame[1].brake >= .8 && closing < 3) brakingFromCalm = true;
    if (!brakingFromCalm && warnTicks>=12 && adequate) largestRisk=true;
    const logAt = race.contact.log.length;
    const lastRear = rear.contact.last?.tick, lastLead = lead.contact.last?.tick;
    const reduction = i<heldUntil && fwd>0 && !frame[0].brake && frame[0].throttle>0;
    // For forward positive throttle only, scaling input here yields the same acceleration as
    // scaling engineAccel in stepCar. This never modifies the actual brand/default parameters.
    if (reduction) limitedTicks++;
    rd.setInput(reduction ? {...frame[0], throttle:frame[0].throttle*(1-cfg.loss)} : frame[0]);
    ld.setInput(frame[1]);
    stepRace(race);
    commands.push(o.ai&&!tape ? [frame[0],aiInput] : frame);
    const events = race.contact.log.slice(logAt);
    const hit = events.find(e=>e.type==='start' && isPair(e,rearId,leadId) && e.impulse>0);
    if (hit && first===null) {
      const joined = events.some(e=>e!==hit&&e.type==='start'&&e.impulse>0&&(reverse(e,rearId)||reverse(e,leadId))) ||
        [lastRear,lastLead].some(t=>t!==undefined && hit.tick-t<=12);
      const kind=classify(hit,geom,{ joined, brakingFromCalm, warnTicks, adequate, largestRisk });
      let extra=0;
      const normalClosing = hit.impulse*2/(1+CONTACT.restitution);
      const immediately = speedOf(a.car), leadImmediately=speedOf(b.car);
      if (kind==='avoidable-rear-candidate') {
        if (cfg.speedLoss) {
          extra = Math.min(immediately,8,.28*normalClosing);
          const gain = (immediately-extra)/immediately;
          if (immediately>0) { a.car.vx *= gain; a.car.vy *= gain; }
        }
        if (cfg.ticks) heldUntil=i+cfg.ticks+1;
      }
      first={ tick:hit.tick,time:cm(hit.tick*DT), s:cm(a.s),kind,normalClosingKmh:cm(normalClosing*3.6),
        rearBeforeKmh:cm(fwd*3.6), rearAfterBaseKmh:cm(immediately*3.6), rearAfterVariantKmh:cm(speedOf(a.car)*3.6),
        leadBeforeKmh:cm(lfwd*3.6), leadAfterBaseKmh:cm(leadImmediately*3.6),
        warningTicks:warnTicks, brakeRoom:adequate, extraLossKmh:cm(extra*3.6) };
      latest=first.tick;
    }
    grassTicks += a.surface==='grass'; wallTicks += a.wallContact===0;
    if (race.tick===120 || race.tick===240 || race.tick===(latest??-120)+60 || race.tick===(latest??-240)+120) samples[race.tick] = summaryState(a);
    if (gate110===null && a.dist>=110) gate110={sec:cm(a.time),...summaryState(a)};
    if (exit===null && o.exitS && a.dist>=o.exitS-o.s) exit={sec:cm(a.time),...summaryState(a),grassSec:cm(grassTicks*DT),wallTicks};
  }
  return { first, commands, samples, gate110, exit, end:{...summaryState(a),grassSec:cm(grassTicks*DT),wallTicks,
    contacts:rear.contact.count, frontContacts:lead.contact.count, limitedTicks, brakeTicks} };
}
function lite({commands,...r}){return r;}
export function compareFixture(o,{swapped=false,ticks=o.exitS?720:120}={}){
 const A=runFixture(o,{swapped,ticks});
 const modes=Object.fromEntries(Object.keys(VARIANTS).map(m=>[m,m==='A'?lite(A):lite(runFixture(o,{variant:m,tape:A.commands,swapped,ticks}))]));
 modes.brake=lite(runFixture(o,{variant:'brake',swapped,ticks}));
 return modes;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 const wanted=process.argv.slice(2), fixtures=wanted.length?wanted:Object.keys(FIXTURES);
 for(const key of fixtures) {
   if(!Object.hasOwn(FIXTURES,key))throw Error('Available fixtures: '+Object.keys(FIXTURES).join(', '));
   const o=FIXTURES[key];
   console.log(JSON.stringify({fixture:key,options:o,result:compareFixture(o)}));
 }
}
