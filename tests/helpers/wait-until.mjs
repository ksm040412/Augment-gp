// 비동기 조건을 기다린다. Playwright waitForFunction 은 async 함수가 돌려준 Promise 를 참으로 보고 바로 통과하므로,
// 조건을 page.evaluate 로 끝까지 계산해 참이 될 때까지 되풀이해 확인한다.
const NAVIGATED = /Execution context was destroyed|Cannot find context|navigat/i;
export async function waitUntil(page, condition, arg, { timeout = 30000, polling = 100 } = {}) {
  const end = Date.now() + timeout;
  for (let last; ;) {
    try { last = await page.evaluate(condition, arg); if (last) return last; }
    catch (e) { if (!NAVIGATED.test(e.message)) throw e; last = e.message.split('\n')[0]; } // 화면이 넘어가는 중이면 새 화면에서 다시 확인
    if (Date.now() >= end) throw new Error(`${timeout}ms 안에 조건이 참이 되지 않음 (마지막 값: ${JSON.stringify(last)}): ${String(condition).replace(/\s+/g, ' ').slice(0, 160)}`);
    await new Promise((ok) => setTimeout(ok, polling));
  }
}
