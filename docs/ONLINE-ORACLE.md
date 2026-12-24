# Oracle 서울 무료 VM 준비: Render를 바꾸지 않고 같은 서버로 시험하기

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Oracle 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

**2026-12-22 KST 확인. 아직 Oracle 배포·가입·키 등록·DNS/인증서 발급·실기기 시험을 하지 않았다.** 설치 자료는 [tools/deploy/oci](../tools/deploy/oci)에 있다. Ubuntu 24.04, Node 24, Caddy, systemd를 사용하는 **시험 전용 새 VM** 기준이다. 기존 서비스를 운영 중인 VM에 그대로 적용하지 않는다.

## 0. 계정과 비용부터 확인

- Oracle의 [신규 가입 절차](https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm)는 일반적으로 카드 본인 확인을 요구한다. **카드 등록 금지 조건에서는 신규 가입을 권하지 않는다.** 이미 사용 가능한 무료 테넌시가 없거나 지급 방법을 요구하면 여기서 중단한다. 기존 Render를 삭제할 필요가 없다.
- 콘솔에서 홈 리전이 **South Korea Central (Seoul), `ap-seoul-1`**인지 확인. [홈 리전/지역 코드](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm). 홈 리전이 아닌 곳의 유료 자원, 시험 크레딧 차감 대상, Pay As You Go 업그레이드는 제외한다.
- 현재 [Always Free 기술 문서](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)는 A1 테넌시 합산 월 **1,500 OCPU시간·9,000 GB시간** 및 부트/블록 볼륨 합산 **200 GB**, 월 아웃바운드 **10 TB**를 안내한다. 옛 4 OCPU·24 GB 안내를 그대로 사용하지 않는다. 다른 사용량이 없다면 `VM.Standard.A1.Flex` **1 OCPU, RAM 6 GB, 기본 50 GB 부트 볼륨 1개**부터 검토한다(31일 상시 744 OCPU시간·4,464 GB시간). Always Free 표시·남은 용량·최종 예상 요금 0을 모두 확인한다. 무료 SLA 없음, 용량 부족·저사용 인스턴스 회수 가능. 부하 생성으로 회수를 피하지 않는다. 비용 알림은 강제 과금 차단기가 아니다.
- 운영자가 VM을 직접 확보한다. 무료 Ubuntu ARM64 플랫폼 이미지, SSH 키 인증, 공인 IPv4가 있는 퍼블릭 서브넷을 사용한다. 로드밸런서·추가 볼륨·DB·유료 DNS를 만들지 않는다. 콘솔의 IP/트래픽 비용까지 0원인지 확인할 수 없으면 생성하지 않는다. **서울 30ms 이하는 목표이지 보장치가 아니다.**

## 1. 공개 주소와 방화벽 (운영자 승인 후)

1. 이미 소유한 도메인의 A 레코드가 있으면 새 서브도메인을 VM 공인 IP로 연결한다. 없으면 [Duck DNS](https://www.duckdns.org/about.jsp)의 무료 서브도메인을 운영자가 직접 선택해 IPv4를 입력할 수 있다. 별도의 무료 서비스·로그인을 원하지 않으면 가입하지 않는다. VM의 `oraclevcn.com` 내부 이름은 인터넷 공개 주소가 아니다. 공인 IP 변경 시 DNS를 수정한다. 사용하지 않는 잘못된 AAAA 레코드를 게시하지 않는다.
2. 다른 방법: 도메인 없이 공인 IP로도 [Let's Encrypt IP 인증서](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)를 발급할 수 있지만 Certbot 5.4+ 및 160시간 인증서 자동 갱신·프록시 재적용이 필요하다. **아래 설치기는 DNS 이름만 지원**한다. 숫자 IP, 자체 서명 인증서, TLS 경고 무시는 대체 절차가 아니다.
3. OCI 네트워크 보안 그룹/보안 목록: TCP **443** 경기, **80** HTTP 리다이렉트/인증서 발급만 공개한다. TCP **22**는 관리자 공인 IP/CIDR만 허용하고 **8787은 외부에서 열지 않는다**. 운영자 SSH 세션을 열어 두고 두 번째 세션으로 접속을 확인한다. Ubuntu 게스트의 기존 허용/거부 순서를 확인해 80·443 INPUT만 추가한다. **OCI Ubuntu 이미지에서 UFW를 켜거나 기존 iptables 규칙을 초기화하지 않는다.** iSCSI 부트 경로가 끊길 수 있다. [Oracle 지침](https://docs.oracle.com/en-us/iaas/Content/Compute/References/bestpracticescompute.htm). 스크립트는 방화벽이나 VCN을 수정하지 않는다.

## 2. Ubuntu에 준비: 검수 SHA 고정

아래 명령은 모두 **사용자가 승인 후 VM 안에서만** 실행할 예시다. 기기의 브라우저에 설치하는 것은 없다. Node, npm, Git, curl, OpenSSL, Caddy가 필요하다. `HOST`는 반드시 본인 공개 도메인으로, `SHA`는 검수한 **40자 커밋 전체**로 바꾼다. 신규 기여 브랜치라면 정확한 PR head를 먼저 확인한다.

```bash
HOST='내가-받은-실제-영문-호스트명'
SHA='독립검수가-끝난-40자리-커밋'
sudo apt-get update
sudo apt-get install --no-install-recommends git ca-certificates curl openssl xz-utils caddy
uname -m       # 서울 A1: aarch64
```

Node는 기존 Render와 같은 검증 버전으로 비교한다. 설치 예는 **새 경로에만** 적용하고 SHA 파일은 공식 HTTPS 릴리스에서 받는다. 운영자 정책상 서명 검증이 필요하면 [Node 공식 배포 가이드](https://nodejs.org/en/download)에 따라 서명된 체크섬도 검증한다. 다른 아키텍처에 ARM 바이너리를 복사하지 않는다.

```bash
# 일반 사용자 쉘에서 실행. 중간 검증 실패하면 블록 전체 중단.
(
  set -eu
  case "$(uname -m)" in aarch64) arch=arm64;; x86_64) arch=x64;; *) exit 1;; esac
  v=v24.24.0
  d=$(mktemp -d); cd "$d"
  name=node-$v-linux-$arch.tar.xz
  curl -fSLO "https://nodejs.org/dist/$v/$name"
  curl -fSLO "https://nodejs.org/dist/$v/SHASUMS256.txt"
  awk -v n="$name" '$2==n {print; found=1} END {if (!found) exit 1}' SHASUMS256.txt > only-this-file
  sha256sum -c only-this-file
  sudo mkdir /opt/augment-node          # 이미 있으면 덮어쓰지 않고 중단
  sudo tar --no-same-owner --strip-components=1 -xJf "$name" -C /opt/augment-node
)
export PATH=/opt/augment-node/bin:$PATH
node -p 'process.version + " / " + process.arch'
git clone https://github.com/ksm040412/Augment-gp.git augment-gp-source
cd augment-gp-source
git show --no-patch --oneline "$SHA"
git switch --detach "$SHA"
```

## 3. 자료 검토 → 준비 → 활성화

`prepare.sh`는 일반 사용자로만 실행한다. 정확한 Git 트리를 새 디렉터리에 풀고 lockfile로 JS 의존성을 설치한 뒤 로컬 전송 회귀 검사를 통과해야 릴리스 표식을 쓴다. **실행 중인 서버에는 접근하지 않는다.** 서비스 설정은 root 소유이며 앱은 쓰기 권한 없는 systemd 임시 사용자로 동작한다. 실서버 변경 스크립트에는 명시적인 동작 인자가 필요하다.

```bash
D=tools/deploy/oci
STAGE="$HOME/agp-stage-$SHA"
less "$D/install.sh"                 # q로 닫기
less "$D/release.sh"
bash "$D/prepare.sh" "$SHA" "$STAGE"
sudo bash "$D/install.sh" --apply "$HOST"
sudo bash "$D/release.sh" --publish "$SHA" "$STAGE"
sudo systemctl enable augment-gp
```

`install.sh`는 **처음 한 번만** 실행한다. 기존 앱 설정을 덮어쓰지 않는다. Node는 `127.0.0.1:8787`에만 바인드하고, 관리자만 읽을 수 있는 `/etc/augment-gp/server.env`(0600)에 미리보기용 새 접속 키를 생성한다. Git·URL·스크린샷·공개 채팅에 넣지 않는다. 운영자는 개인 세션에서만 `sudoedit /etc/augment-gp/server.env`로 값을 확인한다. `O1_ENABLED=1`은 온라인 시험 화면만 연다. 기본 허용 출처는 자기 도메인 하나다. 다른 클라이언트를 비교에 쓸 때만 양쪽 운영자가 고른 **정확한 HTTPS 원점**을 각 서버의 `O0_ALLOWED_ORIGINS`에서 허용해야 한다. GitHub Pages 도메인을 허용하면 해당 호스트의 모든 경로에 영향을 준다. **기존 Render 설정 변경을 승인한 것이 아니다.**

## 4. Caddy HTTPS/WSS 및 연결 시험

설치기는 `/etc/caddy/augment-gp.caddy` 예시를 만들 뿐, 공개 프록시를 변경하거나 인증서를 발급하지 않는다. DNS와 방화벽이 준비되고 공개 전환을 승인한 뒤 [Caddy 자동 HTTPS](https://caddyserver.com/docs/automatic-https)·[WebSocket 프록시](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)에 따라 적용한다. 전용 새 VM용이다. 기존 Caddy 구성이 있으면 통째로 교체하지 않는다.

```bash
sudoedit /etc/caddy/Caddyfile
# 파일 최상위에 다음 한 줄을 한 번만 추가. 전용 새 VM의 기본 :80 환영 페이지는 검토 후 제거.
# import /etc/caddy/augment-gp.caddy
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
bash tools/deploy/oci/status.sh "$HOST"
```

`https://호스트/healthz`는 프로세스 상태일 뿐 WSS 또는 FPS 합격이 아니다. 같은 클라이언트에서 설정한 서버 주소를 `wss://호스트/`로 바꾸고 그 서버의 접속 키를 수동 입력한다. 두 기기의 `/probe`에서 방 만들기·참가·연결 복구를 확인한 후 `/online-o1.html`로 2인 실제 조작을 시험한다. 방 코드는 운영자 키나 좌석 복구 토큰과 다르다. 인증서/망 차단이 발생하면 우회하지 않고 실패로 기록한다. GPU 렌더 FPS, RTT, 서버 물리 Hz를 구분한다.

## 5. 로그, 상태, 업데이트와 복구

- Node 로그는 systemd의 **앱 전용 저널**에만 기록한다. 한도 64 MB(휘발 16 MB), 보관 7일. `sudo journalctl --namespace=augment-gp -u augment-gp -n 50 --no-pager`로 조회한다. Caddy의 접근 로그를 따로 켜거나 키·참가 메시지 본문을 기록하지 않는다. `status.sh` 의 CPUUsageNSec은 프로세스의 누적 CPU 시간, MemoryCurrent는 cgroup 현재 메모리이지 경기당 피크가 아니다. 로그인 권한에 따라 journal 조회에만 sudo가 필요하다.
- `Restart=on-failure`, 3초 휴지, 60초당 5회 제한. 동일 프로세스의 네트워크 복귀와 서버 재기동은 다르다. 현재 온라인 방은 **메모리에만** 존재하므로 어떤 업데이트·재시작·롤백에서도 진행 중 방은 복구되지 않는다. 먼저 시험자들이 방을 끝낸 뒤 전환한다.
- 업데이트: 검수된 새 SHA와 이전 SHA를 기록하고 `git fetch origin` 후 `SHA=...` 지정 → `bash tools/deploy/oci/prepare.sh "$SHA" "$HOME/agp-stage-$SHA"` → `sudo bash tools/deploy/oci/release.sh --publish "$SHA" "$HOME/agp-stage-$SHA"`. 운영 스크립트·Node·env 변경은 별도 검토하며 재설치를 자동 실행하지 않는다. 릴리스 스크립트는 파일 잠금과 심볼릭 링크의 원자 교체를 사용한다. 루프백 health 실패 시 기존 릴리스가 있으면 복구 재시작하고, 처음이면 중지한다. 헬스 통과 후에도 실제 WSS/기기 검사는 필수다.
- 수동 복구: `sudo bash tools/deploy/oci/release.sh --rollback 이전40자SHA` 후 `bash tools/deploy/oci/status.sh "$HOST"`. 라운드·룸은 복구되지 않는다. 업데이트마다 이전 검수 릴리스를 한 개 이상 보관하되 디스크가 차기 전에 용량을 점검한다. 자동 정리·기존 키 회전은 하지 않는다.
- 서울 서버를 쓰지 않을 때는 `sudo systemctl disable --now augment-gp`로 게임만 중지하고 클라이언트의 시험 주소를 Render로 되돌린다. VM, DNS, 볼륨, IP 해제는 영향·비용을 별도 검토할 일이며 이 도구가 변경하지 않는다.

## 로컬 재검증

```bash
npm ci --prefix tools/online-o0 --ignore-scripts
node tools/deploy/oci/smoke.mjs
node --test tools/online-o0/transport.test.mjs
for f in tools/deploy/oci/*.sh; do bash -n "$f"; done
# 선택: 두 번째 프로세스의 Node 실행 파일 또는 로컬 에뮬레이션 래퍼 지정
# node tools/deploy/oci/smoke.mjs /path/to/arm64-node-wrapper
```

운영자용 코드는 기존 순수 JS `ws`와 게임 물리를 재사용한다. 의존성에는 네이티브 모듈을 요구하지 않는다. [Node 24 공식 Linux ARM64 바이너리](https://nodejs.org/en/download/archive/v24.24.0)를 사용한다. 로컬 검증과 실제 OCI 하드웨어·인터넷 측정 결과는 구분한다.

**직접 실행한 검사:** Node 24.24.0 Linux x64와 QEMU 10.0.13 위의 **공식 Linux ARM64 Node 24.24.0 바이너리**에서 각각 같은 소스의 `/healthz`(external), `/probe`, `/online-o1.html`, 루프백 WebSocket Upgrade·인증·ping/pong이 통과했다. ARM 사용자 모드 에뮬레이션은 ARM 네이티브 JS 모듈 로딩·실행 호환성을 확인할 뿐 A1 성능 측정이 아니다. `prepare.sh`로 기준 SHA의 전체 트리를 준비했고 그 안에서 기존 TLS/WSS·운영 설정 회귀 3/3 통과. 셸 4개 구문 검사, 잘못된 적용 인자 거부, Caddy 2.6.2의 설정 변환(루프백 업스트림과 HTTPS 전달 헤더), 실제 Node 경로만 바꾼 단위 파일의 systemd-analyze 정적 검증도 확인했다. 실제 VM의 부팅·systemd 자동 복구·방화벽·DNS·공개 인증서 발급/갱신·서울 RTT는 미검증이다.
