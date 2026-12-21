# Cloudflare 대안: Oracle 서울을 확보하지 못했을 때

**판단 (2026-12-22 KST):** Cloudflare Workers Free + SQLite Durable Objects(DO)는 다음 *검증 후보*다. 기존 서버 주소만 바꿔 바로 실행할 수 있는 대체 호스트는 아니다. 한국 배치·60Hz 유지·기기 RTT 30ms 이하는 보장되지 않는다. 검증 전까지는 Render를 유지한다. 조사 기준은 PR #141 `2ab9188`; 이 문서는 설계와 산술 검토이며, Cloudflare 가입·배포·원격 벤치마크 또는 전체 이식을 수행하지 않았다.

## 무엇을 바꾸고 무엇을 유지하나

| 현재 코드 | 재사용 / 필요한 변경 |
|---|---|
| [room.mjs](../tools/online-o0/room.mjs), [js/sim](../js/sim), [o1-contact-wire.mjs](../tools/online-o0/o1-contact-wire.mjs) | 고정 1/60초 `stepRace`, 좌석별 입력/ACK, 공통 선택 정지·마감, 충돌·복구·정산의 권위 규칙을 유지한다. 실험은 동일 시드·입력으로 기존 Node와 같은 틱·결과인지 확인해야 한다. |
| [server.mjs](../tools/online-o0/server.mjs) / npm `ws` | Node HTTP의 `upgrade`, 원시 소켓, `ws.handleUpgrade`는 Workers에 그대로 옮길 수 없다. Workers의 `fetch`/101, DO의 `WebSocketPair`·`acceptWebSocket`·메시지/닫힘 핸들러가 필요하다. Node 전용 ping/terminate/버퍼 감시를 새 환경의 연결 확인·큐 제한으로 대체하고, 브라우저에 전송하는 JSON 형식과 ACK는 유지한다. [HTTP 차이](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/) · [DO WebSocket](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) |
| `room.mjs`의 `readFileSync`, [o1-static.mjs](../tools/online-o0/o1-static.mjs), `/probe` | 트랙 JSON은 번들 모듈/자산으로 주입한다. Workers의 fs는 가상 파일시스템이지 체크아웃된 Linux 디스크가 아니다. GitHub Pages의 정적 게임/오프라인 싱글은 유지하고, 허용한 진단 정적 파일만 제공한다. [fs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/) |
| [config.mjs](../tools/online-o0/config.mjs), Node CLI·프로세스 통계 | HTTP 수신 포트나 POSIX 프로세스 수명 대신 Worker 진입점·비밀 바인딩을 사용한다. 기존 인증/Origin·크기 제한을 유지한다. Node 내장 API 지원 여부는 개별 확인한다. CPU/RSS는 Node 측정치처럼 제시하지 않고 플랫폼 analytics/한도와 구분한다. [호환성](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) |

**방 하나에 DO 하나.** 두 인간 소켓과 AI 6대(선택)는 한 권위 객체에 속한다. 틱마다 다른 Worker를 호출하지 않는다. 현재 `create/join/resume`은 WS **연결 후**에 와서 HTTP 업그레이드 시점에는 방을 알 수 없다. 권장안은 작은 HTTPS 입장 절차에서 공개 방 식별자를 먼저 얻고, 해당 방에 WS를 직접 업그레이드한 뒤 기존 권한·좌석 확인을 수행하는 것이다. 방 코드만으로 기존 좌석을 주지 않고 운영키/복구 토큰은 URL에 넣지 않는다. 따라서 클라이언트 입구의 제한적 변경이 필요하다. 기존 프로토콜을 변경할 수 없다면 별도의 게이트웨이 중계 비용·지연을 다시 측정한다. 첫 입장 시 `locationHint: "apac-ne"`로 동북아를 요청할 수 있지만 서울 고정도, 모든 접속자의 가까운 위치도 아니다. 같은 방 DO는 첫 생성 위치가 중요하다. [데이터 위치](https://developers.cloudflare.com/durable-objects/reference/data-location/)

**경기 시간:** 활성 방만 물리 60 스텝/초, 세 번째 틱마다 20Hz 스냅샷을 **목표**로 한다. 각 타이머 콜백이 16.67ms 안에 온다는 보장은 없다. 제한된 catch-up·스냅샷 합치기·지연 기록을 유지하고 선택 중에는 물리와 경기 시계만 정지한다. 타이머가 남으면 휴면되지 않는다. 로비/종료 시 타이머를 정리하고 Hibernation API를 쓸 수 있으나, 휴면 중 메모리는 사라지므로 좌석·단계·확정 영수증·마감시각을 복구하는 정책이 선행되어야 한다. 브라우저 소켓은 장기 연결 가능하나 재시작·정비에 무중단 보장은 없다. 틱마다 SQL 쓰기나 DO alarm을 사용하지 않는다. alarm은 최소 한 번 실행될 수 있어 중복 방지도 필요하다. 배포된 Workers 시계는 I/O 사이의 동기 코드 구간에서 멈출 수 있어 해당 구간 `performance.now()` 차이로 CPU가 0이라고 판정하지 않는다. [수명/휴면](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) · [타이머](https://developers.cloudflare.com/workers/runtime-apis/performance/) · [알람](https://developers.cloudflare.com/durable-objects/api/alarms/)

## 0원 한도와 한 경기 예산

- Free DO는 SQLite 백엔드만 가능하다. 계정 합계 하루 **100,000 DO 요청**, **13,000 GB·s**. WS 접속 요청은 포함되며, 수신 앱 메시지는 **과금 집계만 20:1**이다. 송신 메시지와 수신 프로토콜 ping은 요청 수에서 제외된다. SQLite는 일 읽기 500만 행/쓰기 10만 행, 저장 총 5 GB다. 한도를 넘으면 작업이 실패할 수 있고 00:00 UTC(한국 09:00)에 일일 한도가 갱신된다. [DO 가격·계산 예시](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- 앞단 Workers Free의 **100,000 요청/일, HTTP 요청 CPU 10ms**는 DO와 구분한다. DO에는 단일 스레드, isolate 메모리 128MB와 이벤트별 CPU 제한이 적용된다(기본 30초, 새 HTTP 요청/WS 메시지로 재설정). 이는 16.67ms 간격을 보장한다는 뜻이 아니다. Free 한도 소진 시 입장을 거절하며 우회 라우팅하거나 유료 플랜으로 바꾸지 않는다. [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/) · [DO 한도](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Workers 가격](https://developers.cloudflare.com/workers/platform/pricing/)

아래는 [기존 O0 하버 링 완주 자료](ONLINE-EVIDENCE.md)의 경기 길이를 대입한 **비용 모델**이다. 양쪽 인간 좌석에서 각각 초당 20개 입력 메시지라는 가정이며, 실제 장치의 입력률 실측이 아니다. 방 1개·인간 2명, 선택 4회×20초와 중간 재개 3회×3초 동안도 방이 활성이라고 가정한다. 출발 신호·대기실·추가 ping/선택·재접속·보관·다른 경기/서비스 사용량은 별도다.

| 항목 | 2인, 차 2대 | 2인 + AI 6대, 차 8대 |
|---|---:|---:|
| 주행 초 T (기존 가속 시계 결승 기록) | 385.322 | 417.526 |
| DO 활성 시간 (T+89)×0.128 GB | 60.71 GB·s | 64.84 GB·s |
| 접속 2 + 입력 (2×20×T)/20 | 약 773 요청 | 약 837 요청 |
| 실제 O0 루프백 10랩 두 소켓 합산 하행 추정¹ | 4.945 MB | 15.129 MB |
| 과거 로컬 Node 물리 3,600틱 스텝 p95¹ | 0.614 ms | 1.448 ms |

¹ 구버전 O0 진단 수치이며 현재 O1-c 페이로드나 Cloudflare 성능 측정값이 아니다. AI 6대는 소켓을 여섯 개 늘리지 않으나 물리 비용과 직렬화 크기는 증가한다. 10경기는 표의 가정을 10배 하면 각각 약 **607/648 GB·s, 7,730/8,370 요청**이다. 현재 O1-c 2인 실제 스냅샷은 [별도 로컬 근거](ONLINE-O1C.md)를 우선한다. 초당 60개 입력이라면 입력 요청분이 약 3배다. DO 요청·활성시간·저장·Worker 요청을 계정 전체로 예약하고 여유를 남긴다. 한도가 임박하거나 계량을 확인할 수 없으면 **신규 방을 닫고**, 진행 중 경기의 정상 종료·재접속을 우선한다. 이 계산은 무료로 보장되는 경기 횟수가 아니다.

**채택 전 통과 조건:** 승인 뒤에만 Free 시험 환경을 만든다. 두 인간 소켓부터 시작해 2인+AI 6대까지 실제 10랩에서 클라이언트 관측 틱/초·스냅샷 도착 간격 p95/최대·입력 ACK·지터·서버 과부하/중단·전송량을 측정한다. 양쪽 한국 단말의 RTT와 렌더 FPS를 별도로 모으고 같은 조건 Oracle/Render와 비교한다. 방 재시작, 동시 선택 재처리와 한도 소진 시 중복 정산이 없는지도 검증한다. 이 결과 없이 Cloudflare 무료 구조의 60Hz·서울 RTT를 통과로 기록하지 않는다.
