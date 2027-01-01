const f3 = (v) => `vec3f(${v.map((x) => (+x).toFixed(4)).join(', ')})`;
export function drawCode(sc) {
  const S = sc.S;
  return `
struct RdO { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
@group(1) @binding(0) var<storage, read> rdO: array<RdO>;
@group(1) @binding(1) var<storage, read> rdT: array<vec2f>;
const RD_F = ${f3(sc.fwd)}; const RD_R = ${f3(sc.right)};
const RD_N = ${S.n}u;
fn rdTab(row: u32, t: f32) -> vec2f {
  let x = clamp((t - ${S.t0.toFixed(2)}) * ${S.hz.toFixed(1)}, 0.0, ${(S.n - 1.01).toFixed(2)}); let k = u32(x);
  return mix(rdT[row * RD_N + k], rdT[row * RD_N + k + 1u], fract(x));
}
fn rdRot(v: vec3f, k: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
struct RdP { p: vec3f, n: vec3f };
// o.a.w: 2 cable, 4 water
fn rdPlace(o: RdO, q: vec3f, n: vec3f, u: f32, t: f32) -> RdP {
  let kind = u32(o.a.w + 0.5);
  let sw = rdTab(u32(o.e.x), t);
  if (kind == 2u) {
    // o.a.xyz, o.b.xyz ends, o.b.w sag, o.c.x radius
    let w = 4.0 * u * (1.0 - u);
    let T = normalize(o.b.xyz - o.a.xyz);
    let side = normalize(cross(T, vec3f(0.0, 1.0, 0.0)));
    let hang = rdRot(vec3f(0.0, -o.b.w * w, 0.0), T, sw.x) + T * (sw.y * o.b.w * w);
    let c = mix(o.a.xyz, o.b.xyz, u) + hang;
    let m = frame.viewProj; let fs = length(vec3f(m[0].y, m[1].y, m[2].y));
    let px = length(c - frame.camPos.xyz) * 2.0 / (fs * frame.res.y);
    let d = side * q.x + vec3f(0.0, q.y, 0.0);
    return RdP(c + d * max(o.c.x, px * 0.5), d);
  }
  // water: sw = (slosh, ripple)
  let r = length(q.xz);
  let h = sw.x * q.x + 0.004 * sw.y * sin(r * 22.0 - t * 30.0);
  return RdP(o.a.xyz + (RD_F * q.x + RD_R * q.z) * o.b.x + vec3f(0.0, h, 0.0), vec3f(0.0, 1.0, 0.0));
}
struct RdV { @location(0) q: vec4f, @location(1) n: vec4f, @location(2) c: vec4f };
struct RdF { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) n: vec3f, @location(3) c: vec4f, @location(4) q: vec4f };
@vertex fn vs(v: RdV) -> RdF {
  let o = rdO[u32(v.n.w)];
  let A = rdPlace(o, v.q.xyz, v.n.xyz, v.q.w, frameTime()); let B = rdPlace(o, v.q.xyz, v.n.xyz, v.q.w, framePrevTime());
  var e = vec4f(v.q.xyz, 0.0);
  if (o.a.w > 3.5 && o.a.w < 4.5) { let sw = rdTab(u32(o.e.x), frameTime()); e = vec4f(v.q.x, sw.x, v.q.z, sw.y); }
  return RdF(frame.viewProj * vec4f(A.p, 1.0), A.p, B.p, A.n, v.c, e);
}
@fragment fn fs(i: RdF) -> GOut {
  let V = normalize(frame.camPos.xyz - i.w); var n = normalize(i.n);
  if (dot(n, V) < 0.0) { n = -n; }
  let L = frame.sunDir.xyz; let F = field(i.w);
  var alb = i.c.rgb; var rg = 0.75; let wet = i.c.w > 1.5;
  if (wet) { // water
    let r = length(i.q.xz); let t = frameTime();
    let g = vec2f(i.q.x, i.q.z) / max(r, 0.05) * cos(r * 22.0 - t * 30.0) * 0.35 * i.q.w + vec2f(sin(i.q.x * 17.0 + t * 23.0), cos(i.q.z * 19.0 - t * 27.0)) * 0.12 * i.q.w;
    let wn = normalize(vec3f(0.0, 1.0, 0.0) - (RD_F * (g.x + i.q.y * 4.0) + RD_R * g.y));
    n = wn; alb = vec3f(0.01, 0.012, 0.01); rg = 0.08;
  }
  var sv = 0.0; if (wet || dot(n, L) > 0.0) { sv = sunVis(i.w, n); }
  let c = shadeStd(i.w, n, V, alb, rg, vec3f(0.03), sv, fieldE(F, n));
  return makeOut(c, i.w, i.pw);
}`;
}
export function packScene(sc) {
  const O = [],
    T = [],
    V = [];
  let no = 0,
    rows = 0;
  const obj = (...r) => {
    const a = new Array(20).fill(0);
    r.forEach((q, i) => q.forEach((x, j) => (a[i * 4 + j] = x)));
    O.push(...a);
    return no++;
  };
  const row = (a, b) => {
    for (let i = 0; i < a.length; i++) T.push(a[i], b[i]);
    return rows++;
  };
  const vert = (id, q, n, c, u = 0) => V.push(q[0], q[1], q[2], u, n[0], n[1], n[2], id, c[0], c[1], c[2], c[3] || 0);
  const tri = (id, a, b, c, n, col) => {
    vert(id, a, n, col);
    vert(id, b, n, col);
    vert(id, c, n, col);
  };
  const quad = (id, a, b, c, d, n, col) => {
    tri(id, a, b, c, n, col);
    tri(id, a, c, d, n, col);
  };
  for (const c of sc.cables) {
    const id = obj([...c.A, 2], [...c.B, c.sag], [c.r], [], [row(c.a, c.c)]),
      N = 20,
      col = [0.03, 0.028, 0.026];
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 4; k++) {
        const q = (j) => [Math.cos((j * Math.PI) / 2 + 0.78), Math.sin((j * Math.PI) / 2 + 0.78), 0],
          u0 = i / N,
          u1 = (i + 1) / N;
        for (const [j, u] of [
          [k, u0],
          [k + 1, u0],
          [k + 1, u1],
          [k, u0],
          [k + 1, u1],
          [k, u1],
        ])
          vert(id, q(j), [0, 1, 0], col, u);
      }
  }
  if (sc.water) {
    const w = sc.water,
      id = obj([...w.c, 4], [w.r], [], [], [row(w.sl, w.rip)]),
      col = [0, 0, 0, 2],
      n = 16,
      R = 5;
    const P = (i, j) => [(Math.cos((i / n) * 6.2832) * j) / R, 0, (Math.sin((i / n) * 6.2832) * j) / R];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < R; j++) quad(id, P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [0, 1, 0], col);
  }
  return {
    O: new Float32Array(O),
    T: new Float32Array(T.length ? T : [0, 0]),
    V: new Float32Array(V),
    count: V.length / 12,
  };
}
