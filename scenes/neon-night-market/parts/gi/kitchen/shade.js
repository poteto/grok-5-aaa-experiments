const f = (x) => {
  const t = (+x).toFixed(6);
  return t;
};
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const inv = (g) => g.n.map((n, k) => 1 / (n * g.cs[k]));

export function lightFn(L) {
  return L.map((l, k) => {
    const tube = l.axis && l.len;
    const cone = !l.dir
      ? ''
      : l.cone
        ? `a *= ${f(l.spill || 0)} + ${f(1 - (l.spill || 0))} * ss(${f(Math.cos(l.cone))}, ${f(Math.cos(l.inner ?? l.cone / 2))}, -dot(o.l, ${v3(l.dir)}));`
        : `a *= max(0.0, -dot(o.l, ${v3(l.dir)}));`;
    return `
fn gkL${k}(p: vec3f) -> gkLight { var o: gkLight; var c = ${v3(l.pos)};
  ${tube ? `c += ${v3(l.axis)} * clamp(dot(p - c, ${v3(l.axis)}), ${f(-l.len / 2)}, ${f(l.len / 2)});` : ''}
  let dv = c - p; let d2 = dot(dv, dv); o.d = sqrt(d2); o.l = dv / o.d; var a = 1.0 / (d2 + ${f(l.r * l.r)}); ${cone}
  ${l.reach ? `{ let x = d2 / ${f(l.reach * l.reach)}; a /= 1.0 + x * x; }` : ''}
  o.E = ${v3(l.I)} * a; o.r = ${f(l.size || l.r)}; return o;
}
`;
  }).join('\n');
}

export const lightHead = 'struct gkLight { l: vec3f, d: f32, E: vec3f, r: f32 };';

export function head(M, B, o) {
  const OI = M.oind,
    nz = OI.n[2];
  return /* wgsl */ `
${B[0]} var gkVisT: texture_3d<f32>;
${B[1]} var gkI0: texture_3d<f32>;
${B[2]} var gkI1: texture_3d<f32>;
${B[3]} var gkOVisT: texture_3d<f32>;
${B[4]} var gkOI: texture_3d<f32>;
${B[5]} var<uniform> gkU: array<vec4f, 5>; //
${lightHead}
${lightFn(M.lights)}
const gkC = ${v3(M.C)};
fn gkIn(p: vec3f) -> bool { let q = p - gkC; let r2 = dot(q.xz, q.xz);
  if (abs(q.x) > 0.22 || abs(q.z) > 0.22 || q.y > 0.17) { return false; }
  return select(q.y > 0.114, q.y - 2.6077 * r2 > -0.0015, r2 < 0.0441); }
fn gkQ(p: vec3f, lo: vec3f, iv: vec3f) -> vec3f { return (p - lo) * iv; }
struct gkS { vis: vec4f, e0: vec3f, dir: vec3f, open: f32, inner: bool };
fn gkFetch(p: vec3f, n: vec3f, food: bool, m: u32) -> gkS {
  var o: gkS;
  o.inner = food || m == 10u || (m != 11u && m != 15u && gkIn(p + n * 0.003));
  if (o.inner) {
    let b = select(0.004, gkU[1].z, food);
    o.vis = textureSampleLevel(gkVisT, lin, gkQ(p + n * b + vec3f(0, b * 0.5, 0), ${v3(M.inner.lo)}, ${v3(inv(M.inner))}), 0.0);
    let q = gkQ(p + n * 0.004, ${v3(M.ind.lo)}, ${v3(inv(M.ind))});
    let A = textureSampleLevel(gkI0, lin, q, 0.0); let D = textureSampleLevel(gkI1, lin, q, 0.0);
    o.e0 = A.rgb * A.rgb * ${f(M.ind.max)}; o.open = A.a; o.dir = D.xyz * 2.0 - 1.0;
  } else {
    o.vis = textureSampleLevel(gkOVisT, lin, gkQ(p + n * 0.012, ${v3(M.outer.lo)}, ${v3(inv(M.outer))}), 0.0);
    let q = clamp(gkQ(p + n * 0.015, ${v3(OI.lo)}, ${v3(inv(OI))}), vec3f(0), vec3f(1));
    let z = clamp(q.z * ${f(nz)}, 0.5, ${f(nz - 0.5)}); let w = n * n;
    let a = textureSampleLevel(gkOI, lin, vec3f(q.xy, (z + select(${f(nz)}, 0.0, n.x > 0.0)) / ${f(nz * 6)}), 0.0).rgb;
    let b = textureSampleLevel(gkOI, lin, vec3f(q.xy, (z + select(${f(nz * 3)}, ${f(nz * 2)}, n.y > 0.0)) / ${f(nz * 6)}), 0.0).rgb;
    let c = textureSampleLevel(gkOI, lin, vec3f(q.xy, (z + select(${f(nz * 5)}, ${f(nz * 4)}, n.z > 0.0)) / ${f(nz * 6)}), 0.0).rgb;
    o.e0 = (a * a * w.x + b * b * w.y + c * c * w.z) * ${f(OI.max)}; o.dir = vec3f(0); o.open = 1.0;
  }
  return o;
}
fn gkInd(g: gkS, n: vec3f) -> vec3f { return g.e0 * max(0.0, 1.0 + dot(g.dir, n)); }
//
var<private> gkSeen: vec4f; var<private> gkSeenOn: bool;
`;
}

export function body(M, kind) {
  const lam = kind.debug
    ? `if (gkU[1].x > 9.5) { var gkI = gkInd(gkG, n); ${M.lights.map((l, k) => `{ let q = gkL${k}(i.w); gkI += q.E * gkG.vis[${k}] * max(dot(n, q.l), 0.0); }`).join(' ')} if (gkU[1].x > 10.5 && gkU[1].x < 11.5) { return vec4f(select(vec3f(0), vec3f(77, 33, 77), food), 1); } if (gkU[1].x < 10.5) { return vec4f(select(vec3f(-1), gkI, food), 1); } if (gkU[1].x > 13.5) { return vec4f(select(vec3f(-1), gkInd(gkG, n), food), 1); } }`
    : '';
  const each = M.lights
    .map((l, k) =>
      kind.food
        ? `{ let q = gkL${k}(i.w); var sh = gkG.vis[${k}]; if (food) { sh = mix(sh * sh, sh, sat(2.0 - gkU[3].w)) * gkGapD; } gkOne(q, sh, &gkA, gkM); }`
        : `gkOne(gkL${k}(i.w), gkG.vis[${k}], &gkA, gkM);`,
    )
    .join('\n    ');
  return `${lam}
  { var gkA: gkAcc; var gkM: gkMat;
    gkM.n = n; gkM.dn = gkDn; gkM.v = v; gkM.nv = nv; gkM.cn = cn; gkM.cnv = cnv; gkM.dif = gkDif; gkM.tau = gkTau; gkM.w = gkW; gkM.deep = gkDeep;
    gkM.f0 = s.f0; gkM.a = a2; gkM.ca = gkCa; gkM.coat = gkCoat; gkM.wet = s.wet; gkM.aniso = s.aniso; gkM.tang = s.tang; gkM.food = food; gkM.fc = 1.0 - Fc;
    ${
      kind.food
        ? `//
    let gkO = sat(gkG.vis.w / 0.8);
    let gkGap = select(1.0, mix(1.0, gkO * gkO * 1.6, gkU[3].z), food); let gkGapD = mix(1.0, 0.35 + 0.85 * gkO, gkU[4].z);`
        : ''
    }
    ${each}
    let gkGain = ${f(M.out)} / max(u.amb2.w, 1e-3);
    var gkE = gkInd(gkG, gkDn) * gkU[2].w${kind.food ? ' * gkGap' : ''};
    var gkD = gkA.d + gkDif * gkM.fc / PI * gkE;
    ${kind.food ? 'if (food) { gkD += gkTau / PI * gkInd(gkG, -gkDn) * gkU[3].x * gkGap; }' : ''}
    gkD *= select(1.0, gkU[0].x, food);
    col += gkD * gkGain;${kind.over ? ' gkKeyL = gkL0(i.w).l; gkKeyV = sat(gkG.vis.x);' : ''}${kind.spec ? ' spec += gkA.s * gkGain; wspec += gkA.ws * gkGain;' : ''}
    ${kind.debug ? 'gkDbg = gkD; gkDbgS = gkA.s + gkA.ws; if (gkU[1].x > 11.5) { return vec4f(select(vec3f(-1), select(gkDif, gkD / gkU[0].x, gkU[1].x > 12.5), food), 1); }' : ''}
  }
`;
}

export const pre = (kind) => /* wgsl */ `
  let gkN0 = ${kind.hard ? 'select(n0, hN0, hK > 0.0)' : 'n0'};
  let gkG = gkFetch(i.w, gkN0, food, i.m); gkSeen = gkG.vis; gkSeenOn = gkG.inner;
  //
  var ao = sat(s.ao * select(1.0, mix(0.3, 1.0, sat(gkG.open * 1.6 + gkG.vis.x * 0.4)), gkG.inner));
  var vao = ao;
`;

export const mat = (kind) => /* wgsl */ `
  var gkDif = dif; var gkDn = n; var gkTau = vec3f(0); var gkW = 0.0; var gkDeep = vec3f(0); var gkCoat = s.coat; var gkCa = ca2;${kind.debug ? ' var gkDbg = vec3f(0); var gkDbgS = vec3f(0);' : ''}
  if (i.m == 17u && distance(i.w, xf(2u, vec3f(0))) < 0.12) {
    //
    let gkWd = dif * gkU[3].y; gkDif = max(mix(vec3f(lum(gkWd)), gkWd, 1.4), vec3f(0)) * vec3f(1.0, 0.9, 0.8); dif = gkDif;
    s.f0 *= gkU[4].y; s.coat *= gkU[4].y; gkCoat = s.coat; s.rough = max(s.rough, 0.6);
  }
  ${
    kind.food
      ? `if (food) {
    //
    let gkAl = clamp(s.alb * gkU[2].y, vec3f(0), vec3f(0.9));
    //
    let gkKc = max(Kc, gkU[2].z);
    gkDif = gkAl * (1.0 - gkKc) / (1.0 - gkAl * gkKc); gkDif = max(gkDif, vec3f(0.1 * max(gkDif.r, gkDif.g)));
    let gkHue = gkDif / max(max(gkDif.r, max(gkDif.g, gkDif.b)), 0.03);
    gkDeep = gkDif * mix(vec3f(1), gkHue * gkHue, 0.75);
    gkW = clamp(max(s.sss.r, max(s.sss.g, s.sss.b)) * gkU[0].z, 0.02, 0.6);
    gkTau = min(s.trans, vec3f(1)) * gkU[0].w;
    ${kind.fx ? 'if (i.m == 0u && i.l.z > 0.5) { gkDn = normalize(mix(n, fxN, gkU[2].x)); }' : ''}
    //
    var gkWet = sat(s.coat * 1.2) * 0.8;
    ${kind.fx ? 'if (i.m == 0u && i.l.z > 0.5) { gkWet = max(fxWet, fxRun * 0.6) ; gkWet = (0.25 + 0.75 * gkWet) * (1.0 - fxChar); }' : ''}
    gkCoat = min(1.0, gkWet * gkU[0].y);
    gkCa = sqrt(gkU[1].w * gkU[1].w + kv * 0.15);
    dif = gkDif * gkU[0].x; //
  }
`
      : ''
  }
`;

export const fns = (spec) => /* wgsl */ `
struct gkAcc { d: vec3f, s: vec3f, ws: vec3f };
struct gkMat { n: vec3f, dn: vec3f, v: vec3f, nv: f32, cn: vec3f, cnv: f32, dif: vec3f, tau: vec3f, deep: vec3f, w: f32, f0: vec3f, a: f32, ca: f32, coat: f32, wet: f32, aniso: f32, tang: vec3f, food: bool, fc: f32 };
fn gkOne(L: gkLight, sh: f32, A: ptr<function, gkAcc>, M: gkMat) {
  if (sh <= 0.002) { return; }
  let E = L.E * sh; if (lum(E) < 1e-3) { return; }
  let c = dot(M.dn, L.l);
  if (M.food) {
    //
    let wr = sat((c + M.w) / ((1.0 + M.w) * (1.0 + M.w * 0.5))); let lam = max(c, 0.0);
    var d = (M.dif * min(lam, wr) + M.deep * (max(wr - lam, 0.0) * 1.3) + mix(M.dif, M.deep, 0.5) * (max(lam - wr, 0.0) * 0.6)) * M.fc;
    let fw = pow(sat(dot(M.v, -L.l)), 6.0);
    d += M.tau * (sat(-c * 0.8 + 0.2) * 0.7 + fw * 1.2);
    (*A).d += d * E / PI;
  } else { (*A).d += M.dif * (max(c, 0.0) * M.fc / PI) * E; }
  ${
    spec
      ? `
let ndl = dot(M.n, L.l);
if (ndl <= 0.0) { return; }
let h = normalize(M.v + L.l); let nh = sat(dot(M.n, h)); let vh = sat(dot(M.v, h));
//
let wid = min(0.25, L.r / L.d * 0.5);
if (!M.food) {
  let aa = min(1.0, M.a + wid); let F = fres(M.f0, vh);
  var D = ggx(nh, aa);
  if (M.aniso > 0.0) {
    let T = normalize(M.tang - M.n * dot(M.tang, M.n) + 1e-6); let B = cross(M.n, T);
    let at = min(1.0, aa * (1 + M.aniso * 2)); let ab = aa * (1 - M.aniso * 0.6);
    let th = dot(T, h) / ab; let bh = dot(B, h) / at; let q = th * th + bh * bh + nh * nh;
    D = 1.0 / (PI * at * ab * q * q);
  }
  (*A).s += D * vis(M.nv, ndl, aa) * F * ndl * E * (1.0 - M.coat * 0.7);
}
if (M.coat > 0.0) {
  let c2 = min(1.0, M.ca + wid); let f1 = select(0.036, 0.04, M.food); let F1 = f1 + (1.0 - f1) * pow(1.0 - vh, 5.0);
  let cnl = max(dot(M.cn, L.l), 1e-3);
  let cs = vec3f(ggx(sat(dot(M.cn, h)), c2) * vis(M.cnv, cnl, c2) * F1 * cnl * M.coat) * E * select(1.0, gkU[1].y, M.food);
  if (M.wet > 0.0) { (*A).ws += cs * M.wet; (*A).s += cs * (1.0 - M.wet); } else { (*A).s += cs; }
}
`
      : ''
  }}
`;
