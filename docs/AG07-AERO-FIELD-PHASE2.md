# AG07 에어로 필드 배경 2차

기준: 공식 main `dabd55718cd530f829b6f4b26fbd277417fcafcb`, v0.2.76. 실제 렌더 캡처 소스 커밋 `52869b9e7487eb367a8b6935b6232f6c94aa5ac5` (원격 동일 트리 `b922386`). 1차 공통 시설, 노면, 하늘, 원본 GLB, 출발선 보존. 다른 9개 코스 개별 작업 없음. 버전 및 실제 패치노트 JSON 불변; 다음 출시용 문구는 PR 본문에만 기록한다.

## 경관
`ag07-aero-field-phase2.js`는 원본 에어로 GLB 성공시에만 기존 에어로 전용 모듈에서 조립한다. 모든 모델은 이 저장소에 직접 만든 면/색 기반 로우폴리이며 실제 항공사·공항 상표, 외부 자산, 텍스처, 물리 오브젝트가 없다. 8개 거리 구역에 나눠 재질 하나로 합친 정적 BufferGeometry를 쓰고 Three.js 프러스텀 컬링 및 기존 pagehide 정리를 재사용한다. 런타임 tick 처리나 그림자/반사 패스 없음.

- 74–980m: 트랙과 평행한 두 활주로 구간(대시·문턱·가장자리 조명), 높이가 다른 진입등, 대형 대기 항공기, 레이더 및 유리 관제탑.
- 980–1650m: 주기 항공기 3대, 별도 터미널 및 탑승교, 계단차(1차 기존), 지상 차량/화물 컨테이너. 양편 배치로 미러 아래/오른쪽에서도 볼 수 있게 했다.
- 1650–2480m: 열린 문 뒤 항공기 포함 정비 격납고, 다른 크기의 정비 시설, 레이더, 연료 탱크, 지상 차량과 컨테이너.
- 기존 공통 소품 26개 유지. 길이/간격이 다른 펜스 19묶음 및 AGP 표지, 여러 중간 시설. 공식 중심선에서 poseAt으로 배치. 40m 안 시설 중심 간격 최대 **155m**(기존 소품 포함, 원형 구간 이음 포함). 시설 면적을 고려하지 않은 보수적 중심 간격이며 200m 넘는 구간 없음.

## 두 차례 실제 화면 개선
1. 24+6 기존 640×360 실화면의 빈 풀밭/낮은 물체를 먼저 대조. 8구역에 1차 모델을 올려 다시 동일 30장 캡처. 첫 배치에서 일부 낮은 램프가 벽 뒤로 가고 좌측 항공기가 후방 미러와 겹쳐, 활주로를 벽 쪽으로 이동, 조명을 높이고 대형 항공기를 앞으로 이동 및 회전, 계류장 두 항공기를 반대쪽에 배치했다.
2. 첫 실제 렌더의 코너 접근/계류장/정비 구역을 다시 살펴 터미널 측면이 밋밋한 문제, 기존 레이더의 조명 기둥 같은 실루엣을 발견. 양쪽 창과 색 띠, 유리 관제탑과 레이더 면/중앙 수신부, 항공기 창/날개 색, 개방 격납고 각도를 보강. 기존 공식 거리판·카메라·벽은 움직이지 않았다. 마지막 30장 재촬영.

## 실제 비교
[TCAM 1–6](evidence/ag07-aero-phase2/tcam-1.jpg) · [7–12](evidence/ag07-aero-phase2/tcam-2.jpg) · [13–18](evidence/ag07-aero-phase2/tcam-3.jpg) · [19–24](evidence/ag07-aero-phase2/tcam-4.jpg) · [콕핏 6곳](evidence/ag07-aero-phase2/cockpit.jpg). 저장소에는 축소판, 사용자에게 원래 해상도 쌍 비교 전달. [30구도 비용 원자료](evidence/ag07-aero-phase2/comparison-aero2.json) · [24지점 실제 픽셀 판독](evidence/ag07-aero-phase2/visibility.json).

- 실제 공식 8대+후방 화면 렌더(Chromium 145 SwiftShader), 동일 센터라인 자세, 0m부터 112.4558m 간격 24개 T-Cam, 4지점당 콕핏 1개. 테스트 한정 렌더 자세 주입, 공식 주행/랩타임으로 해석하지 않는다.
- **21/24**: 640×360 실제 PNG에서 높이 최소 18px 이상 보이는 공항 시설만 보수적으로 계수했다. 675, 1462, 2024m는 멀거나 일반 건물/탱크처럼 보여 제외했다. 이는 사람의 실화면 판독(근사 픽셀 높이)이며 모든 중간 지점에서 보임이나 자동 물체 인식 정확도를 주장하지 않는다.
- 열려 있는 정비 격납고 내부 항공기 존재 확인. 1687m에서는 벽·시설 원근 때문에 작게 보인다. 너무 높은 시설로 시야를 막기보다 원래 배경과 안전거리를 유지했다.
- 전체 30개 자세에서 도로/앞차/정점/제동판 716개 광선, 공식 거리판 접근 2066개 광선, 가림 0. 공통+에어로 실제 30,148개 시설 삼각형의 공식 벽 바깥 경계 교차 0. 새 경관 삼각형 자체의 꼭짓점·중심 75,000개 이상 별도 검사. 신호 HUD 및 자원 정리 검사는 별도 기록.

|항목|기존|2차|동일 구도 최대 증가|
|---|---:|---:|---:|
|draw calls(후방 포함)|92–121|94–126|+6|
|triangles(후방 포함)|220,051–248,487|226,257–256,298|+14,464|
|texture 객체|16–17|16–17|0|
|geometry 객체|107–133|112–141|+8|
|첫 렌더(서로 다른 동시 실행 부하)|8.219s|13.863s|직접 성능 비교 불가|
|오프라인 묶음|23,833,365B|23,845,632B|+12,267B|

동일 자세에 대한 비용 차이며 평균/최소 FPS 실기기 수치가 아니다. 신규 재질 1개, 새 텍스처 0개, 새 그림자·반사 없음. 런타임 파일 인벤토리 370개, rev `172403c5c6db715c`. 그림 5장과 검수 JSON은 docs이므로 앱 오프라인 묶음에 미포함.

## 재현
기존 Playwright/Chromium 사용, 설치 불필요한 실제 게임 코드. 얕은 복제라면 기준 커밋을 먼저 가져온다. Node 명령에서 외부 호스팅을 요구하지 않는다.

```sh
npm run app:pack
npm run app:check
npm test
node --test tests/ag07-aero-field-phase2.test.mjs tests/ag07-aero-field-scenery.test.mjs
AGP_AERO_PHASE2=1 AGP_COMPARE_BASE=dabd557 AGP_BG_OUT=/tmp/aero2 node tests/ag07-background-phase1.check.mjs aero-field
AGP_COMPARE_BASE=dabd557 node tests/ag07-background-phase1-sim.check.mjs
AGP_AERO_PHASE2=1 AGP_BG_MODE=fallback node tests/ag07-background-phase1.check.mjs aero-field
AGP_AERO_PHASE2=1 AGP_BG_MODE=cleanup node tests/ag07-background-phase1.check.mjs aero-field
AGP_ONLY=courses node tests/app-offline.check.mjs
AGP_AERO_CONTROL=1 AGP_COMPARE_BASE=dabd557 AGP_BG_OUT=/tmp/aero2-control node tests/ag07-background-phase1.check.mjs harbor-ring ridge-park copper-works salt-run crescent-bay red-quarry lumen-city glass-gate meridian-gp
python3 tools/ag07-aero2-contact-sheets.py /tmp/aero2 docs/evidence/ag07-aero-phase2
```

화면 증거는 실제 3D 렌더의 고정 자세 테스트이며 실기기 손으로 10랩을 주행했다는 뜻이 아니다. 10개 코스에서 1500틱씩 동일한 입력 및 7대 AI의 상태 해시 비교는 통과. sim 및 코스 자료, 물리/카메라 파일 diff 없음. 실기기 Safari·장시간 주행 FPS는 미검증. 공개 시험 사이트 배포 없음.
