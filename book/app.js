// 책 고치기 화면. 어디에 저장하는지는 모른다: local.js(이 컴퓨터) 또는 web.js(폰)가 backend를 넘겨준다.
import { LAYOUTS, MIN_FONT_PT, TINTS, TRIM, css, fitText, ready, spreadHtml } from './layout.mjs';
import { changeLayout, getAt, moveStory, placePhoto, pushHistory, redo, removeAt, setAt, startHistory, undo } from './edit.mjs';

const $ = (id) => document.getElementById(id);
const TYPING_GAP = 1500, MAX_SIDE = 3600, RETRY_MS = 5000, PX_PER_MM = 96 / 25.4, SHEET_PX = TRIM.w * 2 * PX_PER_MM;
const phone = matchMedia('(max-width:760px)');
const TABS = { pic: '사진', text: '글', look: '배치' };
const TINT_COLORS = { white: '#fff', sage: '#dfe6d8', butter: '#f3e3ae', ink: '#24302f' };
// 배치 그림: [왼쪽, 위, 너비, 높이] (%)
const ICONS = { tall: [[0, 0, 100, 100]], wide: [[0, 17, 100, 66]], close: [[0, 0, 68, 100], [74, 70, 20, 7], [74, 81, 14, 7]], pair: [[0, 0, 68, 49], [0, 51, 68, 49]], words: [[0, 41, 68, 59], 't', 't2'] };
let backend, hist, qr, rev, sheet = 0, half = 1, tab = 'pic', chosen = null, saveTimer, saving = false, dirty = false, blocked = false, lastEdit = { key: '', at: 0 };

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, onclick, props = {}) => el('button', { type: 'button', textContent: text, onclick, ...props });
const book = () => hist.now;
/** 폰에서 고치는 내용의 갈래. 컴퓨터에서는 모두 보인다. */
const group = (name, ...kids) => { const s = el('section', {}, ...kids); s.dataset.g = name; return s; };

// ── 저장 ──
function status(text, bad = false) { $('saved').textContent = text; $('saved').classList.toggle('bad', bad); }
async function save() {
  clearTimeout(saveTimer);
  if (blocked || !dirty) return;
  if (saving) { saveTimer = setTimeout(save, 200); return; }
  saving = true; dirty = false; status('저장하는 중');
  try {
    rev = (await backend.save({ rev, book: book() })).rev;
    if (!dirty) { status('저장했어요'); backend.keep?.(null); }
  } catch (e) {
    dirty = true; blocked = Boolean(e.clash);
    status(`저장 못 했어요. ${e.message}`, true);
    if (e.clash) $('clash').showModal();
    if (e.again) saveTimer = setTimeout(save, RETRY_MS);
  } finally { saving = false; }
}
/** 다른 곳에서 먼저 고쳤을 때: 그쪽을 쓰거나, 내가 고친 것으로 덮는다. */
$('clashTheirs').onclick = () => { dirty = false; backend.keep?.(null); location.reload(); };
$('clashMine').onclick = async () => {
  $('clash').close();
  try { rev = (await backend.load()).rev; blocked = false; dirty = true; backend.force?.(); await save(); } catch (e) { status(`저장 못 했어요. ${e.message}`, true); }
};
/** 고친 내용을 반영한다. 같은 칸에 이어서 쓰는 글은 되돌리기 한 번으로 묶는다. */
function change(next, { key = '', panel = true } = {}) {
  const now = Date.now(), joined = key && lastEdit.key === key && now - lastEdit.at < TYPING_GAP;
  hist = joined ? { ...hist, now: next, future: [] } : pushHistory(hist, next);
  lastEdit = { key, at: now };
  afterChange(panel);
}
function afterChange(panel) {
  dirty = true; if (!blocked) status('고치는 중'); clearTimeout(saveTimer); saveTimer = setTimeout(save, backend.saveDelay);
  backend.keep?.({ rev, book: book() });
  draw(); if (panel) drawPanel();
}
const set = (path, value, options) => change(setAt(book(), path, value), options);

// ── 미리보기 ──
const frameDoc = () => $('view').contentDocument;
function sheets() {
  const b = book(), plain = (name, kind) => ({ n: '', name, kind });
  return [plain('앞표지', 'cover'), plain('속표지', 'cover'), plain('여는 글, 차례', 'intro'), ...(b.warmups.length ? [plain('몸풀기 질문', 'warm')] : []),
    ...b.chapters.map((c, i) => ({ n: i + 1, name: c.short, kind: 'chapter', i })), plain('닫는 글', 'closing'), plain('마지막 안내', 'colophon'), plain('뒤표지', 'back')].map((s, at) => ({ ...s, at }));
}
function draw() {
  const doc = frameDoc();
  doc.body.innerHTML = spreadHtml(ready(book(), { srcOf: backend.photoSrc, qrOf: (clip) => qr[clip] }))[sheet];
  const texts = fitText(MIN_FONT_PT, doc);
  const blurry = [...doc.querySelectorAll('.photo.rough')];
  blurry.forEach((p) => p.classList.add('blurry'));
  if (chosen) doc.querySelector(`[data-ref="${chosen}"]`)?.classList.add('chosen');
  const over = texts.some((t) => t.over);
  $('warn').textContent = over ? '글이 칸을 넘쳐요. 조금 줄여 주세요.' : blurry.length ? '이 크기로 인쇄하면 흐릴 수 있는 사진이 있어요. 확대를 줄이거나 작은 배치를 골라 주세요.' : '';
  $('bookTitle').textContent = book().title.replace(/\n/g, ' ');
  $('undo').disabled = !hist.past.length; $('redo').disabled = !hist.future.length;
  drawPages();
}
const halvesOf = (i) => (i <= 1 ? [1] : i >= sheets().length - 2 ? [0] : [0, 1]); // 앞뒤 표지처럼 한쪽만 있는 장
function drawPages() {
  const list = sheets();
  if ($('pages').children.length !== list.length) $('pages').replaceChildren(...list.map((s) => { const b = button('', () => go(s.at)); b.append(el('b'), el('span')); return b; }));
  list.forEach((s, k) => { const b = $('pages').children[k]; b.children[0].textContent = s.n; b.children[1].textContent = s.name; b.setAttribute('aria-current', s.at === sheet); });
  if ($('where').children.length !== list.length) $('where').replaceChildren(...list.map((s) => el('option', { value: s.at })));
  list.forEach((s, k) => { $('where').children[k].textContent = s.n ? `${s.n}. ${s.name}` : s.name; });
  $('where').value = sheet;
  $('prev').disabled = sheet === 0; $('next').disabled = sheet === list.length - 1;
}
function go(at, side = halvesOf(at)[0]) { sheet = at; chosen = null; if (isChapter()) tab = side ? 'text' : 'pic'; draw(); drawPanel(); $('panel').scrollTop = 0; showHalf(side); }
// ── 폰: 한 번에 한 쪽씩 보고, 책장을 넘기듯 옮긴다 ──
const isChapter = () => sheets()[sheet].kind === 'chapter';
function showHalf(side) { half = side; const s = $('stage'); s.scrollLeft = side * s.clientWidth; }
function turn(by) {
  const next = half + by;
  if (halvesOf(sheet).includes(next)) return go(sheet, next);
  const to = sheet + by, sides = to >= 0 && to < sheets().length && halvesOf(to);
  if (sides) go(to, by > 0 ? sides[0] : sides.at(-1));
}
$('prev').onclick = () => turn(-1);
$('next').onclick = () => turn(1);
$('where').onchange = () => go(Number($('where').value));
let swipe;
$('stage').addEventListener('scroll', () => {
  clearTimeout(swipe);
  swipe = setTimeout(() => {
    const s = $('stage'), side = Math.round(s.scrollLeft / s.clientWidth);
    if (!phone.matches || side === half) return;
    if (!halvesOf(sheet).includes(side)) return showHalf(half);
    half = side;
    if (isChapter()) { tab = side ? 'text' : 'pic'; drawPanel(); }
  }, 120);
});
function pickTab(name) { tab = name; if (isChapter()) showHalf(name === 'text' ? 1 : 0); drawPanel(); }
function resize() { const k = $('view').parentElement.clientWidth / SHEET_PX; frameDoc().body.style.zoom = k; $('view').style.height = `${TRIM.h * PX_PER_MM * k}px`; showHalf(half); }

function choose(ref) {
  chosen = ref; tab = 'pic'; draw(); drawPanel();
  document.querySelector('.shot.on')?.scrollIntoView({ block: 'nearest' });
}
/** 마우스는 바로 끌고, 손가락은 한 번 눌러 고른 사진만 끈다(그냥 밀면 책장이 넘어가야 하므로). */
function photoDrag(doc) {
  let drag = null;
  doc.addEventListener('click', (e) => { const box = e.target.closest('.photo'); if (box && box.dataset.ref !== chosen) choose(box.dataset.ref); });
  doc.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.photo');
    if (!box || drag || (e.pointerType !== 'mouse' && box.dataset.ref !== chosen)) return;
    e.preventDefault();
    if (box.dataset.ref !== chosen) choose(box.dataset.ref);
    const now = doc.querySelector(`[data-ref="${chosen}"]`), img = now.firstChild, k = Number(doc.body.style.zoom) || 1, p = getAt(book(), chosen);
    const room = { x: (img.offsetWidth - now.offsetWidth) * k, y: (img.offsetHeight - now.offsetHeight) * k };
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, room, img, from: { x: p.x ?? 50, y: p.y ?? 45 }, w: parseFloat(now.style.width), h: parseFloat(now.style.height), iw: parseFloat(img.style.width), ih: parseFloat(img.style.height) };
    drag.to = drag.from;
    doc.documentElement.setPointerCapture(e.pointerId);
  });
  doc.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const move = (start, by, room) => (room < 1 ? start : Math.round(Math.min(100, Math.max(0, start - (by / room) * 100)) * 10) / 10);
    drag.to = { x: move(drag.from.x, e.clientX - drag.x0, drag.room.x), y: move(drag.from.y, e.clientY - drag.y0, drag.room.y) };
    // 끄는 동안에는 사진만 움직이고, 손을 떼면 한 번에 반영한다.
    drag.img.style.left = `${((drag.w - drag.iw) * drag.to.x) / 100}mm`;
    drag.img.style.top = `${((drag.h - drag.ih) * drag.to.y) / 100}mm`;
  });
  const finish = () => {
    if (!drag) return;
    const { from, to } = drag;
    drag = null;
    if (from.x !== to.x || from.y !== to.y) set(chosen, { ...getAt(book(), chosen), ...to }, { panel: false });
  };
  for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, finish);
}

// ── 오른쪽 고치기 칸 ──
const grow = (t) => { if (!CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; } };
function area(props, onchange) { const t = el('textarea', props); t.oninput = () => { grow(t); onchange(t.value); }; return t; }
function field(name, path, { rows = 1, max } = {}) {
  const id = `f-${path}`, input = area({ id, rows, maxLength: max, value: getAt(book(), path) ?? '' }, (v) => set(path, v, { key: path, panel: false }));
  return [el('label', { htmlFor: id, textContent: name }), input];
}
function shot(ref, name, clip) {
  const p = getAt(book(), ref), zoomId = `z-${ref}`;
  const zoom = el('input', { type: 'range', id: zoomId, min: 1, max: 2, step: 0.05, value: p.zoom ?? 1 });
  zoom.oninput = () => set(`${ref}`, { ...getAt(book(), ref), zoom: Number(zoom.value) }, { key: zoomId, panel: false });
  return el('div', { className: `shot${chosen === ref ? ' on' : ''}` }, el('strong', { textContent: name }),
    el('div', { className: 'row' }, button('내 사진 넣기', () => pickPhoto(ref)), button('영상에서 고르기', () => pickScene(ref, p.clip ?? clip))),
    el('label', { htmlFor: zoomId, textContent: '확대' }), zoom);
}
function parts(path) {
  const list = getAt(book(), path);
  return [el('h3', { textContent: '글' }), ...list.map((p, i) => {
    const who = el('input', { type: 'text', value: p.who ?? '', maxLength: 20, ariaLabel: '말한 사람', placeholder: '이름 없음' });
    who.oninput = () => set(`${path}.${i}.who`, who.value, { key: `${path}.${i}.who`, panel: false });
    const text = area({ value: p.text, maxLength: 2000, ariaLabel: `${i + 1}번째 말` }, (v) => set(`${path}.${i}.text`, v, { key: `${path}.${i}.text`, panel: false }));
    return el('div', { className: 'part' }, el('div', { className: 'who' }, who, button('빼기', () => set(path, (l) => removeAt(l, i)), { disabled: list.length < 2 })), text);
  }), button('글 추가하기', () => set(path, (l) => [...l, { who: l.at(-1).who, text: '' }]), { disabled: list.length >= 20 })];
}
function layouts(i) {
  const c = book().chapters[i];
  const icon = (key) => el('i', {}, ...ICONS[key].map((r) => { const s = el('span'); const [l, t, w, h] = r === 't' ? [9, 12, 60, 9] : r === 't2' ? [9, 28, 44, 9] : r; if (typeof r === 'string') s.className = 't'; s.style.cssText = `left:${l}%;top:${t}%;width:${w}%;height:${h}%`; return s; }));
  const pick = async (key) => { const seconds = await clipSeconds(c.clip); chosen = null; set(`chapters.${i}`, (old) => changeLayout(old, key, seconds)); };
  const choices = c.act?.trim() ? el('p', { textContent: '장이 시작하는 쪽은 배치가 정해져 있어요.' }) : el('div', { className: 'choices' }, ...Object.entries(LAYOUTS).map(([key, l]) => { const b = button('', () => pick(key), { ariaPressed: String(c.layout === key) }); b.append(icon(key), l.name); return b; }));
  return [el('h3', { textContent: '배치' }), choices,
    el('h3', { textContent: '바탕색' }), el('div', { className: 'tints' }, ...Object.entries(TINTS).map(([key, name]) => { const b = button('', () => set(`chapters.${i}.tint`, key), { ariaPressed: String(c.tint === key) }); const dot = el('i'); dot.style.background = TINT_COLORS[key]; b.append(dot, name); return b; }))];
}
/** 이야기 순서 바꾸기. 옮긴 이야기를 따라간다. */
function order(i) {
  const list = book().chapters, start = list.findLastIndex((c, k) => k <= i && c.act?.trim());
  const move = (by, name) => {
    const r = moveStory(list, i, by);
    return button(name, () => { sheet += r.at - i; chosen = null; set('chapters', r.chapters); showHalf(half); }, { disabled: !r });
  };
  return [el('h3', { textContent: '이야기 순서' }), el('p', { textContent: `${start < 0 ? '' : `‘${list[start].act.trim()}’ 장, `}책에서 ${i + 1}번째 이야기예요.` }), el('div', { className: 'row' }, move(-1, '앞으로 옮기기'), move(1, '뒤로 옮기기'))];
}
const PANELS = {
  cover: () => [group('text', ...field('제목 (줄을 바꾸려면 Enter)', 'title', { rows: 2, max: 40 }), ...field('이름', 'names', { max: 40 })), group('pic', el('h3', { textContent: '사진' }), shot('cover', '표지 사진'))],
  intro: () => [group('text', ...field('여는 글', 'intro', { rows: 3, max: 400 }), el('p', { textContent: '차례는 각 이야기의 차례 제목으로 자동으로 채워져요.' }))],
  warm: () => book().warmups.flatMap((w, i) => [el('h3', { textContent: `몸풀기 ${i + 1}` }), group('text', ...field('제목', `warmups.${i}.question`, { max: 200 })), group('pic', shot(`warmups.${i}.photos.0`, '사진', w.clip)), group('text', ...parts(`warmups.${i}.parts`))]),
  chapter: ({ i }) => { const c = book().chapters[i], pull = LAYOUTS[c.layout].pull ? field('한마디', `chapters.${i}.pull`, { rows: 3, max: 200 }) : []; return [group('look', ...layouts(i), ...order(i)),
    group('pic', el('h3', { textContent: '사진' }), ...(c.act?.trim() ? c.photos.slice(0, 1) : c.photos).map((_, k) => shot(`chapters.${i}.photos.${k}`, c.photos.length > 1 ? `사진 ${k + 1}` : '사진', c.clip))),
    group('text', ...pull, ...field('장 제목 (쓰면 여기서 새 장이 시작돼요)', `chapters.${i}.act`, { max: 30 }), ...field('이야기 제목', `chapters.${i}.question`, { rows: 2, max: 200 }), ...field('차례 제목', `chapters.${i}.short`, { max: 60 }), ...parts(`chapters.${i}.parts`))]; },
  closing: () => [group('text', ...field('닫는 글', 'closing.text', { rows: 3, max: 400 }), ...field('날짜', 'date', { max: 30 })), group('pic', el('h3', { textContent: '사진' }), ...book().closing.photos.map((_, k) => shot(`closing.photos.${k}`, `사진 ${k + 1}`)))],
  colophon: () => [group('text', ...field('영상 보는 법', 'howto', { rows: 3, max: 400 }), ...field('안내 글', 'colophon', { rows: 3, max: 400 }))],
  back: () => [group('text', ...field('뒤표지 글', 'coverBack', { rows: 3, max: 400 }))],
};
function drawPanel() {
  const s = sheets()[sheet], top = $('panel').scrollTop;
  $('panel').replaceChildren(el('h2', { textContent: s.n ? `${s.n}. ${s.name}` : s.name }), ...PANELS[s.kind](s));
  drawTabs();
  $('panel').querySelectorAll('textarea').forEach(grow);
  $('panel').scrollTop = top;
}
function drawTabs() {
  const has = new Set([...$('panel').querySelectorAll('[data-g]')].map((g) => g.dataset.g)), shown = has.has(tab) ? tab : has.has('pic') ? 'pic' : 'text';
  $('tabs').replaceChildren(...Object.entries(TABS).filter(([key]) => has.has(key)).map(([key, name]) => button(name, () => pickTab(key), { ariaPressed: String(key === shown) })));
  $('tabs').hidden = has.size < 2;
  document.body.dataset.tab = shown;
}

// ── 사진 ──
const seconds = new Map();
function clipSeconds(clip) {
  if (!seconds.has(clip)) seconds.set(clip, new Promise((ok) => { const v = el('video', { preload: 'metadata' }), fail = () => { seconds.delete(clip); ok(60); }; v.onloadedmetadata = () => ok(v.duration); v.onerror = fail; backend.videoSrc(clip).then((src) => { v.src = src; }, fail); }));
  return seconds.get(clip);
}
function putPhoto(ref, photo) {
  chosen = ref;
  const m = /^chapters\.(\d+)\.photos\.(\d+)$/.exec(ref);
  if (m) set(`chapters.${m[1]}`, (c) => placePhoto(c, Number(m[2]), photo)); else set(ref, photo);
}
let target = null;
function pickPhoto(ref) { target = ref; $('pick').value = ''; $('pick').click(); }
$('pick').onchange = async () => {
  const [file] = $('pick').files, ref = target;
  if (!file) return;
  status('사진을 넣는 중');
  const image = new Image(), address = URL.createObjectURL(file);
  try { image.src = address; await image.decode(); } catch { URL.revokeObjectURL(address); return status('이 사진은 열 수 없어요. 아이폰 HEIC 사진이면 JPG로 바꿔서 넣어 주세요.', true); }
  try {
    // 큰 사진은 인쇄에 충분한 크기로 줄인다. 다시 저장하면서 촬영 위치 같은 숨은 정보도 지워진다.
    const k = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight)), canvas = el('canvas', { width: Math.round(image.naturalWidth * k), height: Math.round(image.naturalHeight * k) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.93));
    putPhoto(ref, { file: await backend.addPhoto(blob), pw: canvas.width, ph: canvas.height, x: 50, y: 50 });
  } catch (e) { status(`사진을 넣지 못했어요. ${e.message}`, true); } finally { URL.revokeObjectURL(address); }
};
async function openClip(clip, t = 0) {
  const v = $('sceneVideo');
  target = { ...target, clip }; v.onloadedmetadata = () => { v.currentTime = t; };
  try { const src = await backend.videoSrc(clip); if (target?.clip === clip) v.src = src; } catch (e) { closeScene(); status(`영상을 열지 못했어요. ${e.message}`, true); }
}
function pickScene(ref, clip) {
  target = { ref };
  const all = [...book().warmups.map((w, i) => ({ clip: w.clip, name: `몸풀기 ${i + 1}. ${w.question}` })), ...book().chapters.map((c, i) => ({ clip: c.clip, name: `${i + 1}. ${c.short}` }))];
  $('sceneClip').replaceChildren(...all.map((c) => el('option', { value: c.clip, textContent: c.name, selected: c.clip === clip })));
  openClip(clip, getAt(book(), ref).t ?? 0);
  $('scene').showModal();
}
$('sceneClip').onchange = () => openClip($('sceneClip').value);
const closeScene = () => { $('sceneVideo').pause(); $('sceneVideo').removeAttribute('src'); $('sceneVideo').load(); $('scene').close(); };
$('sceneUse').onclick = async () => {
  const { ref, clip } = target, v = $('sceneVideo'), last = Math.max(0, v.duration - 0.2), t = Math.floor(Math.min(v.currentTime, last) * 10) / 10;
  if (!(v.duration > 0)) return;
  v.pause(); $('sceneUse').disabled = true;
  try { await backend.addScene?.(v, clip, t); } catch (e) { return status(`장면을 넣지 못했어요. ${e.message}`, true); } finally { $('sceneUse').disabled = false; closeScene(); }
  putPhoto(ref, { clip, t });
};
$('sceneClose').onclick = closeScene;
$('scene').oncancel = closeScene;

// ── 위쪽 단추 ──
const step = (move) => { hist = move(hist); lastEdit = { key: '', at: 0 }; chosen = null; afterChange(true); };
$('undo').onclick = () => step(undo);
$('redo').onclick = () => step(redo);
$('pdf').onclick = async () => {
  $('pdf').disabled = true;
  try {
    await save();
    while (saving) await new Promise((ok) => setTimeout(ok, 100));
    if (dirty) return;
    status('PDF를 만드는 중');
    const r = await backend.makePdf();
    const refName = (ref) => { const m = /^chapters\.(\d+)/.exec(ref); return m ? `${Number(m[1]) + 1}번` : /^warm/.test(ref) ? '몸풀기' : /^cover/.test(ref) ? '표지' : '닫는 글'; };
    const notes = [...r.over.map((x) => `글이 넘쳐요: ${x}`), ...new Set(r.blurry.map((x) => `흐릴 수 있는 사진: ${refName(x)}`)), ...r.small.map((x) => `글씨를 줄였어요: ${x}`), ...(r.missing.length ? ['빠진 사진이나 글꼴이 있어요'] : [])];
    $('doneTitle').textContent = notes.length ? 'PDF를 만들었어요. 확인할 곳이 있어요' : 'PDF를 만들었어요';
    $('doneBody').replaceChildren(el('p', { textContent: `${r.folder} 폴더의 커플책_보기용.pdf, 커플책_인쇄시안.pdf` }), ...(notes.length ? [el('ul', {}, ...notes.map((n) => el('li', { textContent: n })))] : []));
    $('done').showModal(); status('저장했어요');
  } catch (e) { status(`PDF를 만들지 못했어요. ${e.message}`, true); } finally { $('pdf').disabled = false; }
};
$('doneClose').onclick = () => $('done').close();
addEventListener('beforeunload', (e) => { if (dirty || saving) { save(); e.preventDefault(); } });
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('resize', resize);
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.target.closest('textarea,input') && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); step(e.key.toLowerCase() === 'y' || e.shiftKey ? redo : undo); } });

// ── 시작 ──
export async function start(given) {
backend = given;
$('pdf').hidden = !backend.makePdf;
try {
  const data = await backend.load(), left = backend.kept?.();
  rev = data.rev; qr = data.qr; hist = startHistory(data.book);
  backend.onpicture = () => draw();
  backend.onproblem = (text) => status(text, true);
  const doc = frameDoc();
  doc.open(); doc.write(`<!doctype html><html lang="ko"><head><style>${css(backend.fonts)}html{overflow:hidden}.photo{cursor:grab}.photo.chosen{touch-action:none}.photo:hover{outline:1.2mm solid #d08a4e}.photo.chosen{outline:1.6mm solid #d08a4e}.photo.blurry{outline:1.6mm dashed #c2451b}</style></head><body></body></html>`); doc.close();
  resize(); photoDrag(doc); go(0);
  await Promise.all([...doc.fonts].map((f) => f.load().catch(() => {}))); // 글꼴이 와야 글 넘침을 바르게 잰다
  draw(); status('저장했어요');
  // 지난번에 저장하지 못하고 닫힌 내용이 이 기기에 남아 있으면 이어서 쓴다.
  if (left && JSON.stringify(left.book) !== JSON.stringify(data.book)) { hist = pushHistory(hist, left.book); rev = left.rev; afterChange(true); }
} catch (e) { document.body.classList.add('shut'); status(e.message, true); }
}
