import { BONES, BI, SOLE_Y } from '../../creature/rig.js';
import { PADS } from '../../creature/secondary.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
const REG = BONES.map((b) =>
  /^(neck|throat|head|jaw|eye)/.test(b.name)
    ? 1
    : /^(thigh|shin|foot|toes)/.test(b.name)
      ? 2
      : b.name.startsWith('tail')
        ? 3
        : 0,
);
const PADOF = BONES.map((b, i) => {
  for (let j = 0; j < 4; j++) {
    const q = PADS[j];
    if (j < 2 ? i >= q - 2 && i <= q : i >= q - 1 && i <= q + 13) return j + 1;
  }
  return 0;
});
const T0 = BONES[BI.tail1].head[2],
  TL = BONES[BI.tail1].tail[2] - T0;
const B_AX = BONES.map((b) => {
  const a = b.head,
    t = b.tail,
    dx = t[0] - a[0],
    dy = t[1] - a[1],
    dz = t[2] - a[2];
  return [a[0], a[1], a[2], dx, dy, dz, 1 / (dx * dx + dy * dy + dz * dz)];
});
const PAD_HEAD = PADS.map((q) => BONES[q].head);

function limbW(bi, j, x, y, z) {
  const q = PADS[j];
  const prox = bi === (j < 2 ? q - 2 : q - 1),
    finger = j >= 2 && bi > q + 1;
  if (!prox && !finger) return 1;
  if (finger && (bi - q - 2) % 3) return 0;
  const B = B_AX[bi];
  const u = ((x - B[0]) * B[3] + (y - B[1]) * B[4] + (z - B[2]) * B[5]) * B[6];
  return prox ? smooth(0, 1, u) : 1 - smooth(0.1, 1, u);
}

export function mergeMeshes(list) {
  let n = 0,
    ni = 0;
  for (let l = 0; l < list.length; l++) {
    n += list[l].count;
    ni += list[l].index.length;
  }
  const src = new Float32Array(n * 16),
    srcU = new Uint32Array(src.buffer),
    att = new Float32Array(n * 20),
    idx = new Uint32Array(ni),
    def = new Float32Array(n * 4);
  let o = 0,
    oi = 0;
  for (let l = 0; l < list.length; l++) {
    const m = list[l],
      cnt = m.count,
      pos = m.pos,
      nrm = m.nrm,
      bones = m.bones,
      weights = m.weights;
    const ext = m.ext,
      soft = m.soft,
      a0 = m.attr0,
      a1 = m.attr1,
      a2 = m.attr2,
      mind = m.index;
    if (m.def) def.set(m.def, o * 4);
    for (let i = 0; i < cnt; i++) {
      const s = (o + i) * 16,
        a = (o + i) * 20,
        i3 = i * 3,
        i4 = i * 4;
      const X_ = pos[i3],
        Y_ = pos[i3 + 1],
        Z_ = pos[i3 + 2];
      src[s] = att[a] = X_;
      src[s + 1] = att[a + 1] = Y_;
      src[s + 2] = att[a + 2] = Z_;
      src[s + 4] = att[a + 4] = nrm[i3];
      src[s + 5] = att[a + 5] = nrm[i3 + 1];
      src[s + 6] = att[a + 6] = nrm[i3 + 2];
      if (ext) {
        const i2 = i * 2;
        att[a + 3] = ext[i2];
        att[a + 7] = ext[i2 + 1];
      }
      if (soft) {
        const i2 = i * 2;
        src[s + 3] = soft[i2];
        src[s + 7] = soft[i2 + 1];
      }
      const w0 = weights[i4],
        w1 = weights[i4 + 1],
        w2 = weights[i4 + 2],
        w3 = weights[i4 + 3];
      const tot = w0 + w1 + w2 + w3,
        invTot = 1 / (tot || 1);
      let o0 = 0,
        o1 = 1,
        o2 = 2,
        o3 = 3;
      let v0 = w0,
        v1 = w1,
        v2 = w2,
        v3 = w3,
        t;
      if (v1 > v0) {
        t = v0;
        v0 = v1;
        v1 = t;
        t = o0;
        o0 = o1;
        o1 = t;
      }
      if (v3 > v2) {
        t = v2;
        v2 = v3;
        v3 = t;
        t = o2;
        o2 = o3;
        o3 = t;
      }
      if (v2 > v0) {
        t = v0;
        v0 = v2;
        v2 = t;
        t = o0;
        o0 = o2;
        o2 = t;
      }
      if (v3 > v1) {
        t = v1;
        v1 = v3;
        v3 = t;
        t = o1;
        o1 = o3;
        o3 = t;
      }
      if (v2 > v1) {
        t = v1;
        v1 = v2;
        v2 = t;
        t = o1;
        o1 = o2;
        o2 = t;
      }
      if (v0 === v1 && o0 > o1) {
        t = o0;
        o0 = o1;
        o1 = t;
      }
      if (v1 === v2 && o1 > o2) {
        t = o1;
        o1 = o2;
        o2 = t;
      }
      if (v2 === v3 && o2 > o3) {
        t = o2;
        o2 = o3;
        o3 = t;
      }
      if (v0 === v1 && o0 > o1) {
        t = o0;
        o0 = o1;
        o1 = t;
      }
      if (v1 === v2 && o1 > o2) {
        t = o1;
        o1 = o2;
        o2 = t;
      }
      if (v0 === v1 && o0 > o1) {
        t = o0;
        o0 = o1;
        o1 = t;
      }
      const b0 = bones[i4],
        b1 = bones[i4 + 1],
        b2 = bones[i4 + 2],
        b3 = bones[i4 + 3];
      const dom = bones[i4 + o0];
      let r1 = 0,
        r2 = 0,
        r3 = 0;
      let pad = PADOF[dom],
        pw = 0,
        lw = 0;
      const nw0 = w0 * invTot,
        nw1 = w1 * invTot,
        nw2 = w2 * invTot,
        nw3 = w3 * invTot;
      const rg0 = REG[b0];
      if (rg0 === 1) r1 += nw0;
      else if (rg0 === 2) r2 += nw0;
      else if (rg0 === 3) r3 += nw0;
      const rg1 = REG[b1];
      if (rg1 === 1) r1 += nw1;
      else if (rg1 === 2) r2 += nw1;
      else if (rg1 === 3) r3 += nw1;
      const rg2 = REG[b2];
      if (rg2 === 1) r1 += nw2;
      else if (rg2 === 2) r2 += nw2;
      else if (rg2 === 3) r3 += nw2;
      const rg3 = REG[b3];
      if (rg3 === 1) r1 += nw3;
      else if (rg3 === 2) r2 += nw3;
      else if (rg3 === 3) r3 += nw3;
      const p0 = PADOF[b0];
      if (!pad && p0 && nw0 > 0) pad = p0;
      if (pad && p0 === pad && nw0 > 0) {
        pw += nw0;
        lw += nw0 * limbW(b0, pad - 1, X_, Y_, Z_);
      }
      const p1 = PADOF[b1];
      if (!pad && p1 && nw1 > 0) pad = p1;
      if (pad && p1 === pad && nw1 > 0) {
        pw += nw1;
        lw += nw1 * limbW(b1, pad - 1, X_, Y_, Z_);
      }
      const p2 = PADOF[b2];
      if (!pad && p2 && nw2 > 0) pad = p2;
      if (pad && p2 === pad && nw2 > 0) {
        pw += nw2;
        lw += nw2 * limbW(b2, pad - 1, X_, Y_, Z_);
      }
      const p3 = PADOF[b3];
      if (!pad && p3 && nw3 > 0) pad = p3;
      if (pad && p3 === pad && nw3 > 0) {
        pw += nw3;
        lw += nw3 * limbW(b3, pad - 1, X_, Y_, Z_);
      }
      if (pad) {
        const c = PAD_HEAD[pad - 1];
        if (pad < 3) pw *= smooth(0.9, 0.6, Y_ - SOLE_Y);
        else {
          const dx = X_ - c[0],
            dy = Y_ - c[1],
            dz = Z_ - c[2];
          pw *= smooth(1.9, 1.4, Math.sqrt(dx * dx + dy * dy + dz * dz));
        }
      }
      const br1 = byte(r1);
      const c0 = pw + lw > 0.01 ? pad + 256 * byte(pw * 1.5) + 65536 * byte(lw) : 0;
      const c1 = br1;
      const c2 = Math.min(byte(r2), 255 - br1);
      const c3 = r3 > 0.01 ? Math.round(Math.min(13, Math.max(0, (Z_ - T0) / TL - 0.5)) * 16) + 256 * byte(r3) : 0;
      srcU[s + 8] = (bones[i4 + o0] + c0 * 256) >>> 0;
      srcU[s + 9] = (bones[i4 + o1] + c1 * 256) >>> 0;
      srcU[s + 10] = (bones[i4 + o2] + c2 * 256) >>> 0;
      srcU[s + 11] = (bones[i4 + o3] + c3 * 256) >>> 0;
      src[s + 12] = v0 * invTot;
      src[s + 13] = v1 * invTot;
      src[s + 14] = v2 * invTot;
      src[s + 15] = v3 * invTot;
      att[a + 8] = a0[i4];
      att[a + 9] = a0[i4 + 1];
      att[a + 10] = a0[i4 + 2];
      att[a + 11] = a0[i4 + 3];
      att[a + 12] = a1[i4];
      att[a + 13] = a1[i4 + 1];
      att[a + 14] = a1[i4 + 2];
      att[a + 15] = a1[i4 + 3];
      att[a + 16] = a2[i4];
      att[a + 17] = a2[i4 + 1];
      att[a + 18] = a2[i4 + 2];
      att[a + 19] = a2[i4 + 3];
    }
    const len = mind.length;
    for (let i = 0; i < len; i++) idx[oi + i] = mind[i] + o;
    o += cnt;
    oi += len;
  }
  return { n, src, att, idx, def };
}

export function collectTransfer(root) {
  const move = new Set(),
    seen = new Set();
  const walk = (v) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (ArrayBuffer.isView(v)) {
      if (v.buffer instanceof ArrayBuffer) move.add(v.buffer);
      return;
    }
    if (v instanceof ArrayBuffer) {
      move.add(v);
      return;
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) walk(v[i]);
      return;
    }
    if (v instanceof Map) {
      for (const e of v.values()) walk(e);
      return;
    }
    for (const k of Object.keys(v)) walk(v[k]);
  };
  walk(root);
  return [...move];
}
