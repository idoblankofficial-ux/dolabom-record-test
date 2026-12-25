// 폰에서 여는 책 고치기: 서버 함수에 물어 비공개 저장소의 사진·영상을 잠깐씩 보고, 사진은 저장소로 바로 올린다.
import { start } from './app.js';

const API = 'https://pm36p4q8i8.apigw.ntruss.com/play/v1/book', STORAGE = 'https://kr.object.ncloudstorage.com/';
const TIMEOUT_MS = 30000, TRIES = 3, FRAME_MS = 20000;
const EARLY_MS = 5 * 60 * 1000; // 주소가 끝나기 5분 전에 새로 받는다
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
const SCENE = { width: 720, height: 1280, quality: 0.88 };
const WORDS = {
  unknown: '열 수 없는 주소예요. 받은 QR을 다시 찍어 주세요.',
  closed: '지금은 닫혀 있는 책이에요. 책을 보내 준 사람에게 물어봐 주세요.',
  conflict: '다른 곳에서 먼저 고쳤어요.',
};

const code = location.hash.slice(1), DRAFT = `dolabom-book-${code.slice(0, 8)}`;
const pics = new Map(), wanted = new Map(), failed = new Set();
let look = null, asking = null, force = false, pending = null;

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const problem = (message, more) => Object.assign(new Error(message), more);
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const picName = (p, clip) => p.file ?? `${clip}_${p.t}.jpg`;

async function send(url, options) {
  try { return await fetch(url, { ...options, credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch { return null; }
}
/** 끊기거나 잠깐 붐비면 몇 번 다시 해 본다. */
async function retry(url, options) {
  let res = null;
  for (let i = 0; i < TRIES; i++) {
    if (i) await wait(1000 * i);
    res = await send(url, options);
    if (res && res.status !== 429 && res.status < 500) return res;
  }
  throw problem('인터넷 연결을 확인해 주세요. 연결되면 다시 할게요.', { again: true });
}
async function ask(action, more = {}) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) throw problem(WORDS.unknown);
  const res = await retry(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code, do: action, ...more }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw problem(data.message ?? WORDS[data.reason] ?? '잠시 뒤 다시 해 주세요.', { clash: res.status === 409 });
  return data;
}
function ours(url) { if (typeof url !== 'string' || !url.startsWith(STORAGE)) throw problem('이상한 주소를 받아 멈췄어요.'); return url; }
async function read(url) {
  const res = await retry(ours(url), { cache: 'no-store' });
  if (!res.ok) throw problem('책을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.');
  return res.json();
}

/** 볼 수 있는 주소는 한 시간짜리라, 오래 열어 두면 새로 받는다. */
async function fresh(now = false) {
  if (!now && look && Date.now() < look.endsAt - EARLY_MS) return look;
  asking ??= ask('open').then((data) => {
    look = { ...data, endsAt: Date.now() + data.seconds * 1000 };
    for (const [name, url] of Object.entries(data.pics)) if (!pics.get(name)?.startsWith('blob:')) pics.set(name, ours(url));
    return look;
  }).finally(() => { asking = null; });
  return asking;
}
async function refresh() {
  if (document.hidden || !look || Date.now() < look.endsAt - EARLY_MS) return;
  try { await fresh(); backend.onpicture?.(); } catch (e) { backend.onproblem?.(e.message); }
}

async function upload(blob, scene) {
  const { name, url } = await ask('photo', { size: blob.size, ...(scene && { scene }) });
  const res = await retry(ours(url), { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg', 'x-amz-acl': 'private' } });
  if (!res.ok) throw problem('사진을 올리지 못했어요. 잠시 뒤 다시 해 주세요.');
  pics.set(name, URL.createObjectURL(blob));
  return name;
}

const once = (target, type) => new Promise((ok, no) => {
  const timer = setTimeout(() => no(problem('영상이 너무 늦게 열려요.')), FRAME_MS);
  target.addEventListener(type, () => { clearTimeout(timer); ok(); }, { once: true });
});
/** 영상의 한 장면을 그림으로 떠서 올린다. 책을 인쇄할 때는 원본 영상에서 다시 꺼내므로 이 그림은 미리보기용이다. */
async function addScene(video, clip, t) {
  const name = picName({ t }, clip);
  if (pics.has(name)) return;
  if (Math.abs(video.currentTime - t) > 0.001) { const moved = once(video, 'seeked'); video.currentTime = t; await moved; }
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  const canvas = Object.assign(document.createElement('canvas'), { width: SCENE.width, height: SCENE.height });
  canvas.getContext('2d').drawImage(video, 0, 0, SCENE.width, SCENE.height);
  await upload(await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(problem('장면을 뜨지 못했어요.'))), 'image/jpeg', SCENE.quality)), { clip, t });
}
/** 배치를 바꾸며 새로 생긴 장면처럼 그림이 아직 없으면 뒤에서 만든다. */
async function makeScene(clip, t) {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, crossOrigin: 'anonymous', preload: 'auto' });
  video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(video);
  try {
    const ready = once(video, 'loadeddata');
    video.src = await backend.videoSrc(clip);
    video.play().then(() => video.pause(), () => {}); // 아이폰은 한 번 틀어야 장면이 나온다
    await ready;
    await addScene(video, clip, t);
  } finally { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); }
}
function wantScene(clip, t) {
  const name = picName({ t }, clip);
  if (wanted.has(name) || failed.has(name)) return;
  wanted.set(name, makeScene(clip, t).then(() => backend.onpicture?.(), () => { failed.add(name); backend.onproblem?.('사진 한 장을 불러오지 못했어요. 영상에서 다시 골라 주세요.'); }).finally(() => wanted.delete(name)));
}

const backend = {
  fonts: 'font',
  saveDelay: 2000,
  async load() { const now = await fresh(true), [saved, qr] = await Promise.all([read(now.book), read(now.qr)]); return { rev: saved.rev, book: saved.book, qr }; },
  async save({ rev, book }) {
    // 같은 내용을 다시 보내는 것이면 같은 이름을 써서, 답만 못 받은 저장을 충돌로 보지 않게 한다.
    const same = pending && pending.rev === rev && pending.text === JSON.stringify(book);
    pending = same ? pending : { rev, text: JSON.stringify(book), next: hex() };
    const saved = await ask('save', { rev, next: pending.next, book, ...(force && { force }) });
    pending = null; force = false;
    return saved;
  },
  force() { force = true; },
  addPhoto: (blob) => upload(blob),
  addScene,
  photoSrc(p, clip) { const src = pics.get(picName(p, clip)); if (src) return src; if (!p.file) wantScene(clip, p.t); return BLANK; },
  videoSrc: async (clip) => ours((await fresh()).videos[clip]),
  // 저장하기 전에 창이 닫혀도 잃지 않게, 아직 저장하지 못한 내용만 이 폰에 둔다.
  keep(draft) { try { if (draft) localStorage.setItem(DRAFT, JSON.stringify(draft)); else localStorage.removeItem(DRAFT); } catch { /* 저장 공간이 막힌 브라우저에서는 서버 저장만 쓴다 */ } },
  kept() { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } },
};

document.getElementById('sceneVideo').crossOrigin = 'anonymous';
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 60000);
addEventListener('hashchange', () => location.reload());
start(backend);
