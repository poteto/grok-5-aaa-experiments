import { MAT, rng, noise, fbm, proto, grid, clamp, ss, cat, quad4 } from './kit.js';

export const S = { lod: 1 };
const N = (n, min = 2) => Math.max(min, Math.round(n * S.lod));

export function block(g, o) {
  const {
    w,
    h,
    d = 0.35,
    ch = 0.03,
    rough = 0.012,
    dmg = 0.4,
    seed = 1,
    mat = MAT.GRANITE,
    bend = 0,
    jog = 0,
    joint = 0.014,
    tint = [1, 1, 1],
    margin = 0,
  } = o;
  const R = rng(seed * 31 + 7),
    ox = R() * 100,
    oz = R() * 50;
  g.set(mat, { seed: o.vseed ?? R(), tint });
  const hw = w / 2 - joint / 2,
    y0 = joint / 2,
    H = h - joint;
  const sp = o.sp ?? 0.07;
  const axis = (L, extra = []) => {
    const n = N(L / sp, 2),
      c = Math.min(0.3, ch / L),
      c2 = c + Math.min(0.2, (o.halo ?? 0.07) / L),
      s = [0, c * 0.5, c, c2, 1 - c2, 1 - c, 1 - c * 0.5, 1];
    for (let i = 1; i < n; i++) {
      const v = c + ((1 - 2 * c) * i) / n;
      if (v < c2 + 0.3 / n || v > 1 - c2 - 0.3 / n) continue;
      if (extra.every((e) => Math.abs(e - v) > c * 0.7)) s.push(v);
    }
    return s.concat(extra).sort((a, b) => a - b);
  };
  const j0 = o.jogAt ?? 0.5,
    jw = Math.min(0.2, (Math.abs(jog) * (o.jogRake ?? 0.25)) / H / 2 + 0.01);
  const jprof = (v) => (jog ? jog * (clamp((v - j0 + jw) / (2 * jw)) - 0.5) : 0);
  const us = axis(w),
    vs = axis(h, jog ? [j0 - jw - ch / h, j0 - jw, j0 + jw, j0 + jw + ch / h] : []);
  const chips = [],
    sc = Math.min(1.3, Math.max(0.6, h / 0.65));
  const nc = dmg < 0.2 ? 0 : Math.round(dmg * 2.2 + R() * 0.8);
  for (let i = 0; i < nc; i++) {
    const k = R(),
      size = (0.07 + R() * 0.16) * (0.5 + 0.7 * dmg) * sc;
    let cx,
      cy,
      sx = 1,
      sy = 1;
    if (k < 0.7) {
      cx = R() < 0.5 ? -hw : hw;
      cy = R() < 0.5 ? 0 : H;
      sx = 1 + R();
      sy = 0.8 + R() * 0.5;
    } else {
      cx = (R() - 0.5) * 1.5 * hw;
      cy = R() < 0.65 ? H : 0;
      sx = 1.6 + R();
      sy = 0.8;
    }
    const ck = o.chip ?? 1;
    chips.push({
      cx,
      cy,
      sx: size * sx * 0.8 * ck,
      sy: size * sy * 0.8 * ck,
      depth: Math.min(0.024, size * (0.12 + R() * 0.08)) * ck,
    });
  }
  const crack = dmg > 0.75 && R() < 0.35 ? [(R() - 0.5) * w * 0.6, (R() - 0.5) * 1.2] : null;
  const pits = [];
  if (dmg > 0.3) for (let i = 0; i < dmg * 8; i++) pits.push([(R() - 0.5) * w * 0.8, R() * H, 0.03 + R() * 0.05]);
  const bw = (x, z) => {
    if (!bend) return [x, z];
    const a = x / bend,
      r = bend + z;
    return [Math.sin(a) * r, Math.cos(a) * r - bend];
  };
  const lean = [(R() - 0.5) * (o.lean ?? 0.012), (R() - 0.5) * (o.lean ?? 0.012)];
  const ero = dmg * (o.erode ?? 0.012);
  const surf = (u, v) => {
    const xo = jprof(v),
      x = -hw + 2 * hw * u + xo,
      y = v * H;
    const ex = Math.min(u, 1 - u) * 2 * hw,
      ey = Math.min(v, 1 - v) * H,
      de = Math.min(ex, ey);
    const cw = ch * (0.85 + 0.3 * noise(x * 5 + ox, y * 5, oz)) * (1 + dmg * 0.8);
    const t = clamp(de / cw);
    let z = -ch * (1 + dmg * 0.5) * (1 - t);
    const inner = ss(ch, ch + 0.1, de);
    let rel =
      x * lean[0] +
      (y - H / 2) * lean[1] +
      (rough + ero) * ((fbm(x * 1.7 + ox, y * 2.1, oz, 3) - 0.5) * 1.1) * (0.3 + 0.7 * inner);
    if (margin > 0) {
      const m = ss(margin, margin + 0.09, de + (noise(x * 6 + ox, y * 6, 3.3) - 0.5) * 0.06);
      const q = fbm(x * 2.2 + ox, y * 3.4 + 2, oz, 3),
        rid = 1 - Math.abs(2 * noise(x * 3.5 + ox, y * 6, oz + 4) - 1);
      rel += rough * 1.4 * m * clamp(0.25 + (q - 0.5) * 2.0 + 0.25 * rid) * (0.6 + 0.4 * ss(0, H * 0.4, de));
    }
    z += rel;
    let dmgv = 0;
    for (const c of chips) {
      const q = 1 - Math.hypot((x - xo - c.cx) / c.sx, (y - c.cy) / c.sy) + (noise(x * 8 + ox, y * 8, oz) - 0.5) * 0.35;
      if (q > 0) {
        const zc = rel - c.depth * Math.min(1, q * 1.6);
        if (zc < z) {
          z = zc;
          dmgv = Math.max(dmgv, clamp(0.3 + q * 2));
        }
      }
    }
    let cav = 0.3 * (1 - t) + (o.jointCav ?? 0) * (1 - ss(ch * 0.5, ch + (o.halo ?? 0.07), de));
    for (const p of pits) {
      const q = 1 - Math.hypot(x - p[0], y - p[1]) / p[2];
      if (q > 0) {
        z -= q * 0.012;
        cav = Math.max(cav, q * 0.4);
      }
    }
    if (crack) {
      const cd = Math.abs(x - (crack[0] + crack[1] * (y - H / 2) + (noise(y * 6, ox) - 0.5) * 0.06));
      const q = clamp(1 - cd / (sp * 0.7));
      z -= 0.012 * q;
      cav = Math.max(cav, 0.7 * q);
    }
    const wear = clamp(0.08 + 0.3 * dmg + 0.4 * (1 - ss(0, ch * 2, de)) + dmgv);
    const grime = (o.grime ?? 0.06) * (1 - ss(ch, ch + (o.halo ?? 0.07), de));
    return [
      x,
      y + y0,
      z,
      x + ox,
      y + oz,
      wear,
      clamp(cav * (1 - dmgv * 0.6)),
      clamp(1 - grime - 0.15 * (1 - t) - (crack ? cav * 0.2 : 0)),
    ];
  };
  const ni = us.length - 1,
    nj = vs.length - 1;
  const cache = [];
  grid(g, ni, nj, (i, j) => {
    const r = surf(us[i], vs[j]);
    cache[j * (ni + 1) + i] = r.slice(0, 3);
    const b = bw(r[0], r[2]);
    r[0] = b[0];
    r[2] = b[1];
    return r;
  });
  const loop = [];
  for (let i = 0; i < ni; i++) loop.push([i, 0, 0, -1]);
  for (let j = 0; j < nj; j++) loop.push([ni, j, 1, 0]);
  for (let i = ni; i > 0; i--) loop.push([i, nj, 0, 1]);
  for (let j = nj; j > 0; j--) loop.push([0, j, -1, 0]);
  const m = loop.length;
  const exposed = !!o.sides,
    rings = exposed ? N(d / (sp * 1.3), 2) : 1;
  const depthAt = (k) => (k === rings ? -d : -d * (k / rings));
  const taper = o.sides ? 0 : 0.004;
  const segs = [
    [0, ni, [0, -1]],
    [ni, nj, [1, 0]],
    [ni + nj, ni, [0, 1]],
    [2 * ni + nj, nj, [-1, 0]],
  ];
  for (const [s0, cnt, dir] of segs) {
    const stride = exposed ? 1 : Math.max(1, Math.round(cnt / 5));
    const idx = [];
    for (let q = 0; q <= cnt; q++)
      if (q === 0 || q === cnt || q % stride === 0 || (jog && dir[0] !== 0) || stride === 1) idx.push((s0 + q) % m);
    const base = g.nv;
    let acc = 0;
    for (let a = 0; a < idx.length; a++) {
      const [i, j] = loop[idx[a]],
        p = cache[j * (ni + 1) + i];
      const pa = cache[loop[(idx[a] + m - 1) % m][1] * (ni + 1) + loop[(idx[a] + m - 1) % m][0]];
      const pb = cache[loop[(idx[a] + 1) % m][1] * (ni + 1) + loop[(idx[a] + 1) % m][0]];
      let nx = dir[0],
        ny = dir[1];
      if (jog && dir[0] && a > 0 && a < idx.length - 1) {
        const ex = pb[0] - pa[0],
          ey = pb[1] - pa[1],
          l = Math.hypot(ex, ey) || 1;
        nx = ey / l;
        ny = -ex / l;
      }
      acc = dir[0] ? p[1] : p[0];
      for (let k = 0; k <= rings; k++) {
        let z = k === 0 ? p[2] : depthAt(k);
        let px = p[0],
          py = p[1];
        if (k > 0) {
          if (!exposed) g.w(0.2, 1, 0.45);
          else g.w(0.35, 0.1, 0.9);
          px -= dir[0] * taper;
          py -= dir[1] * taper;
          if (exposed) {
            const r =
              rough *
              (noise(acc * 4 + ox, z * 4, oz + dir[0] * 7 + dir[1] * 3) - 0.5) *
              1.2 *
              ss(0, 0.3, Math.min(a, idx.length - 1 - a) / idx.length);
            px += dir[0] * r;
            py += dir[1] * r;
          }
        } else g.w(0.8, exposed ? 0.05 : 0.5, exposed ? 1 : 0.7);
        const b = bw(px, z);
        let mx = nx,
          mz = k === 0 ? 0.3 : 0;
        if (bend) {
          const an = px / bend,
            c = Math.cos(an),
            s = Math.sin(an);
          const tx = mx * c + mz * s;
          mz = -mx * s + mz * c;
          mx = tx;
        }
        g.v(b[0], py, b[1], mx, ny, mz, acc + ox, z);
      }
    }
    const K = rings + 1;
    for (let a = 0; a < idx.length - 1; a++)
      for (let k = 0; k < rings; k++) {
        const q = base + a * K + k;
        g.quad(q, q + 1, q + K + 1, q + K);
      }
  }
  if (o.back) {
    g.w(0.3, 0.1, 0.9);
    const c = [cache[0], cache[ni], cache[nj * (ni + 1) + ni], cache[nj * (ni + 1)]].map((p) => {
      const b = bw(p[0], -d);
      return g.v(b[0], p[1], b[1], 0, 0, -1, p[0], p[1]);
    });
    g.quad(c[0], c[3], c[2], c[1]);
  }
}

export function family(name, o, variants = 6, widths = [1], flags = {}) {
  const list = [],
    R = rng(o.seed ?? 11);
  for (const wf of widths)
    for (let i = 0; i < variants; i++) {
      const lv = o.levels ?? [0, 0.1, 0.35, 0.55, 0.75, 1];
      const dmg = o.dmg === undefined ? lv[i % lv.length] : o.dmg;
      const w = o.w * wf,
        tint = o.tints ? o.tints[i % o.tints.length] : o.tint;
      const p = proto(
        'tw-' + name,
        (g) => block(g, { joint: 0.018, ...o, w, dmg, tint, seed: Math.floor(R() * 1e6) }),
        flags,
      );
      list.push({ p, w, h: o.h, dmg });
    }
  return {
    list,
    w: o.w,
    h: o.h,
    pick(R2, w, dmg) {
      let best = null,
        bs = 1e9;
      for (const v of list) {
        const s = Math.abs(Math.log(v.w / w)) * 4 + Math.abs(v.dmg - dmg) + R2() * (o.spreadPick ?? 0.12);
        if (s < bs) {
          bs = s;
          best = v;
        }
      }
      return best;
    },
  };
}

export function split(R, L, avg, jit = 0.25) {
  const n = Math.max(1, Math.round(L / avg)),
    a = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const v = 1 + (R() - 0.5) * 2 * jit;
    a.push(v);
    s += v;
  }
  return a.map((v) => (v / s) * L);
}

export function courses(R, H, hAvg, jit = 0.12, snaps = []) {
  const pts = [0, ...snaps.filter((s) => s > 0.15 && s < H - 0.15).sort((a, b) => a - b), H],
    out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const L = pts[i + 1] - pts[i];
    if (L < 0.05) continue;
    let y = pts[i];
    for (const c of split(R, L, hAvg, jit)) {
      out.push([y, y + c]);
      y += c;
    }
  }
  return out;
}
export function place(bins, fam, R, M, x, y, w, h, dmg, o = {}) {
  const v = fam.pick(R, w, dmg);
  const j = o.jit ?? 0.012,
    z = (o.z ?? 0) + (R() - 0.5) * 2 * j;
  const tz = (R() - 0.5) * (o.tilt ?? 0.012),
    ty = (R() - 0.5) * (o.tilt ?? 0.012);
  const sx = w / v.w,
    sy = h / v.h;
  const L = [sx, 0, 0, x, (R() - 0.5) * 0.003, sy, 0, y - (o.lift ?? 0), tz * sx, ty * sy, o.sz ?? 1, z];
  bins.add(v.p, cat(M, L), o.seed ?? R(), clamp(0.15 + (o.wear ?? dmg) * 0.7 + R() * 0.15));
  bins.blocks++;
}

export function wall(B, fam, R, M, L, H, holes = [], o = {}) {
  const g = o.g ?? B.g;
  const snaps = o.snaps ?? holes.flatMap((q) => [q.y0, q.y1]);
  const cs = o.cs ?? courses(R, H, o.ch ?? fam.h, o.cjit ?? 0.15, snaps);
  const rec = o.rec ?? 0.05;
  for (let ci = 0; ci < cs.length; ci++) {
    const [y0, y1] = cs[ci],
      ym = (y0 + y1) / 2;
    let xa = 0,
      xb = L;
    if (o.span) {
      const s = o.span(y0, y1);
      if (!s) continue;
      [xa, xb] = s;
    }
    let runs = [[xa, xb]];
    for (const q of holes)
      if (ym > q.y0 && ym < q.y1)
        runs = runs.flatMap(([a, b]) =>
          q.x1 <= a || q.x0 >= b
            ? [[a, b]]
            : [
                [a, q.x0],
                [q.x1, b],
              ].filter(([c, d]) => d - c > 0.08),
        );
    for (const [a, b] of runs) {
      if (b - a < 0.1) continue;
      let x = a + (o.lap ? -(ci % 2) * o.lap * (a === xa ? 1 : 0) : 0);
      const end = b + (o.lap ? ((ci + 1) % 2) * o.lap * (b === xb ? 1 : 0) : 0);
      for (const w of split(R, end - x, (o.avg ?? fam.w) * (o.vary ?? 1), o.wjit ?? 0.3)) {
        const xm = x + w / 2;
        const d0 = o.dmg ? o.dmg(xm, ym) : 0.3;
        const dmg = clamp(d0 + (R() - 0.5) * (d0 > 0.15 ? 0.25 : 0.1));
        const f = o.fam ? o.fam(xm, ym, ci) : fam;
        place(B.bins, f, R, M, xm, y0, w, y1 - y0, dmg, {
          z: o.z ? o.z(xm, ym) : 0,
          jit: o.jit,
          seed: o.seed?.(xm, ym),
        });
        x += w;
      }
      if (g && !o.noBack) {
        g.push(M);
        g.set(MAT.MORTAR, { cavity: 0.6, ao: 0.7, tint: [1.1, 1.08, 1.05] });
        const zz = -rec + (o.z ? o.z((a + b) / 2, ym) : 0);
        quad4(g, [a, y0, zz], [b, y0, zz], [b, y1, zz], [a, y1, zz]);
        g.pop();
      }
    }
  }
  return cs;
}
