# 온라인 시험 서버 켜기: 아이패드로 따라 하기 (Cloudflare)

코딩을 몰라도 아이패드 Safari만으로 할 수 있게 적었습니다. 모두 **0원**입니다.

> **멈춰야 하는 순간:** 카드 번호, 결제 수단, 결제 주소, `Workers Paid`, `Upgrade` 화면이 나오면 아무것도 누르지 말고 멈춰 주세요. 이 시험에는 필요 없습니다.
>
> **화면 이름:** 아래 버튼 이름은 2026-12-24에 Cloudflare 공식 문서에서 확인한 것입니다. 실제 가입 화면을 직접 눌러 보지는 못했습니다. 이름이 조금 다르면 화면을 캡처해 물어봐 주세요.

## 준비: 접속 키 만들기

친구 둘만 들어오게 하는 비밀번호입니다. 영어 글자, 숫자, `-`, `_`만 써서 **24글자 이상**으로 직접 만들어 메모 앱에 적어 두세요.
다른 사이트에서 쓰는 비밀번호는 쓰지 마세요. 채팅, GitHub, 캡처 사진에 올리지 마세요.

## 1. 배포할 버전 정하기 (GitHub)

`main`에 병합해도 서버는 바뀌지 않습니다. **`cloudflare-release` 브랜치**에 넣은 버전만 서버에 올라갑니다.

1. 독립 검수가 끝나고 온라인 PR이 `main`에 병합됐는지 확인합니다.
2. GitHub에서 `Augment-gp` 저장소를 열고 `main`이라고 적힌 브랜치 버튼을 누릅니다.
3. 입력 칸에 `cloudflare-release`를 적고 **Create branch cloudflare-release from main**을 누릅니다.

## 2. Cloudflare 가입

1. `dash.cloudflare.com/sign-up`을 엽니다.
2. **Email**과 **Password**를 넣고 **Create Account**를 누릅니다.
3. 메일함에서 인증 메일을 눌러 확인합니다.
4. 요금제 선택이 나오면 **Free**를 고릅니다. 카드 요구가 나오면 멈춥니다.

## 3. GitHub 연결 (Augment-gp 하나만)

1. Cloudflare 화면에서 **Workers & Pages**를 엽니다.
2. **Create application** → **GitHub**을 누릅니다.
3. GitHub 화면에서 **Only select repositories**를 고르고 **Augment-gp 하나만** 고릅니다. **All repositories**는 고르지 않습니다.
4. Cloudflare로 돌아와 `Augment-gp`를 고릅니다.
5. 아래처럼 적습니다. 안 보이는 칸은 **Advanced settings** 안에 있을 수 있습니다.

| 화면 칸 | 넣을 값 |
|---|---|
| 이름(Project name) | `augment-gp-online` |
| Git branch (또는 Production branch) | `cloudflare-release` |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Root directory (또는 Path) | `tools/online-cloudflare` |

6. **Enable Preview Builds**가 보이면 **끕니다**.
7. **Save and Deploy**를 누릅니다. 몇 분 걸립니다.

브랜치 칸이 안 보여 `main`으로 시작됐다면 첫 배포는 일부러 실패합니다. 잘못된 버전이 올라가지 않게 막은 것입니다.
**Settings → Build → Branch control**에서 `cloudflare-release`로 바꾸고 **Enable Preview Builds**를 끈 뒤, 아래 '새 버전 올리기'를 한 번 해 주세요.

## 4. 접속 키 저장

키를 저장하기 전에는 서버가 아무도 받지 않습니다.

1. **Workers & Pages** → `augment-gp-online` → **Settings**를 엽니다.
2. **Variables and Secrets**에서 **Add**를 누릅니다. 위쪽 **Build** 안의 변수 칸이 아닙니다.
3. 종류를 **Secret**으로 바꿉니다. `Text`로 두면 키가 보이니 꼭 바꿔 주세요.
4. **Variable name**에 `ONLINE_ACCESS_KEY`, **Value**에 준비한 키를 넣습니다.
5. **Deploy**를 누릅니다.

## 5. 연결 시험 (30초)

1. `augment-gp-online` 화면에 있는 `augment-gp-online.….workers.dev` 주소를 엽니다.
2. **접속 키**를 넣고 **연결 시험 시작**을 누릅니다. 30초 동안 화면을 켜 두세요.
3. **결과 복사**를 눌러 보내 주세요. 결과에는 접속 키가 들어가지 않습니다.
4. 아이패드, 아이폰, 사지방 PC에서 각각 한 번씩 합니다.

사지방 PC에서 **막힘**이 나오면 그 네트워크에서는 하지 않습니다. 막힌 접속을 돌아가는 방법은 쓰지 마세요.

## 6. 주행 시험 (2명 + AI 6대, 1대1)

1. 두 기기에서 같은 주소를 열고 **온라인 주행 시험 열기**를 누릅니다.
2. 두 기기 모두 접속 키를 넣습니다.
3. 첫 기기에서 **8대 경기 방 만들기**(또는 **1대1 방 만들기**)를 누르고 **코드 복사**로 코드를 보냅니다. 둘째 기기의 **방 코드**에 넣고 **참가**를 누릅니다.
4. 둘 다 **주행 준비 완료**를 누릅니다. 8대 경기는 증강 없이 바로 신호가 켜지고, 1대1은 증강을 하나씩 고릅니다. 신호가 꺼지면 달립니다.
   - 8대 경기가 끝나면 두 화면의 순위표가 같은지 보고, 둘 다 **다시 경기**를 눌러 봅니다.
   - 튀는 느낌이 있었다면 **진단** 창의 결과를 복사해 보내 주세요. '충돌 때' 보정이 따로 나옵니다.
5. 확인할 것: 짧게 누른 조향이 먹는지, 상대 차가 끊겨 보이는지, 여러 손가락으로 눌러도 화면이 커지지 않는지.
6. 끊김 시험: 달리다가 다른 앱을 5초쯤 열었다 돌아옵니다. 그다음 Wi-Fi를 5초쯤 껐다 켭니다. 두 번 모두 버튼을 누르지 않아도 같은 차로 돌아와야 합니다. 15초를 넘기면 1대1은 경기가 끝나고, 8대 경기는 기권이 되어 AI가 끝까지 몹니다. 이미 완주했다면 기권이 아니고, 돌아와서 결과를 볼 수 있습니다.
   - 8대 경기에서 1분 동안 멈춘 채 아무것도 누르지 않으면 AI가 대신 운전합니다. 10초 전에 안내가 나오고, 다시 누르면 바로 돌려받습니다.
   - **연결 해제 (시험용)**은 위쪽 **진단** 창 안에 있습니다. 이 버튼으로 끊으면 자동으로 돌아오지 않고 **같은 차량으로 재접속**을 눌러야 합니다.
   - 대기실에서는 다른 앱에 2분까지 다녀올 수 있습니다. 다만 대기실은 만든 지 5분이 지나면 닫힙니다.

'서버가 다시 시작되어 경기가 종료됐어요'가 나오면 고장이 아닙니다. 그 경기는 이어서 할 수 없으니 새 방을 만들어 주세요.

> 통신 형식이 바뀐 버전을 올린 뒤 '화면과 서버의 버전이 달라'가 나오면 두 기기 모두 화면을 새로 고치세요.

## 새 버전 올리기

경기 중에 올리면 하던 경기가 끊깁니다. 아무도 안 할 때 하세요.

1. GitHub에서 **Pull requests** → **New pull request**를 누릅니다.
2. **base**는 `cloudflare-release`, **compare**는 `main`으로 고릅니다. 방향이 반대면 안 됩니다.
3. 검수가 끝난 버전인지 확인하고 PR을 만든 뒤 **Merge pull request**를 누릅니다.
4. Cloudflare의 **Deployments** → **View build history**에서 성공했는지 봅니다. 저장한 키는 그대로 남습니다.

문제가 생기면 **Deployments**에서 되돌릴 버전 오른쪽의 점 세 개 버튼 → **Rollback**을 누릅니다.

## 끄는 법

- **잠깐 끄기:** `augment-gp-online` → **Settings** → **Domains & Routes** → `workers.dev`의 **Disable**을 누르고 확인합니다. 새 버전을 올리면 다시 켜집니다.
- **자동 연결 끊기:** **Settings** → **Builds** → **Disconnect**. 그 뒤에는 무엇을 병합해도 서버가 바뀌지 않습니다.
- **키 바꾸기:** **Variables and Secrets**에서 `ONLINE_ACCESS_KEY` 값을 새로 저장합니다. 키가 알려졌다면 바로 바꿔 주세요.
- **완전히 없애기:** `augment-gp-online`의 **Settings** 맨 아래에서 Worker를 삭제합니다(이 버튼 이름은 문서에서 확인하지 못했습니다). 싱글플레이는 이 서버를 쓰지 않아 영향이 없습니다.

## 무료 사용량이 차면

하루 무료 양의 80%쯤에서 새 방만 막고 하던 경기는 끝까지 합니다. 매일 **오전 9시(한국 시간)**에 다시 채워집니다. 유료로 바꾸지 않습니다.
