# 온라인 시험 서버 (Cloudflare)

Cloudflare Workers Free + SQLite Durable Objects에서 도는 1대1·8대(2명 + AI 6대) 시험 서버입니다. 싱글플레이는 이 폴더를 부르지 않습니다.
켜는 법은 [docs/ONLINE-CLOUDFLARE-DEPLOY.md](../../docs/ONLINE-CLOUDFLARE-DEPLOY.md), 구조와 한도는 [docs/ONLINE-CLOUDFLARE.md](../../docs/ONLINE-CLOUDFLARE.md)를 봅니다.

| 파일 | 하는 일 |
|---|---|
| `src/worker.mjs` | 입장(HTTPS)과 방 연결을 받는 곳 |
| `src/room-object.mjs` | 방 하나 = Durable Object 하나. 반복, 재시작 감지, 정리 |
| `src/lobby-object.mjs`, `src/limits.mjs` | 방 목록, 동시 방 수와 하루 사용량 상한 |
| `../online-o0/room.mjs`, `room-host.mjs`, `entry.mjs`, `probe-host.mjs`, `config.mjs` | Node 서버와 함께 쓰는 규칙·메시지·입장·키 판정 |
| `scripts/build-assets.mjs` | 허용 목록에 있는 화면 파일만 `dist/`로 복사 |
| `scripts/deploy.mjs` | `cloudflare-release` 브랜치의 Cloudflare 빌드가 아니면 배포를 멈춤 |

접속 키 이름은 `ONLINE_ACCESS_KEY`이고 Cloudflare의 Secret에만 저장합니다.

## 로컬 검사 (개발용)

```sh
npm ci --prefix tools/online-o0
npm ci --prefix tools/online-cloudflare
cd tools/online-cloudflare
npm test                    # 기존 서버 검사를 workerd에서 실행, Node와 비교, 배포 묶음 검사
node test/browser.check.mjs # 브라우저 2개 (playwright 필요, 약 1분 30초)
node test/bench.mjs 0       # 2대 10랩 실제 시간 측정 (약 7분). 6을 넣으면 8대 경기
npx wrangler deploy --dry-run --outdir .bundle   # 올리지 않고 묶음만 만든다
```

miniflare는 4 계열을 씁니다(5는 설정 형식이 다릅니다). 로컬 결과는 실제 인터넷이나 실기기 결과가 아닙니다.
