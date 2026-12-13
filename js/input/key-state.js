// 키보드 상태. 같은 조작에 키가 두 개 있으면(A와 ←) 둘 다 뗄 때까지 눌린 것으로 본다.
export const KEYMAP = Object.freeze({
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
});

export function createKeyState() {
  const down = new Set(); // KeyboardEvent.code

  return {
    keyDown(code) {
      if (!(code in KEYMAP)) return false;
      down.add(code);
      return true;
    },
    keyUp(code) {
      return down.delete(code);
    },
    clearAll() {
      down.clear();
    },
    pressed() {
      const set = new Set();
      for (const code of down) set.add(KEYMAP[code]);
      return set;
    },
  };
}
