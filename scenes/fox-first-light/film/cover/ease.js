const WIRY = new Set([
  'tuft',
  'fray',
  'forb',
  'tangle',
  'stalk',
  'needlegrass',
  'reedgrass',
  'feather',
  'wisp',
  'sward',
  'umbel',
  'sprig',
  'sparse',
  'lone',
  'hairgrass',
  'sedge',
]);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function tangle(shots, F, N, IW, arch, aid, C = {}) {
  const w = new Float32Array(N),
    ids = C.thinShots || ['listen', 'catch'],
    b0 = C.thinFrom ?? 2.5,
    b1 = C.thinTo ?? 12;
  for (const S of shots || []) {
    if (!ids.includes(S.id)) continue;
    const c = S.cams[S.cams.length >> 1];
    if (!c?.fox) continue;
    let fx = c.target[0] - c.position[0],
      fz = c.target[2] - c.position[2];
    const l = Math.hypot(fx, fz) || 1;
    fx /= l;
    fz /= l;
    const tx = (Math.tan(c.fovY / 2) * 16) / 9;
    const pr = (x, z) => {
      const dx = x - c.position[0],
        dz = z - c.position[2],
        d = dx * fx + dz * fz;
      return [(-dx * fz + dz * fx) / Math.max(d, 0.1) / tx, d];
    };
    const fox = pr(c.fox[0], c.fox[2]),
      list = [];
    for (let i = 0; i < N; i++) {
      const A = arch[aid[i]];
      if (!WIRY.has(A.group)) continue;
      const o = i * IW,
        [u, d] = pr(F[o], F[o + 2]),
        b = d - fox[1];
      if (b < b0 - 1 || b > b1 + 2 || Math.abs(u) > 1.3) continue;
      const h = A.top * F[o + 3] * F[o + 10],
        r = A.foot * F[o + 3];
      list.push({ i, u, b, m: h * (r + 0.1), hw: r / (d * tx), h });
    }
    let top = 1e-6;
    for (const p of list) {
      p.s = 0;
      for (const q of list) p.s += q.m * Math.exp(-(((p.u - q.u) / (0.35 + p.hw + q.hw)) ** 2));
      top = Math.max(top, p.s);
    }
    for (const p of list)
      w[p.i] = Math.max(
        w[p.i],
        ss(0.25, 0.7, p.s / top) * ss(b0 - 1, b0 + 1, p.b) * (1 - ss(b1 - 1, b1 + 2, p.b)) * ss(0.12, 0.3, p.h),
      );
  }
  return w;
}

const BOW = new Set([
  'tuft',
  'fray',
  'stalk',
  'needlegrass',
  'reedgrass',
  'feather',
  'wisp',
  'sparse',
  'lone',
  'hairgrass',
  'sedge',
  'single',
  'low',
  'sunk',
  'cotton',
  'corner',
  'form',
]);

export const packEase = (w, A) => (BOW.has(A.group) ? -(1 + w) : w);

export const EASE_FN = /* wgsl */ `
// A smooth warp of the whole tuft, so joined strands stay joined: stems rise straight from the foot
// and arch outward and over toward their tips, most of them leaning one way.
fn cBow(I: CInst, p: vec3f) -> vec3f {
  if (cu2.n.x <= 0.0 || bitcast<f32>(I.d.w) > -0.5 || p.y <= 0.0) { return p; }
  let top = max(unpack4x8unorm(I.d.z).z * 4.0, 0.1);
  let t = min(p.y / top, 1.2);
  let an = I.c.w * 6.2832 * 3.7;
  let lean = vec2f(cos(an), sin(an));
  let r = length(p.xz);
  let rad_ = p.xz / (r + 0.08 * top);
  let k = cu2.n.x * (0.7 + 0.6 * fract(I.c.w * 13.1));
  let d = (rad_ * 0.8 + lean * 0.55) * (t * t * 0.55 * top * k);
  let drop = t * t * t * 0.38 * top * min(k, 1.3);
  return vec3f(p.x + d.x, p.y - drop, p.z + d.y);
}
fn cDrop(I: CInst, g: CSeg, id: u32, seg: u32, agg: bool) -> bool {
  let w0 = bitcast<f32>(I.d.w);
  let w = select(w0, -w0 - 1.0, w0 < 0.0) * cu2.m.y;
  if (w <= 0.0) { return false; }
  return hashUf(select(g.d.w >> 16u, seg, agg) * 2654435761u + id * 40503u) < w;
}
`;

export const EASE_POST = /* wgsl */ `
  if (cu2.m.x > 0.0 && !isSnow && !isNeedle && cr0 < 0.5) {
    let ek = saturate(cu2.m.x) * select(1.0, select(0.6, 0.25, isWood), under) * select(1.0, 0.5, isWood && !under);
    let hs = select(rnd((g.d.w >> 16u) * 7u + W.a.x * 104729u), 0.5, agg);
    let hp = fract(I.c.w * 9.17);
    let lm0 = max(sLum(c), 1e-5);
    let tip = smoothstep(0.2, 1.0, hgt);
    // straw hue: bleached tan, some blades greyer, some warmer
    let straw = mix(vec3f(1.10, 1.0, 0.84), vec3f(1.22, 0.99, 0.70), hs * 0.7 + hp * 0.3);
    let lightC = mix(mix(vec3f(sLum(up)), up, 0.5) / max(sLum(up), 1e-4), sunC / max(sLum(sunC), 1e-4), saturate(sLum(dir) / lm0) * 0.8);
    let want = straw * lightC; let wn = want / max(sLum(want), 1e-4);
    var e = mix(c / lm0, wn, 0.55 + 0.25 * tip);
    // body lifts toward the snow around it; tips most, the foot least
    let lift = mix(0.95, 1.0 + 0.55 * cu2.m.w, tip) * (0.85 + 0.3 * hs);
    // light carried through the blade when the sun stands behind it
    let thru = pow(saturate(ct * 0.7 + 0.4), 2.0) * sh * mix(T1, 1.0, 0.5) * tip;
    let add_ = wn * litSnow * 0.10 * thru * cu2.m.w;
    var o = e * lm0 * lift + add_;
    let cap = litSnow * 0.8; let lo = sLum(o); if (lo > cap) { o *= (cap + (lo - cap) * 0.3) / lo; }
    c = mix(c, o, ek);
  }
`;
export const EASE_TAU = /* wgsl */ `
  if (cu2.m.x > 0.0 && !isSnow && !isNeedle && cr0 < 0.5 && !under) {
    // thin tips thin out instead of ending as hard lines
    s.tau *= mix(1.0, mix(1.0, 0.55, smoothstep(0.45, 1.0, hgt)), saturate(cu2.m.x * cu2.m.z));
  }
`;
export const EASE_SOFT = /* wgsl */ `
  if (cu2.m.x > 0.0 && !isSnow && !isNeedle && cr0 < 0.5 && (W.a.z & 0x80000000u) == 0u) {
    let dz3 = max(vd - cu2.k.z, 0.0);
    let ew = (0.35 + 0.6 * smoothstep(1.0, 10.0, dz3)) * select(1.0, 0.5, under) * cu2.m.x * cu2.m.z * cu.res.y / 1080.0;
    s.wide = max(s.wide, min(ew, 1.6));
    if (s.det.z > 0.5 && !isWood) { s.det.w = max(s.det.w, 0.35 * smoothstep(0.3, 1.0, hgt) * cu2.m.x * (0.4 + s.det.y)); }
  }
`;
