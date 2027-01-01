import { makeCatalog } from './catalog.js';
import { SPECS as BASE, VARIANTS, variantOf } from './specimens.js';
import { GV, GLAYERS } from './grain.js';
const TREES = [
  0, 1, 2, 3, 8, 13, 15, 16, 24, 25, 26, 34, 37, 39, 43, 44, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 66, 67,
  68, 69, 70, 71, 72, 73, 74, 77, 78, 80, 81, 82, 83, 85, 86, 87, 89, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103,
  104, 105, 106, 107, 108, 109, 110, 112, 113, 114, 115, 116, 117, 118, 119, 120, 122, 126, 127, 128, 130, 131, 132,
  133, 134, 135, 136, 137, 138, 139, 140, 142, 144, 147, 148, 149, 151, 152, 153, 154, 156, 158, 159, 160, 162, 163,
  164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180,
];
const MID = [
  17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85, 89, 93, 97, 101, 105, 109, 113, 117, 121, 125,
  129, 133, 137, 141, 145, 149, 153, 157, 161, 165, 169, 173, 177, 181, 185, 189, 193, 197, 245, 249, 253, 257, 261,
  262, 265, 269, 270, 273, 277, 278, 281, 285, 289, 293, 297, 301, 302, 305, 309, 313, 317, 321, 325, 329, 333, 337,
  341, 345, 349, 353, 357, 361, 365, 369, 413, 417, 418, 421, 422, 425, 429, 430, 433, 437, 441, 445, 449, 450, 453,
  457, 461, 465, 466, 469, 473, 477, 481, 485, 489, 493, 497, 561, 565, 569, 573, 577, 581, 585, 589, 593, 594, 597,
  601, 605, 609, 613, 617, 621, 625, 626, 629, 633, 637, 641, 645, 649, 650, 653,
];
let A = null;
const keyOf = (j) => JSON.stringify(j);
export function prebuildTrees(layout, count = 2) {
  if (count > 0) return;
  if (A || typeof Worker === 'undefined' || (navigator.hardwareConcurrency || 2) < 4) return;
  const sunEl = Math.asin(layout.SUN_DIR[1]),
    cat = makeCatalog(),
    jobs = [];
  const n = BASE.length;
  for (let i = 0; i < n * VARIANTS; i++) {
    const b = BASE[i % n];
    if (i >= n && b.kind !== 'larch' && b.kind !== 'conifer') continue;
    jobs.push({ k: 'spec', spec: variantOf(b, (i / n) | 0), i, sunEl });
  }
  for (const i of TREES) if (cat[i]) jobs.push({ k: 'tree', spec: cat[i], sunEl });
  for (const m of MID) if (cat[m >> 2]) jobs.push({ k: 'tree', spec: { ...cat[m >> 2], mid: m & 3 }, sunEl });
  for (let i = 0; i < GLAYERS / GV; i++) jobs.push({ k: 'grain', from: i * GV, to: (i + 1) * GV });
  const st = (A = { map: new Map(), W: [], next: 0, stop: false });
  const drop = (j) => {
    const e = st.map.get(j.key);
    if (e && !e.done) {
      st.map.delete(j.key);
      e.fail?.();
    }
  };
  const feed = (w) => {
    if (st.stop || st.next >= jobs.length) {
      w.w.terminate();
      w.dead = true;
      return;
    }
    const job = jobs[st.next++],
      key = keyOf(job);
    w.cur = { key, job };
    st.map.set(key, { done: false });
    w.w.postMessage({ ids: [0], jobs: [job] });
  };
  for (let i = 0; i < count; i++) {
    try {
      const w = { w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), cur: null };
      const die = (e) => {
        e?.preventDefault?.();
        w.dead = true;
        w.w.terminate();
        if (w.cur) drop(w.cur);
        w.cur = null;
      };
      w.w.onmessage = ({ data }) => {
        if (data.err) return die();
        if (!data.up && w.cur) {
          const e = st.map.get(w.cur.key);
          w.cur = null;
          if (e) {
            e.done = true;
            e.r = data.rs[0];
            e.ok?.(e.r);
          }
        }
        feed(w);
      };
      w.w.onerror = w.w.onmessageerror = die;
      st.W.push(w);
    } catch {
      break;
    }
  }
}
export function takeAhead(job) {
  if (!A) return null;
  A.stop = true;
  if (job.k !== 'tree' && job.k !== 'spec' && job.k !== 'grain') return null;
  const k = keyOf(job),
    e = A.map.get(k);
  if (!e || e.taken) return null;
  e.taken = true;
  return e;
}
export function dropAhead() {
  if (!A) return;
  A.stop = true;
  for (const w of A.W) if (!w.dead) w.w.terminate();
  A = null;
}
