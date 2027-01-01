//
import { PAL, bounds } from './kit.js';
import { detailTexture, detailWGSL, prepareDetail } from './detail.js';
import { mkBuf } from './gpu.js';
const f = (v) => (+v).toFixed(4),
  v3 = (c) => `vec3f(${c.map(f).join(',')})`;
export function rockSets(sets) {
  const use = sets.filter(
      (S) => S.shade !== false && (S.shade === true || !/^p4/.test(S.owner || '') || S.owner === 'p4west'),
    ),
    rock = use.filter((S) => S.shade === true || S.role === 'close' || S.role === 'wall');
  return rock.length ? rock : use;
}
export function meanAlbedo(sets) {
  const s = [0, 0, 0];
  let n = 0;
  for (const S of rockSets(sets))
    for (const P of S.pieces || []) {
      if (P.rimOf || P.shade === false) continue;
      const at = P.uv && P.atlas?.col ? P.atlas : null,
        A = at ? at.col : P.col;
      if (!A) continue;
      const nv = P.pos.length / 3,
        st = Math.max(1, (nv / 3000) | 0),
        g = P.gain || 1;
      for (let v = 0; v < nv; v += st) {
        const i = at
          ? (Math.min(at.h - 1, Math.max(0, (P.uv[v * 2 + 1] * at.h) | 0)) * at.w +
              Math.min(at.w - 1, Math.max(0, (P.uv[v * 2] * at.w) | 0))) *
            4
          : v * 4;
        if (A[i] + A[i + 1] + A[i + 2] < 30) continue;
        for (let c = 0; c < 3; c++) s[c] += (A[i + c] / 255) ** 2 * g;
        n++;
      }
    }
  return n ? s.map((v) => v / n) : PAL.body.slice();
}
export async function rockShade(ctx, sets, H) {
  const d = ctx.device;
  await prepareDetail();
  const T = detailTexture(d);
  const mean = meanAlbedo(sets),
    k = ctx.param('flintshadegain', 0.92),
    reach = ctx.param('flintshadereach', 120),
    sh = ctx.param('flintshadeshadow', 1);
  const LK = { fine: 1, rake: 1.3, gain: 1.15, grey: 0.3 },
    rich = ctx.param('flintlook', 1) > 0;
  for (const q in LK) LK[q] = +ctx.param('flint.land.' + q, LK[q]);
  let last = [sets, H];
  const host = H?.host,
    sm = host?.sm?.[1] || host?.sm?.[0],
    layer = host?.sm?.[1] ? 1 : 0;
  const fill = (sets, H) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      U = new Float32Array(48),
      M = H?.host?.smLand || H?.host?.sm?.[layer] || sm;
    for (const S of rockSets(sets))
      for (const P of S.pieces || []) {
        const b = P.box || bounds(P.pos);
        for (let c = 0; c < 3; c++) {
          lo[c] = Math.min(lo[c], b.lo[c]);
          hi[c] = Math.max(hi[c], b.hi[c]);
        }
      }
    if (lo[0] > hi[0]) {
      lo.fill(0);
      hi.fill(0);
    }
    if (sm) {
      U.set(M.m, 0);
      U.set([M.ts, M.range, 1 / M.N, M.off ? 0 : sh], 16);
    }
    out.mean = meanAlbedo(sets);
    U.set([...out.mean.map((v) => v * k), reach], 20);
    U.set([...lo, 0], 24);
    U.set([...hi, 0], 28);
    U.set([LK.fine, LK.rake, LK.gain, LK.grey, ...(H?.host?.farKey || [0.4, 0.6, -0.7]), 0], 32);
    last = [sets, H];
    const cl = [1e5, 1e5, 1e5],
      ch = [-1e5, -1e5, -1e5];
    for (const S of sets)
      if (S.role === 'close')
        for (const P of S.pieces || []) {
          const b = P.box || bounds(P.pos);
          for (let c = 0; c < 3; c++) {
            cl[c] = Math.min(cl[c], b.lo[c]);
            ch[c] = Math.max(ch[c], b.hi[c]);
          }
        }
    if (cl[0] > ch[0]) {
      cl.fill(1e5);
      ch.fill(1e5);
    }
    U.set([...cl, 0, ...ch, 0], 40);
    return U;
  };
  const out = { mean };
  const ub = mkBuf(d, fill(sets, H), 64 | 8);
  if (rich)
    for (const q in LK)
      ctx.watch?.('flint.land.' + q, LK[q], (v) => {
        LK[q] = +v;
        d.queue.writeBuffer(ub, 0, fill(...last));
      });
  const bindings = [
    {
      binding: 30,
      layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      resource: T.view,
    },
    { binding: 31, layout: { visibility: 2, sampler: {} }, resource: T.smp },
    { binding: 32, layout: { visibility: 2, buffer: {} }, resource: { buffer: ub } },
  ];
  if (sm)
    bindings.push(
      {
        binding: 33,
        layout: { visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
        resource: host.smView,
      },
      { binding: 34, layout: { visibility: 2, sampler: { type: 'comparison' } }, resource: host.cmp },
    );
  const wgsl =
    detailWGSL(30, 31) +
    /*wgsl*/ `
struct FsU { m: mat4x4f, si: vec4f, mean: vec4f, lo: vec4f, hi: vec4f, lk: vec4f, key: vec4f, cl: vec4f, ch: vec4f };
@group(1) @binding(32) var<uniform> fsu: FsU;
${
  sm
    ? `@group(1) @binding(33) var fsSM: texture_depth_2d_array;
@group(1) @binding(34) var fsCmp: sampler_comparison;
fn fsShadow(p: vec3f, n: vec3f) -> f32 {
  let c4 = fsu.m * vec4f(p + n * 0.4, 1.0);
  if (max(abs(c4.x), abs(c4.y)) > 0.99 || fsu.si.w < 0.5) { return 1.0; }
  let c = vec2f(c4.x * 0.5 + 0.5, 0.5 - c4.y * 0.5); let z = c4.z - 0.5 / fsu.si.y; let r = max(fsu.si.z * 1.5, 0.15 * fsu.si.z / fsu.si.x);
  return 0.25 * (textureSampleCompareLevel(fsSM, fsCmp, c + vec2f(r, r * 0.4), ${layer}, z) + textureSampleCompareLevel(fsSM, fsCmp, c - vec2f(r, r * 0.4), ${layer}, z)
    + textureSampleCompareLevel(fsSM, fsCmp, c + vec2f(-r * 0.4, r), ${layer}, z) + textureSampleCompareLevel(fsSM, fsCmp, c + vec2f(r * 0.4, -r), ${layer}, z));
}`
    : 'fn fsShadow(p: vec3f, n: vec3f) -> f32 { return 1.0; }'
}
fn fsNear(p: vec3f) -> f32 {
  let o = max(max(fsu.lo.xyz - p, p - fsu.hi.xyz), vec3f(0.0));
  return 1.0 - smoothstep(fsu.mean.w * 0.35, fsu.mean.w, length(o));
}
${
  rich
    ? `struct FsFar { g: vec3f, tone: f32, cav: f32, k: f32 };
fn fsFar(p: vec3f, dx: vec3f, dy: vec3f, n: vec3f, w: f32, alb: vec3f) -> FsFar {
  var o = FsFar(vec3f(0.0), 1.0, 1.0, 0.0);
  let foot = sqrt(max(length(dx) * length(dy), 1e-8));
  let green = smoothstep(0.05, 0.25, (alb.g - alb.r) / max(alb.g, 1e-3));
  let e = frame.camPos.xyz; let away = smoothstep(50.0, 70.0, length(max(max(fsu.cl.xyz - e, e - fsu.ch.xyz), vec3f(0.0))));
  let k = away * smoothstep(30.0, 60.0, length(e - p)) * (1.0 - smoothstep(0.15, 0.4, foot)) * (1.0 - smoothstep(0.55, 0.8, n.y)) * saturate(w * 1.5) * (1.0 - green) * fsNear(p);
  if (k <= 0.0) { return o; }
  o.k = k;
  let U = vec3f(0.866, 0.0, -0.5); let W = vec3f(0.5, 0.0, 0.866);
  var w2 = pow(abs(vec2f(dot(n, U), dot(n, W))), vec2f(6.0)); w2 /= w2.x + w2.y + 1e-5;
  let kf = k * fsu.lk.x; var g3 = vec3f(0.0); var tn = 0.0; var cv = 0.0;
  for (var i = 0; i < 2; i++) {
    let wi = select(w2.y, w2.x, i == 1); if (wi < 0.03) { continue; }
    let T = select(U, W, i == 1); let uv = vec2f(dot(p, T), p.y) + f32(i) * 7.3; let ua = vec2f(dot(dx, T), dx.y); let ub = vec2f(dot(dy, T), dy.y);
    let s1 = 0.012; let s2 = 0.04;
    let A = fdT(uv * s1, 0, ua * s1, ub * s1); let C = fdT(uv * s2 + 0.53, 0, ua * s2, ub * s2);
    let g = ((A.xy - 0.5) * 3.6 + (C.xy - 0.5) * 0.8) * (kf * wi);
    g3 += T * g.x + vec3f(0.0, g.y, 0.0);
    tn += ((A.z * 2.0 - 1.0) * 0.8 + (C.z * 2.0 - 1.0) * 0.2) * kf * wi;
    cv += ((A.w / 0.75 - 1.0) + (C.w / 0.75 - 1.0) * 0.25) * kf * wi;
  }
  o.g = g3 - n * dot(g3, n); o.tone = max(1.0 + tn, 0.3); o.cav = clamp(1.0 + cv, 0.3, 1.2);
  return o;
}
fn fsAmb(a: vec3f, N: vec3f, N0: vec3f, sun: f32, w: f32) -> vec3f {
  let k = w * (1.0 - saturate(sun * 2.0));
  if (k <= 0.0) { return a; }
  let K = normalize(fsu.key.xyz - N0 * 0.4 * dot(fsu.key.xyz, N0));
  let r = (dot(N - N0, K) * 2.5 + (dot(N0, fsu.key.xyz) - 0.3) * 0.8) * fsu.lk.y;
  let l = dot(a, vec3f(0.2126, 0.7152, 0.0722));
  return mix(a, mix(a, vec3f(l), saturate(fsu.lk.w)) * fsu.lk.z * exp2(clamp(r / (1.0 + abs(r) * 0.6), -1.2, 0.8)), k);
}`
    : ''
}
fn fsShade(I: DgRockIn, keep: vec3f) -> DgRockOut {
  let p = I.p; let n = I.n; let L = frame.sunDir.xyz;
  let foot = clamp(sqrt(max(length(I.dx) * length(I.dy), 1e-8)), 1e-3, 60.0);
  var sel = normalize(mix(I.nb, n, 0.3));
  if (dot(sel, n) < 0.7) { sel = n; }
  let an = round(atan2(sel.z, sel.x) / 0.7853982) * 0.7853982;
  let el = select(0.35, 1.5707963, sel.y > 0.82);
  let dn = vec3f(cos(an) * cos(el), sin(el), sin(an) * cos(el));
  let T = vec3f(sin(an), 0.0, -cos(an)); let B = cross(dn, T);
  let up = step(0.8, dn.y);
  let uv = vec2f(dot(p, T), dot(p, B)) + vec2f(an * 31.7, el * 17.3);
  let ua = vec2f(dot(I.dx, T), dot(I.dx, B)) * 0.75; let ub = vec2f(dot(I.dy, T), dot(I.dy, B)) * 0.75;
  let cav = I.cav;
  let Ls = vec3f(dot(L, T), dot(L, B), dot(L, n));
  var col = fsu.mean.rgb * (1.0 - 0.3 * saturate(cav)) * (1.0 + 0.15 * saturate(-cav));
  var g = keep; var ao = 1.0; var vis = 1.0; var rough = 0.9;
  let ext = vec3f(0.4 + 0.4 * abs(cav), 0.6, 0.5);
  let aux = vec4f(0.15, saturate(cav) * 0.5, 0.25, 0.0);
  let knear = 1.0 - smoothstep(0.07, 0.14, foot);
  let D = fdPlane(uv + 13.0, ua, ub, foot, 7.0, col, aux, ext, up, 1.0 - 0.45 * knear, Ls, 1.1);
  col = D.alb; g += T * D.g.x + B * D.g.y; ao *= D.cav; vis *= D.vis;
  if (knear > 0.0) {
    let E = fdPlane(uv, ua, ub, foot, 1.0, col, aux, ext, up, knear, Ls, 0.9);
    col = E.alb; g += T * E.g.x + B * E.g.y; ao *= E.cav; vis = min(vis, E.vis); rough += E.rough;
  }
  let moss = smoothstep(0.35, 0.7, cav * 0.5 + (n.y - 0.55) * 1.5 + (1.0 - ao)) * (1.0 - smoothstep(300.0, 500.0, p.y)) * 0.6;
  col = mix(col, ${v3(PAL.moss)}, moss);
  if (dot(n, L) > -0.1) { vis *= fsShadow(p, n); }
  g -= n * dot(g, n);
  return DgRockOut(max(col, vec3f(0.0)), normalize(n - g), rough, clamp(ao, 0.2, 1.2), vis);
}
`;
  return Object.assign(out, {
    update(sets, H) {
      d.queue.writeBuffer(ub, 0, fill(sets, H));
    },
    wgsl: wgsl + 'fn rockShade(I: DgRockIn) -> DgRockOut { return fsShade(I, vec3f(0.0)); }\n',
    bindings,
    inject(code) {
      const end = 'alb += rc * rock; g += rg * rock; ao += rao * rock; vis += rvis * rock;';
      if (!code.includes(end) || !code.includes('struct DgRockIn')) return null;
      const am = /let amb = ([^;]*trainOcc\(p, N0\));/,
        ow = 'let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);';
      if (rich && am.test(code) && code.includes(ow) && code.includes('var rockW'))
        code = code
          .replace(
            ow,
            `let FSK = fsFar(p, dx, dy, N0, max(rockW, M.a.x), alb);
    alb *= FSK.tone; N = normalize(N - FSK.g); ao *= FSK.cav;
  ` + ow,
          )
          .replace(am, 'let amb = fsAmb($1, N, N0, sun, FSK.k);');
      return (
        code.replace(
          end,
          `{ let fsk = fsNear(p);
      if (fsk > 0.0) {
        let F = fsShade(DgRockIn(p, N0, Nb, V, dx, dy, fw, base, rock, cav, occ, above, 0.0), (G - N0 * dot(G, N0)) * 0.6);
        rc = mix(rc, F.albedo, fsk); rg = mix(rg, N0 - F.n, fsk); rao = mix(rao, F.ao * (1.0 - 0.3 * saturate(-rel * 0.9)), fsk); rvis = mix(rvis, F.vis * (1.0 - 0.6 * csh), fsk);
      } }
    ` + end,
        ) +
        '\n' +
        wgsl
      );
    },
  });
}
