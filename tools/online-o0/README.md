# 로컬 온라인 O0 실행 가이드

공식 Pages나 싱글플레이에서는 이 디렉터리를 로드하지 않는다. **운영 서버·정식 매치메이킹·시즌 DB 구현이 아니다.** 실제 하버 링 물리/공식 AI 재사용과 공통 선택 **영수증**의 전송을 시험한다. 카드를 정식 온라인 효과로 설치하지 않는다. 온라인 효과·진화·시너지 통합은 [O2 미결 사항](../../docs/ONLINE-AUGMENTS.md).

## 개발 환경에서 재현

Node.js 24 권장. 설치가 필요한 것은 개발자 전용 이 디렉터리의 WebSocket 패키지뿐이다.

```sh
npm ci --prefix tools/online-o0
node tools/online-o0/server.mjs
```

- 브라우저가 같은 컴퓨터라면 `http://127.0.0.1:8787/probe`에서 연결 확인. 정상적인 12개 ping/pong, 평균·중앙 RTT, p95, 최소·최대값과 지터(연속 RTT 차이 평균)를 보여 준다. 별도로 명시한 8대 계측 버튼은 이 기기의 두 임시 좌석과 AI 6대로 새 시험 방을 만든다. 방에 가입하거나 공식 기록에는 쓰지 않는다. 외부 시험은 활성 방 1개가 한도라 방 두 소켓을 닫은 후 재시험에 15초 정도 걸릴 수 있다. RTT만 재는 검사는 계속 이용할 수 있다. 종료는 Ctrl+C. 다른 포트가 필요할 경우 서버를 시작할 때 `O0_PORT`를 설정한다.
- 오프라인 로컬 바인딩은 `127.0.0.1` 전용이다. iPad에서 이 주소를 열면 그 **iPad 자신**에게 연결되므로 개발 PC 서버로 연결되지 않는다. 외부 iPad Safari와 사지방 Chrome·Edge에서 직접 확인하려면 먼저 무카드 외부 WSS 시험을 승인해 HTTPS 진단 화면을 연다. [Render 및 Oracle 운영 절차](../../docs/ONLINE-DEPLOYMENT.md). 정상 경로만 사용하며 연결 차단을 우회하지 않는다.
- 게임/방 검사와 계측을 아래 명령으로 실행한다. 로컬 TLS 프록시 검사는 개발 환경의 `openssl`로 임시 인증서를 만들며 이 컴퓨터의 기본 인증서 신뢰 설정을 바꾸지 않는다. 브라우저 버전은 별도 설치된 Playwright/Chromium이 있을 때만 사용한다. 사용량과 CPU가 분리되도록 부하 검사는 다른 작업과 겹치지 않게 실행한다.

```sh
node --test tools/online-o0/*.test.mjs
node tools/online-o0/lifecycle.mjs
node tools/online-o0/measure.mjs
node tools/online-o0/live-metrics.mjs
node tools/online-o0/ordered-stall.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/browser.check.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/probe-ui.check.mjs
node --test tests/static.test.mjs
```

## 메시지 경계

| 방향 | 로컬 프로토콜 |
|---|---|
| 외부 인증(로컬 불필요) | `authorize {token}` → `authorized`. 목록 조회·RTT 등 전에 승인되어야 한다. URL이나 브라우저 저장에 키를 남기지 않는다. |
| 입장 | `create {aiCount: 0 또는 6}`, `join {code}`, `resume {code,token}`. `welcome`의 참가자/차량 ID 분리, 각 참가자의 복구 자격은 초대 코드에 포함하지 않는다. 입장·복귀 시 본인 `selectionState`로 보유 카드·남은 리롤·최근 확정 내역을 읽으며 다시 지급하지 않는다. |
| 준비·주행 | `ready`, `input {seq,steer,throttle,brake}`. 순번은 참가자 단위 서버 확인. 상태 스냅샷의 틱은 서버가 결정한다. |
| 공통 선택 | 해당 소켓의 `stage {seq,deadline,offers,rolls,revision}`, `pick`/`reroll`(단계·슬롯·후보 버전, 리롤에는 증가하는 `op`). 상대 선택 값은 단계가 닫히기 전에는 전송하지 않는다. `applied`는 시뮬레이션 배율이 아닌 일괄 영수증이다. |
| 확인·결과 | `ping {id}` → `pong`, 공통 상태 `snapshot`, 동결 해제 `go`, 한 번 확정하는 `result` 또는 `abandoned`. 참가자용 `telemetry`는 방 전체의 실제 틱/초·스냅샷/초·JSON 송수신과 단절 횟수를 표시한다. 영속 시즌 정산 아님. |

로컬 수동 시계 테스트는 서버 코드에 이벤트를 넣어 동일한 경계를 빠르게 재현한다. 루프백 네트워크와 인위적 RTT/애플리케이션 메시지 누락, 실제 외부 네트워크/TCP 손실은 구분한다. 자세한 처리 경계는 [아키텍처](../../docs/ONLINE-ARCHITECTURE.md), 실제 실행 결과는 [검증 기록](../../docs/ONLINE-EVIDENCE.md)에 있다.
