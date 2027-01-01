import { muted as reachliquidMuted } from '../reachliquid/hooks.js';
import { muted as liquidSurfaceMuted } from '../liquid/surface/config.js';

import { makeRng } from '../../lib/rng.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';
import { wrap, sampleLog } from './fronts.js';

export const CLS = { CORE: 0, BODY: 1, FINE: 2, DRIFT: 3, VEIL: 4, WEB: 5, CHURN: 6, WISP: 7, LUMP: 8, GRAIN: 9 };
export const CHUNK = 8;

export function launchSpeed(H, k, vt) {
  const apex = (v) => v / k - (vt * Math.log((v + vt) / vt)) / k;
  let lo = 0.1,
    hi = 300;
  for (let i = 0; i < 28; i++) {
    const m = 0.5 * (lo + hi);
    if (apex(m) < H) lo = m;
    else hi = m;
  }
  return lo;
}

function field1(rng, n = 128) {
  const v = Array.from({ length: n }, () => rng.next());
  return (x) => {
    const i = Math.floor(x),
      f = x - i,
      u = f * f * (3 - 2 * f);
    const a = v[((i % n) + n) % n],
      b = v[(((i + 1) % n) + n) % n];
    return a + (b - a) * u;
  };
}
const heavy = (u, rmax) => 1 / (1 - u * (1 - 1 / rmax));

export const DENSITY = { small: 45, large: 85, churn: 2.4, drift: 0, wisp: 0 };

export function buildGuides(fronts, log, seed, shores) {
  const rng0 = makeRng((seed ^ 0x1d5e) + 60013);
  const data = [],
    hi = [],
    mid = [],
    lo = [],
    chunks = [];
  let count = 0;
  let rng = rng0;
  const lay = (F, fi) => {
    const l = F.loop,
      K = F.outer ? F.peaks[0].outer : null;
    const fE = field1(rng),
      fA = field1(rng),
      fL = field1(rng),
      fT = field1(rng),
      fM = field1(rng);
    const sub = l.main || K ? (F.peaks.some((p) => p.great) ? Math.max(2, Math.round(l.step / 1.0)) : 2) : 1;
    const n = (F.len - 1) * sub + 1,
      spacing = l.step / sub;
    const at = (arr, x) => {
      const j = Math.min(F.len - 2, Math.floor(x));
      return mix(arr[j], arr[j + 1], x - j);
    };
    const st = (arr, x) => {
      const j = Math.min(F.len - 2, Math.floor(x));
      return mix(arr[F.st(j)], arr[F.st(j + 1)], x - j);
    };
    const raw = Array.from({ length: n }, () => heavy(rng.next(), 10));
    const lobes = [];
    for (const p of F.peaks) {
      const c0 = rng.range(-0.2, 0.2);
      if (p.great) {
        let ax = 0,
          az = 0;
        for (let j = Math.max(0, p.j - 4); j <= Math.min(F.len - 1, p.j + 4); j++) {
          ax += l.nx[F.st(j)];
          az += l.nz[F.st(j)];
        }
        const al = Math.hypot(ax, az) || 1;
        p.nx = ax / al;
        p.nz = az / al;
        const side = rng.next() < 0.5 ? -1 : 1;
        const spec = [
          [c0, 0.62, 0.15, 0.0, 0.7],
          [c0 + side * 0.5, 0.52, 1.0, 0.2, 1.5],
          [c0 - side * 0.45, 0.44, -0.9, 0.4, 1.1],
          [c0 + side * 0.95, 0.4, 1.2, 0.55, 1.3],
          [c0 - side * 0.9, 0.36, -1.1, 0.75, 1.7],
        ];
        for (const [o, a, sw, dt, ln] of spec) {
          lobes.push({
            s: p.j * l.step + (o + rng.range(-0.05, 0.05)) * p.w,
            w: p.w * rng.range(0.35, 0.45),
            a: 0.5 * a * rng.range(0.92, 1.08),
            swing: 0.3 * sw * side + p.lean * 0.4 + rng.range(-0.12, 0.12),
            lean: mix(1, ln, 0.6) * rng.range(0.9, 1.1),
            dt: 0.7 * dt + rng.range(0, 0.15),
          });
        }
        continue;
      }
      for (let q = 0; q < 4; q++) {
        const off = q === 0 ? c0 : (q % 2 ? 1 : -1) * rng.range(0.25, 0.9);
        lobes.push({
          s: p.j * l.step + off * p.w,
          w: p.w * rng.range(0.2, 0.34),
          a: q === 0 ? 0.3 : rng.range(0.15, 0.28),
          swing: off * 0.45 + p.lean + rng.range(-0.25, 0.25),
          lean: rng.range(0.8, 1.2),
          dt: q === 0 ? 0 : rng.range(0, 0.45),
        });
      }
    }
    const norm = raw.map((r) => Math.log(r) / Math.log(10));
    const corr = norm.map((_, i) => {
      let a = 0,
        w = 0;
      for (let d = -4; d <= 4; d++) {
        const j = i + d;
        if (j < 0 || j >= n) continue;
        const q = Math.exp((-d * d) / 5);
        a += norm[j] * q;
        w += q;
      }
      return a / w;
    });
    const g0 = count;
    const G = [];
    for (let i = 0; i < n; i++) {
      const x = i / sub,
        s = x * l.step;
      const H0 = at(F.height, x),
        mass = at(F.mass, x),
        great = at(F.great, x);
      let nx = st(l.nx, x),
        nz = st(l.nz, x);
      for (const p of F.peaks)
        if (p.great) {
          const wgt = 0.8 * (1 - smoothstep(1, 2, Math.abs(((x - p.j) * l.step) / p.w)));
          nx = mix(nx, p.nx, wgt);
          nz = mix(nz, p.nz, wgt);
        }
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      let nearGreat = 0;
      for (const p of F.peaks)
        if (p.great) nearGreat = Math.max(nearGreat, 1 - smoothstep(0.8, 1.5, Math.abs(((x - p.j) * l.step) / p.w)));
      let big = l.main ? Math.max(smoothstep(22, 32, H0), nearGreat) : 0;
      if (K) big = K.big;
      let lobe = 0,
        swing = 0,
        lw = 0,
        llean = 0,
        ldt = 0;
      for (const b of lobes) {
        const d = (s - b.s) / b.w,
          e = Math.exp(-d * d);
        lobe = Math.max(lobe, b.a * e);
        swing += b.swing * e;
        lw += e;
        llean += b.lean * e;
        ldt += b.dt * e;
      }
      const jet = Math.min(1, lw);
      if (lw > 1e-3) {
        swing /= lw;
        llean /= lw;
        ldt /= lw;
      }
      let fan = 0,
        cx = 0,
        cz = 0,
        best = 1e9,
        pH = H0,
        pV = 0;
      for (const p of F.peaks) {
        const d = ((x - p.j) * l.step) / p.w;
        fan += clamp(d, -1.2, 1.2) * Math.exp(-d * d * 0.6) * 0.45 + p.lean * Math.exp(-d * d * 0.5);
        if (Math.abs(d) < best && Math.abs(d) < 2) {
          best = Math.abs(d);
          cx = g0 + p.j * sub;
          cz = p.w / spacing;
          pH = p.great ? mix(43, 46.5, smoothstep(24, 42, p.h)) : p.h;
          pV = p.great ? (p.v ??= launchSpeed(p.h * 1.05, 0.85, 7.5)) : 0;
        }
      }
      const energy = Math.min(1.15, 0.55 * norm[i] + 1.1 * corr[i]);
      const wob = fE(s / 4.5) - 0.5;
      const hf = mix(0.7 + 0.4 * wob + 0.9 * lobe + 0.12 * energy, 0.45 + 0.1 * energy + 0.15 * wob + 0.5 * lobe, big);
      const H = Math.max(1.2, H0 * Math.min(hf, 1.15) * mix(1.15, 1.12, big));
      const jit = mix(0.2, 0.6, big);
      const k = mix(0.7, 0.85, big) * (1 + rng.range(-0.1, 0.1) * jit),
        vt = mix(9, 7.5, big) * (1 + rng.range(-0.15, 0.15) * jit);
      const vy = launchSpeed(H, k, vt);
      const ang =
        mix((fA(s / 6) - 0.5) * 1.0 + fan * mix(0.6, 1, big), swing, jet * 0.7) + rng.gauss() * mix(0.06, 0.12, big);
      const dx = nx * Math.cos(ang) - nz * Math.sin(ang),
        dz = nx * Math.sin(ang) + nz * Math.cos(ang);
      const lean =
        mix(0.45, 0.26, big) *
        mix(0.6 + 0.8 * fL(s / 6), llean, jet * 0.7) *
        (1 + rng.range(-0.2, 0.2) * jit) *
        mix(1, 1.15 - 0.25 * jet, big);
      const t = at(F.t0, x) - 0.5 * (1 - big) + 0.14 * fT(s / 4) + ldt * jet + rng.range(0, 0.06) * jit;
      const dur = mix(1.5, 2.4, big) * (0.8 + 0.4 * energy) * (1 + rng.range(-0.15, 0.15) * jit);
      const g = l.base + F.st(Math.round(x));
      const y = sampleLog(log.near, g, t + 0.2);
      const m = mass * (0.65 + 0.7 * fM(s / 7)) * mix(0.85 + 0.5 * jet, 0.8 + 0.7 * jet, big);
      if (K) {
        const q = F.peaks[0],
          hh = Math.max(1.2, H0 * (0.85 + 0.3 * wob + 0.25 * lobe)),
          vv = launchSpeed(hh, 0.85, 7.5);
        const fw = K.push * mix(0.2, 1, K.over) * (0.85 + 0.3 * fL(s / 6));
        const tx = -K.dir[1],
          tz = K.dir[0],
          across = (st(l.x, x) - l.x[q.i]) * tx + (st(l.z, x) - l.z[q.i]) * tz;
        const lat = (clamp(across / q.w, -1, 1) * 0.3 + (fA(s / 6) - 0.5) * 0.3) * K.spread;
        G.push({
          i,
          s,
          x: st(l.x, x),
          y,
          z: st(l.z, x),
          nx,
          nz,
          vx: (K.dir[0] * fw + tx * lat) * vv,
          vy: vv,
          vz: (K.dir[1] * fw + tz * lat) * vv,
          t: at(F.t0, x) + 0.1 * fT(s / 4),
          dur: K.dur,
          k: 0.85,
          vt: 7.5,
          big,
          H: hh,
          pH: K.jets ? K.pH || 30 : Math.max(q.h * 1.6, 12),
          cx,
          cz: cz * K.spread,
          energy,
          m,
          great,
          pV: K.jets ? pV : 0,
          wall: st(l.wall, x),
          size: raw[i],
        });
        continue;
      }
      G.push({
        i,
        s,
        x: st(l.x, x),
        y,
        z: st(l.z, x),
        nx,
        nz,
        vx: dx * vy * lean,
        vy,
        vz: dz * vy * lean,
        t,
        dur,
        k,
        vt,
        big,
        H,
        pH,
        cx,
        cz,
        energy,
        m,
        great,
        pV,
        wall: st(l.wall, x),
        size: raw[i],
      });
    }
    const tRef = Math.min(...G.map((g) => g.t));
    G.forEach((g, i) => {
      const gi = g0 + i;
      data.push(
        g.x,
        g.y,
        g.z,
        g.t - tRef,
        g.vx,
        g.vy,
        g.vz,
        g.dur,
        g.nx,
        g.nz,
        g.energy,
        g.s + fi * 37.1,
        g.k,
        g.vt,
        mix(0.8, 0.75, g.big),
        mix(0.1, 0.22, g.big),
        g.big,
        gi + (i < n - 1 ? 1 : -1),
        mix(0.12, 0.09, g.big),
        g.H,
        mix(0.62, 0.55, g.big),
        g.m,
        fi * 0.618,
        spacing,
        g0,
        g0 + n - 1,
        g.great,
        g.wall,
        g.cx,
        g.cz,
        g.pH,
        g.pV,
      );
    });
    count += n;
    for (let a = 0; a < n; a += CHUNK) {
      const b = Math.min(n, a + CHUNK);
      for (let grp = 0; grp < 2; grp++) {
        const ch = {
          g0: g0 + a,
          g1: g0 + b,
          tRef: wrap(tRef),
          h0: hi.length,
          m0: mid.length,
          l0: lo.length,
          from: 1e9,
          to: -1e9,
        };
        for (let i = a; i < b; i++) {
          const g = G[i],
            gi = g0 + i;
          if (g.m < 0.12) continue;
          if (reachliquidMuted(g.x, g.z, g.t, g.big, g.H)) continue;
          if (liquidSurfaceMuted(g.x, g.z, g.t, g.big, g.H)) continue;
          const code = (cls, j) => ((gi << 14) | (cls << 10) | (j & 1023)) >>> 0;
          const cnt = (v) => Math.floor(v + rng.next());
          const sizeK = 0.55 + 0.45 * Math.pow(g.size, 0.6);
          const scale = clamp(g.H / mix(7, 30, g.big), 0.35, 1.2);
          let from = 0,
            to = 0;
          if (grp === 0) {
            const nHi =
              mix(DENSITY.small, DENSITY.large, g.big) *
              sizeK *
              scale *
              Math.min(g.m, 1.3) *
              (sub === 1 ? 1.6 : 1) *
              (K ? K.dens : 1);
            const per = g.big > 0.5 ? 0 : 6;
            const nC = Math.min(60, cnt(nHi / (g.big > 0.5 ? 9 : 10)));
            for (let c = 0; c < nC; c++) {
              for (let m = 0; m < per; m++) {
                const r = rng.next();
                let cls = r < mix(0.86, 1.0, g.big) ? CLS.BODY : CLS.FINE;
                if (r < 0.3 * (1 - g.big) * (1 - g.big)) cls = CLS.WEB;
                hi.push(code(cls, c * 16 + m));
              }
              lo.push(code(CLS.VEIL, c * 16));
              if (g.big > 0.4) for (let m = 0; m < 4; m++) mid.push(code(CLS.GRAIN, c * 16 + 10 + m));
              else mid.push(code(CLS.LUMP, c * 16 + 14));
            }
            for (let j = cnt(mix(3, 5, g.big) * sizeK * Math.min(g.m, 1.2) * (K ? K.dens : 1)); j > 0; j--)
              lo.push(code(CLS.CORE, j));
            from = -0.4;
            to = g.dur + mix(1.8, 4.8, g.great) + 0.3;
            if (g.pV > 0 && g.big > 0.5) to = Math.min(to, G[g.cx - g0].t - g.t + 6.5);
          } else if (grp === 1) {
            if (g.great < 0.15 || DENSITY.drift <= 0) continue;
            const nD = cnt(DENSITY.drift * (0.6 + g.great) * sizeK);
            for (let j = 0; j < nD; j++) lo.push(code(CLS.DRIFT, j));
            for (let j = cnt(DENSITY.wisp * (0.6 + g.great) * sizeK); j > 0; j--) mid.push(code(CLS.WISP, j));
            from = 0.2;
            to = g.dur * 0.6 + 7.2;
            if (g.pV > 0 && g.big > 0.5) to = G[g.cx - g0].t - g.t + 6.5;
          }
          ch.from = Math.min(ch.from, g.t - tRef + from);
          ch.to = Math.max(ch.to, g.t - tRef + to);
          if (g.pV > 0 && g.big > 0.5) {
            const tc = G[g.cx - g0].t - tRef;
            ch.from = Math.min(ch.from, tc - 0.6);
            ch.to = Math.max(ch.to, tc + (grp === 0 && g.pV <= 40 ? 6.3 : 8.3));
          }
        }
        ch.h1 = hi.length;
        ch.m1 = mid.length;
        ch.l1 = lo.length;
        ch.n = ch.h1 - ch.h0 + ch.m1 - ch.m0 + ch.l1 - ch.l0;
        if (ch.n) chunks.push(ch);
      }
    }
  };
  fronts.forEach((F, fi) => {
    if (!F.outer) lay(F, fi);
  });
  const ch = {
    g0: count,
    g1: count,
    tRef: 0,
    h0: hi.length,
    m0: mid.length,
    l0: lo.length,
    from: 0,
    to: 24,
    always: true,
  };
  for (const l of shores.loops) {
    const fC = field1(rng);
    for (let i = 0; i < l.m; i++) {
      const gi = count++,
        s = i * l.step;
      const patch = 0.3 + 1.2 * fC(s / 5);
      const w = (l.main ? 1 : 0.4) * patch;
      data.push(
        l.x[i],
        0,
        l.z[i],
        0,
        0,
        10,
        0,
        1,
        l.nx[i],
        l.nz[i],
        0.5,
        s,
        1,
        5,
        1,
        0.2,
        0,
        gi,
        0.1,
        6,
        0.6,
        w,
        l.index,
        l.step,
        gi,
        gi,
        0,
        l.wall[i],
        l.x[i],
        l.z[i],
        8,
        l.base + i,
      );
      const code = (j) => ((gi << 14) | (CLS.CHURN << 10) | j) >>> 0;
      const nC = Math.floor(DENSITY.churn * w + rng.next());
      for (let j = 0; j < nC; j += 2) lo.push(code(j));
      for (let j = 0; j < nC * 3; j++) hi.push(code(100 + j));
      for (let j = 0; j < nC; j++) mid.push(code(300 + j));
    }
  }
  ch.g1 = count;
  ch.h1 = hi.length;
  ch.m1 = mid.length;
  ch.l1 = lo.length;
  ch.n = ch.h1 - ch.h0 + ch.m1 - ch.m0 + ch.l1 - ch.l0;
  chunks.push(ch);
  fronts.forEach((F, fi) => {
    if (F.outer) {
      rng = rng0.fork('outer' + fi);
      lay(F, fi);
    }
  });
  for (const c of chunks) {
    c.m0 += hi.length;
    c.m1 += hi.length;
    c.l0 += hi.length + mid.length;
    c.l1 += hi.length + mid.length;
  }
  const list = new Uint32Array(hi.length + mid.length + lo.length);
  list.set(hi);
  list.set(mid, hi.length);
  list.set(lo, hi.length + mid.length);
  return { data: new Float32Array(data), count, list, chunks };
}

export function chunkTime(c, t) {
  if (c.always) return t;
  const a = wrap(t - c.tRef - c.from) + c.from;
  return a <= c.to ? a : null;
}
