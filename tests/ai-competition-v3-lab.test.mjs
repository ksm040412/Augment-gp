// Exercise the review form's real script without booting the race renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { resolveAg07AiPolicy } from '../js/ui/ag07-ai-route.js';

test('review presets set seed, track and difficulty without submitting; review buttons opt in explicitly',async()=>{
  const html=readFileSync(new URL('../ai-lab.html',import.meta.url),'utf8');
  assert.match(html, /<form action="\.\/index.html" method="get">/);
  assert.match(html, /name="seasonSeed"[^>]+value="43921"/);
  assert.doesNotMatch(html, /name="ai"[^>]*type="hidden"/);
  for(const policy of ['competition-v2','competition-v3-release','competition-v3-hold']){
    assert.ok(html.includes('name="ai" value="'+policy+'"'));
    assert.equal(resolveAg07AiPolicy(new URLSearchParams({ai:policy}),{ag07Ready:true}),policy);
  }
  const values={circuit:'harbor-ring',difficulty:'normal','season-seed':'43921','launch-seed':'59',round:'3','comparison-preset':'harbor'};
  const fields=Object.fromEntries(Object.entries(values).map(([id,value])=>[id,{
    value, options:[], handlers:new Map(),
    replaceChildren(...opts){this.options=opts;},
    addEventListener(name,callback){this.handlers.set(name,callback);},
    fire(name){this.handlers.get(name)?.();},
  }]));
  const priorDocument=globalThis.document,priorOption=globalThis.Option;
  try{
    globalThis.document={getElementById:id=>fields[id]};
    globalThis.Option=class {constructor(label,value){Object.assign(this,{label,value});}};
    await import('../js/ui/ag07-ai-lab.js');
    assert.equal(fields.circuit.options.length,10);
    fields['comparison-preset'].value='aero';
    fields['comparison-preset'].fire('change');
    assert.deepEqual(['circuit','difficulty','season-seed','launch-seed','round'].map(k=>fields[k].value),
      ['aero-field','hard','90613','59','3']);
    fields['season-seed'].value='72';
    fields['season-seed'].fire('input');
    assert.equal(fields['comparison-preset'].value,'');
    assert.equal(fields['season-seed'].value,'72');
  }finally{
    if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;
    if(priorOption===undefined)delete globalThis.Option;else globalThis.Option=priorOption;
  }
});
