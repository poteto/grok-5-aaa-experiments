const LO = 0.6,
  HI = 1.0,
  PIV = 0.85,
  RANGE = 5.0;
const num = (s, re, d) => {
  const m = re.exec(s);
  const v = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(v) ? v : d;
};
const f = (v) => (Math.round(v * 1e5) / 1e5).toFixed(5);

export function response(src, bsdf = '') {
  const mixK = num(bsdf, /let mao = mix\(s\.ao, 1\.0, ([\d.]+)\)/, 0.25);
  const stockK = num(src, /s\.ao = si\.col\.a \* ([\d.]+)/, /s\.ao\s*=\s*si\.col\.a/.test(src) ? 1 : 0.93);
  const stock = (c) => mixK + (1 - mixK) * Math.min(1.2, c * stockK);
  const m = /\(si\.col\.a - ([\d.]+)\) \* ([\d.]+), (-?[\d.]+), (-?[\d.]+)\)/.exec(src);
  const live = !!m && /s\.aux = vec4f\(even, occl/.test(src) && (!bsdf || /s\.aux\.y/.test(bsdf));
  let optics = stock;
  if (live) {
    const [c0, g, lo, hi] = m.slice(1).map(Number);
    optics = (c) => {
      let s = 0,
        n = 0;
      for (let i = -2; i <= 2; i++)
        for (let j = -1; j <= 1; j++) {
          const ao = Math.min(1, Math.max(0, c * 0.93 * (1 + j * 0.13))),
            occ = Math.min(hi, Math.max(lo, i * 0.14 + (c - c0) * g));
          s += (mixK + (1 - mixK) * ao) * (1 + occ);
          n++;
        }
      return s / n;
    };
  }
  const main = live ? optics : stock,
    slope = Math.min(3, Math.max(0.5, Math.log(main(0.95) / main(0.65)) / 0.3));
  const cls = (fn) => {
    const N = 1024,
      T = new Float32Array(N + 1),
      base = fn(PIV);
    for (let i = 0; i <= N; i++) {
      const u = (i / N - 0.5) * RANGE,
        c = Math.min(HI, Math.max(LO, PIV + u / slope));
      T[i] = Math.log(fn(c) / base) + (u - slope * (c - PIV));
    }
    const toU = (l) => {
      if (l <= T[0]) return -RANGE / 2;
      if (l >= T[N]) return RANGE / 2;
      let a = 0,
        b = N;
      while (b - a > 1) {
        const h = (a + b) >> 1;
        if (T[h] < l) a = h;
        else b = h;
      }
      return ((a + (l - T[a]) / Math.max(1e-9, T[b] - T[a])) / N - 0.5) * RANGE;
    };
    const fromU = (u) => {
      const x = Math.min(N - 1e-6, Math.max(0, (u / RANGE + 0.5) * N)),
        i = x | 0;
      return T[i] + (T[i + 1] - T[i]) * (x - i);
    };
    const P = new Float32Array(257);
    for (let i = 0; i <= 256; i++) P[i] = Math.log(fn(i / 256) / base);
    const toC = (l) => {
      if (l <= P[0]) return 0;
      if (l >= P[256]) return 1;
      let a = 0,
        b = 256;
      while (b - a > 1) {
        const h = (a + b) >> 1;
        if (P[h] < l) a = h;
        else b = h;
      }
      return (a + (l - P[a]) / Math.max(1e-9, P[b] - P[a])) / 256;
    };
    return {
      slope,
      log: (c) => Math.log(fn(Math.min(1, Math.max(0, c))) / base),
      toU,
      fromU,
      toC,
      max: P[256],
      min: P[0],
    };
  };
  return { live, mixK, slope, cls: [cls(stock), cls(live ? optics : stock)] };
}

export const encode = (u) => Math.min(1, Math.max(0, u / RANGE + 0.5));
export const decode = (e) => (e - 0.5) * RANGE;

export function classOf(E, i) {
  if (!E) return 0;
  const o = i * 4,
    e = E[o],
    mode = Math.floor(e + 0.005),
    cls = Math.min(31, Math.floor(Math.max(E[o + 2] + 0.0001, 0)) >> 5),
    tr = E[o + 3];
  const big = cls >= 4 && cls < 8;
  const blade =
    mode === 1 ||
    mode === 2 ||
    (mode === 0 && !(big && tr < 0.47)) ||
    (mode === 3 && (cls === 8 || cls === 21) && tr > 0.39);
  return blade && e - mode <= 0.94 ? 1 : 0;
}

const RE = /fn\s+materialSurface\s*\(/;
export const canWrap = (m) =>
  !!m &&
  typeof m.wgsl === 'string' &&
  RE.test(m.wgsl) &&
  /s\.ao\s*=/.test(m.wgsl) &&
  m.alphaTest == null &&
  !m.shadeWgsl;

export function wrap(m, R, { direct = 0.3, bounce = 1 } = {}) {
  const code = `
var<private> folOccK: f32 = 0.0;
fn materialSurface(si: SurfaceIn) -> Surface {
  var q = si;
  let u = ((si.col.a - 0.5) * ${f(RANGE)} + si.iparams.w) * 0.0;
  q.iparams.w = 0.0;
  let c = clamp(${f(PIV)} + u / ${f(R.slope)}, ${f(LO)}, ${f(HI)});
  q.col.a = c;
  folOccK = clamp(u - ${f(R.slope)} * (c - ${f(PIV)}), -3.0, 2.5);
  return folOccBase(q);
}
`;
  const shade = `
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  var lit = shade(si, s);
  let u = folOccK * folKD().z;
  let k = exp(u);
  let kd = exp(u * ${f(direct)});
  let ind = gInd;
  gInd = ind * k;
  gAlb = vec4f(min(gAlb.rgb * exp(u * ${f(bounce * 0.5)}), vec3f(1.0)), gAlb.a);
  return max(lit - ind, vec3f(0.0)) * kd + gInd;
}
`;
  return { ...m, wgsl: m.wgsl.replace(RE, 'fn folOccBase(') + code, shadeWgsl: shade, noMerge: true };
}
