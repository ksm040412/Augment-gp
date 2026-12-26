# 로컬 온라인 O0 실행 가이드

> **서버 확정 (사용자 결정, 2026-12-24):** Cloudflare Workers Free + SQLite Durable Objects를 쓴다. Render와 Oracle은 **사용 안 함**이다. [구조와 한도](../../docs/ONLINE-CLOUDFLARE.md) · [켜는 법](../../docs/ONLINE-CLOUDFLARE-DEPLOY.md). 아래의 Render·Oracle 언급은 이전 기록이다. 이 폴더의 Node 서버는 로컬 검사용으로 유지한다. 경기 규칙(`room.mjs`)과 메시지 처리(`room-host.mjs`)는 Cloudflare(`tools/online-cloudflare`)와 같은 파일을 쓴다.

공식 Pages나 싱글플레이에서는 이 디렉터리를 로드하지 않는다. **운영 서버·정식 매치메이킹·시즌 DB 구현이 아니다.** 실제 하버 링 물리/공식 AI 재사용과 공통 선택 **영수증**의 전송을 시험한다. 카드를 정식 온라인 효과로 설치하지 않는다. 온라인 효과·진화·시너지 통합은 [O2 미결 사항](../../docs/ONLINE-AUGMENTS.md).

## 개발 환경에서 재현

Node.js 24 권장. 설치가 필요한 것은 개발자 전용 이 디렉터리의 WebSocket 패키지뿐이다.

```sh
npm ci --prefix tools/online-o0
node tools/online-o0/server.mjs
```

- 같은 컴퓨터라면 `http://127.0.0.1:8787/probe`에서 RTT(평균·중앙값·p95·최대·연속 RTT 차이 평균)를 확인한다. 별도 **8대 시험실 측정**은 같은 기기의 두 소켓으로 계측하고 종료 확인까지 자동 처리한다.
- **두 기기 시험**은 각각 `/probe`를 열고 방 만들기 → 코드로 참가 → 양쪽 준비 완료 → 공통 선택 단계에서 카드 선택을 누른다. 두 좌석은 카드만 고르고 표준 AI가 주행한다. 각 기기는 실제 앱 RTT를 측정하며 상대의 요약은 상대 기기 보고값이다. **같은 좌석 재접속**은 현재 열린 페이지와 같은 서버 프로세스에서만 지원한다.
- 방장의 **시험방 종료**를 서버가 확인하면 즉시 새 시험을 만들 수 있다. 인증된 진단 전용 방만 가능하며 정상 종료는 단절 건수에 합산하지 않는다. 소켓 닫기만 한 경우의 재접속 유예, 비진단 경기 방의 15초 유예, 서버 재기동에 의한 메모리 유실은 별개다. 서버 종료는 Ctrl+C. 포트는 `PORT` 또는 기존 `O0_PORT`로 지정한다.
- 오프라인 로컬 바인딩은 `127.0.0.1` 전용이다. iPad에서 이 주소를 열면 그 **iPad 자신**에게 연결되므로 개발 PC 서버로 연결되지 않는다. 외부 iPad Safari와 사지방 Chrome·Edge에서 직접 확인하려면 먼저 무카드 외부 WSS 시험을 승인해 HTTPS 진단 화면을 연다. [Render 및 Oracle 운영 절차](../../docs/ONLINE-DEPLOYMENT.md). 정상 경로만 사용하며 연결 차단을 우회하지 않는다.
- 게임/방 검사와 계측을 아래 명령으로 실행한다. 로컬 TLS 프록시 검사는 개발 환경의 `openssl`로 임시 인증서를 만들며 이 컴퓨터의 기본 인증서 신뢰 설정을 바꾸지 않는다. 브라우저 버전은 별도 설치된 Playwright/Chromium이 있을 때만 사용한다. 사용량과 CPU가 분리되도록 부하 검사는 다른 작업과 겹치지 않게 실행한다.

```sh
node --test tools/online-o0/*.test.mjs
node tools/online-o0/lifecycle.mjs
node tools/online-o0/diagnostic-lifecycle.check.mjs
node tools/online-o0/measure.mjs
node tools/online-o0/live-metrics.mjs
node tools/online-o0/live-metrics.mjs --diagnostic
node tools/online-o0/ordered-stall.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/browser.check.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/probe-ui.check.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/pair-ui.check.mjs
node --test tests/static.test.mjs
```

## M1: 2명 + AI 6대

규칙과 결과는 [ONLINE-M1.md](../../docs/ONLINE-M1.md). `create {mode:'o1',wire,aiCount:6}`이 8대 방, `aiCount:0`이 1대1이다. `wire`는 `js/online/o1-wire.js`의 형식 버전이며 다르면 `wire-version`으로 거절한다. 로컬 Node 서버만 `wire`가 없는 JSON 도구를 받는다. `leave`는 방 나가기, `again`은 다시 경기다.

```sh
node tools/online-o0/o1m-lag.mjs         # 지연·흔들림에서 보정과 튐 (약 20초)
node tools/online-o0/o1m-jolt.mjs        # 상대 차의 작은 덜컥임과 방향 떨림 (약 20초)
node --test tools/online-o0/o1-retire.test.mjs  # 30초 리타이어 (docs/RETIRE.md)
node --test tools/online-o0/o1-human-laps.test.mjs  # 사람이 직접 몬 랩 표시 (docs/ONLINE-M3.md 8절, 약 1분)
node tools/online-o0/o1m-retire.check.mjs      # 브라우저 2개로 카운트다운과 결과 (약 1분 30초)
node tools/online-o0/o1m-grid.check.mjs  # 브라우저 2개로 완주·다시 경기·끊김·기권 (약 2분, AGP_REALTIME=1이면 실제 시간)
```

## M2-1: 8대 경기의 증강

규칙과 결과는 [ONLINE-M2.md](../../docs/ONLINE-M2.md). 8대 방만 해당하고 1대1은 예전 그대로다. `stage`에 본인용 `view`(후보·보유·시너지 미리보기)와 `rivalLocked`, `selected`에 `carId`를 더했다. `augments`는 본인 카드 상태의 바뀐 부분, `loadouts`는 재개 뒤 공개하는 두 사람의 장착 카드(고르는 중에는 이전까지의 카드만)다.

```sh
node --test tools/online-o0/o1m2-*.test.mjs               # 싱글과 비교, 선택 흐름, 예측 수치표
node tools/online-o0/o1m2-single-same.mjs <이전 main 폴더>  # js/sim을 바꿨을 때 싱글 결과가 같은지
node tools/online-o0/o1m2-lag.mjs 120 0                   # 지연·조합 번호별 효과 보정 (한 번에 약 50초)
node tools/online-o0/o1m2-augment.check.mjs               # 브라우저 2개로 선택·표시·끊김·결과 (약 2분)
```

## 메시지 경계

| 방향 | 로컬 프로토콜 |
|---|---|
| 외부 인증(로컬 불필요) | `authorize {token}` → `authorized`. 목록 조회·RTT 등 전에 승인되어야 한다. URL이나 브라우저 저장에 키를 남기지 않는다. |
| 입장 | `create {aiCount: 0 또는 6}`, `join {code}`, `resume {code,token}`. `welcome`의 참가자/차량 ID 분리, 각 참가자의 복구 자격은 초대 코드에 포함하지 않는다. 입장·복귀 시 본인 `selectionState`로 보유 카드·남은 리롤·최근 확정 내역을 읽으며 다시 지급하지 않는다. |
| 진단 종료 및 기기 계측 | `create {diagnostic:true,aiCount:6}` 또는 진단 플래그로 `join`. 같은 방장은 `endDiagnostic {runId}` → 양쪽 `diagnosticEnded`. `diagnosticStatus`는 선택 완료 여부·서버 틱·연결 상태 및 기기별 `diagnosticNetwork` 요약만 공유한다. 비진단 방에는 적용되지 않는다. |
| 준비·주행 | `ready`, `input {seq,steer,throttle,brake}`. 순번은 참가자 단위 서버 확인. 상태 스냅샷의 틱은 서버가 결정한다. |
| 공통 선택 | 해당 소켓의 `stage {seq,deadline,offers,rolls,revision}`, `pick`/`reroll`(단계·슬롯·후보 버전, 리롤에는 증가하는 `op`). 상대 선택 값은 단계가 닫히기 전에는 전송하지 않는다. `applied`는 시뮬레이션 배율이 아닌 일괄 영수증이다. |
| 확인·결과 | `ping {id}` → `pong`, 공통 상태 `snapshot`, 동결 해제 `go`, 한 번 확정하는 `result` 또는 `abandoned`. 참가자용 `telemetry`는 방 전체의 실제 틱/초·스냅샷/초·JSON 송수신과 단절 횟수를 표시한다. 영속 시즌 정산 아님. |

로컬 수동 시계 테스트는 서버 코드에 이벤트를 넣어 동일한 경계를 빠르게 재현한다. 루프백 네트워크와 인위적 RTT/애플리케이션 메시지 누락, 실제 외부 네트워크/TCP 손실은 구분한다. 자세한 처리 경계는 [아키텍처](../../docs/ONLINE-ARCHITECTURE.md), 실제 실행 결과는 [검증 기록](../../docs/ONLINE-EVIDENCE.md)에 있다.
