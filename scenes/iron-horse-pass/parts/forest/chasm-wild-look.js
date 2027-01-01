//
//
//
//
//
import { SEAM } from '../../world/geo/forge-seam.js';
import { DRAW } from './trees/grove/spraywgsl.js';
import { crisp, CRISP } from './chasm-wild-crisp.js';

const q = (v, lo, step, n) => Math.max(0, Math.min(n - 1, Math.round((v - lo) / step)));
//
export const packLook = (gain = 1, fade = 0, calm = 0, wide = 1, taper = 0, bare = 0, air = 1) =>
  (q(gain, 0.4, 0.02, 64) |
    (q(fade, 0, 0.05, 16) << 6) |
    (q(calm, 0, 1 / 7, 8) << 10) |
    (q(taper, 0, 1 / 3, 4) << 13) |
    (q(bare, 0, 1, 4) << 15) |
    (q(air, 0, 1 / 3, 4) << 17) |
    (q(wide, 0.6, 0.025, 32) << 19)) +
  16777216;
export const lookOf = (k) => {
  k -= 16777216;
  return {
    gain: 0.4 + 0.02 * (k & 63),
    fade: 0.05 * ((k >> 6) & 15),
    calm: ((k >> 10) & 7) / 7,
    taper: ((k >> 13) & 3) / 3,
    bare: (k >> 15) & 3,
    air: ((k >> 17) & 3) / 3,
    wide: 0.6 + 0.025 * ((k >> 19) & 31),
  };
};

//
export const AIR = { d0: 420, d1: 1500, larch: 0.28, fir: 0.1, dim: 0.14, con: 0.3, tint: [0.98, 1.0, 1.04] };
const f = (v) => (+v).toFixed(4);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const TINT = `vec3f(${AIR.tint.map((v) => f(v / lum(AIR.tint))).join(', ')})`;

const FNS = `fn cwAir(d: f32) -> f32 { let x = saturate((d - ${f(AIR.d0)}) / ${f(AIR.d1 - AIR.d0)}); return x * (1.4 - 0.4 * x); }
fn cwFade(c: vec3f, k: f32) -> vec3f { let y = dot(c, vec3f(0.2126, 0.7152, 0.0722)); return mix(c, y * ${TINT}, saturate(k)); }
`;
const EAST = `fn cwEast(p: vec2f) -> f32 {
  if (p.x < -720.0) { return 0.0; }
  var x = ${f(SEAM[0][0])};
${SEAM.slice(1)
  .map((b, i) => {
    const a = SEAM[i];
    return `  x += ${f(b[0] - a[0])} * saturate((p.y - ${f(a[1])}) / ${f(b[1] - a[1])});`;
  })
  .join('\n')}
  return smoothstep(0.0, 120.0, p.x - x);
}`;

const once = (s, a) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0;
};
const swap = (s, list) => {
  for (const [a, b] of list) {
    if (!once(s, a)) return null;
    s = s.replace(a, () => b);
  }
  return s;
};

//
const G_IN = 'let ti = fv[ii]; let T = ft[ti];';
const G_SAT = 'col = max(mix(vec3f(lum(col)), col, sat), vec3f(0.0));';
function grove(code) {
  if (
    code.includes('@location(13)') ||
    (code.match(/T\.st\.[yz]/g) || []).length !== 2 ||
    !code.includes('O.l2 = vec4f(') ||
    !/O\.id = vec4f/.test(code)
  )
    return null;
  const s = swap(code, [
    ['@location(12) cpv: vec4f,', '@location(12) cpv: vec4f,\n  @location(13) @interpolate(flat) cw: vec4f,'],
    [
      G_IN,
      `let ti = fv[ii]; var T = ft[ti];
  var cwG = 1.0; var cwF = 0.0; var cwC = 0.0; var cwP = 0.0; var cwA = 0.0; var cwOn = false;
  if (T.st.y > 1.5) { let k1 = u32(floor(T.st.y * 0.5)); T.st.y -= 2.0 * f32(k1); let k2 = u32(floor(T.st.z * 0.5)); T.st.z -= 2.0 * f32(k2); let k = k1 - 1u;
    cwG = 0.4 + 0.02 * f32(k & 63u); cwF = 0.05 * f32((k >> 6u) & 15u); cwC = f32((k >> 10u) & 7u) / 7.0;
    cwP = f32(k2 & 3u) / 3.0; cwA = f32((k2 >> 4u) & 3u) / 3.0; cwOn = true; }`,
    ],
    //
    [
      'let across = sx * B.f.x * sc;',
      'let across = sx * B.f.x * sc * (1.0 - cwP * 0.22 * smoothstep(0.15, 0.85, u) * inC);',
    ],
    ['O.k = vec4f(f32(ta), f32(tb), bl, lod);', 'O.k = vec4f(f32(ta), f32(tb), bl, min(lod + 0.4 * cwC, 4.0));'],
    [
      '  return O;\n}\nfn tlod',
      `  O.cw = vec4f(1.0, 0.0, 0.0, 0.0);
  if (cwOn) {
    let cwD = cwAir(dist) * cwA;
    O.cw = vec4f(cwG * (1.0 - select(0.0, ${f(AIR.dim)}, larch) * cwD), min(cwF + select(${f(AIR.fir)}, ${f(AIR.larch)}, larch) * cwD, 0.4), cwC, 1.0);
    O.id.w *= 1.0 - 0.25 * cwC - 0.12 * cwD;
    if (!larch && !snag) { O.l2.x = mix(O.l2.x, 1.0, 0.5 * cwC); O.l2.y *= 1.0 - 0.5 * cwC; }
    O.cp.z = mix(O.cp.z, 1.0, 0.4 * cwC);
  }
  return O;\n}\nfn tlod`,
    ],
    [G_SAT, `${G_SAT}\n  if (i.cw.w > 0.5) { col = cwFade(col, i.cw.y) * i.cw.x; }`],
  ]);
  return s && FNS + s;
}

//
function far(code, keep) {
  const m = /xc = cfGrade\(xc, (i\.\w\.\w)\);/.exec(code);
  if (!m || !once(code, m[0]) || !once(code, 'shade *= 1.0 - 0.6 * ck;') || !code.includes('let A = cfT[ii * 5u];'))
    return null;
  const vol = m[1] === 'i.B.z',
    at = vol ? 'w' : 'i.w';
  if (!vol && !code.includes('o.w = P;')) return null;
  if (vol && !code.includes('let w = i.A.xyz + q;')) return null;
  const out = keep
    .map((b) => `k *= smoothstep(${f(b[2])}, ${f(b[2] + 150)}, distance(p, vec2f(${f(b[0])}, ${f(b[1])})));`)
    .join(' ');
  const fns = `${FNS}${EAST}
fn cwFarK(p: vec2f) -> f32 { var k = cwEast(p); if (k <= 0.0) { return 0.0; } ${out} return k; }
fn cwFar(c: vec3f, p: vec3f, larch: bool) -> vec3f { let k = cwFarK(p.xz); if (k <= 0.0) { return c; }
  let a = cwAir(distance(frame.camPos.xyz, p)) * k;
  return cwFade(c, select(${f(AIR.fir)}, ${f(AIR.larch)}, larch) * a) * (1.0 - select(0.0, ${f(AIR.dim)}, larch) * a); }
`;
  return (
    fns +
    code.replace(m[0], `${m[0]}\n  xc = cwFar(xc, ${at}, ${vol ? 'lar > 0.5' : 'lar'});`).replace(
      'shade *= 1.0 - 0.6 * ck;',
      `shade *= 1.0 - 0.6 * ck;
  { let cwK = cwAir(dist) * cwFarK(A.xz) * ${f(AIR.con)}; hi = mix(hi, mean, cwK); lo = mix(lo, mean, cwK); shade *= 1.0 - 0.4 * cwK; }`,
    )
  );
}

const key = (x, z) => (Math.round(x * 8) + 65536) * 131072 + Math.round(z * 8) + 65536;
function isGrove(F) {
  if (F.length % 36 || F.length < 36 * 8) return false;
  for (let i = 0; i < 8; i++) {
    const o = i * 36;
    if (
      Math.abs(F[o + 19]) !== 1 ||
      F[o + 15] < 0 ||
      F[o + 15] > 2 ||
      F[o + 25] < 0 ||
      F[o + 25] > 1 ||
      !(F[o + 27] > 0) ||
      !(F[o + 3] > 0)
    )
      return false;
  }
  return true;
}
function isFar(F) {
  if (F.length % 20 || F.length < 20 * 64) return false;
  for (let i = 0; i < 8; i++) {
    const o = i * 20;
    if (
      !(F[o + 3] > 0) ||
      F[o + 5] < 0 ||
      F[o + 5] >= 1 ||
      F[o + 6] < 0 ||
      F[o + 6] >= 4 ||
      !Number.isInteger(F[o + 13]) ||
      F[o + 13] < 0 ||
      F[o + 13] > 127 ||
      !(F[o + 16] > 0.3 && F[o + 16] < 3)
    )
      return false;
  }
  return true;
}

//
export function chasmLookCtx(ctx, trees) {
  if (
    !ctx?.addDrawable ||
    !ctx.buffer ||
    ctx.baking ||
    !Array.isArray(trees) ||
    !(+(ctx.param?.('cw.look', 1) ?? 1) > 0)
  )
    return ctx;
  let map = null,
    grid = null,
    groveOk = null,
    farDone = false,
    groveDone = false;
  const st = { grove: 0, far: 0, shaders: 0, crisp: 0 };
  const ck = { ...CRISP, k: +(ctx.param?.('cw.crisp', 1) ?? 1) };
  const load = () => {
    if (map) return;
    map = new Map();
    ctx.chasmLook = st;
    for (const t of ctx.forest?.trees || trees) if (t.cwk > 0 && !t.skip) map.set(key(t.x, t.z), t.cwk);
    grid = ctx.forest?.cwkFar || null;
  };
  const buffer = (d, u) => {
    if (d instanceof Float32Array && (!groveDone || !farDone)) {
      try {
        if (!groveDone && isGrove(d)) {
          load();
          if (groveOk === null) groveOk = !!grove(DRAW('', ''));
          if (groveOk && map.size) {
            groveDone = true;
            for (let o = 0; o < d.length; o += 36) {
              const k0 = d.woodLook?.get(o / 36) || map.get(key(d[o], d[o + 2]));
              if (!k0) continue;
              const k = k0 - 16777216,
                w = 0.6 + 0.025 * ((k >> 19) & 31);
              d[o + 4] *= w;
              d[o + 5] *= w;
              d[o + 6] *= w;
              d[o + 25] = Math.min(d[o + 25], 1) + 2 * (1 + (k & 8191));
              d[o + 26] = Math.min(Math.max(d[o + 26], 0), 1) + 2 * ((k >> 13) & 63);
              st.grove++;
            }
          }
        } else if (!farDone && isFar(d)) {
          load();
          farDone = true;
          if (grid?.g) {
            const { x0, z0, c, n, g } = grid;
            for (let o = 0; o < d.length; o += 20) {
              const i = Math.floor((d[o] - x0) / c),
                j = Math.floor((d[o + 2] - z0) / c);
              if (i < 0 || j < 0 || i >= n || j >= n) continue;
              const v = g[j * n + i];
              if (!v || v === 128) continue;
              d[o + 16] *= v / 128;
              st.far++;
            }
          }
        }
      } catch (e) {
        console.warn('chasm look:', e);
      }
    }
    return ctx.buffer(d, u);
  };
  const add = (desc) => {
    let code = null;
    if (desc && typeof desc.code === 'string')
      try {
        if (desc.label === 'trees-grove') {
          load();
          if (map.size) {
            code = grove(desc.code);
            groveOk = !!code;
          }
        } else if (desc.label === 'stands-far') {
          load();
          if (grid) code = far(desc.code, grid.keep || []);
        }
      } catch (e) {
        console.warn('chasm look:', e);
        code = null;
      }
    if (code) st.shaders++;
    if (desc && typeof desc.code === 'string')
      try {
        const c = crisp(desc.label, code || desc.code, ck);
        if (c) {
          code = c;
          st.crisp++;
        }
      } catch (e) {
        console.warn('chasm crisp:', e);
      }
    if (code) return ctx.addDrawable({ ...desc, code });
    return ctx.addDrawable(desc);
  };
  //
  let over = null;
  return new Proxy(ctx, {
    get: (o, k) => (k === 'addDrawable' ? add : k === 'buffer' ? over || buffer : o[k]),
    set: (o, k, v) => {
      if (k === 'buffer') over = v === buffer ? null : v;
      else o[k] = v;
      return true;
    },
  });
}
