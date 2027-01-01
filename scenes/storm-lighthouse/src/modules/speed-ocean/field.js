const f = (x) => {
  const s = (+x).toPrecision(9);
  return /[.e]/.test(s) ? s : s + '.0';
};
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const LOOP_SRC = `  for (var i = 0; i < NW; i++) {
    let a = WV[i]; var b = WV[i + NW]; let c = WV[i + 2 * NW]; let hh = WV[i + 3 * NW];
    b.y *= chopK;
    let env = (0.72 + 0.36 * cos(c.z * dot(c.xy, p) - c.w * t + b.w)) * select(mx.y, mx.x, i < 16) * hn;
    let th = a.z * dot(a.xy, pb) - a.w * t + b.z;
    let co = cos(th); let si = sin(th);
    if (hh.x + hh.y > 0.0) {
      let e_ = b.x * env / hn * share;
      let w1 = e_ * hh.x * n1; let w2 = e_ * hh.y * n2;`;
const TAIL_SRC = `    let A = b.x * env * (1.0 - smoothstep(1.0, 2.6, sp * a.z));
    let h = -a.xy * (b.y * A * si);
    d += vec3f(h.x, A * co, h.y);
    let vh = a.xy * (b.y * A * co * a.w);
    v += vec3f(vh.x, A * si * a.w, vh.y);
    sl -= a.xy * (A * a.z * si);
    jac += vec3f(a.x * a.x, a.y * a.y, a.x * a.y) * (-b.y * A * a.z * co);
  }`;
const LAG_SRC = `  for (var k = 0; k < NLAG; k++) {
    let lag = lagAt(k);
    var gv = G[k / 4]; var gv2 = G[k / 4 + 4];
    let z = gv[k % 4] + GU * exp(-lag / 1.2); let z2 = gv2[k % 4];
    let o_ = 0.03 * lag;
    let small = smallK * smoothstep(2.1 - o_, 2.8 + 0.15 * lag - o_, z2 + 0.45 * z + smallG + 0.5 * gate);
    let b = max(smoothstep(BRK0 - o_, BRK0 - o_ + 0.9 + 0.1 * lag, z + gate + boost), small);
    let bt = b * (1.0 - smoothstep(8.0, 15.0, f32(k)));
    fresh = max(fresh, b * exp(-lag / 1.25));
    resid = max(resid, bt * exp(-lag / (2.8 + 5.5 * cb * cb)));
    plume = max(plume, bt * exp(-lag / 2.8) * smoothstep(0.0, 0.6, lag + 0.3));
  }`;

export function fastField(src, waves, levels, clip) {
  const N = waves.length / 16;
  const i0 = src.indexOf(LOOP_SRC),
    i1 = src.indexOf(TAIL_SRC);
  if (
    i0 < 0 ||
    i1 < i0 ||
    !src.includes(LAG_SRC) ||
    !src.includes('const NLAG = 16;') ||
    !src.includes('return 0.42 * f32(k);') ||
    !src.includes('var GU = 0.0 * gd.env;') ||
    !src.includes('var G: array<vec4f, 8>;')
  )
    return null;
  const mid = src.slice(i0 + LOOP_SRC.length, i1);
  if (!mid.includes('q = vec2f(q.x * hh.z - q.y * hh.w, q.y * hh.z + q.x * hh.w);')) return null;
  const brk = +(src.match(/const BRK0 = ([\d.]+);/) || [])[1];
  if (!(brk > 0)) return null;
  const W = (i) => ({
    i,
    k: waves[i * 4 + 2],
    w: waves[i * 4 + 3],
    h1: waves[(3 * N + i) * 4],
    h2: waves[(3 * N + i) * 4 + 1],
    rc: waves[(3 * N + i) * 4 + 2],
    rs: waves[(3 * N + i) * 4 + 3],
  });
  const all = Array.from({ length: N }, (_, i) => W(i));
  const groups = [];
  for (const w of all)
    if (w.h1 + w.h2 > 0) {
      let g = groups.find((g) => Math.abs(g.w - w.w) < 1e-6);
      if (!g) groups.push((g = { w: w.w, rc: w.rc, rs: w.rs, list: [], h1: false, h2: false }));
      g.list.push(w);
      g.h1 ||= w.h1 !== 0;
      g.h2 ||= w.h2 > 0;
    }
  if (groups.length > 12) return null;
  const plain = all.filter((w) => !(w.h1 + w.h2 > 0)).sort((a, b) => a.k - b.k);
  const order = [...groups.flatMap((g) => g.list), ...plain];
  const nHist = order.length - plain.length;
  const LAG = 0.42,
    lags = (g) => [0, 1, 2, 3].map((j) => (g * 4 + j) * LAG);
  const last = new Set();
  {
    let at = 0;
    for (const g of groups) {
      at += g.list.length;
      last.add(at - 1);
    }
  }
  const table = (wv, t, out = new Float32Array(N * 16)) => {
    const TAU = Math.PI * 2;
    order.forEach((w, j) => {
      const i = w.i,
        A = i * 4,
        B = (N + i) * 4,
        Cc = (2 * N + i) * 4,
        H = (3 * N + i) * 4,
        o = j * 16;
      const k = wv[A + 2],
        om = wv[A + 3];
      out[o] = k * wv[A];
      out[o + 1] = k * wv[A + 1];
      out[o + 2] = (wv[B + 2] - om * t) % TAU;
      out[o + 3] = wv[B];
      out[o + 4] = wv[Cc + 2] * wv[Cc];
      out[o + 5] = wv[Cc + 2] * wv[Cc + 1];
      out[o + 6] = (wv[B + 3] - wv[Cc + 3] * t) % TAU;
      out[o + 7] = i < 16 ? 0 : 1;
      out[o + 8] = wv[A] * wv[B + 1];
      out[o + 9] = wv[A + 1] * wv[B + 1];
      out[o + 10] = om;
      out[o + 11] = k;
      out[o + 12] = wv[H];
      out[o + 13] = wv[H + 1] > 0 ? wv[H + 1] : 0;
      out[o + 14] = wv[A];
      out[o + 15] = wv[A + 1];
    });
    return out;
  };
  const lim = levels.map((L) => {
    const sp = (2 * L) / clip;
    return nHist + plain.filter((w) => sp * w.k < 2.6).length;
  });
  let code = `  let hk = share * vec4f(n1, n1, n2, n2);
  var PA: array<vec4f, ${Math.max(1, groups.length)}>; var gi = 0;
  var acc = vec4f(0.0);
  let nEnd = select(select(select(${lim[3]}, ${lim[2]}, l == 2), ${lim[1]}, l == 1), ${lim[0]}, l == 0);
  for (var i = 0; i < nEnd; i++) {
    let r0 = FT[i * 4]; let r1 = FT[i * 4 + 1]; let r2 = FT[i * 4 + 2]; let r3 = FT[i * 4 + 3];
    let e0 = (0.72 + 0.36 * cos(dot(r1.xy, p) + r1.z)) * select(mx.y, mx.x, r1.w < 0.5) * r0.w;
    let th = dot(r0.xy, pb) + r0.z;
    let co = cos(th); let si = sin(th);
    acc += vec4f(co, si, co, si) * (e0 * r3.xxyy);
    if (${[...last].map((e) => `i == ${e}`).join(' || ') || 'false'}) { PA[gi] = acc * hk; gi++; acc = vec4f(0.0); }
    let A = e0 * hn * (1.0 - smoothstep(1.0, 2.6, sp * r2.w));
    let qa = r2.xy * (chopK * A);
    let h = -qa * si;
    d += vec3f(h.x, A * co, h.y);
    let vh = qa * (co * r2.z);
    v += vec3f(vh.x, A * si * r2.z, vh.y);
    sl -= r0.xy * (A * si);
    jac += vec3f(r3.z * r0.x, r3.w * r0.y, r3.z * r0.y) * (-(r2.x * r3.z + r2.y * r3.w) * chopK * A * co);
  }
  ${groups.map((g, gi) => `let P${gi} = PA[${gi}];`).join(' ')}
`;
  const b1 =
    groups
      .filter((g) => g.h1)
      .map((g) => `length(P${groups.indexOf(g)}.xy)`)
      .join(' + ') || '0.0';
  const b2 =
    groups
      .filter((g) => g.h2)
      .map((g) => `length(P${groups.indexOf(g)}.zw)`)
      .join(' + ') || '0.0';
  const rot = (g, k) => {
    const a = Math.atan2(g.rs, g.rc) * k;
    return [Math.cos(a), -Math.sin(a)];
  };
  const expand = (g, sw, grp) => {
    const R = [0, 1, 2, 3].map((j) => rot(g, grp * 4 + j));
    return `${v4(R.map((r) => r[0]))} * ${sw}.x + ${v4(R.map((r) => r[1]))} * ${sw}.y`;
  };
  const sum1 = (grp) =>
    groups
      .map((g, gi) => (g.h1 ? expand(g, `P${gi}.xy`, grp) : null))
      .filter(Boolean)
      .join(' + ') || 'vec4f(0.0)';
  const sum2 = (grp) =>
    groups
      .map((g, gi) => (g.h2 ? expand(g, `P${gi}.zw`, grp) : null))
      .filter(Boolean)
      .join(' + ') || 'vec4f(0.0)';
  const hmax = (x) => `max(max(${x}.x, ${x}.y), max(${x}.z, ${x}.w))`;
  let lag = `  let g0z = ${
    groups
      .map((g, gi) => (g.h1 ? `P${gi}.x` : null))
      .filter(Boolean)
      .join(' + ') || '0.0'
  };
  var g1z = 0.0; var g2z = 0.0;
  let gb = gate + boost; let sg = smallG + 0.5 * gate;
  let ub1 = ${b1}; let ub2 = ${b2};
  let anyBig = ub1 + gb > ${f(brk - 0.03 * 15 * LAG - 0.01)};
  let anySmall = smallK > 0.0 && ub2 + 0.45 * ub1 + sg > ${f(2.1 - 0.03 * 15 * LAG - 0.01)};
  if (anyBig || anySmall || dist < 90.0) {
    let rk = -1.0 / (2.8 + 5.5 * cb * cb);
`;
  for (let g = 0; g < 4; g++) {
    const L = lags(g),
      o = L.map((x) => 0.03 * x);
    const lo1 = o.map((x) => brk - x),
      w1 = L.map((x) => 1 / (0.9 + 0.1 * x));
    const lo2 = o.map((x) => 2.1 - x),
      w2 = L.map((x) => 1 / (0.7 + 0.15 * x));
    const fade = L.map((_, j) => 1 - sm(8, 15, g * 4 + j));
    lag += `    {
      let z = ${sum1(g)};
      ${g === 0 ? 'g1z = z.z;' : g === 1 ? 'g2z = z.z;' : ''}
      ${g >= 2 ? `if (anyBig || anySmall) {` : '{'}
      let zb = z + gb - ${v4(lo1)};
      var zs = vec4f(-1.0);
      if (anySmall) { zs = ${sum2(g)} + 0.45 * z + sg - ${v4(lo2)}; }
      if (${hmax('max(zb, zs)')} > 0.0) {
        var x1 = saturate(zb * ${v4(w1)}); x1 = x1 * x1 * (3.0 - 2.0 * x1);
        var x2 = saturate(zs * ${v4(w2)}); x2 = x2 * x2 * (3.0 - 2.0 * x2) * smallK;
        let b = max(x1, x2);
        let bt = b * ${v4(fade)};
        let fr4 = b * ${v4(L.map((x) => Math.exp(-x / 1.25)))};
        let rs4 = bt * exp(${v4(L)} * rk);
        let pl4 = bt * ${v4(L.map((x) => Math.exp(-x / 2.8) * sm(0, 0.6, x + 0.3)))};
        fresh = max(fresh, ${hmax('fr4')}); resid = max(resid, ${hmax('rs4')}); plume = max(plume, ${hmax('pl4')});
      }
      }
    }\n`;
  }
  lag += `  }`;
  let out = src.slice(0, i0) + code + src.slice(i1 + TAIL_SRC.length);
  const subs = [
    ['var G: array<vec4f, 8>;', ''],
    [LAG_SRC, lag],
    ['G[0].x + GU * 0.7', 'g0z + GU * 0.7'],
    ['max(G[0].z, G[1].z)', 'max(g1z, g2z)'],
  ];
  for (const [a, b] of subs) {
    if (!out.includes(a)) return null;
    out = out.replace(a, () => b);
  }
  if (/\bG\[/.test(out)) return null;
  const decl = `@group(0) @binding(7) var<uniform> WV: array<vec4f, ${4 * N}>;`;
  if (!out.includes(decl)) return null;
  out = out.replace(decl, () => `@group(0) @binding(7) var<uniform> FT: array<vec4f, ${4 * N}>;`);
  if (/\bWV\[/.test(out)) return null;
  return { code: out, table, size: N * 64, groups: groups.length };
}
