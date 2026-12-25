# O0 후속 검수: 선택 복원·연결·계측

> **사용 안 함 (사용자 결정, 2026-12-24):** 온라인 서버는 Cloudflare로 확정했다([구조와 한도](ONLINE-CLOUDFLARE.md) · [켜는 법](ONLINE-CLOUDFLARE-DEPLOY.md)). 아래 Render·Oracle 내용은 측정 기록과 설치 자료로만 남긴다. 새로 가입하거나 배포하지 않는다.

**2026-12-21**. 베이스는 열린 #137의 `ef1d280`, 작업 시작 당시 공식 main `e19a727`. #137은 O0 게임/프로토콜 기준이며 이번 변경만 분리해 검수한다. 공식 Pages나 싱글플레이 파일에 온라인 진입점/주소/동작을 추가하지 않았다. 외부 배포·클라우드 가입·카드 등록 없음.

## 직접 실행

| 검사 | 결과 |
|---|---|
| 실제 루프백 통신 회귀 + 재접속 | 6/6. 리롤 후 확정→연결 단절→상대 확정→재접속 및 반복 재접속, 선택 중 잠금·리롤·마감 복원, 3랩 제한시간과 동시에 복귀 및 3초 후 재개를 검사. 확정 카드/선택 차수/리롤이 일치하고, 같은 명령 재전송·재접속 조회로 지급이 추가되지 않음. |
| 계측 유닛 + 전송 통합 | 9/9. 정지·카운트다운을 분모에서 제외, 지연은 감추지 않음, 멈춤·복귀·바이트·단절 기록 검증. 실제 루프백에서 HTTP 상태와 가입 소켓의 계측 확인. 로컬에 띄운 신뢰된 TLS 프록시를 통해 **실제 WSS** 접속 및 운영자 키·호스트·출처 검증. 공개 인터넷 또는 공급자에서의 WSS가 아님. |
| Chromium 158 | 기존 독립 창 2개와 신규 667×320 진단 화면. HTTP 상태 정상/503 표기를 WS 성공과 구분, RTT 12/12, 수동 재연결, 새 8대 계측 방을 확인. 한 표본의 앱 RTT 평균 6.8ms, 중앙 3.4ms, p95/최대 30.4ms, 연속 RTT 차이 평균 6.2ms. |
| 기존 규칙 회귀 | 정적 싱글 검사 6/6. 두 소켓의 실제 하버 링 규칙으로 2대·8대 각각 10랩, 공통 네 단계, 결과는 소켓당 한 번, 8대 39점. 완주 검사의 인간 좌석 운전은 기존 AI가 대행했고 시간은 가속했다. |
| 실시간 8대 계측 | 두 자동 입력과 AI 6대, 실제 루프백. 새 텔레메트리의 최근 약 4.95초는 **59.44틱/초, 19.81스냅샷/초**. 방의 관측 누계 12.50초에서 참가자 방향 JSON **240B 수신 / 447,156B 송신**. 한쪽 연결 종료가 1건으로 기록됐다. |

[실제 텔레메트리 원자료](evidence/online-o0-followup-telemetry.json) · [10랩 재실행 원자료](evidence/online-o0-followup-tenlap.json). 바이트는 참가자별 수신/전송을 합친 방 전체 **JSON 본문**이며 프레임·TLS/TCP·재전송과 승인 및 계측 메시지를 제외한다. 실제 과금 계량이나 고정 대역폭 약속이 아니다. RTT는 해당 화면의 앱 ping/pong이며 전용 회선·단방향 전송·실기기 통계가 아니다.

## 다시 실행

Node 24와 `openssl`이 있는 개발 컴퓨터:

```sh
npm ci --prefix tools/online-o0 --ignore-scripts
node --test tools/online-o0/*.test.mjs tests/static.test.mjs
node tools/online-o0/lifecycle.mjs
node tools/online-o0/live-metrics.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/browser.check.mjs
AGP_CHROMIUM=/path/to/chromium node tools/online-o0/probe-ui.check.mjs
PORT=8787 node tools/online-o0/server.mjs
```

같은 PC의 `http://127.0.0.1:8787/probe`에서 진단 화면 확인. 서버가 전혀 없는 기기에서는 O0 경기를 할 수 없다. 승인 후 실제 기기 시험은 [Render Free 싱가포르 배포와 OCI 이전 운영서](ONLINE-DEPLOYMENT.md)를 따른다.

## 남은 경계

- Render의 절전/콜드스타트/WSS, Oracle 서울·춘천의 계정 적격성·실제 용량·지속 틱, 한국망 RTT, iPad Safari/사지방 PC 연결, 기기 FPS는 미검증이다. 0원은 무카드 무료 구성과 운영 한도 확인이 필요하며 프로토타입의 계측은 공급자 청구 차단기가 아니다.
- 승인 뒤 **Render 싱가포르에서 외부 O0 정상 연결 한 번**이 다음 단계다. 그 다음 O1 하버 링 1대1 직접 조작/동기화 시험, 이후 O2 공통 지급 카드 실효과, O3 영속 저장과 친구 시즌이다. O0 재접속은 같은 서버 프로세스 내부만 복원하며 공급자 이전·서버 종료 후 기존 방은 재개하지 않는다.
