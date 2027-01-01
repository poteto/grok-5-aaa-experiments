export function overhang(fox, caps) {
  const R = fox?.rest;
  if (!R?.data || !R.vertexCount || !caps.length) return null;
  const D = R.data,
    st = fox.skin?.stride || 20,
    lay = fox.skin?.layout || {},
    oP = lay.position ?? 0,
    oF = lay.furLength ?? 3;
  const C = caps.map((c) => {
    const u = [0, 1, 2].map((k) => c.b[k] - c.a[k]);
    return [
      c.a[0],
      c.a[1],
      c.a[2],
      ...u,
      1 / Math.max(u[0] * u[0] + u[1] * u[1] + u[2] * u[2], 1e-8),
      Math.max(c.r, Math.abs(c.skinR + c.fur)),
    ];
  });
  const out = new Float32Array(caps.length);
  for (let v = 0; v < R.vertexCount; v++) {
    const o = v * st,
      x = D[o + oP],
      y = D[o + oP + 1],
      z = D[o + oP + 2];
    let best = 1e9,
      at = 0;
    for (let i = 0; i < C.length; i++) {
      const c = C[i],
        px = x - c[0],
        py = y - c[1],
        pz = z - c[2];
      const t = Math.min(1, Math.max(0, (px * c[3] + py * c[4] + pz * c[5]) * c[6]));
      const dx = px - c[3] * t,
        dy = py - c[4] * t,
        dz = pz - c[5] * t,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) - c[7];
      if (d < best) {
        best = d;
        at = i;
      }
    }
    out[at] = Math.max(out[at], best + (D[o + oF] || 0));
  }
  return out.every(Number.isFinite) ? out : null;
}

const PUSH =
  /for \(var it = 0; it < (\d+); it\+\+\) \{ for \(var i = 0u; i < n; i\+\+\) \{\s*let A = u\.caps\[i \* 3u\]; let w = p - segNear\(p, A\.xyz, u\.caps\[i \* 3u \+ 1u\]\.xyz\); let l = length\(w\); let r = A\.w \+ ([0-9.]+);\s*if \(l < r\) \{ p \+= w \/ max\(l, 1e-4\) \* \(r - l\); \} \} \}/;
const NEAR =
  /for \(var i = li; i < n; i \+= (\d+)u\) \{\s*let A = u\.caps\[i \* 3u\];\s*if \(distance\(p, segNear\(p, A\.xyz, u\.caps\[i \* 3u \+ 1u\]\.xyz\)\) - A\.w < ([0-9.]+)\) \{ nearC\[atomicAdd\(&nNear, 1u\)\] = i; \}\s*\}/;
const VIS =
  /let c = nearC\[i\]; let A = u\.caps\[c \* 3u\];\s*let t = capHit\(o, d, A\.xyz, u\.caps\[c \* 3u \+ 1u\]\.xyz, A\.w \* ([0-9.]+)\);/;
const RAY = /let i = li \* K \+ k;/;

export function leanBody(code, G, apply) {
  const P = PUSH.exec(code),
    Q = NEAR.exec(code),
    V = VIS.exec(code);
  if (!P || !Q || !V || !RAY.test(code) || !code.includes('fn bodyVisT(') || !/p\.y = max\(p\.y, gy\);/.test(code))
    return null;
  const L = +Q[1],
    its = +P[1],
    pad = +P[2];
  if (
    L !== G.BR ||
    G.MAXC > 62 ||
    (code.match(/bodyVisT\(/g) || []).length !== (code.match(/bodyVisT\(p,/g) || []).length + 1
  )
    return null;
  if (/\bp(\.\w+)?\s*[-+*]?=[^=]/.test(code.slice(code.indexOf(Q[0])))) return null;
  const lean = /wp \+ n \* ([0-9.]+) - tu\.bx\.xyz/.exec(apply || '');
  const reads = (apply || '').match(/tBodyAt\(/g)?.length || 0;
  const cull = !!lean && reads === 3 && (apply.match(/\btBody\b/g) || []).length === 2;
  const e = (2 * G.BS + (cull ? +lean[1] : 0) + 0.03).toFixed(4);
  const f = (v) => (+v).toFixed(4);
  const decl = `var<workgroup> spS: array<vec4f, ${G.MAXC}>; var<workgroup> spM: array<atomic<u32>, 2>; var<workgroup> spU: vec4u;
`;
  const head = `let sp0 = u.bx.xyz + (vec3f(wg) + 0.5) * u.bx.w;
  // lookups beyond the box read its outer probes
  let spLo = select(vec3f(1.0), vec3f(0.0), wg == vec3u(0u)); let spHi = select(vec3f(1.0), vec3f(0.0), wg == vec3u(${G.BX - 1}u, ${G.BY - 1}u, ${G.BZ - 1}u));
  for (var i = li; i < n; i += ${L}u) {
    let A = u.caps[i * 3u]; let B = u.caps[i * 3u + 1u].xyz; let C = u.caps[i * 3u + 2u];
    let v = segNear(sp0, A.xyz, B) - sp0; let w = abs(v) * select(spLo, spHi, v > vec3f(0.0));
    if (max(w.x, max(w.y, w.z)) < A.w + C.x + C.y + ${e}) { atomicOr(&spM[0], 0x80000000u); }
    // capsules that can still touch the probe after earlier ones moved it
    if (distance(p, segNear(p, A.xyz, B)) < A.w + ${f(pad + 0.25)}) { atomicOr(&spM[select(0u, 1u, i >= 31u)], 1u << (i % 31u)); }
  }
  workgroupBarrier();
  if (li == 0u) { spU = vec4u(atomicLoad(&spM[0]), atomicLoad(&spM[1]), 0u, 0u); }
  let spm = workgroupUniformLoad(&spU);
  ${
    cull
      ? `if ((spm.x & 0x80000000u) == 0u) {
    if (li == 0u) { textureStore(dst, vec3i(wg), vec4f(0.0)); textureStore(dst, vec3i(wg) + vec3i(${G.BX}, 0, 0), vec4f(0.0, 1.0, 1.0, 1.0)); }
    return;
  }`
      : ''
  }
  let spq = p;
  for (var it = 0; it < ${its}; it++) { for (var h = 0u; h < 2u; h++) {
    var bits = select(spm.y, spm.x & 0x7fffffffu, h == 0u);
    while (bits != 0u) {
      let i = firstTrailingBit(bits) + h * 31u; bits &= bits - 1u;
      let A = u.caps[i * 3u]; let w = p - segNear(p, A.xyz, u.caps[i * 3u + 1u].xyz); let l = length(w); let r = A.w + ${P[2]};
      if (l < r) { p += w / max(l, 1e-4) * (r - l); }
    } } }
  if (distance(p, spq) > 0.25) { p = spq; ${P[0]} }`;
  const near = `for (var i = li; i < n; i += ${L}u) {
    let A = u.caps[i * 3u]; let B = u.caps[i * 3u + 1u].xyz;
    if (distance(p, segNear(p, A.xyz, B)) - A.w < ${Q[2]}) {
      let j = atomicAdd(&nNear, 1u); nearC[j] = i;
      let rr = length(B - A.xyz) * 0.5 + A.w * ${V[1]} + 0.002; spS[j] = vec4f((A.xyz + B) * 0.5 - p, rr * rr);
    }
  }`;
  const vis = `let S = spS[i]; let tv = dot(S.xyz, d); let dd = dot(S.xyz, S.xyz);
    if (dd - tv * tv > S.w || (tv < 0.0 && dd > S.w)) { continue; }
    ${V[0]}`;
  return code
    .replace('fn bodyVisT(', () => decl + 'fn bodyVisT(')
    .replace(P[0], () => head)
    .replace(Q[0], () => near)
    .replace(V[0], () => vis)
    .replace(RAY, `let i = k * ${L}u + li;`);
}
