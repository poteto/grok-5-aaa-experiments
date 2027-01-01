//
import { MAT, SHAPE, CL, rng, clamp, dot, mad, add, mul, sub, UP } from './kit.js';
import { targetEyes } from './site.js';

export const TPL0 = 32;
let LIB = null;
export const timberLib = () => LIB;

export async function loadTimber() {
  if (LIB) return LIB;
  try {
    const url = new URL('../../assets/works-timber.bin', import.meta.url);
    let buf;
    if (url.protocol === 'file:') {
      const spec = 'node:fs';
      const fs = await import(/* @vite-ignore */ spec);
      const b = fs.readFileSync(url);
      buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    } else {
      const r = await fetch(url);
      if (!r.ok) return null;
      buf = await r.arrayBuffer();
    }
    const dv = new DataView(buf),
      n = dv.getUint32(0, true),
      parts = [];
    let o = 4 + 4 * n;
    for (let i = 0; i < n; i++) {
      const s = dv.getUint32(4 + 4 * i, true);
      parts.push(new Uint8Array(buf, o, s));
      o += s;
    }
    const raw = await new Response(
      new Blob([parts[0]]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    const hl = new DataView(raw).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, hl)));
    const body = raw.slice(4 + hl);
    const kinds = {};
    const meshes = head.map((e, i) => {
      (kinds[e.kind] ||= []).push(TPL0 + i);
      return e.lods.map(([off, nv, ni]) => {
        const q = new Int16Array(body, off, nv * 8),
          u = new Uint8Array(body, off, nv * 16),
          s8 = new Int8Array(body, off, nv * 16);
        const v = new Float32Array(nv * 16);
        for (let k = 0; k < nv; k++) {
          const a = k * 8,
            b = k * 16,
            w = k * 16;
          v[w] = q[a] / 32767;
          v[w + 1] = q[a + 1] / 16000;
          v[w + 2] = q[a + 2] / 16000;
          v[w + 3] = 0;
          v[w + 4] = s8[b + 10] / 127;
          v[w + 5] = s8[b + 11] / 127;
          v[w + 6] = s8[b + 12] / 127;
          v[w + 7] = u[b + 14] / 255;
          v[w + 8] = 3;
          v[w + 9] = u[b + 15] / 255;
          v[w + 10] = u[b + 13];
          v[w + 11] = q[a + 3] / 10000;
          v[w + 12] = q[a + 4] / 10000;
        }
        return { v, i: Uint32Array.from(new Uint16Array(body, off + nv * 16, ni)), n: nv };
      });
    });
    const gz = (p) => p[0] === 0x1f && p[1] === 0x8b;
    for (const p of parts.slice(1).filter(gz)) {
      const r2 = await new Response(new Blob([p]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const l2 = new DataView(r2).getUint32(0, true),
        h2 = JSON.parse(new TextDecoder().decode(new Uint8Array(r2, 4, l2))),
        b2 = r2.slice(4 + l2);
      for (const e of h2) {
        (kinds[e.kind] ||= []).push(TPL0 + meshes.length);
        const ms = e.lods.map(([off, nv, ni]) => {
          const q = new Int16Array(b2, off, nv * 10),
            u = new Uint8Array(b2, off, nv * 20),
            s8 = new Int8Array(b2, off, nv * 20),
            v = new Float32Array(nv * 16);
          for (let k = 0; k < nv; k++) {
            const a = k * 10,
              b = k * 20,
              w = k * 16;
            v.set(
              [
                q[a] / 32767,
                q[a + 1] / 16000,
                1,
                q[a + 2] / 1e4,
                s8[b + 10] / 127,
                s8[b + 11] / 127,
                s8[b + 12] / 127,
                u[b + 14] / 255,
                4,
                u[b + 15] / 255,
                u[b + 13],
                q[a + 3] / 1e4,
                q[a + 4] / 1e4,
                0,
                0,
                0,
              ],
              w,
            );
          }
          return { v, i: Uint32Array.from(new Uint16Array(b2, off + nv * 20, ni)), n: nv };
        });
        ms.aspect = e.aspect;
        meshes.push(ms);
      }
    }
    let images = null;
    if (typeof createImageBitmap !== 'undefined')
      images = await Promise.all(
        parts
          .slice(1)
          .filter((p) => !gz(p))
          .map((p) =>
            createImageBitmap(new Blob([p], { type: 'image/webp' }), {
              premultiplyAlpha: 'none',
              colorSpaceConversion: 'none',
            }),
          ),
      );
    LIB = { meshes, kinds, images };
  } catch (e) {
    console.warn('works timber', e?.message || e);
    LIB = null;
  }
  return LIB;
}

/*                                                                                                                       */
export function dressTimber(W) {
  if (!LIB) return;
  if (W.frame?.dress) return W.frame.dress();
  const eye = targetEyes(),
    K = LIB.kinds;
  if (W.frame.C) {
    W.heroAt = W.frame.C(-24, 0, -8);
    W.heroEye = W.frame.C(-15, 26.5, -19.6);
  }
  const cand = [];
  const kindOf = (p) => {
    if (p.form === 'corbel') return 'corbel';
    const r = p.hy / p.hz;
    if (Math.min(p.hy, p.hz) > 0.13 && r > 0.6 && r < 1.65) return 'heavy';
    return r < 1 ? 'plank' : 'beam';
  };
  for (const p of W.parts) {
    if (!p.hero || p.mat !== MAT.WOOD || p.shape !== SHAPE.BOX || p.role === 'proxy' || p.cl === CL.FARONLY) continue;
    if (p.L < 1.0 || Math.max(p.hy, p.hz) < 0.1 || p.role === 'plank' || p.role === 'guard') continue;
    const e = eye(p.c, p.L / 2);
    if (!e || e.m > 0.04) continue;
    const R = rng(Math.floor(p.seed * 1e6) + 11);
    const kind = kindOf(p);
    p.kind = kind;
    p.seen = e.m;
    //
    p.lite = (p.inner && p.role !== 'post' && p.role !== 'batter') || e.m > 0.03 || (p.inner && R() < 0.5);
    if (W.frame.tone) {
      //
      if (
        p.role === 'web' ||
        (W.frame.lOf(p.c) < -0.5 && W.frame.lOf(p.o) < -0.3 && W.frame.lOf(mad(p.o, p.ax, p.L)) < -0.3)
      )
        continue;
      if (p.inner || p.L < 2.5 || p.role === 'sway') p.lite = true;
    }
    if (kind === 'plank' && dot(p.ay, e.eye) < -0.2 && !p.flat) p.lite = true;
    p.tpl = R.pick(K[kind]);
    p.flip = kind !== 'corbel' && R() < 0.5 && !W.frame.tone;
    if (kind !== 'corbel' && !p.camp && !p.twin && e.m < 0.03 && !p.inner && p.L > 2) {
      const wetRole =
        {
          sill: 1,
          cap: 1,
          girt: 0.8,
          stringer: 0.9,
          brace: 0.7,
          sway: 0.6,
          batter: 0.7,
          strut: 0.6,
          chord: 0.8,
          tie: 0.9,
          diagonal: 0.6,
        }[p.role] || 0;
      if (wetRole) cand.push([(wetRole * (0.5 + (p.damp || 0.4)) * (0.6 + 0.8 * R())) / (0.6 + e.m * 30), p, e]);
    }
  }
  cand.sort((a, b) => b[0] - a[0]);
  const chosen = [];
  for (const [, p, e] of cand) {
    if (chosen.length >= Math.min(W.frame.tone ? 24 : 40, cand.length * 0.14)) break;
    if (chosen.some((q) => Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) < 2.2)) continue;
    chosen.push(p);
    p.tpl = p.H ? p.H.pick(K[p.kind + 'X']) : K[p.kind + 'X'][0];
    p.lite = false;
    p.dmg = 1;
    //
    const low = Math.abs(p.ax[1]) > 0.2 ? p.ax[1] < 0 : dot(p.ax, e.eye) > 0;
    p.flip = !low && !W.frame.tone;
    if (!W.frame.tone) repair(W, p, low ? 1 : 0, e);
  }
  //
  if (W.heroEye)
    for (const p of W.parts) {
      if (!p.tpl) continue;
      const d = Math.hypot(p.c[0] - W.heroEye[0], p.c[1] - W.heroEye[1], p.c[2] - W.heroEye[2]);
      const tucked = p.inner && p.kind !== 'corbel';
      if (d > (p.dmg ? 42 : 36) || (tucked && d > 28)) {
        p.tpl = 0;
        p.dmg = 0;
        continue;
      }
      if (d > 31 && !p.dmg) p.lite = true;
    }
  W.damaged = chosen.filter((p) => p.dmg).length;
}

function repair(W, p, end, e) {
  const at = (d, y = 0, z = 0) => {
    const x = end ? p.L - d : d;
    return [0, 1, 2].map((i) => p.o[i] + p.ax[i] * x + p.ay[i] * y + p.az[i] * z);
  };
  const o = {
    mat: MAT.IRON,
    cl: CL.MID,
    keep: [0.2, 0.8],
    small: 1,
    flex: p.flex,
    s: p.s,
    seed: p.seed,
    hero: 1,
    vis1: Math.max(...(p.vis || [0.8])),
    age: 0.6,
  };
  const band = (d) => {
    //
    const t = 0.012,
      w = 0.07;
    for (const sg of [-1, 1]) {
      W.part(SHAPE.BOX, MAT.IRON, at(d, sg * (p.hy + t), -p.hz - 2 * t), p.az, p.ay, 2 * p.hz + 4 * t, t, w / 2, {
        ...o,
      });
      W.part(SHAPE.BOX, MAT.IRON, at(d, -p.hy, sg * (p.hz + t)), p.ay, p.az, 2 * p.hy, t, w / 2, { ...o });
    }
  };
  if (p.kind === 'plank') {
    //
    const sg = dot(p.ay, e.eye) >= 0 ? 1 : -1,
      N = mul(p.ay, sg);
    for (const d of [0.55, 1.15]) {
      W.part(SHAPE.BOX, MAT.IRON, at(d, sg * (p.hy + 0.01), -p.hz * 0.85), p.az, p.ay, p.hz * 1.7, 0.01, 0.04, {
        ...o,
      });
      for (const z of [-0.55, 0.55])
        W.part(SHAPE.NUT, MAT.IRON, at(d, sg * (p.hy + 0.02), z * p.hz), N, p.ax, 0.03, 0.03, 0.03, {
          ...o,
          cl: CL.TINY,
          keep: [0.1, 0.8],
        });
    }
  } else if (p.kind === 'beam') {
    const sg = dot(p.az, e.eye) >= 0 ? 1 : -1,
      N = mul(p.az, sg);
    for (const d of [0.5, 1.2]) {
      W.part(SHAPE.BOX, MAT.IRON, at(d, -p.hy * 0.85, sg * (p.hz + 0.01)), p.ay, p.az, p.hy * 1.7, 0.01, 0.045, {
        ...o,
      });
      for (const y of [-0.6, 0.6])
        W.part(SHAPE.NUT, MAT.IRON, at(d, y * p.hy, sg * (p.hz + 0.02)), N, p.ax, 0.03, 0.03, 0.03, {
          ...o,
          cl: CL.TINY,
          keep: [0.1, 0.8],
        });
    }
  } else {
    band(0.75);
    if (p.seed > 0.4) band(1.35);
  }
}
