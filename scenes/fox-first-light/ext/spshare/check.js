import { H16 } from './group.js';

export function sample(ju, x, want) {
  const runs = [];
  let tot = 0;
  for (let j = 0; j < x; j++) {
    const o = j * 8,
      src = ju[o],
      cnt = ju[o + 1];
    if (!cnt) continue;
    const p = runs[runs.length - 1];
    if (p && p.end === j && p.next === src && p.w === ju[o + 3]) {
      p.end = j + 1;
      p.next = src + cnt;
      p.n += cnt;
    } else runs.push({ a: j, end: j + 1, next: src + cnt, w: ju[o + 3], n: cnt });
    tot += cnt;
  }
  if (!tot) return null;
  const step = Math.max(1, tot / want),
    out = new Uint32Array(x * 8);
  let n = 0,
    pts = 0,
    seen = 0,
    due = 0,
    got = 0;
  for (const r of runs) {
    if (seen >= due && got < want) {
      due += step;
      got += r.n;
      for (let j = r.a; j < r.end; j++) {
        out.set(ju.subarray(j * 8, j * 8 + 8), n * 8);
        out[n * 8 + 2] = pts;
        pts += ju[j * 8 + 1] * (ju[j * 8 + 3] & 255);
        n++;
      }
    }
    seen += r.n;
  }
  return { jobs: out.subarray(0, n * 8), n, pts };
}

export function spread(ju, x, want, least = 64) {
  let tot = 0;
  for (let j = 0; j < x; j++) tot += ju[j * 8 + 1];
  if (!tot) return null;
  const k = Math.min(1, want / tot),
    out = new Uint32Array(x * 8);
  let n = 0,
    pts = 0,
    due = 0,
    got = 0;
  for (let j = 0; j < x;) {
    let e = j + 1,
      cnt = ju[j * 8 + 1];
    while (e < x && ju[e * 8] === ju[e * 8 - 8] + ju[e * 8 - 7] && ju[e * 8 + 3] === ju[j * 8 + 3])
      cnt += ju[e++ * 8 + 1];
    due += cnt * k;
    let take = 0;
    if (cnt && due - got >= Math.min(least, cnt) * 0.5)
      take = Math.min(cnt, Math.max(least, Math.round((due - got) / 32) * 32));
    got += take;
    for (let q = j; q < e && take > 0; q++) {
      const c = Math.min(take, ju[q * 8 + 1]);
      if (!c) continue;
      out.set(ju.subarray(q * 8, q * 8 + 8), n * 8);
      out[n * 8 + 1] = c;
      out[n * 8 + 2] = pts;
      pts += c * (ju[q * 8 + 3] & 255);
      n++;
      take -= c;
    }
    j = e;
  }
  return n ? { jobs: out.subarray(0, n * 8), n, pts } : null;
}

export function deep(ju, x, want) {
  let tot = 0;
  const runs = [];
  for (let j = 0; j < x;) {
    let e = j + 1,
      cnt = ju[j * 8 + 1];
    while (e < x && ju[e * 8] === ju[e * 8 - 8] + ju[e * 8 - 7] && ju[e * 8 + 3] === ju[j * 8 + 3])
      cnt += ju[e++ * 8 + 1];
    if (cnt) {
      runs.push([j, e, cnt]);
      tot += cnt;
    }
    j = e;
  }
  if (!tot) return null;
  if (tot <= want) return spread(ju, x, want);
  const k = want / tot,
    out = new Uint32Array(x * 8);
  let n = 0,
    pts = 0,
    due = 0,
    got = 0;
  for (const [j, e, cnt] of runs) {
    due += cnt * k;
    if (due - got < Math.min(cnt, want / 8) * 0.5) continue;
    got += cnt;
    for (let q = j; q < e; q++) {
      const c = ju[q * 8 + 1];
      if (!c) continue;
      out.set(ju.subarray(q * 8, q * 8 + 8), n * 8);
      out[n * 8 + 2] = pts;
      pts += c * (ju[q * 8 + 3] & 255);
      n++;
    }
  }
  return n ? { jobs: out.subarray(0, n * 8), n, pts } : spread(ju, x, want);
}

const lum = (u, o) => 0.3 * H16[u[o + 3] & 65535] + 0.5 * H16[u[o + 3] >>> 16] + 0.2 * H16[u[o + 4] & 65535];
const bad = (h) => (h & 0x7c00) === 0x7c00;
const broken = (u, f, o) =>
  bad(u[o + 3] & 65535) ||
  bad(u[o + 3] >>> 16) ||
  bad(u[o + 4] & 65535) ||
  bad(u[o + 5] & 65535) ||
  bad(u[o + 5] >>> 16) ||
  !Number.isFinite(f[o] + f[o + 1] + f[o + 2]);

export function compare(A, B, jobs, n, led) {
  const ua = new Uint32Array(A),
    ub = new Uint32Array(B),
    fa = new Float32Array(A),
    fb = new Float32Array(B);
  let pts = 0,
    moved = 0,
    shaped = 0,
    leads = 0,
    off = 0,
    nan = 0,
    sa = 0,
    sb = 0,
    err = 0,
    fol = 0,
    ext = 0;
  const x0 = fa[0],
    y0 = fa[1],
    z0 = fa[2];
  let any = false;
  for (let i = 0; i < ua.length; i += 97)
    if (ua[i]) {
      any = true;
      break;
    }
  if (!any) return null;
  for (let i = 0; i + 8 <= fa.length; i += 8 * 61)
    ext = Math.max(ext, Math.abs(fa[i] - x0) + Math.abs(fa[i + 1] - y0) + Math.abs(fa[i + 2] - z0));
  const tol = Math.max(0.004, 0.01 * Math.min(ext, 5));
  const N = ua.length >> 3,
    LA = new Float32Array(N),
    LB = new Float32Array(N);
  let kept = 0;
  const CA = [0, 0, 0],
    CB = [0, 0, 0],
    IX = new Uint32Array(N);
  const PA = [],
    PB = [];
  let pa = 0,
    pb = 0,
    pn = 0;
  for (let j = 0; j < n; j++) {
    if (pn >= 256) {
      PA.push(pa);
      PB.push(pb);
      pa = pb = pn = 0;
    }
    for (let q = 0, cnt = jobs[j * 8 + 1], at = jobs[j * 8 + 2], M = jobs[j * 8 + 3] & 255; q < cnt; q++) {
      if (!led(j, q)) pn++;
      for (let i = 0, L = led(j, q); i < M; i++) {
        const o = (at + q * M + i) * 8;
        if (!ua[o + 7] && !ua[o + 5]) continue;
        if (broken(ua, fa, o)) continue;
        pts++;
        if (broken(ub, fb, o)) {
          nan++;
          continue;
        }
        const d = Math.abs(fa[o] - fb[o]) + Math.abs(fa[o + 1] - fb[o + 1]) + Math.abs(fa[o + 2] - fb[o + 2]);
        if (d > tol) moved++;
        const wa = H16[ua[o + 5] & 65535] * H16[ua[o + 5] >>> 16],
          wb = H16[ub[o + 5] & 65535] * H16[ub[o + 5] >>> 16];
        if (Math.abs(wa - wb) > 0.25 * Math.max(wa, wb) + 1e-3) shaped++;
        const la = lum(ua, o),
          lb = lum(ub, o);
        if (L) {
          leads++;
          if (Math.abs(la - lb) > 0.02 * Math.max(la, lb) + 1e-3) off++;
        } else {
          fol++;
          sa += la;
          sb += lb;
          pa += la;
          pb += lb;
          LA[kept] = la;
          IX[kept] = o;
          LB[kept++] = lb;
          CA[0] += H16[ua[o + 3] & 65535];
          CA[1] += H16[ua[o + 3] >>> 16];
          CA[2] += H16[ua[o + 4] & 65535];
          CB[0] += H16[ub[o + 3] & 65535];
          CB[1] += H16[ub[o + 3] >>> 16];
          CB[2] += H16[ub[o + 4] & 65535];
        }
      }
    }
  }
  if (pn >= 128) {
    PA.push(pa);
    PB.push(pb);
  }
  const r3 = (v) => +v.toFixed(3);
  if (pts < 2000) return null;
  if (nan > pts * 0.1) return { pts, moved: 0, shaped: 0, leads: 0, nan: r3(nan / pts), gain: 1, err: 0 };
  if (fol < 1000 || !(sa > 0)) return null;
  const eps = (0.05 * sa) / fol;
  let far = 0,
    half = 0,
    tint = 0,
    nt = 0;
  const e0 = (0.1 * CA[0]) / fol + eps * 0.5,
    e1 = (0.1 * CA[1]) / fol + eps * 0.5,
    e2 = (0.1 * CA[2]) / fol + eps * 0.5;
  for (let i = 0; i < kept; i++) {
    const e = Math.min(4, Math.abs(Math.log2((Math.max(LB[i], 0) + eps) / (Math.max(LA[i], 0) + eps))));
    err += e;
    if (e > 0.5) {
      half++;
      if (e > 1) far++;
    }
    if (i & 1) continue;
    const o = IX[i],
      d1 = Math.log2((Math.max(H16[ub[o + 3] >>> 16], 0) + e1) / (Math.max(H16[ua[o + 3] >>> 16], 0) + e1));
    const d0 = Math.log2((Math.max(H16[ub[o + 3] & 65535], 0) + e0) / (Math.max(H16[ua[o + 3] & 65535], 0) + e0));
    const d2 = Math.log2((Math.max(H16[ub[o + 4] & 65535], 0) + e2) / (Math.max(H16[ua[o + 4] & 65535], 0) + e2));
    tint += Math.min(4, (Math.abs(d0 - d1) + Math.abs(d2 - d1)) * 0.5);
    nt++;
  }
  const ta = CA[0] + CA[1] + CA[2] || 1,
    tb = CB[0] + CB[1] + CB[2] || 1;
  let hue = 0;
  for (let c = 0; c < 3; c++) hue = Math.max(hue, Math.abs(Math.log2((CB[c] / tb + 0.03) / (CA[c] / ta + 0.03))));
  const pm = PA.reduce((x, y) => x + y, 0) / Math.max(1, PA.length),
    pe = PA.map((v, i) =>
      Math.min(4, Math.abs(Math.log2((Math.max(PB[i], 0) + 0.1 * pm) / (Math.max(v, 0) + 0.1 * pm)))),
    ).sort((x, y) => x - y);
  const patch = pe.length ? pe.reduce((x, y) => x + y, 0) / pe.length : 0,
    worst = pe.length ? pe[Math.floor(pe.length * 0.9)] : 0;
  return {
    pts,
    moved: r3(moved / pts),
    shaped: r3(shaped / pts),
    leads: r3(off / Math.max(1, leads)),
    nan: r3(nan / pts),
    gain: r3(sb / sa),
    err: r3(err / fol),
    far: r3(far / fol),
    half: r3(half / fol),
    hue: r3(hue),
    patch: r3(patch),
    worst: r3(worst),
    tint: r3(tint / Math.max(1, nt)),
  };
}

export function verdict(c, k = 1) {
  if (!c || !(k > 0)) return '';
  if (c.nan > 0.001) return 'invalid values';
  if (c.moved > 0.05 * k) return 'strands moved';
  if (c.leads > 0.1 * k) return 'leaders differ';
  if (c.shaped > 0.2 * k) return 'strand widths differ';
  if (!(c.gain > 1 / (1 + 0.6 * k) && c.gain < 1 + 0.6 * k)) return 'brightness differs';
  if (c.err > 0.8 * k) return 'light differs';
  return '';
}

const LIMITS = [
  ['gain', 0.12, 'brightness differs'],
  ['err', 0.22, 'light differs'],
  ['half', 0.1, 'many hairs off by half a stop'],
  ['far', 0.05, 'many hairs off by a stop'],
  ['patch', 0.05, 'patches of light differ'],
  ['hue', 0.08, 'hue differs'],
  ['tint', 0.24, 'colour of single hairs differs'],
];
const amount = (c, k) => (k === 'gain' ? Math.abs(Math.log2(c.gain)) : c[k] || 0);
const said = (w) => w + ' between learned moments';

export function strain(c, lim = 1) {
  let s = 0,
    w = '';
  for (const [k, l, n] of LIMITS) {
    let v = amount(c, k) / (l * lim);
    if (!(v >= 0)) v = Infinity;
    if (v > s) {
      s = v;
      w = n;
    }
  }
  return { s, w };
}

export function misfit(c, lim = 1) {
  if (!c || !(lim > 0)) return '';
  if (c.nan > 0.001) return 'invalid values';
  const q = strain(c, lim);
  return q.s > 1 ? said(q.w) : '';
}
const median = (v) => {
  v.sort((x, y) => x - y);
  const n = v.length;
  return n & 1 ? v[n >> 1] : (v[n / 2 - 1] + v[n / 2]) / 2;
};

export function usual(L) {
  const m = {};
  for (const [k] of LIMITS) {
    const v = median(
      L.map((c) => {
        const x = amount(c, k);
        return x >= 0 ? x : Infinity;
      }),
    );
    m[k] = k === 'gain' ? 2 ** v : v;
  }
  return m;
}

export function misfits(L, lim = 1) {
  L = (L || []).filter(Boolean);
  if (!L.length || !(lim > 0)) return '';
  if (L.some((c) => c.nan > 0.001)) return 'invalid values';
  const S = L.map((c) => strain(c, lim)).sort((x, y) => y.s - x.s);
  if (S[0].s > 1.6) return said(S[0].w);
  if (S.filter((q) => q.s > 1).length >= Math.min(L.length, Math.max(2, Math.ceil(L.length / 4)))) return said(S[0].w);
  if (L.length >= 3) {
    const v = misfit(usual(L), lim * 0.5);
    if (v) return v;
  }
  return '';
}
