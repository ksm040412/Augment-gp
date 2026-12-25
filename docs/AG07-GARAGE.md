# AG07 차고 및 차량 리버리 검수 후보

**v0.2.84** [신규 8세트와 사진 비교](AG07-SETS.md)를 포함해 차량과 헬멧이 각각 20종이다. 각 5종을 기본 제공하며 커리어 v4에서 따로 장착한다. 아래는 최초 도입 당시의 기록이다.

기준은 공식 main `5dd62c4`(#134 병합, 검수 기준 `a784c51`). 커리어 3단계는 도장만 바꾼다. AI, 시뮬레이션, 충돌, 조향·굴림, 파손과 수리, 조명, 콕핏·T-Cam 구도/시야각은 변경하지 않는다. 타이어 교체와 피트 정비는 재도입하지 않는다.

## 리버리

|리버리|등급|해금|구별되는 그래픽|
|---|---|---|---|
|AG ORIGINAL|기본|기본 제공|공식 청록·화이트 도장 그대로|
|ARCTIC WHITE|기본|기본 제공|흰색 노즈, 검은 윙, 얇은 청록선|
|CARBON BLACK|기본|기본 제공|흑연 패널, 짜임 무늬, 청록 테두리|
|CRIMSON EDGE|희귀|레벨 3|진홍 차체, 검은 사선, 백색 대비|
|ELECTRIC BLUE|희귀|레벨 5|코발트 차체, 시안 번개|
|SOLAR FLARE|희귀|첫 포디움 `a07`|오렌지 보디, 검정 밑면과 금색 분사선|
|JADE RACING|희귀|경기 10회 완주 `a02`|옥색 패널, 골드 핀스트라이프, 흰 번호 패널|
|NEBULA|영웅|레벨 10|바이올렛, 마젠타·시안의 삼각 레이어|
|GHOST|영웅|첫 우승 `a08`|실버·화이트와 먹색 분할 패널|
|APEX HUNTER|영웅|공식 추월 100회 `a14`|차콜 바탕의 라임색 화살촉|
|WORLD CHAMPION|전설|첫 시즌 우승 `a22`|샴페인 골드 엔드플레이트, 검은 차체 월계수|
|AUGMENT LEGEND|전설|한 시즌 10전 전승 `a24`|미드나이트 네이비, AG 모노그램과 결정체|

## 실제 차체와 렌더링

- 공식 AG07은 AG04에서 만든 Blender 차체를 공유한다. `art/ag04/car-model.json / car-geometry.bin`(GLB 아님)은 좌표·법선·인덱스·재질 역할을 담는다. 차체 가까움/멀어짐, 전·후륜 3가지 세밀도, 팀 번호 메시가 분리돼 있다. 콕핏/헤일로/사이드미러/조향/바퀴·서스펜션은 기존 자산 그대로다. 원본 자산 4파일을 기준 브랜치와 바이트 비교했다. Blender 4.3.2에서 원본 자료로 검사 메시를 만들어 몸체 9,204/2,488 삼각형, 고해상도 전·후륜 각각 3,272, 명시적인 UV 레이어 없음, 네 바퀴 피벗 불변을 확인했다. 검사 파일은 릴리스 자산이 아니다.
- 기본 차량은 기존 재질 그대로 쓰고, 다른 리버리만 플레이어의 페인트 메시 색과 별도 재질에서 몸체 위치 기반 상면·측면 패턴을 읽는다. 상대 차량·고무·카본·헤일로·미러는 공유 텍스처를 수정하지 않는다. 차체 파일 12벌·네트워크 도장 이미지 0개. 리버리 코드는 12,910B(카탈로그 포함, 무압축). 활성 도장만 512×256 텍스처 하나를 생성하며, RGBA 524,288B(전체 밉맵 포함 약 699,052B); 새 도장/차고 종료 시 교체·해제한다.
- 통제된 Chromium/SwiftShader 장면(840×460, 받침면 포함)에서 이전 기본 차량과 새 기본 차량은 **386,400px 전부 일치**. 기본/크림슨 모두 **13 draw calls, 24,986 triangles**. 크림슨은 최소 한 채널의 RGB 차이가 12를 넘는 픽셀 27,123개. 별도 차고 전체 테스트(1000×560) 31 draws, 32,150 triangles, geometry 28, 12종 모두 같은 부하; 텍스처 기본 13 / 도장 14 / 기본 복귀 13. 수치는 한 장면의 관측값이며 Safari 실기기 FPS가 아니다.

## 차고 착석 드라이버 (후속 개선)

차고 전용 모델은 [AG07 차고 드라이버](AG07-GARAGE-DRIVER.md) 참조. 기존 차량·리버리·경기 모델의 변경은 없다. 아래의 수치는 #135 당시 기록이다.

## 조작·저장 정책

- 앱 홈의 **차고** → 드래그/핀치·휠과 6개 카메라, 자동 회전, 기본 복귀, 화면 전체 보기. 리버리 목록을 접을 수 있다. 미리보기는 잠금 여부와 무관하며 장착·저장과 별개다. 정상 경기의 리버리는 장착 확인을 할 때만 선택된다.
- 확인된 커리어/도전과제로만 영구 해금. 커리어 v3은 기존 v1/v2 읽기와 백업을 지원한다. 기존 키, 초기화 세대, 승점·XP를 유지한다. 여러 탭의 장착은 동일 Web Lock과 확인 시 원문 비교로 보호한다. 초기화 시 AG ORIGINAL. 가져오기는 빈 프로필의 외형은 복원하지만 사용 중인 장착은 함부로 덮어쓰지 않는다. 없는/읽을 수 없는 ID나 텍스처 오류는 기본으로 폴백한다.
- 공식 3D 경기에서 씬에 연결된 소유 차량에만 적용한다. 경기 진입 때 장착을 고정한다. 공식 시즌 체크포인트는 외형 ID를 물리 데이터와 분리해 보관한다. 기존 체크포인트의 외형은 AG ORIGINAL이며 정상 복원 후 다른 탭의 장착 변경을 소급하지 않는다. 새 경기부터 변경을 본다. 구버전 모형·2D는 꾸미기 경로가 아니다.
- 차고의 Blender 원형과 경기의 차량 조립기는 동일하다. 차고 추가 그림자·조명·장비는 경기 렌더러에 들어오지 않는다. 시험판 가상 기록은 별도 비공개 출처/커리어 시험 키에만 적립하며 공식 URL 파라미터는 해금에 관여하지 않는다.

## 검수 재현

```sh
node --test tests/garage-*.test.mjs tests/career-*.test.mjs tests/championship*.test.mjs tests/lap-checkpoint.test.mjs tests/static.test.mjs
blender -b -t 1 --python tools/garage-blender-audit.py -- art/ag04
AGP_CHROMIUM=/path/to/chromium AGP_GARAGE_SHOTS=/tmp/agp-garage node tests/garage-stock.check.mjs
AGP_CHROMIUM=/path/to/chromium AGP_GARAGE_SHOTS=/tmp/agp-garage node tests/garage-browser.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/ag07-garage-scene.check.mjs
AGP_CHROMIUM=/path/to/chromium AGP_GARAGE_SHOTS=/tmp/agp-garage node tests/garage-catalog.check.mjs
AGP_CHROMIUM=/path/to/chromium AGP_GARAGE_SHOTS=/tmp/agp-garage node tests/garage-race.check.mjs
AGP_CHROMIUM=/path/to/chromium AGP_QA_SHOTS=/tmp/agp-garage node tests/championship-browser.check.mjs
```

운영 시 Blender/Playwright 설치 또는 빌드는 필요 없다. 실기기 Safari·Edge의 입력/색/지속 FPS 및 전기종 GPU 자원 사용량은 미검증.

## 실행한 검증

집중 Node 137/137. Chromium 하버 링 공식 경기(60Hz, AI 대행)는 8대×10랩·39점, 4회 증강 선택과 세 번의 재개, 결과 새로고침과 2전 진입을 통과했다. 첫 포디움 보상 SOLAR FLARE는 한 번만 알리고 기존 장착은 유지됐다. 콕핏·T-Cam과 복원은 실제 경기 렌더러를 사용했다. 12종 전·후 사선 캡처의 각 66쌍이 서로 달랐다. 차고 조작과 자원 검사는 컨텍스트 유실·복원 및 3회 진입/종료를 포함한다. 소프트웨어 렌더러의 단일 초기화 관측은 기기별 초기 로딩 비교나 지속 FPS를 대신하지 않는다.
