//
//
import { octEnc } from './mesh.js';

const CRAG = 9,
  NW = 6,
  UVR = 2048,
  UV0 = 400;
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mk = (d, data, usage) => {
  const b = d.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};
const find = (E) =>
  E.drawables.find((d) => d.label === 'ledge' && typeof d.code === 'string' && d.code.includes('struct LgVO'));

//
export async function gorgeOf(ctx) {
  const E = ctx.engine,
    T = ctx.terrain;
  if (!T) return null;
  for (let i = 0; i < 1200; i++) {
    const G = T.ledge,
      d = G?.mesh?.vb && find(E);
    if (d) return { G, d };
    if (E.parts?.some((p) => p.name === 'terrain') || globalThis.__gg?.err || !(+ctx.param('ledge', 1) > 0) || !T.grids)
      break;
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

//
export function keepClear(ctx, near) {
  const falls = (ctx.terrain?.falls || [])
    .filter((f) => f?.lip && f.foot)
    .map((f) => {
      const big = (f.drop || f.lip[1] - f.foot[1]) > 15,
        r = near ?? (big ? 15 : 6);
      return [
        f.lip[0],
        f.lip[1],
        f.halfWidth || 10,
        Math.min(f.lip[2], f.foot[2]),
        Math.max(f.lip[2], f.foot[2]),
        (f.poolRadius || 10) * 0.5,
        r,
        r + 8,
      ];
    });
  //
  const S = ctx.terrain?.ledge?.site,
    hold = S?.Hold && S.k && S.inside ? (x, z) => (S.inside(x, z) ? S.Hold[S.k(x, z)] : 0) : () => 0;
  return (x, y, z) => {
    let w = 1;
    for (let i = 0; i < falls.length; i++) {
      const f = falls[i],
        far = f[7];
      const dx = Math.max(0, Math.abs(x - f[0]) - f[2]);
      if (dx >= far) continue;
      const dz = Math.max(0, f[3] - z, z - f[4] - f[5]);
      if (dz >= far) continue;
      const dy = Math.max(0, y - f[1]);
      if (dy >= far) continue;
      w = Math.min(w, ss(f[6], far, Math.hypot(dx, dy, dz)));
    }
    if (w > 0)
      w = Math.min(
        w,
        1 - ss(0.1, 0.6, Math.max(hold(x, z), hold(x + 3, z), hold(x - 3, z), hold(x, z + 3), hold(x, z - 3))),
      );
    return w;
  };
}

export async function gorgeBatches(ctx, { G, d: dr }) {
  const dev = ctx.device,
    M = G.mesh,
    F = new Float32Array(M.vb),
    S = new Int8Array(M.vb),
    U = new Uint8Array(M.vb),
    W = new Uint32Array(M.vb),
    I = M.ib;
  const chOf = (v) => Math.round((S[v * 32 + 19] / 12.7) * 1.27) - 1;
  let sheet = null;
  try {
    const m = await import('../../parts/terrain/chasm-land-map.js');
    if (m.decodeSheet && dr.code.includes('var fgA')) {
      const b = await ctx.loadAsset(m.SHEET_FILE, true);
      if (b) sheet = m.decodeSheet(m.unwrapDiet ? await m.unwrapDiet(b) : b);
    }
  } catch (e) {
    console.warn('lod: gorge sheet', e);
  }
  const att = (A, u, v) => {
    const i = Math.max(0, Math.min(sheet.w2 - 1, Math.floor(u / sheet.px / 2))),
      j = Math.max(0, Math.min(sheet.h2 - 1, Math.floor(v / sheet.px / 2)));
    return A[j * sheet.w2 + i];
  };
  const clear = keepClear(ctx);
  const grow = (ctx.terrain.p4gorge?.grow || []).concat(ctx.terrain.p4gorge?.ledges || []);
  //
  const GB = 8,
    buckets = new Map();
  for (const g of grow) {
    const q = g[3] + 3;
    for (let k = Math.floor((g[0] - q) / GB); k <= Math.floor((g[0] + q) / GB); k++) {
      let L = buckets.get(k);
      if (!L) buckets.set(k, (L = []));
      L.push(g);
    }
  }
  const nogrow = [];
  let nc = 0;
  for (let t = 0; t < I.length; t += 3) if (chOf(I[t]) === CRAG) nc += 3;
  const groups = [new Uint32Array(nc), new Uint32Array(I.length - nc)];
  for (let t = 0, a = 0, b = 0; t < I.length; t += 3) {
    if (chOf(I[t]) === CRAG) {
      const o = groups[0];
      o[a++] = I[t];
      o[a++] = I[t + 1];
      o[a++] = I[t + 2];
    } else {
      const o = groups[1];
      o[b++] = I[t];
      o[b++] = I[t + 1];
      o[b++] = I[t + 2];
    }
  }
  const out = [];
  groups.forEach((idx, gi) => {
    if (!idx.length) return;
    const map = new Int32Array(F.length / 8).fill(-1),
      src = new Uint32Array(Math.min(F.length / 8, idx.length));
    const J = new Uint32Array(idx.length);
    let n = 0;
    for (let i = 0; i < idx.length; i++) {
      const v = idx[i];
      if (map[v] < 0) {
        map[v] = n;
        src[n++] = v;
      }
      J[i] = map[v];
    }
    const buf = new ArrayBuffer(n * 28),
      xb = new ArrayBuffer(n * 12),
      raw = new ArrayBuffer(n * 32);
    const f7 = new Float32Array(buf),
      u7 = new Uint32Array(buf),
      b7 = new Uint8Array(buf),
      s7 = new Int8Array(buf),
      fx = new Float32Array(xb),
      bx = new Uint8Array(xb);
    const rw = new Uint32Array(raw),
      lb = new Uint32Array(n * 4),
      nb = new Uint32Array(n * 2);
    const dir = new Float32Array(n * 2),
      pos = new Float32Array(n * 3),
      nrm = new Float32Array(n * 3),
      uv = new Float32Array(n * 2),
      lit = new Uint8Array(n * 4),
      aux = new Uint8Array(n * 4),
      room = new Float32Array(n);
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < n; i++) {
      const v = src[i],
        o = v * 32,
        ch = chOf(v),
        wall = ch === CRAG || (ch >= 0 && ch < NW);
      for (let k = 0; k < 8; k++) rw[i * 8 + k] = W[v * 8 + k];
      for (let k = 0; k < 4; k++) lb[i * 4 + k] = W[v * 8 + 3 + k];
      nb[i * 2] = W[v * 8 + 7];
      {
        const x = F[v * 8],
          y = F[v * 8 + 1],
          z = F[v * 8 + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      for (let k = 0; k < 3; k++) {
        f7[i * 7 + k] = pos[i * 3 + k] = F[v * 8 + k];
        nrm[i * 3 + k] = S[o + 12 + k] / 127;
        s7[i * 28 + 24 + k] = S[o + 16 + k];
      }
      dir[i * 2] = S[o + 16] / 127;
      dir[i * 2 + 1] = S[o + 18] / 127;
      u7[i * 7 + 3] = octEnc(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
      const u = ((U[o + 28] * 256 + U[o + 29]) / 65535) * UVR - UV0,
        w = ((U[o + 30] * 256 + U[o + 31]) / 65535) * UVR - UV0;
      fx[i * 3 + 1] = uv[i * 2] = u;
      fx[i * 3 + 2] = uv[i * 2 + 1] = w;
      let ao = U[o + 20],
        sun = wall ? 255 : U[o + 22],
        tone = 128,
        moss = wall ? 0 : U[o + 26],
        soil = wall ? 0 : U[o + 27];
      if (ch === CRAG && sheet) {
        ao = att(sheet.ao, u, w);
        sun = att(sheet.streak, u, w);
        tone = att(sheet.tone, u, w);
        moss = att(sheet.moss, u, w);
        soil = att(sheet.dmg, u, w);
      }
      const wet = wall ? Math.max(0, S[o + 15]) * 2 : U[o + 31];
      const i4 = i * 4,
        i28 = i * 28,
        i12 = i * 12,
        grey = 90 + tone * 0.25;
      lit[i4] = b7[i28 + 20] = U[o + 21];
      lit[i4 + 1] = b7[i28 + 21] = ao;
      lit[i4 + 2] = b7[i28 + 22] = sun;
      lit[i4 + 3] = b7[i28 + 23] = wet;
      aux[i4 + 1] = bx[i12 + 1] = wall ? U[o + 23] : U[o + 25];
      aux[i4 + 2] = bx[i12 + 2] = soil;
      aux[i4 + 3] = bx[i12 + 3] = moss;
      b7[i28 + 16] = b7[i28 + 17] = b7[i28 + 18] = grey;
      b7[i28 + 19] = 230;
      if (wall) {
        const x = pos[i * 3],
          y = pos[i * 3 + 1],
          z = pos[i * 3 + 2];
        let r = clear(x, y, z) * (1 - ss(90, 200, wet));
        if (r > 0)
          for (const g of buckets.get(Math.floor(x / GB)) || nogrow) {
            const dx = x - g[0],
              dy = y - g[1],
              dz = z - g[2],
              q = g[3] + 3;
            if (Math.abs(dx) < q && Math.abs(dy) < q && Math.abs(dz) < q)
              r = Math.min(r, ss(g[3] * 0.7, q, Math.hypot(dx, dy, dz)));
          }
        room[i] = r;
      }
    }
    const lo = [x0, y0, z0],
      hi = [x1, y1, z1],
      box = { lo, hi },
      name = gi ? 'walls' : 'crag';
    const P = {
      name,
      pos,
      nrm,
      idx: J,
      uv,
      dir,
      lit,
      aux,
      room,
      box,
      gorge: true,
      near: gi ? null : keepClear(ctx, 5),
      sheet: gi ? null : sheet,
      joints: G.joints,
    };
    out.push({
      gorge: { G, dr, raw: mk(dev, new Uint8Array(raw), 32) },
      s: { owner: 'gorge', role: 'wall' },
      P,
      list: [P],
      plist: [P],
      nv: n,
      count: J.length,
      box,
      mask: 0xfe,
      cull: 'back',
      T: {},
      M: { buf, xb, idx: J },
      chunks: [{ first: 0, count: J.length, lo, hi, mask: 0xfe }],
      vb: mk(dev, new Uint8Array(buf), 32 | 128),
      xb: mk(dev, new Uint8Array(xb), 128),
      lb: mk(dev, lb, 128),
      nb: mk(dev, nb, 128),
      ib: mk(dev, J, 16),
    });
  });
  return out;
}

//
export function farView(G, dr, v) {
  if (!G.mesh.ib2) return false;
  let far = false;
  const n = G.mesh.ib.length;
  const rec = {
    setVertexBuffer() {},
    setIndexBuffer() {},
    setBindGroup() {},
    setPipeline() {},
    drawIndexed(c, m, f) {
      if (f >= n) far = true;
    },
  };
  try {
    (dr.lodDraw || dr.draw).call(dr, rec, { ...v, planes: null });
  } catch (e) {
    return G.camDist(v.camPos) > G.look.far * 1.6;
  }
  return far;
}

//
export const MAP_API = /*wgsl*/ `
@group(2) @binding(0) var<uniform> lodP: array<vec4f, 4>;
@group(2) @binding(1) var lodS: sampler;
@group(2) @binding(2) var lodT0: texture_2d_array<f32>;
@group(2) @binding(3) var lodT1: texture_2d_array<f32>;
struct LodMap { tilt: vec3f, cav: f32, sun: f32, tone: f32, form: f32, hush: f32 };
`;
export function patchGorge(code, o = {}) {
  let s = code,
    ok = true;
  const rep = (a, b, need = true) => {
    const r = s.replace(a, b);
    if (r === s && need) ok = false;
    s = r;
  };
  const f = (v) => (+v).toFixed(3);
  const amb = f(o.amb ?? 1),
    calm = f(o.calm ?? 0.6),
    key = f(o.key ?? 0.8),
    cs = f(o.cs ?? 0.35),
    lift = f(o.lift ?? 0.6);
  s =
    /*wgsl*/ `
var<private> LD_T: vec3f; var<private> LD_C: f32; var<private> LD_V: f32; var<private> LD_O: f32; var<private> LD_F: f32; var<private> LD_K: f32; var<private> LD_H: f32;
fn ldN(n: vec3f, g: vec3f) -> vec3f { if (LD_F <= 0.0) { return normalize(n + LD_T); } return normalize(mix(n, g, LD_F * ${calm} * 0.6) + LD_T); }
fn ldKey(g: vec3f, L: vec3f) -> f32 { let k = normalize(vec3f(L.x, 0.0, L.z) * 0.8 + vec3f(0.0, 1.0, 0.0)); return exp2(clamp(dot(normalize(g + LD_T) - g, k) * ${key} * 1.6, -1.2, 0.8)); }
fn ldVis(v: f32) -> f32 { return v * LD_V * mix(1.0, min(LD_C, 1.0), ${cs}); }
` +
    (o.map ? MAP_API + o.map : '') +
    s;
  rep(/(struct LgVI \{[^}]*?)\s*\}/, '$1, @location(9) lx: vec4f, @location(10) ly: vec4f, @location(11) lz: vec4f }');
  rep(/(struct LgVO \{[^}]*?)\s*\}/, '$1, @location(9) lx: vec4f, @location(10) ly: vec4f }');
  rep('return LgVO(frame.viewProj * vec4f(v.p, 1.0),', 'return LgVO(frame.viewProj * vec4f(v.p + v.lx.xyz, 1.0),');
  rep(/(return LgVO\([^;]*?)\);/, '$1, vec4f(v.ly.xyz * 2.0, v.lx.w), vec4f(v.lz.x, v.lz.y * 2.0, v.lz.z, 0.0));');
  rep(
    /(@fragment fn fs\(i: LgVO\) -> GOut \{)/,
    `$1
  LD_T = i.lx.xyz; LD_C = clamp(1.0 + (i.lx.w - 1.0) * ${amb}, 0.08, 1.9); LD_V = i.ly.x; LD_O = i.ly.y; LD_F = saturate(i.ly.z); LD_K = ldKey(normalize(i.n.xyz), frame.sunDir.xyz);`,
  );
  if (o.map)
    rep(
      'let ma = lgMapA(p.xz);',
      `if (i.ch == ${CRAG} && i.ly.z > 0.0) { let lw = i.ly.z; let lm = lodMap(i.uv, gx, gy, normalize(vec3f(bn.x, 0.0, bn.z) + vec3f(1e-5, 0.0, 0.0)));
    LD_T = lm.tilt * lw; LD_C = clamp(1.0 + (lm.cav - 1.0) * ${amb} * lw, 0.08, 1.9); LD_V = mix(1.0, lm.sun, lw); LD_O = mix(1.0, lm.tone, lw); LD_F = saturate(lm.form * lw * ${f(o.form ?? 1)}); LD_H = saturate(lm.hush * lw); } else { LD_F = 0.0; }
  let ma = lgMapA(p.xz);`,
    );
  //
  const fa = /var fgA:/.test(code) ? 'fgA' : 'clA',
    fb = /var fgB:/.test(code) ? 'fgB' : 'clB';
  const i0 = s.indexOf('fn fgShade(');
  if (i0 >= 0) {
    const head = s.slice(0, i0);
    s = s.slice(i0);
    rep(
      'let occ = a.z; let tone = (a.w - 0.5) * 2.0;',
      `let lq = LD_F * ${calm};
  var occ = a.z; var tone = (a.w - 0.5) * 2.0; var lsl = sl;
  if (lq > 0.0) { let ab = textureSampleLevel(${fa}, clS, q, ${f(o.mip ?? 4)}); lsl = mix(sl, clDec(ab.xy) * 1.15, lq); occ = mix(occ, max(ab.z, 0.62), lq * 0.8); tone = mix(tone, (ab.w - 0.5) * 2.0, lq * 0.3); }
  if (LD_H > 0.0) { let ah = textureSampleLevel(${fa}, clS, q, ${f(o.hmip ?? 3.5)}); lsl = mix(lsl, clDec(ah.xy), LD_H); occ = mix(occ, ah.z, LD_H); tone = mix(tone, (ah.w - 0.5) * 2.0, LD_H * 0.7); }`,
      false,
    );
    rep('var n0 = normalize(cn - (T * sl.x + B * sl.y)', 'var n0 = normalize(cn - (T * lsl.x + B * lsl.y)', false);
    rep('let vis0 = mix(', 'var vis0 = mix(', false);
    rep(
      'n0 = normalize(mix(n0, gn, edgeOn * 0.8));',
      `n0 = normalize(mix(n0, gn, edgeOn * 0.8));
  if (lq > 0.0) { vis0 = mix(vis0, max(vis0, textureSampleLevel(${fb}, clS, q, 3.0).x), lq * 0.8); }
  if (LD_H > 0.0) { vis0 = mix(vis0, mix(1.0, saturate(textureSampleLevel(${fb}, clS, q, 4.0).x * 1.03), 0.85), LD_H * 0.8); }
  n0 = normalize(n0 + LD_T); LD_K = ldKey(gn, Lk);`,
      false,
    );
    s = head + s;
  }
  //
  const j0 = s.indexOf('fn fgShade('),
    pre = j0 >= 0 ? s.slice(0, j0) : '';
  if (j0 >= 0) s = s.slice(j0);
  rep(/(var g2 = R\.g[^;]*;)/, `$1 g2 *= (1.0 + LD_F * ${calm} * 0.3) * (1.0 - 0.4 * LD_H);`, false);
  rep(/(var tv = [^;]*R\.a\.z[^;]*;)/, `$1 tv *= (1.0 + LD_F * ${calm} * 0.2) * (1.0 - 0.6 * LD_H);`, false);
  rep('var cav = R.a.w;', 'var cav = mix(R.a.w, 0.75, 0.7 * LD_H);', false);
  rep(/(let vis = vis0 \*[^;]*\(1\.0 - )(0\.45 \*[^;]*)\);/, '$1(1.0 - 0.8 * LD_H) * $2);', false);
  rep(
    /return fgLight\((.*?), p, nn, cn, Lk, (.*), i\.sky, (vis[^;]*)\);/,
    o.post
      ? `return fgLight($1, p, nn, cn, Lk, ($2) * LD_C * LD_K, i.sky, ldVis($3)) * mix(1.0, LD_O, ${f(o.post)});`
      : 'return fgLight(($1) * LD_O, p, nn, cn, Lk, ($2) * LD_C * LD_K, i.sky, ldVis($3));',
    false,
  );
  s = pre + s;
  //
  rep(/(let n0 = )(normalize\(mix\(gn - g \* 0\.8, nr, [^;]*\));/, '$1ldN($2, gn);', false);
  rep('let S = clShade(', 'var S = clShade(');
  if (o.post && /return makeOut\(clLight\((.*)\), p, p\);/.test(s))
    rep(
      /return makeOut\(clLight\((.*)\), p, p\);/,
      `S.ao *= LD_C * LD_K; S.vis = ldVis(S.vis);\n    return makeOut(clLight($1) * mix(1.0, LD_O, ${f(o.post)}), p, p);`,
    );
  else
    rep(
      'return makeOut(clLight(',
      'S.alb *= LD_O; S.ao *= LD_C * LD_K; S.vis = ldVis(S.vis);\n    return makeOut(clLight(',
    );
  rep(
    'var S = lgShade(I);',
    'var S = lgShade(I); S.n = ldN(S.n, n); S.alb *= LD_O; S.ao *= LD_C * LD_K; S.vis *= LD_V;',
    false,
  );
  return ok ? s : null;
}
