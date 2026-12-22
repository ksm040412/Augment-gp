// 검사 전용: 서킷 트레이닝 메뉴(ag07.html)에서 카드를 하나씩 실제로 고르며 출발 주소를 읽는다.
export async function menuReady(page) { await page.locator('#ag07-course-grid[aria-busy=false] .course').last().waitFor({ timeout: 60000 }); }
export async function pick(page, id) { await page.locator('.course input[value=' + id + ']').check(); return page.locator('#ag07-go').getAttribute('href'); }
export async function readCircuits(page) {
  await menuReady(page);
  const rows = await page.locator('.course').evaluateAll((all) => all.map((c) => ({ id: c.dataset.course, name: c.querySelector('.name').textContent,
    availability: c.querySelector('.availability').textContent, shape: c.querySelector('path.track').getAttribute('d') })));
  const first = await page.locator('.course input:checked').getAttribute('value');
  for (const r of rows) r.href = await pick(page, r.id);
  await pick(page, first);
  return rows;
}
