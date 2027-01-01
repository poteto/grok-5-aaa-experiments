import { f, v3 } from './kit/src/gpu.js';

export function pourJetBox(J, D) {
  const at = (t) => [J.at[0] + J.v0[0] * t, J.at[1] + J.v0[1] * t - 4.905 * t * t, J.at[2] + J.v0[2] * t];
  const pts = Array.from({ length: 13 }, (_, i) => at((J.time * i) / 12)),
    end = pts[12];
  const pad = J.r * 2.6,
    pr = Math.min(0.3, J.r * 3.2);
  const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])) - pad),
    hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) + pad);
  lo[0] = Math.min(lo[0], end[0] - pr * 1.1);
  lo[2] = Math.min(lo[2], end[2] - pr * 1.1, D.z - pr);
  hi[0] = Math.max(hi[0], end[0] + pr, D.run);
  hi[2] = Math.max(hi[2], end[2] + pr * 1.1, D.z + pr);
  lo[1] = end[1] - 0.12;
  return { lo, hi, end, pr };
}

function jetCode(J, D) {
  const head = `struct Jet { c: vec3f, a: f32, t: f32, m: vec2f };\n`;
  if (!J)
    return head + `fn jet(ro: vec3f, rd: vec3f, tmax: f32, bg: vec3f) -> Jet { var o: Jet; o.t = -1.0; return o; }\n`;
  const { lo, hi, end, pr } = pourJetBox(J, D);
  const vh = Math.hypot(J.v0[0], J.v0[2]),
    dir = [J.v0[0] / vh, 0, J.v0[2] / vh];
  return (
    head +
    /* wgsl */ `
const JAT = ${v3(J.at)}; const JV0 = ${v3(J.v0)}; const JT = ${f(J.time)}; const JR = ${f(J.r)}; const JEND = ${v3(end)};
const JDIR = ${v3(dir)}; const JLO = ${v3(lo)}; const JHI = ${v3(hi)}; const JPR = ${f(pr)}; const JMH = ${f(J.r * 1.25)};
fn jAt(t: f32) -> vec3f { return JAT + JV0 * t - vec3f(0.0, 4.905 * t * t, 0.0); }
fn jV(t: f32) -> vec3f { return JV0 - vec3f(0.0, 9.81 * t, 0.0); }

fn jSeek(ro: vec3f, rd: vec3f) -> vec3f {
  var best = vec3f(0.0, 0.0, 1e3);
  var a = jAt(0.0);
  let N = 20;
  for (var i = 0; i < N; i++) {
    let t0 = JT * f32(i) / f32(N); let t1 = JT * f32(i + 1) / f32(N);
    let b = jAt(t1); let d = b - a; let w = ro - a;
    let dd = dot(d, d); let dr = dot(d, rd); let den = max(dd - dr * dr, 1e-8);
    let u = clamp((dot(d, w) - dr * dot(rd, w)) / den, 0.0, 1.0);
    let q = a + d * u; let s = dot(q - ro, rd); let g = length(ro + rd * s - q);
    if (g < best.z) { best = vec3f(s, mix(t0, t1, u), g); }
    a = b;
  }
  return best;
}
fn jRad(u: f32) -> f32 {
  return JR * F.mvp[0].x * mix(0.55, 0.95, smoothstep(0.0, 0.25, u)) * (1.0 + 0.1 * smoothstep(0.5, 1.0, u));
}

fn jMound(xz: vec2f) -> vec3f {
  let d = xz - JEND.xz;
  let len = max(FRUN - JEND.x, 0.1);
  let u = clamp(d.x / len, 0.0, 1.0);
  let across = xz.y - mix(JEND.z, HLIP.z, u);
  let hw = mix(JPR * 0.95, FW * 1.0, smoothstep(0.1, 0.8, u));
  let inRun = smoothstep(-0.1, 0.15, d.x) * (1.0 - smoothstep(0.75, 1.0, u));
  let lane = (1.0 - smoothstep(0.3, 1.1, abs(across) / hw)) * inRun;
  let r = length(d * vec2f(select(1.0, 0.8, d.x > 0.0), 1.0)) / JPR;
  if (r > 1.0 && lane <= 0.0) { return vec3f(0.0); }
  let od = d / (length(d) + 0.02);
  let vel = mix(vec3f(od.x, 0.0, od.y) * 0.5, vec3f(1.1, 0.0, 0.0), smoothstep(0.0, 0.25, d.x));
  let fl = flow(vec3f(d.x * 0.6, 0.0, d.y), vec3f(vel.x * 0.6, 0.0, vel.z), 1.0 / lrate(2.0), 0.0);
  let n = fnoiseC(fl, 3.2, 0.5); let n2 = fnoiseC(fl, 7.0, 0.0);
  let an = atan2(d.y, d.x);
  let heave = 0.9 + 0.12 * sin(an * 3.0 + now() * 6.2832 * lrate(1.6)) + 0.08 * sin(an * 5.0 - now() * 6.2832 * lrate(2.3));
  let k = (1.0 - smoothstep(0.2, 0.95, r + n.x * 0.2)) * (1.0 - smoothstep(0.8, 1.0, r));
  let hm = k * k * (1.6 - 0.6 * k) * JMH * F.mvp[0].w * heave * clamp(0.85 + n.z * 0.7 + n2.x * 0.3, 0.5, 1.15);
  let cm = saturate((1.0 - smoothstep(0.35, 1.0, r)) * 1.6 + (n.z + n2.z * 0.7) * 1.2 - 0.25) * (1.0 - smoothstep(0.75, 1.0, r));
  let sw = fSwell(xz);
  let hr = lane * (F.mvp[1].x * (1.0 - 0.3 * u) + sw * F.mvp[1].w + 0.015 + clamp(n.z, -0.4, 0.4) * 0.03) - fDrop(xz.x) - 0.04 * smoothstep(0.7, 1.0, u);
  let cr = saturate(lane * 1.8 + n.z * 0.6 * lane * (1.0 - lane) * 4.0);
  let fr = mix(0.95, 0.5, smoothstep(0.0, 0.6, u));
  return vec3f(max(hm, hr), max(cm, cr), max(fr, (1.0 - smoothstep(0.3, 0.8, r)) * 0.95));
}
fn jLight(Ns: vec3f, N: vec3f, V: vec3f, rd: vec3f, tex: f32, deep: f32, froth: f32, fine: f32, groove: f32, tau: f32, bg: vec3f, wet: f32) -> vec3f {
  let Ts = exp(-tau);
  wAt(0.8);
  let sgn = sign(dot(SUN, F.right.xyz) + 0.01);
  let key = normalize(SUN + F.right.xyz * 0.3 * sgn + vec3f(0, 0.3, 0) - F.fwd.xyz * 0.45);
  let rdT = refract(rd, N, 1.0 / 1.333);
  var src = wBody(max(tau, 2.0), rdT, normalize(mix(Ns, normalize(V + vec3f(0, 0.4, 0)), 0.7)), 1.0, 0.0);
  let lam = saturate(dot(Ns, key) * 0.6 + 0.48 + tex * 0.14);
  src *= mix(1.0, (0.52 + 0.85 * lam * lam + 0.2 * lam) * (0.85 + 0.3 * (Ns.y * 0.5 + 0.5)), saturate(F.k14.z));
  src *= clamp(1.0 + ((dot(N, key) - dot(Ns, key)) + (deep - 0.45) * 0.5 * froth + fine * 0.18) * u_conW(), 0.5, 1.6) * F.k0.z * F.k17.w * F.mvp[0].z;
  let back = min(neutral(bg, 0.4), vec3f(0.3)) * 0.5 + neutral(env(reflect(rdT, -N), 2.5), 0.4) * 0.2;
  let glass = 1.0 - froth * (1.0 - Ts);
  let Fr = min(wReflect(N, V, 0.1) * F.k6.w, 0.6) * mix(0.3, 0.6, glass);
  var col = mix(src * (1.0 - Ts) + Ts * back, reflEnv(reflect(rd, N), F.k7.z + 1.0 + froth * 2.0), Fr);
  let hv = normalize(normalize(F.right.xyz * 0.4 * sgn + F.up.xyz * 0.5 - F.fwd.xyz * 0.75) + V);
  let nh = saturate(dot(N, hv));
  col += SUNC * (pow(nh, 10.0) * 0.1 + pow(nh, 40.0) * 0.7) * saturate(0.5 + groove * 0.5 + fine * 0.4) * u_wetW() * wet;
  col += (SUNC * 0.5 + SKYC * 0.8) * smoothstep(0.9, 1.4, groove + 0.4 * sin(groove * 3.0)) * smoothstep(0.2, 0.9, dot(Ns, hv) + 0.3) * glass * u_glintW() * wet;
  return col;
}
fn jet(ro: vec3f, rd: vec3f, tmax: f32, bg: vec3f) -> Jet {
  var o: Jet; o.t = -1.0; o.a = 0.0; o.c = vec3f(0.0); o.m = vec2f(0.0);
  if (F.mvp[0].x <= 0.0) { return o; }
  let bx = boxHit(ro, rd, JLO, JHI);
  if (bx.y <= max(bx.x, 0.0) || bx.x > tmax + 0.05) { return o; }
  let V = -rd;
  let s = u_tsc() * 1.25;
  var C = vec3f(0.0); var A = 0.0; var T = 1e9;

  let mb = boxHit(ro, rd, vec3f(JEND.x - JPR, JEND.y - 0.1, min(JEND.z, HLIP.z) - JPR), vec3f(max(FRUN, JEND.x + JPR), JEND.y + JMH * F.mvp[0].w * 1.6, max(JEND.z, HLIP.z) + JPR));
  if (mb.y > max(mb.x, 0.0) && mb.x < tmax + 0.08) {
    let t0 = max(mb.x, 0.0); let t1 = mb.y; let nS = 16; let st = (t1 - t0) / f32(nS);
    var tm = t0; var hit = false; var a0 = t0; var a1 = t0; var nb = 0; var ns = 0;
    var mc = vec3f(0.0); var hh = vec4f(0.0); let e = 0.02;
    for (var i = 0; i < 26; i++) {
      var q = ro + rd * tm;
      if (ns == 1) { q.x += e; } else if (ns == 2) { q.x -= e; } else if (ns == 3) { q.z += e; } else if (ns == 4) { q.z -= e; }
      let s4 = jMound(q.xz);
      if (ns > 0) { hh[ns - 1] = s4.x; ns++; if (ns > 4) { break; } continue; }
      let under = s4.y > 0.01 && q.y - JEND.y < s4.x;
      if (!hit) {
        if (under) { hit = true; mc = s4; a0 = max(tm - st, t0); a1 = tm; tm = 0.5 * (a0 + a1); }
        else { if (i >= nS) { break; } tm += st; }
      } else {
        if (under) { a1 = tm; mc = s4; } else { a0 = tm; }
        nb++;
        if (nb < 3) { tm = 0.5 * (a0 + a1); } else { tm = a1; ns = 1; if (tm > tmax + 0.12) { hit = false; break; } }
      }
    }
    if (hit) {
      let q = ro + rd * tm;
      if (mc.y > 0.01) {
        let hx = hh.x - hh.y; let hz = hh.z - hh.w;
        let Ns = normalize(vec3f(-hx, 2.0 * e + 0.01, -hz));
        let d = q.xz - JEND.xz; let od = d / (length(d) + 0.03);
        let vel = mix(vec3f(od.x * 0.5 + 0.2, 0.2, od.y * 0.5), vec3f(1.1, 0.0, 0.0), smoothstep(0.0, 0.25, d.x));
        let fl = flow(q * vec3f(0.6, 1.0, 1.0), vel * vec3f(0.6, 1.0, 1.0), 1.0 / lrate(2.5), 0.0);
        let n1 = fnoiseC(fl, 5.0, 0.0); let n2 = fnoiseC(fl, 11.0, 0.0);
        let tex = n1.z * 2.2 + n1.x * 1.8 + n2.z * 1.2;
        let N = normalize(Ns + vec3f(n1.x, 0.0, n1.y) * 1.6 + vec3f(n2.x, 0.0, n2.y) * 0.8);
        let th = (0.5 - mc.z * F.mvp[1].z) * 2.8;
        let froth = smoothstep(th - 0.2, th + 0.2, tex);
        let a = saturate(mc.y * (0.8 + 0.3 * froth));
        C = jLight(Ns, N, V, rd, tex, smoothstep(th, th + 1.2, tex), froth, n2.z * 1.8, n1.y * 2.5, mix(0.8, 3.0, froth), bg, 0.7) * a * 1.1;
        A = a; T = tm;
      }
    }
  }

  let sk = jSeek(ro, rd);
  let tj = sk.y; let u = tj / JT;
  let c0p = jAt(tj); let v = jV(tj); let fd = normalize(v);
  let side = normalize(cross(JDIR, vec3f(0, 1, 0))); let fwdN = cross(side, fd);
  let loose = smoothstep(0.3, 1.0, u);
  let sw = mtex(vec3f(0.3, (now() - tj) * MSCALE, 0.7), 1.3, 1.6, 0.11);
  let c = c0p;
  var q0 = ro + rd * sk.x; let off0 = q0 - c; let perp = length(off0 - fd * dot(off0, fd));
  let R = jRad(u) * (1.0 + clamp(sw.z * 0.8, -0.08, 0.12) * loose);
  let foot = sk.x * 2.0 * F.right.w * F.k3.w;
  if (perp < R * 2.2 + foot * 2.0 && sk.x < tmax + 0.25) {
    let chord = 2.0 * sqrt(max(R * R - perp * perp, 0.0));
    let tb = sk.x - chord * 0.5;
    let p = ro + rd * tb; let off = p - c;
    let Ns = normalize(off - fd * dot(off, fd) * 0.8 + vec3f(0.0, 1e-4, 0.0));
    let m = vec3f(dot(off, fwdN) * 1.2, (now() - tj) * MSCALE, dot(off, side) * 1.2);
    let c0 = clumpAt(m * vec3f(1.25, 1.0, 1.25));
    let f1 = stex(m, 3.5 * s, 1.4, 0.2); let f0 = stex(m, 2.0 * s, 2.2, 0.45); let f2 = stex(m, 6.5 * s, 1.2, 0.7);
    let fine = f1.z * 1.6 + f1.x * 1.2 + f2.x * 1.2; let groove = f0.y * 2.6 + f0.x * 1.6 + f1.y * 1.0;
    let tex = c0 * 1.1 + fine * 0.35;
    let W = mix(0.3, 0.74, smoothstep(0.1, 0.8, u)) * F.mvp[0].y;
    let th = (0.5 - W) * 2.8;
    let froth = smoothstep(th - 0.15, th + 0.15, tex);
    let deep = smoothstep(th, th + 1.2, tex);
    let T1 = normalize(cross(fd, Ns) + vec3f(1e-4)); let T2 = cross(Ns, T1);
    let rel = (T1 * (f1.x + groove * 0.2) + T2 * f1.y) * 2.6 + T1 * c0 * 0.3 * loose;
    let N = normalize(Ns + rel * 0.55);
    let bodyT = 1.0 - exp(-chord / 0.03);
    let tau = mix(0.35 * bodyT + 0.1, F.k15.w * u_body() * (0.5 + 0.5 * deep) * mix(0.6, 1.0, bodyT), froth);
    let col = jLight(Ns, N, V, rd, tex, deep, froth, fine, groove, tau, bg, 1.0);
    let soft = max(0.004, foot * 1.0);
    let edgeD = R - perp + clamp(tex, -1.2, 1.3) * R * (0.03 + 0.2 * loose);
    var a = smoothstep(-soft, soft, edgeD);
    let fr = stex(m * vec3f(1.0, 0.8, 1.0), 4.5 * s, 3.0, 0.33);
    let fray = smoothstep(0.9, 1.5, fr.y * 2.6 + fr.x * 1.6 + c0 * 0.5 - (perp / R - 1.0) * 1.7) * loose * (1.0 - smoothstep(1.35, 1.9, perp / R));
    let a2 = max(a, fray * 0.7);
    let col2 = mix((SUNC * WSUN * 0.4 + SKYC * WSKY * 0.8) * F.k0.z * F.mvp[0].z, col, a);
    let k = a2 * smoothstep(-0.04, 0.01, dot(p - JAT, JDIR)) * (1.0 - smoothstep(0.93, 1.0, u + tex * 0.02));
    if (k > 0.0) {
      if (tb < T + 0.03 || A <= 0.0) { C = col2 * k + C * (1.0 - k); } else { C = C + col2 * k * (1.0 - A); }
      A = A + k * (1.0 - A);
      if (k > 0.5) {
        T = tb; let s0 = toScreen(p); let s1 = toScreen(p + v * 0.01); o.m = (s1.xy - s0.xy) * 100.0 * 0.6;
      }
    }
  }

  let pn = normalize(vec3f(F.fwd.x, 0.0, F.fwd.z) + vec3f(1e-4, 0.0, 0.0));
  let dn = dot(rd, pn);
  if (dn > 0.1) {
    let ts = dot(JEND - pn * JR * 0.8 - ro, pn) / dn; let q = ro + rd * ts;
    let l = vec2f(dot(q - JEND, vec3f(-pn.z, 0.0, pn.x)), q.y - JEND.y);
    let reachS = JPR * 1.1;
    if (ts > 0.0 && ts < tmax + 0.05 && abs(l.x) < reachS && l.y > 0.0 && l.y < reachS) {
      var sp = 0.0;
      for (var i = 0; i < 10; i++) {
        let hi = hash3(vec3u(u32(i), 3u, 51u));
        let rate = lrate(2.2 + 1.5 * hi.x); let ph = now() * rate + hi.y * 9.0;
        let cyc = u32(floor(ph)) % u32(max(round(rate * max(HLOOP, 1000.0)), 1.0));
        let hc = hash3(vec3u(u32(i), cyc, 77u));
        let age = fract(ph) / rate; let sx = (hc.x - 0.5) * 2.0;
        let vel = vec2f(sx * 0.6, 0.6 + 0.6 * hc.y);
        let q2 = vec2f(sx * JR, JMH * 0.5) + vel * age - vec2f(0.0, 4.905 * age * age);
        let vv = normalize(vel - vec2f(0.0, 9.81 * age));
        let dl = l - q2; let al = dot(dl, vv); let ac = dot(dl, vec2f(-vv.y, vv.x));
        let rr = max(0.003 + 0.002 * hc.z, foot * 0.7);
        sp = max(sp, (1.0 - smoothstep(rr * 0.2, rr, length(vec2f(ac, max(abs(al) - 0.004, 0.0))))) * step(0.0, q2.y) * (1.0 - smoothstep(reachS * 0.6, reachS, abs(q2.x))));
      }
      let k = sp * 0.4 * min(1.0, 0.005 / max(foot * 0.7, 0.001));
      C = (SUNC * WSUN * 0.5 + SKYC * WSKY * 0.8) * F.k0.z * k + C * (1.0 - k); A = A + k * (1.0 - A);
    }
  }
  if (A > 0.002) { o.c = C / A; o.a = saturate(A); o.t = select(T, sk.x, T > 1e8); }
  return o;
}
`
  );
}

function feedCode(D) {
  return /* wgsl */ `
const FX0 = ${f(D.x0)}; const FW = ${f(D.w)}; const FRUN = ${f(D.run)}; const FSURF = ${f(D.surf)}; const FDROP = ${f(D.drop)};

fn fDrop(x: f32) -> f32 { let u = saturate((x - (HLIP.x - 0.4)) / 0.4); return FDROP * u * u; }
fn fSwell(xz: vec2f) -> f32 {
  let ph = now() * 6.2832 * lrate(2.4) - xz.x * 22.0 + sin(xz.y * 14.0) * 0.8;
  return sin(ph) * 0.6 + sin(now() * 6.2832 * lrate(3.3) - xz.x * 31.0 - xz.y * 17.0 + 1.0) * 0.4;
}

fn fIn(p: vec3f) -> f32 {
  return (1.0 - smoothstep(HLIP.x - 0.32, HLIP.x, p.x)) * smoothstep(HLIP.y - 0.25, HLIP.y - 0.1, p.y);
}
fn fAt(p: vec3f) -> vec3f {
  let k = fIn(p);
  if (k <= 0.0) { return p; }
  let s = p.z - HLIP.z; let u = abs(s) / FW; let y0 = FSURF - fDrop(p.x);
  let top = smoothstep(y0 - 0.12, y0 - 0.01, p.y);
  let mid = 1.0 - smoothstep(0.4, 1.0, u);
  let up = max(F.mvp[1].x + fSwell(p.xz) * F.mvp[1].w, 0.0) * k * top * mid;
  let e = 1.0 - smoothstep(FX0, FX0 + 0.12, p.x);
  return vec3f(p.x, p.y + up - 0.04 * e * top, p.z + s * 0.1 * e * top);
}

fn fFroth(p: vec3f, m: vec3f, W: f32) -> f32 {
  let k = (1.0 - smoothstep(HLIP.x - 0.35, HLIP.x + 0.02, p.x)) * smoothstep(HLIP.y - 0.25, HLIP.y - 0.1, p.y);
  let kb = F.mvp[2].x * (1.0 - smoothstep(0.0, 0.3, HLIP.y + 0.1 - p.y));
  if (k + kb <= 0.0) { return W; }
  let ln = mtex(vec3f(0.0, m.y, p.z), 5.0, 4.0, 0.77); let ln2 = mtex(vec3f(0.4, m.y, p.z), 11.0, 3.0, 0.19);
  let lane = smoothstep(-0.05, 0.2, ln.x + ln.z * 0.6 + ln2.x * 0.5 + (abs(p.z - HLIP.z) / FW - 0.5) * 0.3);
  return max(W, mix(W, 0.3 + 0.45 * lane, saturate(k * F.mvp[1].z + kb * 0.6)));
}
`;
}

const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('pour: kit shader changed near ' + a.slice(0, 40));
  return s.split(a).join(b);
};

export function pourFeed(J, D) {
  const shared = feedCode(D),
    drawn = jetCode(J, D);
  return (code, label) => {
    const B = 'fn bulkAt(p: vec3f, v: vec3f) -> vec3f {';
    if (!code.includes(B)) return code;
    let s = sub(code, B, shared + 'fn bulkAt(p0: vec3f, v: vec3f) -> vec3f {\n  let p = fAt(p0);');
    if (label === 'pclass') {
      const cw = f(Math.max(0.14, D.w + 0.01));
      s = sub(
        s,
        'step(LIPP.y - 0.12 + max(LIPP.x - p.x, 0.0) * 0.3, p.y) * (1.0 - smoothstep(0.14, 0.18,',
        `step(LIPP.y - 0.12 + min(max(LIPP.x - p.x, 0.0) * 0.3, ${f(Math.max(0, D.floor - D.lipY + 0.1))}), p.y) * (1.0 - smoothstep(${cw}, ${f(+cw + 0.04)},`,
      );
      s = sub(
        s,
        'keep *= smoothstep(0.0, 0.06, p.x - ORIG.x);',
        'keep *= smoothstep(0.0, 0.06, p.x - ORIG.x);\n  if (p.y > LIPP.y - 0.2) { keep *= smoothstep(FX0 - 0.06, FX0, p.x); }',
      );
      s = sub(
        s,
        'if (s.z > sz + 0.02) { return; }\n  let id',
        'if (s.z > sz + 0.02 + F.mvp[1].y * chute) { return; }\n  let id',
      );
    }
    if (label === 'march') {
      s = sub(s, '@fragment fn fs(', drawn + '@fragment fn fs(');
      s = sub(
        s,
        'if (tP > tmax + 0.005) { tP = -1.0; }',
        'if (tP > tmax + 0.005 + F.mvp[1].y * inTrough(ro + rd * tP)) { tP = -1.0; }',
      );
      s = sub(s, 'W = mix(W, 0.8, churnW);', 'W = fFroth(p, m, mix(W, 0.8, churnW));');
      s = sub(
        s,
        'fallC *= mix(1.0, mix(0.35, 1.0, smoothstep(MOUTH - 0.12, MOUTH + 0.12, p.x)), OPENT * trough);',
        'fallC *= mix(1.0, mix(0.35, 1.0, smoothstep(MOUTH - 0.12, MOUTH + 0.12, p.x)), OPENT * trough * u_mouth());',
      );
      s = sub(
        s,
        'needBack = cover < 0.98;',
        'cover *= mix(1.0, smoothstep(FX0 - 0.02, FX0 + 0.12, p.x + tex * 0.03 - abs(p.z - HLIP.z) * 0.3), step(HLIP.y - 0.2, p.y));\n    needBack = cover < 0.98;',
      );
      s = sub(
        s,
        'col = col * ch.T1 + ch.L1;',
        `let jt = jet(ro, rd, tmax, bg);
  let jBack = jt.a > 0.0 && tP > 0.0 && jt.t > tP - 0.03;
  if (jBack) { col = mix(col, jt.c, jt.a); alpha = mix(alpha, 1.0, jt.a); }
  col = col * ch.T1 + ch.L1;`,
      );
      s = sub(
        s,
        'o.c = vec4f(col * ch.T0 + ch.L0, 1.0);',
        `if (jt.a > 0.0) {
    if (!jBack) { col = mix(col, jt.c, jt.a); alpha = mix(alpha, 1.0, jt.a); }
    if (jt.a > 0.5 && (!jBack || cover < 0.5)) { o.z = vec4f(jt.t, 1.0, 1.0, 1.0); o.m = vec4f(jt.m, 1.0, 1.0); }
  }
  o.c = vec4f(col * ch.T0 + ch.L0, 1.0);`,
      );
    }
    return s;
  };
}
