// 시드가 있는 난수 생성기 (PRD 8쪽 "같은 버전·시드·프레임별 입력으로 재현", "카드 추첨과 AI 난수는 분리").
// Math.random()을 쓰지 않는다. 같은 시드면 같은 수열이 나온다.
// 알고리즘: mulberry32 (32비트 상태, 작고 빠름) — 제안.

// 문자열을 32비트 정수로 (FNV-1a). 시드와 용도 이름을 섞어 갈래별 시드를 만든다.
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// 같은 경기 시드에서 용도별(예: 'ai', 'card')로 서로 다른 시드를 만든다.
// 한 갈래에서 난수를 몇 번 뽑아도 다른 갈래의 순서는 바뀌지 않는다.
export function streamSeed(seed, label) {
  return hashString(`${seed >>> 0}:${label}`);
}

export function createRng(seed) {
  return { state: seed >>> 0 };
}

// 0 이상 1 미만
export function nextFloat(rng) {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// 저장·복원용 (5단계에서 사용). 상태 하나만 복사하면 같은 수열이 이어진다.
export function rngState(rng) { return rng.state; }
export function restoreRng(state) { return { state: state >>> 0 }; }
