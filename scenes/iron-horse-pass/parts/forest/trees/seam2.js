//
//
import { mix, ss, vn } from '../snoise.js';

const hsh = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};
const LIVE = new Set(['larch', 'fir', 'spruce', 'pine']);

//
export function blendSeam(trees, H, cam, Q) {
  const on = Q('f2seam', 1),
    cal = Q('f2cal', 0),
    reachB = Q('f2band', 200);
  if (!on || !cam) return {};
  const NB = 16,
    cols = Array.from({ length: NB }, () => []);
  const colOf = (x) => Math.max(0, Math.min(NB - 1, Math.floor(((x + 1.1) / 2.2) * NB)));
  const list = [];
  for (const t of trees) {
    if (!t.skip && !t.s2) continue;
    const q = cam.proj(t.x, t.y + t.height * 0.6, t.z);
    if (!q || Math.abs(q.x) > 1.25 || q.w > 1300 || Math.abs(q.y) > 1.1) continue;
    list.push([t, q]);
    if (!t.skip && t.height > 8 && q.w > 150) cols[colOf(q.x)].push(q.w);
  }
  const raw = cols.map((c) => {
    c.sort((a, b) => a - b);
    return c.length > 8 ? c[Math.floor(c.length * 0.85)] : 0;
  });
  const ref = raw.map((v, i) => {
    let s = 0,
      n = 0;
    for (let j = -1; j <= 1; j++) {
      const r = raw[i + j];
      if (r) {
        s += r;
        n++;
      }
    }
    return n ? s / n : 390;
  });
  const back = (x) => {
    const f = Math.max(0, Math.min(NB - 1.001, ((x + 1.1) / 2.2) * NB - 0.5)),
      i = f | 0;
    return mix(ref[i], ref[i + 1], f - i);
  };
  let claimed = 0,
    given = 0;
  const cand = [];
  for (const [t, q] of list) {
    const b = back(q.x),
      rag = vn(t.x / 35, t.z / 35, 71) * 45 + vn(t.x / 11, t.z / 11, 72) * 15;
    const d = q.w - b,
      dr = d + rag,
      r = hsh((t.id | 0) * 7 + 3);
    //
    const wm = ss(-280, 0, mix(d, dr, 0.4)),
      wf = 1 - ss(60, 120 + reachB * 2.2, mix(d, dr, 0.4));
    const swap = ss(-60, reachB, dr);
    if (cal) {
      if (t.s2 && d > -110 && LIVE.has(t.species) && t.height > 6) {
        t.s2cal = 1;
        t.s2w = 1;
        if (cal > 1) {
          t.s2 = 0;
          t.skip = true;
          t.radius = t.height * 0.27;
          t.hue ??= 0.45;
        }
      }
      continue;
    }
    if (t.skip) {
      t.s2f = wf;
      if (r >= swap && q.y > -0.9 && LIVE.has(t.species) && t.height > 0) cand.push([t, wm, r - swap]);
      continue;
    }
    t.s2w = wm;
    const fixed = t.hero || t.framing || t.seat;
    if (!fixed && LIVE.has(t.species) && t.height > 7 && r < swap * 0.9 && !t.scrub && !H.gorge?.(t.x, t.z)) {
      t.s2 = 0;
      t.skip = true;
      t.s2f = 1;
      t.radius = t.height * 0.22;
      t.hue = Math.max(0, Math.min(1, t.hue ?? 0.45));
      given++;
    }
  }
  //
  cand.sort((a, b) => b[2] - a[2]);
  for (const [t, wm] of cand.slice(0, 1100)) {
    t.skip = false;
    t.s2 = 2;
    t.s2w = wm;
    t.s2face = cam.az;
    t.crowd = 0.6 + 0.25 * hsh(t.id + 77);
    t.age = 0.5;
    t.radius = t.height * 0.14;
    claimed++;
  }
  return { cands: cand.length, claimed, given, ref: ref.map(Math.round) };
}
