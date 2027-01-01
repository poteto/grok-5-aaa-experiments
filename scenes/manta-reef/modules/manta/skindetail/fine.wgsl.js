export const FINE_TILE = 0.256;
export const FINE_RES = 1024;

export const FINE_WGSL = `
const FT = ${FINE_TILE.toFixed(4)};
fn ftH(c: vec2f, per: vec2f, s: f32) -> vec2f {
  let w = c - per * floor(c / per);
  var q = fract(vec3f(w.xyx) * vec3f(0.1031, 0.1030, 0.0973) + s * 0.1731);
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn ftN(uv: vec2f, per: vec2f, s: f32) -> f32 {
  let g = uv * per; let i = floor(g); let t = fract(g); let u = t * t * (3.0 - 2.0 * t);
  return mix(mix(ftH(i, per, s).x, ftH(i + vec2f(1.0, 0.0), per, s).x, u.x), mix(ftH(i + vec2f(0.0, 1.0), per, s).x, ftH(i + vec2f(1.0, 1.0), per, s).x, u.x), u.y);
}
fn ftF(uv: vec2f, per: vec2f, s: f32) -> f32 {
  return (ftN(uv, per, s) * 0.5 + ftN(uv, per * 2.0, s + 1.0) * 0.3 + ftN(uv, per * 4.0, s + 2.0) * 0.2);
}
//
fn ftCrease(uv: vec2f, n: f32, m: f32, w: f32, s: f32) -> f32 {
  let per = vec2f(n, m);
  let sway = (ftN(uv, vec2f(4.0, 4.0), s + 5.0) - 0.5) * 2.4 + (ftN(uv, vec2f(8.0, 8.0), s + 6.0) - 0.5) * 0.5;
  let x = uv.x * n + sway;
  var acc = 0.0;
  for (var k = -1; k <= 1; k++) {
    let col = floor(x) + f32(k);
    let ph = ftH(vec2f(col, 0.0), per, s).x;
    let y = uv.y * m + ph * m;
    let cell = vec2f(col, floor(y));
    let r = ftH(cell, per, s + 1.0); let r2 = ftH(cell, per, s + 2.0);
    if (r2.x < 0.62) { continue; }
    let t = fract(y);
    let a = 0.05 + 0.3 * r.y; let b = min(a + 0.45 + 0.5 * r2.y, 0.98);
    let st = clamp((t - a) / (b - a), 0.0, 1.0);
    let env = sin(3.14159 * st);
    //
    let lean = (fract(r.x * 7.31 + r2.y * 3.17) - 0.5) * 0.9 * (st - 0.5);
    let d = (x - col - 0.5 - (r.x - 0.5) * 0.5 - lean - 0.2 * sin(st * 3.0 + r.y * 6.0)) / n * FT;
    let ww = w * (0.5 + 0.5 * env);
    let e1 = d / ww; let e2 = d / (ww * 2.8);
    acc += (-exp(-e1 * e1) + 0.36 * exp(-e2 * e2)) * env * (0.4 + 0.8 * (r2.x - 0.62) / 0.38);
  }
  return acc;
}
//
fn ftDent(uv: vec2f, n: f32) -> vec2f {
  let per = vec2f(n, n);
  let g = uv * per;
  var best = 0.0; var id = 0.5;
  let row = floor(g.y);
  for (var j = -1; j <= 1; j++) {
    let ry = row + f32(j);
    let sh = 0.5 * (ry - 2.0 * floor(ry / 2.0));
    let cx = floor(g.x - sh);
    for (var k = -1; k <= 1; k++) {
      let c = vec2f(cx + f32(k), ry);
      let r = ftH(c, per, 9.0);
      let r3 = ftH(c, per, 11.0);
      let ctr = c + vec2f(0.5 + sh, 0.5) + (r - 0.5) * 0.8;
      let d = g - ctr;
      //
      let along = clamp(0.5 - d.y * 0.6, 0.0, 1.0);
      let wd = 0.30 + 0.22 * along;
      let e = vec2f(d.x / wd, d.y / 0.8) / (0.75 + 0.5 * r3.x);
      let body = clamp(1.0 - dot(e, e), 0.0, 1.0);
      let keel = exp(-d.x * d.x * 60.0) * 0.35;
      let h = sqrt(body) * (0.55 + 0.45 * along) * (0.5 + 0.7 * r3.y) + keel * body;
      if (h > best) { best = h; id = r.y; }
    }
  }
  return vec2f(best, id);
}
//
fn fineAt(uv: vec2f) -> vec4f {
  let grp = smoothstep(0.38, 0.68, ftF(uv, vec2f(3.0, 3.0), 20.0));
  let c1 = ftCrease(uv, 22.0, 6.0, 0.0012, 1.0) * (0.15 + 0.85 * grp);
  let c2 = ftCrease(uv + vec2f(0.37, 0.11), 40.0, 12.0, 0.0007, 4.0) * (0.3 + 0.7 * grp);
  let dn = ftDent(uv + 0.01 * (vec2f(ftN(uv, vec2f(8.0), 50.0), ftN(uv, vec2f(8.0), 51.0)) - 0.5), 80.0);
  let h = 0.0006 * c1 + 0.0003 * c2 + 0.00022 * (dn.x - 0.45);
  let tone = 0.3 * c1 + 0.2 * c2 + 0.22 * (dn.x - 0.45) + 0.12 * (dn.y - 0.5);
  let edge = ftF(uv, vec2f(16.0, 16.0), 30.0) * 0.7 + ftN(uv, vec2f(64.0, 64.0), 40.0) * 0.3;
  let gloss = 0.5 + 0.5 * (dn.x - 0.5) + 0.4 * c1;
  return vec4f(h, tone, edge, gloss);
}
`;
