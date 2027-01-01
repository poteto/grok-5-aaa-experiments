import { SWITCHES, PAW } from './params.js';
import { compose, scatter } from './compose.js';

export const LOOK_V4 = 11;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function attachLook(P, spec, params, dev, bufs, ground) {
  const Z = P.look;
  params.tune = { ...SWITCHES, ...params.tune, ...Z?.set };
  if (!Z) return null;
  const names = Z.layers.map((L) => L.name);
  let cur = { ...Z.baked },
    full = null;
  const keep = Z.live ? { mesh: P.mesh, head: P.head, pts: P.pts } : null;
  function refresh() {
    if (!keep) return;
    const tn = params.tune;
    let moved = false;
    for (const k of names) if ((tn[k] || 0) !== cur[k]) moved = true;
    if (!moved) return;
    cur = Object.fromEntries(names.map((k) => [k, tn[k] || 0]));
    const R = compose(Z, cur);
    full ||= { m: new Uint32Array(keep.mesh), h: new Uint32Array(keep.head), p: keep.pts };
    scatter(Z, R, full.m, full.h, full.p);
    dev.queue.writeBuffer(bufs.rest, 0, full.m);
    dev.queue.writeBuffer(bufs.head, 0, full.h);
    dev.queue.writeBuffer(bufs.pts, 0, full.p);
  }
  const B = spec.bones,
    I = Object.fromEntries(B.map((b, i) => [b.name, i]));
  const legs = ['FR', 'FL', 'HR', 'HL'].map((l) => ({
    toe: I[l + '_toe'],
    lo: I[l + (l[0] === 'F' ? '_mc' : '_mt')],
    up: I[l + (l[0] === 'F' ? '_rad' : '_tib')],
  }));
  const tmp = [new Float32Array(16 * B.length), new Float32Array(16 * B.length)];
  const xp = (m, b, p) => {
    const o = 16 * b;
    return [0, 1, 2].map((k) => m[o + k] * p[0] + m[o + 4 + k] * p[1] + m[o + 8 + k] * p[2] + m[o + 12 + k]);
  };
  function squash(m, b, d0, d1) {
    const a = xp(m, b, B[b].head),
      c = xp(m, b, B[b].tail),
      o = 16 * b;
    const ax = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      l2 = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2 || 1;
    const g = ax.map((v) => (v * (d1 - d0)) / l2);
    for (let j = 0; j < 4; j++) {
      const x = m[o + 4 * j],
        y = m[o + 4 * j + 1],
        z = m[o + 4 * j + 2];
      m[o + 4 * j + 1] = y + g[0] * x + g[1] * y + g[2] * z;
    }
    m[o + 13] += d0 - (g[0] * a[0] + g[1] * a[1] + g[2] * a[2]);
  }
  function pose(m, slot) {
    const k = (params.tune.lkLift || 0) * PAW.lift;
    if (!k) return m;
    const out = tmp[slot];
    out.set(m);
    for (const L of legs) {
      const p = xp(m, L.toe, B[L.toe].head),
        h = p[1] - ground(p[0], p[2]);
      const d = k * (1 - ss(-0.01, 0.05, h)) * ss(-0.14, -0.08, h);
      if (d < 1e-4) continue;
      out[16 * L.toe + 13] += d;
      squash(out, L.lo, d * 0.5, d);
      squash(out, L.up, 0, d * 0.5);
    }
    return out;
  }
  function uniforms(uf, base, on) {
    const tn = params.tune,
      g = (k) => (on ? tn[k] || 0 : 0),
      o = base * 4;
    uf.set([g('lkSock') * (tn.lkSockK ?? 1), g('lkChest'), g('lkFlank'), g('lkGriz') * (tn.lkGrizK ?? 1)], o);
    uf.set([tn.lkChestK ?? 1, tn.lkChestG ?? 1, tn.lkFlankG ?? 1, tn.lkGrizG ?? 1], o + 4);
    uf.set([g('lkHead'), g('lkEye'), g('lkPaw'), g('lkFace')], o + 8);
    uf.set([0, tn.lkFlankK ?? 1, tn.lkEyeK ?? 1, tn.lkChestW ?? 1], o + 12);
    uf.set(
      [
        tn.lkFlankHueG,
        tn.lkFlankHueB,
        tn.lkFlankMix,
        0,
        tn.lkGrizWin,
        tn.lkGrizBias,
        tn.lkGrizDesat,
        tn.lkGrizSat,
        tn.lkChestMid,
        tn.lkChestForm,
        tn.lkChestTex,
        tn.lkSockAmt,
        tn.lkFlankBelly,
        tn.lkFlankRef,
        tn.lkChestSmooth,
        tn.lkSockLo,
        tn.lkGrizDark,
        tn.lkGrizLight,
        tn.lkChestBody,
        tn.lkChestThroat,
        tn.lkFaceCrisp,
        tn.lkFaceTear,
        tn.lkFaceRuff,
        tn.lkFaceWhite,
        tn.lkFaceForm,
        tn.lkFaceSat,
        tn.lkFaceGain,
        0,
      ],
      o + 16,
    );
    (spec.eyes || []).slice(0, 2).forEach((e, i) => {
      const q = (21 + i * 9) * 4;
      let c = [...e.center],
        sz = 1,
        up = 1,
        dn = 1,
        pu = 1,
        ir = 1,
        gn = 1,
        hue = [1, 1, 1];
      for (const L of Z.layers) {
        const k = cur[L.name] || 0,
          E = L.eyes?.[i];
        if (!k || !E) continue;
        if (E.d) c = c.map((v, j) => v + k * E.d[j]);
        const f = (v) => (v == null ? 1 : Math.max(0.3, 1 + k * (v - 1)));
        sz *= f(E.size);
        up *= f(E.up);
        dn *= f(E.down);
        pu *= f(E.pupil);
        ir *= f(E.iris);
        gn *= f(E.gain);
        if (E.hue) hue = hue.map((v, j) => v * f(E.hue[j]));
      }
      uf.set(c, q);
      uf[q + 3] = e.radius * sz;
      uf[q + 11] = e.depth * sz;
      uf[q + 15] = (e.bulge || 0) * sz;
      uf[q + 7] = e.irisR * ir * sz;
      uf[q + 21] = e.pupil[1] * sz;
      uf.set(
        e.iris.map((v, j) => v * gn * hue[j]),
        q + 12,
      );
      uf.set(
        (e.irisOuter || e.iris).map((v) => v * gn),
        q + 16,
      );
      uf[q + 20] = e.pupil[0] * pu * sz;
      uf[q + 31] = e.open.up * up;
      uf[q + 32] = e.open.down * dn;
    });
  }
  const blink = (b, s) => {
    const k = (params.tune.lkFace || 0) * (params.tune.lkSquint || 0);
    return k && b[0] < 0.85 && (s.shake || 0) > 0.05
      ? [b[0] * (1 - k * ss(0.05, 0.4, s.shake)), b[1] * (1 - k * ss(0.05, 0.4, s.shake)), b[2]]
      : b;
  };
  return { refresh, pose, uniforms, blink, ms: Z.ms };
}
