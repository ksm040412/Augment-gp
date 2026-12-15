#!/usr/bin/env python3
"""증강·진화·시너지 문서 검사 (개발용, 게임 실행에는 필요 없음)

실행: python3 tools/augment-check.py   (또는 npm run check:augments)
      python3 tools/augment-check.py --docs <폴더>   (검사용: 다른 폴더의 AUGMENTS.md·SYNERGIES.md·PRD.md, tests/augment-check.test.mjs)

카드 ID 찾기: 앞뒤가 영문·숫자가 아닌 C·R·L + 두 자리 (ID_RE). 'L03은'·'R10을'처럼 한글 조사가 붙어도 찾고, 'C99Turbo'·'L03x'처럼 영문이 붙은 낱말은 ID 로 보지 않는다 (Codex 3D-3b 검토 P3).
  (예전 \b 방식은 한글도 단어 글자로 봐서 조사가 붙은 ID 28개를 놓쳤다. PR #34 Codex 검토, 2026-12-15)

docs/AUGMENTS.md, docs/SYNERGIES.md, docs/PRD.md(6쪽)를 읽어 다음을 확인한다.
[실패] 하나라도 있으면 종료 코드 1.
  - 카드 60종: 일반 C01~C20, 희귀 R01~R22, 전설 L01~L18 (ID 중복·빠짐 없음)
  - 진화 10종: 대상 ID가 모두 카드 목록에 있고 중복 없음
  - 시너지 계열 10 · 특수 15 · 궁극 8, 특수는 2장·궁극은 3장, 모든 ID가 카드 목록에 있음
  - 특수·궁극에 함께 적은 카드 이름이 AUGMENTS.md 이름과 같음
  - PRD 6쪽 20종의 이름·효과가 AUGMENTS.md와 같음
  - AUGMENTS.md·PRD.md 본문에 나온 카드 ID가 모두 카드 목록에 있음
[알림] 실패로 치지 않고 사람이 판단할 내용.
  - 단계 열 기준 단계별 누적 카드 수와 문서 목표(17·20·35·45·60) 비교
  - 계열 '최대 두 계열' 규칙을 넘는 카드
"""
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / 'docs'
if '--docs' in sys.argv:
    DOCS = Path(sys.argv[sys.argv.index('--docs') + 1]).resolve()
ID_RE = re.compile(r'(?<![A-Za-z0-9])[CRL]\d\d(?![A-Za-z0-9])')
fails, notes = [], []


def fail(msg):
    fails.append(msg)


def tables(md):
    """'## 제목' 아래의 표를 {제목: [행(칸 목록)]} 로 돌려준다 (머리줄·구분줄 제외)."""
    out, head, rows = {}, None, None
    for line in md.split('\n'):
        m = re.match(r'^##+ (.*)$', line)
        if m:
            head = m.group(1).strip()
            continue
        if line.startswith('|') and head:
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if all(re.fullmatch(r':?-+:?', c) for c in cells):
                continue
            rows = out.setdefault(head, [])
            rows.append(cells)
    return {k: v[1:] for k, v in out.items()}  # 첫 행은 머리줄


aug_md = (DOCS / 'AUGMENTS.md').read_text(encoding='utf8')
syn_md = (DOCS / 'SYNERGIES.md').read_text(encoding='utf8')
prd_md = (DOCS / 'PRD.md').read_text(encoding='utf8')
aug_t = tables(aug_md)
syn_t = tables(syn_md)

# ── 카드 60종 ──
cards = {}  # id -> (이름, 단계, 효과)
for title, tier, n in (('일반 20종', 'C', 20), ('희귀 22종', 'R', 22), ('전설 18종', 'L', 18)):
    rows = aug_t.get(title)
    if rows is None:
        fail(f"AUGMENTS.md에 '{title}' 표가 없음")
        continue
    ids = []
    for r in rows:
        m = re.match(r'^([CRL]\d\d) (.+)$', r[0])
        if not m:
            fail(f"{title}: 카드 칸 형식 오류 '{r[0]}'")
            continue
        cid, name = m.groups()
        if cid in cards:
            fail(f'카드 ID 중복: {cid}')
        cards[cid] = (name, r[1], r[2])
        ids.append(cid)
    want = [f'{tier}{i:02d}' for i in range(1, n + 1)]
    if ids != want:
        fail(f'{title}: ID가 {want[0]}~{want[-1]} 순서와 다름 (실제 {len(ids)}개)')
    print(f'{title}: {len(ids)}개 {"[통과]" if ids == want else "[실패]"}')
print(f'카드 합계: {len(cards)}개 {"[통과]" if len(cards) == 60 else "[실패]"}')
if len(cards) != 60:
    fail(f'카드 합계 {len(cards)} ≠ 60')

# ── 진화 10종 ──
evo = aug_t.get('진화 10종 · 조건과 수치 제안', [])
evo_ids = [r[0] for r in evo]
bad = [i for i in evo_ids if i not in cards]
dup = [i for i, c in Counter(evo_ids).items() if c > 1]
ok = len(evo_ids) == 10 and not bad and not dup
print(f'진화: {len(evo_ids)}종 {"[통과]" if ok else "[실패]"}  대상 {" ".join(evo_ids)}')
if not ok:
    fail(f'진화 표: {len(evo_ids)}종, 없는 ID {bad}, 중복 {dup}')

# ── 시너지 10 · 15 · 8 ──
fam = syn_t.get('계열 10종 · 목록 중 3장', [])
spe = syn_t.get('특수 15종 · 두 장 모두', [])
ult = syn_t.get('궁극 8종 · 세 장 모두', [])
member = defaultdict(list)
for label, rows, want_n, size in (('계열', fam, 10, None), ('특수', spe, 15, 2), ('궁극', ult, 8, 3)):
    problems = []
    for name, cardcell, _effect in rows:
        ids = ID_RE.findall(cardcell)
        missing = [i for i in ids if i not in cards]
        if missing:
            problems.append(f'{name}: 없는 ID {missing}')
        if len(set(ids)) != len(ids):
            problems.append(f'{name}: ID 중복')
        if size and len(ids) != size:
            problems.append(f'{name}: {len(ids)}장 (기대 {size}장)')
        if label == '계열':
            if len(ids) < 3:
                problems.append(f'{name}: 목록이 3장보다 적음')
            for i in ids:
                member[i].append(name)
        else:  # 'ID 이름' 짝이 AUGMENTS 이름과 같은지
            for cid, nm in re.findall(r'(?<![A-Za-z0-9])([CRL]\d\d) ([^+]+?)\s*(?:\+|$)', cardcell):
                if cid in cards and cards[cid][0] != nm.strip():
                    problems.append(f"{name}: {cid} 이름 '{nm.strip()}' ≠ '{cards[cid][0]}'")
    names = [r[0] for r in rows]
    if len(set(names)) != len(names):
        problems.append('이름 중복')
    ok = len(rows) == want_n and not problems
    print(f'시너지 {label}: {len(rows)}종 {"[통과]" if ok else "[실패]"}')
    if len(rows) != want_n:
        fail(f'시너지 {label} {len(rows)}종 ≠ {want_n}')
    for p in problems:
        fail(f'시너지 {label} {p}')
total = len(fam) + len(spe) + len(ult)
print(f'시너지 합계: {total}종 {"[통과]" if total == 33 else "[실패]"}')

# ── PRD 6쪽 20종과 AUGMENTS 일치 ──
p6 = re.search(r'^## 4단계 기본 카드 20종 제안 \(6쪽\)$(.*?)^## ', prd_md, flags=re.M | re.S)
prd20 = {}
if p6:
    for line in p6.group(1).split('\n'):
        m = re.match(r'^\| ([CRL]\d\d) (.+?) \| (.+?) \| (.+?) \|$', line)
        if m:
            prd20[m.group(1)] = (m.group(2), m.group(4))
diff = [cid for cid, (nm, ef) in prd20.items() if cid not in cards or cards[cid][0] != nm or cards[cid][2] != ef]
ok = len(prd20) == 20 and not diff
print(f'PRD 6쪽 기본 {len(prd20)}종과 AUGMENTS 이름·효과 일치 {"[통과]" if ok else "[실패]"}')
if not ok:
    fail(f'PRD 6쪽: {len(prd20)}종, 불일치 {diff}')

# ── 본문에 나온 ID가 모두 있는지 ──
for label, text in (('AUGMENTS.md', aug_md), ('SYNERGIES.md', syn_md), ('PRD.md', prd_md)):
    found = ID_RE.findall(text)
    refs = set(found)
    missing = sorted(refs - set(cards))
    print(f'{label} 본문 참조 ID {len(refs)}개 · {len(found)}곳 {"[통과]" if not missing else "[실패]"}')
    if missing:
        fail(f'{label}: 카드 목록에 없는 ID {missing}')

# ── [알림] 단계별 누적 수 ──
by_stage = Counter()
for cid, (_n, st, _e) in cards.items():
    if not st.isdigit():
        fail(f'{cid}: 단계 칸이 숫자가 아님 ({st})')
        continue
    by_stage[int(st)] += 1
goal = {3: 17, 4: 20, 6: 35, 7: 45, 8: 60}
print('[알림] 단계 열 기준 누적 카드 수 (문서 목표와 비교, 실패로 치지 않음)')
for st in sorted(set(by_stage) | set(goal)):
    cum = sum(v for k, v in by_stage.items() if k <= st)
    g = goal.get(st)
    mark = '' if g is None else (' = 목표' if cum == g else f' ≠ 목표 {g}')
    print(f'  {st}단계까지 {cum}종{mark}')
    if g is not None and cum != g:
        notes.append(f'{st}단계 누적 {cum}종 ≠ 목표 {g}종')

# ── [알림] 두 계열 초과 ──
over = {cid: fs for cid, fs in member.items() if len(fs) > 2}
none = sorted(set(cards) - set(member))
print(f'[알림] 세 계열 이상에 속한 카드: {len(over)}장' + ''.join(f'\n  {c}: {", ".join(f)}' for c, f in sorted(over.items())))
print(f'[알림] 어느 계열에도 없는 카드: {len(none)}장 {" ".join(none)}')
for c, f in sorted(over.items()):
    notes.append(f'{c} 계열 {len(f)}개')

print()
for n in notes:
    print('알림:', n)
for f in fails:
    print('실패:', f)
print('결과:', '모두 통과' if not fails else f'실패 {len(fails)}건')
sys.exit(1 if fails else 0)
