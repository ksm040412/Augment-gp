import test from 'node:test';
import assert from 'node:assert/strict';
import {createCadence,qualityReport,timing} from '../../js/online/o1-diagnostics.js';
test('RTT distribution uses median, nearest-rank p95, maximum and consecutive RTT variation',()=>{
  assert.deepEqual(timing([100,20,60,80]),{n:4,mean:65,median:70,p95:100,max:100,jitter:46.67});
  assert.equal(timing([]).median,null);assert.equal(timing([0]).jitter,null);
});
test('only actual submissions count, independently of 20 Hz packets, and a paused gap is not a render/network stall',()=>{
  const c=createCadence();
  for(let t=0;t<=1000;t+=50)c.snapshot(t,{serverNow:t,tick:t*.06});
  for(let i=0;i<=60;i++)c.draw(i*1000/60);
  let s=c.read(1000);
  assert.ok(Math.abs(s.submissionFps-60)<.05);
  assert.equal(s.snapshots,21);assert.equal(s.arrivalIntervalsMs.mean,50);assert.equal(s.submitGapsOver100ms,0);
  c.boundary();c.draw(5000);c.snapshot(5000,{serverNow:5000,tick:100});assert.equal(c.read(5000).arrivalGapsOver150ms,0);
  c.reset();assert.equal(c.read(5010).submittedIntervalsMs.n,0);assert.equal(c.read(5010).lastSubmitAgeMs,null);
});
test('late/burst means app delivery pattern, not scheduling or server physics stall',()=>{
  const c=createCadence(),shot=(t,s,n)=>c.snapshot(t,{serverNow:s,tick:n});
  shot(0,1000,0);shot(175,1050,3);shot(176,1100,6);shot(176,1100,6);shot(500,1400,24);shot(501,1450,27);
  const r=c.read(510);assert.equal(r.arrivalGapsOver150ms,2);assert.equal(r.lateThenBurstCount,1);assert.equal(r.snapshots,5);
  assert.equal(r.lastSnapAgeMs,9);assert.equal(r.serverStampIntervalsMs.p95,300);
});
test('reports contain only aggregate diagnostics, no recognized settlement/seat credentials or room codes',()=>{
  const c=createCadence(),s=qualityReport({endpoint:'test.invalid',phase:'RACING',connected:true,render:c.read(500),
    net:{rttSummary:timing([]),telemetry:{runId:'secretrun',traffic:{inBytes:10,outBytes:20},token:'secretkey'},drops:0,
      inBytes:100,outBytes:25,lastDisconnect:null,schedulerGaps:0},pred:{maxCorrectionM:0.7,token:'secretseat'},now:new Date(0)});
  assert.deepEqual(s.server.roomTrafficBytes,{rx:10,tx:20});assert.equal(s.correction.maxM,.7);
  assert.equal(JSON.stringify(s).includes('secret'),false);assert.equal(s.view.submissionFps,null);
});

import {readStat} from './operator-process-sample.mjs';
test('operator-only Linux sample reads the server process, not descendants or command arguments',()=>{
  const f=Array(35).fill('0');f[0]='S';f[11]='92';f[12]='12';f[19]='98765';f[13]='500';
  assert.deepEqual(readStat('83 (worker (node)) '+f.join(' '),'VmRSS:   8192 kB\n'),{cpuTicks:104,rssKiB:8192,start:'98765'});
});
