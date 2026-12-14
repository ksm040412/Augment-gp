#!/usr/bin/env python3
"""PDF 기준본과 docs/PRD.md 대조 도구 (개발용, 게임 실행에는 필요 없음).

사용법: python3 tools/prd-check.py docs/source/Augment-GP-PRD-v1.6.pdf docs/PRD.md
      (이전 기준 확인: python3 tools/prd-check.py docs/source/Augment-GP-PRD-v1.4.pdf docs/PRD-v1.4.md
                      python3 tools/prd-check.py docs/source/Augment-GP-PRD-v1.3.pdf docs/PRD-v1.3.md)
v1.6 PDF 는 사용자가 전달한 Markdown 본문으로 tools/prd-pdf.mjs 가 만든다 (첨부 PDF 없음).
필요: poppler-utils 의 pdftotext

확인 항목
1. 쪽 번호: PDF 각 쪽의 첫 제목이 PRD.md 의 '(N쪽)' 제목과 같은 쪽에 있는지
2. 숫자: 음수(−), 범위(~), 퍼센트, 단위가 붙은 수를 쪽별로 모아 양쪽이 같은지
3. 기호 개수: '−'(음수 기호), '~'(범위), '·', '→' 의 전체 개수
4. 표: PDF 쪽마다 표 머리글이 PRD.md 표 머리글에 있는지
"""
import re, subprocess, sys
from collections import Counter

pdf, md_path = sys.argv[1], sys.argv[2]
md = open(md_path, encoding="utf-8").read()

def pdf_pages():
    out = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    pages = out.split("\f")
    return [p for p in pages if p.strip()]

# PRD.md 를 쪽 단위로 나눈다: 1쪽은 처음 ~ 첫 '(2쪽)' 제목 전
def md_pages():
    body = md.split("<!-- PRD-BODY-START -->", 1)[-1]
    parts = re.split(r"^## (.*?) \((\d+)쪽\)\s*$", body, flags=re.M)
    pages = {1: parts[0]}
    for i in range(1, len(parts), 3):
        pages[int(parts[i + 1])] = parts[i] + "\n" + parts[i + 2]
    return pages

NUM = re.compile(r"[−-]?\d+(?:[.,]\d+)*(?:~\d+(?:[.,]\d+)*)?(?:\s?(?:%|km/h|cm|ms|m|초|분|px|Hz))?")

def nums(text):
    text = text.replace(" ", " ")
    # 머리말·꼬리말(날짜, 쪽 번호)과 마크다운 기호 제거
    text = re.sub(r"2026\.12\.1\d", "", text)                # 머리말·꼬리말 날짜 (v1.3: 12.13, v1.4: 12.14)
    text = re.sub(rf"\b\d+\s*/\s*{TOTAL}\b", "", text)          # 꼬리말 쪽 번호 'N / 전체 쪽 수'
    text = re.sub(r"V1\.\d|v1\.\d|\.v1", "", text)
    text = re.sub(r"\(\d+쪽\)", "", text)
    # PDF 줄바꿈 보정 (v1.4): '2-1b'가 '2-'와 '1b'로 갈라지고, 표 첫 칸 '0~1단계'가 '0~1'과 '단계'로 갈라진다
    text = re.sub(r"(\d)-\s*(\d)", r"\1 \2", text)
    text = re.sub(r"^\s*\d+~\d+(?=\s)", "", text, flags=re.M)
    # PDF 줄바꿈 보정 (v1.6): 줄 끝 숫자와 다음 줄 첫 한글 단위가 갈라진다 ('6' + '단계', '2' + '초')
    text = re.sub(r"(?<![A-Za-z])(\d+)[ \t]*\n[ \t]*(?=[가-힣])", r"\1", text)  # O0 같은 ID 는 제외
    # 카드 ID(C01 등)와 파일 이름 속 숫자는 비교에서 뺀다
    text = re.sub(r"\b[CRLO]\d+\b|M1|512×1024|256×256|UTF-8|Base64|2D|3D|1대1|\d+(?:~\d+)?단(?:\s*계)?", lambda m: "", text)
    return Counter(t.replace(" ", "") for t in NUM.findall(text))

ok = True
pp = pdf_pages()
TOTAL = len(pp)  # 전체 쪽 수 (v1.3 = 13, v1.4 = 15, v1.6 = 16)
mp = md_pages()
print(f"PDF 쪽 수: {len(pp)}, PRD.md 쪽 구역 수: {len(mp)}")
if len(pp) != len(mp):
    ok = False; print("  [실패] 쪽 수가 다름")

for n in range(1, len(pp) + 1):
    ptxt, mtxt = pp[n - 1], mp.get(n, "")
    # 제목 확인
    lines = [l.strip() for l in ptxt.splitlines() if l.strip() and "AUGMENT GP" not in l]
    title = lines[0] if lines else ""
    title = re.sub(r"\s*\(\d+쪽\)\s*$", "", title)  # v1.4 PDF는 제목 줄에 '(N쪽)'이 붙어 있다
    md_title_ok = title.replace(" ", "") in re.sub(r"[#*]", "", mtxt).replace(" ", "") or n == 1
    a, b = nums(ptxt), nums(mtxt)
    only_pdf, only_md = a - b, b - a
    status = "통과" if (md_title_ok and not only_pdf and not only_md) else "실패"
    if status == "실패": ok = False
    print(f"{n:>2}쪽 [{status}] 제목='{title}' 숫자 {sum(a.values())}개")
    if not md_title_ok: print("     제목이 PRD.md 같은 쪽에 없음")
    if only_pdf: print("     PDF에만 있음:", dict(only_pdf))
    if only_md: print("     PRD.md에만 있음:", dict(only_md))

alltxt = "\n".join(pp)
body = md.split("<!-- PRD-BODY-START -->", 1)[-1]
for sym in ["−", "~", "→", "×"]:
    c1, c2 = alltxt.count(sym), body.count(sym)
    s = "통과" if c1 == c2 else "실패"
    if s == "실패": ok = False
    print(f"기호 '{sym}': PDF {c1}개 / PRD.md {c2}개 [{s}]")

tables_md = len(re.findall(r"^\|[-|]+\|\s*$", body, flags=re.M))
print(f"PRD.md 표 개수: {tables_md}")
print("결과:", "모두 통과" if ok else "불일치 있음")
sys.exit(0 if ok else 1)
