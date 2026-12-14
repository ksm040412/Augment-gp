// PRD Markdown → 기준 PDF 만들기 (개발용, 게임 실행에는 필요 없음)
// 실행: node tools/prd-pdf.mjs docs/PRD.md docs/source/Augment-GP-PRD-v1.6.pdf 1.6 2026.12.14
// - playwright 가 있는 환경에서 실행한다 (설치 없음). 글꼴은 이 환경의 한글 글꼴(WenQuanYi Zen Hei)을 쓴다.
// - 'PRD-BODY-START' 뒤 본문만 쓴다. 첫 '## … (2쪽)' 앞이 1쪽, '## … (N쪽)' 제목마다 새 쪽이다.
// - 한 쪽 내용은 PDF 한 장에 들어가도록 글자 크기를 줄인다 (쪽 번호 = PDF 장 번호, tools/prd-check.py 가 대조).
// - 지원하는 Markdown: 제목(#·##·###), 굵게(**), 표, 글머리(- ·1.), 인용(>), 구분선(---, 쪽 나눔).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [mdPath, outPath, ver = '1.6', date = '2026.12.14'] = process.argv.slice(2);
if (!mdPath || !outPath) { console.error('사용법: node tools/prd-pdf.mjs <PRD.md> <출력.pdf> [버전] [날짜]'); process.exit(2); }
const body = readFileSync(mdPath, 'utf8').split('<!-- PRD-BODY-START -->', 2)[1];
if (!body) { console.error('PRD-BODY-START 표시가 없음'); process.exit(2); }

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

// 쪽 나누기: '## 제목 (N쪽)' 앞에서 자른다
const pages = [];
let cur = [];
for (const line of body.split('\n')) {
  if (/^## .*\(\d+쪽\)\s*$/.test(line) && cur.length) { pages.push(cur); cur = []; }
  cur.push(line);
}
pages.push(cur);

function render(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim() || /^---\s*$/.test(l) || /^<!--.*-->$/.test(l.trim())) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,3}) (.*)$/))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const head = cells(rows[0]);
      const rest = rows.slice(2).map(cells);
      out.push('<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
        rest.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (/^- /.test(l)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) items.push(lines[i++].slice(2));
      out.push('<ul>' + items.map((t) => `<li>${inline(t)}</li>`).join('') + '</ul>');
      continue;
    }
    if (/^\d+\. /.test(l)) {
      const items = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) items.push(lines[i++].replace(/^\d+\. /, ''));
      out.push('<ol>' + items.map((t) => `<li>${inline(t)}</li>`).join('') + '</ol>');
      continue;
    }
    if (/^> /.test(l)) {
      const q = [];
      while (i < lines.length && /^> /.test(lines[i])) q.push(lines[i++].slice(2));
      out.push(`<blockquote>${inline(q.join(' '))}</blockquote>`);
      continue;
    }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||- |\d+\. |> |---)/.test(lines[i])) p.push(lines[i++]);
    out.push(`<p>${inline(p.join(' '))}</p>`);
  }
  return out.join('\n');
}

const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 18mm 14mm 16mm 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: 'WenQuanYi Zen Hei', sans-serif; color: #1b1f27; font-size: 10.5pt; line-height: 1.5; }
.page { break-after: page; overflow: hidden; }
.page:last-child { break-after: auto; }
h1 { font-size: 26pt; margin: 0 0 4pt; color: #0b7f7e; }
h2 { font-size: 17pt; margin: 0 0 6pt; color: #0b7f7e; border-bottom: 2px solid #0b7f7e; padding-bottom: 3pt; }
h3 { font-size: 12pt; margin: 10pt 0 4pt; }
p { margin: 0 0 6pt; }
table { border-collapse: collapse; width: 100%; margin: 4pt 0 8pt; font-size: 9.5pt; }
th, td { border: 1px solid #b9c2cc; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #e6f4f4; }
ul, ol { margin: 0 0 6pt; padding-left: 16pt; }
li { margin: 0 0 2pt; }
blockquote { margin: 4pt 0 8pt; padding: 4pt 8pt; border-left: 3px solid #0b7f7e; background: #f3f6f8; }
</style></head><body>${pages.map((p) => `<div class="page">${render(p)}</div>`).join('\n')}</body></html>`;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.emulateMedia({ media: 'print' });
// 한 쪽이 PDF 한 장(A4 297mm − 위아래 여백 34mm)을 넘으면 그 쪽만 줄인다
const zooms = await page.evaluate(() => {
  const mm = 96 / 25.4, availH = (297 - 34) * mm - 6, width = (210 - 28) * mm;
  document.body.style.width = width + 'px';
  return [...document.querySelectorAll('.page')].map((el) => {
    let z = 1;
    el.style.zoom = '1';
    while (el.scrollHeight * z > availH && z > 0.5) { z = +(z - 0.02).toFixed(2); el.style.zoom = String(z); }
    el.style.height = availH / z + 'px';
    return z;
  });
});
await page.evaluate(() => { document.body.style.width = ''; });
const small = 'font-family:WenQuanYi Zen Hei,sans-serif;font-size:8px;color:#6b7480;width:100%;padding:0 14mm;display:flex;justify-content:space-between;';
await page.pdf({
  path: outPath, format: 'A4', printBackground: true, displayHeaderFooter: true, preferCSSPageSize: true,
  headerTemplate: `<div style="${small}"><span>AUGMENT GP</span><span>PRODUCT REQUIREMENTS / V${ver}</span></div>`,
  footerTemplate: `<div style="${small}"><span>${date} / REVISION DRAFT</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
});
await browser.close();
console.log(`쪽 ${pages.length}개 → ${outPath}`);
console.log('쪽별 글자 배율:', zooms.map((z, k) => `${k + 1}쪽 ${z}`).join(', '));
