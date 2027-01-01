import { hash2, vnoise, clamp, sat, lerp, sstep, un8 } from '../trees/util.js';

const AT = { CW: 128, CH: 256, COLS: 12, AW: 1536, AH: 768, HW: 0.3, Y0: -0.04, Y1: 1.06, SNOW: 0.081 };
const EYE = [-1.5, 1.8, 8];

export const KNOBS = {
  gvOn: 1,
  gvFree: 1,
  gvSun: 1.05,
  gvAmb: 1.0,
  gvSnow: 0.5,
  gvForm: 1.0,
  gvDens: 1.45,
  gvFar: 1.0,
  gvWarm: 1.0,
  gvModel: 1.5,
  gvLayer: 0.4,
  gvSoft: -0.5,
  gvCool: 1.0,
  gvGold: 1.1,
  gvGoldFar: 1.2,
  gvMid: 0.9,
  gvAir: 0.72,
  gvSnowFar: 0.0,
  gvSoftFar: 0.0,
  gvLift: 0.75,
  gvTone: 1.4,
  gvBough: 1.6,
  gvAirFar: 0.62,
  gvNear: 2.4,
  gvFleck: 0.4,
  gvTop: 1.4,
  gvGap: 1.0,
  gvCrisp: 1.0,
  gvSkyFar: 1.3,
  gvForm2: 1.0,
  gvRecede: 1.0,
  gvRich: 0.6,
  gvSunFar: 0.75,
};
export const uniforms = (U, P) => {
  U.set([P.gvForm2, P.gvRecede, P.gvRich, P.gvSunFar], 188);
  U.set([P.gvTop, P.gvGap, P.gvCrisp, P.gvSkyFar], 184);
  U.set([P.gvBough, P.gvAirFar, P.gvNear, P.gvFleck], 180);
  U.set([P.gvSnowFar, P.gvSoftFar, P.gvLift, P.gvTone], 176);
  uniforms0(U, P);
};
const uniforms0 = (U, P) =>
  U.set(
    [
      P.gvOn,
      P.gvSun,
      P.gvAmb,
      P.gvSnow,
      P.gvForm,
      P.gvDens,
      P.gvFar,
      P.gvWarm,
      P.gvModel,
      P.gvLayer,
      P.gvSoft,
      P.gvCool,
      P.gvGold,
      P.gvGoldFar,
      P.gvMid,
      P.gvAir,
    ],
    160,
  );

let loading = null;
export function load() {
  return (loading ||= (async () => {
    const r = await fetch(new URL('./wood-crowns.bin', import.meta.url));
    if (!r.ok) throw new Error('wood-crowns.bin missing');
    const s = r.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  })());
}
export function upload(dev, tex, layer, data) {
  dev.queue.writeTexture({ texture: tex, origin: [0, 0, layer] }, data, { bytesPerRow: AT.AW * 4 }, [AT.AW, AT.AH, 1]);
}

function grid(c) {
  const G = new Map(),
    key = (i, j) => (i + 8192) * 16384 + j + 8192,
    NONE = [];
  return {
    put: (o, x, z) => {
      const k = key(Math.floor(x / c), Math.floor(z / c));
      let l = G.get(k);
      if (!l) G.set(k, (l = []));
      l.push(o);
    },
    each: (x, z, r, f) => {
      const i0 = Math.floor((x - r) / c),
        i1 = Math.floor((x + r) / c),
        j0 = Math.floor((z - r) / c),
        j1 = Math.floor((z + r) / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const o of G.get(key(i, j)) || NONE) f(o);
    },
  };
}

const HDR = 4,
  NBIN = 8;

export function expand(trees, lib, N0, L, O = {}) {
  const t0 = performance.now();
  const sun = L.sun?.dir || [0.84, 0.1, -0.53],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl;
  const tanE = Math.max(0.1, sun[1] / sl) * 3.2;
  const bodies = [],
    all = [];
  for (let i = N0; i < trees.length; i++) {
    const t = trees[i];
    if (!t.gv?.list) continue;
    const dx = t.x - EYE[0],
      dz = t.z - EYE[2],
      d = Math.hypot(dx, dz) || 1,
      fx = dx / d,
      fz = dz / d,
      rx = -fz,
      rz = fx;
    const B = { i, t, fx, fz, rx, rz, d, list: [], far: sstep(1100, 1700, d) };
    for (const e of t.gv.list) {
      const ex = e.x - t.x,
        ez = e.z - t.z;
      e.lx = ex * rx + ez * rz;
      e.lz = ex * fx + ez * fz;
      e.ly = e.y - t.y;
      e.B = B;
      B.list.push(e);
      all.push(e);
    }
    bodies.push(B);
  }
  const BW = 8,
    bk = new Map();
  for (const e of all) {
    e.al = e.x * sx + e.z * sz;
    e.ac = e.z * sx - e.x * sz;
    const k = Math.floor(e.ac / BW);
    let l = bk.get(k);
    if (!l) bk.set(k, (l = []));
    l.push(e);
  }
  for (const l of bk.values()) l.sort((p, q) => p.al - q.al);
  const G = grid(10);
  for (const e of all) G.put(e, e.x, e.z);
  const NONE = [];
  for (const [k, l] of bk) {
    const nb = [bk.get(k - 1) || NONE, l, bk.get(k + 1) || NONE],
      ptr = [0, 0, 0];
    for (const e of l) {
      let top = -1e9;
      const reach = Math.min(55, e.h * 2.5);
      for (let m = 0; m < 3; m++) {
        const c = nb[m];
        while (ptr[m] < c.length && c[ptr[m]].al <= e.al) ptr[m]++;
        for (let q = ptr[m]; q < c.length; q++) {
          const o = c[q],
            al = o.al - e.al;
          if (al > reach) break;
          if (al < 0.5) continue;
          const ac = Math.abs(o.ac - e.ac),
            cr = Math.min(7.5, o.h * 0.2 * o.w + e.h * 0.05);
          if (ac > cr) continue;
          const y = o.y + o.h * (1 - (0.75 * ac) / cr) - al * tanE;
          if (y > top) top = y;
        }
      }
      let crowd = 0,
        front = 0,
        ftop = 0;
      const rr = e.h * 0.55,
        B = e.B,
        slopeV = (e.y - EYE[1]) / B.d;
      G.each(e.x - B.fx * 6, e.z - B.fz * 6, rr + 6, (q) => {
        if (q === e) return;
        const dx = q.x - e.x,
          dz = q.z - e.z,
          ll = Math.hypot(dx, dz);
        const al = dx * B.fx + dz * B.fz;
        if (al < -0.5 && al > -22) {
          const ac = Math.abs(dx * B.rx + dz * B.rz),
            cr = q.h * 0.17 * q.w;
          if (ac < cr) {
            const yy = (q.y + q.h * (1 - (0.8 * ac) / cr) - al * slopeV - e.y) / e.h;
            if (yy > ftop) ftop = yy;
          }
        }
        if (ll > rr) return;
        const w = (1 - ll / rr) * sat((q.y + q.h - e.y) / e.h);
        crowd += w;
      });
      e.shade = clamp((top - e.y) / e.h, -0.2, 0.8);
      e.crowd = sat(crowd / 3);
      e.front = clamp(ftop, 0, 0.7);
      const t = e.B.t,
        face = -(t.tx * sx + t.tz * sz);
      e.mass = sat(0.5 + face * 1.0 + (e.knot - 0.5) * 1.1 + (e.tone - 0.5) * 0.9);
      const fk = sstep(800, 1400, e.B.d);
      if (fk > 0) {
        const side = (e.ox || 0) * sx + (e.oz || 0) * sz;
        const body = sat(0.4 + side * 0.7 + clamp(face, -0.5, 0.5) * 0.8 + (e.tone - 0.5) * 0.4);
        e.mass = lerp(e.mass, body, fk);
        e.shade = lerp(e.shade, lerp(0.7, 0.15, sstep(0.35, 0.8, body)), fk * 0.75);
        e.front = lerp(e.front, 0.4, fk * 0.6);
        e.crowd = lerp(e.crowd, 0.6, fk * 0.7);
        e.snow = lerp(e.snow, 0.35, fk * 0.7);
      }
      e.hasMass = 0.6;
    }
  }
  {
    const da = 0.02,
      cols = new Map();
    for (const e of all) {
      const dx = e.x - EYE[0],
        dz = e.z - EYE[2];
      e.dd = Math.hypot(dx, dz);
      e.bb = Math.atan2(dx, -dz);
      e.rank = 0.5;
      e.step = 0.5;
      if (e.dd < 500 || e.dd > 2400) continue;
      const k = Math.floor(e.bb / da);
      let l = cols.get(k);
      if (!l) cols.set(k, (l = []));
      l.push(e);
    }
    for (const l of cols.values()) {
      l.sort((p, q) => p.dd - q.dd);
      let i0 = 0,
        hz = -1e9;
      const close = (i1) => {
        let lo = 1e9,
          hi = -1e9;
        for (let i = i0; i < i1; i++) {
          const e = l[i],
            el = (e.y + e.h - EYE[1]) / e.dd;
          e.el = el;
          if (el > hz - 0.004) {
            lo = Math.min(lo, el);
            hi = Math.max(hi, el);
          }
        }
        const span = Math.max(hi - lo, 0.012);
        for (let i = i0; i < i1; i++) {
          const e = l[i];
          e.rank = hi < lo ? 0.3 : sat((e.el - (hi - span)) / span);
        }
        for (let i = i0; i < i1; i++) hz = Math.max(hz, l[i].el);
        i0 = i1;
      };
      for (let i = 1; i < l.length; i++)
        if (l[i].dd - l[i - 1].dd > 45 || l[i].dd - l[i0].dd > 110 + 0.06 * l[i0].dd) close(i);
      close(l.length);
    }
    for (const e of all) {
      if (e.dd < 500 || e.dd > 2400) continue;
      const w = vnoise(e.bb * 6, e.dd / 500, 4101) * 1.6;
      const ph = Math.log(e.dd) * 7.5 + w;
      e.step = 0.5 + 0.5 * Math.sin(ph * 2.2);
    }
  }
  const nb = trees.length - N0;
  let cap = nb * HDR + 16;
  for (const B of bodies) {
    const t = B.t;
    B.list.sort((p, q) => p.lz - q.lz);
    for (const e of B.list) {
      const k = B.d / (B.d + e.lz),
        ey = EYE[1] - t.y;
      e.w0 = [e.lx, e.ly, e.lz, e.h];
      e.lx *= k;
      e.ly = ey + (e.ly - ey) * k;
      e.h *= k;
      e.lz = 0;
    }
    const ey = EYE[1] - t.y;
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      zf = 0;
    const sh = B.list.length > 3 ? clamp(t.tx * B.rx + t.tz * B.rz, -1, 1) : 0;
    B.sh = sh;
    for (const e of B.list) {
      const k = B.d / (B.d + e.lz),
        hw = e.h * e.w * AT.HW * (B.d < 900 ? 1.05 : 0.95);
      e.px0 = (e.lx - hw) * k;
      e.px1 = (e.lx + hw) * k;
      x0 = Math.min(x0, e.px0);
      x1 = Math.max(x1, e.px1);
      const lo = ey + (e.ly + AT.Y0 * e.h - ey) * k,
        hi = ey + (e.ly + 1.02 * e.h - ey) * k;
      y0 = Math.min(y0, lo - sh * e.px0, lo - sh * e.px1);
      y1 = Math.max(y1, hi - sh * (e.lx * k - hw * 0.3 * k), hi - sh * (e.lx * k + hw * 0.3 * k));
      zf = Math.max(zf, -e.lz);
    }
    const m = 0.3 + B.d * 0.0012;
    B.box = [x0 - m, x1 + m, y0 - m, y1 + m];
    B.zf = zf;
    B.m = m;
    B.bins = [];
    const nbin = B.list.length < 6 ? 1 : NBIN;
    B.nbin = nbin;
    const bw = (B.box[1] - B.box[0]) / nbin;
    for (let b = 0; b < nbin; b++) {
      const a = B.box[0] + b * bw - m,
        c = a + bw + 2 * m;
      const l = B.list.filter((e) => e.px1 > a && e.px0 < c);
      B.bins.push(l);
      cap += 2 * l.length;
    }
    cap += 2 + 2 * (B.list.length + (B.t.gv.behind?.length || 0));
  }
  const f = new Float32Array(cap * 4),
    u = new Uint32Array(f.buffer);
  let at = nb * HDR;
  for (const B of bodies) {
    const o = (B.i - N0) * HDR * 4;
    f.set([B.fx, B.fz, B.zf, B.far], o);
    f.set(B.box, o + 4);
    u.set([at, B.nbin, 1, sx * B.rx + sz * B.rz >= 0 ? 1 : 0], o + 8);
    f.set([B.d, sat(Math.log(B.d / 180) / Math.log(2600 / 180)), B.sh, 1 - sstep(300, 900, B.d)], o + 12);
    const bi = at;
    at += 2;
    B.bins.forEach((l, b) => {
      u[bi * 4 + b] = (at << 8) | Math.min(255, l.length);
      for (const e of l.slice(0, 255)) {
        f.set([e.lx, e.ly, e.lz, e.h], at * 4);
        f[at * 4 + 4] = e.w * AT.HW * e.h;
        u[at * 4 + 5] = (e.m & 255) | (Math.round(sat(e.rank) * 255) << 8) | (Math.round(sat(e.step) * 255) << 16);
        u[at * 4 + 6] = un8((e.shade + 0.2) / 1.3, e.crowd, e.front, e.tone);
        u[at * 4 + 7] = un8(e.snow / 1.3, e.lean * 10 + 0.5, e.mass, e.form ?? 0.5);
        at += 2;
      }
    });
  }
  const count = new Uint16Array(nb);
  let most = 0;
  for (const B of bodies) {
    const o = (B.i - N0) * HDR * 4,
      t = B.t;
    let L = B.list;
    B.reach = 0;
    if (t.gv.behind?.length) {
      const face = -(t.tx * sx + t.tz * sz);
      L = B.list
        .concat(
          t.gv.behind.map((e) => {
            const ex = e.x - t.x,
              ez = e.z - t.z,
              lz = ex * B.fx + ez * B.fz;
            B.reach = Math.max(B.reach, Math.hypot(ex, ez, e.y - t.y) + e.h);
            return {
              ...e,
              lz,
              w0: [ex * B.rx + ez * B.rz, e.y - t.y, lz, e.h],
              shade: 0.3,
              crowd: 0.5,
              front: 0.35,
              rank: 0.5,
              step: 0.5,
              mass: sat(0.5 + face + (e.knot - 0.5) * 1.1 + (e.tone - 0.5) * 0.9),
            };
          }),
        )
        .sort((p, q) => p.w0[2] - q.w0[2]);
    }
    const n = Math.min(L.length, 255);
    u[o + 10] = at;
    count[B.i - N0] = n;
    most = Math.max(most, n);
    for (let k = 0; k < n; k++) {
      const e = L[k],
        [x, y, z, h] = e.w0;
      f.set([x, y, z, h], at * 4);
      f[at * 4 + 4] = e.w * AT.HW * h;
      u[at * 4 + 5] = (e.m & 255) | (Math.round(sat(e.rank) * 255) << 8) | (Math.round(sat(e.step) * 255) << 16);
      u[at * 4 + 6] = un8((e.shade + 0.2) / 1.3, e.crowd, e.front, e.tone);
      u[at * 4 + 7] = un8(e.snow / 1.3, e.lean * 10 + 0.5, e.mass, e.form ?? 0.5);
      at += 2;
    }
  }
  const dir = new Float32Array(nb * 2),
    reach = new Float32Array(nb);
  for (const B of bodies) {
    dir[(B.i - N0) * 2] = B.fx;
    dir[(B.i - N0) * 2 + 1] = B.fz;
    reach[B.i - N0] = B.reach;
  }
  return {
    count,
    dir,
    reach,
    most,
    n0: N0,
    data: f.subarray(0, at * 4),
    bodies,
    stats: { bodies: bodies.length, trees: all.length, ms: Math.round(performance.now() - t0) },
  };
}

export function bounds(X, A) {
  for (const B of X.bodies) {
    const i = B.i,
      hw = Math.max(-B.box[0], B.box[1]),
      sl = Math.abs(B.sh) * hw,
      top = B.box[3] + sl,
      bot = B.box[2] - sl;
    A.TR[i] = Math.max(A.TR[i], Math.hypot(hw, (top - bot) / 2, B.zf) + 1);
    A.TX[i] = B.t.x;
    A.TZ[i] = B.t.z;
    A.TY[i] = B.t.y + (top + bot) / 2;
    A.TH[i] = Math.max(A.TH[i], top);
    A.TT[i] = Math.max(A.TT[i], top);
    A.TW[i] = Math.max(A.TW[i], hw);
    A.TC[i] = Math.max(A.TC[i], hw * 0.8);
  }
}

export function append(tw, X) {
  const o = new Float32Array(tw.length + X.data.length);
  o.set(tw);
  o.set(X.data, tw.length);
  return o;
}

let pending = null;
export const arm = (p) => {
  pending = p;
};

let spliced = false;
export const wasSpliced = () => spliced;
export function splice(code) {
  if (!pending) return code;
  return shader(code, pending);
}
export function reset() {
  spliced = false;
}

function freeCode(W, prevV, f) {
  const cut = (a, b) => {
    const i = W.indexOf(a),
      j = W.indexOf(b, i);
    if (i < 0 || j < 0) throw new Error('groves shader: ' + a);
    return W.slice(i, j);
  };
  const sw = (t, a, b) => {
    if (!t.includes(a)) throw new Error('groves shader: ' + a);
    return t.replace(a, () => b);
  };
  let lit = cut('  let lv = iinv(I, normalize(cam));', '  return o;\n}\nfn gvHash');
  let tr = cut('fn gvTrace(', 'fn gvShade(');
  let sh = W.slice(W.indexOf('fn gvShade('));
  const head = cut('  let h = u32(-i.k.x - 1000000.0 + 0.5);', '  let fp = i.k.z;');
  tr = sw(
    tr,
    head,
    `  let h = u32(i.k.x + 0.5); let s0 = u32(i.k.w + 0.5); let n = 1u;
  let hd = vec4u(0u, 0u, 0u, u32(i.uv.w + 0.5));
`,
  );
  tr = sw(tr, 'fn gvTrace(', 'fn gwTrace(');
  tr = sw(
    tr,
    `    let e = gvF(s0 + k * 2u);
    let t = (e.z - cam.z) * iz;
    let y = (cam.y + rd.y * t - e.y) / e.w;`,
    `    let e = gvF(s0 + k * 2u);
    let y = i.uv.y;`,
  );
  tr = sw(
    tr,
    'var x = (cam.x + rd.x * t - e.x - (g2.y - 0.5) * 0.1 * y * e.w) / hw;',
    'var x = (i.uv.x - (g2.y - 0.5) * 0.1 * y * e.w) / hw;',
  );
  sh = sw(sw(sh, 'fn gvShade(', 'fn gwShade('), 'gvTrace(i, true)', 'gwTrace(i, true)');
  return `
fn gwV(vi: u32, ii: u32, lit: bool) -> IO {
  var o = ${prevV}(vi & 3u, ii, lit);
  let Dr = draws[ii];
  let h = (Dr.i - GV_N0) * ${HDR}u;
  let hd = twigs[GV_BASE + h + 2u];
  let code = u32(abs(Dr.x) + 0.5); let n = code & 255u; let st = max(code >> 8u, 1u);
  var k = (vi >> 2u) * st;
  if (k >= n) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); return o; }
  if (Dr.x > 0.0) { k = n - 1u - k; }
  let s0 = hd.z + k * 2u;
  let I = insts[Dr.i]; let A = archs[u32(I.c.w)];
  let fr = gvF(h); let hd3 = gvF(h + 3u);
  let P = I.a.xyz; let F = fr.xy; let Rt = vec2f(-F.y, F.x);
  let e = gvF(s0); let hw = bitcast<f32>(twigs[GV_BASE + s0 + 1u].x);
  let foot = P + vec3f(Rt.x * e.x + F.x * e.z, e.y, Rt.y * e.x + F.y * e.z);
  let toE = frame.camPos.xyz - (foot + vec3f(0.0, e.w * 0.5, 0.0)); let dist = max(length(toE), 0.1); let V = toE / dist;
  let hl = length(V.xz); let hv = select(-F, V.xz / max(hl, 1e-4), hl > 1e-3);
  let rt = vec2f(hv.y, -hv.x);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  let wide = 1.0 + 0.3 * f32(st - 1u); let lx = (q.x * 2.0 - 1.0) * hw * 0.85; let ly = mix(${f(AT.Y0)}, ${f(AT.Y1)}, q.y);
  let Wp = foot + vec3f(rt.x * lx * wide, ly * e.w, rt.y * lx * wide);
  o.pos = frame.viewProj * vec4f(Wp + V * min(1.5 + hw * 0.5, dist * 0.5), 1.0);
  let cam = frame.camPos.xyz - P;
  o.uv = vec4f(lx, ly, 0.0, select(0.0, 1.0, dot(normalize(frame.sunDir.xz + vec2f(1e-4, 0.0)), rt) >= 0.0));
  o.k = vec4f(f32(h), saturate(Dr.fade) * smoothstep(2.0, 8.0, dist), dist * U.a.x, f32(s0));
  if (!lit) { o.vel = staticVelocity(Wp); return o; }
  {
${lit}  }
  return o;
}
${tr}${sh}@vertex fn vsG(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return gwV(vi, ii, true); }
@vertex fn vsGD(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return gwV(vi, ii, false); }
@fragment fn fsG(i: IO) -> @location(0) vec4f { return gwShade(i); }
@fragment fn fsGD(i: IO) -> @location(0) vec2f { if (gwTrace(i, false).a < 0.4) { discard; } return i.vel; }
`;
}
export function shader(code, { base, n0, layer }) {
  const f = (v) => (+v).toFixed(5);
  const prevV = code.includes('fn rpkV(') ? 'rpkV' : 'impV';
  const W = /* wgsl */ `
const GV_BASE: u32 = ${base}u; const GV_N0: u32 = ${n0}u; const GV_LY: i32 = ${layer};
fn gvF(k: u32) -> vec4f { return bitcast<vec4f>(twigs[GV_BASE + k]); }
fn i_T(t: f32) -> f32 { return clamp(t, 0.0, 1.0); }
fn gvV(vi: u32, ii: u32, lit: bool) -> IO {
  var o = ${prevV}(vi, ii, lit);
  let Dr = draws[ii];
  if (Dr.i < GV_N0 || U.gv0.x < 0.5) { return o; }
  let h = (Dr.i - GV_N0) * ${HDR}u;
  let hd = twigs[GV_BASE + h + 2u];
  if (hd.z == 0u) { return o; }
  let I = insts[Dr.i]; let A = archs[u32(I.c.w)];
  let fr = gvF(h); let bx = gvF(h + 1u);
  let P = I.a.xyz; let F = fr.xy; let Rt = vec2f(-F.y, F.x);
  if (U.k.w < 0.5) { let gto = P.xz - frame.camPos.xz; if (dot(normalize(gto + vec2f(1e-4, 0.0)), F) < 0.5) { return o; } }
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  let hd3 = gvF(h + 3u);
  let lx0 = mix(bx.x, bx.y, q.x);
  let l = vec2f(lx0, mix(bx.z, bx.w, q.y) + hd3.z * lx0);
  let off = Rt * l.x;
  let Wp = P + vec3f(off.x, l.y, off.y);
  let toC = frame.camPos.xyz - Wp; let dist = length(toC);
  o.pos = frame.viewProj * vec4f(Wp + toC / dist * min(fr.z + 3.0 + hd3.x * 0.012, dist * 0.5), 1.0);
  if (vi >= 4u) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); }
  let cam = frame.camPos.xyz - P;
  let fp = length(cam) * U.a.x;
  o.uv = vec4f(l, dot(cam.xz, Rt), dot(cam.xz, F));
  o.k = vec4f(-1000000.0 - f32(h), saturate(Dr.fade), fp, cam.y);
  if (!lit) { o.vel = staticVelocity(Wp); return o; }
  let lv = iinv(I, normalize(cam));
  var az = atan2(lv.z, lv.x) / 6.2831853 * NA; az = floor(az - floor(az / NA) * NA);
  let ly = i32(A.e.y);
  var sa = vec4f(0.0); var sb = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let c = vec2f(0.2 + 0.2 * f32(k % 4), 0.5 + 0.25 * f32(k / 4));
    let uv = (vec2f(az, 0.0) + c) / vec2f(NA, NE);
    sa += textureSampleLevel(impA, linearSmp, uv, ly, 4.0); sb += textureSampleLevel(impB, linearSmp, uv, ly, 4.0);
  }
  let inv = 1.0 / max(sa.a, 1e-3);
  let mb = min(sb * inv, vec4f(1.0));
  let kh = normalize(frame.sunDir.xz + vec2f(1e-4, 0.0));
  o.vw = vec4f(select(vec3f(0.035, 0.045, 0.048), sa.rgb * inv, sa.a > 0.02), hd3.w * U.gv4.z);
  // the sun's own colour for the lit flanks, and how much of it reaches this stand
  let gc = P + vec3f(0.0, 10.0, 0.0);
  o.fr = vec4f(flSunColor() * tWarm() * i_T(o.air.w), max(o.dl.w, tKey(gc)));
  // shaded forest right of centre, where ranks are parted a little more
  let gbr = atan2(F.x, -F.y);
  o.vn = vec4f(select(o.vn.x, 0.0, o.vs1.w < 0.0), smoothstep(-0.56, -0.44, gbr) * (1.0 - smoothstep(-0.16, -0.08, gbr)) * smoothstep(650.0, 850.0, hd3.x) * (1.0 - smoothstep(1500.0, 2100.0, hd3.x)), hd3.x, 0.0);
  o.vc = vec4f(select(0.5, dot(mb.xyz, visW(I)), sa.a > 0.02), select(0.6, mb.a, sa.a > 0.02), fr.w, hd3.y);
  return o;
}
fn gvHash(p: vec2f) -> f32 { let q = fract(p * vec2f(0.1031, 0.1030)); let r = q + dot(q, q.yx + 33.33); return fract((r.x + r.y) * r.x); }
fn gvN(p: vec2f) -> f32 { let i = floor(p); var f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(gvHash(i), gvHash(i + vec2f(1.0, 0.0)), f.x), mix(gvHash(i + vec2f(0.0, 1.0)), gvHash(i + vec2f(1.0, 1.0)), f.x), f.y); }
struct GvHit { a: f32, sun: f32, sky: f32, snow: f32, tone: f32, up: f32, mass: f32, hm: f32, rk: vec2f };
fn gvTrace(i: IO, lit: bool) -> GvHit {
  var r: GvHit; r.a = 0.0; r.mass = 0.5; r.hm = 0.0; var am2 = vec2f(0.0); var am3 = vec2f(0.0); r.rk = vec2f(0.5); r.sun = 0.0; r.sky = 0.0; r.snow = 0.0; r.tone = 0.5; r.up = 0.5;
  let h = u32(-i.k.x - 1000000.0 + 0.5);
  let hd = twigs[GV_BASE + h + 2u]; let bx = gvF(h + 1u);
  let b = min(u32(max((i.uv.x - bx.x) / (bx.y - bx.x), 0.0) * f32(hd.y)), hd.y - 1u);
  let bw = twigs[GV_BASE + hd.x + (b >> 2u)][b & 3u];
  let s0 = bw >> 8u; let n = bw & 255u;
  let cam = vec3f(i.uv.z, i.k.w, i.uv.w);
  let rd = vec3f(i.uv.xy, 0.0) - cam;
  let iz = 1.0 / max(rd.z, 1e-3);
  let fp = i.k.z;
  let hd3 = gvF(h + 3u); let farK = smoothstep(0.55, 0.8, hd3.y);
  let nk = 1.0 - smoothstep(650.0, 1000.0, hd3.x); let lift = hd3.w * U.gv4.z;
  var tr = 1.0; var acc = vec4f(0.0); var acc2 = 0.0; var ws = 0.0;
  for (var k = 0u; k < n; k++) {
    let e = gvF(s0 + k * 2u);
    let t = (e.z - cam.z) * iz;
    let y = (cam.y + rd.y * t - e.y) / e.w;
    if (y < ${f(AT.Y0)} || y > ${f(AT.Y1)}) { continue; }
    let g = twigs[GV_BASE + s0 + k * 2u + 1u];
    let hw = bitcast<f32>(g.x);
    let g2 = unpack4x8unorm(g.w);
    var x = (cam.x + rd.x * t - e.x - (g2.y - 0.5) * 0.1 * y * e.w) / hw;
    if (abs(x) > 1.05) { continue; }
    let m = g.y & 255u;
    let fm2 = g2.w; let irr = U.gv7.x * (1.0 - smoothstep(0.3, 0.6, fp));
    let side = select(0.0, 17.0, x > 0.0);
    var cut = 1.0;
    if (irr > 0.01) {
      // one-sided crowns, boughs of uneven reach, and the odd missing whorl or broken top
      let asym = (fract(fm2 * 7.31) - 0.5) * 0.7 * sign(x);
      let reach = gvN(vec2f(y * e.w / 2.2 + fm2 * 50.0, side + fm2 * 9.0));
      let reach2 = gvN(vec2f(y * e.w / 0.9 + fm2 * 80.0, side + 3.0));
      let sc = clamp(1.0 + asym + (reach - 0.5) * 0.8 + (reach2 - 0.5) * 0.35, 0.45, 1.6);
      x = x / mix(1.0, sc, saturate(irr));
      let gapN = gvN(vec2f(y * e.w / 3.0 + fm2 * 31.0, side * 0.3 + 5.0));
      cut = mix(1.0, smoothstep(0.12, 0.3, gapN + 0.5 * (1.0 - smoothstep(0.08, 0.3, abs(x)))), saturate(irr) * step(0.45, fract(fm2 * 3.7)));
      if (fm2 > 0.9) { cut *= mix(1.0, 1.0 - smoothstep(0.78, 0.84, y + 0.06 * x), saturate(irr)); }
    }
    if (abs(x) > 1.0) { continue; }
    let lod = clamp(log2(max(fp * ${f(AT.CH / (AT.Y1 - AT.Y0))} / e.w, 1.0)) + U.gv2.z + 0.6 * U.gv4.y * farK, 0.0, 4.0);
    let xs = select(-x, x, hd.w == 1u);
    let c = vec2f(f32(m % ${AT.COLS}u) + clamp(xs * 0.5 + 0.5, 0.03, 0.97), f32(m / ${AT.COLS}u) + clamp((${f(AT.Y1)} - y) / ${f(AT.Y1 - AT.Y0)}, 0.02, 0.98));
    let s = textureSampleLevel(impA, linearSmp, c * vec2f(${f(AT.CW / 1536)}, ${f(AT.CH / 768)}), GV_LY, lod);
    if (s.a < 0.01) { continue; }
    let nearC = (1.0 - smoothstep(0.2, 0.5, fp)) * U.gv6.z;
    var a = min(s.a * U.gv1.y, 1.0) * cut;
    a = mix(a, smoothstep(0.3, 0.55, a), saturate(nearC));
    if (lit) {
      var v = s.rgb / s.a; let g1 = unpack4x8unorm(g.z);
      if (nearC > 0.01) {
        let s2 = textureSampleLevel(impA, linearSmp, c * vec2f(${f(AT.CW / 1536)}, ${f(AT.CH / 768)}), GV_LY, min(lod + 2.0, 4.0));
        let v2 = s2.rgb / max(s2.a, 0.05);
        v = max(v + (v - v2) * vec3f(0.7, 0.8, 0.4) * nearC, vec3f(0.0));
      }
      let u = saturate(y);
      let sh = g1.x * 1.3 - 0.2;
      var open = smoothstep(sh - 0.12, sh + 0.18, u);
      open = mix(open, smoothstep(0.75 - 0.8 * g2.z, 1.05 - 0.8 * g2.z, u) * (0.4 + 0.9 * g2.z), 0.36);
      open = max(open, lift * (0.35 + 0.5 * smoothstep(0.1, 0.8, u)));
      // whorls of boughs that droop outward, each lit on top and dark beneath, broken into clumps
      let bk = U.gv5.x * mix(0.65, 1.0, smoothstep(0.15, 0.4, fp)) * mix(1.0, 0.65, farK);
      let ph = g2.y * 97.0 + f32(m) * 3.1;
      let ax = abs(x);
      let tierM = max(1.3, fp * 3.2);
      var wob = sin(x * 7.0 + ph) * 0.25 + sin(y * 23.0 + x * 3.0 + ph * 2.0) * 0.2;
      if (nearC > 0.01) { wob += (gvN(vec2f(x * hw * 0.8 + ph, y * e.w * 0.5)) - 0.5) * 0.7 * saturate(nearC); }
      let tq = (y * e.w + ax * hw * (0.3 + 0.5 * fract(ph * 0.37))) / tierM + ph + wob + select(0.0, 0.45, x > 0.0);
      let ti = floor(tq); let tf = tq - ti;
      let sg = x * hw / (tierM * 1.6) + ti * 3.7;
      let hb = gvN(vec2f(sg, ti * 1.31 + ph));
      let hb2 = gvN(vec2f(sg * 1.8 + 11.0, ti * 2.17 + ph));
      var spray = 1.0; if (nearC > 0.01) { spray = mix(1.0, 0.7 + 0.6 * gvN(vec2f(x * hw * 2.5 + ph, y * e.w * 3.0)), saturate(nearC)); }
      var bough = mix(1.0, (0.5 + 0.95 * smoothstep(0.15, 0.75, tf)) * (0.55 + 0.9 * hb), bk) * spray;
      var snowN = 1.0; var fleckN = 1.0;
      if (nk > 0.01) {
        // nearer crowns: boughs of uneven spacing and droop, broken into separate sprays, in place of even whorls
        let cs = max(1.1, fp * 3.2);
        let sd = vec2f(fm2 * 61.0 + ph, side + fm2 * 23.0);
        let xm = ax * hw; let ym = y * e.w;
        let q0 = vec2f(x * hw, ym) / cs;
        let droop = 0.25 + 0.6 * fract(fm2 * 5.3 + side * 0.37);
        let warp = gvN(vec2f(xm / (cs * 3.0) + sd.x, ym / (cs * 2.5) + sd.y));
        let warp2 = gvN(vec2f(xm / (cs * 1.2) + sd.y, ym / (cs * 1.5) + sd.x));
        let tq2 = (ym + xm * droop) / (cs * (0.85 + 0.4 * fract(fm2 * 9.1))) + warp * 1.6 + warp2 * 0.45 + sd.x;
        let t2 = floor(tq2); let f2 = tq2 - t2;
        let h3 = gvN(vec2f(xm / (cs * 1.5) + t2 * 5.3, t2 * 1.7 + sd.x));
        let h4 = gvHash(vec2f(t2, sd.x + sd.y));
        let c1 = gvN(q0 * vec2f(0.5, 0.55) + sd);
        let c2 = gvN(q0 * vec2f(1.5, 2.6) + sd * 1.7);
        let e0 = 0.1 + 0.35 * h4;
        let lit2 = smoothstep(e0, e0 + 0.3, f2);
        let nb = mix(1.0, (0.42 + 1.12 * lit2) * (0.45 + 1.1 * smoothstep(0.25, 0.75, h3)) * (0.7 + 0.6 * smoothstep(0.3, 0.7, c1)) * mix(0.8, 1.2, smoothstep(0.35, 0.65, c2)), min(bk, 1.4));
        bough = mix(bough, nb, nk);
        // less snow, lying in separate patches
        let pt = gvN(q0 * vec2f(0.5, 0.7) + sd + 31.0);
        snowN = mix(1.0, 1.0 * smoothstep(0.5, 0.65, pt) * smoothstep(0.35, 0.6, c2), nk);
        fleckN = mix(1.0, 0.35, nk);
      }
      // each crown is lit on the part that shows above those in front and falls dark where it sinks behind them
      let vis = saturate((u - g1.z) / max(1.0 - g1.z, 0.3));
      let topK = mix(1.0, mix(mix(0.7, 0.25, g1.y), 1.45, smoothstep(0.0, 0.8, vis)), U.gv6.x * mix(1.0, 0.7, farK));
      let flank = mix(mix(v.x / 0.30, 0.55 + 0.6 * (v.x / 0.30), max(min(0.65, 0.55 * bk) * mix(0.6, 1.0, smoothstep(0.15, 0.35, fp)), 0.6 * nk)), 0.5 + 0.5 * min(v.x / 0.30, 2.0), farK);
      let sun = flank * mix(0.05, 1.0, open) * bough * mix(1.0, topK, 0.8 * U.gv6.y);
      let sky = mix(v.y / 0.5, 0.6 + 0.5 * min(v.y / 0.5, 2.0), farK) * mix(1.0, mix(0.6, 1.15, smoothstep(0.0, 0.95, u)) * (1.0 - 0.25 * g1.y * (1.0 - u)) * mix(0.8, 1.2, g1.w), U.gv2.x) * mix(1.0, bough, 0.75) * topK;
      let fleck = smoothstep(0.62, 0.8, hb2) * smoothstep(0.55, 0.75, tf) * (1.0 - smoothstep(0.8, 0.95, tf)) * U.gv5.w * mix(0.3, 1.0, smoothstep(0.2, 0.6, fp)) * (1.0 - 0.8 * farK);
      let w = a * tr;
      acc += vec4f(sun, sky, (v.z / ${f(AT.SNOW)} * 0.7 * snowN + fleck * 5.0 * fleckN) * g2.x * 1.3, g1.w) * w; acc2 += vis * w; ws += w; am2 += vec2f(g2.z, 0.6) * w; am3 += unpack4x8unorm(g.y).yz * w;
    }
    tr *= 1.0 - a;
    if (tr < 0.04) { tr = 0.0; break; }
  }
  r.a = 1.0 - tr;
  if (ws > 0.0) { let m = acc / ws; r.sun = m.x; r.sky = m.y; r.snow = m.z; r.tone = m.w; r.up = acc2 / ws; r.mass = am2.x / ws; r.hm = am2.y / ws; r.rk = am3 / ws; }
  return r;
}
fn gvShade(i: IO) -> vec4f {
  let r = gvTrace(i, true);
  if (r.a < 0.01) { discard; }
  let fm = U.gv1.x;
  let gtn = max(mix(vec3f(1.0), mix(vec3f(0.62, 0.85, 0.72), vec3f(1.3, 1.2, 0.95), r.tone), U.gv4.w), vec3f(0.3));
  let alb = tRigAlb(i.vw.xyz, 1.0) * mix(mix(1.0, U.gv3.z, smoothstep(0.3, 0.6, i.vc.w)), U.gv1.z, i.vc.z) * gtn;
  let sv2 = smoothstep(0.05, 0.9, i.vc.x);
  let thru = mix(i.vm.x, i.vm.y, smoothstep(0.1, 0.9, r.up));
  let hid = 1.0 - max(i.vs1.w, 0.0) * (1.0 - r.up * r.up);
  // far off, some faces still take the sun
  let mean = max(i.dl.w * mix(1.0, sv2, U.c.z) * mix(0.7, 1.2, sv2), 0.6 * U.gv7.w * smoothstep(0.55, 0.8, i.vc.w) * smoothstep(0.5, 0.85, r.mass));
  let fl = pow(max(r.sun, 0.0), 1.5); let nk2 = 1.0 - smoothstep(650.0, 1000.0, i.vn.z);
  let fl2 = 2.6 * fl / (1.0 + mix(0.6, 0.8, nk2) * fl);
  let lift = saturate(i.vw.w);
  let farM = smoothstep(0.55, 0.8, i.vc.w);
  let sun = mix(mean, min(mean, 1.0) * 1.05 * fl2 * mix(mix(0.45, 1.35, r.mass), mix(0.2, 1.25, smoothstep(0.3, 0.85, r.mass)), farM), saturate(fm)) * mix(1.0, thru, 0.5) * U.gv0.y;
  let occ = mix(0.48, 1.3, i.vc.y * i.vc.y);
  let sky = occ * mix(1.0, 1.15 * pow(max(r.sky, 0.0), 1.35), saturate(fm)) * mix(1.0, hid, 0.6) * (1.0 + 0.9 * lift * mix(1.0, 0.8, nk2));
  let warm = mix(vec3f(1.0), vec3f(1.3, 1.02, 0.66), saturate(U.gv1.w) * saturate(r.sun * 0.8));
  // shade leans cool, so lit flanks and dark cores part in hue as well
  let massK = mix(mix(1.0, mix(0.6, 1.8, r.mass), r.hm), mix(0.65, 1.6, r.mass), farM);
  let cool = mix(vec3f(1.0), vec3f(0.9, 1.0, 1.15), saturate(U.gv2.w) * (1.0 - saturate(sun)));
  // richer, less chalky light on the sunlit stands
  let rich = mix(vec3f(1.0), vec3f(1.12, 1.04, 0.72), saturate(U.gv7.z) * (1.0 - 0.5 * smoothstep(0.5, 0.9, i.vc.w)));
  var col = alb * i.dl.rgb * sun * warm * rich * mix(1.0, 0.4, smoothstep(0.16, 0.4, alb.g)) + alb * i.am.rgb * sky * massK * cool * U.gv0.z;
  let gold = smoothstep(mix(0.8, 1.1, nk2), mix(2.2, 2.5, nk2), r.sun) * max(mix(saturate(i.fr.w) * mix(1.0, thru, 0.4), max(saturate(i.fr.w), 0.55), r.hm), 0.8 * lift) * mix(U.gv3.x, U.gv3.y, smoothstep(0.55, 0.9, i.vc.w)) * (1.0 - 0.7 * saturate(i.vn.x));
  col += max(alb, vec3f(0.03)) * vec3f(1.25, 1.05, 0.7) * i.fr.rgb * gold * 0.4 * mix(1.0, 0.85, nk2);
  let farK = smoothstep(0.5, 0.85, i.vc.w);
  let sn = min(mix(0.35, 0.3, farK), saturate(i.vm.z * r.snow * U.gv0.w * (1.0 + 0.8 * U.gv4.x * farK)));
  col = mix(col, i.vs1.rgb * min(sun, 1.2) * 0.8 + i.vs2.rgb * sky, sn);
  if (i.vn.x > 0.0) { col *= mix(1.0, mix(0.9, 1.15, smoothstep(0.1, 0.9, r.up)), saturate(i.vn.x)); }
  // layers: the near ranks hold darker and clearer, the far ones step back into the air
  let lay = U.gv2.y * (1.0 - saturate(i.vn.x));
  // one forest through depth: the near ranks take a little of the air, the far ones keep their darks
  let dk = smoothstep(0.12, 0.42, i.vc.w);
  let nearK = U.gv5.z * (1.0 - dk);
  col = col * max(1.0 + lay * mix(-0.08, 0.06, i.vc.w), 0.5) * (1.0 + 0.1 * nearK) + i.am.rgb * vec3f(0.85, 1.0, 1.3) * 0.03 * nearK * mix(0.6, 1.2, saturate(r.sky));
  // far stands in shade: sky light catches the crown tops, more on some groups than others
  let fk = smoothstep(0.3, 0.7, i.vc.w) * U.gv6.w;
  let cap = mix(smoothstep(0.25, 1.0, r.up) * saturate(r.sky * 0.9), 0.1 + 0.7 * smoothstep(0.3, 1.0, r.up), farM);
  col += i.vs2.rgb * vec3f(0.8, 0.95, 1.15) * 0.16 * fk * cap * mix(0.5, 1.5, r.mass) * mix(0.8, 1.2, r.tone);
  // each layer further back steps up in value
  let rec = mix(1.0, mix(0.85, 1.5, smoothstep(0.45, 1.0, i.vc.w)), saturate(U.gv7.y));
  col += i.air.rgb * U.gv3.w * mix(1.0 + 0.5 * U.gv5.z, U.gv5.y * rec, dk) * (1.0 + 0.2 * lift);
  // in the shaded forest right of centre each rank is a little lighter along its crest and darker at its foot
  let sep = i.vn.y * (1.0 - 0.6 * smoothstep(0.4, 1.4, sun));
  if (sep > 0.001) {
    let crest = smoothstep(0.15, 0.95, r.rk.x);
    col *= mix(1.0, mix(0.8, 1.45, crest) * mix(0.85, 1.25, r.rk.y) * mix(0.9, 1.15, smoothstep(800.0, 1400.0, i.vn.z)), sep);
    col += i.vs2.rgb * vec3f(0.8, 0.95, 1.15) * 0.09 * sep * crest * smoothstep(0.3, 1.0, r.up);
  }
  let a = r.a * i.k.y;
  return vec4f(col * a, a);
}
`;
  const E = [
    [
      '@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return ' +
        prevV +
        '(vi, ii, true); }',
      W +
        '@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return gvV(vi, ii, true); }',
    ],
    ['-> IO { return ' + prevV + '(vi, ii, false); }', '-> IO { return gvV(vi, ii, false); }'],
    [
      '@fragment fn fs(i: IO) -> @location(0) vec4f {',
      '@fragment fn fs(i: IO) -> @location(0) vec4f {\n  if (i.k.x < -900000.0) { return gvShade(i); }',
    ],
    [
      '@fragment fn fsD(i: IO) -> @location(0) vec2f {',
      '@fragment fn fsD(i: IO) -> @location(0) vec2f {\n  if (i.k.x < -900000.0) { if (gvTrace(i, false).a < 0.4) { discard; } return i.vel; }',
    ],
  ];
  const m = /cv:\s*vec4f\s*,?([^}]*)\}/.exec(code);
  if (!m) throw new Error('groves shader: uniforms');
  const body = m[1].replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  let used = 0;
  body.replace(/array<\s*vec4(?:f|<f32>)\s*,\s*(\d+)u?\s*>|mat4x4(?:f|<f32>)|vec4(?:f|<f32>)/g, (s, n) => {
    used += n ? +n : s.startsWith('mat') ? 4 : 1;
    return s;
  });
  const pad = 11 - used;
  if (pad < 0) throw new Error('groves shader: no room for uniforms');
  const prev = body.trim().replace(/,$/, '');
  code = code.replace(
    m[0],
    () =>
      'cv: vec4f, ' +
      (prev ? prev + ', ' : '') +
      (pad ? 'gvp: array<vec4f, ' + pad + '>, ' : '') +
      'gv0: vec4f, gv1: vec4f, gv2: vec4f, gv3: vec4f, gv4: vec4f, gv5: vec4f, gv6: vec4f, gv7: vec4f }',
  );
  for (const [a, b] of E) {
    if (!code.includes(a)) throw new Error('groves shader: ' + a);
    code = code.replace(a, () => b);
  }
  try {
    const g = freeCode(W, prevV, f);
    spliced = true;
    return code + g;
  } catch (e) {
    console.warn('[rvalley] ' + e.message);
    return code;
  }
}
