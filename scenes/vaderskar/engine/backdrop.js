import { noise, fbm, rng, sstep, clamp, mix } from './math.js';

const hash = (i, j, s = 0) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const GA = 0.42,
  GC = Math.cos(GA),
  GS = Math.sin(GA);

function humps(x, z, size, out) {
  const u = (x * GC + z * GS) / size,
    v = (-x * GS + z * GC) / (size * 1.9);
  const iu = Math.floor(u),
    iv = Math.floor(v);
  let d1 = 9,
    d2 = 9,
    id = 0,
    du = 0,
    dv = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const i = iu + a,
        j = iv + b,
        px = i + 0.15 + 0.7 * hash(i, j, 1) - u,
        pz = j + 0.15 + 0.7 * hash(i, j, 2) - v,
        d = Math.sqrt(px * px + pz * pz);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash(i, j, 3);
        du = px;
        dv = pz;
      } else if (d < d2) d2 = d;
    }
  out.d = d1;
  out.e = d2 - d1;
  out.id = id;
  out.du = du;
  out.dv = dv;
  return out;
}

export function buildBackdrop(F, B, cams = []) {
  const n = F.n,
    cell = F.size / n,
    H0 = F.heights,
    F0 = F.forest,
    ox = F.bounds.minX,
    oz = F.bounds.minZ;
  const samp = (A, x, z) => {
    const a = clamp((x - ox) / cell - 0.5, 0, n - 1.001),
      b = clamp((z - oz) / cell - 0.5, 0, n - 1.001),
      i = a | 0,
      j = b | 0,
      u = a - i,
      v = b - j,
      k = j * n + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  const inB = (x, z, m = 0) => x > B.minX + m && x < B.maxX - m && z > B.minZ + m && z < B.maxZ - m;
  const lab = new Int32Array(n * n).fill(-1),
    comps = [],
    st = [];
  for (let k = 0; k < n * n; k++) {
    if (lab[k] >= 0 || H0[k] <= 0) continue;
    const c = { id: comps.length, cnt: 0, i0: n, i1: 0, j0: n, j1: 0, h: 0, f: 0, sx: 0, sz: 0, out: 0 };
    comps.push(c);
    lab[k] = c.id;
    st.push(k);
    while (st.length) {
      const q = st.pop(),
        i = q % n,
        j = (q / n) | 0;
      c.cnt++;
      c.sx += i;
      c.sz += j;
      c.f += F0[q];
      if (i < c.i0) c.i0 = i;
      if (i > c.i1) c.i1 = i;
      if (j < c.j0) c.j0 = j;
      if (j > c.j1) c.j1 = j;
      if (H0[q] > c.h) c.h = H0[q];
      if (!inB(ox + (i + 0.5) * cell, oz + (j + 0.5) * cell, cell)) c.out++;
      if (i > 0 && lab[q - 1] < 0 && H0[q - 1] > 0) {
        lab[q - 1] = c.id;
        st.push(q - 1);
      }
      if (i < n - 1 && lab[q + 1] < 0 && H0[q + 1] > 0) {
        lab[q + 1] = c.id;
        st.push(q + 1);
      }
      if (j > 0 && lab[q - n] < 0 && H0[q - n] > 0) {
        lab[q - n] = c.id;
        st.push(q - n);
      }
      if (j < n - 1 && lab[q + n] < 0 && H0[q + n] > 0) {
        lab[q + n] = c.id;
        st.push(q + n);
      }
    }
  }
  let front = [];
  for (let k = 0; k < n * n; k++) if (lab[k] >= 0) front.push(k);
  for (let r = 0; r < 4; r++) {
    const nx = [];
    for (const q of front) {
      const i = q % n;
      for (const d of [i > 0 ? -1 : 0, i < n - 1 ? 1 : 0, -n, n]) {
        const t = q + d;
        if (d && t >= 0 && t < n * n && lab[t] < 0) {
          lab[t] = lab[q];
          nx.push(t);
        }
      }
    }
    front = nx;
  }
  const views = cams
    .map((c) => {
      const dx = c.target[0] - c.position[0],
        dz = c.target[2] - c.position[2],
        l = Math.hypot(dx, dz) || 1;
      return {
        x: c.position[0],
        z: c.position[2],
        fx: dx / l,
        fz: dz / l,
        t: Math.tan(((c.fovY || 40) * Math.PI) / 360),
      };
    })
    .filter(
      (v, i) =>
        Math.abs(cams[i].target[1] - cams[i].position[1]) <
        Math.hypot(cams[i].target[0] - cams[i].position[0], cams[i].target[2] - cams[i].position[2]),
    );
  const cx0 = (B.minX + B.maxX) / 2,
    cz0 = (B.minZ + B.maxZ) / 2;
  let V = new Float32Array(12 * 200000),
    I = new Uint32Array(1200000),
    nv = 0,
    ni = 0;
  const vert = (x, y, z, nx, ny, nz, wood, cav, tone, kind, hgt, rnd) => {
    if ((nv + 1) * 12 > V.length) {
      const w = new Float32Array(V.length * 2);
      w.set(V);
      V = w;
    }
    const o = nv * 12;
    V[o] = x;
    V[o + 1] = y;
    V[o + 2] = z;
    V[o + 3] = nx;
    V[o + 4] = ny;
    V[o + 5] = nz;
    V[o + 6] = wood;
    V[o + 7] = cav;
    V[o + 8] = tone;
    V[o + 9] = kind;
    V[o + 10] = hgt;
    V[o + 11] = rnd;
    return nv++;
  };
  const tri = (a, b, c) => {
    if (ni + 3 > I.length) {
      const w = new Uint32Array(I.length * 2);
      w.set(I);
      I = w;
    }
    I[ni++] = a;
    I[ni++] = b;
    I[ni++] = c;
  };
  const chunks = [],
    hp = {},
    hq = {};
  for (const c of comps) {
    if (!c.out) continue;
    const cx = ox + (c.sx / c.cnt + 0.5) * cell,
      cz = oz + (c.sz / c.cnt + 0.5) * cell,
      area = c.cnt * cell * cell,
      rad = Math.sqrt(area / Math.PI);
    let foot = 1e9;
    for (const v of views) {
      const dx = cx - v.x,
        dz = cz - v.z,
        d = Math.hypot(dx, dz),
        al = dx * v.fx + dz * v.fz,
        sd = Math.abs(dx * v.fz - dz * v.fx);
      if (al > -rad && sd < al * v.t * 1.9 + rad + 60)
        foot = Math.min(foot, ((2 * v.t) / 1080) * Math.max(200, d - rad));
    }
    const seen = foot < 1e8,
      dist = Math.hypot(cx - cx0, cz - cz0);
    const small = area < 120000,
      big = area > 900000;
    let g = seen ? clamp(foot * 3.2, 2.2, 8) : clamp(dist / 260, 4, 10);
    if (big) g = Math.max(g, seen ? 12 : 16);
    const pad = small ? 45 : 30;
    const x0 = ox + c.i0 * cell - pad,
      z0 = oz + c.j0 * cell - pad,
      W = (c.i1 - c.i0 + 1) * cell + 2 * pad,
      D = (c.j1 - c.j0 + 1) * cell + 2 * pad;
    const cap = seen ? 60000 : big ? 90000 : 14000,
      est = (c.cnt * cell * cell * 1.6) / (g * g);
    if (est > cap) g *= Math.sqrt(est / cap);
    const gw = Math.ceil(W / g) + 1,
      gd = Math.ceil(D / g) + 1,
      N = gw * gd;
    const R = rng(c.id * 7919 + 13);
    const hmax = Math.max(c.h, 1.5),
      fmean = c.f / c.cnt;
    const hs = clamp(rad * 0.42, 11, 30),
      warp = clamp(rad * 0.3, 6, 22),
      amp = clamp(hmax * 0.6, 0.8, 3.0);
    const fine = g < 6.5,
      trees = g < 9 && !big;
    const sats = [];
    if (small && c.cnt > 2) {
      const m = 1 + ((R() * 3) | 0),
        side = R() < 0.5 ? 1 : -1;
      for (let s = 0; s < m; s++) {
        const sg = R() < 0.8 ? side : -side,
          a = GA + (R() - 0.5) * 2.2,
          dx = -Math.sin(a) * sg,
          dz = Math.cos(a) * sg;
        let t = 0;
        while (t < rad * 3 && samp(H0, cx + dx * t, cz + dz * t) > 0) t += 4;
        t += 2 + R() * R() * 40;
        const r = 4 + R() * R() * 16;
        sats.push([cx + dx * t, cz + dz * t, r, 0.4 + r * (0.06 + R() * 0.08)]);
      }
    }
    const lobes = [],
      cuts = [];
    if (small) {
      const ex = ((c.i1 - c.i0 + 1) * cell) / 2,
        ez = ((c.j1 - c.j0 + 1) * cell) / 2,
        along = ex > ez;
      for (let s = 0, m = 2 + ((R() * 3) | 0); s < m; s++) {
        const t = ((s + 0.2 + R() * 0.6) / m) * 1.6 - 0.8,
          o = (R() - 0.5) * 0.8;
        lobes.push([
          cx + (along ? t : o) * ex,
          cz + (along ? o : t) * ez,
          rad * (0.35 + 0.5 * R()),
          0.45 + 1.0 * R() * (s === 1 ? 1.2 : 0.8),
        ]);
      }
      for (let s = 0, m = 1 + ((R() * 2.2) | 0); s < m; s++) {
        const t = (R() - 0.5) * 1.3,
          a = (along ? 0 : 1.57) + (R() - 0.5) * 0.9;
        cuts.push([
          cx + (along ? t * ex : 0),
          cz + (along ? 0 : t * ez),
          Math.cos(a),
          Math.sin(a),
          3 + R() * 6,
          0.5 + R() * 0.8,
        ]);
      }
    }
    const Hh = new Float32Array(N).fill(-20),
      Wd = new Float32Array(N),
      Cv = new Float32Array(N),
      Tn = new Float32Array(N);
    const own = (x, z) => {
      const i = clamp(((x - ox) / cell) | 0, 0, n - 1),
        j = clamp(((z - oz) / cell) | 0, 0, n - 1);
      return lab[j * n + i] === c.id;
    };
    const off = c.id * 31.7;
    for (let j = 0; j < gd; j++)
      for (let i = 0; i < gw; i++) {
        const x = x0 + i * g,
          z = z0 + j * g,
          k = j * gw + i;
        if (!own(x, z) || inB(x, z, g * 2)) continue;
        let b = samp(H0, x, z);
        if (b < -9 && !sats.length) continue;
        const wx = noise(x / 70 + off, z / 70) * warp * 1.6 + noise(x / 23, z / 23 + off) * warp * 0.5,
          wz = noise(x / 70 - off, z / 70 + 9) * warp * 1.6 + noise(x / 23 + 5, z / 23) * warp * 0.5;
        b = samp(H0, x + wx, z + wz);
        const mass = noise(x / (hs * 2.6) + off, z / (hs * 2.6)) * 1.8;
        let prof = 0.95 + 0.25 * mass,
          cut = 0;
        if (small && b > -4) {
          let w = 0.12,
            acc = 0.12 * 0.6;
          for (const l of lobes) {
            const q = Math.exp(-((x - l[0]) ** 2 + (z - l[1]) ** 2) / (l[2] * l[2]));
            w += q;
            acc += q * l[3];
          }
          prof = acc / w + 0.2 * mass;
          for (const q of cuts) {
            const d = Math.abs((x - q[0]) * q[2] + (z - q[1]) * q[3] + noise(x / 15, z / 15) * 6);
            cut = Math.max(cut, q[5] * (1 - sstep(q[4] * 0.3, q[4] + g, d)));
          }
        }
        let h = b > 0 ? hmax * Math.pow(Math.min(1.2, b / hmax), 0.8) * prof : b * 0.55;
        if (cut > 0 && h > 0) h -= cut * (h * 0.8 + 0.4);
        const land = sstep(-3.5, 1.2, b);
        humps(x + wx * 0.4 + off, z + wz * 0.4, hs, hp);
        const dome = 1 - sstep(0.15, 0.95, hp.d),
          joint = 1 - sstep(0.0, Math.max(0.16, (g * 1.3) / hs), hp.e);
        const lvl = (hp.id - 0.5) * 1.5;
        h += land * amp * (0.75 * dome + lvl * (1 - joint) * 0.8 - 0.9 * joint + 0.35 * hp.dv * dome - 0.25);
        let cav = Math.max(joint * 0.8, cut);
        if (fine) {
          humps(x * 1.0 - off, z + 77, hs * 0.38, hq);
          const j2 =
            (1 - sstep(0.0, 0.3, hq.e)) *
            sstep(0.35, 0.6, hash((hp.id * 997) | 0, 3, 9) + 0.25 * noise(x / 40, z / 40));
          h += land * amp * 0.3 * (hq.id - 0.5 - j2 * 0.8);
          cav = Math.max(cav, j2 * 0.55);
        }
        h += land * noise(x / 9, z / 9) * 0.25;
        for (const s of sats) {
          const dx = (x - s[0]) / s[2],
            dz = (z - s[1]) / s[2];
          const q = 1 - Math.sqrt(dx * dx * 1.3 + dz * dz * 0.7) + 0.35 * noise(x / 8 + 3, z / 8);
          if (q > -0.6) h = Math.max(h, q > 0 ? s[3] * Math.sqrt(q) + 0.1 : q * 5);
        }
        const f = samp(F0, x + wx, z + wz);
        const patch = fbm(x / 90 + off, z / 90, 3) * 1.6;
        const wood =
          h > 0 && f > 0.04
            ? sstep(0.3, 0.6, f * 1.3 + patch * 0.8 * sstep(0.04, 0.3, f) - 0.1) * sstep(1.0, 2.6, h + patch * 2)
            : 0;
        Hh[k] = Math.max(h, -8);
        Wd[k] = wood;
        Cv[k] = cav;
        Tn[k] = hp.id;
      }
    const S = new Float32Array(Hh);
    if (!trees)
      for (let j = 0; j < gd; j++)
        for (let i = 0; i < gw; i++) {
          const k = j * gw + i;
          if (Wd[k] > 0) {
            const x = x0 + i * g,
              z = z0 + j * g;
            S[k] += Wd[k] * (6 + 4 * noise(x / 45, z / 45) + 3.5 * (hash(i, j, c.id) - 0.3));
          }
        }
    const map = new Int32Array(N).fill(-1),
      i0 = ni;
    const at = (i, j) => S[clamp(j, 0, gd - 1) * gw + clamp(i, 0, gw - 1)];
    const r2 = Math.max(1, Math.round(7 / g));
    const gv = (i, j) => {
      const k = j * gw + i;
      if (map[k] >= 0) return map[k];
      const y = S[k],
        nx = at(i - 1, j) - at(i + 1, j),
        nz = at(i, j - 1) - at(i, j + 1),
        l = Math.hypot(nx, 2 * g, nz);
      const avg =
        (Math.max(at(i - r2, j), -1) +
          Math.max(at(i + r2, j), -1) +
          Math.max(at(i, j - r2), -1) +
          Math.max(at(i, j + r2), -1)) /
        4;
      const cav = clamp(Cv[k] * 0.6 + (avg - Math.max(y, -1)) * 0.45);
      return (map[k] = vert(
        x0 + i * g,
        y,
        z0 + j * g,
        nx / l,
        (2 * g) / l,
        nz / l,
        Wd[k],
        cav,
        Tn[k],
        trees ? 0 : 2,
        Hh[k],
        fmean,
      ));
    };
    for (let j = 0; j < gd - 1; j++)
      for (let i = 0; i < gw - 1; i++) {
        const k = j * gw + i,
          a = S[k],
          b = S[k + 1],
          d = S[k + gw],
          e = S[k + gw + 1];
        if (Math.max(a, b, d, e) < -1.5 || Math.min(a, b, d, e) < -15) continue;
        const A = gv(i, j),
          Bv = gv(i + 1, j),
          C = gv(i, j + 1),
          E = gv(i + 1, j + 1);
        if ((i + j) & 1) {
          tri(A, C, Bv);
          tri(Bv, C, E);
        } else {
          tri(A, C, E);
          tri(A, E, Bv);
        }
      }
    if (trees) {
      const sp = Math.max(4.6, g * 1.1),
        cnt = Math.floor(((W * D) / (sp * sp)) * 1.3);
      for (let t = 0; t < cnt; t++) {
        const x = x0 + R() * W,
          z = z0 + R() * D,
          i = Math.round((x - x0) / g),
          j = Math.round((z - z0) / g),
          k = j * gw + i,
          r = R();
        const w = Wd[k] || 0;
        if (r > w * 0.95 || Hh[k] < 0.8) continue;
        const y = Hh[k] - 0.6,
          tall = (3.5 + 7 * R() * (0.4 + 0.6 * w)) * (0.7 + 0.6 * (noise(x / 60, z / 60) + 0.5)),
          rr = sp * (0.5 + 0.45 * R()),
          tone = R(),
          con = R() < 0.55;
        const sides = 5,
          ph = R() * 6.28,
          ring = [],
          ring2 = [];
        const top = vert(
          x + (R() - 0.5) * rr * 0.5,
          y + tall,
          z + (R() - 0.5) * rr * 0.5,
          0,
          1,
          0,
          1,
          0,
          tone,
          1,
          1,
          con ? 1 : 0,
        );
        for (let s = 0; s < sides; s++) {
          const a = ph + (s / sides) * 6.283,
            ca = Math.cos(a),
            sa = Math.sin(a),
            q = 0.8 + 0.4 * R();
          const m = con ? 0.55 : 0.8,
            lo = con ? 0.85 : 0.9;
          ring.push(
            vert(
              x + ca * rr * m * q,
              y + tall * (con ? 0.62 : 0.78),
              z + sa * rr * m * q,
              ca * 0.8,
              0.6,
              sa * 0.8,
              1,
              0.2,
              tone,
              1,
              0.7,
              con ? 1 : 0,
            ),
          );
          ring2.push(
            vert(
              x + ca * rr * lo * q,
              y + tall * (con ? 0.12 : 0.25),
              z + sa * rr * lo * q,
              ca * 0.97,
              0.2,
              sa * 0.97,
              1,
              0.8,
              tone,
              1,
              0.15,
              con ? 1 : 0,
            ),
          );
        }
        for (let s = 0; s < sides; s++) {
          const s1 = (s + 1) % sides;
          tri(top, ring[s1], ring[s]);
          tri(ring[s], ring[s1], ring2[s]);
          tri(ring[s1], ring2[s1], ring2[s]);
        }
      }
    }
    if (ni > i0) chunks.push({ i0, n: ni - i0, c: [x0 + W / 2, 10, z0 + D / 2], r: Math.hypot(W, D) / 2 + 20 });
  }
  return { V: V.subarray(0, nv * 12), I: I.subarray(0, ni), chunks, nv };
}

export async function addBackdrop(E) {
  const T = E.terrain,
    F = T.far;
  if (!F) return;
  const L = E.layout,
    cams = [...Object.values(L.views || {}), ...(L.shots || []).flatMap((s) => [s.from, s.to].filter(Boolean))];
  const M = buildBackdrop(F, T.bounds, cams);
  if (!M.I.length) return;
  const api = E.helpers.api,
    vb = api.buffer(M.V, 'vertex'),
    ib = api.buffer(M.I, 'index');
  const at = (l) => ({ shaderLocation: l, offset: l * 12, format: 'float32x3' });
  const o = {
    label: 'backdrop',
    cull: 'none',
    buffers: [{ arrayStride: 48, attributes: [at(0), at(1), at(2), at(3)] }],
    code: /* wgsl */ `
  struct V { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec3f, @location(3) b: vec3f };
  @vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec3f, @location(3) b: vec3f) -> V { return V(toClip(p), p, n, a, b); }
  fn bd_n(uv: vec2f, tile: f32, px: f32) -> vec4f { return noiseTex(uv / tile, log2(max(px * 512.0 / tile, 1.0))); }
  @fragment fn fs(v: V) -> SurfaceOut {
    if (insideTerrain(v.p.xz)) { discard; }
    let px = pixelSize(v.p);
    //
    let q = vec2f(v.p.x * 0.91 + v.p.z * 0.41, v.p.z * 0.91 - v.p.x * 0.41 + v.p.y * 1.3);
    let m1 = bd_n(q, 420.0, px); let m2 = bd_n(q.yx + 31.0, 110.0, px); let m3 = bd_n(q + 7.0, 37.0, px);
    var n = normalize(v.n); var s = makeSurface(v.p, n);
    s.roughness = 0.9; s.specular = 0.025;
    let leaf = mix(vec3f(0.028, 0.034, 0.016), vec3f(0.052, 0.058, 0.022), v.a.z);
    if (v.b.x > 0.5 && v.b.x < 1.5) {
      let k = m3.b * 0.6 + m3.g * 0.4;
      s.normal = normalize(n + (vec3f(m3.r, m3.g, m3.b) - 0.5) * 1.4);
      s.albedo = mix(leaf * 1.25, leaf * 0.85, v.b.z) * (0.6 + 0.8 * k);
      s.wrap = 0.35; s.ao = mix(0.35, 0.95, v.b.y); s.sunOcclusion = mix(0.25, 1.0, smoothstep(0.1, 0.8, v.b.y)) * (0.4 + 1.0 * k);
    } else {
      let h = v.b.y; let cav = v.a.y;
      let grain = (m2.r - 0.5) * 0.9 + (m3.g - 0.5) * 0.8 + (m3.a - 0.5) * 0.5;
      //
      var rock = mix(vec3f(0.215, 0.200, 0.180), vec3f(0.175, 0.168, 0.158), smoothstep(1.5, 4.5, h + grain * 2.0));
      rock *= (0.82 + 0.36 * v.a.z) * (1.0 + grain * 0.75) * (0.9 + 0.2 * m1.r);
      let lich = smoothstep(0.56, 0.68, m2.g * 0.6 + m3.r * 0.4) * smoothstep(1.0, 3.0, h);
      rock = mix(rock, vec3f(0.085, 0.082, 0.072), lich * 0.7);
      //
      let veg = smoothstep(0.35, 0.7, cav + (m2.g - 0.5) * 0.8 + v.b.z * 0.8 - 0.1) * smoothstep(1.2, 2.5, h);
      var col = mix(rock, vec3f(0.085, 0.080, 0.040) * (0.7 + 0.6 * m3.r), veg * 0.8);
      let wet = 1.0 - smoothstep(0.2, 1.1 + 0.8 * m2.r, h + (m3.g - 0.5) * 0.5);
      col = mix(col, vec3f(0.050, 0.045, 0.038), wet * 0.9);
      let wood = smoothstep(0.3, 0.6, v.a.x + (m2.r - 0.5) * 0.6);
      let crown = smoothstep(0.2, 0.8, m3.b * 0.7 + m2.b * 0.3);
      let under = select(vec3f(0.05, 0.05, 0.03), leaf * (0.5 + 1.0 * crown), v.b.x > 1.5);
      s.albedo = mix(col, under, wood);
      let bump = (vec3f(m3.r, 0.5, m3.g) - 0.5) * (0.7 + wood) + (vec3f(m2.g, 0.5, m2.r) - 0.5) * 0.5;
      s.normal = normalize(n + bump);
      s.wrap = 0.35 * wood;
      s.ao = (1.0 - 0.55 * cav) * mix(1.0, 0.45 + 0.5 * crown * step(1.5, v.b.x), wood);
      s.sunOcclusion = (1.0 - 0.45 * cav) * mix(1.0, mix(0.45, 0.4 + 0.8 * crown, step(1.5, v.b.x)), wood);
    }
    return shade(s);
  }`,
  };
  const r = await E.pipeline(o);
  const vis = (pl, c) => {
    for (let i = 0; i < 5; i++) {
      const p = pl[i];
      if (p[0] * c.c[0] + p[1] * c.c[1] + p[2] * c.c[2] + p[3] < -c.r) return false;
    }
    return true;
  };
  E.draws.push({
    ...o,
    ...r,
    pass: 'opaque',
    order: 1000,
    reflect: true,
    enabled: true,
    shadow: false,
    owner: 'host.backdrop',
    name: 'backdrop',
    draw(p, v) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      let a = -1,
        e = 0;
      for (const c of M.chunks) {
        if (v?.planes && !vis(v.planes, c)) continue;
        if (a >= 0 && c.i0 === e) {
          e += c.n;
          continue;
        }
        if (a >= 0) p.drawIndexed(e - a, 1, a);
        a = c.i0;
        e = a + c.n;
      }
      if (a >= 0) p.drawIndexed(e - a, 1, a);
    },
  });
}

export function terrainShadow(ctx) {
  const N = 128,
    idx = new Uint16Array(N * N * 6);
  let q = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i,
        b = a + 1,
        c = a + N + 1,
        d = c + 1;
      idx.set([a, c, b, b, c, d], q);
      q += 6;
    }
  const ib = ctx.buffer(idx, 'index'),
    K = 4;
  return ctx.addDraw({
    label: 'terrain-shadow',
    shadowOnly: true,
    shadow: 'static',
    code: /* wgsl */ `
  @vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f {
    let g = (vec2f(f32(k % ${K}u), f32(k / ${K}u)) + vec2f(f32(i % ${N + 1}u), f32(i / ${N + 1}u)) / ${N}.0) / ${K}.0;
    let half = 0.5 / length(vec3f(frame.viewProj[0].x, frame.viewProj[1].x, frame.viewProj[2].x)) * 1.5;
    let c = (frame.invViewProj * vec4f(0.0, 0.0, 0.5, 1.0)).xyz;
    let t = dot(vec3f(c.x, 6.0, c.z) - c, vec3f(0.0, 1.0, 0.0)) / min(frame.camFwd.y, -0.1);
    let ctr = (c + frame.camFwd * t).xz;
    var xz = ctr + (g * 2.0 - 1.0) * half; var cell = 2.0 * half / ${N * K}.0;
    if (half > frame.terrainSize.x * 0.4) {
      xz = frame.terrainMin + g * frame.terrainSize; cell = frame.terrainSize.x / ${N * K}.0;
    }
    xz = clamp(xz, frame.terrainMin, frame.terrainMin + frame.terrainSize);
    var h = terrainHeight(xz) - 0.03;
    let fp = frame.reserved[6];
    if (fp.w > 0.0) {
      let e = clamp(max(cell, fp.w + fp.z * distance(xz, fp.xy)), 0.15, 4.0);
      var lo = h + 0.03;
      for (var j = -2; j <= 2; j++) {
        for (var i = -2; i <= 2; i++) {
          lo = min(lo, terrainHeight(xz + vec2f(f32(i), f32(j)) * (0.5 * e)));
        }
      }
      h = lo - 0.06 - 0.08 * e;
    }
    return toClip(vec3f(xz.x, h, xz.y));
  }`,
    draw(p) {
      p.setIndexBuffer(ib, 'uint16');
      p.drawIndexed(idx.length, K * K);
    },
  });
}
