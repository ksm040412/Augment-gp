# 온라인 서버: Cloudflare Workers Free + SQLite Durable Objects (확정)

**사용자 결정 (2026-12-24):** 온라인 서버는 Cloudflare로 확정했다. Render와 Oracle은 쓰지 않는다. 비용 0원, 카드 등록과 유료 전환은 금지다.
켜는 법은 [ONLINE-CLOUDFLARE-DEPLOY.md](ONLINE-CLOUDFLARE-DEPLOY.md), 코드는 [tools/online-cloudflare](../tools/online-cloudflare/README.md)에 있다.

**현재 상태 (M1):** M0의 1대1 시험판은 사용자가 배포해 아이패드·아이폰으로 시험했다(도쿄, 왕복 평균 91ms). 2명 + AI 6대([ONLINE-M1.md](ONLINE-M1.md))는 로컬 workerd에서만 돌려 봤다. **8대 경기의 실제 배포, 실기기, 사지방 PC는 아직 확인하지 않았다.**

## 구조

- **규칙은 한 벌:** `js/sim`, `tools/online-o0/room.mjs`(경기), `room-host.mjs`(메시지·좌석·정리), `entry.mjs`(입장), `config.mjs`(키)를 Node 서버와 Cloudflare가 함께 쓴다. 소켓을 붙이는 부분만 다르다. Node 서버는 로컬 검사용이다.
- **방 하나 = Durable Object 하나.** 화면은 먼저 `POST /online/enter`(HTTPS)로 입장을 묻고, 받은 `/online/room/<방 코드>`로 바로 연결한다. 방 코드는 서버가 만들고 방 목록(OnlineLobby)에 있는 코드만 방으로 이어진다. 없는 코드로는 방이 생기지 않는다.
- **접속 키**는 입장 요청 본문과 연결 뒤 첫 확인에만 쓴다. 주소, 결과, 기록에는 넣지 않는다.
- **위치:** 방을 처음 만들 때 `locationHint: 'apac-ne'`(동북아)를 요청한다. Cloudflare가 보장하는 값은 아니다.
- **시간:** `Date.now()`로 재고 `setTimeout`으로 부른다. 늦으면 한 번에 최대 6틱까지 따라잡고, 그보다 밀린 시간은 버린다.
- **입력:** 바뀐 입력을 묶어 평균 초당 18번(**제안**, 상한 20번)까지 보낸다. 짧은 조향 탭은 누름과 뗌을 따로 보내고, 같은 순간에 도착하면 서버가 한 계산씩 나눠 적용한다.
- **재시작:** 경기 상태는 저장하지 않는다. 방 표시만 저장해 두었다가, 다시 연결했을 때 경기가 없으면 "서버가 다시 시작되어 경기가 종료됐어요"라고 알리고 대기실로 돌려보낸다. 새 버전 배포 때도 진행 중 경기는 끊긴다.
- **끊김과 자동 재접속:** 서버는 좌석을 주행 중 15초, 대기실에서는 2분(**제안**) 기다린다. 8대 경기는 15초가 지나면 기권하고 AI가 끝까지 몬다. 이미 완주한 사람은 기권이 아니고 나중에 돌아와도 된다. 화면은 화면 전환·인터넷 끊김·서버 무응답 때 유예 안에서 스스로 같은 차로 돌아온다. 직접 해제와 방 나가기는 제외한다. 판단은 `js/online/o1-return.js`(순수) 한 곳이고 시도 간격 2초, 한 번에 최대 6초, 1분에 12번까지(**제안**)다.
- **배포:** `main`이 아니라 `cloudflare-release` 브랜치에서만 배포한다. `scripts/deploy.mjs`가 다른 브랜치를 막는다.

## 공식 한도 (2026-12-24 확인)

문서 사이트가 이 작업 환경에서 막혀, Cloudflare가 공개한 문서 원본 저장소 `cloudflare/cloudflare-docs`(커밋 `2991f688`)에서 확인했다. CPU 줄은 M1 작업 때 커밋 `508ec29`에서 다시 확인했다. Durable Object 한도 문서는 CPU 30초를 무료·유료로 나눠 적지 않았다. 하루 총 CPU 한도는 찾지 못했다.

| 항목 | 무료 한도 | 우리가 쓰는 방식 |
|---|---|---|
| Durable Object 시간 | 하루 13,000 GB-s (방 하나는 항상 128MB로 계산) | 방이 끝나면 바로 정리 |
| Durable Object 요청 | 하루 100,000 (받은 메시지 20개 = 1건, 보낸 메시지 무료) | 우리 계산으로는 가장 먼저 차는 한도. 입력을 초당 20번 이하로 묶음 |
| Worker 요청 | 하루 100,000, 요청당 CPU 10ms | 입장과 연결에만 사용. 화면 파일 요청은 무료 |
| Durable Object CPU | 메시지나 요청을 받을 때마다 30초를 새로 준다. 받지 않은 채 30초를 넘게 쓰면 객체가 내려갈 수 있다 | 살아 있는 화면이 1.5초마다 신호를 보낸다. 측정한 사용량은 1초에 약 0.05초 |
| 메모리 | 128MB | 방마다 객체를 나눔 |
| 저장 | SQLite 5GB, 하루 쓰기 10만 행 | 방 목록과 사용량 숫자만 저장 |
| 초과하면 | 동작이 실패함. 00:00 UTC(한국 오전 9시)에 초기화 | 그 전에 새 방을 막음 |

카드 없이 가입되는지와 실제 대시보드 화면은 직접 확인하지 못했다.

## 우리 상한 (모두 제안, `src/limits.mjs`)

- 동시에 방 4개, 연결 시험 4개. 방 하나는 최대 30분.
- 하루 무료 한도의 80%까지만 새 방을 연다. 열려 있는 방이 30분을 다 쓴다고 보고 미리 뺀다. 넘으면 **새 방만** 막고 하던 경기와 재접속은 계속한다.
- 대기실 5분 방치, 신호 10초 끊김, 두 사람 모두 떠난 뒤 15초, 결과 화면 60초가 지나면 반복과 연결을 정리한다. 8대 경기에서 결과를 못 본 사람이 있으면 최대 3분 기다린다(**제안**).
- 이 사용량은 우리 추정이다. Cloudflare 화면의 숫자와 다를 수 있고, 같은 계정의 다른 서비스가 쓴 양은 모른다.

## 로컬 측정 (실제 배포 결과가 아님)

로컬 workerd(miniflare 4)에서 하버 링 10랩을 실제 시간으로 끝까지 달렸다. 두 사람 차는 기본 AI가 운전하고, 입력은 사람당 초당 20번씩 보냈다. 두 경기를 동시에 돌렸고 `node test/bench.mjs 0`, `6`으로 다시 잴 수 있다.

| 항목 | 2대 | 2명 + AI 6대 |
|---|---:|---:|
| 완주 틱 / 걸린 시간 | 23,845 / 411초 | 25,031 / 426초 |
| 틱 속도 | 60.03Hz | 60.04Hz |
| 버린 시간 / 한 번에 계산한 최대 틱 | 0ms / 1틱 | 0ms / 1틱 |
| 스냅샷 간격 중앙 / 95% / 99% / 최대 | 50 / 51.2 / 52.7 / 170ms | 50 / 51.2 / 52.6 / 195ms |
| JS 메모리 최대 (한도 128MB) | 23.9MB | 22.5MB |
| workerd 프로그램 전체 메모리 최대 | 171MB | 173MB |
| 서버 → 두 사람 합계 | 16.9MB | 15.7MB |
| 두 사람 → 서버 합계 | 1.2MB | 1.0MB |
| 예상 시간 사용량 (결과 화면 60초 포함) | 60.3 GB-s | 62.3 GB-s |
| 예상 요청 사용량 | 832건 | 863건 |

**M1 다시 측정 (2명 + AI 6대, 이진 형식, 시드 73, 다른 큰 작업 없이 실행):** 위 표의 8대 칸은 M0의 JSON 형식 결과다.

| 항목 | 결과 |
|---|---:|
| 완주 틱 / 걸린 시간 | 25,188 / 421초 |
| 틱 속도 / 버린 시간 / 한 번에 최대 틱 | 60.01Hz / 0ms / 1틱 |
| 스냅샷 간격 중앙 / 95% / 99% / 최대 | 50 / 50.9 / 51.5 / 155ms |
| JS 메모리 최대 (한도 128MB) / 프로그램 전체 | 24.0MB / 173MB |
| 서버 → 두 사람 합계 (목표 8MB) | 3.41MB (스냅샷 하나 평균 169바이트) |
| 두 사람 → 서버 합계 | 1.24MB |
| workerd 프로그램 CPU | 22.4초 (1초에 약 53ms, 실행기 포함) |
| 예상 하루 사용량 (한 경기, 결과 화면 60초 포함) | 61.6 GB-s, 요청 870건 → 하루 약 114경기, 우리 상한 80%로 약 90경기 |

최대 155ms는 이번에도 한 번 나왔고 원인은 모른다.

- 최대 간격 170·195ms는 한 번씩 나온 값이고 원인은 가리지 못했다. 같은 컴퓨터에서 문서와 묶음 작업을 함께 하던 때라 서버 때문이라고도, 아니라고도 할 수 없다. 서버가 버린 시간은 없었다.
- JS 메모리는 5초마다 잰 값이다. workerd 전체 메모리에는 실행기 자체가 포함되어 Cloudflare의 128MB 한도와 바로 비교할 수 없다.
- 무료 한도를 다 쓴다고 나누면 하루 약 115~120경기이고, 시간보다 **요청**이 먼저 찬다. 우리 상한 80%를 적용하면 약 90경기다. 재접속, 대기실, 다시 하기는 빠진 계산이라 보장 횟수가 아니다.

## 검사

- 온라인 서버 검사 15개 파일(M1에서 8대 경기 3개 추가)을 Node와 workerd에서 똑같이 실행한다(`test/suite-in-workerd.test.mjs`).
- workerd에서 뺀 파일: `transport`(Node TLS와 HTTP 서버), `o1-relay`(Node 중계 도구), `o1-quality`(리눅스 프로세스 수치), `o1c-hud`(화면 계산). 앞의 입장·키·출처·크기·빈도 항목은 배포 묶음을 직접 두드리는 `test/worker.test.mjs`가 대신 본다.
- 같은 시드·입력 비교(`test/parity.test.mjs`): 끝난 틱, 순위, 카드, 포인트는 완전히 같다. 위치는 최대 0.28mm 다르다. 실행기마다 `Math.atan2`·`Math.sin`의 마지막 자리가 다를 수 있어서이고, 비트까지 같다고 주장하지 않는다.

## 아직 모르는 것

실제 인터넷 지연과 서버 위치, 실제 서버의 60Hz 유지, 사지방 네트워크의 WebSocket 허용, 무료 CPU에서 긴 경기, 실제 사용량 집계.

---

# 이전 설계 검토 기록 (2026-12-22, 채택 전)

아래는 후보로 검토하던 때의 기록이다. 위 내용과 다르면 위를 따른다.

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
