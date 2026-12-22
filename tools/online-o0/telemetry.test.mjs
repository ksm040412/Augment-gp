import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRaceTelemetry } from './telemetry.mjs';

function clocked(runId = 'trial') {
  let clock = 0;
  const meter = createRaceTelemetry({runId, now: () => clock});
  const mark = (at, phase, steps, shots) => { clock = at; meter.observe(phase, steps, shots); };
  const sample = at => { clock = at; return meter.sample(); };
  return { meter, mark, sample };
}

test('join, shared 20 s pick and 3 s resume contribute no racing time or fictitious zero-Hz rate', () => {
  const c = clocked();
  c.mark(0, 'LOBBY', 0, 0);
  assert.equal(c.sample(0).total.physicsHz, null);
  c.mark(200, 'PICK', 0, 0);
  c.mark(20200, 'RESUME', 0, 0);
  const m = c.sample(22200);
  for (const s of [m.recent, m.total]) {
    assert.equal(s.raceMs, 0); assert.equal(s.physicsHz, null); assert.equal(s.snapshotHz, null);
  }
  c.mark(23200, 'RACING', 0, 0);
  assert.equal(c.sample(23200).total.physicsHz, null);
  // Distinguish unobserved from a running server which delivers no steps.
  assert.equal(c.sample(23250).total.physicsHz, 0);
});

test('actual room counters, final step entering PICK/FINISHED, real racing-only denominator and idempotent observation', () => {
  const c = clocked();
  c.mark(0, 'RACING', 0, 0);
  for (let i = 1; i <= 60; i++) c.mark(1000 * i / 60, i === 60 ? 'PICK' : 'RACING', i, Math.floor(i / 3));
  const done = c.sample(2000);
  assert.deepEqual(done.total, {sinceMs: 0, raceMs: 1000, physicsTicks: 60, snapshots: 20, physicsHz: 60, snapshotHz: 20});
  c.mark(21000, 'RESUME', 60, 20);
  assert.equal(c.sample(23000).recent.physicsHz, null);
  c.mark(24000, 'RACING', 60, 20);
  c.mark(25000, 'FINISHED', 120, 40);
  c.mark(25000, 'FINISHED', 120, 40);
  c.mark(25001, 'FINISHED', 110, 38); // stale counters must not count twice on the next sample
  assert.deepEqual(c.sample(25500).total, {sinceMs: 0, raceMs: 2000, physicsTicks: 120, snapshots: 40, physicsHz: 60, snapshotHz: 20});
  assert.equal(c.sample(25500).recent.physicsHz, 60);
  assert.equal(c.sample(70000).total.raceMs, 2000);
  assert.equal(c.sample(70000).recent.physicsHz, null);
});

test('5 s window records overload rather than assuming 60 Hz; recovery evicts earlier stalled interval', () => {
  const c = clocked();
  c.mark(0, 'RACING', 0, 0);
  for(let i=1; i<=60; i++) c.mark(i * 1000 / 60, 'RACING', i, Math.floor(i / 3));
  c.mark(11000, 'RACING', 65, 21); // scheduler clamps catch-up at five steps
  let m = c.sample(11000);
  assert.equal(m.total.raceMs, 11000);
  assert.equal(m.total.physicsTicks, 65);
  assert.equal(m.recent.raceMs, 5000); assert.equal(m.recent.sinceMs, 6000);
  assert.equal(m.recent.physicsHz, 1); assert.equal(m.recent.snapshotHz, .2);
  for(let i=1; i<=360; i++) c.mark(11000 + i * 1000 / 60, 'RACING', 65 + i, 21 + Math.floor(i / 3));
  m = c.sample(17000);
  assert.equal(m.recent.raceMs, 5000); assert.equal(m.recent.physicsHz, 60); assert.equal(m.recent.snapshotHz, 20);
  assert.ok(m.total.physicsHz < 26); // all active wall time, not just the latest five seconds
  assert.equal(c.sample(17023).recent.sinceMs, 12100);
});

test('actual UTF-8 payload bytes count deliveries, not logical broadcasts or estimated frame sizes', () => {
  const { meter } = clocked();
  const request = Buffer.byteLength(JSON.stringify({type:'pick',name:'레이스'}));
  const response = Buffer.byteLength(JSON.stringify({type:'snapshot',tick:3}));
  meter.traffic('in', request);
  meter.traffic('out', response); meter.traffic('out', response);
  meter.traffic('out', -1); meter.traffic('out', NaN); meter.traffic('in', 12.5); meter.traffic('bad', 100);
  assert.deepEqual(meter.sample().traffic, {inBytes: request, outBytes: response * 2, inMessages: 1, outMessages: 2});
  // Reading another report does not log itself or mutate counters.
  assert.deepEqual(meter.sample(), meter.sample());
});

test('one match owns its telemetry; disconnect samples have a strict bound and contain timestamps only', () => {
  const { meter:a } = clocked('alpha'), { meter:b } = clocked('beta');
  const empty = b.sample().disconnects;
  assert.deepEqual(empty, {count:0, lastAtMs:null, recentAtMs:[]});
  for(let i=0; i<100; i++) a.disconnect(i*5);
  const d = a.sample().disconnects;
  assert.equal(d.count, 100); assert.equal(d.lastAtMs, 495); assert.equal(d.recentAtMs.length, 12);
  assert.equal(d.recentAtMs[0], 440);
  d.recentAtMs.length = 0;
  assert.equal(a.sample().disconnects.recentAtMs.length, 12);
  assert.equal(b.sample().disconnects.count, 0);
});

test('absolute counters on initial observation are a baseline; nonzero clock origin and backwards timestamps never invent work', () => {
  const meter = createRaceTelemetry({runId:'late', now:()=>1234.5});
  meter.observe('RACING', 125, 41, 1234.5);
  meter.observe('RACING', 128, 42, 1284.5);
  meter.observe('RACING', 400, 150, 1240); // out-of-order clock
  meter.observe('PICK', 129, 43, NaN);
  const m = meter.sample(1284.5);
  assert.equal(m.total.sinceMs, 1234.5); assert.equal(m.recent.raceMs, 50);
  assert.equal(m.total.physicsTicks, 3); assert.equal(m.total.physicsHz, 60); assert.equal(m.total.snapshotHz, 20);
  assert.equal(m.phase, 'RACING');
  assert.throws(()=>createRaceTelemetry({windowMs:0}), RangeError);
});

test('opt-in O1 telemetry adds only a whitelisted close category; O0 shape stays unchanged',()=>{
  const make=includeCloseReason=>createRaceTelemetry({runId:'one',now:()=>0,includeCloseReason});
  const old=make(false),o1=make(true);
  old.disconnect(1,'native-heartbeat');o1.disconnect(1,'native-heartbeat');
  assert.equal('lastCloseReason' in old.sample(1).disconnects,false);
  assert.equal(o1.sample(1).disconnects.lastCloseReason,'native-heartbeat');
  o1.disconnect(2,'not an allowed string');
  assert.equal(o1.sample(2).disconnects.lastCloseReason,'transport-lost');
});
