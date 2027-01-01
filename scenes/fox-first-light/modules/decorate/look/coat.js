import { cl, ss, mix, gs, hyp, lum, hash, vn, cell, layer } from './util.js';
import { crown } from './paws.js';
import { COAT } from './params.js';

export function coatChannels(X, legs, on = () => true) {
  const { nc, K, C, B, sv, dom, part, len } = X,
    Q = COAT;
  const ch = new Float32Array(4 * nc),
    ch2 = new Float32Array(4 * nc),
    reg = new Uint8Array(nc);
  const kind = B.map((b) =>
    /^tail/.test(b.name)
      ? 9
      : /^ear|^eye/.test(b.name)
        ? 8
        : /^(head|jaw)/.test(b.name)
          ? 7
          : /_(mc|mt|toe)/.test(b.name)
            ? 3
            : /_(rad|tib)/.test(b.name)
              ? 2
              : /^neck/.test(b.name)
                ? 1
                : 0,
  );
  const legOf = B.map((b) => {
    const i = ['FR', 'FL', 'HR', 'HL'].indexOf(b.name.slice(0, 2));
    return b.name[2] === '_' ? i : -1;
  });
  const c1 = {},
    c2 = {};
  const cache = new Map();
  const coarse = (x, y, z) => {
    const ix = Math.floor(x * 100),
      iy = Math.floor(y * 100),
      iz = Math.floor(z * 100),
      key = (ix + 128) * 65536 + (iy + 128) * 256 + iz + 128;
    let c = cache.get(key);
    if (!c) {
      const a = (ix + 0.5) / 100,
        b = (iy + 0.5) / 100,
        d = (iz + 0.5) / 100;
      c = [
        vn(a * 22, b * 22, d * 22, 1) * 0.012,
        vn(a * 22, b * 22, d * 22, 2) * 0.012,
        0.8 + 0.4 * (0.5 + 0.8 * vn(a * 9, b * 9, d * 9, 3)),
      ];
      cache.set(key, c);
    }
    return c;
  };
  const L = layer(X, 'lkTuft'),
    doT = on('lkTuft');
  for (let s = 0; s < nc; s++) {
    const b = dom[sv[s]],
      kd = kind[b];
    if (kd >= 8) continue;
    const r = 3 * K * s,
      x = C.pos[r],
      y = C.pos[r + 1],
      z = C.pos[r + 2],
      e = r + 3 * (K - 1);
    const nx = C.nrm[3 * s],
      ny = C.nrm[3 * s + 1],
      nz = C.nrm[3 * s + 2];
    const cr = C.color[r + 6],
      cg = C.color[r + 7],
      cb = C.color[r + 8],
      l = lum(cr, cg, cb),
      mx = Math.max(cr, cg, cb, 1e-4),
      sat = (mx - Math.min(cr, cg, cb)) / mx;
    const rnd = hash(s * 3 + 11) * 2 - 1,
      rnd2 = hash(s * 5 + 17) * 2 - 1,
      o = 4 * s;
    const vx = mix(x, C.pos[e], 0.7),
      vy = mix(y, C.pos[e + 1], 0.7),
      vz = mix(z, C.pos[e + 2], 0.7);
    if ((kd === 3 || kd === 2) && y < 0.16) {
      const G = legs[legOf[b]],
        w = (1 - ss(0.06, 0.13, l)) * (1 - ss(0.11, 0.16, y));
      if (w > 0.02) {
        reg[s] = 3;
        const t = (x - G.ball[0]) / G.x1,
          h = y - G.y0,
          ww = (z - G.zc) / G.hw;
        const paw = 1 - ss(0.03, 0.045, h);
        const st = vn(x * 160, y * 45, z * 160, 5) * 1.6 + 0.5 * vn(x * 320, y * 110, z * 320, 6);
        const toe = ss(0.25, 0.6, t) * paw * ss(-0.4, 0.3, ny);
        const cr_ = mix(0.6, crown(ww), ss(0.5, 0.8, t));
        ch[o] = cl(st, -1, 1);
        ch[o + 1] = w;
        ch[o + 2] = toe * (cr_ * 1.6 - 0.6);
        ch[o + 3] = paw;
        continue;
      }
    }
    const pale = ss(0.18, 0.45, l) * (1 - ss(0.35, 0.7, sat));
    const chest = ss(0.11, 0.16, x) * (1 - ss(0.27, 0.33, x)) * ss(0.19, 0.23, y) * (1 - ss(0.335, 0.365, y));
    if (kd === 7 && part[sv[s]] === 0) {
      reg[s] = 4;
      const E = X.spec.eyes[z * X.spec.eyes[0].center[2] >= 0 ? 0 : 1].center;
      const ux = x - E[0] - 0.008,
        uy = y - E[1] + 0.004,
        al = ux * 0.8 - uy * 0.6,
        ac = ux * 0.6 + uy * 0.8;
      const tear =
        ss(-0.002, 0.006, al) * (1 - ss(0.015, 0.035, al)) * gs(ac, 0, 0.0045) * ss(0.008, 0.016, Math.abs(z));
      ch[o] = cl(vn(vx * 120, vy * 260, vz * 260, 41) * 1.8 + rnd * 0.4, -1, 1);
      ch[o + 1] = 1 - ss(0.25, 0.75, sat);
      ch[o + 2] = tear;
      ch[o + 3] = ss(0.25, 0.3, x);
      if (!(pale > 0.15 && chest > 0.05)) continue;
      ch2[o] = ch[o];
      ch2[o + 1] = ch[o + 1];
      ch2[o + 2] = ch[o + 2];
      ch2[o + 3] = ch[o + 3];
    }
    if (pale > 0.15 && chest > 0.05 && part[sv[s]] === 0) {
      reg[s] = 2;
      const wx = vn(x * 30, y * 30, z * 30, 21) * 0.01;
      cell((vx + wx) / 0.013, vy / 0.024, (vz + wx) / 0.013, 31, c1);
      const lay = cl(c1.dy * 1.6, -1, 1);
      const soft = vn(vx * 45, vy * 30, vz * 45, 33) * 1.6;
      const tone = (hash(c1.id + 1) * 2 - 1) * 0.45 + lay * 0.5 + soft * 0.6 + rnd * 0.2;
      ch[o] = cl(tone, -1, 1);
      ch[o + 1] = pale * chest;
      ch[o + 2] = rnd2;
      ch[o + 3] = cl((vy - 0.21) / 0.14);
      continue;
    }
    if (kd === 7) continue;
    const trunk =
      ss(0.15, 0.21, y) *
      (1 - ss(0.2, 0.26, x)) *
      ss(-0.27, -0.22, x) *
      ss(0.06, 0.12, l) *
      (1 - pale) *
      ss(0.012, 0.022, len[s]);
    if (trunk < 0.02) continue;
    reg[s] = 1;
    const [wx, wy, drift] = coarse(x, y, z);
    const px = vx + wx,
      py = vy + wy;
    const along = -(px + py) * 0.7071,
      across = (py - px) * 0.7071;
    const A = Q.tuftL,
      W = Q.tuftW;
    cell(along / A, across / W, vz / (W * 1.3), 11, c1);
    cell(along / (A * 2.4), across / (W * 2.6), vz / (W * 3), 12, c2);
    const t1 = hash(c1.id + 7) * 2 - 1,
      t2 = hash(c2.id + 7) * 2 - 1;
    const gap = (1 - ss(0.0, 0.22, c1.edge)) * (hash(c1.id + 9) < 0.6 ? 1 : 0.3);
    const tone = (0.7 * t1 + 0.22 * t2 + 0.7 * rnd) * drift - 0.4 * gap + 0.08;
    const rear = 1 - ss(-0.12, 0.1, x),
      top = ss(0.0, 0.7, ny);
    ch[o] = cl(tone, -1, 1);
    ch[o + 1] = trunk * mix(Q.front, 1, Math.max(rear, top * 0.8));
    ch[o + 2] = cl((hash(c1.id + 8) * 2 - 1) * 0.7 + rnd2 * 0.4, -1, 1);
    const g = doT ? trunk * Q.gather : 0;
    if (g > 0.01) {
      const da = c1.dx * A,
        dc = c1.dy * W,
        dz = c1.dz * W * 1.3;
      let gx = -(da + dc) * 0.7071,
        gy = (dc - da) * 0.7071,
        gz = dz;
      const dn = gx * nx + gy * ny + gz * nz;
      gx -= nx * dn;
      gy -= ny * dn;
      gz -= nz * dn;
      const pull = g * (0.5 + 0.8 * hash(c1.id + 3));
      const lift = (hash(c1.id + 5) * 2 - 1) * Q.lift * len[s] * trunk;
      const sw = (hash(c1.id + 6) * 2 - 1) * Q.sway * len[s] * trunk;
      for (let i = 1; i < K; i++) {
        const t = i / (K - 1),
          k = t * t * pull,
          q = r + 3 * i;
        L.sD[q] = gx * k * 0.4 + nx * lift * t - 0.7071 * sw * t * t;
        L.sD[q + 1] = gy * k * 0.4 + ny * lift * t + 0.7071 * sw * t * t;
        L.sD[q + 2] = gz * k * 0.4 + nz * lift * t;
      }
    }
  }
  const Fu = layer(X, 'lkFull');
  if (on('lkFull'))
    for (let s = 0; s < nc; s++) {
      const kd = kind[dom[sv[s]]];
      if (kd >= 3 || part[sv[s]]) continue;
      const r = 3 * K * s,
        y = C.pos[r + 1],
        w = ss(0.14, 0.22, y) * ss(0.012, 0.025, len[s]);
      if (w < 0.02) continue;
      const nx = C.nrm[3 * s],
        ny = C.nrm[3 * s + 1],
        nz = C.nrm[3 * s + 2];
      for (let i = 1; i < K; i++) {
        const q = r + 3 * i,
          px = C.pos[q] - C.pos[r],
          py = C.pos[q + 1] - C.pos[r + 1],
          pz = C.pos[q + 2] - C.pos[r + 2];
        const h = Math.max(0, px * nx + py * ny + pz * nz) * Q.full * w,
          g = Q.fullLen * w;
        Fu.sD[q] = px * g + nx * h;
        Fu.sD[q + 1] = py * g + ny * h;
        Fu.sD[q + 2] = pz * g + nz * h;
      }
    }
  const Tl = layer(X, 'lkTail');
  if (on('lkTail'))
    for (let s = 0; s < nc; s++) {
      const b = dom[sv[s]];
      if (kind[b] !== 9) continue;
      const r = 3 * K * s,
        tx = C.pos[r],
        w = ss(-0.225, -0.26, tx) * (Q.tail + Q.tailRoot * gs(tx, -0.275, 0.05));
      if (w < 0.01) continue;
      const nx = C.nrm[3 * s],
        ny = C.nrm[3 * s + 1],
        nz = C.nrm[3 * s + 2];
      for (let i = 1; i < K; i++) {
        const q = r + 3 * i,
          h =
            Math.max(
              0,
              (C.pos[q] - C.pos[r]) * nx + (C.pos[q + 1] - C.pos[r + 1]) * ny + (C.pos[q + 2] - C.pos[r + 2]) * nz,
            ) * w;
        Tl.sD[q] = -nx * h;
        Tl.sD[q + 1] = -ny * h;
        Tl.sD[q + 2] = -nz * h;
      }
    }
  const Fa = layer(X, 'lkFace');
  if (on('lkFace'))
    for (let s = 0; s < nc; s++) {
      if (kind[dom[sv[s]]] !== 7 || part[sv[s]]) continue;
      const r = 3 * K * s,
        w = Q.faceFlat * ss(0.29, 0.33, C.pos[r]) * (1 - ss(0.385, 0.4, C.pos[r])) * ss(0.335, 0.355, C.pos[r + 1]);
      if (w < 0.01) continue;
      const nx = C.nrm[3 * s],
        ny = C.nrm[3 * s + 1],
        nz = C.nrm[3 * s + 2];
      for (let i = 1; i < K; i++) {
        const q = r + 3 * i,
          h =
            Math.max(
              0,
              (C.pos[q] - C.pos[r]) * nx + (C.pos[q + 1] - C.pos[r + 1]) * ny + (C.pos[q + 2] - C.pos[r + 2]) * nz,
            ) * w;
        Fa.sD[q] = -nx * h;
        Fa.sD[q + 1] = -ny * h;
        Fa.sD[q + 2] = -nz * h;
      }
    }
  return { ch, ch2, reg, layers: [L, Fu, Tl, Fa].filter((l) => on(l.name)) };
}
