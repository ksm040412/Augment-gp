// 기기·브라우저 이름 (1-3 비교 기록용, 제안). 확실하지 않으면 '기타'로 둔다. 기록표에서 사용자가 고쳐 적을 수 있다.
// iPadOS Safari 는 기본적으로 Mac 처럼 보이므로 '터치가 되는 Mac' 을 iPad 로 본다.
export function deviceLabel(nav) {
  const ua = String(nav.userAgent || '');
  const touch = Number(nav.maxTouchPoints || 0);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (ipad) {
    if (/CriOS|FxiOS|EdgiOS/.test(ua)) return 'iPad 기타 브라우저';
    return 'iPad Safari';
  }
  if (/Edg\//.test(ua)) return 'PC Edge';
  if (/Chrome\//.test(ua) && !/Mobile|Android/.test(ua)) return 'PC Chrome';
  return '기타';
}
