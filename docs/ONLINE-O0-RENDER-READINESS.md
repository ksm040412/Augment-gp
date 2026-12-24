# O0 최종 보완: 두 기기 진단과 Render 시험 준비

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Render 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

기준 main `18b3e11`은 #137 병합본이다. #138은 닫히고 병합됐지만 대상이 `codex/online-o0`였고 main에 들어가지 않았다. 검수된 #138의 `d1d3132` 변경을 한 커밋으로 가져왔으며 그 직후 트리 `13680b49…`가 #138과 같다. 이후 변경은 진단 및 배포 문서에 한정된다. [사용자용 배포 순서](ONLINE-DEPLOYMENT.md).

## 변경 경계

- 방 생성 시 명시한 O0 진단방에서만 방장이 현재 `runId`로 `endDiagnostic`을 보낼 수 있다. 서버가 방 조회 및 계측을 끊고 양쪽에 종료 확인을 보낸다. 새 방의 틱·선택·계측은 새 상태에서 시작한다. 소켓 닫기나 예상치 못한 단절은 종료 명령이 아니며 기존 15초 복귀 유예가 유지된다. 외부 서버의 기존 동시 활성 방 1개 제한도 유지한다.
- 두 기기는 `/probe`를 독립적으로 열고 초대 코드로 참가한다. 두 좌석 준비·권위 틱·공통 선택·동일 좌석 복귀를 표시하며 두 좌석 역시 진단 중에는 표준 AI가 운전한다. 상대 후보/확정 전 카드/좌석 자격은 공유하지 않는다. 기기별 앱 RTT 통계와 JSON 계측은 복사 가능하고 접속 키·방 코드·좌석 자격은 보고서에 넣지 않는다.
- Node 24.24.0. Render Web Service에서 외부 바인딩을 명시할 때만 할당된 `RENDER_EXTERNAL_URL`을 기본 공개 주소로 사용할 수 있다. 명시한 `O0_PUBLIC_ORIGIN`이 언제나 우선한다. 로컬은 루프백; 호스팅은 접속 키와 검증된 TLS 프록시가 필요하다. OCI에서는 일반 환경변수만 사용한다. GitHub Pages, 싱글플레이, 경기 물리/AI 파라미터, 증강 효과, 시즌·커리어 저장은 변경하지 않았다.

## 실행 증거 (로컬)

| 범위 | 실행 결과 |
|---|---|
| O0 Node 통합 및 정적 구조 | **27/27**, 실제 루프백 TLS 경유 WSS 및 접속 정책, 진단방 즉시 재생성·상태 격리, 일반방 재접속 유예, 잠금 직후 재접속·중복 방지 |
| O0 기존 전체 경기 | 2대 및 8대 각 10랩·선택 4회, 8대 39점·양쪽 결과 각 1회. [원자료](evidence/online-o0-render-tenlap.json) |
| O0 진단 8대 전체 경기 | 하버 링 시드 73, 권위 틱 0/5317/9930/14543에서 선택, 3랩 확정 후 동일 좌석 재접속. 8대×10랩·영수증 32개·39점·결과 1회·정상 종료. 고정 스텝을 가속 실행한 결과이며 실시간 Hz 증거는 아니다. [원자료](evidence/online-o0-render-diagnostic-tenlap.json) |
| 8대 진단 실시간 구간 | 목표 60/20 Hz. 최근 4.987초에 298틱·99스냅샷 = **59.75 Hz / 19.85 Hz**. 누적 12.219초는 59.83/19.89 Hz, 앱 JSON 서버 수신 122B·송신 436,310B. 이후 게스트 단절 1회 확인. [원자료](evidence/online-o0-render-local-telemetry.json) |
| Chromium 158 O0 | 기존 /probe/독립 컨텍스트 스모크, 즉시 재측정과 중단 회귀, 신규 독립 프로세스 2개(667×320 터치/1194×834) 통과. 리롤 4→3, 선택 잠금 후 접속 종료, 상대 확정 뒤 동일 카드·리롤·영수증 1개 복원. 틱 6의 8대 스냅샷 동일, 기기별 RTT 보고, 키 없는 복사, 방 초기화 확인. |
| 싱글플레이 Chromium | **38/38**, 정적 하위 경로, 외부 요청·콘솔 오류 0, 멀티터치·키보드·회전·탭 이탈 후 입력 해제 |
| 싱글플레이 Node 전체 | **1042/1048**. 기존 소스 구조 단언 6개는 수정 전 main에서 정확히 같은 6건 실패 재현. O0 범위 밖이라 손대지 않았다. |

기존 main에서 재현한 실패: `stage2-2c.test.mjs:210`, `stage2-3a.test.mjs:806`, `stage3d-0.test.mjs:91,102`, `stage3d-2b.test.mjs:139`, `tap-latch.test.mjs:102`.

### 로컬 검수 명령

```sh
npm ci --prefix tools/online-o0 --ignore-scripts
node --test tools/online-o0/*.test.mjs tests/static.test.mjs
node tools/online-o0/lifecycle.mjs
node tools/online-o0/diagnostic-lifecycle.check.mjs
node tools/online-o0/live-metrics.mjs --diagnostic
AGP_CHROMIUM=/path/to/chrome-headless-shell node tools/online-o0/browser.check.mjs
AGP_CHROMIUM=/path/to/chrome-headless-shell node tools/online-o0/probe-ui.check.mjs
AGP_CHROMIUM=/path/to/chrome-headless-shell node tools/online-o0/pair-ui.check.mjs
node tests/browser.check.mjs
npm test
```

브라우저 검사는 개발 환경에서 Playwright 모듈을 해석할 수 있어야 한다. 사용자 기기 및 공식 게임에는 설치가 필요 없다.

**남은 검수:** 승인 후 Render 무료 서비스에서 실제 TLS/WSS·프록시 헤더·콜드스타트와 iPhone/iPad Safari 및 PC 간 외부 연결, 장시간 60/20 유지, 무료 한도 계량을 확인한다. 서버 재기동시 기존 인메모리 시험방은 사라진다. 정식 온라인 3D 조작·예측, 실효과 카드, 친구 시즌은 이번 범위가 아니다. 가입·카드 등록·외부 배포·공식 병합은 실행하지 않았다.
