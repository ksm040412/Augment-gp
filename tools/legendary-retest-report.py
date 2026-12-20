"""Verify and report the fixed Node retest matrix. Pass --partial for an unfinished run."""
import collections
import json
from pathlib import Path
from statistics import mean, median
import sys

src = Path(sys.argv[1])
partial = '--partial' in sys.argv
dest = Path(__file__).resolve().parent.parent / 'docs'
def read(name):
    f = src / (name + '.jsonl')
    if partial and not f.exists():
        return []
    return [json.loads(x) for x in f.read_text().splitlines() if x.strip()]

names = {'L04-single':'L04 단독','L08-single':'L08 단독','redzone':'레드존','final-sprint':'최후의 질주','rank':'순위별 신규 전설'}
courses = {'harbor-ring':'하버 링','aero-field':'에어로 필드','lumen-city':'루멘 시티'}
seeds = {9:'기존 기준',42:'독립검수',314159:'신규 홀드아웃'}
roles = {'leader':'선두권','mid':'중위','back':'후미'}
ds = {'normal':'보통','hard':'어려움'}
scouts = sorted(read('scouts')+read('scouts-lead')+read('scouts-anchor'),key=lambda r:(r['difficulty'],r['raceRound'],r['pace']))
rows = sorted(read('single')+read('synergy')+read('ranks'),
    key=lambda r:(list(names).index(r['group']),list(courses).index(r['course']),r['seasonSeed'],r['difficulty'],r.get('role') or '',r['arm']))
sets = collections.defaultdict(dict)
for r in rows:
    k=(r['group'],r['course'],r['seasonSeed'],r['difficulty'],r['role'])
    assert r['arm'] not in sets[k],r
    assert r['points']==39 and r['finishers']==8 and r['vehicleLaps']==80 and len(r['laps'])==10,r
    assert r['quick']<=r['passes']
    for e in r['effects'].values():
        assert 0<=e['positive']<=e['actual']<=e['held'],r
    sets[k][r['arm']]=r
pairs={g:[arms for k,arms in sets.items() if k[0]==g and len(arms)==3] for g in names}
if not partial:
    assert len(scouts)==30
    assert len(rows)==90
    assert [len(pairs[g]) for g in names]==[9,9,3,3,6]
for p in sets.values():
    x=next(iter(p.values()))
    for a in p.values():
        for k in ['course','seasonSeed','raceSeed','launchSeed','go','difficulty','raceRound','pace']:
            assert a[k]==x[k],(a[k],x[k],k)
        if a['group']!='rank':
            assert a['spec']==x['spec']
            k='l08' if a['focus']=='L04' else 'l04'
            assert a['overrides'][k]==x['overrides'][k]

old=[json.loads(s) for s in (dest/'measurements/ag07-legendary-first-wave.jsonl').read_text().splitlines()]
out=[]
def m(s=''):
    out.append(s)
def f(x):
    return f'{x:+.3f}'
def ss(x):
    return f'{x/60:.2f}'
def tables(g):
    return ('20','17','15') if g=='L08-single' else ('a','b','c')
def delta(p,a,b):
    return p[a]['elapsed']-p[b]['elapsed']

m('# AG07 전설 밸런스 재검증')
m()
m(f'**완주 {len(rows)}경기 · {len(rows)*8}대 · {len(rows)*80} 차량랩.** Node 60Hz 실제 경기, 8대 × 10랩·39점 정산을 확인했다. 순위 사전 주행 {len(scouts)}회는 완주 수치에서 제외했다. 사람 실기기 기록이나 Safari FPS가 아니다.')
m()
if not partial:
    m('## 채택 권고')
    m()
    m('- **L04: C(+40% / −8% / 10초)를 다음 후보로.** 단독 C는 9/9 더 빠르고 B(12초)는 9/9 더 느렸다. 레드존·최후의 질주에서 C는 각 2/3 개선했지만 작은 역효과와 추월 지표 변화가 있었으므로, 조합 없는 결과를 전체 경기의 확정 밸런스로 확대하지 않는다.')
    m('- **L08: −17%를 다음 후보로.** −17%는 9/9 개선하고 루멘 이상치를 만들지 않았다. −15%는 일부 경주에서 더 빠르지만 루멘 시드9의 +11.347초를 재현했다. 무조건 완화할수록 좋은 카드라는 결론을 내리지 않는다.')
    m('- **L12·L13: 현 시험값 유지.** L12는 1위 장착 후 선두를 유지한 경기에서 실제 효과 0으로 정상 작동하고, 중위·후미에서는 활성화된다. L13은 6개 층 모두 실제 7중첩에 도달했지만 대표 1코스 AI 대행 결과다. 적용 범위를 확대하기 전에 사람 주행·발동 UI와 순위에 따른 선택 가치를 같이 확인한다.')
    m()
m('## 방법')
m()
m('- 단독 비교: 보통 1전, car-0 8번 그리드, launchSeed 59/raceSeed 1, 하버 링·에어로 필드·루멘 시티. 시즌 시드 9는 기존 기준, 42는 독립 검수, 314159는 사전에 고정한 신규 홀드아웃.')
m('- 같은 candidate 풀과 차·AI·시드·나머지 증강·물리를 유지하고 대상 카드 수치 하나만 바꿨다. 카드는 실제 랩 경계에서 지정 장착했다. 실제 AI 7대는 새로운 덱 추첨이 끼어들지 않도록 무장착이다. 자연 후보 출현률 및 인간 조작을 의미하지 않는다. 정차·랩·순위·차량 속도 주입 없음.')
m('- L04 A=+35% 가속·−8% 그립·10초, B=+35/−8/12초, C=+40/−8/10초. L08 최고속 +15%·가속 +18%를 유지하고 제동 −20/−17/−15%만 변경. 기존 스탯 상한 뒤 guard 파손 계수, 자동복구 반 랩 5, 기본 반응 출발. 이 지정 경기에서는 긴급 정비/선택 일시정지 없음.')
m('- Δ = 해당 안 − 대조안, 음수가 빠름. 평균/중앙/최악은 짝지은 Δ의 통계다. 접촉은 시작 이벤트, 복구는 강제 위치 복귀, 별도 파손도 복구 합은 JSONL에 기록. 빠른 재추월은 동일 쌍 역방향 공인 추월 300틱 이내. 잔디 진입·벽 충격·줄주행 10Hz·상한 절삭 1Hz 샘플을 별도로 구분한다. 효과 적용 시간은 음수 비용도 포함하며 순효익과 같지 않다.')
m()
m('## 완주, 위험, 실제 활성')
m()
m('| 항목 | 비교 | 쌍 수 | 평균 / 중앙 / 최악(초) | 개선 / 악화 | 접촉 / 스핀 / 강제복구 Δ | 추월 / 빠른 재추월 Δ | 실효 중앙(초) | 절삭 평균(bp)* |')
m('|---|---|---:|---:|---:|---:|---:|---:|---:|')
for g in list(names)[:4]:
    s=pairs[g]
    if not s:
        continue
    a,b,c=tables(g)
    for x in (b,c):
        d=[delta(p,x,a) for p in s]
        def sums(k):
            return sum(p[x][k]-p[a][k] for p in s)
        active=ss(median(p[x]['effects'][p[x]['focus']]['actual'] for p in s))
        clip=mean(sum(p[x]['clipMeanBp']) for p in s)
        m(f'| {names[g]} | {x.upper()} / {a.upper()} | {len(d)} | {f(mean(d))} / {f(median(d))} / {f(max(d))} | {sum(x<0 for x in d)} / {sum(x>0 for x in d)} | {sums("contacts")} / {sums("spins")} / {sums("recovery")} | {sums("passes")} / {sums("quick")} | {active} | {clip:.1f} |')
m()
m('* 합산한 최고속/가속/그립/제동 명목값 중 실제 제한된 부분의 표본 평균. 100bp=1%p이며 랩타임 손실로 직접 환산하지 않는다.')
m()
m('| 항목 | 코스 / 시드 | 기준 A/−20 | 안 2 (B/−17) | 안 3 (C/−15) | 안 2/3의 Δ(초) | 접촉 / 잔디 / 강제복구 (각 A→B→C) |')
m('|---|---|---:|---:|---:|---:|---|')
for g in list(names)[:4]:
    for p in pairs[g]:
        a,b,c=(p[x] for x in tables(g))
        cells=['→'.join(str(r[x]) for r in (a,b,c)) for x in ('contacts','grassEpisodes','recovery')]
        m(f'| {names[g]} | {courses[a["course"]]} / {a["seasonSeed"]} ({seeds[a["seasonSeed"]]}) | {a["elapsed"]:.3f} | {b["elapsed"]:.3f} | {c["elapsed"]:.3f} | {f(b["elapsed"]-a["elapsed"])} / {f(c["elapsed"]-a["elapsed"])} | {" / ".join(cells)} |')
m()
m('## L04 시너지 검산')
m()
for g in ('redzone','final-sprint'):
    for p in pairs[g]:
        for a,r in sorted(p.items()):
            w=r['l04RedzoneSample' if g=='redzone' else 'l04SuppressionSample']
            e=next((x for x in r['synergies'] if x['id']==g),None)
            if not partial:
                assert w and e,(g,a)
                if g=='redzone':
                    assert w['l04Bp'][1]==(4000 if a=='c' else 3500) and w['l04Bp'][2]==-400,w
                else:
                    assert w['l04Bp'][1:3]==[0,0] and r['l04ActualT10']==0,w
                    assert e['suppressedTicks']==(720 if a=='b' else 600),e
            if not w or not e or r['seasonSeed']!=9:
                continue
            suffix=(f'10랩 억제 {e["suppressedTicks"]}틱, 독립 보상 {e["rewardActiveTicks"]}틱, L04 잔여 효과 {r["l04ActualT10"]}틱.'
                    if g=='final-sprint' else f'레드존 실효 {e["activeTicks"]}틱.')
            m(f'- {names[g]} {a.upper()}안: {w["lap"]}랩 {w["tick"]}틱 표본, L04 기여 가속 {w["l04Bp"][1]/100:g}% / 그립 {w["l04Bp"][2]/100:g}%; 조합 명목 가속 {w["combinedBp"][1]/100:g}% / 그립 {w["combinedBp"][2]/100:g}% (공통 상한/하한 적용 후 가속 {max(-2000,min(5000,w["combinedBp"][1]))/100:g}% / 그립 {max(-2000,min(3000,w["combinedBp"][2]))/100:g}%, 파손 계수 전). {suffix}')
m()
m('## L12/L13: 실제 장착 순위')
m()
m('하버, 시즌 시드 42 또는 9, 보통/어려움에서 대상 차량의 대행 AI 페이스만 달리하여 3랩에 실제 순위를 만들었다. 선두권 1~2위, 중위 3~5위, 후미 6~8위. 보통은 실제 P1을 확보했고 어려움에서는 3랩 P1이 관측되지 않아 P2를 사용했다. 어려움 P2를 선두 발동 지연으로 집계하지 않는다. 밴드별 무카드·L12·L13 결과만 직접 비교할 수 있다. 사전 주행 과정의 다른 페이스는 정식 밸런스에 넣지 않았다.')
m()
m('| 난이도/층 | 3랩 순위 / 시드 / 경기 번호 / 페이스 | 무카드 초 | L12 Δ / 실효 / 첫 활성 지연(초) | L13 Δ / 실효(초) / 최대중첩 | 상한 소실 L12/L13(bp/샘플) |')
m('|---|---|---:|---:|---:|---:|')
for p in pairs['rank']:
    a,b,c=(p[x] for x in ('none','L12','L13'))
    y,z=(r['effects'][k] for r,k in ((b,'L12'),(c,'L13')))
    assert b['acquisition'][0]['rank']==c['acquisition'][0]['rank']
    delay=(ss(y['firstAppliedTick']-b['acquisition'][0]['tick']) if y['firstAppliedTick'] is not None else '완주까지 없음(≥'+ss(y['held'])+')')
    clips=[v['capLostBpSamples']/max(1,v['projectionSamples']) for v in (y,z)]
    m(f'| {ds[a["difficulty"]]} · {roles[a["role"]]} | P{b["acquisition"][0]["rank"]} / {a["seasonSeed"]} / {a["raceRound"]}전 / {a["pace"]} | {a["elapsed"]:.3f} | {f(delta(p,"L12","none"))} / {ss(y["actual"])} / {delay} | {f(delta(p,"L13","none"))} / {ss(z["actual"])} / {z["maxStacks"]} | {clips[0]:.1f} / {clips[1]:.1f} |')
m()
m('L13 최대 중첩은 10Hz 관측 최대치. L12가 선두를 유지해 계속 0 기여인 경우 무지연이 아니라 완주까지 미관측이다. 두 카드의 스탯·제동·벽 조건 자체는 이번에 수정하지 않았다.')
m()
m('상한 참고: 이번 단독 순위군만으로는 기존 최고속 +30%/가속 +50% 상한까지 도달하지 않을 수 있다. 해당 두 카드를 변경하지 않았으므로 L04/L08이 없었던 [1차 L01+L13+C01 실제 경주](AG07-LEGENDARY-REPORT.md)의 최고속 명목 절삭 평균 161.4bp는 별도 조합 증거로만 유지한다. 이번 검증의 표본 수에는 합치지 않았다.')
m()
m('## 기존 수치와 대조')
m()
for g in ('L04-single','L08-single'):
    for p in pairs[g]:
        a,b,c=(p[x] for x in tables(g))
        if a['seasonSeed']!=9:
            continue
        a0=next((r for r in old if r.get('mode')=='official' and r['spec']==a['spec'] and r['course']==a['course']),None)
        b0=next((r for r in old if r.get('mode')=='balance' and r['spec']==a['spec'] and r['course']==a['course']),None)
        now=b if g=='L04-single' else c
        if a0 and b0:
            m(f'- {names[g]}, {courses[a["course"]]} 시드 9 이전 {a0["time"]:.3f}→{b0["time"]:.3f}초, 새 실행 {a["elapsed"]:.3f}→{now["elapsed"]:.3f}초.')
m()
m('### 독립검수와 엇갈린 루멘 L08')
m()
for p in pairs['L08-single']:
    a,c=p['20'],p['15']
    if a['course']!='lumen-city' or a['seasonSeed'] not in (9,42):
        continue
    m(f'- 시드 {a["seasonSeed"]}: −20→−15% {a["elapsed"]:.3f}→{c["elapsed"]:.3f}초({f(delta(p,"15","20"))}), 최종 순위 P{a["rank"]}→P{c["rank"]}, 접촉 {a["contacts"]}→{c["contacts"]}(대상 {a["contactsSubject"]}→{c["contactsSubject"]}), 잔디 진입 {a["grassEpisodes"]}→{c["grassEpisodes"]}, 벽 충격 틱 {a["wallHitTicks"]}→{c["wallHitTicks"]}, 스핀 {a["spins"]}→{c["spins"]}, 강제복구 {a["recovery"]}→{c["recovery"]}. 제동 입력 비율 {100*a["brakeShare"]:.1f}→{100*c["brakeShare"]:.1f}%, 줄주행 {a["trainSeconds"]:.1f}→{c["trainSeconds"]:.1f}초. AI가 다른 주행 입력을 선택했을 수 있으므로 사고·제동력 한 항목으로 차이를 귀속할 수 없다.')
m()
m('### 효과가 엇갈리는 조건')
m()
for g in ('L04-single','L08-single'):
    a,b,c=tables(g)
    for x in (b,c):
        if not pairs[g]:
            continue
        hold=[delta(p,x,a) for p in pairs[g] if p[x]['seasonSeed']==314159]
        p=max(pairs[g],key=lambda p:delta(p,x,a))
        worst=p[x]
        m(f'- {names[g]} {x.upper()}안의 가장 느린 비교: {courses[worst["course"]]} 시드 {worst["seasonSeed"]}에서 {f(delta(p,x,a))}초. 차량 접촉 {p[a]["contacts"]}→{p[x]["contacts"]}, 차체-벽 충격 틱 {p[a]["wallHitTicks"]}→{p[x]["wallHitTicks"]}, 잔디 진입 {p[a]["grassEpisodes"]}→{p[x]["grassEpisodes"]}, 평균 속도 {p[a]["avgKmh"]:.1f}→{p[x]["avgKmh"]:.1f} km/h. 이 교통·입력 변화가 능력치 하나의 직접적 인과라는 결론은 금지.')
        if hold:
            m(f'  신규 홀드아웃 {len(hold)}코스 중앙 {f(median(hold))}초, 최악 {f(max(hold))}초.')
m()
m('이런 자료만으로 전체 전설 가치 10~15% 상승이나 사람의 선택 만족도를 입증할 수는 없다. 사람 실기기·Safari 성능·나머지 7코스는 미검증이다. 현행 수치 및 배포 상태 변경을 자동 결정하지 않는다.')
m()
m('## 재현')
m()
m('- Node: tools/legendary-retest-matrix.mjs에 single 0 54 4, synergy 0 18 2, scout 0 20 4, scoutLead 0 6 2, scoutAnchor 0 4 2를 각각 인수로 전달. 사전 주행 세 JSONL을 합쳐 환경변수 LEGENDARY_SCOUT_FILE을 그 파일로 지정한 뒤 ranks 0 18 3을 실행한다.')
m('- 각 출력을 single/synergy/scouts/scouts-lead/scouts-anchor/ranks.jsonl로 저장한 폴더를 이 Python 리포트 도구에 전달. [완주 원자료](measurements/ag07-legendary-retest.jsonl) · [순위 탐색](measurements/ag07-legendary-retest-scouts.jsonl).')
dest.joinpath('AG07-LEGENDARY-RETEST.md').write_text('\n'.join(out)+'\n',encoding='utf8')
for file,data in (('ag07-legendary-retest.jsonl',rows),('ag07-legendary-retest-scouts.jsonl',scouts)):
    dest.joinpath('measurements',file).write_text(''.join(json.dumps(r,separators=(',',':'))+'\n' for r in data),encoding='utf8')
print(json.dumps(dict(races=len(rows),vehicleLaps=len(rows)*80,scouts=len(scouts),triplets={g:len(pairs[g]) for g in names})))
