//
//
import { MASS_WGSL, massUpload } from '../../core/x/leaf/mass.js';
import { filmViews } from './trees/grove/seen.js';

const once = (s, a) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0;
};
const swap = (s, list) => {
  for (const [a, b] of list) {
    if (!a || !once(s, a)) return null;
    s = s.replace(a, () => b);
  }
  return s;
};
const find = (s, re) => re.exec(s)?.[0];

function grove(code) {
  const out = 'return GOut(vec4f(finite3(col), 1.0), i.mv.xy);';
  return swap(code, [
    ['@location(12) cpv: vec4f,', '@location(12) cpv: vec4f,\n  @location(14) @interpolate(flat) xm: vec4f,'],
    ['  return O;\n}\nfn tlod', '  O.xm = xmTree(T.p.xyz, H, max(openS * 0.8, meanS));\n  return O;\n}\nfn tlod'],
    [
      out,
      `if (kind < 1.5) { col = mix(xmApply(col, i.xm, larch, saturate(0.55 * lit + 0.45 * i.d.w), relief), col, saturate(wk)); }\n  ${out}`,
    ],
  ]);
}
function close(code) {
  const A = find(code, /@location\(7\) @interpolate\(flat\) xf: vec2f/);
  const V = 'O.m = vec4f(mix(mn.x, mn.y, blend), mn.z, X.y, big);';
  const out = find(code, /col = mix\(col, wc, wood \* [^;]*;/);
  if (!code.includes('sh1') || !code.includes('sh2')) return null;
  return swap(code, [
    [A, `${A}, @location(9) @interpolate(flat) xm: vec4f`],
    [
      V,
      `${V}\n  O.xm = xmTree(T.p.xyz, H, max(terrainSunVis(T.p.xyz + vec3f(0.0, H * 0.8, 0.0)) * F.amb.w * 0.8, (F.sh1.x + F.sh1.w + F.sh2.z) / 3.0));`,
    ],
    [
      out,
      `col = xmApply(col, i.xm, isL(), saturate(0.55 * flank + 0.45 * i.uv.w), clamp((ao - i.m.y) * 2.0, -1.0, 1.0));\n  ${out}`,
    ],
  ]);
}
function far(code) {
  const K = 'shade *= 1.0 - 0.6 * ck;';
  if (!code.includes('let A = cfT[ii * 5u];') || !code.includes('let side = dot(')) return null;
  const pre = `${K}\n  let xmT = xmTree(A.xyz, H, sun); let xmK = select(1.0, 0.0, S.z > 0.75);`;
  if (code.includes('o.w = P;'))
    return swap(code, [
      [
        '@location(7) @interpolate(flat) m: vec4f };',
        '@location(7) @interpolate(flat) m: vec4f, @location(8) @interpolate(flat) xm: vec4f, @location(9) @interpolate(flat) xmk: f32 };',
      ],
      [K, pre],
      ['  return o;', '  o.xm = xmT; o.xmk = xmK;\n  return o;'],
      [
        'return makeOut(xc, i.w, i.w);',
        'if (i.xmk > 0.5) { xc = xmApply(xc, i.xm, lar, saturate(0.55 * lit + 0.45 * u), clamp(rel, -1.0, 1.0)); }\n  return makeOut(xc, i.w, i.w);',
      ],
    ]);
  return swap(code, [
    [
      '@location(7) @interpolate(flat) M: vec4f };',
      '@location(7) @interpolate(flat) M: vec4f, @location(8) @interpolate(flat) xm: vec4f };',
    ],
    [K, pre],
    ['sun));\n}', 'sun), vec4f(xmT.xyz, xmT.w * xmK));\n}'],
    [
      'return makeOut(xc, w, w);',
      'if (i.xm.w > 0.0) { xc = xmApply(xc, i.xm, lar > 0.5, saturate(0.55 * lit + 0.45 * u), clamp(cl, -1.0, 1.0)); }\n  return makeOut(xc, w, w);',
    ],
  ]);
}
function sprays(code) {
  const A = 'if (larch && x_leaf_on()) { col = x_leaf_s2(xd, xa, T, C, V, fw2, u, tone, sh, xw, cn); }';
  return swap(code, [
    [
      A,
      `${A}\n    col = xmApply(col, xmTree(T.p.xyz, T.p.w, max(sh, F.amb.w * 0.6 * terrainSunVis(T.p.xyz + vec3f(0.0, T.p.w * 0.8, 0.0)))), larch, saturate(0.55 * flank + 0.45 * u), (ao - 0.5) * 2.0);`,
    ],
  ]);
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

export function massLookCtx(ctx, trees) {
  const X = ctx?.engine?.xMass;
  if (
    !X ||
    !ctx.addDrawable ||
    !ctx.buffer ||
    ctx.baking ||
    ctx.quality === 'ref' ||
    !Array.isArray(trees) ||
    trees.length < 2
  )
    return ctx;
  const ok = (x, z, h) => h > 3 && Math.abs(x) < 2500 && Math.abs(z) < 2500;
  const near = [];
  for (const t of ctx.forest?.trees || trees)
    if (
      ok(t.x, t.z, t.height) &&
      !(t.x === 999 && t.z === 999) &&
      !t.scrub &&
      t.species !== 'log' &&
      t.species !== 'snag' &&
      Number.isFinite(t.y)
    )
      near.push(t.x, t.y, t.z, t.height);
  let done = false;
  let views = [],
    last = null;
  const build = (extra) => {
    try {
      last = Float32Array.from(extra ? near.concat(extra) : near);
      massUpload(ctx, last, views);
    } catch (e) {
      console.warn('mass look:', e);
    }
  };
  filmViews(4, 1.5)
    .then((v) => {
      views = v;
      if (last) massUpload(ctx, last, views);
    })
    .catch((e) => console.warn('mass look:', e));
  build();
  const buffer = (d, u) => {
    if (!done && d instanceof Float32Array && isFar(d)) {
      done = true;
      const seen = new Set();
      for (let i = 0; i < near.length; i += 4) seen.add(Math.round(near[i]) * 8192 + Math.round(near[i + 2]));
      const ex = [];
      for (let o = 0; o < d.length; o += 20)
        if (ok(d[o], d[o + 2], d[o + 3]) && !seen.has(Math.round(d[o]) * 8192 + Math.round(d[o + 2])))
          ex.push(d[o], d[o + 1], d[o + 2], d[o + 3]);
      X.stats.far = ex.length / 4;
      if (ex.length) build(ex);
    }
    return ctx.buffer(d, u);
  };
  const add = (desc) => {
    if (desc && typeof desc.code === 'string')
      try {
        const l = desc.label || '';
        const fn =
          l === 'trees-grove'
            ? grove
            : l === 'close-trees'
              ? close
              : l === 'stands-far'
                ? far
                : l === 'trees-s2' || l === 'trees-s2-fine'
                  ? sprays
                  : null;
        if (fn) {
          const c = fn(desc.code);
          X.stats.shaders.push(l + (c ? '+' : '-'));
          if (c) return ctx.addDrawable({ ...desc, code: MASS_WGSL + c });
        }
      } catch (e) {
        console.warn('mass look:', e);
      }
    return ctx.addDrawable(desc);
  };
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
