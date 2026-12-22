# AG08 UI-1 · 메인 홈 검수

**범위:** UI-0 공통 디자인(#151) 위의 실제 `app.html` 메인 홈. AG07 엔진·차량, 경기 진입 주소, 기존 저장 구조, #149 자동 업데이트/패치노트 규칙은 유지한다. UI-2~7은 사용자의 이번 홈 디자인 승인 뒤 별도로 개발한다.

## #152 가독성 재검수 (v0.2.76 후보)

독립 검수 대상 `be9c037` 이후 최종 `ef41aba`의 PWA 보완도 포함한 상태에서 최신 공식 main `2fb9cbd` (#149 및 #150 병합 완료)를 작업 브랜치에 합쳤다. 충돌 3개는 app.html (AG08 홈 + #150의 실제 단일 경기 진입), ag-worker.js (자동 재생성), PROGRESS.md (양쪽 기록 보존)로 해결했다. 차고와 경기 엔진, 저장 키, 공식 Pages는 변경하지 않는다.

- 한국어를 앞에 크게, 영어는 보조로 표시. 시즌은 가장 큰 행. 설정은 우측 상단 한 곳, 메뉴는 5개.
- 휴대폰 가로에는 상세 카드와 별도 정보 버튼이 없다. 시즌 진행과 다음 코스를 한 줄로 표시하며 하단은 실제 닉네임·레벨·XP·버전만 표시한다. 데스크톱·태블릿의 상세 카드에서만 시즌 상세를 보여 준다.
- 실제 장착 차량/헬멧/착석 드라이버를 화면에서 메뉴와 겹치지 않는 공간에 맞춰 카메라를 구성한다. 정적 폴백, 유휴 정지 렌더와 PWA 양보 유지.
- 버전은 #150의 0.2.75 다음인 0.2.76으로 올린다. 날짜는 2026-12-23(한국 시간)을 후보로 기록; 아직 배포하지 않았으므로 승인 후 실제 배포일이 달라지면 날짜와 무결성 목록을 확정한다. UI-2~7은 착수하지 않았다.

### 새 실제 화면 비교 및 계측

위가 기존 독립 검수본(be9c037), 아래가 수정본이며 두 캡처의 뷰포트는 동일하다.

- [667×320](evidence/ag08/readability/home-667x320.jpg) · [844×390](evidence/ag08/readability/home-844x390.jpg) · [390×844](evidence/ag08/readability/home-390x844.jpg)
- [1194×834](evidence/ag08/readability/home-1194x834.jpg) · [1280×720](evidence/ag08/readability/home-1280x720.jpg) · [1366×768](evidence/ag08/readability/home-1366x768.jpg)
- [실제 계측 원자료](evidence/ag08/readability/layout.json)

| 해상도 | 시즌 제목 | 다른 메뉴 제목 | 최소 표시 글자 | 차량 폭/화면 폭 | UI 교차 |
|---|---:|---:|---:|---:|---:|
| 667×320 | 20px | 16px | 11px | 62.4% | 0 |
| 844×390 | 20px | 16px | 11px | 61.6% | 0 |
| 390×844 | 23px | 18px | 11px | 88.6% | 0 |
| 1194×834 | 23px | 18px | 11px | 60.5% | 0 |
| 1280×720 | 23.68px | 18px | 11px | 60.2% | 0 |
| 1366×768 | 25.27px | 18.44px | 11px | 60.1% | 0 |

Chromium 145 SwiftShader 실제 렌더 장면에서 차량/운전자/헬멧/바퀴의 35,611개 투영 삼각형과 UI 사각형 교차를 검사했다. 요구 해상도 6개 및 1536×709, 1920×1080까지 8/8 통과. 가로 넘침, 차량 잘림, 44px 미만 터치영역, 메뉴 글자 잘림, 11px 미만 표시 글자, 제목/서킷 상세 중복 위치 모두 0. 667×320에서 메뉴/페이지 스크롤 0, 메뉴 5개와 유일 설정 톱니바퀴 확인. 실제 WebGL 데이터 절약 폴백도 6개 해상도에서 0개 캔버스, 전체 차량과 조작영역 분리. 실제 하드웨어·Safari 성능으로 해석하지 않는다.

## 첫 검수 당시 화면과 동작 (역사 기록)

- 실제 장착 차량/헬멧과 차고용 착석 드라이버를 기존 렌더러 자산으로 표시한다. 메인 홈에서만 낮은 전방 사선 카메라와 타이어 랙을 배치하며 실제 주행 카메라, 기존 차고의 구성·조명, 물리는 바꾸지 않는다.
- 승인 레퍼런스의 좌측 메뉴 6행·사선 청록 선택 테두리·현재 이벤트 정보 패널·우측 장착 차·하단 프로필을 재현한다. 실측 전적/XP/오프라인 저장 상태만 표시한다. 클라우드 연결, 배터리, 임의의 기록은 표시하지 않는다.
- 행 클릭/탭은 기존 실제 화면으로 한 번에 진입한다. 데스크톱은 hover/focus, 터치 기기는 별도 정보 버튼으로 현재 홈에서 상세를 미리 확인할 수 있다. 정보 패널 CTA는 실제 진입 링크이며 아카데미는 미수료 강의로 연결한다.
- 시즌 순위/점수는 공식 원장으로 계산, 아카데미는 실제 완료만 집계, 커리어 표시/외형은 검증된 기존 저장소의 읽기 결과를 사용한다. 홈 표시로 보상/경기/기존 외형을 저장하거나 정산하지 않는다. 손상된 데이터는 보존하고 확인 필요를 표시한다.
- 기존 `app.html`의 저장/설치/업데이트 확인/적용/패치노트 다시 보기와 기록 코드 이동을 유지한다. PWA 상태는 실제 워커 결과 기준으로 표시한다.

## 장면 성능

`js/render/3d/ag08-home-scene.js`는 기존 AG07 차고 방/반사/착석 모델/정리 도우미만 재사용한다. 기존 차고 소스는 export만 추가했다. 메뉴용 카메라, 인스턴스 타이어 랙, 움직임 없는 정지 화면은 메인 홈에만 적용된다. 최대 DPR 1.35/1600×1000, 외부 파일·실시간 반사/새로 추가한 그림자 패스 없음. 다운로드/업데이트 중에는 장면을 해제하고 기존 정적 차고 이미지를 쓰며, 상태 준비 뒤 필요한 프레임만 그린다. 숨김, pagehide, 실제 메뉴 이동 때 자원을 정리하고 다시 열 때 한 장면을 구성한다. WebGL 이용 불가/Save-Data/낮은 메모리 신호 시 실제 기존 차고 이미지로 안전하게 대체한다.

| Chromium 145 SwiftShader, 844×390 | 기본 | CARBON BLACK + POLAR |
|---|---:|---:|
| 마지막 프레임 그리기 호출 | 39 | 38~39 |
| 삼각형 | 46,881 | 46,869~46,881 |
| 텍스처 | 13 | 14 |
| Geometry | 35 | 35 |
| 정지 상태 예약 RAF | 0 | 0 |
| 활성 컨텍스트 | 1 | 1 |

3회 외형 전환, context loss/restore, pagehide/pageshow, 실제 차고 진입/복귀에서 외형 유지 및 기존 원장 바이트 동일. Save-Data에서는 모델 파일 요청과 WebGL 컨텍스트 생성 0. 기존 차고 실제 경로 37 draw 측정. 새로운 이미지·모델·폰트 바이너리 추가 0B. 기존 차체 BIN 2,521,656B, 설명 JSON 28,172B, 착석 GLB 281,104B 재사용(신규 온라인 첫 화면에서 해당 3개 약 2.83MB 요청); 폴백 기존 garage.webp 72,236B. 홈 정지 프레임을 실제 주행 FPS 성능이라고 해석하지 않는다.

## 첫 검수 당시 실제 캡처

- [레퍼런스 동일 해상도 1536×709](evidence/ag08/home-1536x709.jpg)
- [변경 전 1366×768](evidence/ag08/before-home-1366x768.jpg) → [변경 후](evidence/ag08/home-1366x768.jpg)
- [667×320](evidence/ag08/home-667x320.jpg) / [844×390](evidence/ag08/home-844x390.jpg) / [390×844](evidence/ag08/home-390x844.jpg)
- [1194×834](evidence/ag08/home-1194x834.jpg) / [1280×720](evidence/ag08/home-1280x720.jpg) / [1920×1080](evidence/ag08/home-1920x1080.jpg)
- [측정 원자료](evidence/ag08/layout.json). 전부 실제 브라우저의 게임 화면이며 레퍼런스 원본을 넣지 않았다.

소형 가로 화면은 44px 터치 높이를 지키기 위해 메뉴 영역을 스크롤한다. 6개 행 모두 접근 가능하다. 기존 AG07 로우폴리 차체 형상 및 조명 재질은 사용자 레퍼런스의 사진풍 표현과 차이가 있으며, 기존 PWA 설치·저장 동작이 필요하므로 헤더 우측 배치가 다르다.

## 재현 명령 (기존 + 재검수)

```sh
npm run app:pack
npm run app:check
npm test
node --test tests/static.test.mjs tests/app-pack.test.mjs tests/ag08-home.test.mjs
AGP_CHROMIUM=<Chromium> node tests/ag08-home-layout.check.mjs
AGP_CHROMIUM=<Chromium> node tests/ag08-home-data.check.mjs
AGP_CHROMIUM=<Chromium> node tests/ag08-home-scene.check.mjs
AGP_CHROMIUM=<Chromium> node tests/app-auto-update.check.mjs
AGP_CHROMIUM=<Chromium> node tests/app-update.check.mjs
AGP_CHROMIUM=<Chromium> node tests/app-offline.check.mjs
AGP_CHROMIUM=<Chromium> node tests/ag08-home-update-order.check.mjs
AGP_CHROMIUM=<Chromium> node tests/ag08-home-pwa-save.check.mjs
AGP_ONLY=multi AGP_CHROMIUM=<Chromium> node tests/app-auto-update.check.mjs
AGP_ONLY=break AGP_CHROMIUM=<Chromium> node tests/app-auto-update.check.mjs
```

첫 검수 기준 공식 main `494a01c`; #149 `3cd0e39` → UI-0 #151 → 이 UI-1. #150 `0dd1dd5` 단일 경기는 별도 브랜치로 보존하고 홈의 단일 경기 링크 `./ag07.html`을 유지한다. 통합 시 app.html (홈 레이아웃 유지·실제 패키지 용량 다시 계산), ag-worker.js (양쪽 runtime 파일 포함 자동 재생성), PROGRESS.md 및 PWA 문서를 함께 검토한다. 버전/패치노트는 실제 승인된 출시에서 한 번 확정하며 이번 시험판 버전은 0.2.74 그대로다.

검사 상태: 정적·앱 패키지·데이터 Node 26/26. 실제 홈 데이터·장면·레이아웃 검사 통과. 기존 차고 본 검사 통과, 전체 차고 드라이버 브라우저 검사는 소프트웨어 부하 시간 초과.

### 다중 창 PWA 후속 검수

원본 전체 자동 업데이트 실행에서 old/auto/break/kill은 통과했으나 multi의 두 번째 홈에서 `업데이트 받는 중 343 / 343` 상태로 남아 준비 완료 대기 40초가 초과됐다. 실제 수동 업데이트의 이벤트 로그에서 이미 `waiting.state=installed`, installer 없음, 준비 완료/업데이트 적용 상태로 전환된 뒤 지연된 progress 메시지가 상태를 덮는 것을 재현했다. 실제 워커의 마지막 progress 전달만 보류한 브라우저 회귀에서도 같은 결과로 실패했다. 새 워커 규칙이나 저장 키를 건드리지 않고 홈의 표시 수신 시점에 설치 상태와 명시적으로 요청한 복구 작업을 구분하도록 수정했다.

- 수정 전 전체: old/auto/break/kill 4개 통과, multi 실패.
- 수정 후 `ag08-home-update-order`: 실제 지연 메시지 전후 모두 준비 완료/업데이트 적용/진행 바 숨김, 통과. 원본 `AGP_ONLY=multi`는 한 창만 패치노트 자동 표시·미확인 종료/Escape 복구·확인 후 억제·양쪽 수동 보기 독립 통과. 원본 `AGP_ONLY=break` 역시 중단/손상/이전 버전 보존/복구 통과.
- 전체 5개를 이 최종 수정 이후 다시 연속 실행하지 않았다. 별도 기존 `app-update`는 첫 화면 7해상도/동선 통과 뒤 저장 클릭 30초 시간 초과(수정 전). 동일 클릭/중단/재시도 동작의 실제 홈 장면 기반 추가 집중 검사는 통과했다(순서 보완 전). 실패한 전체 검사를 통과로 집계하지 않는다.
- 최종 무결성 목록 343개, 23,406,808B, revision `e582dab0873a60cb`. 정적/패키지/데이터 26/26 및 `npm run app:check` 재확인.

**미검증:** iPhone/iPad 기기 Safari, 실제 Chrome/Edge 하드웨어 GPU, 실제 Pages/설치형 PWA 발열·장기 FPS. 공식 병합 및 공식 배포 금지.
