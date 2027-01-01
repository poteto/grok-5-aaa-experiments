export const GW = 14;
export const OW = 12;
export const NPROF = 16;

export const CYL = 1,
  TUBE = 2,
  DISH = 3,
  SHEET = 4,
  TOP = 5,
  TRAY = 6;

export const octDec = (w) => {
  let x = Math.max(-1, ((w << 16) >> 16) / 32767),
    y = Math.max(-1, (w >> 16) / 32767);
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const oct8 = (w) => {
  let x = (w & 255) / 127.5 - 1,
    y = ((w >> 8) & 255) / 127.5 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
export const irr = (v, o) => {
  const e = 2 ** ((v >>> 27) - 24);
  o[0] = (v & 511) * e;
  o[1] = ((v >>> 9) & 511) * e;
  o[2] = ((v >>> 18) & 511) * e;
  return o;
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const colOf = (w) => [((w & 255) / 255) ** 2, (((w >> 8) & 255) / 255) ** 2, (((w >> 16) & 255) / 255) ** 2];
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function lightE(l, p) {
  let q = l.pos;
  if (l.axis && l.size) {
    const hl = l.size[0] / 2,
      s = Math.max(
        -hl,
        Math.min(hl, (p[0] - q[0]) * l.axis[0] + (p[1] - q[1]) * l.axis[1] + (p[2] - q[2]) * l.axis[2]),
      );
    q = [q[0] + l.axis[0] * s, q[1] + l.axis[1] * s, q[2] + l.axis[2] * s];
  }
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    dz = q[2] - p[2],
    d2 = dx * dx + dy * dy + dz * dz,
    d = Math.sqrt(d2) || 1e-4,
    r = l.r ?? 0.05;
  let a = 1 / (d2 + r * r);
  if (l.dir) {
    const c = -(dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d;
    if (l.cone) {
      const co = Math.cos(l.cone),
        ci = Math.cos(l.inner ?? l.cone * 0.5),
        t = Math.min(1, Math.max(0, (c - co) / (ci - co || 1e-3)));
      a *= t * t * (3 - 2 * t);
    } else a *= Math.max(0, c);
  }
  if (l.reach) {
    const x = d2 / (l.reach * l.reach);
    a /= 1 + x * x;
  }
  return { E: [l.I[0] * a, l.I[1] * a, l.I[2] * a], dir: [dx / d, dy / d, dz / d], d };
}

export function lamps(H, live) {
  const B = H.burner || [-1, 0.9, -3.6];
  const all = (H.bakeLights || [])
    .filter((l) => l.live !== 3 && l.I && l.pos)
    .map((l) => {
      const m = l.live >= 0 && live && live[l.live];
      return { ...l, I: m ? m.I : l.I };
    });
  const at = [
    [B[0], 1.1, B[2]],
    [B[0], 1.0, B[2] + 1.1],
    [B[0] - 1.2, 1.2, B[2] - 1.1],
    [B[0] - 1.1, 1.0, B[2] + 1.2],
    [B[0] - 2.2, 1.3, B[2] - 1.0],
  ];
  for (const l of all) l.w = Math.max(...at.map((p) => lum(lightE(l, p).E)));
  return all.sort((a, b) => b.w - a.w);
}

const isMetal = (m) => m >= 1 && m <= 5;

function pieces(D, region) {
  const { U, F, I, nv } = D;
  const par = new Int32Array(nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) par[b] = a;
  };
  const inR = (c) => c.hi[0] > region.lo[0] && c.o[0] < region.hi[0] && c.hi[2] > region.lo[2] && c.o[2] < region.hi[2];
  const stove = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], n: 0 };
  const used = [];
  for (const c of D.H.chunks) {
    if (c.kind === 1 || c.kind === 2 || (c.kind > 2 && (c.kind - 3) % 2 === 1) || !inR(c)) continue;
    const added = c.kind > 2;
    for (let i = c.i0, e = c.i0 + c.ni; i < e; i += 3) {
      const a = I[i],
        o = a * GW,
        m = U[o + 6] >>> 24;
      if (!isMetal(m)) {
        if (m >= 66 && !added) {
          stove.n++;
          for (let k = 0; k < 3; k++) {
            const x = F[o + k];
            if (x < stove.lo[k]) stove.lo[k] = x;
            if (x > stove.hi[k]) stove.hi[k] = x;
          }
        }
        continue;
      }
      const b = I[i + 1],
        d = I[i + 2];
      if (par[a] < 0) {
        par[a] = a;
        used.push(a);
      }
      if (par[b] < 0) {
        par[b] = b;
        used.push(b);
      }
      if (par[d] < 0) {
        par[d] = d;
        used.push(d);
      }
      join(a, b);
      join(a, d);
    }
  }
  let HS = 1 << 12;
  while (HS < used.length * 2) HS <<= 1;
  const tab = new Int32Array(HS).fill(-1);
  for (const i of used) {
    const o = i * GW;
    const qx = Math.round(F[o] * 2000),
      qy = Math.round(F[o + 1] * 2000),
      qz = Math.round(F[o + 2] * 2000),
      m = U[o + 6] >>> 24;
    let h =
      (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791) ^ Math.imul(m, 2654435761)) &
      (HS - 1);
    for (let k = 0; k < 8; k++, h = (h + 1) & (HS - 1)) {
      const j = tab[h];
      if (j < 0) {
        tab[h] = i;
        break;
      }
      const p = j * GW;
      if (
        U[p + 6] >>> 24 === m &&
        Math.abs(F[p] - F[o]) < 4e-4 &&
        Math.abs(F[p + 1] - F[o + 1]) < 4e-4 &&
        Math.abs(F[p + 2] - F[o + 2]) < 4e-4
      ) {
        join(j, i);
        break;
      }
    }
  }
  const id = new Map(),
    P = [];
  for (const i of used) {
    const r = find(i);
    let c = id.get(r);
    const o = i * GW;
    if (!c) {
      const m = U[o + 6] >>> 24;
      c = { m, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], v: [] };
      id.set(r, c);
      P.push(c);
    }
    c.v.push(i);
    for (let a = 0; a < 3; a++) {
      const x = F[o + a];
      if (x < c.lo[a]) c.lo[a] = x;
      if (x > c.hi[a]) c.hi[a] = x;
    }
  }
  for (const c of P) {
    c.n = c.v.length;
    c.c = [0, 1, 2].map((a) => (c.lo[a] + c.hi[a]) / 2);
    c.s = [0, 1, 2].map((a) => c.hi[a] - c.lo[a]);
    c.r = Math.max(c.s[0], c.s[2]) / 2;
    c.round = Math.min(c.s[0], c.s[2]) / Math.max(c.s[0], c.s[2], 1e-6);
  }
  return { P, stove };
}

export function recover(D, L, reach = 3.6) {
  const { U, F } = D,
    B = D.H.burner || [-1.05, 0.93, -3.6];
  const region = { lo: [B[0] - reach - 0.6, -1, B[2] - reach - 0.6], hi: [B[0] + reach, 4, B[2] + reach] };
  let { P, stove } = pieces(D, region);
  if (!stove.n) stove = { lo: [B[0] - 0.3, 0.45, B[2] - 1.05], hi: [B[0] + 0.3, B[1], B[2] + 0.35] };
  const dist = (c) => Math.hypot(c[0] - B[0], c[1] - B[1], c[2] - B[2]);
  const bulbs = (D.H.practicals || D.H.bakeLights || []).filter((l) => l.pos).map((l) => l.pos);
  P = P.filter((c) => {
    if (dist(c.c) > reach) return false;
    if (
      c.c[0] > stove.lo[0] - 0.06 &&
      c.c[0] < stove.hi[0] + 0.06 &&
      c.c[2] > stove.lo[2] - 0.04 &&
      c.c[2] < stove.hi[2] + 0.04 &&
      c.hi[1] < stove.hi[1] + 0.04
    )
      return false;
    if (
      Math.max(...c.s) < 0.6 &&
      bulbs.some((p) => [0, 1, 2].every((a) => p[a] > c.lo[a] - 0.08 && p[a] < c.hi[a] + 0.08))
    )
      return false;
    return true;
  });
  const cand = P.filter((c) => c.round > 0.8 && c.r > 0.012 && c.r < 0.4 && c.n >= 12 && c.s[1] < 0.8).sort(
    (a, b) => b.r * (b.s[1] + 0.01) - a.r * (a.s[1] + 0.01),
  );
  const grid = new Map(),
    gk = (x, z) => Math.floor(x / 0.1) * 4096 + Math.floor(z / 0.1),
    V = [];
  const near = (x, z, R) => {
    const out = new Set();
    for (let i = Math.floor((x - R) / 0.1); i <= Math.floor((x + R) / 0.1); i++)
      for (let j = Math.floor((z - R) / 0.1); j <= Math.floor((z + R) / 0.1); j++)
        for (const v of grid.get(i * 4096 + j) || []) out.add(v);
    return out;
  };
  for (const c of cand) {
    let hit = null;
    for (const v of near(c.c[0], c.c[2], 0.1)) {
      if (
        Math.hypot(v.x - c.c[0], v.z - c.c[2]) < Math.max(0.006, v.r * 0.2) &&
        c.lo[1] < v.y1 + 0.012 &&
        c.hi[1] > v.y0 - 0.012 &&
        Math.max(v.y1, c.hi[1]) - Math.min(v.y0, c.lo[1]) < 0.6
      ) {
        if (
          c.m === v.m &&
          c.s[1] > 0.03 &&
          Math.abs(c.lo[1] - v.y0) > 0.015 &&
          c.r > v.r * 0.7 &&
          !(c.lo[1] < v.y1 - 0.03)
        )
          continue;
        hit = v;
        break;
      }
    }
    if (!hit) {
      hit = { x: c.c[0], z: c.c[2], r: c.r, y0: c.lo[1], y1: c.hi[1], m: c.m, parts: [] };
      V.push(hit);
      const k = gk(hit.x, hit.z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(hit);
    }
    hit.parts.push(c);
    c.own = hit;
    hit.y0 = Math.min(hit.y0, c.lo[1]);
    hit.y1 = Math.max(hit.y1, c.hi[1]);
    hit.r = Math.max(hit.r, c.r);
  }
  for (const c of P) {
    if (c.own || c.r > 0.2 || c.s[1] > 0.5) continue;
    for (const v of near(c.c[0], c.c[2], 0.2))
      if (
        Math.hypot(v.x - c.c[0], v.z - c.c[2]) < v.r * 1.05 &&
        c.lo[1] > v.y0 - 0.01 &&
        c.hi[1] < v.y1 + 0.02 &&
        c.r < v.r * 1.2
      ) {
        c.own = v;
        v.parts.push(c);
        break;
      }
  }
  const out = [];
  for (const v of V) {
    const h = v.y1 - v.y0;
    if (h < 0.015 || (v.r < 0.04 && h > v.r * 8)) {
      for (const c of v.parts) c.own = null;
      continue;
    }
    const prof = new Float32Array(NPROF);
    let facing = 0,
      nf = 0;
    for (const c of v.parts) {
      if (c.round <= 0.8) continue;
      const st = Math.max(1, (c.n / 600) | 0);
      for (let q = 0; q < c.n; q += st) {
        const w = c.v[q] * GW,
          b = Math.min(NPROF - 1, Math.max(0, Math.floor(((F[w + 1] - v.y0) / h) * NPROF))),
          dx = F[w] - v.x,
          dz = F[w + 2] - v.z,
          r = Math.hypot(dx, dz);
        if (r > prof[b]) prof[b] = r;
        if (r > v.r * 0.3) {
          const n = octDec(U[w + 3]),
            l = Math.hypot(n[0], n[2]);
          if (l > 0.5) {
            facing += Math.abs(n[0] * dx + n[2] * dz) / (l * r);
            nf++;
          }
        }
      }
    }
    for (let b = 1; b < NPROF; b++) if (!prof[b]) prof[b] = prof[b - 1];
    for (let b = NPROF - 2; b >= 0; b--) if (!prof[b]) prof[b] = prof[b + 1];
    if (nf > 8 && facing / nf < 0.75) {
      out.push({ ...v, h, prof, kind: h > v.r * 4 ? TUBE : DISH, ext: [v.r, h / 2, v.r] });
      continue;
    }
    const sm = prof.map((p, b) =>
      Math.max(p, 0.9 * Math.min(prof[Math.max(0, b - 1)], prof[Math.min(NPROF - 1, b + 1)])),
    );
    out.push({ ...v, h, prof: sm, kind: CYL, ext: [v.r, h / 2, v.r], nrm: [0, 1, 0] });
  }
  for (const c of P) {
    if (c.own) continue;
    const big = Math.max(...c.s);
    if (big < 0.04 || c.n < 8) continue;
    out.push({
      x: c.c[0],
      z: c.c[2],
      y0: c.lo[1],
      y1: c.hi[1],
      h: Math.max(c.s[1], 0.002),
      r: c.r,
      m: c.m,
      kind: 0,
      prof: new Float32Array(NPROF).fill(c.r),
      ext: c.s.map((x) => Math.max(x / 2, 0.002)),
      parts: [c],
    });
  }
  const live = L.filter((l) => l.live >= 0 && l.live < 3),
    top = L.slice(0, 14),
    e3 = [0, 0, 0];
  const ids = new Uint16Array(Math.ceil(D.nv / 8) * 8);
  let A = new Float32Array((out.length + 1) * OW * 4);
  out.forEach((v, k) => {
    v.id = k + 1;
    const p = [v.x, v.y0 + v.h / 2, v.z];
    let tot = 0;
    for (const c of v.parts) tot += c.n;
    const st = Math.max(1, (tot / 200) | 0);
    const E = [0, 0, 0],
      acc = [0, 0, 0],
      nn = [0, 0, 0],
      body = [0, 0, 0],
      wr = [0, 0, 0];
    let ao = 0,
      ne = 0;
    for (const c of v.parts)
      for (let q = 0; q < c.n; q += st) {
        const w = c.v[q] * GW;
        irr(U[w + 10], e3);
        const n = octDec(U[w + 3]),
          d = oct8(U[w + 11]),
          col = colOf(U[w + 6]),
          l0 = lum(e3) * (0.2 + (U[w + 8] >>> 24) / 255),
          vis = U[w + 12];
        for (let a = 0; a < 3; a++) {
          E[a] += e3[a];
          acc[a] += d[a] * l0;
          nn[a] += n[a];
          body[a] += col[a];
          wr[a] += ((U[w + 7] >>> (a * 8)) & 255) / 255;
        }
        ao += (U[w + 8] & 255) / 255;
        ne++;
        if (vis & 0xffffff)
          for (const l of live) {
            const vv = ((vis >>> (l.live * 8)) & 255) / 255;
            if (vv <= 0) continue;
            const r = lightE(l, [F[w], F[w + 1], F[w + 2]]),
              kk = lum(r.E) * vv * 0.6;
            for (let a = 0; a < 3; a++) {
              E[a] += r.E[a] * vv * 0.5;
              acc[a] += r.dir[a] * kk;
            }
          }
      }
    const inv = 1 / Math.max(ne, 1);
    v.E = E.map((x) => x * inv);
    v.ao = ao * inv;
    v.body = body.map((x) => x * inv);
    v.wear = wr.map((x) => x * inv);
    const nl = Math.hypot(...nn);
    v.flat = nl * inv;
    if (!v.nrm) v.nrm = nn.map((x) => x / (nl || 1));
    let n = Math.hypot(...acc),
      bl = null,
      bw = 0,
      bd = [0, 1, 0];
    const d0 = n > 1e-6 ? acc.map((x) => x / n) : null;
    for (const l of top) {
      const q = lightE(l, p);
      let w = lum(q.E) + (0.02 * lum(l.I)) / (q.d * q.d + 0.5);
      if (d0) w *= 0.2 + Math.max(0, q.dir[0] * d0[0] + q.dir[1] * d0[1] + q.dir[2] * d0[2]) ** 2 * 3;
      if (w > bw) {
        bw = w;
        bl = l;
        bd = q.dir;
      }
    }
    if (d0) {
      const m = d0.map((x, a) => x + bd[a] * 0.5);
      n = Math.hypot(...m) || 1;
      bd = m.map((x) => x / n);
    }
    v.ld = bd;
    const cl = lum(v.E),
      lc = bl ? bl.I.map((x) => x / (lum(bl.I) || 1)) : [1, 1, 1];
    v.lc = cl > 1e-5 ? lc.map((x, a) => 0.5 * x + 0.5 * Math.min(2, v.E[a] / cl)) : lc;
    const [sm, mid, big] = [...v.ext].sort((a, b) => a - b);
    if (!v.kind) {
      if ((mid < 0.045 && big > mid * 3) || big < 0.06) v.kind = TUBE;
      else if (v.ext[1] < 0.045 && mid > 0.06 && big > 0.3) v.kind = TOP;
      else if (v.flat < 0.3 && mid > 0.04 && big < 0.45 && mid > big * 0.6 && v.ext[1] > 0.02) v.kind = DISH;
      else if (big < 0.3 && v.ext[1] < 0.08 && mid > 0.04) v.kind = big > mid * 2.5 ? TUBE : TRAY;
      else v.kind = SHEET;
    }
    const dd = dist(p);
    const ware = v.kind === CYL || v.kind === DISH || v.kind === TRAY;
    let wgt = ware ? 1 - 0.4 * ss(2.6, reach + 0.6, dd) : 1 - ss(2.2, reach + 0.2, dd);
    if (v.kind === TOP && v.flat > 0.9 && v.nrm[1] < 0) wgt = 0;
    if (v.m === 3 && v.wear[2] > 0.6) wgt = 0;
    if (v.m === 4) wgt *= 0.25;
    if (v.kind === TUBE) wgt *= big > 0.25 ? 0.3 : 0.6;
    if (v.kind === SHEET && big > 0.8) wgt *= 0.4;
    if (v.kind === SHEET && v.m === 3) wgt *= 0.3;
    if (p[1] < 0.5) wgt *= 0.5;
    if (p[1] > 2.2) wgt *= 0.4;
    v.w = wgt;
    v.big = big;
    v.d = dd;
    const seed = Math.abs(Math.sin(v.x * 127.1 + v.z * 311.7 + v.y0 * 74.7) * 43758.5453) % 1;
    const q = v.id * OW * 4;
    A.set(
      [
        v.x,
        v.y0,
        v.z,
        v.r,
        v.h,
        v.kind,
        seed,
        wgt,
        ...v.ext,
        v.m === 3 ? 1 : 0,
        ...v.E,
        v.ao,
        ...v.ld,
        big,
        ...v.lc,
        0,
        ...v.body,
        sm,
        ...v.wear,
        mid,
      ],
      q,
    );
    if (v.kind === CYL) A.set(v.prof, q + 32);
    if (wgt > 0.02) for (const c of v.parts) for (const i of c.v) ids[i] = v.id;
  });
  const pots = out.filter((v) => v.kind === CYL && v.w > 0.02 && v.r > 0.08 && v.h > 0.12 && v.m <= 2);
  if (pots.length) {
    const { I } = D;
    for (const c of D.H.chunks) {
      if (c.kind !== 0) continue;
      const near = pots.filter(
        (v) =>
          v.x + v.r > c.o[0] &&
          v.x - v.r < c.hi[0] &&
          v.z + v.r > c.o[2] &&
          v.z - v.r < c.hi[2] &&
          v.y1 > c.o[1] &&
          v.y0 < c.hi[1],
      );
      if (!near.length) continue;
      for (let t = c.i0, e = t + c.ni; t < e; t += 3) {
        const a = I[t];
        if (U[a * GW + 6] >>> 24 !== 29 || ids[a]) continue;
        const w = a * GW;
        for (const v of near) {
          const y = (F[w + 1] - v.y0) / v.h;
          if (y < 0.05 || y > 1.0) continue;
          const dx = F[w] - v.x,
            dz = F[w + 2] - v.z,
            rr = Math.hypot(dx, dz),
            p = v.prof[Math.min(NPROF - 1, (y * NPROF) | 0)];
          if (rr < p - 0.016 || rr > p + 0.01) continue;
          const n = octDec(U[w + 3]);
          if (Math.abs(n[1]) > 0.7 || (n[0] * dx + n[2] * dz) / rr < 0.2) continue;
          ids[a] = ids[I[t + 1]] = ids[I[t + 2]] = v.id;
          break;
        }
      }
    }
  }
  A = standOn(D, out, A, live);
  return { V: out, ids, A };
}

const CELL = 0.012,
  TALL = 0.36;
function standOn(D, out, A, live) {
  const { U, F, I } = D;
  const tops = out
    .filter((v) => v.kind === TOP && v.w > 0.3 && v.y1 > 0.6 && v.y1 < 1.3 && Math.min(v.ext[0], v.ext[2]) > 0.15)
    .sort((a, b) => (b.ext[0] * b.ext[2]) / (0.3 + b.d * b.d) - (a.ext[0] * a.ext[2]) / (0.3 + a.d * a.d))
    .slice(0, 4);
  if (!tops.length) return A;
  const maps = tops.map((v) => {
    const nx = Math.min(128, Math.ceil((2 * v.ext[0]) / CELL)),
      nz = Math.min(128, Math.ceil((2 * v.ext[2]) / CELL));
    return {
      v,
      nx,
      nz,
      x0: v.x - v.ext[0],
      z0: v.z - v.ext[2],
      sx: nx / (2 * v.ext[0]),
      sz: nz / (2 * v.ext[2]),
      y: v.y1,
      h: new Float32Array(nx * nz),
      c: new Float32Array(nx * nz * 4),
    };
  });
  const e3 = [0, 0, 0],
    lin = new Float32Array(256).map((_, i) => (i / 255) ** 2);
  for (const ch of D.H.chunks) {
    if (ch.kind === 1 || ch.kind === 2 || (ch.kind > 2 && (ch.kind - 3) % 2 === 1)) continue;
    const hit = maps.filter(
      (t) =>
        ch.hi[0] > t.x0 &&
        ch.o[0] < t.x0 + t.nx / t.sx &&
        ch.hi[2] > t.z0 &&
        ch.o[2] < t.z0 + t.nz / t.sz &&
        ch.hi[1] > t.y &&
        ch.o[1] < t.y + TALL,
    );
    if (!hit.length) continue;
    for (let q = ch.i0, e = q + ch.ni; q < e; q += 3) {
      const a = I[q] * GW,
        ax = F[a],
        ay = F[a + 1],
        az = F[a + 2];
      for (const t of hit) {
        const h0 = ay - t.y;
        if (h0 < 0.006 || h0 > TALL) continue;
        const fx = (ax - t.x0) * t.sx,
          fz = (az - t.z0) * t.sz;
        if (fx < 0 || fz < 0 || fx >= t.nx || fz >= t.nz) continue;
        const cw = U[a + 6],
          m = cw >>> 24;
        if (m === 37 || m === 15 || m === 33) continue;
        irr(U[a + 10], e3);
        let er = e3[0],
          eg = e3[1],
          eb = e3[2];
        const vis = U[a + 12];
        if (vis & 0xffffff) {
          const n = octDec(U[a + 3]);
          for (const l of live) {
            const vv = ((vis >>> (l.live * 8)) & 255) / 255;
            if (vv <= 0) continue;
            const L = lightE(l, [ax, ay, az]),
              k = vv * (0.25 + 0.75 * Math.max(0, n[0] * L.dir[0] + n[1] * L.dir[1] + n[2] * L.dir[2]));
            er += L.E[0] * k;
            eg += L.E[1] * k;
            eb += L.E[2] * k;
          }
        }
        const dim = ((m >= 1 && m <= 5) || m === 34 ? 0.5 : m === 27 ? 0.6 : 1) / Math.PI;
        const cr = lin[cw & 255] * er * dim,
          cg = lin[(cw >>> 8) & 255] * eg * dim,
          cb = lin[(cw >>> 16) & 255] * eb * dim;
        const put = (x, z, h) => {
          const i = x | 0,
            j = z | 0;
          if (x < 0 || z < 0 || i >= t.nx || j >= t.nz || h < 0.008 || h > TALL) return;
          const o = j * t.nx + i;
          if (h > t.h[o]) t.h[o] = h;
          const w = 1 / (1 + h * 10);
          t.c[o * 4] += cr * w;
          t.c[o * 4 + 1] += cg * w;
          t.c[o * 4 + 2] += cb * w;
          t.c[o * 4 + 3] += w;
        };
        const b = I[q + 1] * GW,
          c = I[q + 2] * GW;
        const bx = (F[b] - t.x0) * t.sx - fx,
          bz = (F[b + 2] - t.z0) * t.sz - fz,
          cx = (F[c] - t.x0) * t.sx - fx,
          cz = (F[c + 2] - t.z0) * t.sz - fz;
        const n = Math.min(
          16,
          Math.ceil(
            Math.max(Math.abs(bx), Math.abs(bz), Math.abs(cx), Math.abs(cz), Math.abs(cx - bx), Math.abs(cz - bz)),
          ),
        );
        if (n <= 1) {
          put(fx, fz, h0);
          continue;
        }
        const bh = F[b + 1] - ay,
          chh = F[c + 1] - ay;
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const u = i / n,
              w = j / n;
            put(fx + bx * u + cx * w, fz + bz * u + cz * w, h0 + bh * u + chh * w);
          }
      }
    }
  }
  let total = A.length;
  for (const t of maps) total += t.nx * t.nz * 4;
  const R = new Float32Array(total);
  R.set(A);
  let o0 = A.length;
  for (const t of maps) {
    const { nx, nz, h, c } = t,
      N = nx * nz,
      col = new Float32Array(N * 4),
      hh = new Float32Array(N);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const o = j * nx + i;
        let r = 0,
          g = 0,
          b = 0,
          w = 0,
          cnt = 0,
          hm = 0;
        for (let y = Math.max(0, j - 1); y <= Math.min(nz - 1, j + 1); y++)
          for (let x = Math.max(0, i - 1); x <= Math.min(nx - 1, i + 1); x++) {
            const p = y * nx + x;
            if (c[p * 4 + 3] > 0) {
              cnt++;
              hm = Math.max(hm, h[p]);
              r += c[p * 4];
              g += c[p * 4 + 1];
              b += c[p * 4 + 2];
              w += c[p * 4 + 3];
            }
          }
        hh[o] = h[o] > 0 ? h[o] : cnt >= 5 ? hm : 0;
        if (w > 0) {
          col[o * 4] = r / w;
          col[o * 4 + 1] = g / w;
          col[o * 4 + 2] = b / w;
        }
      }
    const S = new Float32Array(N * 4);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let r = 0,
          g = 0,
          b = 0,
          w = 0,
          hs = 0,
          ws = 0;
        for (let y = -1; y <= 1; y++)
          for (let x = -1; x <= 1; x++) {
            const p = Math.min(nz - 1, Math.max(0, j + y)) * nx + Math.min(nx - 1, Math.max(0, i + x)),
              k = (2 - Math.abs(x)) * (2 - Math.abs(y));
            hs += hh[p] * k;
            ws += k;
            if (hh[p] > 0) {
              r += col[p * 4] * k;
              g += col[p * 4 + 1] * k;
              b += col[p * 4 + 2] * k;
              w += k;
            }
          }
        const o = (j * nx + i) * 4;
        if (w > 0) {
          S[o] = r / w;
          S[o + 1] = g / w;
          S[o + 2] = b / w;
        }
        S[o + 3] = hs / ws;
      }
    R.set(S, o0);
    R.set([t.x0, t.z0, t.sx, t.sz, nx, nz, o0 / 4, t.y], t.v.id * OW * 4 + 32);
    o0 += N * 4;
  }
  return R;
}
