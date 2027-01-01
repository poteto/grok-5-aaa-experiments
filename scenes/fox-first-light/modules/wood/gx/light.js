import { rng } from '../geo.js';
import { FIELD_WGSL, toSun, fromSun } from './light-field.js';

const KNOBS = { ltPool: 1.0, ltDepth: 1.0, ltGlow: 1.0, ltSnow: 1.0 };
const NAMES = Object.keys(KNOBS);

function rep(src, k, a, b) {
  if (!src[k].includes(a)) {
    console.warn('[light] anchor missing in ' + k + ': ' + a.slice(0, 60));
    return;
  }
  src[k] = src[k].replace(a, () => b);
}

const OPEN = [
  [3.6, 6.8, 9],
  [8.8, 14.2, 16],
  [19, 24, 20],
];
const SHUT = [
  [-7.5, -3.2],
  [7.0, 8.6],
  [14.6, 18.6],
  [24.5, 29],
];

function inView(S, x, z, r) {
  for (const c of S.cams)
    for (const f of c.f) {
      const dx = f[0] - c.p[0],
        dz = f[2] - c.p[2],
        L = Math.hypot(dx, dz);
      const px = x - c.p[0],
        pz = z - c.p[2],
        a = (px * dx + pz * dz) / L,
        s = Math.abs(px * dz - pz * dx) / L;
      if (a > -2 && s < a * 0.2 + r + 1.5) return true;
    }
  return false;
}

export const ext = {
  name: 'light',
  order: 50,
  knobs: [3, KNOBS],
  layout(L, S, C, api) {
    const R = rng(5150);
    for (const it of L.items) {
      if (it.far || it.mass || it.log || it.fixed || it.keepLight) continue;
      const c = C[it.a];
      if (!c || c.cls === 'hero') continue;
      const [a, cc] = toSun(it.x, it.z);
      if (a < 8 || a > 95) continue;
      const lane = OPEN.find(([c0, c1, a0]) => cc > c0 && cc < c1 && a > a0);
      if (!lane || inView(S, it.x, it.z, 2.5)) continue;
      if (R() < 0.12) continue;
      const to = SHUT.reduce((b, s) => {
        const m = (s[0] + s[1]) / 2;
        return Math.abs(m - cc) < Math.abs((b[0] + b[1]) / 2 - cc) && s[1] > -3 ? s : b;
      }, SHUT[1]);
      const nc = to[0] + (to[1] - to[0]) * R(),
        na = a + R.gauss() * 2;
      const [x, z] = fromSun(na, nc);
      if (inView(S, x, z, 2.5) || api.shadesFox(x, z, it.h || 15, it.r || 0.15) || api.inWedge(x, z, 1)) continue;
      it.x = x;
      it.z = z;
    }
  },
  wgsl(src) {
    src.HEAD +=
      FIELD_WGSL +
      /* wgsl */ `
// sun reaching wood at p: the plan, broken into windows, with some of the cast shadow kept
fn ltWood(p: vec3f, sh: f32) -> f32 {
  let pl = ltPool(p, 0.3);
  let w = ltWin(p);
  return saturate(pl * mix(0.45, 1.15, w) + (1.0 - pl) * 0.22 * w) * mix(0.72, 1.0, sh);
}
`;
    rep(
      src,
      'SOLID',
      'let cres = max(wrapD * wrapD * sh * frame.fm[2].y, wide * wide * (frame.fm[2].z * vary * up)) * (0.5 + 0.5 * ao) * nearK;',
      `var cres = max(wrapD * wrapD * sh * frame.fm[2].y, wide * wide * (frame.fm[2].z * vary * up)) * (0.5 + 0.5 * ao) * nearK;
    var ltF = vec3f(1.0); var ltK = 1.0;
    if (U.x[3].x > 0.0) {
      let kk = U.x[3].x; let lw0 = ltWood(i.wp, sh);
      let body = max(wrapD * wrapD, wide * wide * 0.85);
      let lit = body * lw0 * (1.25 + 0.3 * fract(sd * 13.7)) * mix(0.75, 1.0, up) * (0.6 + 0.4 * ao) * mix(1.0, nearK, 0.5);
      cres = mix(cres, lit, saturate(kk));
      ltK = mix(1.0, 1.35, saturate(kk));
      sh = mix(sh, lw0, saturate(kk));
      ltF = mix(vec3f(1.0), mix(vec3f(0.80, 0.84, 0.93), vec3f(1.22, 1.14, 1.04), lw0), saturate(kk));
    }`,
    );
    rep(src, 'SOLID', 'dsun *= 1.0 / (1.0 + dl / cap);', 'dsun *= 1.0 / (1.0 + dl / (cap * ltK));');
    rep(
      src,
      'SOLID',
      'fmFill(s, frame.fm[1].x * nearK, frame.fm[1].y, frame.fm[1].z);',
      'fmFill(s, frame.fm[1].x * nearK, frame.fm[1].y, frame.fm[1].z) * ltF;',
    );
    rep(
      src,
      'SOLID',
      'if (snow > 0.01) {',
      `if (U.x[3].z > 0.0 && !isLog) {
    // thin stems in brush lose sky toward their feet
    let thinS = 1.0 - smoothstep(0.03, 0.07, rad);
    c *= mix(1.0, mix(0.72, 1.08, smoothstep(0.0, 1.6, hgt)), saturate(U.x[3].z) * thinS);
  }
  c = ltAir(c, i.wp, U.x[3].y);
  if (snow > 0.01) {`,
    );
    rep(
      src,
      'FIBER_MAIN',
      'let sh = wShadow(G.p + L * 0.15, G.N) * U.d.x * keep.y;',
      `var sh = wShadow(G.p + L * 0.15, G.N) * U.d.x * keep.y;
  var ltW = sh;
  if (U.x[3].x + U.x[3].z > 0.0) { ltW = ltWood(G.p, sh); sh = mix(sh, ltW * U.d.x * keep.y, saturate(U.x[3].x)); }`,
    );
    rep(
      src,
      'FIBER_MAIN',
      'c += alb / PI * wSun() * woodCrescent(nc, wide) * U.d.x * keep.y; }',
      'c += alb / PI * wSun() * woodCrescent(nc, wide) * U.d.x * keep.y * mix(1.0, 0.15 + 1.3 * ltW, saturate(U.x[3].x)); }',
    );
    rep(
      src,
      'FIBER_MAIN',
      'c += alb * wAmb(normalize(G.N + vec3f(0, 0.4, 0))) * ao * shelter * keep.x * tw;',
      `var ltA = 1.0;
    if (U.x[3].z > 0.0) {
      let hh = G.p.y - I.a.y; let rr = length(G.p.xz - I.a.xz);
      // inside and low in a clump less sky arrives; outer tips get more
      let occ = mix(0.68, 1.12, smoothstep(0.0, 2.2, hh)) * mix(0.86, 1.08, smoothstep(0.1, 1.0, rr));
      ltA = mix(1.0, occ, saturate(U.x[3].z));
      let fine = 1.0 - smoothstep(1.5, 5.0, G.rib.z * 2.0);
      let fwd = 0.35 + 0.65 * pow(saturate(ct * 0.8 + 0.3), 3.0);
      let across = 1.0 - abs(dot(G.T, L)) * 0.6;
      let gl = (alb * 1.6 + vec3f(0.10, 0.075, 0.05)) * wSun() * ltW * fwd * across * mix(0.35, 1.0, fine) * (0.5 + 0.5 * ao);
      c += gl * 0.16 * U.x[3].z * U.d.x;
    }
    c += alb * wAmb(normalize(G.N + vec3f(0, 0.4, 0))) * ao * shelter * keep.x * tw * ltA * mix(1.0, mix(0.88, 1.12, ltW), saturate(U.x[3].x));`,
    );
    rep(
      src,
      'FIBER_MAIN',
      'var o: RO; o.pos = G.clip; o.rib = G.rib; o.col = c;',
      'c = ltAir(c, G.p, U.x[3].y);\n  var o: RO; o.pos = G.clip; o.rib = G.rib; o.col = c;',
    );
  },
  plantsLate(g, env) {
    const D = g.data,
      n = g.count;
    if (!n) return;
    const E = 32,
      CS = 0.5,
      GN = 128,
      den = new Float32Array(GN * GN);
    const cell = (x, z) =>
      Math.min(GN - 1, Math.max(0, ((z + E) / CS) | 0)) * GN + Math.min(GN - 1, Math.max(0, ((x + E) / CS) | 0));
    for (let i = 0; i < n; i++) {
      const o = i * 16,
        l = Math.hypot(D[o + 4] - D[o], D[o + 5] - D[o + 1], D[o + 6] - D[o + 2]);
      den[cell(D[o], D[o + 2])] += l * (D[o + 3] + D[o + 7] + 0.004);
    }
    const bl = new Float32Array(GN * GN);
    const vals = [];
    for (let j = 1; j < GN - 1; j++)
      for (let i = 1; i < GN - 1; i++) {
        let s = 0;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) s += den[(j + v) * GN + i + u];
        bl[j * GN + i] = s;
        if (s > 0) vals.push(s);
      }
    vals.sort((a, b) => a - b);
    const hi = vals[Math.floor(vals.length * 0.9)] || 1;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      if (D[o + 12] === 2) continue;
      const d = Math.min(1, bl[cell(D[o], D[o + 2])] / hi),
        h = Math.max(0, 0.5 * (D[o + 1] + D[o + 5]) - env.H(D[o], D[o + 2]));
      const low = 1 - Math.min(1, h / 0.9);
      D[o + 11] = Math.max(0.25, Math.min(1, D[o + 11] * (1.06 - 0.34 * d * (0.35 + 0.65 * low))));
    }
  },
  init(ctx, mod) {
    const r = ctx.renderer,
      P = mod.params,
      v = [0, 0, 0, 0];
    const sync = () => {
      for (let i = 0; i < 4; i++) v[i] = +P[NAMES[i]] || 0;
    };
    sync();
    r.settings.params3 = v;
    const up = mod.update;
    mod.update = function (f) {
      sync();
      return up.call(this, f);
    };
    if (r.formHook) {
      const h = r.formHook;
      r.formHook = () => {
        h();
        sync();
        r.frameData.set(v, 160 + 60);
      };
    }
  },
};
