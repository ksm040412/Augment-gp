# O0: 무료 서버로 10랩을 운영할 수 있는가?

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Render·Oracle 추천 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

공식 가격표·기술 문서 확인 **2026-12-21 (한국시간)**, USD 기준. 아래는 공개 조건이지 새 계정에 대한 가입·배포·청구 실험 결과가 아니다. O0는 로컬 시험만 한다. 가입, 카드 등록, 유료 플랜, 자동 과금, 외부 서버·공식 Pages 배포는 하지 않는다.

**후속 운영 방향:** 초기 외부 연결은 승인 후 Render 싱가포르, 장기는 서울 우선 OCI Always Free. 춘천의 A1 예외와 가입 카드 조건은 [후속 운영서](ONLINE-DEPLOYMENT.md) 참조.

**결론:** 후속 O1의 *외부* 1대1 시험은, 승인을 받은 뒤 **카드 없는 별도 Render Hobby 워크스페이스의 Free Web Service 한 개(싱가포르)**에서 시작하는 안을 추천한다. 기존 Node 경기 코드의 실행 환경을 유지한 채 두 실제 기기 사이의 RTT와 틱 지연을 측정할 수 있어서다. 무료 공용 CPU가 60Hz를 보장한다는 뜻은 아니다. **친구 챔피언십의 영구 저장소로 이 무료 인스턴스를 쓰지 않는다.** 시즌 도입 전 별도 내구성 시험을 거친 Cloudflare SQLite Durable Object(DO) 등을 비교한다. 외부 접속 승인 전에는 로컬 O1 프로토타입까지만 가능하다.

## 공개 정책 비교

워크스페이스/계정의 다른 서비스도 같은 한도를 쓴다. 월 쿼터를 30으로 나눈 값은 일일 보장량이 아니다.

| 항목 | Render Hobby + Free Web Service | Cloudflare Workers Free + SQLite DO | Koyeb Free Web Service |
|---|---|---|---|
| 무료 실행·쿼터 | 750 인스턴스 시간/워크스페이스/달, Starter 빌드 500분/달, 무료 웹 RAM 512 MB. 별도 일일 실행량 표기 없음. [무료 인스턴스](https://render.com/docs/free) · [빌드](https://render.com/docs/build-pipeline) · [가격](https://render.com/pricing) | 계정 합계 DO 요청 100,000/일, 활성 시간 13,000 GB·s/일. 앞단 Worker 요청도 별도 100,000/일. 접속 개시 및 이벤트별 집계: DO 수신 WS 메시지 20개당 요청 1개로 **과금 집계**, 송신 메시지·프로토콜 ping은 DO 요청량 제외. [DO 가격](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Workers 가격](https://developers.cloudflare.com/workers/platform/pricing/) | 조직당 1개, 0.1 vCPU·512 MB RAM·임시 디스크 2 GB. 고정 무료 인스턴스이며 일/월 단위 연산 요청 수 미명시. 시험/취미용. [인스턴스](https://www.koyeb.com/docs/reference/instances) |
| 카드·초과 | 카드 없이 시작 가능한 상품. 계정 검증에서 카드가 요구되면 취소한다. 무료 시간 소진 → 다음 달까지 중지. 송신 한도를 넘으면 **결제 수단 없을 때 워크스페이스 서비스 정지**; 있으면 공개 인터넷 초과분 $0.15/GB. 빌드 한도 초과는 무카드면 신규 빌드 중지. 빌드 지출 한도는 송신 차단 장치가 아니다. [가입 안내](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) · [송신](https://render.com/docs/outbound-bandwidth) · [가격 설명](https://render.com/articles/render-hobby-vs-pro-vs-scale) | 무료 시작에 카드 불필요. Free 한도 초과 시 관련 작업 오류 가능. Paid는 **명시적 별도 선택**, $5/월부터 사용량에 따라 추가 과금. Paid의 DO 지출 한도도 저장 데이터 비용은 막지 못한다. [가입](https://www.cloudflare.com/products/workers/) · [DO 가격](https://developers.cloudflare.com/durable-objects/platform/pricing/) | 무료 웹 인스턴스 자체는 $0지만 가입 시 카드 필수. FAQ는 **$29 승인 보류**와 선택된 Pro 플랜의 일할 요금 청구를 안내. 유료 자원 초과분 자동 청구 가능, 전체 지출 상한 미제공. 따라서 이 프로젝트는 가입하지 않는다. [결제 FAQ](https://www.koyeb.com/docs/faqs/pricing) |
| 대역폭 | 현재 Hobby **5 GB 송신/월**. 옛 무료 100 GB를 사용하지 않는다. 클라이언트로 보내는 WS 상태 포함. [송신량 정의](https://render.com/docs/outbound-bandwidth) | Workers 가격표는 별도 송신량·대역폭 과금 없음. 상시 방은 대신 DO 요청·실행시간 한도에 먼저 걸릴 수 있다. 무료 보장 전송 속도는 명시되지 않았다. [Workers 가격](https://developers.cloudflare.com/workers/platform/pricing/) | 100 GB/월 포함. FAQ 기준 송신 과금은 아직 시작하지 않았고 시작 시 초과 $0.04/GB, 사전 통지 예정. 현 무료 조건을 장기 보장으로 보지 않는다. [송신 FAQ](https://www.koyeb.com/docs/faqs/pricing) |
| WSS·최대 연결 | 지원. 고정 최대시간 없음. 재배포, 호스트 교체, 장애 시 연결 종료. HTTP와 같은 공개 포트. [WebSockets](https://render.com/docs/websocket) | 지원. 연결 중 일률적 벽시계 상한은 없지만 배포·재시작·네트워크 단절을 견뎌야 한다. WS 메시지별 CPU 제한과는 다르다. [Workers 한도](https://developers.cloudflare.com/workers/platform/limits/) · [DO WS](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) | 지원. 클라이언트 keepalive를 쓰는 WS는 최대 **12시간**. 일반 HTTP 100초 제한을 WS에 적용하지 않는다. [엣지 타임아웃](https://www.koyeb.com/docs/reference/edge-network) |
| 60Hz·절전 | 활성 Node 프로세스에서 가능성 있음, 16.67 ms 기한의 보장은 없음. 수신 HTTP·WS 메시지 없는 15분 후 절전, 다음 요청/새 WS로 기동 약 1분. 로비 깨우기·준비 확인 후 출발; 절전을 막기 위한 빈 방 트래픽 금지. [무료 동작](https://render.com/docs/free) | 이벤트 런타임. 한 경기에 DO 하나. 60Hz 타이머가 남아 있으면 휴면 불가, 실제 CPU 사용률이 낮아도 활성 시간 계량. 휴면 가능한 빈 로비는 연결을 유지한 채 잠들 수 있다. 배포 환경 시계는 I/O 사이에서 일반 Node 고해상도 시계처럼 전진하지 않는다. Node 루프를 그대로 옮겨 60Hz라고 가정하지 않는다. [수명 주기](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) · [시간 측정](https://developers.cloudflare.com/workers/runtime-apis/performance/) | 활성 Node에서 실행 가능성만 있음, 0.1 vCPU 경합·AI 6대 틱 기한 미측정. 열린 연결 없이 1시간 무수신 시 절전; Deep Sleep VM 시작 통상 1–5초라는 공급자 설명은 앱 준비시간/SLA가 아니다. [절전 조건](https://www.koyeb.com/docs/run-and-scale/scale-to-zero) |
| 한국에서 접속 | 지역 목록상 싱가포르를 고를 수 있다. 한국 RTT 미측정. [지역](https://render.com/docs/regions) | APAC 힌트 및 최초 접근 위치를 참고하나 생성 위치는 최선 노력, 서울 배치 보장 없음. 가까운 엣지 ≠ 경기 방의 실제 위치. [배치](https://developers.cloudflare.com/durable-objects/reference/data-location/) | 무료는 **프랑크푸르트 또는 워싱턴 D.C.** 싱가포르는 무료 인스턴스 대상이 아니다. [무료 인스턴스](https://www.koyeb.com/docs/reference/instances) |
| 시즌 보존 | 웹 로컬 SQLite는 절전·재배포 시 소실. 무료 Postgres 1 GB는 생성 후 30일 만료, 백업 없음. 무료 KV도 재시작 시 데이터 소실. 단판 기술 시험 외 지속 원장에는 부적합. [저장 제한](https://render.com/docs/free) | 무료 SQLite: 계정 총 5 GB, 객체당 1 GB, 일 500만 행 읽기/10만 행 쓰기. **라운드 종료 때만** 시즌·결과 원장을 트랜잭션으로 쓰는 후보. 무료 한도 또는 복구 실패 시 미정산으로 남기고 이전 확정 라운드는 보존해야 한다. [가격](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [저장 한도](https://developers.cloudflare.com/durable-objects/platform/limits/) | 무료 웹에 영구 볼륨 연결 불가. 별도 무료 Postgres 1개, 1 GB·활성 계산 5시간/월. 경기 내내 연결해 두는 DB 설계에는 부적합. [DB](https://www.koyeb.com/docs/databases) · [웹 제약](https://www.koyeb.com/docs/reference/instances) |

**WebRTC P2P**는 네 번째 비교 방식이지 무료 서버 상품이 아니다. 직접 연결은 게임 트래픽이 호스트를 거치지 않을 수 있지만, 초기 신호 교환은 여전히 필요하고 직접 경로가 안 되면 TURN 릴레이가 필요하다. 프로토콜 자체의 무료 한도·카드·서버 지역·절전·연결 만료·영구 저장은 해당 없음; 시그널링·TURN 공급자와 양쪽 기기에 의존한다. 예를 들어 Cloudflare Realtime TURN/SFU **합산** 월 최초 1,000 GB 송신 무료, 이후 $0.05/GB. TURN 신청의 카드 없는 하드캡을 이 시험에서 보증하지 않는다. 브라우저 호스트의 백그라운드 정지·퇴장 시 60Hz 심판이 사라지므로 공식 순위나 시즌 정산 권위의 대체재가 아니다. WSS 차단 환경에서 WebRTC를 우회 수단으로 쓰지 않는다. [WebRTC 연결](https://webrtc.org/getting-started/peer-connections) · [릴레이 필요성](https://webrtc.org/getting-started/turn-server) · [Realtime 가격](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)

**Pages·브라우저 공통:** GitHub Pages는 정적 HTTPS 클라이언트만 제공한다. Node 서버를 실행하거나 WS 포트를 열지 않는다. 셋 모두 별도 공개 WSS 엔드포인트로 연결하는 구조이며 프런트엔드의 허용 출처와 서버의 Origin을 일치시켜야 한다. 표준 브라우저 지원과 실제 사지방 네트워크 정책은 별개다. 프로토콜상 가능하다는 것과 iPad Safari·사지방 PC에서 통과했다는 것을 구분한다. [Pages 범위](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [브라우저 WSS](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API/Writing_WebSocket_client_applications)

## 한 경기/시즌 비용 계산

아래 값은 **계획용 예시**다. 실제 로컬 계측은 [측정 스크립트](../tools/online-o0/measure.mjs)의 클라이언트별 평균 스냅샷 바이트, WS 송수신량·주행시간을 사용한다. 그 결과와 아래 가정값을 합산하지 않는다. 무료 호스팅의 CPU, 한국 경유 RTT, 실제 청구서 수치는 측정하지 않았다.

- 송신량(바이트) = 수신자별 스냅샷 크기의 합 × 실제 전송 횟수 + 로비·선택·결과·전체 재동기화 등 기타 송신. 동일 크기라면 `R × f × T × B`. AI 6대는 스냅샷을 키우지만 네트워크 수신자는 아니다. 8명 인간이면 수신자·입력 양쪽이 증가한다.
- 예시: 2명, 실제 주행 400초, 20Hz, 1인당 480 B/스냅샷 → 10랩에 **7.68 MB**, 같은 조건 10전 **76.8 MB**. TCP/TLS/WS 헤더·재전송·정지 중 메시지·재접속 제외, 십진 MB다. 평균 프레임이 2 KB라면 같은 경기 **32 MB**, 시즌 **320 MB**. 먼저 노드에서 직렬화한 실제 바이트를 재고, 승인된 호스트의 계량 화면과 대조한다. 입력 업로드는 클라이언트 전송량이지 Render의 클라이언트 방향 송신량은 아니다.
- DO 예시: 공급자 가격 예시는 128 MB 방 한 개를 **0.128 GB**로 계산한다. 주행 400초 + 4회 선택이 각각 20초 + 중간 재개 3회가 각각 3초라면 **예시 모델 489초 × 0.128 = 62.592 GB·s/경기**, 10전 625.92 GB·s(로비·출발 신호·재접속 제외). 13,000 GB·s만 보고 하루 28.2 방·시간이 가능하다고 해도 모든 방이 이를 **공유**하며, 실제로는 입력 한도가 앞설 수 있다. 예: 2인이 20Hz로 각각 400초 입력 → 16,000 메시지 → DO 집계 약 800 요청/경기 + 접속/선택/알람. 60Hz 입력이면 약 2,400 요청/경기. Worker 앞단의 연결 개시 요청은 별도다. 매 틱 DB 저장은 하지 않는다. [공급자 산식](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- 예산 예시: Render 월 5 GB 중 **75%인 3.75 GB**만 신규 경기 예산으로 사용하고 나머지는 진행 중 경기·마감 저장·예측 오차에 남긴다. 7.68 MB 가정에 네트워크/부가 트래픽 30%를 **가정으로만** 얹으면 약 9.984 MB/경기, 이론상 약 375경기/월; 32 MB 가정이면 약 90경기/월. 공유 워크스페이스 사용량, 콜드스타트, 시즌 길이 분포 때문에 수용량 약속이 아니다. 실제 산정은 최악 코스·재접속을 포함한 최근 p95/상한을 쓴다.

## 비용이 먼저 멈추게 하는 절차 (후속 외부 시험 제안, 아직 운영하지 않음)

1. 카드·결제 수단 없는 **전용 Free 계정/워크스페이스인지 소유자가 확인**하고 별도로 외부 시험을 승인할 때만 생성한다. 카드 요구·플랜 변경·일할 과금 안내가 나오면 중단. 무료라고 해도 현재 계정의 이미 연결된 카드로 초과 비용이 발생하는 구성은 쓰지 않는다.
2. O1은 비공개 초대·동시 1방·2클라이언트. 경기/일/월 방시간, 수신 수, 실제 송신 바이트와 최대 경기 예약분을 제한한다. 제한 직전 새 방·재대결·새 라운드를 거절하되 이미 승인한 경기의 마지막 스냅샷·정산·재접속 여유를 확보한다. 상태를 확인할 수 없어도 신규 경기를 받지 않는다. 앱 내부 카운터는 호스트 통계 지연/네트워크 오버헤드 때문에 청구 차단의 유일한 장치가 될 수 없다.
3. 시즌은 마지막 **확정 라운드**의 읽기·백업을 우선한다. 저장 실패·서버 재시작 후 없는 결과를 완료로 표시하거나 클라이언트 점수로 복원하지 않는다. 로컬 디스크가 휘발하는 Render 단판 서버에는 진짜 시즌 기록을 두지 않는다. 공식 싱글플레이는 어떤 장애·한도 도달 시에도 별도로 계속된다.
4. 실제 기기 시험은 별도 승인된 **HTTPS 시험 화면 → 한정된 WSS(443)** 경로에서만 실시한다. iPad Safari와 허용된 사지방 PC Chrome/Edge 각각에서 페이지 열기 → 같은 방 가입 → 양방향 ping/ack 수신 → RTT 중앙/p95·연속 RTT 차이·연결 종료 코드 기록 → iPad 화면 잠금/복귀 후 동일 참가자 재연결 확인. 첫 접속의 콜드스타트 시간은 경기 중 RTT와 따로 기록한다. HTTPS는 되나 WSS가 안 되면 네트워크 담당자의 정책에 따른 차단/실패로 기록하고 시험 종료. 앱 설치·망 설정 변경·VPN·우회 없음. 아직 승인된 외부 서버/실기기 통과 결과는 없다.

### 실제 O0 계측을 대입한 계획값

[로컬 검증 원자료 및 해석](ONLINE-EVIDENCE.md). 600초·소켓 2개에 대해 최초 표본의 WebSocket 프레임 하행을 외삽하면 **2대 7.721 MB / 8대 21.045 MB**(10전 77.207 / 210.450 MB). 하버 링 모의 시계 10랩 전체를 실제 소켓으로 보낸 별도 검사는 각각 **4.945 / 15.129 MB**였다. 예시로 8대 600초에 30% 여유를 더하면 **27.36 MB 예약/경기**이며 3.75 GB 운영 예산은 산술상 **약 137경기/달**이다. 실제 무료 운영량이라는 뜻이 아니다. 부가 트래픽·재전송·다른 코스·공유 한도·예약 실패를 확인하기 전 이 숫자를 사용자 수용 계획으로 쓰지 않는다.
