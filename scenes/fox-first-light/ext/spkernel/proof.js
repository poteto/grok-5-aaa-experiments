const H16 = new Float32Array(65536);
for (let h = 0; h < 65536; h++) {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 32768 ? -1 : 1;
  H16[h] = s * (e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? NaN : (1 + m / 1024) * 2 ** (e - 15));
}
const body = (code) =>
  code
    .slice(Math.max(0, code.lastIndexOf('@compute')))
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\s+/g, '');

export function known(code, out) {
  const S = body(code);
  if ((S.match(new RegExp(`(?<![.\\w])${out}\\b`, 'g')) || []).length !== 2) return false;
  const w = [...S.matchAll(new RegExp(`(?<![.\\w])${out}\\[([^\\]]+)\\]=vec4(?:u|<u32>)\\(([^;]*?)\\);`, 'g'))];
  if (w.length !== 2) return false;
  const a = w[0][2],
    b = w[1][2];
  return (
    w[1][1] === w[0][1] + '+1u' &&
    /^bitcast<vec3(u|<u32>)>\(/.test(a) &&
    /,pack2x16float\(/.test(a) &&
    /^pack2x16float\(.*,pack2x16float\(/.test(b) &&
    (b.match(/pack2x16float/g) || []).length === 2
  );
}

export function jobsOf(code) {
  const S = body(code);
  const m = /let(\w+)=(\w+)\[(\w+)\.x\*2u\];/.exec(S);
  if (!m) return null;
  const [, j, J] = m;
  if (!new RegExp(`${j}\\.z\\+\\w+\\*`).test(S) || !S.includes(`${j}.w&255u`)) return null;
  return J;
}

export function spread(ju, x, want) {
  if (ju.length < x * 8) return null;
  const n = Math.min(x, want),
    out = new Uint32Array(n * 8);
  let k = 0,
    pts = 0;
  for (let i = 0; i < n; i++) {
    const o = Math.floor(((i + 0.5) * x) / n) * 8,
      cnt = ju[o + 1],
      M = ju[o + 3] & 255;
    if (!cnt) continue;
    if (cnt > 256 || M < 1 || M > 64 || ju[o] >= 0x80000000) return null;
    out.set(ju.subarray(o, o + 8), k * 8);
    out[k * 8 + 2] = pts;
    pts += cnt * M;
    k++;
    if (pts > 200000) break;
  }
  return k ? { jobs: out.subarray(0, k * 8), n: k, pts } : null;
}

export function compare(A, B) {
  const ua = new Uint32Array(A),
    ub = new Uint32Array(B),
    fa = new Float32Array(A),
    fb = new Float32Array(B);
  const bad = (v) => (v & 0x7c00) === 0x7c00 || (v & 0x7c000000) === 0x7c000000;
  const lo = (v) => H16[v & 65535],
    hi = (v) => H16[v >>> 16];
  let pts = 0,
    moved = 0,
    shaped = 0,
    off = 0,
    nan = 0,
    sa = 0,
    sb = 0,
    mean = 0,
    n = 0;
  for (let o = 0; o + 8 <= ua.length; o += 8)
    if ((ua[o + 5] || ua[o + 7]) && !bad(ua[o + 3]) && !bad(ua[o + 4])) {
      mean += lo(ua[o + 3]) + hi(ua[o + 3]) + lo(ua[o + 4]);
      n++;
    }
  if (n < 500) return null;
  const eps = 0.02 * Math.max(mean / n / 3, 1e-4);
  for (let o = 0; o + 8 <= ua.length; o += 8) {
    if (!ua[o + 5] && !ua[o + 7]) continue;
    if (bad(ua[o + 3]) || bad(ua[o + 4]) || bad(ua[o + 5]) || !Number.isFinite(fa[o] + fa[o + 1] + fa[o + 2])) continue;
    pts++;
    if (bad(ub[o + 3]) || bad(ub[o + 4]) || bad(ub[o + 5]) || !Number.isFinite(fb[o] + fb[o + 1] + fb[o + 2])) {
      nan++;
      continue;
    }
    const la = lo(ua[o + 3]) + hi(ua[o + 3]) + lo(ua[o + 4]);
    if (
      ua[o] === ub[o] &&
      ua[o + 1] === ub[o + 1] &&
      ua[o + 2] === ub[o + 2] &&
      ua[o + 3] === ub[o + 3] &&
      ua[o + 4] === ub[o + 4] &&
      ua[o + 5] === ub[o + 5]
    ) {
      sa += la;
      sb += la;
      continue;
    }
    if (Math.abs(fa[o] - fb[o]) + Math.abs(fa[o + 1] - fb[o + 1]) + Math.abs(fa[o + 2] - fb[o + 2]) > 0.004) moved++;
    const wa = lo(ua[o + 5]) * hi(ua[o + 5]),
      wb = lo(ub[o + 5]) * hi(ub[o + 5]);
    if (Math.abs(wa - wb) > 0.1 * Math.max(wa, wb) + 2e-3) shaped++;
    const lb = lo(ub[o + 3]) + hi(ub[o + 3]) + lo(ub[o + 4]);
    sa += la;
    sb += lb;
    if (Math.abs(la - lb) > 0.1 * Math.max(la, lb) + 3 * eps || Math.abs(hi(ua[o + 4]) - hi(ub[o + 4])) > 0.1) off++;
  }
  if (pts < 500) return null;
  const r = (v) => +(v / pts).toFixed(4);
  return {
    pts,
    moved: r(moved),
    shaped: r(shaped),
    off: r(off),
    nan: r(nan),
    gain: sa > 1e-6 ? +(sb / sa).toFixed(4) : 1,
  };
}

export function differs(c, k = 1) {
  if (!c) return '';
  if (c.nan > 0.0005) return 'invalid values';
  if (c.moved > 0.01 * k) return 'strands moved';
  if (c.shaped > 0.02 * k) return 'widths differ';
  if (c.off > 0.03 * k) return 'light differs';
  if (Math.abs(c.gain - 1) > 0.02 * k) return 'brightness differs';
  return '';
}
