// 책 내용 → 책 쪽 HTML(이야기 20개면 48쪽). 고객이 바꿀 수 없는 디자인 틀이 여기 있다.
// PDF를 만들 때(node)와 편집 화면(브라우저)이 똑같이 쓰므로 어느 한쪽에만 있는 기능은 넣지 않는다.
export const TRIM = { w: 243, h: 248 }; // 스퀘어북 하드커버 (mm)
export const BLEED = 3;
/** 건너뛴 질문이 있으면 이야기가 줄고 책도 그만큼 얇아진다(이야기 하나에 두 쪽). 가장 두꺼운 책이 48쪽. */
export const MAX_CHAPTERS = 20;
export const MAX_WARMUPS = 3;
const FRONT_PAGES = 3, OPENING_PAGES = 2, BACK_PAGES = 3, PAGES_PER_CHAPTER = 2;
const MIN_PAGES = 24; // 스퀘어북 하드커버가 받는 가장 적은 쪽수
export const MIN_CHAPTERS = (MIN_PAGES - FRONT_PAGES - BACK_PAGES) / PAGES_PER_CHAPTER;
const openingPages = (b) => (b.warmups.length ? OPENING_PAGES : 0);
export const pageCount = (b) => FRONT_PAGES + openingPages(b) + b.chapters.length * PAGES_PER_CHAPTER + BACK_PAGES;
/** 이야기 i의 왼쪽(사진) 쪽 번호. 사진이 쪽 끝까지 차서 번호는 오른쪽 글 쪽에만 찍고, 차례도 그 번호를 쓴다. */
const chapterPage = (b, i) => FRONT_PAGES + openingPages(b) + 1 + i * PAGES_PER_CHAPTER;
const MM_PER_INCH = 25.4;
export const MIN_DPI = 149; // 고객 사진이 이보다 거칠면 흐려진다
export const SCENE_DPI = 105; // 영상 장면은 가로 720픽셀뿐이라 조금 부드러워지는 것까지 받아들인다
/** 사진은 재단선 밖까지 채운다. 한 쪽 전체, 또는 영상 장면이 견디는 너비(720픽셀이면 108dpi) */
const FULL = { w: TRIM.w + BLEED * 2, h: TRIM.h + BLEED * 2 }, SCENE_W = 169;
export const MIN_FONT_PT = 11;
export const VIDEO_PX = { w: 720, h: 1280 };
/** 배치마다 필요한 사진 수와 한마디(큰 글) 여부 */
export const LAYOUTS = {
  tall: { name: '세로 사진', photos: 1, pull: false },
  wide: { name: '가로 사진', photos: 1, pull: false },
  close: { name: '사진 + 한마디', photos: 1, pull: true },
  pair: { name: '사진 두 장', photos: 2, pull: false },
  words: { name: '큰 한마디', photos: 1, pull: true },
};
export const TINTS = { white: '흰색', sage: '연두', butter: '노랑', ink: '진한 초록' };

const face = (base, family, file, weight) => `@font-face{font-family:${family};src:url('${base}/${file}');font-weight:${weight}}`;
const fontFaces = (base) => [face(base, 'Maru', 'MaruBuri-Regular.otf', 400), face(base, 'Maru', 'MaruBuri-SemiBold.otf', 600), face(base, 'Square', 'NanumSquareR.otf', 400)].join('\n');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const lines = (s) => esc(s).replace(/\n/g, '<br>');

/** 사진이 칸(w×h mm)을 꽉 채우게 놓는다. x·y는 보일 위치(0~100%), zoom은 1부터. */
export function fitPhoto({ pw, ph, x = 50, y = 45, zoom = 1 }, w, h) {
  const scale = Math.max(w / pw, h / ph) * zoom;
  const iw = pw * scale, ih = ph * scale;
  return { iw, ih, left: ((w - iw) * x) / 100, top: ((h - ih) * y) / 100, dpi: MM_PER_INCH / scale };
}

function photo(p, w, h) {
  const f = fitPhoto(p, w, h), mm = (n) => `${n.toFixed(3)}mm`;
  return `<div class="photo${f.dpi < (p.file ? MIN_DPI : SCENE_DPI) ? ' rough' : ''}" data-ref="${esc(p.ref ?? '')}" data-dpi="${Math.floor(f.dpi)}" style="width:${w}mm;height:${h}mm"><img src="${esc(p.src)}" alt="" draggable="false" style="width:${mm(f.iw)};height:${mm(f.ih)};left:${mm(f.left)};top:${mm(f.top)}"></div>`;
}

const LEAST_SHOWN = 0.6;
/** 쪽 끝까지 놓을 사진의 너비. 꽉 채워도 선명하고 크게 잘리지 않는 사진만 다 채운다. 확대해도 칸이 흔들리지 않게 확대는 빼고 잰다. */
const fills = (p, h) => { const f = fitPhoto({ ...p, zoom: 1 }, FULL.w, h); return f.dpi >= MIN_DPI && (FULL.w * h) / (f.iw * f.ih) >= LEAST_SHOWN; };
export const widthFor = (photos, h) => (photos.every((p) => fills(p, h)) ? FULL.w : SCENE_W);
const edge = (side, body) => `<div class="edge ${side}">${body}</div>`;

/** 저장된 내용에 그림 주소, 크기, QR을 붙여 그릴 수 있는 책으로 만든다. */
export function ready(book, { srcOf, qrOf }) {
  const full = (p, clip, ref) => ({ ...(p.file ? {} : { pw: VIDEO_PX.w, ph: VIDEO_PX.h }), ...p, src: srcOf(p, p.clip ?? clip), ref });
  const part = (key) => (c, i) => ({ ...c, qr: qrOf(c.clip), photos: c.photos.map((p, k) => full(p, c.clip, `${key}.${i}.photos.${k}`)) });
  return {
    ...book,
    cover: full(book.cover, undefined, 'cover'),
    closing: { ...book.closing, photos: book.closing.photos.map((p, k) => full(p, undefined, `closing.photos.${k}`)) },
    warmups: book.warmups.map(part('warmups')),
    chapters: book.chapters.map(part('chapters')),
  };
}

/** 글이 칸을 넘치면 조금씩 줄이고, 그래도 넘치면 알려 준다. 브라우저 안에서 돈다. */
export function fitText(minPt, root = document) {
  const report = [];
  for (const el of root.querySelectorAll('[data-fit]')) {
    const over = () => el.scrollHeight > el.clientHeight + 1;
    const start = parseFloat(root.defaultView.getComputedStyle(el).fontSize) * 0.75;
    let pt = start;
    while (over() && pt > minPt) { pt = Math.max(minPt, pt - 0.25); el.style.fontSize = `${pt}pt`; }
    report.push({ id: el.dataset.fit, pt: Math.round(pt * 100) / 100, small: pt < start, over: over() });
  }
  return report;
}

const ORDER = ['첫', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
/** 장이 시작하는 이야기인지, 몇 번째 장인지. 장 제목(act)이 있는 이야기부터 새 장이다. */
const actNo = (chapters, i) => (chapters[i].act?.trim() ? chapters.slice(0, i + 1).filter((c) => c.act?.trim()).length : 0);
const actName = (n) => `${ORDER[n - 1] ?? n}째 장`;
/** 이름표가 하나도 없으면 이어지는 이야기 글로 짠다. */
const prose = (parts) => (parts.some((p) => p.who?.trim()) ? '' : ' prose');
/** 문단 끝에 한두 글자만 다음 줄로 넘어가지 않게 한다('웃/었다.'). 짧은 낱말은 통째로, 긴 낱말은 끝 네 글자를 묶는다. */
const keepEnd = (text) => {
  // 되돌아보기 문법((?<!…))은 iOS 16.4보다 오래된 아이폰에서 화면 전체를 멈추므로 쓰지 않는다.
  const [, short, tail] = /(?:^|\s)(\S{2,5})$|(\S{4})$/.exec(text) ?? [], end = short ?? tail ?? '';
  return lines(text.slice(0, text.length - end.length)) + (end && `<span class="end">${esc(end)}</span>`);
};
const talk = (parts) => parts.map((p) => `<p>${p.who ? `<b class="who">${esc(p.who)}</b>` : '<b></b>'}<span>${keepEnd(p.text)}</span></p>`).join('');
const qr = (svg, label) => `<figure class="qr">${svg}<figcaption>${esc(label)}</figcaption></figure>`;
const page = (cls, body, no) => ({ cls, body: body + (no ? `<span class="no">${no}</span>` : '') });

const PAIR_GAP = 4, WORDS_H = 148, OPENER_H = 153, COVER_H = 146;
const sidePull = (c, id) => `<p class="pull side" data-fit="${id} 한마디">${lines(c.pull ?? '')}</p>`;
const LEFT = {
  tall: ({ photos: [p] }) => edge('top', photo(p, widthFor([p], FULL.h), FULL.h)),
  wide: ({ photos: [p] }) => { const w = widthFor([p], (FULL.w * 2) / 3); return edge('middle', photo(p, w, (w * 2) / 3)); },
  close: (c, id) => edge('top', photo(c.photos[0], SCENE_W, FULL.h)) + sidePull(c, id),
  pair: ({ photos }) => { const h = (FULL.h - PAIR_GAP) / 2, w = widthFor(photos, h); return edge('top stack', photos.map((p) => photo(p, w, h)).join('')); },
  words: (c, id) => `<p class="pull big" data-fit="${id} 한마디">${lines(c.pull ?? '')}</p>${edge('bottom', photo(c.photos[0], widthFor(c.photos, WORDS_H), WORDS_H))}`,
};

/** 장이 시작하는 쪽: 큰 장 제목 + 첫 사진 + (있으면) 한마디 */
const opener = (c, id, n) => { const pull = LAYOUTS[c.layout].pull; return `<div class="act"><span>${actName(n)}</span><h2 data-fit="${id} 장 제목">${lines(c.act)}</h2></div>
  ${edge('bottom', photo(c.photos[0], pull ? SCENE_W : widthFor([c.photos[0]], OPENER_H), OPENER_H))}${pull ? sidePull(c, id) : ''}`; };

function chapter(b, c, i) {
  const all = b.chapters, no = chapterPage(b, i);
  const right = `<div class="flow"><header><span class="num">${i + 1}</span><h2>${lines(c.question)}</h2></header>
    <div class="text${prose(c.parts)}" data-fit="${i + 1}">${talk(c.parts)}</div></div>${qr(c.qr, '이 이야기를 영상으로')}`;
  const n = actNo(all, i);
  return [page(`left tint-${c.tint} ${n ? 'opener' : c.layout}`, n ? opener(c, i + 1, n) : LEFT[c.layout](c, i + 1)), page('right story', right, no + 1)];
}

/** 몸풀기 쪽. 답이 하나뿐이면 제목 옆 오른쪽 쪽에 두어 빈 쪽이 생기지 않게 한다. */
function opening(warm) {
  const left = warm.length > 1 ? warm.slice(0, 1) : [];
  return [page('left opening', `<h2>우리 이야기를<br>시작하며</h2>${left.join('')}`, 4), page('right opening rest', warm.slice(left.length).join(''), 5)];
}

function front(b) {
  const contents = b.chapters.map((c, i, all) => `${actNo(all, i) ? `<li class="part"><b>${lines(c.act)}</b></li>` : ''}<li><span>${esc(c.short)}</span><i>${chapterPage(b, i) + 1}</i></li>`).join('');
  const warm = b.warmups.map((w, i) => `<section class="warm"><div class="warm-pic">${photo(w.photos[0], 52, 60)}</div>
    <div><h3>${lines(w.question)}</h3><div class="text small${prose(w.parts)}" data-fit="몸풀기 ${i + 1}">${talk(w.parts)}</div></div>${qr(w.qr, '영상으로')}</section>`);
  return [
    page('right half', `<div class="half-title"><h1>${lines(b.title)}</h1><p>${esc(b.names)}</p></div>`),
    page('left tint-ink intro', `<p class="pull">${lines(b.intro)}</p>`),
    page('right contents', `<h2>차례</h2><ol${b.chapters.some((c) => c.act?.trim()) ? ' class="acts"' : ''}>${contents}</ol>`, 3),
    ...(warm.length ? opening(warm) : []),
  ];
}

function back(b) {
  const last = pageCount(b);
  const strip = b.closing.photos.map((p) => photo(p, 60, 72)).join('');
  return [
    page('left tint-ink closing', `<div class="grid">${strip}</div>`, last - 2),
    page('right last', `<p class="pull">${lines(b.closing.text)}</p><p class="date">${esc(b.date)}</p>`, last - 1),
    page('left colophon', `<div><h3>책 속 네모 무늬로 영상 보기</h3><p>${lines(b.howto)}</p><p class="legal">${lines(b.colophon)}</p></div>`),
  ];
}

export function buildPages(b) {
  const pages = [...front(b), ...b.chapters.flatMap((c, i) => chapter(b, c, i)), ...back(b)];
  if (pages.length !== pageCount(b)) throw new Error(`${pageCount(b)}쪽이어야 해요 (지금 ${pages.length}쪽)`);
  return pages;
}

const coverFront = (b) => page('cover', `${edge('top right', photo(b.cover, widthFor([b.cover], COVER_H), COVER_H))}<h1 data-fit="표지 제목">${lines(b.title)}</h1><p class="names">${esc(b.names)}</p>`);
const coverBack = (b) => page('cover cover-back', `<p class="pull">${lines(b.coverBack)}</p><p class="brand">돌아봄 스튜디오</p>`);

/** fontBase: 글꼴 파일이 있는 폴더 주소 */
export const css = (fontBase) => `
${fontFaces(fontBase)}
:root{--ink:#1f2b2a;--sage:#dfe6d8;--butter:#f3e3ae;--night:#24302f;--leaf:#5d7a56;--clay:#a8623a}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Maru,serif;color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact;word-break:keep-all;overflow-wrap:break-word}
.sheet{position:relative;overflow:hidden;break-after:page;background:#fff}
.page{position:absolute;width:${TRIM.w + BLEED * 2}mm;height:${TRIM.h + BLEED * 2}mm;overflow:hidden;background:#fff}
.in{position:absolute;inset:${BLEED}mm}
.photo{position:relative;overflow:hidden}.photo img{position:absolute;display:block;max-width:none}
.no{position:absolute;bottom:10mm;font:9.5pt Square,sans-serif;opacity:.65}.left .no{left:14mm}.right .no{right:14mm}
.tint-sage{background:var(--sage)}.tint-butter{background:var(--butter)}.tint-ink{background:var(--night);color:#f4f1e6}.tint-white{background:#fff}
.edge{position:absolute;left:-${BLEED}mm}.edge.top{top:-${BLEED}mm}.edge.bottom{bottom:-${BLEED}mm}.edge.middle{top:50%;transform:translateY(-50%)}.edge.right{left:auto;right:-${BLEED}mm}.stack{display:grid;gap:${PAIR_GAP}mm}
.pull{font-weight:600;font-size:27pt;line-height:1.55;letter-spacing:-.01em}
.pull.big{max-height:70mm;position:absolute;left:22mm;right:20mm;top:26mm;font-size:38pt;line-height:1.42}
.flow{position:absolute;left:28mm;right:20mm;top:22mm;bottom:50mm;display:grid;grid-template-rows:auto minmax(0,1fr);gap:12mm}
.num{display:block;font:600 17pt Maru;color:var(--clay);margin-bottom:4mm}
.story h2{font-size:25pt;line-height:1.42;font-weight:600}
.text{font-size:14pt;line-height:1.85}.text p+p{margin-top:4.4mm}
.text p{display:grid;grid-template-columns:3.1em 1fr;align-items:baseline}.who{font-weight:600;font-size:.82em;color:var(--leaf)}
.text.prose{font-size:14.5pt;line-height:1.85}.text.prose p{display:block}.text.prose p b{display:none}.text.prose p+p{margin-top:.4em}
.text.small.prose{font-size:12.5pt;line-height:1.7}.text.small.prose p+p{margin-top:.3em}
.story .text p{text-align:justify;word-break:normal;line-break:strict}.end{white-space:nowrap}
.act{position:absolute;left:22mm;right:22mm;top:24mm}.act span{font:600 15pt Maru;opacity:.75}.act h2{font-size:58pt;line-height:1.3;font-weight:600;margin-top:4mm;max-height:58mm}
.pull.side{position:absolute;left:${SCENE_W - BLEED + 9}mm;right:14mm;bottom:22mm;max-height:124mm;font-size:18pt;line-height:1.65;display:flex;flex-direction:column;justify-content:flex-end;text-wrap:balance}
.qr{text-align:center}.qr svg{display:block;width:24mm;height:24mm}.qr figcaption{font:9pt Square,sans-serif;margin-top:1.5mm;white-space:nowrap}
.story .qr{position:absolute;left:26mm;bottom:15mm}.story .qr figcaption{text-align:left;padding-left:2mm}
.half-title{position:absolute;left:28mm;bottom:40mm}.half h1{font-size:42pt;line-height:1.4;font-weight:600}.half p{margin-top:7mm;font-size:15pt}
.intro .pull{position:absolute;left:22mm;right:30mm;bottom:40mm}
.contents h2{position:absolute;left:28mm;top:26mm;font-size:25pt;font-weight:600}
.contents ol{position:absolute;left:28mm;right:24mm;top:50mm;list-style:none;columns:1}
.contents li{display:flex;justify-content:space-between;font-size:13pt;line-height:1;padding:1.95mm 0}.contents i{font:11pt Square,sans-serif}
.contents ol.acts{top:43mm}.acts li{padding:1.15mm 0}.acts li.part{padding:4.2mm 0 1.4mm;font-size:15pt;color:var(--clay)}.acts li.part:first-child{padding-top:0}.acts li:not(.part){padding-left:6mm}
.opening>.in>h2{position:absolute;left:22mm;top:26mm;font-size:36pt;line-height:1.4;font-weight:600}
.warm{position:absolute;left:22mm;right:20mm;height:80mm;display:grid;grid-template-columns:52mm 1fr 24mm;gap:8mm;align-items:start}
.left .warm{bottom:36mm}.right .warm{left:26mm}.right .warm:nth-of-type(1){top:34mm}.right .warm:nth-of-type(2){bottom:36mm}
.warm h3{font-size:16pt;line-height:1.5;margin-bottom:3mm}.text.small{font-size:12.5pt;line-height:1.7;height:60mm}.text.small p+p{margin-top:2.4mm}
.grid{position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,60mm);gap:5mm;place-content:center}
.last .pull{position:absolute;left:28mm;right:28mm;top:80mm}.date{position:absolute;left:28mm;bottom:40mm;font-size:14pt}
.colophon .in>div{position:absolute;left:22mm;right:40mm;bottom:28mm;font-size:12pt;line-height:1.8}.colophon h3{font-size:16pt;margin-bottom:3mm}.legal{margin-top:9mm;opacity:.7}
.cover{background:var(--butter)}
.cover h1{max-height:57mm;position:absolute;left:24mm;bottom:40mm;font-size:52pt;line-height:1.3;font-weight:600}.names{position:absolute;left:24mm;bottom:24mm;font-size:17pt}
.cover-back .pull{position:absolute;left:24mm;top:26mm;right:24mm;font-size:27pt}.brand{position:absolute;left:24mm;bottom:22mm;font-size:13pt}
`;

const box = (w, h) => `width:${w}mm;height:${h}mm`;
const place = (p, x, y) => `<div class="page ${p.cls}" style="left:${x}mm;top:${y}mm"><div class="in">${p.body}</div></div>`;
const wrap = (w, h, sheets, fontBase) => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>책 시안</title><style>@page{size:${w}mm ${h}mm;margin:0}${css(fontBase)}</style>${sheets.join('')}</html>`;

/** 인쇄용: 한 쪽씩, 재단 여백 포함 */
export function printHtml(b, fontBase) {
  const w = TRIM.w + BLEED * 2, h = TRIM.h + BLEED * 2;
  return wrap(w, h, buildPages(b).map((p) => `<div class="sheet" style="${box(w, h)}">${place(p, 0, 0)}</div>`), fontBase);
}

/** 책을 펼친 모습들. 재단 여백은 잘라 낸다. 순서: 앞표지, 속표지, 본문…, 뒤표지 */
export function spreadHtml(b) {
  const pages = buildPages(b);
  const half = (p, x) => (p ? `<div style="position:absolute;left:${x}mm;top:0;${box(TRIM.w, TRIM.h)};overflow:hidden">${place(p, -BLEED, -BLEED)}</div>` : '');
  const spreads = [[null, coverFront(b)], [null, pages[0]]];
  for (let i = 1; i < pages.length; i += 2) spreads.push([pages[i], pages[i + 1]]);
  spreads.push([coverBack(b), null]);
  return spreads.map(([l, r]) => `<div class="sheet" style="${box(TRIM.w * 2, TRIM.h)};background:#e9e9e6">${half(l, 0)}${half(r, TRIM.w)}</div>`);
}

export const viewHtml = (b, fontBase) => wrap(TRIM.w * 2, TRIM.h, spreadHtml(b), fontBase);
