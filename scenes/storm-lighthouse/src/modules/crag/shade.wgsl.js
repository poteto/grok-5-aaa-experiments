export const CRAG_SHADE = /* wgsl */ `
fn cragS(C: vec3f) -> vec3f { return 4.09712 + 4.20863 * C - sqrt(9.59217 + 41.6808 * C + 17.7126 * C * C); }
fn cragC(s: vec3f) -> vec3f { return (1.0 - s) * (1.0 - 0.139 * s) / (1.0 + 1.17 * s); }
fn cragWet(C0: vec3f, S: f32, k0: f32) -> vec3f {
  let C = clamp(C0, vec3f(0.002), vec3f(0.98));
  let s = cragS(C); let a = 1.0 - s * s;
  let k = mix(1.0, k0, saturate(S));
  let absorb = 1.0 + S * vec3f(0.05, 0.05, 0.05);
  let a2 = k * a / ((1.0 - a) * absorb + k * a);
  return cragC(sqrt(max(1.0 - a2, vec3f(0.0))));
}
fn cragFilm(C: vec3f, f: f32) -> vec3f { let K = 0.475 * 0.5; return C * mix(vec3f(1.0), (1.0 - K) / (1.0 - C * K), f); }

fn cragEF(mu: f32, r: f32) -> f32 { let m = 1.0 - mu; return (1.0 + r * m * (0.0571085289 + m * (0.491881867 + m * (-0.332181442 + m * 0.0714429953)))) / (1.0 + 0.2877934 * r); }
fn cragEON(rho: vec3f, r: f32, n: vec3f, l: vec3f, v: vec3f) -> vec3f {
  let mi = max(dot(n, l), 0.02); let mo = max(dot(n, v), 0.02);
  let s = dot(l, v) - mi * mo; let st = select(s, s / max(mi, mo), s > 0.0);
  let AF = 1.0 / (1.0 + 0.2877934 * r); let avg = AF * (1.0 + 0.0724882 * r);
  let ms = rho * avg / (1.0 - rho * (1.0 - avg));
  return AF * (1.0 + r * st) + ms * max(1e-6, 1.0 - cragEF(mo, r)) * max(1e-6, 1.0 - cragEF(mi, r)) / max(1e-6, 1.0 - avg);
}
fn cragMicro(nl: f32, V: f32) -> f32 { let c = saturate(nl / max(sqrt(max(1.0 - V, 0.0)), 0.05)); return c * c; }
fn cragBounce(A: f32, rho: vec3f) -> vec3f { return A / (1.0 - rho + rho * A); }

struct CragIn { P: vec3f, N: vec3f, dx: vec3f, dy: vec3f, ao: f32, cav: f32, tone: f32, fresh: f32, flow: f32, turf: f32, wash: f32, scale: f32, fp: f32 };
struct CragOut { alb: vec3f, n: vec3f, nc: vec3f, ao: f32, rough: f32, film: f32, filmR: f32, S: f32, turf: f32, h: f32 };

fn cragTap(l: i32, uv: vec2f, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(cragT, sampRepeat, uv, l, gx, gy); }

fn cragSurface(I: CragIn) -> CragOut {
  var o: CragOut; let P = I.P; let N = I.N; let sc = I.scale;
  let GX = vec3f(0.8809, 0.3194, -0.3492); let GN = vec3f(-0.2469, 0.9397, 0.2366); let GZ = vec3f(0.4037, -0.1223, 0.9067);
  let mac = textureSampleLevel(cragT, sampRepeat, (P.xz + P.y * vec2f(0.7, -0.4)) / (90.0 * sc), 1, 2.0);
  let an = abs(vec3f(dot(N, GX), dot(N, GN), dot(N, GZ))) + (mac.b - 0.5) * vec3f(0.2, -0.2, 0.1);
  var U = GX; var W = GN;
  if (an.y > an.x && an.y > an.z) { U = GX; W = GZ; } else if (an.x > an.z) { U = GZ; W = GN; }
  let q = vec2f(dot(P, U), dot(P, W)); let qx = vec2f(dot(I.dx, U), dot(I.dx, W)); let qy = vec2f(dot(I.dy, U), dot(I.dy, W));
  let t1 = 11.0 * sc; let t2 = 3.7 * sc;
  let A = cragTap(0, q / t1, qx / t1, qy / t1); let B = cragTap(1, q / t1, qx / t1, qy / t1);
  let A2 = cragTap(0, q / t2 + 0.37, qx / t2, qy / t2); let B2 = cragTap(1, q / t2 + 0.37, qx / t2, qy / t2);
  let zone = smoothstep(0.25, 0.75, mac.b);
  let det = mix(0.45, 1.0, zone);
  let sl = (A.xy * 2.0 - 1.0) * 0.8 * det + (A2.xy * 2.0 - 1.0) * 0.6;
  let crack = saturate(B.x * det + B2.x * 0.6);
  let cavT = (B.y - 0.5) * det + (B2.y - 0.5) * 0.6;

  let tone = saturate(I.tone + (mac.b - 0.5) * 0.35);
  var c = mix(vec3f(0.10, 0.10, 0.102), vec3f(0.165, 0.158, 0.15), tone);
  c *= (0.6 + 0.8 * mix(0.5, A.w, det) + (A2.w - 0.5) * 0.7 + (B2.w - 0.5) * 0.3) * (1.0 + cavT * 0.5) * (1.0 - crack * 0.3);
  c = mix(c, c * vec3f(1.3, 1.27, 1.22), I.fresh * 0.7);
  let up = saturate(N.y); let wall = 1.0 - smoothstep(0.5, 0.85, N.y);
  let side = select(vec2f(P.x + P.z * 0.4, -P.y), vec2f(P.z - P.x * 0.4, -P.y), abs(N.x) > abs(N.z));
  let sg = vec2f(I.fp / (14.0 * sc), I.fp / (28.0 * sc));
  let R = cragTap(3, side / (vec2f(14.0, 28.0) * sc), vec2f(sg.x, 0), vec2f(0, sg.y));
  let streak = R.x * wall; let grime = saturate(I.flow * 0.6 + R.y * wall * (0.15 + 0.6 * I.flow));
  c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.56), grime * 0.8);
  let lich = smoothstep(0.55, 0.8, B.z + (B2.w - 0.5) * 0.5) * smoothstep(10.0, 18.0, P.y) * (1.0 - I.fresh) * smoothstep(0.0, 0.6, N.y);
  c = mix(c, vec3f(0.20, 0.17, 0.09), lich * 0.35);

  let low = 1.0 - smoothstep(3.0, 13.0, P.y + (mac.b - 0.5) * 8.0 + (B.z - 0.5) * 3.0);
  let S = saturate(0.55 + 0.45 * max(max(low, I.flow), I.wash) + 0.2 * I.cav - 0.25 * saturate(-N.y));
  c = cragWet(c, S, 0.55);
  c *= mix(1.0, 0.72, low);
  let pool = smoothstep(0.75, 0.95, N.y) * smoothstep(0.55, 0.3, A.z + (B.z - 0.5) * 0.4);
  var film = saturate(max(max(I.flow * (0.35 + 0.65 * max(streak, 1.0 - wall)), I.wash * 0.8), max(pool * 0.6, low * 0.45 * (0.4 + 0.6 * streak + 0.4 * up))));
  film *= smoothstep(0.85, 1.0, S) * (1.0 - crack * 0.7);
  c = cragFilm(c, film);

  var n = normalize(N + U * sl.x + W * sl.y);
  var ao = saturate(1.0 + cavT * 0.9 - crack * 0.45);
  var rough = mix(0.85, 0.6, S);

  var tm = 0.0;
  if (I.turf > 0.02) {
    let tt = 7.0 * sc; let G = cragTap(2, P.xz / tt, I.dx.xz / tt, I.dy.xz / tt);
    let G2 = textureSampleLevel(cragT, sampRepeat, P.xz / (tt * 4.3) + 0.3, 2, 3.0);
    let m = I.turf + (G2.z - 0.5) * 0.8 + cavT * -0.5;
    let m0 = saturate((m - 0.5 + (G.z - 0.5) * 0.9) / 0.08 + 0.5);
    let m1 = saturate((m - 0.5) / 0.2 + 0.5);
    let m2 = saturate((m - 0.5) / 0.45 + 0.5);
    let dry = saturate(G.w * 0.6 + G2.w * 0.6 - 0.15);
    let base = mix(vec3f(0.036, 0.042, 0.022), vec3f(0.070, 0.064, 0.038), dry);
    let fine = (G.z - G2.z) * 1.6; let mid = (G2.z - 0.5) * 0.8;
    let rockMean = c / max(0.6 + 0.8 * mix(0.5, A.w, det), 0.3);
    c = mix(rockMean, base, m2) + (c - rockMean) * (1.0 - m0) + base * fine * m0 + base * mid * m1;
    c = max(c, vec3f(0.004));
    tm = m1;
    n = normalize(mix(n, normalize(N + vec3f(G.x * 2.0 - 1.0, 0.0, G.y * 2.0 - 1.0) * 0.8), m0));
    ao = mix(ao, saturate(0.75 + G.z * 0.5), m1); rough = mix(rough, 0.9, m1); film *= 1.0 - m1;
  }
  o.alb = c; o.n = n; o.nc = normalize(mix(N, n, 0.35)); o.ao = ao; o.rough = rough; o.film = film; o.filmR = mix(0.3, 0.45, smoothstep(0.05, 0.5, I.fp));
  o.S = S; o.turf = tm; o.h = A.z;
  return o;
}
`;
