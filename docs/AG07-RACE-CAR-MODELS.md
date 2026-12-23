# AG07 레이싱카·콕핏 블렌더 모델

기준: main `11b6d85`(v0.2.77). 사용자가 시안(티캠·콕핏·뒤·앞·출발 칸·도색 12종)을 승인한 뒤 연결했다. 그림만 바꿨고 차 크기, 바퀴 위치, 충돌, 물리, 카메라는 그대로다. 수치는 모두 **제안**이다. 실제 팀·차량·후원사 디자인은 쓰지 않았다.

## 만드는 법
블렌더는 저장소에 넣지 않는다(`docs/AG07-AERO-FIELD-MODELS.md`와 같은 가상환경, bpy 5.3.1).

```sh
export PYTHONDONTWRITEBYTECODE=1
/밖의/폴더/bvenv/bin/python tools/race-car-models/build.py      # → art/ag07/race-car.glb (약 15초)
/밖의/폴더/bvenv/bin/python tools/race-car-models/cockpit.py    # → art/ag07/race-cockpit.json·.bin
npm run app:pack
```

- `shapes.py` 차 모양, `mesh.py` 도형 도구, `studio.py` 블렌더 장면·음영 굽기, `build.py` 조립·팀 무늬·내보내기, `cockpit.py` 핸들·장갑·운전자, `cockpit-colors.json` 콕핏 색.
- 차 색·거칠기·금속도는 `js/render/3d/car-livery.js`의 `RACE_CAR_FINISH` 한 곳이다. 팀 색 여섯 칸은 기존 `art/ag04/car-model.json` 그대로다.
- 팀 무늬는 기존 차의 무늬를 새 곡면 삼각형에 맞춰 정확히 잘라 붙인다. 손으로 다시 그리지 않는다.
- 주변 음영(AO)은 블렌더에서 구워 정점에 담는다. 텍스처·실시간 그림자는 늘지 않는다.
- GLB와 `race-cockpit.bin`은 손으로 고치지 않는다. 다시 만들면 바이트까지 같지는 않을 수 있다.

## 게임에서
- `ag07-race-car.js`의 `loadRaceCar()`가 GLB를 읽어 기존 `ag04-vehicles.js`에 넘긴다. 내 차 = `body`, 가까운 상대 = `bodyNear`, 115m 밖 = `bodyFar`.
- 경기(10코스)·차고·홈이 같은 차를 쓴다. `?art=ag04|ag05|ag06` 비교 화면은 예전 차 그대로다.
- **차와 콕핏은 한 벌이다.** 둘 중 하나라도 없거나 깨졌거나 8초 안에 오지 않으면 둘 다 예전 모델로 나오고 경기는 계속된다. 서버가 아예 답하지 않으면 화면이 그만큼 늦게 열린다.

## 예산
|항목|결과|상한(제안)|
|---|---:|---:|
|내 차 삼각형|34,958|35,000|
|가까운 상대 차(가장 큰 팀)|15,020|18,000|
|먼 차(가장 큰 팀)|4,632|5,000|
|출발 칸 8대 + 후방 미러, 그리기|102 → 106|+15|
|출발 칸 8대 + 후방 미러, 삼각형|194,389 → 198,132|+70,000|
|추가 용량|2,678,292B|3,000,000B|

다른 장면(전 → 후, 그리기 / 삼각형): 티캠 69 → 75 / 130,706 → 140,824, 콕핏 74 → 82 / 150,825 → 161,293, 뒤 53 → 59 / 110,768 → 121,834.

## 시야
에어로 필드 13지점(200m 간격) × 시점 2개, 1194×834, 조향 세 가지, 앞차 7~80m. 내 차를 뺀 화면에서 보이는 물체 가운데 내 차가 가리는 픽셀을 셌다.

|시점|앞차|거리판|도로|
|---|---:|---:|---:|
|티캠|0 → 0|0 → 0|3,019,545 → 2,981,876 (−1.3%)|
|콕핏|0 → 0|0 → 0|5,533,725 → 5,312,098 (−4.0%)|

- 어느 지점에서도 도로 가림이 늘지 않았다. 바퀴 둘레·옆선·서스펜션에서 새로 가리는 부분은 화면의 0.3~0.5%이고, 미러·헤일로가 얇아져 트인 부분이 더 크다.
- 출발 신호는 화면 위 글자 상자라 차에 가려지지 않는다.
- 콕핏의 헤일로 가운데 기둥(25%)은 가림에 넣어 셌다.

## 사진 (왼쪽 지금, 오른쪽 새 차)
[티캠](images/race-car/v1-tcam.jpg) · [콕핏](images/race-car/v2-cockpit.jpg) · [추격](images/race-car/v3-rear.jpg) · [앞](images/race-car/v4-front.jpg) · [출발 칸](images/race-car/v5-grid.jpg) · [도색 12종](images/race-car/v6-liveries.jpg) · [헬멧 12종](images/race-car/v7-helmets.jpg) · [차고·홈](images/race-car/v8-rooms.jpg) · [고스트](images/race-car/v9-ghost.jpg)

## 검사
`node --test tests/ag07-race-car.test.mjs`(예산·크기·예비 모델·도색·고스트), `node tests/ag07-race-car.check.mjs`(정상·차단·깨짐·무응답 경기, 차고 3회·홈). 결과는 `PROGRESS.md`에 있다.
