import * as W from '../../../../layout.js';
import { sites } from '../../b/ironA-site.js';
import { views, seen } from '../../../foliage/j7/geo.js';
import { hash3, clamp } from '../../iron-mesh.js';

function jointsOf(s) {
  if (s.kind === 'gallery')
    return {
      foot: 0.08,
      base: 0.72,
      shaft: 0.72 + 0.082 * 0.9 * 1.5,
      mid: 1.92,
      lip: 1.92 - 0.05,
      head: s.spring - 0.145,
      r: 0.082,
      pr: 0.11,
    };
  const d1 = Math.max(s.y0 + 0.55, 1.05) - 0.2,
    y = d1 + 0.09 + 0.088 * 0.8 * 1.5,
    mid = (y + s.H - 0.4) / 2;
  return { foot: s.y0 + 0.04, base: d1 + 0.05, shaft: y, mid, lip: mid - 0.008, head: s.H - 0.4, r: 0.088, pr: 0.11 };
}

const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function columnMarks() {
  let V = [];
  try {
    V = views(3);
  } catch {}
  return sites().map((s, i) => {
    const J = jointsOf(s),
      h = (k) => (hash3(s.id, k, 911) & 0xffff) / 65535;
    const e = 0.3,
      gx = W.pathSD(s.x - e, s.z) - W.pathSD(s.x + e, s.z),
      gz = W.pathSD(s.x, s.z - e) - W.pathSD(s.x, s.z + e);
    const walk = Math.atan2(gz, gx),
      reach = 1 - clamp((W.pathSD(s.x, s.z) - 0.3) / 2.2);
    let best = 0,
      eye = walk;
    for (const v of V) {
      if (v.e[2] < -9.25 !== s.z < -9.25) continue;
      const k = seen([v], s.x, 1.3, s.z, 1, 0) * (v.tv < 0.3 ? 0.6 : 1);
      if (k > best) {
        best = k;
        eye = Math.atan2(v.e[2] - s.z, v.e[0] - s.x);
      }
    }
    const d = wrapA(walk - eye),
      face = best > 0 ? eye + clamp(d, -0.25, 0.25) : walk;
    const side = Math.abs(d) > 0.1 ? Math.sign(d) : h(1) < 0.5 ? -1 : 1;
    let wet = W.moisture ? W.moisture(s.x, s.z) : 0.4;
    for (const L of W.LEAKS || [])
      if (L.p && L.p[1] > s.g + 1)
        wet += (L.strength || 0.5) * Math.exp(-((Math.hypot(L.p[0] - s.x, L.p[2] - s.z) / ((L.r || 0.5) + 1)) ** 2));
    const gal = s.kind === 'gallery',
      marks = [];
    const c0 = Math.floor(h(3) * 3),
      c2 = 3 + Math.floor(h(8) * 3),
      more = 0.15 * clamp(wet - 0.5);
    if (gal) {
      const lo = J.shaft + 0.18,
        hi = J.lip - 0.33;
      const hand = clamp(Math.max(s.g + 1.3, 1.4) + (h(2) - 0.5) * 0.16, lo + 0.3, hi);
      marks.push([face + side * 0.1, hand, c0, 1.4]);
      if (reach > 0.4 || h(4) < 0.4)
        marks.push([face - side * 0.45, Math.max(lo - 0.04, hand - 0.36 - h(6) * 0.08), (c0 + 1) % 3, 0.95]);
      else marks.push([0, -10, 0, 1]);
      marks.push([face - side * 0.25, h(7) < 0.3 ? J.head : J.lip, c2, 1.4 + more]);
      marks.push([face + side * 0.15, Math.max(J.foot, s.g) + 0.3, 6 + (i & 1), 1.3]);
    } else {
      const open = wrapA(Math.atan2(0, -2.5 - s.x) - face) < 0 ? -1 : 1;
      marks.push([face + open * 0.12, J.shaft + 0.13, 0, 1.15]);
      marks.push([0, -10, 0, 1]);
      marks.push([face + open * 0.5, J.lip, 5, 1.1 + more * 0.5]);
      marks.push([face + open * 0.75, J.foot + 0.3, 6, 1.1]);
    }
    return { x: s.x, z: s.z, g: gal ? s.g : s.y0, r: J.r, marks };
  });
}
