import { KNOBS } from './knobs.js';
const NX = 12,
  NK = 4;
const KEYS = [
  'soft',
  'post',
  'leg',
  'hostVar',
  'sunGain',
  'sunSat',
  'sunRel',
  'warm',
  'fillRel',
  'legForm',
  'fillGain',
  'sunKnee',
  'legWarm',
  'spare1',
  'spare2',
  'spare3',
];
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
const u4 = (a, b, c, d) => (q8(a) | (q8(b) << 8) | (q8(c) << 16) | (q8(d) << 24)) >>> 0;
const n4 = (a, b, c, d) => (s8(a) | (s8(b) << 8) | (s8(c) << 16) | (s8(d) << 24)) >>> 0;
export const knobData = (k) => Float32Array.from(KEYS, (n) => k[n] ?? 0);

export function groomLocks(C, lock, lockK) {
  const X = C && C.groom;
  if (!X) return null;
  const hl = 1 - X.O.hostLock,
    hr = 1 - X.O.hostRel;
  X.hc = 1 - X.O.hostClump;
  for (let s = 0; s < C.count; s++)
    if (X.on[s]) {
      const l = 1 - hl * X.gw[s];
      lock[3 * s] *= l;
      lock[3 * s + 1] *= l;
      lock[3 * s + 2] *= l;
      lockK[s] = Math.max(0, Math.min(1, 0.5 + (lockK[s] - 0.5) * (1 - hr * X.w[s]) + 0.5 * X.rel[s]));
    }
  return X;
}
export function groomPack(C, pts, order) {
  const X = C && C.groom,
    nc = order.length,
    base = pts.length,
    out = new Uint32Array(base + 4 * (NK + nc));
  out.set(pts);
  out.set(new Uint32Array(knobData(KNOBS).buffer), base);
  const none = u4(0, 0, 1, 0);
  for (let i = 0; i < nc; i++) {
    const s = order[i],
      o = base + 4 * (NK + i);
    if (!X || !X.on[s]) {
      out[o + 1] = none;
      continue;
    }
    const d = X.d,
      j = NX * s;
    out[o] = n4(d[j], d[j + 1], d[j + 2], d[j + 4] / 1.5);
    out[o + 1] = u4(d[j + 3], d[j + 5], d[j + 6], d[j + 7]);
    out[o + 2] = n4(d[j + 8] * 4, d[j + 9] / 1.5, 0, 0);
  }
  return out;
}

export function groomLive(world, dev, buf, P) {
  const k = { ...KNOBS };
  (world.tunables ||= {}).groom = k;
  const at = 16 * (P.nc * P.K + P.nw * P.KW);
  let last = '';
  return () => {
    const s = KEYS.map((n) => k[n]).join();
    if (s !== last) {
      last = s;
      dev.queue.writeBuffer(buf, at, knobData(k));
    }
  };
}

export const FG_SHADE = /* wgsl */ `
var<private> fgOn: bool = false;
var<private> fgN: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> fgA: vec3f = vec3f(1.0);   // fill multiplier
var<private> fgD: vec3f = vec3f(1.0);   // direct multiplier
var<private> fgS: vec2f = vec2f(1.0, 1.0); // saturation of direct and fill light
var<private> fgR: vec2f = vec2f(1.0);   // per-point relief on fill and direct
fn fgFill(N: vec3f) -> vec3f { return select(N, fgN, fgOn); }
fn fgAmb(a: vec3f) -> vec3f { if (!fgOn) { return a; } let l = dot(a, vec3f(0.2126, 0.7152, 0.0722)); return max(mix(vec3f(l), a, fgS.y), vec3f(0.0)) * fgA * fgR.x; }
fn fgDirect(o: vec3f) -> vec3f {
  if (!fgOn) { return o; }
  let l = dot(o, vec3f(0.2126, 0.7152, 0.0722));
  return max(mix(vec3f(l), o, fgS.x), vec3f(0.0)) * fgD * fgR.y;
}
`;

export const FG_SIM = /* wgsl */ `
fn fgBase() -> u32 { return u.counts.z * u.counts.x + (u.counts.w - u.counts.z) * u.counts.y; }
`;

export const FG_PRE = /* wgsl */ `
  var fgLeg = vec3f(0.0); var fgPost = vec3f(1.0); var fgRel = vec3f(0.0);
  if (!whisk && kind == 0u && u.fA.x > 0.0) {
    let fb = fgBase();
    if (arrayLength(&pts) > fb + ${NK}u + s) {
      let k0 = bitcast<vec4f>(pts[fb]); let k1 = bitcast<vec4f>(pts[fb + 1u]); let k2 = bitcast<vec4f>(pts[fb + 2u]); let k3 = bitcast<vec4f>(pts[fb + 3u]);
      let e = pts[fb + ${NK}u + s];
      let e0 = unpack4x8snorm(e.x); let e1 = unpack4x8unorm(e.y); let e2 = unpack4x8snorm(e.z);
      let fw = saturate(e1.x * k0.x);
      fgOn = true;
      fgN = normalize(mix(N, normalize(R * (Nr + e0.xyz) + N * 1e-4), fw));
      gForm = mix(gForm, max(gForm, -0.1), fw * 0.7);
      vmul = mix(vec3f(1.0), vmul, mix(1.0, e1.z, k0.w));
      let wm = e2.x * 0.25 * k1.w;
      fgPost = exp2(e0.w * 1.5 * k0.y) * vec3f(1.0 + wm, 1.0, 1.0 - wm);
      let rl = e2.y * 1.5;
      // seen from the sun's side the coat reads deeper and richer, with relief between locks
      let sw = e1.w * smoothstep(-0.1, 0.6, dot(hflat(V), hflat(u.light.xyz)));
      fgA = vec3f(mix(1.0, k2.z, fw) * mix(1.0, k2.w, sw));
      fgD = vec3f(mix(1.0, k1.x, sw));
      fgS = vec2f(mix(1.0, k1.y, sw));
      fgRel = vec3f(rl * (k2.x + k1.z * sw), rl * (k2.x + k1.z * sw), 0.0);
      if (e1.y > 0.0 && k0.z > 0.0) {
        let lh = normalize(vec3f(u.light.x + 1e-5, 0.0, u.light.z)); let vh = normalize(vec3f(V.x + 1e-5, 0.0, V.z));
        var sd = lh - vh * dot(lh, vh); sd = sd / max(length(sd), 0.3);
        let K2 = normalize(sd * 0.7 + vh * 0.6 + vec3f(0.0, 0.6, 0.0));
        let lam = smoothstep(0.2, 1.0, dot(N, K2));
        let E = dot(u.lightCol.rgb, LW) / PI;
        fgLeg = mix(vec3f(1.0), vec3f(1.6, 0.9, 0.5), k3.x) * (k0.z * 0.04 * E * e1.y * mix(0.6, lam * 1.6, k2.y));
      }
    }
  }
`;
export const FG_PT = /* wgsl */ `
    if (fgOn) { let ex = smoothstep(0.1, 0.9, t); fgR = exp2(fgRel.xy * ex); }
`;
export const FG_POST = /* wgsl */ `
    if (fgOn) { col = col * fgPost + fgLeg * ((0.4 + 0.9 * t) * (1.0 - gSnow)); }
`;
