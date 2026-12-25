# AG07 차고 v0.2.84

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
