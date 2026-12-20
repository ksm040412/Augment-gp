// Legacy Stage 2 comparisons intentionally exercise an unmodified no-card race.
// Patch only this Playwright page's response. There is no route/flag in the game.
import assert from 'node:assert/strict';

export function stage2TrackOnly(source) {
  const marker = 'selectAugments: !ag07Practice,';
  assert.equal(source.split(marker).length, 2, 'official 3D selector marker must occur exactly once');
  const opponents = 'selectOpponentAugments: !!ag07Presentation && !ag07Practice,';
  assert.equal(source.split(opponents).length, 2, 'official AI selector marker must occur exactly once');
  const catalog = 'stage4:stage4Active, catalog30:catalog30Active })';
  assert.equal(source.split(catalog).length, 2, 'race loop receives both catalog modes');
  return source.replace(marker, 'selectAugments: false,').replace(opponents,'selectOpponentAugments: false,')
    .replace(catalog,'stage4:false, catalog30:false })');
}

export function installStage2TrackOnly(page) {
  return page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({response,body:stage2TrackOnly(await response.text())});
  });
}
