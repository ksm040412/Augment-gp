# AG07 경기 결과 화면 (v0.2.85, 검수용)
기준: #192 병합 `80f5ef6` (v0.2.83). v0.2.84는 스킨 작업 예약 버전으로 이 브랜치에 임의의 항목을 만들지 않는다. 공식 main/Pages에는 반영하지 않았다.

## 실제 표시/저장 연결
- 3D 결과만 AG07 좌우 레이아웃을 사용한다. 2D에는 기존 표와 창을 유지한다. 실제 WebGL 장면 위의 반투명 색과 CSS 체커/사선만 사용하고, 별도의 배경 이미지·외부 폰트·WebGL 패스를 만들지 않는다. 기존 AG06 벡터 아이콘을 공유한다. 280ms 등장 애니메이션은 두 카드만 적용되며 버튼은 처음부터 동작한다. 동작 줄이기 환경에서 애니메이션이 없다.
- `race-results.js`: 기존 `createRaceFinish` 결과와 버튼/저장 흐름의 소유자. `race-results-presentation.js`: 성적 카드와 전체 6열 순위표를 독립 생성하는 표시 모듈. 불변 결과에서 읽은 값과 DOM만 다루며 저장·경기 진행·제어권을 갖지 않는다. 비교 2D에는 새 표시를 적용하지 않는다.
- 최종 판정의 `adjustedElapsedTime`가 있으면 그 값으로 기록과 선두 대비 차이를 계산한다. 페널티/경고는 표에 간략히, 상세 원기록 및 가산 시간은 왼쪽 심사 목록에 표시한다. 가장 빠른 공식 랩은 모든 유효한 bestLap 중 최솟값, 동률은 동일 강조. 실제 session.lapTimes를 4/7/10개 막대로 만들고 상세를 열면 각 시간도 읽을 수 있다. 누락값은 —, 색과 높이는 상대 비교이며 섹터 기록은 생성하지 않는다.
- 닉네임은 기존 커리어/차고 읽기 결과에서 가져온다. 새 저장 키·형식·쓰기 없음. 출발 위치는 실제 최종 그리드 슬롯(그리드 계약 적용 이후), 완주 위치는 확정 순위. 시즌 누적 점수는 성공한 기존 저장 응답의 `saved.state`에서 `championshipStandings`를 조회하여 표시하며, 임시 탭 저장은 이를 명시한다. 저장 전이나 실패·충돌 시 확정 점수를 지어내지 않는다.
- 보유 증강은 결과에 보존된 공식 IDs, 시너지는 실제 마감 아카이브에서 기존 아이콘을 가져온다. 1단계와 완성은 기존 기록의 표기를 유지한다. 보유가 비면 왼쪽 증강 섹션을 숨긴다. 모든 차량 조합 보기는 기존 스위치로 유지한다.
- 보상/저장 안내는 왼쪽 독립 스크롤 영역에 둔다(상단 보상·저장 버튼으로 이동, 다시 내 성적 보기). 표의 영역이나 행을 밀어내지 않는다. 저장 중 나가기 차단, 실패 시 재시도 및 기존 백업 코드, 미확정/계산 중, 화면 보기/재열기/Esc 동작을 유지한다. 저장 형식, XP, 점수, 경기 판정 및 AI는 수정하지 않았다.
- 5개 해상도에서 가로 폰의 노치 여백과 버튼 44px/문자 11px를 검사한다. 작은 화면은 영어 부가 문구를 숨기며 필요한 경우 각 독립 패널만 스크롤한다. 내 줄은 표 내에서 고정한다.

## 증거의 종류
- 화면 검사 `node tests/race-results-design.check.mjs`: 실제 하버 링 3D 프레임에 결정적인 **검사용 분류/저장 응답**을 주입하여 1·2·3·5·8위, 4·7·10랩, 긴 닉네임, 페널티, 증강 없음, 저장 성공/실패·재시도·보상을 비교한다. 생산 파일에는 주입 경로가 없다. 숫자는 검수용이며 실제 사용자의 경기나 시즌 기록이 아니다. 동일 레이아웃의 기준 main 사진과 함께 비교한다.
- 실제 경기 검사 `node tests/race-results-natural.check.mjs`: 기존 QA 자동 운전자와 기존 60Hz 경기 엔진으로 4/7/10랩 완주. 마지막 AI의 계산만 기존 finish.advance() 묶음으로 화면 프레임 대기 없이 진행한다. 판정·점수·장착 기록은 실제 계산값. 소프트웨어 렌더 FPS나 기존 화면 분할 계산 속도의 증거가 아니다.
- 기존 테스트는 기준값을 내리거나 시간 제한을 늘리지 않았다. 버전이 바뀜에 따라 패치노트 검사의 현재/미래 버전 번호와 기록 목록만 갱신했다(v0.2.84 예약분은 이 브랜치에 없다). 설치/공식 배포/실기기 검증 없음.

## 전후 화면 및 검사 결과
**참고 시안 대조:** 1차는 단일 팝업 스타일이 배경을 지나치게 가렸고 작은 화면에서 노치 여백이 어긋났다. 2차는 바깥 패널을 투명하게 고치고 실제 AG07 버튼 아이콘·좌우 패널·청록 순위 테두리를 적용했다. 이후 작은 화면에서 순위 머리글·시간·랩 막대·보상 여백을 여러 차례 줄였다. 대상 시안의 가짜 섹터·시즌 합계 39·가짜 카드·별 장식은 사용하지 않았다. 시안과 다른 점: 폰의 긴 닉네임·심사 기록·해금 등 실제 정보가 많은 경우 왼쪽 및 필요한 높이의 순위표가 독립 스크롤된다. 667×320에서는 영어 큰 제목도 숨긴다.

### 동일 해상도 전후 (고정 검수용 분류, 실제 렌더러)
[667×320](evidence/race-results/before-after-667x320.webp) ·
[844×390](evidence/race-results/before-after-844x390.webp) ·
[956×440](evidence/race-results/before-after-956x440.webp) ·
[1180×820](evidence/race-results/before-after-1180x820.webp) ·
[1366×768](evidence/race-results/before-after-1366x768.webp)

![844×390 전후](evidence/race-results/before-after-844x390.webp)

### 다섯 해상도 (원본 크기로 나란히 배치한 실제 브라우저 캡처)
|검수 조건|667×320|844×390|956×440|1180×820|1366×768|
|---|---:|---:|---:|---:|---:|
|[4랩 5위](evidence/race-results/p5-4.webp)|8|8|8|8|8|
|[7랩 1위](evidence/race-results/p1-7.webp)|8|8|8|8|8|
|[10랩 8위·긴 닉네임·2초 페널티](evidence/race-results/p8-10.webp)|7|7|8|8|8|
|[시즌 2위·저장 성공](evidence/race-results/season-success.webp)|8|8|8|8|8|
|[시즌 3위·저장 실패·페널티](evidence/race-results/season-failure.webp)|7|7|8|8|8|
|[증강 없음](evidence/race-results/no-augments.webp)|8|8|8|8|8|

숫자는 스크롤하는 동안 **온전히 보이는 서로 겹치지 않는 최대 행 개수**이다. 30/30 조건에서 안전 영역, 44px 버튼, 11px 문자, 가로 스크롤, 헤더 겹침, 스크롤 중 내 행 고정 검사 통과. 긴 닉네임·페널티 조건의 좁은 화면만 일부 행이 스크롤된다. [원본 계측 JSON](evidence/race-results/layout-metrics.json). 좌우 노치/아래 여백은 CDP로 667×320(59/21px), 844×390(47/21px), 956×440(62/21px)을 재현했다. 실기기 인증은 아니다. 성적/순위표 모듈 최종 분리 후 같은 30개 조건을 다시 돌려 JSON의 모든 계측값이 캡처 시점과 정확히 일치함을 확인했다.

[시즌 보상·해금 다섯 크기](evidence/race-results/season-success-detail.webp) · [저장 실패·백업 내용 다섯 크기](evidence/race-results/season-failure-detail.webp) — 오른쪽 순위표 유지, 왼쪽 보상 전환·복귀, 보류 중 나가기 차단·실패 시 확인 취소·재시도 및 기록 무변경 검사. 계산 중 창, 미확정, Esc/키보드 다시 열기 별도 검사 통과. 화면 캡처 과정에서 일부 첫 요청이 30초를 넘겼고, 실제 새 프레임을 다시 그린 후 같은 제한으로 재시도해 캡처했다. 판정 검사 제한을 늘리지 않았다.

### 실제 경기 결과 (모의 분류 아님)
|경기 길이|실제 결과|실제 장착 카드|증거|
|---|---|---|---|
|4랩|2위·8점|R01, R21|[실제 결과](evidence/race-results/natural-4.webp)|
|7랩|1위·10점|R01, R21, L01|[실제 결과](evidence/race-results/natural-7.webp)|
|10랩|1위·10점|R01, R21, L01, L12|[실제 결과](evidence/race-results/natural-10.webp)|

세 경기 모두 기존 QA 운전자·고정 60Hz 계산·기존 finish controller로 실제 8대 완주와 합계 39점 확인. UI의 순위·장수·랩 수를 해당 불변 결과와 비교했고 단일 경기에서 시즌·커리어 저장이 생기지 않음도 확인했다. `race-results-natural.check.mjs`는 소프트웨어 렌더 프레임을 기다리는 마지막 분할 계산만 검사 전용으로 빠르게 소진하며 공식 분류를 변경하지 않는다.

### 회귀 검사
- 최종 순위표 분리 이후 Node `npm test` 1372/1372 (최종 실행 133.9초, 실패 0). `npm run app:pack` 뒤 `app:check` 통과(432개 파일, 58,789,269B, 오프라인 리비전 `cc247c16b0cee3ad`).
- 최종 분리 뒤 원본 `race-results` 재실행 5/5: 2D 568×320 / 3D 844×390 및 667×320 / 2D·3D 자유 주행(5/5), `championship-race`, `championship-checkpoint`(실제 10랩 8대 합계 39), `championship-storage-recovery`, `career-awards-ui` 4크기, `patch-notes-design` 6크기 통과. `race3d` 29/29: 60초 기록, 물리·보간 및 회전·입력 검사 통과(소프트웨어 SwiftShader 평균 17 / 최저 9FPS로 실기기 성능 목표는 확정하지 않는다).
- 원본 `race-length`: 메뉴 길이 선택 및 10·7·4랩 카드 선택 5크기 통과, **7랩 완주 후 결과 창 90초 제한에서 실패**. 별도 계측에서 플레이어 완주 뒤 tick 16306 → 16808, 완주 1→2/8로 증가했으나 제한 안에 남은 AI의 분할 계산을 끝내지 못했다. 엔진·5ms 분할 예산·기준 시간 변경 없음. 원본의 4랩 완주 경로는 7랩 실패 뒤 미실행. 실제 분류/표시 비교는 위 3경기로 통과.
- 원본 `app-offline`: 재시작·메뉴·시즌 1전·10개 서킷·자유주행 통과, **아카데미 2강 출발 신호 대기(83행) 90초 제한에서 실패**. 아카데미 및 주행 물리는 변경하지 않았다. 기준 80f5ef6 및 변경 브랜치 양쪽에서 AGP_ONLY=academy 분할 재실행도 똑같은 83행에서 90초 제한을 넘겼다. 기존 기준에서도 동일하게 재현된다.
- 원본 menu-flow: 844×390 터치의 첫 stop 단계, 증강 선택 취소 후 앱 홈으로 나가는 중 주소는 app.html로 변경되고 화면 캡처도 홈이었으나 DOMContentLoaded 기다림 15초 제한 초과(85행). 이 단계는 결과 화면 진입 전이다. 같은 조건의 root 분할 검사(기본 주소 및 비교 2D) 통과. finish 분할 검사는 실제 10랩 뒤 결과 대기 화면이 열렸으나 6/8대 완주 시 90초 제한을 넘겼다(112행). [실제 대기 화면](evidence/race-results/waiting-natural.webp). season-finish 분할 역시 시즌 10랩 종료 뒤 8대 순위표 대기 90초 제한 초과(145행). 전체 실행은 첫 stop 실패로 중단되었으며 별도로 실행하지 않은 조합은 미실행이다. 실제 시즌 정상 완주·39점의 엔진/저장은 championship-checkpoint 및 Node의 공식 저장 테스트, 저장/해금 교차 UI는 위의 결정적인 응답 검사로 별도로 확인한다.
- 실기기 iPhone/iPad Safari / PC Chrome·Edge 성능은 미검증. 브라우저는 Chromium 및 로컬 SwiftShader. 패치노트 디자인 브라우저 검사는 실행했으나 이전 배포본 전체 자동 업데이트(`app-auto-update`)는 별도 미실행. 병합/배포 금지.

### 독립 검수 재현 (저장소의 기존 Playwright 환경)
```sh
npm test
npm run app:pack && npm run app:check
node tests/race-results.check.mjs
node tests/race-results-design.check.mjs
node tests/race-results-natural.check.mjs
AGP_SHOTS=/tmp/agp-results-review node tests/race-results-design.check.mjs
node tests/race-length.check.mjs
node tests/menu-flow.check.mjs
node tests/menu-flow.check.mjs 844x390 touch root
node tests/menu-flow.check.mjs 844x390 touch finish
node tests/menu-flow.check.mjs 844x390 touch season-finish
node tests/championship-race.check.mjs
node tests/championship-checkpoint.check.mjs
node tests/championship-storage-recovery.check.mjs
node tests/career-awards-ui.check.mjs
node tests/race3d.check.mjs
node tests/app-offline.check.mjs
AGP_ONLY=academy node tests/app-offline.check.mjs
```

느린 소프트웨어 렌더 환경의 원본 제한과 검증을 그대로 유지했다. 최초 대기 시간 초과 케이스를 자연 주행 검사로 대체하여 성공이라고 표시하지 않았다. #193 등 v0.2.84 작업이 먼저 합쳐지면 v0.2.84와 v0.2.85 패치노트를 모두 유지하고 최종 오프라인 패키지를 재생성해야 한다.

### PR #194 재검수 보완 (2026-12-25)

- 기준 fd78899에 #193이 합쳐진 main ad37d7d를 병합 커밋으로 통합했다. 버전 0.2.85 유지, 0.2.84 회전 수정 기록과 0.2.85 결과 기록 모두 보존. 워커 재생성.
- 성적 카드의 닉네임과 순위표 이름을 벗어나지 않는 한 줄로 만들고 CSS 말줄임, 원래 내용의 title·aria-label을 함께 제공한다. AG07 차량 표기와 출발→완주 또는 시즌 저장 상태는 독립된 한 줄로 유지한다.
- 작은 화면의 순위표 행 높이와 여백을 실제 글자 높이에 맞추고, 본인 줄이 다른 줄을 덮던 sticky 셀을 일반 행으로 되돌렸다. 844×390에서는 차량 표기와 닉네임을 나란히 두고 카드의 제목·랩 기록 여백을 줄였다. 증강 이름도 실제 이름의 title/aria-label을 남기고 긴 이름만 말줄임한다.
- 강화 검사는 텍스트의 실제 Range 줄 수, CSS 말줄임 및 원문 메타데이터, 독립 진행 행, 각 행과 증강 칩이 스크롤 영역 안에 온전히 들어오는지, 내 행과 다른 행의 교차, 잘린 마지막 행을 판정한다. 24자 한글 닉네임과 8위·5위 페널티 사례를 추가했다. 기존 안전 영역, 44px 버튼, 11px 글자, 수치 및 저장 검사 유지.
- 위 절의 이전 결과 및 캡처는 fd78899 기준의 역사 기록이며 이번 후속 수정 결과와 분리한다.

- 실제 Chromium/SwiftShader 화면의 7개 조건 × 5개 크기 35/35 모두 오류 0, **667×320부터 8대 순위를 처음 화면에서 온전히 표시**. 844×390 이상에서 장착 증강 2/3/4장 모두 처음 화면 내부. 특히 24자 닉네임·페널티·5위/8위에서 844×390 순위 영역 높이 236px = 스크롤 전체 236px, 667×320은 168px = 전체 168px. 작은 화면의 왼쪽 상세 영역은 필요하면 별도로 스크롤한다. [실제 계측](evidence/race-results/recheck-layout-metrics.json).
- 결과 대기·미확정·키보드 재열기 통과. 시즌 저장 전 이탈 차단, 실패 상태·백업 코드·저장 재시도·해금 보상 및 다른 차량 증강 조합 확인 유지.
- 이전 fd78899에서 제한 시간을 넘었던 원본 `node tests/race-length.check.mjs finish`를 다른 브라우저 검사와 겹치지 않게 다시 실행했다. 기존 시간 제한 그대로 7랩(1·3·5랩 증강) 및 4랩(1·3랩 증강), 완주 8대 순위, 서킷 선택과 랩 수 복귀 모두 **통과**, exit 0.
- 바로 이어 별도의 브라우저 실행으로 원본 `node tests/app-offline.check.mjs` 전체 **통과**, exit 0. 오프라인 재시작·기록 유지·차고/커리어/메뉴·시즌 1전·10개 3D 서킷·자유주행·아카데미 8강 진입, 4강 안내 중 정지, 2강 완주와 수료 저장까지 확인. 실제 요청 318개 모두 저장 목록 내. 이전의 90초 대기 실패는 이번 순차 실행에서 재현되지 않았다. 검사 시간 제한이나 원본 시나리오를 수정하지 않았다.
- `npm test` 1372/1372, exit 0. `npm run app:pack && npm run app:check` 통과; 432개 파일, 58,792,299B, 리비전 b36a62257dfbc11b. 이번 보완에서 원본 menu-flow/race3d 전체와 이전 배포본 자동 업데이트 행렬은 재실행하지 않았고, 실제 iOS/PC 장치 검증도 하지 않았다.
- 짧은 플레이어 닉네임까지 실제 잘림 여부를 추가한 최종 검사에서 일반 P5 및 시즌 저장 실패 P3를 다시 5크기씩 확인(10/10, exit 0). 24자 최대 길이 일반 P5/P8도 전체 검사의 실제 표시값과 일치한다.
- 최종 24자 닉네임/P8/10랩/추돌 페널티 직접 캡처 재실행도 5크기 통과. [667×320](evidence/race-results/recheck-p8-10-667x320.webp) · [844×390](evidence/race-results/recheck-p8-10-844x390.webp). 667×320은 순위표 8대 전부, 왼쪽 상세 영역은 독립 스크롤.
