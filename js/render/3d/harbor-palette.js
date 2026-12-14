// 3D-1 하버 링 재질 색 (한 곳에서 관리 — 색을 바꿀 때는 이 파일만 고친다).
// 아트 방향(사용자 확정): 해안 마리나 + 산업 항구 A+B 혼합형 로우폴리 서킷.
// 값은 Codex 시작 제안값이다 (제안). 최종 색은 Codex 시안 확정 뒤 바꾼다.
// 조명(harbor-scene.js LIGHT)은 위를 보는 면이 이 색 그대로 보이도록 맞춘다 → 검사(tests/harbor3d.check.mjs)가 화면 색과 비교한다.
export const PALETTE = Object.freeze({
  asphalt: '#434B60',   // Codex 제안
  grass: '#91A938',     // Codex 제안
  sea: '#009FC5',       // Codex 제안
  curbRed: '#ED4936',   // Codex 제안
  curbWhite: '#FFF5E5', // Codex 제안
  wall: '#B8C1CF',      // Codex 제안 (안전벽)
  sky: '#55B5FF',       // Codex 제안
  line: '#F2F2F2',      // 도로 경계선 (Claude 제안, Codex 팔레트에 없음)
  finish: '#F5F5F5',    // 결승선 체크무늬 흰 칸 (Codex 제안)
  finishBlack: '#171B24', // 결승선 체크무늬 검은 칸 (Codex 제안)
  boardFace: '#F5F5F5', // 제동 거리판 바탕 (Codex 제안)
  boardText: '#111820', // 제동 거리판 숫자·테두리 (Codex 제안)
});
