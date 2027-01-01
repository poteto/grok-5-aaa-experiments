export const MAX_CAPS = 64;

export function fitCapsules(fox) {
  const rest = fox?.rest;
  if (!rest?.data || !rest.skinIndex || !rest.skinWeight || !fox.boneMatrices) return [];
  const stride = fox.skin?.stride || 20;
  const lay = fox.skin?.layout || {};
  const oP = lay.position ?? 0,
    oF = lay.furLength ?? 3,
    oR = lay.region ?? 15;
  const n = rest.vertexCount,
    D = rest.data,
    SI = rest.skinIndex,
    SW = rest.skinWeight;
  const groups = new Map();
  const link = new Map();
  for (let v = 0; v < n; v++) {
    const reg = Math.round(D[v * stride + oR]);
    if (reg === 2 || reg === 8 || reg === 10) continue;
    let b = SI[v * 4],
      w = SW[v * 4];
    for (let k = 1; k < 4; k++)
      if (SW[v * 4 + k] > w) {
        w = SW[v * 4 + k];
        b = SI[v * 4 + k];
      }
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(v);
    for (let k = 0; k < 4; k++) {
      const o = SI[v * 4 + k];
      if (o === b || SW[v * 4 + k] < 0.15) continue;
      for (const [x, y] of [
        [b, o],
        [o, b],
      ]) {
        if (!link.has(x)) link.set(x, new Map());
        const m = link.get(x);
        m.set(y, (m.get(y) || 0) + SW[v * 4 + k]);
      }
    }
  }
  const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const nrm = (x) => {
    const l = Math.hypot(...x) || 1;
    return x.map((c) => c / l);
  };
  const pos = (v) => {
    const o = v * stride + oP;
    return [D[o], D[o + 1], D[o + 2]];
  };
  const box = (vs) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const v of vs)
      for (let k = 0; k < 3; k++) {
        const x = D[v * stride + oP + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    return { lo, hi, c: lo.map((x, k) => (x + hi[k]) / 2) };
  };
  const ctr = new Map();
  for (const [b, vs] of groups) if (vs.length >= 12) ctr.set(b, box(vs).c);
  const pca = (vs, c) => {
    const C = new Float64Array(9);
    for (const v of vs) {
      const d = sub(pos(v), c);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j];
    }
    let ax = [0.8, 0.5, 0.33];
    for (let it = 0; it < 24; it++)
      ax = nrm([0, 1, 2].map((i) => C[i * 3] * ax[0] + C[i * 3 + 1] * ax[1] + C[i * 3 + 2] * ax[2]));
    return ax;
  };
  const caps = [];
  const fit = (bone, vs, ax, isLeg, isPaw) => {
    if (vs.length < 8) return;
    const c = box(vs).c;
    const ref = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const u = nrm([ax[1] * ref[2] - ax[2] * ref[1], ax[2] * ref[0] - ax[0] * ref[2], ax[0] * ref[1] - ax[1] * ref[0]]);
    const w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
    const A = [],
      B = [],
      E = [];
    let fur = 0;
    for (const v of vs) {
      const d = sub(pos(v), c);
      A.push(dot(d, ax));
      B.push(dot(d, u));
      E.push(dot(d, w));
      fur += D[v * stride + oF] || 0;
    }
    fur /= vs.length;
    const span = (arr) => {
      arr.sort((x, y) => x - y);
      return [arr[Math.floor(arr.length * 0.03)], arr[Math.floor(arr.length * 0.97)]];
    };
    const sa = span(A),
      sb = span(B),
      se = span(E);
    const ru = (sb[1] - sb[0]) / 2,
      rw = (se[1] - se[0]) / 2;
    const skinR = Math.max(0.008, Math.sqrt(ru * rw) * 0.95);
    const m = c.map(
      (x, k) => x + (ax[k] * (sa[0] + sa[1])) / 2 + (u[k] * (sb[0] + sb[1])) / 2 + (w[k] * (se[0] + se[1])) / 2,
    );
    if (isPaw) m[1] += skinR * 0.5;
    const r = skinR + fur * (isLeg ? 0.5 : 0.45);
    if (r < 0.008) return;
    const half = Math.max(0, (sa[1] - sa[0]) / 2 - skinR * 0.5);
    caps.push({
      bone,
      r,
      skinR,
      fur,
      isLeg,
      a: m.map((x, k) => x - ax[k] * half),
      b: m.map((x, k) => x + ax[k] * half),
      vol: r * r * (2 * half + 1.33 * r),
    });
  };
  for (const [bone, vs] of groups) {
    if (!ctr.has(bone)) continue;
    const c = ctr.get(bone);
    let leg = 0,
      paw = 0;
    for (const v of vs) {
      const reg = Math.round(D[v * stride + oR]);
      if (reg === 3 || reg === 9) leg++;
      if (reg === 9) paw++;
    }
    const isLeg = leg > vs.length / 2,
      isPaw = paw > vs.length * 0.1;
    const nb = [...(link.get(bone) || [])]
      .filter(([o]) => ctr.has(o))
      .sort((x, y) => y[1] - x[1])
      .slice(0, 2)
      .map(([o]) => ctr.get(o));
    let ax = pca(vs, c);
    if (!isLeg && nb.length) {
      const chain = nrm(nb.length === 2 && dot(sub(nb[0], c), sub(nb[1], c)) < 0 ? sub(nb[0], nb[1]) : sub(nb[0], c));
      ax = chain;
    }
    if (isPaw) ax = nrm([ax[0], 0, ax[2]]);
    const along = vs.map((v) => dot(sub(pos(v), c), ax));
    const len = Math.max(...along) - Math.min(...along);
    if ((isLeg && !isPaw && len > 0.085) || len > 0.14) {
      fit(
        bone,
        vs.filter((_, i) => along[i] < 0),
        ax,
        isLeg,
        isPaw,
      );
      fit(
        bone,
        vs.filter((_, i) => along[i] >= 0),
        ax,
        isLeg,
        isPaw,
      );
    } else fit(bone, vs, ax, isLeg, isPaw);
  }
  caps.sort((x, y) => y.vol - x.vol);
  return caps.slice(0, MAX_CAPS);
}

export const CAPS_VEC4 = 4 + MAX_CAPS * 2;

export function writeCapsules(fox, caps, t, out) {
  const M = fox.boneMatrices(t);
  const ctr = [0, 0, 0];
  const xf = (o, p, dst) => {
    out[dst] = M[o] * p[0] + M[o + 4] * p[1] + M[o + 8] * p[2] + M[o + 12];
    out[dst + 1] = M[o + 1] * p[0] + M[o + 5] * p[1] + M[o + 9] * p[2] + M[o + 13];
    out[dst + 2] = M[o + 2] * p[0] + M[o + 6] * p[1] + M[o + 10] * p[2] + M[o + 14];
  };
  caps.forEach((c, i) => {
    const d = 16 + i * 8;
    xf(c.bone * 16, c.a, d);
    out[d + 3] = c.r;
    xf(c.bone * 16, c.b, d + 4);
    out[d + 7] = (c.skinR + c.fur) * (c.isLeg ? -1 : 1);
    for (let k = 0; k < 3; k++) ctr[k] += (out[d + k] + out[d + 4 + k]) / 2 / caps.length;
  });
  let R = 0;
  for (let i = 0; i < caps.length; i++)
    for (const e of [0, 4]) {
      const d = 16 + i * 8 + e;
      R = Math.max(R, Math.hypot(out[d] - ctr[0], out[d + 1] - ctr[1], out[d + 2] - ctr[2]) + out[d - e + 3]);
    }
  out.set([ctr[0], ctr[1], ctr[2], R], 0);
  out[4] = caps.length;
  return ctr;
}

export const FOXOCC_WGSL = /* wgsl */ `
@group(1) @binding(7) var<uniform> FC: array<vec4f, ${CAPS_VEC4}>;
// FC[0] bound sphere; FC[1] count, snow strength, fur strength, contact strength; FC[2] form, unused, range, contact floor; FC[3] large-scale weight on fur, shaded-side fill, cooling
// returns (occluded share of the hemisphere, tight contact term, unused); on the fox, y marks lower legs
fn fmRange() -> f32 { return max(FC[2].z, frame.fm[12].w); }
// Soft shadow the body throws on the snow from the bright sky around the sun, and a wider pool at each paw.
// x occlusion, y contact, z cast
fn foxCast(p: vec3f, n: vec3f) -> vec3f {
  let cnt = i32(FC[1].x); 
  let toC = FC[0].xyz - p; let dC = length(toC);
  if (cnt == 0 || dC > FC[0].w + fmRange()) { return vec3f(0.0); }
  let K = normalize(mix(frame.sunDir.xz, frame.fm[0].xz, frame.fm[13].x)); let D = normalize(vec3f(K.x, frame.fm[12].y, K.y));
  // outside the body reach, only snow down-light of the fox can be in its shadow
  if (dC > FC[0].w + FC[2].z) { let t = dot(toC, D); if (t < 0.0 || length(toC - D * t) > FC[0].w + t * frame.fm[12].z + 0.1) { return vec3f(0.0); } }
  var keep = 1.0; var mx = 0.0; var contact = 0.0; var cast1 = 0.0; var castS = 0.0;
  for (var i = 0; i < cnt; i++) {
    let A = FC[4 + i * 2]; let B = FC[5 + i * 2]; let r = A.w;
    let ab = B.xyz - A.xyz; let l2 = max(dot(ab, ab), 1e-8); let ap = p - A.xyz;
    let h = clamp(dot(ap, ab) / l2, 0.0, 1.0); let dv = ab * h - ap; let d2 = max(dot(dv, dv), 1e-8);
    let reach = r * 7.0;
    if (d2 < reach * reach) {
      let d = sqrt(d2); let dir = dv / d; let s2 = min(r * r / d2, 1.0); let s = sqrt(s2); let c = dot(n, dir);
      let cs = clamp((c + s) / (1.0 + s), 0.0, 1.0);
      let ext = 1.0 + 0.6 * min(sqrt(l2) / (2.0 * max(d, r)), 1.5);
      let o = clamp(s2 * mix(max(c, 0.0), cs, 0.5) * ext, 0.0, 0.95) * (1.0 - smoothstep(reach * 0.6, reach, d));
      keep *= 1.0 - o * 0.7; mx = max(mx, o);
      contact = max(contact, exp(-max(d - r - 0.004, 0.0) / ((0.022 + r * 0.5) * select(1.0, frame.fm[14].x, r < 0.04 && B.w < 0.0))));
    }
    // closest approach of the ray D from p to the capsule; capsules are sorted by size, thin ones barely show in a soft shadow
    if (f32(i) >= frame.fm[9].y) { if (dC > FC[0].w) { break; } continue; }
    let b = dot(D, ab); let dd = dot(D, ap); let e = dot(ab, ap); let den = l2 - b * b;
    let t2 = clamp(select(0.0, (e - b * dd) / den, den > 1e-6), 0.0, 1.0);
    let q = A.xyz + ab * t2 - p; let t1 = dot(q, D);
    if (t1 > -r && t1 < frame.fm[12].w) {
      let rr = r * frame.fm[13].y; let dist = length(q - D * max(t1, 0.0)); let pen = 0.015 + max(t1, 0.0) * frame.fm[12].z;
      let k = (1.0 - smoothstep(rr - pen, rr + pen, dist)) * min(1.0, (rr + 0.01) / (pen + 0.01) * 0.8 + 0.2) * (1.0 - smoothstep(0.35 * frame.fm[12].w, frame.fm[12].w, t1));
      cast1 = max(cast1, k); castS += k;
    }
  }
  return vec3f(clamp(max(mx, 1.0 - keep), 0.0, 1.0), contact, clamp(mix(cast1, min(castS * 0.6, 1.0), frame.fm[9].w), 0.0, 1.0));
}
fn foxOcc(p: vec3f, n: vec3f, onFox: bool) -> vec3f {
  if (!onFox && frame.fm[0].w > 0.0) { return foxCast(p, n); }
  let cnt = i32(FC[1].x);
  let range = FC[2].z;
  if (cnt == 0 || length(p - FC[0].xyz) > FC[0].w + range) { return vec3f(0.0); }
  var keep = 1.0; var mx = 0.0; var contact = 0.0;
  for (var i = 0; i < cnt; i++) {
    let A = FC[4 + i * 2]; let B = FC[5 + i * 2];
    let r = A.w;
    let ab = B.xyz - A.xyz;
    let l2 = max(dot(ab, ab), 1e-8);
    let ap = p - A.xyz;
    let h = clamp(dot(ap, ab) / l2, 0.0, 1.0);
    let dv = ab * h - ap;
    let d2 = dot(dv, dv);
    let reach = r * 7.0;
    if (d2 > reach * reach) { continue; }
    let d = sqrt(max(d2, 1e-8));
    let dir = dv / d;
    var w = 1.0;
    if (onFox) {
      if (B.w < 0.0 && r < 0.03) { contact = max(contact, 1.0 - smoothstep(r, r + 0.02, d)); }
      w = smoothstep(r * 0.85, max(abs(B.w), r) * 1.1 + 0.01, d); if (w <= 0.0) { continue; }
    }
    let s2 = min(r * r / d2, 1.0);
    let s = sqrt(s2);
    // cosine-weighted share of the hemisphere covered by a sphere, with a soft horizon
    let c = dot(n, dir);
    let cs = clamp((c + s) / (1.0 + s), 0.0, 1.0);
    // a capsule covers more than the sphere at its nearest point
    let ext = 1.0 + 0.6 * min(sqrt(l2) / (2.0 * max(d, r)), 1.5);
    let fade = 1.0 - smoothstep(reach * 0.6, reach, d);
    let o = clamp(s2 * mix(max(c, 0.0), cs, 0.5) * ext, 0.0, 0.95) * w * fade;
    keep *= 1.0 - o * 0.7;
    mx = max(mx, o);
    if (!onFox) {
      let gap = max(d - r, 0.0);
      contact = max(contact, exp(-max(gap - 0.004, 0.0) / (0.022 + r * 0.5)));
    }
  }
  let occ = clamp(max(mx, 1.0 - keep), 0.0, 1.0);
  return vec3f(occ, contact, 0.0);
}
`;
