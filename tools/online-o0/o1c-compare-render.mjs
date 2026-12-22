// Compares identical fixture runs; strictly guards authoritative state and the no-contact path.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
const [beforePath,afterPath,mode]=process.argv.slice(2);
assert.ok(!mode||mode==='--fractional-own','unknown comparison mode');
const fractional=mode==='--fractional-own';
assert.ok(beforePath&&afterPath,'usage: node o1c-compare-render.mjs before.json after.json');
const read=p=>JSON.parse(readFileSync(p,'utf8')).rows;
const before=read(beforePath),after=read(afterPath);
const sameFields=['scene','rttMs','firstContact','collisionTickFromSetup','authoritativeContactStarts',
  'damageHits','spinStarts','duplicateDamage','duplicateStarts','resume','counterAt','bytes','finalAuthoritativeCarsMatch',
  'maxReconcileM',...(!fractional?['selfPresentationDigest','settleMs']:[])];
assert.equal(after.length,before.length);
const vals=['frame_m','notice_m','pre_overlap_m','post_overlap_m','notice_reversals','close_relative_p95_m','local_post_p95_m'];
const data=x=>[x.relativeFrame.maxM,x.relativeFrame.noticeMaxM,x.renderOverlap.maxBeforeImpactKnownM,
  x.renderOverlap.maxAfterImpactKnownM,x.relativeFrame.noticeReversals.length,x.relativeFrame.closeError.p95M,x.post1s.p95M];
console.log(['scene','rtt_a_ms','rtt_b_ms',...vals.flatMap(v=>['before_'+v,'after_'+v])].join(','));
for(let i=0;i<after.length;i++){
  const a=before[i],b=after[i],key=[a.scene,...a.rttMs].join(',');
  for(const k of sameFields)assert.ok(isDeepStrictEqual(a[k],b[k]),key+' changed '+k);
  assert.ok(b.renderOverlap.maxAfterImpactKnownM<=.1,key+' post-impact overlap');
  if(fractional){
    assert.ok(b.relativeFrame.noticeMaxM<=a.relativeFrame.noticeMaxM+.05,key+' impact notice step');
    assert.ok(b.relativeFrame.maxM<=a.relativeFrame.maxM+.10,key+' worst display step');
    assert.ok(b.relativeFrame.noticeReversals.length<=a.relativeFrame.noticeReversals.length,key+' notice order change');
    assert.ok(b.renderOverlap.maxAfterImpactKnownM<=a.renderOverlap.maxAfterImpactKnownM+.01,key+' known-impact overlap');
    for(let j=0;j<a.settleMs.length;j++){
      const [before,after]=[a.settleMs[j],b.settleMs[j]];
      if(before!==null)assert.ok(after!==null&&after<=before+16.668,key+' slower recovery by more than one frame');
    }
  }
  if(!a.authoritativeContactStarts){
    assert.equal(b.renderOverlap.maxM,0,key+' fabricated overlap in a no-contact scenario');
    assert.ok(b.relativeFrame.maxM<=a.relativeFrame.maxM+.10,key+' clean drive jump regression');
    assert.ok((b.relativeFrame.closeError.p95M??0)<=(a.relativeFrame.closeError.p95M??0)+.10,key+' close drive error');
    if(a.passed)assert.equal(b.relativeFrame.overallReversals,2,key+' exactly one crossing per view of a clean pass');
    else if(a.scene==='cleanParallel')assert.equal(b.relativeFrame.overallReversals,0,key+' parallel phantom crossover');
  }
  if(!fractional&&a.relativeFrame.noticeMaxM>3)assert.ok(b.relativeFrame.noticeMaxM<a.relativeFrame.noticeMaxM*.60,key+' impact snap not improved');
  const A=data(a),B=data(b);
  console.log([key,...A.flatMap((x,j)=>[x,B[j]])].join(','));
}
