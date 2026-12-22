# AG07 차고 착석 드라이버

기준: 공식 main `67a2bac` (#147 포함). 기존 `ag07-helmet-mount.js`의 검은 타원형 어깨 메시와 헬멧만 있는 차고를 실제 실행해 확인했다. 경기·AI·충돌·물리·헬멧 디자인·리버리·카메라·저장 규칙은 건드리지 않는다.

## 모델과 결합

- Blender 4.3.2에서 차체 좌표에 맞춘 착석 자세로 몸통을 제작했다. 목 보호대, HANS, 어깨 벨트, 버클, 흰색 레이싱 슈트, 청록 포인트/검은 패널, 팔꿈치와 전완, 장갑과 공식 AG07 콕핏 핸들·장갑의 파생 메시를 포함한다. 차고에서는 실제 기존 헬멧을 같은 원점에 독립 결합한다. 로컬 단위 m, +Y 위, +Z 차량 전방, 기존 AG07 차량 마운트 방위 사용. 원본 슈트·안전장비·장갑·휠 편집 부위는 Blender에서 각각 구분되어 있다.
- `tools/garage-driver/ag07-driver.blend`: 편집 가능한 원본. `tools/garage-driver/build.py`: 모델/최적화 GLB 재생성 스크립트. `art/ag07/garage-driver.glb`: 차고에만 로딩하는 3개 정적 재질 배치, 정점 컬러로 패널 표현. 텍스처/스켈레톤/프레임별 애니메이션 없음. 운영 시 Blender나 추가 설치 필요 없음.
- `js/render/3d/ag07-garage-driver.js`: 기존 로컬 GLTFLoader로 GLB를 읽고 전용 geometry/material을 소유·해제한다. 차고 씬 `ag07-garage-scene.js`에서만 동적으로 불러온다. 헬멧 변경 시 몸통 재다운로드/재생성 없음. GLB 누락/손상은 기존 경량 마운트로 안전하게 돌아간다. 저장 키나 신규 장착 조건 없음. 경기 렌더러와 기존 콕핏 팔·장갑, T-Cam/후방, AI 외형 파일은 그대로다. PWA의 오프라인 목록에는 모델과 로더만 들어가며 원본 .blend와 작업 스크립트 제외.

## 검수 재현

```sh
blender -b -t 2 -P tools/garage-driver/build.py
blender -b -t 2 -P tools/garage-driver/verify-fit.py
npm run app:pack
npm run app:check
node --test tests/garage-driver-asset.test.mjs
AGP_DRIVER_ROOT=/path/to/67a2bac AGP_DRIVER_CAPTURES_ONLY=1 AGP_DRIVER_SHOTS=/tmp/driver-before AGP_CHROMIUM=/path/to/chromium node tests/garage-driver.check.mjs
AGP_DRIVER_SHOTS=/tmp/driver-after AGP_CHROMIUM=/path/to/chromium node tests/garage-driver.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/garage-driver-offline.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/ag07-garage-scene.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/garage-browser.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/helmet-showroom.check.mjs
AGP_CHROMIUM=/path/to/chromium node tests/garage-race.check.mjs
```

## 실제 검수 결과

[동일 확대 구도 비교](garage-driver-evidence/AG07-driver-before-after.jpg) / [정면·전방45°·측면·후방45°·상단·드라이버 확대·전체 차량](garage-driver-evidence/AG07-driver-7-views.jpg). 이미지들은 새로 그린 콘셉트 이미지가 아니라 동일한 Chromium 실제 차고에서 같은 카메라 좌표로 찍은 화면이다.

Blender source 및 최종 GLB를 실제 AG04 차체/팀0/헤일로 메시와 BVH로 비교: 몸통·어깨·팔꿈치·손·장비 관통 0. 양쪽 장갑/핸들 그립 접촉, 소매/팔과 몸통 연결을 확인했다. 헬멧 셸·바이저 관통 0, 의도한 고무 목 실링 접촉만 있다. 어깨 폭 0.482m, 헬멧 폭 0.268m(1.80배). 동일 스크립트를 별도 경로에서 재실행한 GLB SHA256이 원본과 동일했다. Blender 편집 부품 50개, 348,390B. GLB 281,104B, SHA256 `4d50581e889330490bd7b404e861bd4ff7efb6b0c927b8a16e34f7a527626713`.

| 1366×768 동일 전체 차량 프레임 | main 67a2bac | 개선 | 변화 |
| --- | ---: | ---: | ---: |
| 삼각형 | 33,384 | 42,779 | +9,395 (+28.1%) |
| 드로우콜 | 35 | 37 | +2 |
| Geometry | 32 | 34 | +2 |
| Texture | 14 | 14 | 0 |
| 상세 몸통 단독 삼각형 | 100 | 9,495 | +9,395 |
| 몸통 단독 드로우콜 | 1 | 3 | +2 |

개선 모델의 로더 계측 geometry backing buffer 277,902B(중복 backing array 제거), 재질 3·geometry 3·텍스처 0건. 브라우저 전체 GPU 메모리 바이트는 측정하지 못했다. PWA 336개/23,331,158B(기존 334개/23,046,960B, +284,198B), revision `cbed9865c6b59694`. 정규 경기 렌더 경로에 상세 모델·요청·draw를 추가하지 않았다.

- Node 전체 1110/1116. 실패 6개는 main의 기존 구조 단언과 동일([STATIC-ASSERTIONS-6](STATIC-ASSERTIONS-6.md)); 신규 3/3 자산·마운트·오프라인 목록 검사 통과. 앱 목록 최신성 통과.
- Chromium: 실제 차고 7구도 비교, 기존 씬 드래그/핀치/휠/6구도/도장 12종/컨텍스트 복구/3회 정리, UI 4 해상도(667×320/844×390/1194×834/1366×768), 헬멧 전시와 저장 장착, 실제 공식 3D 주행의 콕핏·T-Cam·AI 팀 리버리·체크포인트 외형 고정·자동 복구·WebGL 컨텍스트 복원. PWA 서버 종료 및 브라우저 완전 재시작 후 실제 새 모델 로딩 통과. 비교 시험장 667×320/1194×834 기존↔개선↔헬멧 전환 화면 오류 없음.
- Safari/WebKit·실제 iPad/iPhone/Edge GPU·장시간 FPS·전체 GPU 메모리 바이트는 미검증. 콕핏과 헤일로에 가려지는 팔 부분은 실제 원본 카메라/차량을 유지하기 위해 그대로 두었다. 정적 차고 포즈로만 이용하며 일반 경기의 기존 팔 애니메이션과 구별한다.

- 초기화(씬 loadMs) 로컬 측정: 기존 509.4/129.4/104.8/125.1ms, 최종 1,980.3/422.5/198.0/171.1/159.3ms(정상 모델), 153.8ms(강제 404 폴백). 여러 테스트가 동시에 SwiftShader를 사용한 단일 세션 관측이며 실기기 성능 회귀를 단정할 수 없다. 기존 첫 draw 관측 1,646ms, 개선 5,301ms(동시 소프트웨어 테스트 부하 포함). 최초 모델의 로딩 비용 자체는 추가된 만큼 증가할 수 있으므로 실기기에서 반드시 검수한다.
- 최종 12종 실제 커리어 장착 및 기본 복귀(13회) 모두 동일 카메라/몸통 draw/geometry/texture 유지, 모델 중복 요청 없음. 3회 진입·종료 모두 scenes/listeners/loops/observers 0. GLB 강제 404에서도 기존 헬멧/장착 UI 유지. [측정 원자료 기존](garage-driver-evidence/before-metrics.json), [최종](garage-driver-evidence/after-metrics.json).
- 실제 차고에서 경기로 전환 후 하버 링 콕핏·T-Cam·후방 미러(렌더 프레임 2) 확인, 새 몸통 GLB 네트워크 요청 0. 짝지은 3회 재진입의 씬 초기화 중앙값은 125.1→171.1ms(+46.0ms); 첫 draw 관측 중앙값 861→992ms. 실기기 검수에서 최초 로딩/지속 FPS도 확인해야 한다.
