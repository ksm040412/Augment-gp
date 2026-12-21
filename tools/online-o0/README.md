# 로컬 온라인 O0 실행 가이드

공식 Pages나 싱글플레이에서는 이 디렉터리를 로드하지 않는다. **운영 서버·정식 매치메이킹·시즌 DB 구현이 아니다.** 실제 하버 링 물리/공식 AI 재사용과 공통 선택 **영수증**의 전송을 시험한다. 카드를 정식 온라인 효과로 설치하지 않는다. 온라인 효과·진화·시너지 통합은 [O2 미결 사항](../../docs/ONLINE-AUGMENTS.md).

## 개발 환경에서 재현

Node.js 24 권장. 설치가 필요한 것은 개발자 전용 이 디렉터리의 WebSocket 패키지뿐이다.

```sh
npm ci --prefix tools/online-o0
node tools/online-o0/server.mjs
```

- 브라우저가 같은 컴퓨터라면 `http://127.0.0.1:8787/probe`에서 연결 확인. 정상적인 12개 ping/pong, 중앙 RTT, p95, 최소/최대가 보인다. 방에 가입하거나 공식 기록에는 쓰지 않는다. 종료는 Ctrl+C. 다른 포트가 필요할 경우 서버를 시작할 때 `O0_PORT`를 설정한다.
- 오프라인 로컬 바인딩은 `127.0.0.1` 전용이다. iPad에서 이 주소를 열면 그 **iPad 자신**에게 연결되므로 개발 PC 서버로 연결되지 않는다. 외부 iPad Safari와 사지방 Chrome·Edge에서 직접 확인하려면 먼저 무카드 외부 WSS 시험을 승인해 HTTPS 진단 화면을 연다. 정상 경로만 사용하며 연결 차단을 우회하지 않는다.
- 게임/방 검사와 계측을 아래 명령으로 실행한다. 브라우저 버전은 별도 설치된 Playwright/Chromium이 있을 때만 사용한다. 사용량과 CPU가 분리되도록 부하 검사는 다른 작업과 겹치지 않게 실행한다.

```sh
node --test tools/online-o0/wire.test.mjs
node tools/online-o0/lifecycle.mjs
node tools/online-o0/measure.mjs
node tools/online-o0/ordered-stall.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/browser.check.mjs
node --test tests/static.test.mjs
```

## 메시지 경계

| 방향 | 로컬 프로토콜 |
|---|---|
| 입장 | `create {aiCount: 0 또는 6}`, `join {code}`, `resume {code,token}`. `welcome`의 참가자/차량 ID 분리, 각 참가자의 복구 자격은 초대 코드에 포함하지 않는다. |
| 준비·주행 | `ready`, `input {seq,steer,throttle,brake}`. 순번은 참가자 단위 서버 확인. 상태 스냅샷의 틱은 서버가 결정한다. |
| 공통 선택 | 해당 소켓의 `stage {seq,deadline,offers,rolls,revision}`, `pick`/`reroll`(단계·슬롯·후보 버전, 리롤에는 증가하는 `op`). 상대 선택 값은 단계가 닫히기 전에는 전송하지 않는다. `applied`는 시뮬레이션 배율이 아닌 일괄 영수증이다. |
| 확인·결과 | `ping {id}` → `pong`, 공통 상태 `snapshot`, 동결 해제 `go`, 한 번 확정하는 `result` 또는 `abandoned`. 영속 시즌 정산 아님. |

로컬 수동 시계 테스트는 서버 코드에 이벤트를 넣어 동일한 경계를 빠르게 재현한다. 루프백 네트워크와 인위적 RTT/애플리케이션 메시지 누락, 실제 외부 네트워크/TCP 손실은 구분한다. 자세한 처리 경계는 [아키텍처](../../docs/ONLINE-ARCHITECTURE.md), 실제 실행 결과는 [검증 기록](../../docs/ONLINE-EVIDENCE.md)에 있다.
