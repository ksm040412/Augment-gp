# 경기 길이 선택(10·7·4랩) 준비 메모

2026-12-24, 기준 main `341d9bb`(v0.2.81). **아직 게임에서 길이를 고를 수 없다.** 시너지 강화 PR과 화면 편의 개선 PR이 병합된 뒤 마무리한다.
마무리할 때 이 메모와 `race-length-pending.patch`를 지우고 내용을 PROGRESS.md로 옮긴다.

## 끝난 것
- 기준표 `js/sim/race-format.js`: 랩 수·증강 랩·리롤·XP 비율·서킷별 예상 시간·랩에 묶인 카드·진화 요구량. 이름, 리롤, XP, 조정값은 **제안**.
- 연결: AI 선택, 긴급 수리 판단, 진화 요구량, R22 판정, 랩 저장, 시즌 저장·주소·코드, 커리어 기록·XP, 커리어 화면.
- 10랩 시즌·커리어·랩 저장에는 `laps` 칸을 쓰지 않는다. 이전 저장본과 글자까지 같다. 칸이 없으면 10랩으로 읽는다.
- 7·4랩 시즌은 `rulesVersion`도 다르다. 길이를 모르는 이전 화면은 이 시즌을 열지 않고 그대로 보존한다.
- 시즌 완주·챔피언 보너스 XP에도 길이 비율(100/70/40%)을 적용했다(**제안**).

## 남은 것 (두 PR 병합 뒤)
1. `race-length-pending.patch` 적용: `augment.js`, `augment-selection.js`, `augment-catalog.js`, `augment-synergy.js`, `synergy-runtime.js`. 시너지 규칙이 바뀌면 다시 맞춘다. 적용 전에는 7·4랩 경기를 시작할 수 없다.
2. 화면: `view3d.js`(길이 전달), `ui/championship.js`·`ag07-selector.js`(선택 3개, 44px 이상, 마지막 선택 기억), `race-augment-selection.js`·`ag06-augments.js`·`ag06-hud.js`·`hud3d.js`(카드 설명·칸 수·01/03), 결과 화면, 이어하기 카드, `ag08-home.js`.
   단일 경기 주소의 길이 읽기(`lapsFromParam`), 자유주행·아카데미 미표시.
3. 시너지 문구 '10랩' → '마지막 랩', 완성할 수 없는 조합 숨김 확인.
4. 카드 가치·시너지 완성률 정식 측정과 표, 전체 화면 검사, 오프라인·이전 버전 업그레이드 검사.
5. PRD 이전 본문 보존 뒤 개정, AUGMENTS·SYNERGIES·BALANCE·PROGRESS, 패치노트 여부 확인, PR과 독립 검수 요청. 버전은 올리지 않는다.

## 확인한 결과
- `npm test`와 같은 파일 전체를 넷으로 나눠 실행: 1348/1348 통과.
- 10랩 30경기(서킷 10 × 시드 3): 매 계산 해시가 변경 전과 30/30 같음. `node tools/race-format-measure.mjs --compare=이전.json,지금.json`
- 화면 검사 `championship-checkpoint`·`championship-race`·`championship-screens` 통과.
- `career-page` 화면 검사는 불안정하다: 이 브랜치 5회 중 2회, 변경 전 main 4회 중 1회 같은 줄(88행, 닉네임 다시 저장)에서 실패. 원인은 조사하지 않았다.
- 패치를 적용한 임시 복사본: 7랩 30경기·4랩 30경기 모두 8대 완주, 선택 수·리롤·등급 순서·점수 39 확인. 플레이어 자리도 AI가 운전했다.
- 같은 임시 측정의 시너지 완성 차량: 10랩 98/240, 7랩 45/240, 4랩 2/240. **시너지 강화 전 규칙**이라 최종 값이 아니다.
- 미실행: 그 밖의 화면 검사, `check:prd`, `check:augments`, 실기기.
