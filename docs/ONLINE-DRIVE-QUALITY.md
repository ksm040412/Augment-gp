# 온라인 주행 품질 및 서버 비교 검수

기준: 공식 main `377bdba`, 열린 #141 `2ab9188`. #141을 병합하지 않고 그 브랜치를 기반으로 후속 변경을 분리했다. 이전 기기의 RTT 139.2 ms(iPhone), 119.3 ms(iPad)는 기존 짧은 실측이며 이 작업의 새 외부 측정이 아니다.

## 움직임과 화면

- 온라인 내 차는 기존 60Hz 물리 및 ACK·예측 기준으로 정수 틱 포즈를 만든다. 화면만 다음 예측 틱까지 선형 위치/짧은 방향각으로 보간한다. 다음 포즈는 이미 들어온 입력만 사용하고 권위 상태, 정수 틱, 추적 오차 표본은 바꾸지 않는다. 한 번의 추가 물리 계산으로 끝나며 기존 15틱 예측 한계를 넘지 않는다. 정지/재접속은 기존 권위 경계를 유지한다.
- 서버 메시지 사이에서 내 차가 부드럽게 움직여도 낮은 실제 제출 FPS나 전송 정체가 해결됐다는 뜻은 아니다. 실기기 체감은 별도로 검사한다.
- 상대 차에는 #141의 원거리 버퍼, 가까운 두 차량의 공통 시간, 통보 전 표시 관통 제한과 통보 후 권위 프레임을 유지한다. 내 차의 하위 틱 자세를 이 공통 기준에 반영한다.
- 내 차 표본을 RTT 0·119·139ms, 불규칙 콜백 및 30·60·120Hz에서 비교했다. 불규칙 120프레임의 동일 위치 반복은 각 44→0, 120Hz 240프레임에선 각 120→0. 30·60Hz 반복은 원래 0이지만 최대 뒤처짐 오차가 검증용 직선에서 각각 0.269m/0.135m→측정 정밀도 이내 0이었다. RTT는 모의 송·수신 지연이며 부하/실기기 FPS는 아니다. 독립 검수의 정확한 타임스탬프는 제공되지 않아, 44개 같은 틱의 현상을 새 결정적 일정에서 재현했다. [측정 원자료](evidence/online-drive-quality-cadence.json).
- #141 103개 충돌·비충돌 RTT 비교의 양쪽 최종 상태, 충돌, 중복 충격/파손, JSON 송신량은 동일했다. 전체 최악 한 프레임 2.535m, 통보 프레임 1.836m, 통보 후 겹침 0.054m, 통보 순간 순서 역전 0건이 유지됐다. 정착 시간은 3개에서 ±1 표시 틱(2개 늦음, 1개 빠름). [비교표](evidence/online-drive-quality-o1c.csv).

## AG07 시각 통일 범위

- 동일한 하버 링 메시·차체·콕핏·카메라에 공식 순위/랩/속도 HUD, 공식 미니맵과 출발선, 후방 화면 배치, 속도 효과 및 태블릿 조향·페달 디자인을 재사용한다. 그래픽 품질·DPR·후방 갱신 20Hz는 바꾸지 않았다.
- 온라인 접속 상태·상대 조작·서버 파손은 남겼다. 싱글 저장/개인화/진행은 읽지 않고, 서버가 공개하지 않는 구간 기록·베스트랩·차간 시간은 표시하지 않는다. 두 좌석의 기존 식별 색상은 유지한다.

## 직접 확인한 브라우저와 회귀

온라인·정적·공식 AG07 집중 Node 89/89. Chromium 667×320, 844×390, 1194×834, 1366×768의 네 HUD 레이아웃 통과. 독립 Chromium 두 개의 실제 키보드 및 멀티터치 입력, 예측 선행, 양의 전진 속도 제동, 분리된 후진, 실제 411틱 추돌·HUD·재접속 및 긴급 수리 회귀가 통과했다. Chromium SwiftShader는 3D 경로 확인용이며, 약 26초의 현지 소프트웨어 제출률은 1.29/1.37Hz이므로 30FPS나 실기기 성능의 근거가 아니다. 루프백 native heartbeat도 통과했다. 최종 두 브라우저 시험에는 AG07 차체·콕핏 모델, 브레이크 보드, 헤일로, 정식 HUD 식별 단언을 포함했다. [브라우저 원자료](evidence/online-drive-quality-browser.json).

## 호스트 후보와 실기기 절차

- [Oracle VM 설치 준비](ONLINE-ORACLE.md)와 [Cloudflare 기술 검토](ONLINE-CLOUDFLARE.md). 가입, 결제수단 등록, 원격 접속, 서버 설치 및 배포 없음. Oracle 무료 신규 가입도 카드 확인을 요구할 수 있으므로 사용자의 등록 금지 조건을 우회하지 않는다. 기존 적격 Free 서울 서버가 생기면 우선 비교하고, 없다면 Render를 유지한 채 Cloudflare 적합성부터 검증한다. 서울 **평균 RTT ≤30ms는 측정 목표**다.
- 같은 iPhone/iPad, 브라우저, 시점·품질, Wi‑Fi, 캐시 상태에서 비교한다. 기존 Render를 변경하지 않으며, 양쪽에서 같은 버전·방 설정을 사용할 수 있을 때 비교한다. Wi‑Fi를 바꾸거나 기기 온도가 크게 달라지면 별도 표본으로 기록한다.
- O1 페이지 로그인 없이 주소 입력칸의 WSS 엔드포인트만 교체한다(서버가 운영 키를 요구하면 별도 키 칸 사용). 양 기기에서 방 참가·출발 후 진단 패널의 렌더 제출률과 스냅샷 도착 간격을 따로 본다. 30초 이상 일반 주행과 각 한 번의 근접 추월/접촉을 권장한다. 두 서버에서 같게 재시도하고 각 보고서를 복사한다. RTT는 연결 프로브, 프레임 제출률은 렌더 호출 완료 수로 디스플레이 주사율이나 GPU 완료 시간을 보장하지 않는다.
- O1-d 전까지 온라인 3D는 두 차량이다. 8대는 O0 서버 부하 대조군이며 온라인 8대 그래픽 시험이 아니다. 정확한 비교를 위해 CPU/RSS는 사용자 브라우저에서 추측하지 않고 해당 호스트의 로컬 비교 하네스를 이용한다.

서버 선택과 진단 지표 설명, 직접 잰 CPU/RSS/전송량은 [호스트 비교 기록](ONLINE-HOST-COMPARISON.md)에 있다.

## 재현 명령

```sh
npm ci --prefix tools/online-o0 --ignore-scripts
node --test tools/online-o0/*.test.mjs tests/static.test.mjs
git show 2ab9188:js/online/o1-motion.js > js/online/.quality-before.mjs
O1_CADENCE_BASELINE=../../js/online/.quality-before.mjs node tools/online-o0/o1-drive-cadence.check.mjs
O1C_MOTION_MODULE=../../js/online/.quality-before.mjs node tools/online-o0/o1c-impact-matrix.mjs >/tmp/o1-before.json
node tools/online-o0/o1c-impact-matrix.mjs >/tmp/o1-after.json
node tools/online-o0/o1c-compare-render.mjs /tmp/o1-before.json /tmp/o1-after.json --fractional-own
rm js/online/.quality-before.mjs
node tools/online-o0/o1-heartbeat.check.mjs
node tools/online-o0/compare-hosts.mjs 10
```
