import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {collectAppFiles,ROOT} from '../tools/app-files.mjs';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('critical loading shell is identical to local menu CSS and generated course brief',()=>{
  execFileSync(process.execPath,['tools/race-loading-build.mjs','--check'],{cwd:ROOT});
  const html=read('index.html');
  assert.ok(html.indexOf("dataset.raceLoading='boot'")<html.indexOf('id="game-styles"'));
  assert.ok(html.indexOf('id="race-loading-inline"')<html.indexOf('id="screen"'));
  const brief=JSON.parse(read('js/ui/race-loading-entry.js').match(/const COURSES=(\{[^\n]+\});/)[1]);
  assert.equal(Object.keys(brief).length,10);
  for(const c of AG07_COURSES){
    assert.equal(brief[c.id].ko,c.ko);assert.equal(brief[c.id].en,c.en);assert.equal(brief[c.id].hint,c.hint);
    assert.ok(brief[c.id].length>2000&&brief[c.id].d.startsWith('M')&&brief[c.id].d.endsWith('Z'));
  }
});
test('all loading screen runtime and track artwork are in the offline bundle',()=>{
  const app=new Set(collectAppFiles());
  for(const f of ['css/race-loading.css','js/ui/race-loading-entry.js',...AG07_COURSES.map(c=>'art/ag07/circuits/'+c.id+'.webp')])assert.ok(app.has(f),f);
});
