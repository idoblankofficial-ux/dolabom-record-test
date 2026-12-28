// 책 내용을 고치는 순수 함수들. 원래 내용은 건드리지 않고 고친 새 내용을 돌려준다.
import { LAYOUTS } from './layout.mjs';

/** 'chapters.3.pull' 같은 위치의 값을 바꾼 새 책 */
export function setAt(value, path, next) {
  const [key, ...rest] = Array.isArray(path) ? path : path.split('.');
  const inner = rest.length ? setAt(value[key], rest, next) : typeof next === 'function' ? next(value[key]) : next;
  if (Array.isArray(value)) return value.map((v, i) => (i === Number(key) ? inner : v));
  return { ...value, [key]: inner };
}

export const getAt = (value, path) => path.split('.').reduce((v, k) => v?.[k], value);
export const removeAt = (list, i) => list.filter((_, k) => k !== i);

const isWide = (p) => p.file && p.pw > p.ph;
/** 배치를 바꾼다. 사진이 모자라면 같은 영상의 다른 장면으로 채우고, 남는 사진은 spare에 두었다가 되돌릴 때 쓴다. */
export function changeLayout(chapter, layout, seconds = 60) {
  const all = [...chapter.photos, ...(chapter.spare ?? [])], need = LAYOUTS[layout].photos;
  const last = all.at(-1), t = Math.round((((last.t ?? 0) + seconds / 2) % Math.max(seconds - 1, 1)) * 10) / 10;
  const filled = all.length < need ? [...all, { t }] : all;
  const spare = filled.slice(need);
  const { spare: _, ...rest } = chapter;
  const pull = LAYOUTS[layout].pull && !chapter.pull ? { pull: chapter.short } : {};
  return { ...rest, ...pull, layout, photos: filled.slice(0, need), ...(spare.length && { spare }) };
}

/** 새 사진을 넣는다. 가로 사진이면 세로 배치를 가로 배치로 바꿔 덜 잘리게 한다. */
export function placePhoto(chapter, index, photo) {
  const photos = chapter.photos.map((p, i) => (i === index ? photo : p));
  const layout = chapter.layout === 'tall' && isWide(photo) ? 'wide' : chapter.layout === 'wide' && !isWide(photo) ? 'tall' : chapter.layout;
  return { ...chapter, photos, layout };
}

const actOf = (c) => c.act?.trim() ?? '';
/**
 * 이야기를 한 칸 앞(-1)이나 뒤(1)로 옮긴다. 장 제목은 이야기가 아니라 자리에 붙어 있다.
 * 장의 경계에서는 먼저 옆 장으로 넘어간다. 옮길 곳이 없으면 null.
 */
export function moveStory(chapters, i, by) {
  const titled = chapters.map(actOf), bare = chapters.map(({ act: _, ...c }) => c);
  const build = (list, acts) => list.map((c, k) => (acts[k] ? { ...c, act: acts[k] } : c));
  const crossing = by < 0 ? i : i + 1; // 이 자리에서 장이 시작하면 경계를 넘는 것
  if (crossing > 0 && crossing < chapters.length && titled[crossing]) {
    const shifted = crossing - by; // 앞 장으로 들어가면 경계가 한 칸 뒤로, 뒷장으로 들어가면 한 칸 앞으로
    const start = by < 0 ? i : titled.findLastIndex((t, k) => t && k <= i);
    // 이야기가 하나뿐인 장은 비울 수 없으니 자리만 맞바꾼다.
    const alone = by < 0 ? shifted >= chapters.length || Boolean(titled[shifted]) : start === i;
    if (!alone) return { chapters: build(bare, titled.map((t, k) => (k === shifted ? titled[crossing] : k === crossing ? '' : t))), at: i };
  }
  const to = i + by;
  if (to < 0 || to >= chapters.length) return null;
  return { chapters: build(bare.map((c, k) => (k === i ? bare[to] : k === to ? bare[i] : c)), titled), at: to };
}

/** 되돌리기 기록 */
export const startHistory = (now) => ({ past: [], now, future: [] });
export const pushHistory = (h, next, limit = 200) => ({ past: [...h.past, h.now].slice(-limit), now: next, future: [] });
export const undo = (h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1), future: [h.now, ...h.future] } : h);
export const redo = (h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h);
