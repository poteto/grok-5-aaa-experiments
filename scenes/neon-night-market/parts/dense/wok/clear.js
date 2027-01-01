export const CLEAR = /* wgsl */ `
fn wClearK() -> f32 { return select(0.0, V[WXC].x, V[DCTL + 2u].w > 0.5); }
//
fn wLadle(l0: vec3f, cw: vec3f, m: f32) -> vec3f {
  var l = l0;
  if (l.z < 0.05 || l.z > 0.45 || abs(l.x) > 0.08 || abs(l.y) > 0.06) { return l; }
  let z1 = 0.308;
  if (l.z > 0.06 && l.z < z1 + 0.004) {
    let s = min(1.0, (l.z - 0.06)/(z1 - 0.06)); let sy = 0.008*s + 0.006*sin(s*PI); let fl = max(0.0, (s - 0.8)/0.2);
    let sr = 0.0075 + 0.004*fl*fl + m;
    let e = vec2f(l.x, l.y - sy);
    if (dot(e,e) < sr*sr) {
      let c = toLadle(cw); var d = vec2f(c.x, c.y - sy); if (length(d) < 1e-4) { d = vec2f(0,-1); }
      d = normalize(d); let a = dot(e,d); let q = e + d*(sqrt(max(0.0, sr*sr - (dot(e,e) - a*a))) - a);
      l = vec3f(q.x, sy + q.y, l.z);
    }
  }
  let cc = vec3f(0.0, 0.03702, 0.36); let q = l - cc; let rr = max(length(q.xz), 1e-6); let d = max(length(q), 1e-6);
  //
  let R = 0.0672 + 0.0036 * dss(0.04, 0.06, rr) + m;
  if (l.y < 0.006 && rr < 0.064 + m && d < R && d > 0.03) {
    //
    let up = select(0.0, dss(0.04, 0.052, rr), m > 0.0013); let yy = sqrt(max(R*R - rr*rr, 0.0));
    l = mix(cc + q * (R / d), vec3f(l.x, max(l.y, cc.y - yy), l.z), up);
  }
  //
  let q2 = l - cc; let r2 = max(length(q2.xz), 1e-6);
  let e2 = vec2f(r2 - 0.0578, l.y - 0.0048); let L2 = length(e2); let rl = 0.0056 + m;
  if (L2 < rl) {
    let n2 = select(vec2f(1, 0), e2 / max(L2, 1e-6), L2 > 1e-5); let g = n2 * rl; let k = (0.0578 + g.x) / r2;
    l = vec3f(cc.x + q2.x * k, 0.0048 + g.y, cc.z + q2.z * k);
  }
  return l;
}
//
fn wRoom(p: vec3f) -> f32 {
  let l = toLadle(p); let q = l - vec3f(0.0, 0.03702, 0.36); let rr = length(q.xz);
  let lip = length(vec2f(rr - 0.0575, l.y - 0.0052)) - 0.005;
  let wall = select(1.0, abs(length(q) - 0.0655) - 0.002, l.y < 0.006);
  return min(lip, wall);
}
//
fn wClear1(p: vec3f, cw: vec3f, m: f32, gap0: f32) -> vec3f {
  let l0 = toLadle(p); let l1 = wLadle(l0, cw, m);
  var o = p + xd(2u, l1 - l0);
  let q = vec4f(o, 1); let l = vec3f(dot(u.wok[0],q), dot(u.wok[1],q), dot(u.wok[2],q)); let r2 = dot(l.xz,l.xz);
  let gap = l.y - 2.6077*r2; let g = gap0 + 0.0015 * dss(0.004, 0.016, r2);
  if (r2 < 0.05 && gap < g && gap > -0.1 && (r2 < 0.0441 || l.y > 0.06)) {
    o += vec3f(u.wok[1].x, u.wok[1].y, u.wok[1].z) * (g - gap);
  }
  return o;
}
fn wClear(p: vec3f, cw: vec3f, m: f32, gap0: f32) -> vec3f {
  let k = wClearK(); if (k <= 0.0) { return p; }
  return mix(p, wClear1(p, cw, m, gap0), k);
}
//
fn wStrand(p: vec3f, K: DRow, r: f32) -> vec3f {
  let g = dGuard(p, K.mid); return wClear(g, K.mid, r * 1.1, 0.003 + r * 0.6);
}
`;

export function patchClear(code, tube) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('dense wok shader: missing ' + a);
    code = code.replace(a, () => b);
  };
  rep('fn dGuard(p0: vec3f, mid: vec3f) -> vec3f {', CLEAR + 'fn dGuard(p0: vec3f, mid: vec3f) -> vec3f {');
  rep('o.p = dGuard(p, K.mid);', 'o.p = wStrand(p, K, o.r);');
  if (tube) {
    const a = code.indexOf('fn wTube(');
    const sub = (x, y) => {
      const i = code.indexOf(x, a);
      if (i < 0) throw new Error('dense wok shader: missing ' + x);
      code = code.slice(0, i) + y + code.slice(i + x.length);
    };
    sub('o.p = mix(flat, full, w);', 'o.p = wClear(mix(flat, full, w), G.p, 0.0004, 0.0022);');
    rep(
      'o.p = ctr + G.T*l.x + up*l.y + sd*l.z;',
      'o.p = wClear(ctr + G.T*l.x + up*l.y + sd*l.z, G.p, 0.0004, 0.0022);',
    );
  } else {
    rep('      p = dGuard(p, K.mid);', '      p = wStrand(p, K, r0);');
    rep(
      'var o: VOut; o.p = p + X * (Bq.x * r) + cross(X, T) * (r0 * 0.5);',
      'var o: VOut; o.p = wClear(p + X * (Bq.x * r) + cross(X, T) * (r0 * 0.5), p, 0.0004, 0.0022);',
    );
    rep(
      'o.p = ladleGuard(o.p, mix(pa, pb, s));\n  let q = vec4f(o.p, 1);',
      `if (i >= WXV) { let wa = dRot(rq, sd*wAdd.x + up*wAdd.y + t*wAdd.z); let wk_ = dss(0.002, 0.016, min(wRoom(o.p - wa), wRoom(o.p))); o.p -= wa * (1.0 - wk_); }
  let cw_ = mix(pa, pb, s);
  o.p = wClear(ladleGuard(o.p, cw_), cw_, 0.0012, 0.003);
  let q = vec4f(o.p, 1);
`,
    );
  }
  return code;
}

export function roomAt(px, py, pz, FR) {
  const a = px - FR[27],
    b = py - FR[31],
    c = pz - FR[35];
  const x = FR[24] * a + FR[28] * b + FR[32] * c,
    y = FR[25] * a + FR[29] * b + FR[33] * c,
    z = FR[26] * a + FR[30] * b + FR[34] * c - 0.36;
  const r = Math.hypot(x, z),
    lip = Math.hypot(r - 0.058, y - 0.005),
    wall = y < 0.005 ? Math.abs(Math.hypot(x, y - 0.037, z) - 0.066) : 1;
  return Math.min(lip, wall);
}
export function room(p, FR) {
  let m = 1;
  for (let f = p.fa; f < p.fa + p.m * p.st; f++)
    m = Math.min(m, roomAt(FR[f * 12 + 3], FR[f * 12 + 7], FR[f * 12 + 11], FR));
  return m;
}
