// tools/augment-check.py 회귀 검사: 한글 조사가 붙은 카드 ID('L03은', 'R10을')도 찾는지 (PR #34 Codex 검토, 2026-12-15).
// 예전 \b 방식은 한글을 단어 글자로 봐서 조사가 붙은 ID 28곳을 놓쳤다 → 없는 ID 'L99은'을 넣어도 통과했다.
// python3 가 없으면 이 검사는 건너뛴다(건너뜀으로 표시되고 통과로 세지 않는다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const TOOL = join(ROOT, 'tools/augment-check.py');
const hasPython = spawnSync('python3', ['--version']).status === 0;
const FILES = ['AUGMENTS.md', 'SYNERGIES.md', 'PRD.md'];

function run(edit) {
  const dir = mkdtempSync(join(tmpdir(), 'agp-aug-'));
  try {
    for (const f of FILES) copyFileSync(join(ROOT, 'docs', f), join(dir, f));
    if (edit) edit(dir);
    const r = spawnSync('python3', [TOOL, '--docs', dir], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const places = (out, label) => Number((out.match(new RegExp(`${label} 본문 참조 ID \\d+개 · (\\d+)곳`)) || [])[1]);

test('실제 문서: 모두 통과, 조사가 붙은 ID까지 센 참조 수 (AUGMENTS 140 · SYNERGIES 169 · PRD 47곳)', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run();
  assert.equal(r.code, 0, r.out);
  assert.equal(places(r.out, 'AUGMENTS.md'), 140);
  assert.equal(places(r.out, 'SYNERGIES.md'), 169);
  assert.equal(places(r.out, 'PRD.md'), 47);
});

// 과충전 조합에 쓰인 L05 외에도, 승인 3단계 충전값을 설명하는
// 괄호의 L05를 일반 본문 참조로 센다 (과충전 설계 자체는 미구현).
test('SYNERGIES 과충전 본문 주석의 L05도 실제 카드 참조다', { skip: !hasPython && 'python3 없음' }, () => {
  const edit = (to) => (dir) => {
    const p = join(dir, 'SYNERGIES.md');
    const source = readFileSync(p, 'utf8');
    const annotation = '3단계 L05 기준 120→96km/h';
    assert.equal(source.split(annotation).length, 2);
    writeFileSync(p, source.replace(annotation, to));
  };
  const omitted = run(edit('3단계 기준 120→96km/h'));
  assert.equal(omitted.code, 0, omitted.out);
  assert.equal(places(omitted.out, 'SYNERGIES.md'), 168);
  const unknown = run(edit('3단계 L99는 기준 120→96km/h'));
  assert.equal(unknown.code, 1, unknown.out);
  assert.match(unknown.out, /SYNERGIES\.md: 카드 목록에 없는 ID \['L99'\]/);
});

test('조사가 붙은 없는 ID (L99은·R16을·C21과) 를 넣으면 실패로 잡는다', { skip: !hasPython && 'python3 없음' }, () => {
  for (const [file, word, id] of [['AUGMENTS.md', 'L99은', 'L99'], ['PRD.md', 'R16을', 'R16'], ['SYNERGIES.md', 'C21과', 'C21']]) {
    const r = run((dir) => appendFileSync(join(dir, file), `\n검사용 문장: ${word} 없는 카드다.\n`));
    assert.equal(r.code, 1, `${word}: ${r.out}`);
    assert.match(r.out, new RegExp(`${file}: 카드 목록에 없는 ID \\['${id}'\\]`));
  }
});

test('조사가 붙은 있는 ID 는 통과하고 참조 수에 더해진다', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run((dir) => appendFileSync(join(dir, 'PRD.md'), '\n검사용 문장: L03은 출발 전용이고 R10을 고른다.\n'));
  assert.equal(r.code, 0, r.out);
  assert.equal(places(r.out, 'PRD.md'), 49);
});

test('ID 처럼 보이는 다른 글자는 ID 로 세지 않는다 (AC10, C100, C1, R2)', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run((dir) => appendFileSync(join(dir, 'PRD.md'), '\n검사용 문장: AC10 C100 C1 R2 C99Turbo 는 카드가 아니다.\n'));
  assert.equal(r.code, 0, r.out);
  assert.equal(places(r.out, 'PRD.md'), 47);
});

test('특수·궁극의 카드 ID와 이름을 대조한다 (이름이 틀리면 실패)', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run((dir) => {
    const p = join(dir, 'SYNERGIES.md');
    writeFileSync(p, readFileSync(p, 'utf8').replace('C04 카본 브레이크 + L05 파워 뱅크', 'C04 카본 브레이크 + L05 파워뱅크'));
  });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /과충전: L05 이름 '파워뱅크' ≠ '파워 뱅크'/);
});

for (const [file, before, after] of [
  ['SYNERGIES.md', ' 또는 C08 롱 기어', ''],
  ['SYNERGIES.md', ' 또는 C08 롱 기어', ' 또는 C01 고회전 엔진'],
  ['PRD.md', '차량마다 기본 리롤 4회', '차량마다 기본 리롤 2회'],
  ['PRD.md', '누른 슬롯 하나만', '세 장 모두'],
  ['PRD.md', '| 1전 | 하버 링 · `harbor-ring` |', '| 1전 | 에어로 필드 · `aero-field` |'],
  ['PRD.md', '| 10전 | 메리디언 GP · `meridian-gp` |', '| 10전 | 하버 링 · `harbor-ring` |'],
  ['PRD.md', '10코스 · 10전 · 100랩', '3코스 · 9전 · 90랩'],
  ['PRD.md', '진행 중인 시즌을 10코스 일정으로 치환하지 않는다', '진행 중인 시즌을 10코스 일정으로 바꾼다'],
]) {
  test('v1.8·v1.9 문서 오류 검출 · ' + before + ' → ' + after, { skip: !hasPython && 'python3 없음' }, () => {
    const result = run((dir) => {
      const path = join(dir, file);
      const source = readFileSync(path, 'utf8');
      assert.ok(source.includes(before));
      writeFileSync(path, source.replace(before, after));
    });
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /결과: 실패/);
  });
}

// Codex 3D-3b 검토 P3 (2026-12-15): 뒤에 영문이 붙은 낱말(C99Turbo)을 카드 ID 'C99'로 잘못 찾아 실패시켰다.
// 뒤쪽도 영문·숫자가 아닐 때만 ID 로 본다. 한글 조사(L99은)는 그대로 찾는다 (위 검사).
test('영문이 붙은 낱말 (C99Turbo, L03x, R10ABS) 은 ID 로 세지 않는다', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run((dir) => appendFileSync(join(dir, 'PRD.md'), '\n검사용 문장: C99Turbo L03x R10ABS 는 카드가 아니다.\n'));
  assert.equal(r.code, 0, r.out);
  assert.equal(places(r.out, 'PRD.md'), 47);
});

test('영문 낱말과 조사가 붙은 ID 가 섞여도 조사 쪽은 그대로 잡는다 (C99Turbo 는 무시, C99는 실패)', { skip: !hasPython && 'python3 없음' }, () => {
  const r = run((dir) => appendFileSync(join(dir, 'PRD.md'), '\n검사용 문장: C99Turbo 와 달리 C99는 없는 카드다.\n'));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /PRD\.md: 카드 목록에 없는 ID \['C99'\]/);
});
