import { rng } from '../../../engine/math.js';
import { repaint } from './bark-paint.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const CAST = [
  [1, 0.8, 2, 0.4],
  [0, 0.6, 0, 0.12],
  [2, 0.9, 1, 0.3],
  [3, 1.0, 4, 0.4],
  [0, 0.5, 1, 0.22],
  [1, 1.05, 3, 0.45],
  [3, 0.7, 0, 0.12],
  [2, 0.65, 2, 0.35],
];

const packMark = (m, lay) => 4 + lay * 2 + clamp(m, 0, 1.5);
const packCrust = (c, st) => 4 + st * 4 + clamp(c, 0.05, 2);

function layout(L, S, C, api) {
  const trees = [];
  for (const it of L.items) {
    const c = C[it.a];
    if (!c || it.log || it.heap || c.type !== 'birch' || c.bark || !c.d || it.r < 0.03) continue;
    trees.push(it);
  }
  const views = (S.cams || []).map((cam, i) => {
    const o = api.seen(i, 0, 0),
      e = api.seen(i, 1, 0),
      p = cam.p;
    const dx = o[0] - p[0],
      dz = o[1] - p[2],
      L0 = Math.hypot(dx, dz) || 1;
    return {
      x: p[0],
      z: p[2],
      fx: dx / L0,
      fz: dz / L0,
      k: Math.hypot(e[0] - o[0], e[1] - o[1]) / L0 || 0.12,
      hold: cam.hold ?? 0.5,
    };
  });
  const vis = [];
  for (const it of trees) {
    let best = 0,
      u0 = 0;
    for (const v of views) {
      const dx = it.x - v.x,
        dz = it.z - v.z,
        a = dx * v.fx + dz * v.fz;
      if (a < 2 || a > 75) continue;
      const u = (-dx * v.fz + dz * v.fx) / (a * v.k);
      if (Math.abs(u) > 1.25) continue;
      const s = (it.r / (a * v.k)) * (0.6 + 0.6 * v.hold) * (Math.abs(u) > 1 ? 0.6 : 1);
      if (s > best) {
        best = s;
        u0 = u;
      }
    }
    if (best > 0) vis.push({ it, s: best, u: u0 });
  }
  vis.sort((a, b) => b.s - a.s);
  const cast = new Map();
  let n = 0;
  for (const v of vis.slice(0, 24)) {
    const old = v.it.crust > 0.75 && v.it.r > 0.12;
    let q = old ? [3, 1.0, 3, Math.min(0.9, v.it.crust * 0.85)] : CAST[n++ % CAST.length].slice();
    if (!old && q[2]) q[3] *= clamp(v.it.r / 0.1, 0.6, 1.3);
    cast.set(v.it, q);
  }
  for (const it of trees) {
    const R = rng(((it.x * 131.7 + it.z * 57.3) * 1000) | 0),
      age = clamp((it.r * 2 - 0.08) / 0.25, 0, 1);
    let q = cast.get(it);
    if (!q) {
      const f = R(),
        fam = f < 0.3 - age * 0.1 ? 0 : f < 0.6 ? 1 : f < 0.8 ? 2 : 3;
      const g = R(),
        c0 = it.crust || 0;
      const st =
        c0 < 0.05 ? (g < 0.75 ? 0 : 1) : c0 > 0.6 ? (g < 0.6 ? 3 : 2) : g < 0.35 ? 1 : g < 0.65 ? 2 : g < 0.85 ? 4 : 3;
      const h = c0 < 0.05 ? (st ? 0.18 : 0.1) : clamp(c0 * R.range(0.8, 1.2), 0.15, 1.0);
      q = [fam, clamp(R.range(0.35, 1.15) * (0.8 + 0.4 * age) + (fam === 0 ? -0.1 : 0.05), 0.2, 1.4), st, h];
    }
    const [fam, m, st, h] = q;
    const lay = clamp(Math.floor(((m - 0.4) / 0.7) * 5 + R.range(-0.5, 1.2)), 0, 5);
    it.tint = fam * 0.25 + 0.02 + R() * 0.21;
    it.mark = packMark(m, lay);
    it.crust = packCrust(h, st);
  }
}

const FN = /* wgsl */ `
// tone of one family: 0 chalk, 1 cream, 2 warm, 3 grey
fn bkTone(f: i32) -> vec3f {
  if (f == 0) { return vec3f(1.16, 1.165, 1.18); }
  if (f == 1) { return vec3f(1.12, 1.08, 0.99); }
  if (f == 2) { return vec3f(1.13, 1.01, 0.91); }
  return vec3f(0.80, 0.815, 0.84);
}
// colour of weathered and peeled bark in that family
fn bkWorn(f: i32) -> vec3f {
  if (f == 0) { return vec3f(0.74, 0.73, 0.72); }
  if (f == 1) { return vec3f(0.82, 0.76, 0.69); }
  if (f == 2) { return vec3f(0.82, 0.70, 0.63); }
  return vec3f(0.72, 0.72, 0.71);
}
fn bkWornK(f: i32) -> f32 {
  if (f == 0) { return 0.5; }
  if (f == 1) { return 0.7; }
  if (f == 2) { return 0.85; }
  return 0.9;
}
`;

function wgsl(src) {
  let s = src.SOLID;
  const rep = (a, b) => {
    if (!s.includes(a)) {
      console.warn('[bark] missing anchor: ' + a.slice(0, 60));
      return;
    }
    s = s.replace(a, () => b);
  };
  const span = (a, b, f) => {
    const i = s.indexOf(a),
      j = s.indexOf(b, i);
    if (i < 0 || j < 0) {
      console.warn('[bark] missing span: ' + a.slice(0, 60));
      return;
    }
    s = s.slice(0, i) + f(s.slice(i, j)) + s.slice(j);
  };
  rep('@fragment fn fs(', FN + '@fragment fn fs(');
  rep(
    'let tint = i.c.y;',
    `let tint = i.c.y;
    let bkK = U.x[1];
    let bkOn = i.c.w > 3.5 && !isLog && !dead;
    let bkF = clamp(i32(floor(tint * 4.0)), 0, 3);
    let bkJ = fract(tint * 4.0);
    let bkS = select(0.0, bkK.x, bkOn);
    let bkLay = i32(clamp(floor((i.c.w - 4.0) / 2.0), 0.0, 5.0));
    let bkM = i.c.w - 4.0 - f32(bkLay) * 2.0;
    let bkSt = i32(clamp(floor((i.c.z - 4.0) / 4.0), 0.0, 4.0));
    let bkH = max(i.c.z - 4.0 - f32(bkSt) * 4.0, 0.05);`,
  );
  rep(
    'let tone = mix(mix(vec3f(1.03, 0.98, 0.93), vec3f(1.0), smoothstep(0.0, 0.4, tint)), vec3f(0.7, 0.71, 0.73), smoothstep(0.5, 1.0, tint));',
    `let tone0 = mix(mix(vec3f(1.03, 0.98, 0.93), vec3f(1.0), smoothstep(0.0, 0.4, tint)), vec3f(0.7, 0.71, 0.73), smoothstep(0.5, 1.0, tint));
    let tone = max(mix(tone0, bkTone(bkF) * (0.95 + 0.1 * bkJ) * bkK.w, bkS), vec3f(0.3));`,
  );
  rep(
    'let fadeL = 0.3 + 0.3 * smoothstep(0.35, 0.65, mid.g + (fract(sd * 3.9) - 0.5) * 0.4);',
    'let fadeL = (0.3 + 0.3 * smoothstep(0.35, 0.65, mid.g + (fract(sd * 3.9) - 0.5) * 0.4)) * mix(1.0, 0.8, saturate(bkS));',
  );
  span('// painted marks, one character per stem', '// fissured crust / rot', (old) => {
    const body = old
      .replace(
        'let lay = i32(clamp(floor((pk * 0.6 + age * 0.35) * 6.0), 0.0, 5.0));',
        'let lay = select(i32(clamp(floor((pk * 0.6 + age * 0.35) * 6.0), 0.0, 5.0)), bkLay, bkOn);',
      )
      .replace('let am = min(i.c.w, 1.5) * U.c.y;', 'let am = min(select(i.c.w, bkM, bkOn), 1.5) * U.c.y;')
      .replace(
        'let buv = i.uv * psc + vec2f(sd * 7.1, sd * 4.3);',
        'var buv = i.uv * psc + vec2f(sd * 7.1, sd * 4.3);\n    buv.x += hash12(vec2f(floor(buv.y), floor(sd * 997.0))) * 0.73;',
      );
    return (
      body.replace(
        'let mk = ',
        `let bkAlb0 = alb;
    let mk = `,
      ) +
      `
    if (bkOn) {
      let bkA = saturate(bkS);
      let alb1 = alb;
      var a2 = bkAlb0;
      // long clean and busy stretches, and a busier flank
      let zs = nz(vec2f(sd * 13.1 + i.uv.x, i.uv.y * 0.32 + sd)).g;
      let busy = smoothstep(0.36, 0.62, zs + (flank - 0.5) * 0.12);
      let wk = bkWornK(bkF);
      let worn = saturate(Bk.a * wk * (0.6 + 0.8 * busy) * bkK.y);
      a2 = mix(a2, a2 * bkWorn(bkF), worn * wm);
      // faint lenticels warm, heavy marks near charcoal
      let gain = (0.45 + 0.85 * am) * mix(0.4, 1.4, busy) * mix(0.6, 1.0, smoothstep(0.03, 0.1, rad)) * bkK.y;
      let raw = saturate(Bk.r * gain);
      let knot = smoothstep(-aa * 1.5, aa * 1.5, i.m0.w * 0.95 + (Bk.g - 0.4) * 0.9 + Bk.r * 0.3 - 0.74) * smoothstep(0.2, 0.45, i.m0.w);
      a2 = mix(a2, a2 * bkWorn(bkF), smoothstep(0.1, 0.6, i.m0.w) * 0.6 * wm);
      let m2 = max(raw, knot * 0.85) * wm;
      let heavy = smoothstep(0.25, 0.8, m2);
      let lightC = mix(vec3f(0.20, 0.16, 0.13), vec3f(0.25, 0.18, 0.14), select(0.0, 1.0, bkF == 2));
      let darkC = mix(vec3f(0.05, 0.045, 0.042), vec3f(0.15, 0.13, 0.115), saturate(Bk.b - 0.2) * 0.8);
      a2 = mix(a2, mix(lightC, darkC, heavy), saturate(m2 * 1.05) * 0.95);
      // roughening patches higher up on the most weathered trunks
      let pat = saturate((zs - 0.5) * 2.5 + (am - 0.9) * 0.8 + select(0.0, 0.15, bkF == 3)) * age * wm * U.e.w * 1.6;
      a2 = mix(a2, mix(darkC, a2 * 0.5, 0.45), smoothstep(-aa, aa, pat * 0.5 + Bk.g - 0.85) * smoothstep(0.0, 0.2, pat));
      a2 *= mix(vec3f(0.86, 0.83, 0.79), vec3f(1.0), smoothstep(0.0, 1.4, hgt));
      alb = mix(alb1, a2, bkA);
      rough = mix(rough, 0.95, m2);
    }
    `
    );
  });
  rep(
    'alb = mix(alb, alb * vec3f(0.78, 0.76, 0.73), Bk.a * wm * 0.6);',
    'alb = mix(alb, alb * vec3f(0.78, 0.76, 0.73), Bk.a * wm * 0.3);',
  );
  rep('(i.m0.w * 0.9 + (Bk.g - 0.45) * 0.35', '(i.m0.w * 0.9 + (Bk.g - 0.55) * 0.35');
  rep('age2 * 1.1 + Bk.g - 1.05', 'age2 * 1.1 + Bk.g - 1.19');
  rep('(Bk.g - 0.45) * 0.5 + 0.04', '(Bk.g - 0.59) * 0.5 + 0.04');
  rep('let ch = i.c.z;', `let ch = select(i.c.z, bkH * bkK.z, bkOn);`);
  rep(
    'if ((ch > 0.02 && hgt < ch * 2.4 + 0.3 && !isLog) || dead) {',
    `if (bkOn) {
      if (hgt < ch * 2.6 + 0.4) {
        let ruv = vec2f(i.uv.x * reps + sd, i.uv.y / 1.6 + sd);
        let g1 = du1 * vec2f(1.0, 0.37); let g2 = du2 * vec2f(1.0, 0.37);
        let rA = textureSampleGrad(barkA, aniso, ruv, 1, g1, g2); let rN = textureSampleGrad(barkN, aniso, ruv, 1, g1, g2);
        let fl = 0.5 + 0.5 * cos(i.uv.x * TAU + sd * 77.0);
        // per style: one-sidedness, upright share, reach of the transition, density
        var sideK = 0.3; var upK = 0.3; var soft = 0.5; var dens = 0.8;
        if (bkSt == 0) { sideK = 0.5; upK = 0.1; soft = 0.8; dens = 0.45; }
        else if (bkSt == 1) { sideK = 0.35; upK = 0.25; soft = 0.55; dens = 0.85; }
        else if (bkSt == 2) { sideK = 0.8; upK = 0.3; soft = 0.8; dens = 0.8; }
        else if (bkSt == 3) { sideK = 0.45; upK = 0.6; soft = 0.6; dens = 0.9; }
        else { sideK = 0.4; upK = 0.15; soft = 1.0; dens = 0.6; }
        let side = 1.0 - sideK * (1.0 - fl);
        let reach = max(ch * 1.25 * (0.35 + 0.8 * side), 0.05);
        let t = (1.0 - hgt / reach) / (0.4 + soft * 0.7) + (big.r - 0.5) * 0.9 + (mid.g - 0.5) * 0.4;
        let cov = saturate(t * 0.9 + 0.25) * dens * (1.0 - smoothstep(ch * 1.8, ch * 2.6 + 0.4, hgt));
        let ord = mix(Bk.g, (Bk.g - 0.4) * 0.8 + 0.4 + (0.5 - rA.a) * 0.3, upK);
        let m = smoothstep(-aa, aa, cov * 0.75 + (ord - 0.4) * 1.3 + 0.4 - 0.93) * smoothstep(0.0, 0.12, cov);
        let halo = smoothstep(-0.25, 0.0, cov * 0.75 + (ord - 0.4) * 1.3 + 0.4 - 0.93) * smoothstep(0.0, 0.3, cov);
        let weath = alb * mix(vec3f(1.0), bkWorn(bkF) * 0.95, saturate(halo * 0.6 + cov * 0.2));
        let rel = saturate(mix(Bk.b, rA.a, upK * 0.8) * 1.2 - 0.1);
        let crustC = mix(vec3f(0.055, 0.049, 0.045), mix(vec3f(0.21, 0.185, 0.16), vec3f(0.19, 0.185, 0.18), bkJ), rel);
        alb = mix(weath, crustC, m * 0.93);
        tn = mix(tn, (rN.xy * 2.0 - 1.0) * 0.8, m * upK); rough = mix(rough, 0.95, m); ao *= mix(1.0, rN.w, m * 0.4 * upK);
      }
    } else if ((ch > 0.02 && hgt < ch * 2.4 + 0.3 && !isLog) || dead) {`,
  );
  src.SOLID = s;
}

export const ext = {
  name: 'bark',
  order: 60,
  knobs: [1, { barkVar: 1, barkMarks: 1, barkFoot: 1, barkLift: 1.0 }],
  layout,
  wgsl,
  paint: repaint,
};
