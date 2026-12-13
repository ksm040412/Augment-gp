// 조작 이름 목록. 키보드와 터치가 모두 이 이름으로 바뀐 뒤 같은 방식으로 합쳐진다.
export const CONTROLS = Object.freeze(['left', 'right', 'throttle', 'brake']);

export function isControl(name) {
  return CONTROLS.includes(name);
}
