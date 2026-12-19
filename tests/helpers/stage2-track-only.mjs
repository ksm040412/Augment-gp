// Legacy Stage 2 comparisons intentionally exercise an unmodified no-card race.
// Patch only this Playwright page's response. There is no route/flag in the game.
import assert from 'node:assert/strict';

export function stage2TrackOnly(source) {
  const marker = 'selectAugments: !AG07_PRACTICE,';
  assert.equal(source.split(marker).length, 2, 'official 3D selector marker must occur exactly once');
  const opponents = 'selectOpponentAugments: !!ag07Presentation && !AG07_PRACTICE,';
  assert.equal(source.split(opponents).length, 2, 'official AI selector marker must occur exactly once');
  return source.replace(marker, 'selectAugments: false,').replace(opponents,'selectOpponentAugments: false,');
}

export function installStage2TrackOnly(page) {
  return page.route('**/js/ui/view3d.js', async route => {
    const response = await route.fetch();
    await route.fulfill({response,body:stage2TrackOnly(await response.text())});
  });
}
