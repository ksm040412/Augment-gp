# O0 접속 시험 운영서: Render 싱가포르 → Oracle 한국

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Render·Oracle 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

> O1 후속: [Oracle 설치·복구 자료](ONLINE-ORACLE.md), [Cloudflare 예비 대안](ONLINE-CLOUDFLARE.md), [같은 클라이언트의 호스트 비교 절차](ONLINE-HOST-COMPARISON.md)를 함께 확인한다. 이 문서의 기존 Render 구성은 이번 작업에서 변경하지 않았다.

**승인 후 운영자가 사용할 절차이며, 배포 완료 기록이 아니다.** 이번 작업에서는 클라우드 계정 생성·카드 등록·인스턴스 생성·외부 WSS 접속·공식 Pages 변경을 하지 않는다. 공식 싱글플레이는 서버 없이 그대로 실행한다. 이 문서에서 말하는 서버는 친구가 실제 경기를 즐기는 서비스가 아니라 연결·재접속·부하 측정용 Node 프로세스다.

## 같은 서버, 다른 실행 설정

두 공급자에서 **같은 검수 커밋**, 같은 Node 24 버전, 같은 `tools/online-o0/package-lock.json`을 사용한다. 저장소 루트에서 실행한다. `tools/online-o0`만 복사하면 기존 하버 링 물리와 데이터 모듈의 상대경로가 깨진다.

| 항목 | 개발자 로컬 | Render 시험 | OCI 시험 |
|---|---|---|---|
| `O0_BIND_HOST` | 미지정(`127.0.0.1`) | `0.0.0.0` (Render 프록시 뒤) | `127.0.0.1` (같은 VM의 HTTPS 프록시 뒤) |
| `PORT` | 예: `8787` | Render가 주입한 값 사용 | 예: `8787` |
| `O0_PUBLIC_ORIGIN` | 미지정 | 기본 도메인은 미지정 (`RENDER_EXTERNAL_URL` 자동 사용) | 운영자가 제어하는 실제 `https://호스트` |
| `O0_ACCESS_TOKEN` | 불필요 | 운영자가 생성한 시험 전용 무작위 비밀값(24~128자, 영문·숫자·`_`·`-`만 허용) | 새 시험 키를 비밀 설정에 주입 |
| `O0_ALLOWED_ORIGINS` | 미지정 | 동일 출처 `/probe`만 쓸 경우 비움 | 동일. 별도 검수 페이지가 필요할 때만 정확한 `https://호스트[:포트]`를 쉼표로 열거(최대 8개) |

`O0_PUBLIC_ORIGIN`은 HTTPS 원점이지 WSS 경로가 아니다. `/probe`, `/Augment-gp/`, 쿼리, 와일드카드를 넣지 않는다. 별도 출처를 허용하면 그 출처의 **모든 경로**에 영향을 주므로 필요하지 않은 공유 호스팅 출처는 열지 않는다. 접속 주소는 게임 JS에 하드코딩하지 않는다. 브라우저에는 서버의 실제 `wss://호스트/`만 사용한다. 로컬 개발에 한해 `ws://127.0.0.1:포트/`가 가능하다. 접속키는 방 코드나 참가자 재접속 자격이 아니다. 검수자에게만 별도로 전달하고, 키를 URL·스크린샷·로그·Git·공개 정적 페이지에 넣지 않는다.

개발용 재현(외부 바인딩·외부 배포 없음):

```sh
npm ci --prefix tools/online-o0 --ignore-scripts
node --test tools/online-o0/wire.test.mjs
PORT=8787 node tools/online-o0/server.mjs
```

같은 컴퓨터에서 `http://127.0.0.1:8787/healthz`와 `http://127.0.0.1:8787/probe`를 연다. iPad에 `127.0.0.1`을 입력하면 개발 서버가 아니라 iPad 자신을 가리킨다. `/healthz`는 HTTP 프로세스 준비 상태만 뜻한다. **WSS 접속 성공·서버 물리 60Hz·브라우저 60FPS를 의미하지 않는다.**

## 1. Render 싱가포르: 승인 후 첫 외부 접속 시험

1. [Render 가입](https://dashboard.render.com/register)에서 직접 계정을 만들거나 로그인한다. 카드 없는 **Hobby** 워크스페이스를 선택한다. 카드 등록이나 유료 전환을 요구하면 중단한다. [무료 정책](https://render.com/docs/free)
2. **New → Web Service → Git Provider → GitHub**를 선택한다. GitHub 권한에서 가능하면 **Only select repositories → Augment-gp** 한 곳만 허용한다. Render는 검수 완료된 **`codex/online-o0-render`**를 사용한다. [GitHub 연결](https://render.com/docs/git-provider) · [첫 배포](https://render.com/docs/your-first-deploy)
3. 아래 항목을 입력한다. **서비스 생성 버튼은 첫 배포를 시작하므로 승인 후에만 누른다.** 생성 화면에 Auto-Deploy가 없으면 만들자마자 Settings에서 `Off`로 바꾼다. 별도의 Blueprint는 필요 없다.

| 생성 화면 항목 | 값 |
|---|---|
| Name | 원하는 시험 서버 이름 |
| Language / Runtime | Node |
| Branch | `codex/online-o0-render` (해당 커밋 검수 후) |
| Region | Singapore |
| Instance Type | Free |
| Instances | 1 (기본) |
| Root Directory | 비움 (저장소 루트 물리·트랙 파일 필요) |
| Build Command | `npm ci --prefix tools/online-o0 --ignore-scripts` |
| Start Command | `node tools/online-o0/server.mjs` |
| Health Check Path | `/healthz` |
| Auto-Deploy | Off |
| Disk / Database / 다른 서비스 | 추가하지 않음 |

| Environment Variable | 값 |
|---|---|
| `NODE_VERSION` | `24.24.0` (로컬 검증 버전) |
| `O0_BIND_HOST` | `0.0.0.0` |
| `O0_ACCESS_TOKEN` | 아래에서 만든 시험 전용 키 |
| `PORT` | 추가하지 않음. Render가 주입한다. |
| `O0_PUBLIC_ORIGIN` | 기본 도메인은 **행을 추가하지 않음**. Render Web Service의 `RENDER_EXTERNAL_URL`에서 읽는다. 명시 설정이 필요하면 정확한 `https://호스트`를 넣는다. |
| `O0_ALLOWED_ORIGINS` | 추가하지 않음. 두 기기 모두 서버 자체의 `/probe`에서 연다. |

[Node 버전](https://render.com/docs/node-version) · [기본 환경변수](https://render.com/docs/environment-variables) · [지역](https://render.com/docs/regions) · [포트/TLS](https://render.com/docs/web-services)

4. 시험 키는 24~128자의 무작위 영문·숫자·`_`·`-`다. Node가 있는 기기는 아래 명령을 사용한다. 설치가 불가하면 기기에 이미 있는 비밀번호 생성 기능으로 **무작위 영문·숫자 32자 이상**을 생성한다. Render Environment와 참가자 `/probe` 키 입력칸에만 넣는다. GitHub 파일·URL·복사 보고서·스크린샷·공개 채팅에는 넣지 않는다.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

5. 대시보드가 **Live**이면 서비스 기본 HTTPS 주소의 `/healthz`에서 `"status":"ok"`, `"mode":"external"`을 확인한다. 다음으로 `/probe`에서 키를 입력해 RTT 시험을 실행한다. **Live/healthz와 WSS 성공은 별개다.** 첫 요청이 기동 대기 페이지라면 1~2분 뒤 수동 재시험한다. 계속 실패하면 Node 버전, 환경변수, Deploy Logs와 정확한 주소부터 확인한다. HTTPS 검사를 해제하지 않는다. [WebSocket](https://render.com/docs/websocket) · [배포와 로그](https://render.com/docs/deploys)
6. 시험 후에는 **방장이 시험방 종료**를 누른다. Render도 멈추려면 대시보드 Projects에서 해당 서비스만 골라 **Suspend**를 누른다. 다시 쓸 때 Resume하고, 더 이상 필요 없으면 서비스 Settings 하단 **Delete Web Service**에서 이름을 확인 후 삭제한다. 서비스 정지/삭제/재기동 뒤 예전 방을 보관하지 않는다. [정지와 재개](https://render.com/changelog/suspend-and-resume-services-in-bulk-from-the-render-dashboard) · [서비스 관리](https://render.com/docs/render-dashboard)

**0원 조건(공식 문서 확인: 2026-12-21 KST).** Free 인스턴스는 워크스페이스 합산 월 750시간이다. 15분간 수신 트래픽이 없으면 절전되며 다음 요청에서 통상 약 1분이 걸린다. Hobby 포함량은 월 송신 **5 GB**, 표준 빌드 **500분**이다. 무카드 상태에서 송신량 소진 시 무료 서비스가 중단되고 빌드 분 소진 시 새 빌드가 막힌다. 카드가 연결된 워크스페이스에는 같은 과금 차단을 가정하면 안 된다. 운영자는 공급자 대시보드의 **워크스페이스 전체** 사용량을 확인하고 시험 간격에 반영한다. 예시 중단선은 송신 3.75 GB(75%)이며 **프로토타입에 공급자 월별 자동 차단기가 구현되어 있다는 뜻이 아니다**. 서버의 경기별 바이트 수에는 TLS·재전송 등 차이가 있으므로 실제 청구 계량으로 쓰지 않는다. [송신량/초과 처리](https://render.com/docs/outbound-bandwidth) · [빌드 분](https://render.com/docs/build-pipeline) · [절전·시간 한도](https://render.com/docs/free)

## 2. Oracle로 옮길 때: 서울 우선, 춘천은 조건부

**선행 조건:** 기존의 사용 가능한 무료 OCI 계정과 해당 **홈 리전**, 무료 잔여 용량·실제 할당 가능 여부, 사용자가 이미 제어하는 HTTPS 호스트가 있어야 한다. 신규 가입은 Oracle의 신원 확인용 신용/체크카드 및 일시 승인 보류가 필요하므로 이 프로젝트에서는 진행하지 않는다. 단기 Free Trial 크레딧이나 Pay As You Go 전환을 0원 운영 방법으로 계산하지 않는다. [가입 FAQ](https://www.oracle.com/cloud/free/faq/) · [한국 리전 코드](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm)

| 홈 리전 | 판단 기준 |
|---|---|
| 서울 `ap-seoul-1` | `VM.Standard.A1.Flex`의 무료 범위를 우선 확인. 현재 Always Free 기술 문서는 테넌시 합산 월 **1,500 OCPU시간·9,000 GB시간**(2 OCPU·12 GB 상당)을 안내한다. 옛 4 OCPU·24 GB 수치를 배포 전제로 삼지 않는다. 무료 대상 이미지·부트 볼륨·기존 점유분을 포함해 확인한다. |
| 춘천 `ap-chuncheon-1` | 같은 문서는 춘천을 A1 생성 가능 지역의 예외로 명시한다. **춘천에 무료 A1을 만들 수 있다고 가정하지 않는다.** 홈 리전 콘솔에서 `VM.Standard.E2.1.Micro` 등 실제 Always Free 적격 형태 및 용량이 확인될 때만 검토한다. E2.1.Micro는 1/8 OCPU(버스트 가능)·1 GB이므로 2인+AI 6대의 60Hz 유지 여부를 별도 실측한다. 무료 VM을 확보할 수 없으면 Render 시험 상태를 유지한다. |

무료 컴퓨트는 홈 리전에서만 생성하며, 여유 용량 부족으로 생성이 거절될 수 있다. 부트·블록 볼륨은 테넌시 합계 200 GB 범위다. 7일 기준 저사용 VM은 회수될 수 있고 무료 SLA도 없다. 공급자 자료·계정의 적격 표시·남은 한도가 다르면 더 큰 무료량을 가정하지 말고 중단한다. **서울/춘천 할당·성능은 직접 확인하지 않았다.** [Oracle Always Free 실제 형태·월 한도·춘천 예외·회수 조건](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

승인 후 이전 순서:

1. Render에서 신규 시험 접수를 멈추고 진행 중인 방을 끝낸다. O0 방·선택 영수증·복구 자격·계측은 프로세스 메모리에 있다. 프로세스가 교체되면 옛 방 코드로 재개할 수 없으며, 이는 참가자의 네트워크 단절 후 **동일 프로세스**에 복귀하는 경우와 다르다. 진행 중 방·시즌·경력 데이터를 이전했다고 표시하지 않는다.
2. 검수 커밋과 운영 Node 버전을 고정하고 VM 아키텍처(Arm64 또는 x86-64)에 맞는 실행 환경에서 같은 빌드·시작 명령을 사용한다. Node를 전용 일반 사용자로 구동하고 키는 운영자 전용 비밀 설정으로 주입한다. `PORT=8787`, `O0_BIND_HOST=127.0.0.1`로 둔다. OCI SDK나 제공자 전용 DB는 필요하지 않다.
3. 같은 VM의 HTTPS 역방향 프록시에서 운영자가 관리하는 인증서로 TLS를 종료한다. `/healthz`, `/probe` 및 앱이 제공하는 진단 리소스의 HTTP 요청과 `/`의 WebSocket Upgrade를 **동일한 루프백 업스트림**으로 보낸다. `Host`는 `O0_PUBLIC_ORIGIN`의 외부 호스트로 보존하고 WS Upgrade/Connection을 전달한다. 프록시는 클라이언트의 전달 헤더를 그대로 신뢰하지 않고 직접 종료한 TLS 연결에 `X-Forwarded-Proto: https`를 설정한다. 외부에는 WSS용 443만 게임 포트로 열고 Node 포트는 공개하지 않는다. 관리 접속은 운영자가 별도로 제한한다. 유료 도메인·로드밸런서·데이터베이스를 주문하지 않는다.
4. 새 주소에서 아래 체크리스트를 이행한다. 성공한 뒤 시험 참가자에게 새 `/probe` 주소와 변경된 접속 정보를 별도로 안내한다. 한국 실측이 나쁘면 새 시험을 닫고 Render 주소를 사용한다. 공급자 전환에 필요한 변경은 **엔드포인트·키·허용 출처·프록시·운영 설정**이며, 공식 게임·물리·정적 Pages 변경은 아니다. 비용 및 용량은 OCI 콘솔에서 별도로 확인한다.

## 3. iPad와 PC로 실제 두 기기 시험

1. 두 기기에서 같은 HTTPS 주소의 `/healthz` → `/probe` 순서로 열고 같은 시험 키를 각 화면에 입력한다. 로컬 `127.0.0.1`은 각자의 기기 자신을 가리킨다. 먼저 두 기기에서 각각 RTT 측정을 해 WSS가 열리는지 확인한다. 첫 기동 대기 시간은 연결 후 RTT와 따로 기록한다.
2. 한쪽은 **방 만들기**, 다른 쪽은 공유받은 **방 코드**로 **코드로 참가**한다. 방 코드는 참가용이다. 양쪽에서 **준비 완료**를 누르고 연결/준비 상태와 공통 서버 틱을 확인한다.
3. 시작 및 3·5·7랩에 두 기기에서 카드를 고른다. 선택 중 틱이 정지하고 지급 후 동시 재개하는지 본다. 선택이 없다면 20초 뒤 첫 카드가 선택된다. 두 인간 좌석도 시험용 AI가 대신 운전하며 실제 온라인 3D 조작은 없다. 카드는 효과가 아닌 O0 영수증이다.
4. 선택을 확정하기 직전·직후에 한쪽에서 **연결 끊기 시험**을 누른 뒤, **같은 좌석 재접속**을 15초 안에 누른다. 보유 카드, 리롤, 지급 건수를 비교한다. 브라우저가 서버와 다시 연결되는 것과 서버 프로세스가 재기동되어 방을 잃는 것은 다르다.
5. **시험 결과 복사**로 기기별 RTT, 서버 물리/스냅샷 Hz, JSON 송수신량, 단절 횟수를 확보한다. 방장이 **시험방 종료**를 누른 뒤 즉시 새 방을 만든다. 한 기기만 있다면 기존 8대 자동 계측으로 별도 확인할 수 있다.
6. 기기·네트워크·시간대·서버 리전을 적는다. RTT는 왕복시간이지 단방향 지연 또는 패킷 손실률이 아니다. 서버 Hz는 주행 활성 시간 기준이고, JSON 페이로드는 공급자 청구량과 다르다. 백그라운드 전환 후 단절 여부를 따로 적는다. WSS가 차단되어 있으면 그대로 미통과로 남기고 망 제한을 우회하지 않는다.

이 절차는 외부 O0 연결과 영수증 프로토콜 확인용이다. 실제 기기 간 연결, Render/Oracle의 60Hz, 3D FPS, 정식 1대1 차량 제어, 카드 효과 및 영속 시즌은 로컬 시험 결과로 보장되지 않는다.
