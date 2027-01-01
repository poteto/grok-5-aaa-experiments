import { load, mkBuf } from '../core.js';
import { head, body, pre, mat, fns } from './shade.js';
import * as steam from './steam.js';

export const LOOK = {
  gain: 0,
  alb: 0.8,
  film: 0.45,
  wrap: 0.35,
  thru: 0.1,
  back: 0.05,
  ind: 1,
  gloss: 1,
  spec: 1,
  rough: 0.1,
  bias: 0.001,
  soft: 0,
  steam: 0,
  g: 0.6,
  gb: 0.2,
  wood: 0.45,
  sheen: 0.4,
  gap: 0.5,
  gapD: 0.3,
  crisp: 1.2,
  debug: 0,
};

const h2f = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 5.96e-8 : s * (1 + m / 1024) * 2 ** (e - 15);
};

function expand(g, R, P) {
  const [nx, ny, nz] = g.n,
    out = new Uint32Array(nx * ny * nz),
    m = P.length / 4,
    col = new Int32Array(nx * nz).fill(-1);
  let at = 0;
  for (let c = 0; c < nx * nz; c++)
    if (R[c * 2 + 1]) {
      col[c] = at;
      at += R[c * 2 + 1];
    }
  const src = Int32Array.from({ length: nx * nz }, (_, c) => c);
  for (let it = 0; it < 64; it++) {
    let left = 0;
    for (let c = 0; c < nx * nz; c++) {
      if (col[src[c]] >= 0) continue;
      const x = c % nx;
      const j =
        x > 0 && col[src[c - 1]] >= 0
          ? c - 1
          : x < nx - 1 && col[src[c + 1]] >= 0
            ? c + 1
            : c >= nx && col[src[c - nx]] >= 0
              ? c - nx
              : c + nx < nx * nz && col[src[c + nx]] >= 0
                ? c + nx
                : -1;
      if (j >= 0) src[c] = src[j];
      else left++;
    }
    if (!left) break;
  }
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const c = src[z * nx + x],
        s = col[c];
      if (s < 0) continue;
      const a = R[c * 2],
        n = R[c * 2 + 1];
      for (let y = 0; y < ny; y++) {
        const i = s + Math.min(n - 1, Math.max(0, y - a));
        out[(z * ny + y) * nx + x] = (P[i] | (P[m + i] << 8) | (P[2 * m + i] << 16) | (P[3 * m + i] << 24)) >>> 0;
      }
    }
  return out;
}

function keptDetail(code, kind) {
  const fd = code.includes('fn fdPost('),
    wd = code.includes('fn wCrowd(');
  if (!kind.fx || (!fd && !wd)) return 'return plain;';
  const f = code.indexOf('fn altFood('),
    sum = /(?:let|var) o = body \* fxFine[^;]*;/.exec(code.slice(f));
  if (f < 0 || !sum) return 'return plain;';
  let a = f + sum.index + sum[0].length;
  const r = code.indexOf('return mix(plain,', a),
    e = code.indexOf(';', r);
  if (r < 0 || e < 0) return 'return plain;';
  let tail = code
    .slice(a, r)
    .replace(/^\s*\{\s*let lit2 = dss[\s\S]*?o = mix\(o, aSat\(o, dSat\), bk2 \* air\);\s*\}/, '');
  const ret = code.slice(r, e + 1);
  const form = /\n\s*(if \(i\.d2\.z > 0\.001\) \{ body \*=[^\n]*)/.exec(code);
  tail = tail.replace(/AH\(2u\)\.xyz/g, 'gkKeyL');
  return `
  let ex = AH(0u).w * u.amb2.w / AH(3u).w; let air = AH(1u).w;
  let mn = normalize(gkKeyL + vec3f(0, 0.6, 0)); let dp = 0.6 * (1.0 - ao);
  let m = i.m; let noodle = m == 0u; let meat = m == 4u; let pale = m == 1u || m == 7u;
  let fire = aFire * ex; let fxG = (min(spec, vec3f(60.0)) * u.amb2.w + gkGloss) * ex;
  let albN = s.alb / max(max(s.alb.r, max(s.alb.g, s.alb.b)), 0.05);
  var body = max(plain * ex + gkGloss * ex - fire - fxG, vec3f(0));
  ${form ? `if (dWt > 0.001 && !noodle) { let fm2 = sat(dot(dN, normalize(gkKeyL + v * 0.25)) * 0.8 + 0.4); ${form[1]} }` : ''}
  var o = body + fire + fxG;
  ${tail}
  ${ret}`;
}

export async function world(G, cfg) {
  const t0 = performance.now();
  const D = await load(new URL('./cache.bin', import.meta.url)),
    M = D.H,
    o = { ...LOOK, ...cfg };
  if (!o.gain) o.gain = M.gain || 1;
  o.steam = Math.min(4, Math.max(0.5, o.steam || M.air.k || 1.8));
  const vis = expand(M.inner, D.vr, D.vp),
    ovis = expand(M.outer, D.or, D.op);
  const T = [],
    info = {
      rev: M.rev,
      gain: o.gain,
      steamK: o.steam,
      lights: M.lights.map((l) => l.id),
      prepMs: 0,
      gpuMB: 0,
      steam: 0,
    };
  const U = new Float32Array(20);
  const setU = () => {
    U.set([
      o.gain,
      o.gloss,
      o.wrap,
      o.thru,
      o.debug,
      o.spec,
      o.bias,
      o.rough,
      o.soft,
      o.alb,
      o.film,
      o.ind,
      o.back,
      o.wood,
      o.gap,
      o.crisp,
      o.gapD,
      o.sheen,
    ]);
  };
  setU();
  let ub = null,
    eye = null,
    lastT = -1;
  const tab = steam.table(M.air, D.air);
  const tex3 = { texture: { viewDimension: '3d' } };
  const B = [0, 1, 2, 3, 4].map((i) => G.claim('kitchen', 'kitchen', i, tex3, () => T[i].v));
  B.push(G.claim('kitchen', 'kitchen', 5, { buffer: { type: 'uniform' } }, () => ub));
  const mk = (d, n, data, fmt = 'rgba8unorm', slabs = 1) => {
    const bpp = fmt === 'rgba8unorm' ? 4 : 8,
      size = [n[0], n[1], n[2] * slabs];
    const t = d.createTexture({ size, dimension: '3d', format: fmt, usage: 6, label: 'gk' });
    d.queue.writeTexture({ texture: t }, data, { bytesPerRow: n[0] * bpp, rowsPerImage: n[1] }, size);
    info.gpuMB += (size[0] * size[1] * size[2] * bpp) / 1048576;
    return { t, v: t.createView() };
  };
  const airAt = (p) => {
    const A = M.air,
      [nx, ny, nz] = A.n,
      n = nx * ny * nz;
    const c = [0, 1, 2].map((k) => Math.min(A.n[k] - 1, Math.max(0, Math.floor((p[k] - A.lo[k]) / A.cs[k])))),
      i = (c[2] * ny + c[1]) * nx + c[0];
    const r = (s) => [0, 1, 2].map((k) => h2f(D.air[(s * n + i) * 4 + k]));
    return { ind: r(1), dir: r(0).map((x) => x / (4 * Math.PI)), to: r(2) };
  };
  G.steam = { at: airAt, gain: o.steam };
  const rig = M.lights.map((l, k) => ({
    name: k === 0 ? 'key' : k === 1 ? 'rim' : 'fill',
    id: l.id,
    p: l.pos,
    r: Math.max(0.03, l.r),
    I: l.I,
    d: l.dir || [0, -1, 0],
    co: l.dir ? (l.cone ? Math.cos(l.cone) : 0) : -2,
    ci: l.dir ? (l.cone ? Math.cos(l.inner ?? l.cone / 2) : 1) : -1,
    reach: l.reach || 0,
    soft: 5,
    shadow: false,
  }));
  const over = [M.C[0], M.C[1] + 0.4, M.C[2]],
    here = airAt(over);
  G.noAO = true;
  const part = G.add('kitchen', {
    info,
    look: o,
    tune(x) {
      Object.assign(o, x);
      setU();
      eye = null;
      if (G.steam) G.steam.gain = o.steam;
      if (ub) G.d.queue.writeBuffer(ub, 0, U);
      return o;
    },
    bind(d) {
      T.length = 0;
      T.push(
        mk(d, M.inner.n, vis),
        mk(d, M.ind.n, D.i0),
        mk(d, M.ind.n, D.i1),
        mk(d, M.outer.n, ovis),
        mk(d, M.oind.n, D.oi, 'rgba8unorm', 6),
      );
      ub = mkBuf(d, U, 64);
    },
    kitchen(E, inf) {
      const kind = {
        food: E.has('fn altFood(') || !E.has('if (false) {'),
        fx: E.has('var fxN = n0;'),
        hard: E.has('var<private> hN0') || E.has('hN0 = n0;'),
        dense: E.has('fn dNoodle('),
        piece: E.has('fn dPieceMat('),
        debug: !!o.debug,
      };
      const R = G.parts.refl;
      kind.spec = o.hl !== undefined ? !!o.hl : !(R && !R.dead && R.kitchen);
      info.highlights = kind.spec;
      E.head(head(M, B, o) + fns(kind.spec));
      E.body('fs_gap', 'return 1.0;');
      E.opt(
        'let occ = mix(vec3f(1), vec3f(0.40,0.36,0.32), sat((1.0-gap)*u.k16.y*1.4)) * (1.0 + 0.3*u.k16.y);',
        'let occ = vec3f(1);',
      );
      E.opt(
        'let occ = mix(vec3f(1), vec3f(0.45, 0.38, 0.32), sat((1.0-gap)*fx_gap*1.4)) * (1.0 + 0.3*fx_gap);',
        'let occ = vec3f(1);',
      );
      E.opt('let cl = mix(vec3f(1), vec3f(0.62, 0.52, 0.44), i.c.g*fx_occ*1.5);', 'let cl = vec3f(1);');
      if (E.has('fn altPreFood(')) {
        const veg = kind.fx
          ? 'if (i.m == 3u) { k *= fx_cabbage; } if (i.m == 2u) { k *= fx_scallion; } if (i.m == 7u) { k *= fx_onionK; } if (i.m == 1u) { k *= fx_sproutK; }'
          : 'if (i.m == 3u) { k *= 0.55; }';
        E.rep('fn altPreFood(s0: S, i: VO) -> S {', 'fn gkPre0(s0: S, i: VO) -> S {');
        E.head(`
fn altPreFood(s0: S, i: VO) -> S { var s = gkPre0(s0, i); let a0 = s.alb;
  ${kind.fx ? 's.alb *= fxFine;' : ''}
  if (i.m == 0u) { s.alb = aSat(s.alb, g_sat2()); ${kind.fx ? 'if (i.l.z > 0.5) { s.alb *= fx_hueK; }' : ''} }
  else if (i.m == 4u) { s.alb = aSat(s.alb * g_meat() * g_meatCol(), g_meatSat()); }
  else if (i.m < 8u) { let pale = i.m == 1u || i.m == 7u; var k = select(g_veg(), g_pale(), pale);
    if (i.m == 6u) { k *= g_carrot(); } if (i.m == 5u) { k *= g_chili(); } ${veg}
    s.alb *= k; if (pale) { s.alb *= vec3f(1.0, 0.95, 0.8); } s.alb = aSat(s.alb, select(g_vegSat(), 1.2, pale)); }
  ${kind.piece ? 'if (dWt > 0.001 && i.m != 0u) { s.alb *= mix(vec3f(1), mix(vec3f(1), dTint, dPFeat), dWt); }' : ''}
  s.alb = min(s.alb, vec3f(0.9));
  s.trans *= clamp(s.alb / max(a0, vec3f(0.01)), vec3f(0), vec3f(3));
  ${kind.piece ? 'if (dWt > 0.001 && i.m != 0u) { s.trans *= mix(1.0, dThru, dWt); }' : ''}
  return s;
}
`);
        E.body(
          'aNode',
          `var A = ${E.has('fn wFetch(') ? 'wFetch(fa, fb, w);' : 'aFetch(fa); if (w > 0.001) { A = aMixF(A, aFetch(fb), w); }'}
  return ANode(vec4f(0, 1, 0, 0), vec4f(1), vec4f(0, 1, 0, 0), vec4f(0), vec4f(0, A.c.w, A.e.y, 1));`,
        );
        const kept = o.over === 0 ? 'return plain;' : keptDetail(E.code, kind);
        if (kept !== 'return plain;') {
          kind.over = true;
          info.over = (info.over || 0) + 1;
          E.head('var<private> gkGloss: vec3f; var<private> gkKeyL: vec3f; var<private> gkKeyV: f32 = 1.0;');
          E.opt('fn wMap() -> vec2f { return vec2f(1.0, 0.0); }', 'fn wMap() -> vec2f { return vec2f(gkKeyV, 0.0); }');
          E.opt('let key = mix(0.45, 1.0, 1.0);', 'let key = mix(0.45, 1.0, gkKeyV);');
        }
        E.body('altFood', kept);
      }
      E.body('ambient', 'return vec3f(0);');
      E.cut('var ao = sat(s.ao', 'let a = max(s.rough*s.rough, 0.003);', pre(kind));
      E.before('var col = vec3f(0); var spec = vec3f(0); var wspec = vec3f(0);', mat(kind));
      E.after('var col = vec3f(0); var spec = vec3f(0); var wspec = vec3f(0);', body(M, kind));
      E.rep(
        'let L = u.L[k]; let dv = L.p.xyz - i.w;',
        'let L = u.L[k]; if (L.x.z < 0.5) { continue; } let dv = L.p.xyz - i.w;',
      );
      E.cut('let mbao = ao / (1.0 - dif*(1.0-ao));', 'let r = reflect(-v, n);', '// gi-fire\n  ');
      if (kind.hard) E.opt('col = hPost(col);', '');
      if (o.debug)
        E.rep(
          /return vec4f\(col, 1\);\s*\}/,
          `if (gkU[1].x > 0.5) { let q = gkU[1].x; if (q < 1.5) { return vec4f(gkG.vis.xyz * 0.4, 1); } if (q < 2.5) { return vec4f(gkInd(gkG, gkDn) * 0.3, 1); } if (q < 3.5) { return vec4f(gkDif * 0.5, 1); } if (q < 4.5) { return vec4f(gkDbg * 1.15, 1); } if (q < 5.5) { return vec4f(vec3f(gkG.open) * 0.4, 1); } if (q < 6.5) { return vec4f(gkDbgS * 1.15, 1); } if (q < 7.5) { return vec4f(spec * 1.15, 1); } if (q < 8.5) { return vec4f(gkCoat * 0.3, ca2, 0, 1); } return vec4f(gkDbg / max(gkDif, vec3f(0.02)) * 0.3, 1); }
  return vec4f(col, 1);\n}`,
        );
    },
    any(E, inf) {
      if (o.noSteam || !E.has('fn lampE(')) return;
      if (steam.splice(E, inf, M, o, tab)) info.steam++;
    },
    frame(e, t, cam) {
      const p = cam && cam.position;
      if (!p || o.noSteam) return;
      const far = !eye || Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > 0.03;
      if (eye && t !== lastT && Math.abs(t - lastT) >= 0.03) {
        eye = [...p];
        lastT = t;
        return;
      }
      if (!far) return;
      const F = G.kitchenCtx && G.kitchenCtx.fgpu;
      if (F && F.setLook && F.look && !F.look.dbg) F.setLook({});
      eye = [...p];
      lastT = t;
    },
    async init(host) {
      const X = G.kitchenCtx,
        K = X && X.K;
      if (!K) return;
      const r0 = K.rig;
      K.rig = (t, L, x) => {
        const R = (r0 && r0(t, L, x)) || L;
        return [...rig, ...R.filter((l) => l && l.fire)];
      };
      const s0 = K.smokeLight,
        key = { pos: M.lights[0].pos, I: M.lights[0].I };
      K.smokeLight = (t, q) => {
        const r = (s0 && s0(t, q)) || {};
        return { ...r, ambient: o.live ? [o.steam, o.g, o.gb] : here.ind.map((v) => v * Math.PI), key };
      };
    },
    dispose() {
      for (const t of T) t.t.destroy();
      if (ub) ub.destroy();
      G.noAO = false;
      G.steam = null;
    },
  });
  info.prepMs = Math.round(performance.now() - t0);
  return part;
}
