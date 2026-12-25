# AG07 차고 v0.2.86

차량 20종과 헬멧 20종을 독립적으로 장착한다. 같은 행의 두 아이템은 조건을 공유한다.

|세트|등급|해금 조건|바이저|
|---|---|---|---|
|BUBBLEGUM|기본|기본 제공|민트 미러|
|RETRO SUNSET|기본|기본 제공|앰버|
|CITRUS|희귀|레벨 7|레몬 미러|
|CHECKERED|희귀|첫 시즌 완주 a21|흑진주|
|TIDAL|희귀|10개 서킷 완주 a19|라군 블루|
|SAKURA NIGHT|영웅|레벨 15|벚꽃 미러|
|PRISM|전설|10개 서킷 우승 a20|오팔|
|DRAGON|전설|시즌 3회 종합 우승 a23|불꽃 골드|

## 구현과 저장

- `js/sim/garage-sets.js`에서 기존 목록 끝에 차량 ID와 `helmet-` 접두사가 붙은 헬멧 ID를 공급한다. 장착, 해금, 안내 확인은 각 슬롯의 커리어 v4 기록을 쓴다. 기본 제공 항목은 기존과 같이 영구 해금 목록에 쓰지 않는다.
- 이전 기록으로 조건을 충족하면 읽는 시점부터 선택할 수 있다. 기존 커리어 갱신 과정에서 신규 세트는 확인 처리하지 않는다. 차고에 들어올 때 미확인 항목을 모아 저장에 성공한 경우 한 번 안내한다. 결과 화면에서 이미 확인한 항목은 제외한다. 저장 충돌이나 용량 오류 시 다음 방문에 재시도한다.
- `ag07-set-ink.js`에서 같은 무늬를 차체 길이와 헬멧 반둘레에 맞춰 그린다. 차량은 좌우 중심선으로부터 거리와 높이를 합쳐 면 경계에서 좌표가 튀지 않게 했다. 헬멧은 정면을 기준으로 좌우를 반사한다. 썸네일은 기존 `tools/helmet-render.mjs`의 현지 렌더링으로 생성했다.
- 차량과 헬멧 각각 512×256 캔버스 한 장, 기존 지오메트리와 재질 슬롯을 사용한다. PRISM은 표준 재질 셰이더 안에서 법선과 시선의 내적으로 세 가지 색을 섞는다. 추가 렌더 패스가 없다.

## 사진 검토

Chromium SwiftShader 차고에서 780×420으로 촬영했다. 각 사진의 윗줄은 정면과 앞 45도 부근(차량 51°, 헬멧 40°), 아랫줄은 측면과 후면이다. 셀을 열면 크게 볼 수 있다.

1. 첫 촬영에서 PRISM 결정의 명암이 약했고 CHECKERED 이마 중앙 칸이 두 배로 보였다. RETRO SUNSET은 띠의 구분이 약했다.
2. 두 번째 시안에서 결정 채도와 테두리를 높이고, 체커를 반 칸 이동하고, 노을 띠에 크림색 간격을 추가했다. 차체의 윗면과 옆면 투영을 연결하고 TIDAL 물거품을 키웠다.
3. 최종 시안에서 결정 반쪽에 빛을 더하고 후방 체커의 크기와 위치를 분산했다. 노을 띠 가장자리를 보강하고 물결의 수직 윤곽선을 없앴다.

|세트|차량 1차|차량 최종|헬멧 1차|헬멧 최종|
|---|---|---|---|---|
|BUBBLEGUM|![bubblegum car 1](evidence/garage84/bubblegum-car-1.webp)|![bubblegum car 3](evidence/garage84/bubblegum-car-3.webp)|![bubblegum helmet 1](evidence/garage84/bubblegum-helmet-1.webp)|![bubblegum helmet 3](evidence/garage84/bubblegum-helmet-3.webp)|
|RETRO SUNSET|![retro-sunset car 1](evidence/garage84/retro-sunset-car-1.webp)|![retro-sunset car 3](evidence/garage84/retro-sunset-car-3.webp)|![retro-sunset helmet 1](evidence/garage84/retro-sunset-helmet-1.webp)|![retro-sunset helmet 3](evidence/garage84/retro-sunset-helmet-3.webp)|
|CITRUS|![citrus car 1](evidence/garage84/citrus-car-1.webp)|![citrus car 3](evidence/garage84/citrus-car-3.webp)|![citrus helmet 1](evidence/garage84/citrus-helmet-1.webp)|![citrus helmet 3](evidence/garage84/citrus-helmet-3.webp)|
|CHECKERED|![checkered car 1](evidence/garage84/checkered-car-1.webp)|![checkered car 3](evidence/garage84/checkered-car-3.webp)|![checkered helmet 1](evidence/garage84/checkered-helmet-1.webp)|![checkered helmet 3](evidence/garage84/checkered-helmet-3.webp)|
|TIDAL|![tidal car 1](evidence/garage84/tidal-car-1.webp)|![tidal car 3](evidence/garage84/tidal-car-3.webp)|![tidal helmet 1](evidence/garage84/tidal-helmet-1.webp)|![tidal helmet 3](evidence/garage84/tidal-helmet-3.webp)|
|SAKURA NIGHT|![sakura-night car 1](evidence/garage84/sakura-night-car-1.webp)|![sakura-night car 3](evidence/garage84/sakura-night-car-3.webp)|![sakura-night helmet 1](evidence/garage84/sakura-night-helmet-1.webp)|![sakura-night helmet 3](evidence/garage84/sakura-night-helmet-3.webp)|
|PRISM|![prism car 1](evidence/garage84/prism-car-1.webp)|![prism car 3](evidence/garage84/prism-car-3.webp)|![prism helmet 1](evidence/garage84/prism-helmet-1.webp)|![prism helmet 3](evidence/garage84/prism-helmet-3.webp)|
|DRAGON|![dragon car 1](evidence/garage84/dragon-car-1.webp)|![dragon car 3](evidence/garage84/dragon-car-3.webp)|![dragon helmet 1](evidence/garage84/dragon-helmet-1.webp)|![dragon helmet 3](evidence/garage84/dragon-helmet-3.webp)|

## 경기와 목록

하버 링 844×390 출발 그리드다. 왼쪽은 T-Cam, 오른쪽은 콕핏이다. 기존 경기 검사의 프레임 캡처 방식을 사용했다. 촬영 전용 로컬 저장본에 해금 ID를 넣고 장착 API로 세트를 선택했다. 해금 여부는 별도의 커리어 검사로 검증했다.

### BUBBLEGUM

![bubblegum](evidence/garage84/bubblegum-road.webp)

### RETRO SUNSET

![retro-sunset](evidence/garage84/retro-sunset-road.webp)

### CITRUS

![citrus](evidence/garage84/citrus-road.webp)

### CHECKERED

![checkered](evidence/garage84/checkered-road.webp)

### TIDAL

![tidal](evidence/garage84/tidal-road.webp)

### SAKURA NIGHT

![sakura-night](evidence/garage84/sakura-night-road.webp)

### PRISM

![prism](evidence/garage84/prism-road.webp)

### DRAGON

![dragon](evidence/garage84/dragon-road.webp)

### 차고 844×390

마지막 항목까지 스크롤한 상태다. 장착은 AG ORIGINAL로 유지되고 미리 본 DRAGON의 잠금과 시즌 종합 우승 진행도 0/3이 보인다.

![차량과 헬멧 목록](evidence/garage84/ui.webp)

## 2026-12-25 인수·통합 및 저장 회귀 보완

- 중단된 Codex 클로드 세션이 올린 `24491e7`의 8세트 구현, 실차/헬멧 사진(1차·최종 4방향), 하버 링 T-Cam/콕핏 사진과 기존 테스트를 보존했다. #193이 병합된 main `ad37d7d`를 병합 커밋으로 연결했다.
- 당초 스킨에 할당했던 v0.2.84는 #193의 화면 회전 수정으로 이미 사용되었다. #194 결과 화면은 v0.2.85로 유지하므로 스킨 검수판은 **v0.2.86**으로 구분한다. #194를 먼저 승인/통합한 뒤 그 시점의 main을 이 브랜치에 합쳐 0.2.85 패치노트와 0.2.86 패치노트를 모두 보존할 것을 권장한다. 현재 검수판은 #194 결과 화면 코드를 포함하지 않는다. 공식 병합·배포 없음.
- v0.2.83 원장의 읽기/내보내기만으로 새 소급 해금 ID가 백업 문자열에 추가되는 문제를 재현했다. 기존 저장에 실제 확정된 새 ID는 유지하고 미기록 새 ID는 영수증에서 가져올 때 계산하도록 내보내기를 보완했다. v4/기존 키 및 백업 형식은 그대로다. 기존 코드의 바이트 일치, 가져오기 후 소급 해금, 새 장착의 재내보내기 및 저장 원문 무변경 회귀 추가.
- 임시 오프라인 Chromium 테스트 프로필 재실행 시 복원 tab을 정리한다. 원래 경기 종료 후 정확히 한 tab만 남아야 하는 검증과 90초 제한을 유지한다. 실제 게임의 탭/저장 처리는 변경하지 않았다.
- 저장 집중 검사 29/29, 전체 `npm test` 1372/1372, `app:pack && app:check` 통과: 441개 파일, 58,822,540 B, 오프라인 revision 6c9c7d6142e700cb.
- 기준 main의 기존 차량 12개/헬멧 12개 정의를 각각 JSON 구조로 비교해 모두 완전히 일치했다. 신규 WebP는 실제 모델에서 렌더한 헬멧 썸네일 8개(59,414 B)만으로, 차체/헬멧 모델 파일, 폰트, 외부 이미지/CDN 변경 없음. 신규 패턴 코드 3,460 B·카탈로그 1,739 B. main 오프라인 58,754,269 B → 58,822,540 B (+68,271 B). 문서 검수 사진은 실행 패키지에서 제외된다.

### 중단 전 세션 검증 기록 (코드 인수 시 확인한 보고와 기존 이미지)

- 차고 카탈로그 20종 앞·뒤 사선, 차고 브라우저 667×320/844×390/1194×834/1366×768, 기본 복귀 자원 동일성, 잠금·현재 장착·목록 스크롤을 통과했다고 기록되어 있다.
- 기존 차량 840×460 픽셀 비교 차이 0. 경기 중 장착 변경 금지·체크포인트·WebGL 복원까지 `garage-race` 통과. `garage-driver`에서 헬멧 20종/기본 복귀 21회 동일 자원 수. 오프라인 차고 드라이버·헬멧 표시, 헬멧 3방향 시각 검사·모드 전환·백업 4크기 모두 통과 기록이 있다.
- `ag07-race-car` 정상/저속 연결/파일 누락·손상 폴백 통과. `race3d` 29/29 기능 통과, SwiftShader 평균 4.5FPS는 30FPS 목표 미달(실기기 성능 근거 아님). 이전 오프라인 전체 실행은 8GB 환경 메모리 한도 및 아카데미 2강 시간 초과가 있었으며 이번 인수 후 새 실행을 별도로 기록한다.
- 이전 4회 순환에서 텍스처 18, 지오메트리 61 유지. GC 후 JS 힙 증가 약 108KiB가 보고되었으므로 새 12회 순환 검사를 추가했다. 위 항목은 인수 전 실행 결과이며 인수 후 결과와 구분한다.

### 인수 후 새 브라우저 검증

- `app-offline` 전체를 다른 브라우저 검사와 겹치지 않게 실행해 통과(exit 0). 시즌 기록 보존, 차고/커리어/메뉴, 10코스와 자유주행, 아카데미 8강 진입·4강 안내 중 정지·2강 완주/수료 저장. 실제 요청 파일 319개 모두 오프라인 목록 내. 기존 제한 시간 유지.
- 실제 차고 렌더러에서 새 8세트 **각각** 기존 커스텀 ARCTIC WHITE/POLAR와 같은 시점·동일 모델로 비교: CAR 39 draws / 76,290 triangles, HELMET 29 draws / 16,956 triangles, 양쪽 모두 텍스처 16·지오메트리 59. 모든 신규 도장 8종과 헬멧 8종이 네 지표에서 정확히 일치. 차고 페이지 외의 격리된 실제 렌더러 검사이며 실기기 FPS가 아니다.
- 12회 × 8종(96세트) 반복 + 기준 복귀 및 모드 전환: draw calls 39, triangles 76,290, texture 16, geometry 59, DOM 노드 31, scenes 1 / listeners 11 / loops 0 / observers 1 불변. 종료 후 활성 씬·리스너·루프·관찰자 0 확인. GC 후 JS 힙 6,274,108 → 6,422,588 → 6,463,496 → 6,576,836 B(0/4/8/12회, +302,728 B)는 0이 아니므로 추가 진단한다. GPU 리소스 수치와 JS 힙 관측을 구분한다.
- `helmet-backup-ui` 4/4 (실제 미리보기/취소/가져오기, 칭호·배지·프로필·장착 일치); `garage-stock` 840×460의 기존 AG ORIGINAL 픽셀 차이 0, 13 draws / 24,986 triangles 동일, CRIMSON EDGE 차이 픽셀 27,123개; `patch-notes-design` 6크기 통과.
- 추가 24회 × 8세트(192세트 + 24회 기준 복귀, 각각 CAR→HELMET→CAR) GC/실제 도달 가능한 객체 계측 **통과**. 텍스처/지오메트리/드로우콜/삼각형·DOM·활성 자원 수는 0/4/8/12/16/20/24회 모두 동일. CanvasTexture 10, Texture 39, Material 76, MeshStandardMaterial 42, BufferGeometry 132, HTMLCanvasElement 9, WebGLTexture 20, WebGLProgram 24 모두 동일. GC 후 JS 힙 6,243,888 → 6,135,316 B(−108,572 B, 중간 최대 +25,676 B). 먼저 관측한 12회 힙 증가가 계속 누적되는 현상은 재현하지 못했다. 폐기 후 CanvasTexture 0, HTMLCanvasElement 1(시험 화면 자체), 활성 씬/리스너/루프/관찰자 0. 브라우저 내부 캐시 및 실기기 장시간 메모리/발열은 미검증. [실제 계측](evidence/garage84/sets-review-metrics.json).
- `AGP_ONLY=rotation node tests/app-auto-update.check.mjs`: 실제 기존 main v0.2.84의 로컬 배포 아카이브 → v0.2.86 시험판 업데이트 통과. 변경된 파일 21개만 받고 기존 저장/장착/설정 보존, 신규 20종 카탈로그와 기본 2종 추가 검증, 패치노트 1회, 같은 버전 4회 반복 및 오프라인 통과. 공식 배포는 수행하지 않았다.
- 인수 후 전체를 다시 실행하지 않은 항목: garage-catalog/garage-browser/garage-race/garage-driver/garage-driver-offline/helmet-visual/helmet-showroom/ag07-race-car/race3d(위 인수 전 검증 기록 및 사진). 다른 과거 버전의 자동 업데이트 전체 행렬 미재실행. iPhone/iPad Safari 및 PC 실기기의 장시간 FPS·메모리/발열은 별도 검수 필요.


## 독립 검수 후 #194·#195 통합 (2026-12-25)

이전 절의 버전 순서 권장은 이 통합으로 완료되었다. main `a573189`을 검수 완료 `54a2905`에 merge 커밋 `950d43e`로 반영했다. v0.2.86 유지, v0.2.85·v0.2.86 노트 모두 보존, 스킨 도장/모델/해금/저장 관련 코드에는 별도 수정 없음. 오프라인 목록 443개, 58,867,048 B, 리비전 97fc48c5c0a4d040.

| 실측 검사 | 결과 |
|---|---|
| npm test | 1374/1374 |
| app:pack → app:check | 통과 |
| app-auto-update 전체 | 17/17 (기존 13버전 + 자동/손상/중단/다중 창 4종) |
| patch-notes-design | 6/6 |
| garage-browser | 4/4 |
| app-offline | 전체 통과, 321개 요청 모두 저장 목록 내 |
| race-results-design p8-10 (추가 회귀) | 5/5, 844×390에서 8대/증강 4장 최초 화면 내 |

업데이트는 실제 이전 커밋의 로컬 아카이브로 검증했다. 0.2.84→0.2.86에서 두 노트(0.2.86, 0.2.85), 확인한 0.2.85→0.2.86에서는 0.2.86만 표시되고 저장 데이터/장착/설정 유지, 명시 확인 후 재표시 억제. 원래 제한 시간 유지. 모든 명령 종료 코드 0. 실기기 검증 및 공식 병합·배포는 하지 않았다.
