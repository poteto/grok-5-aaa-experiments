export const common = (px, py) => /* wgsl */ `
const bkP = vec2f(${px.toFixed(6)}, ${py.toFixed(6)});
fn bkSq(x: f32) -> f32 { return x * x; }
fn bkWrap(c: vec2i, n: vec2i) -> vec2i { let m = max(n, vec2i(1)); return ((c % m) + m) % m; }
fn bkN(size: vec2f) -> vec2i { return max(vec2i(round(bkP / size)), vec2i(1)); }
fn bkH(c: vec2i, n: vec2i, s: u32) -> vec4f { return st_hash(bkWrap(c, n), s); }

fn bkV(q: vec2f, n: vec2i, s: u32) -> f32 {
  let i = floor(q); let f = q - i; let c = vec2i(i); let u = f * f * (3.0 - 2.0 * f);
  let a = bkWrap(c, n); let b = bkWrap(c + 1, n);
  return mix(mix(st_h1(a, s), st_h1(vec2i(b.x, a.y), s), u.x), mix(st_h1(vec2i(a.x, b.y), s), st_h1(b, s), u.x), u.y);
}

fn bkNoise(p: vec2f, size: vec2f, s: u32) -> f32 {
  let n = bkN(size); return (bkV(p / bkP * vec2f(n), n, s) - 0.5) * 2.4;
}
fn bkFbm(p: vec2f, size: vec2f, oct: i32, tx: f32, s: u32) -> f32 {
  var acc = 0.0; var a = 0.55; var z = size;
  for (var i = 0; i < oct; i++) {
    let k = st_fade(min(z.x, z.y), tx); if (k <= 0.0) { break; }
    acc += a * k * bkNoise(p, z, s + u32(i) * 17u); z *= 0.5; a *= 0.5;
  }
  return acc;
}

fn bkRow(x: f32, size: f32, r: i32, s: u32) -> f32 {
  let n = max(i32(round(bkP.x / size)), 1); let q = x / bkP.x * f32(n); let i = floor(q); let f = q - i; let c = i32(i);
  let a = ((c % n) + n) % n; let b = (a + 1) % n;
  return mix(st_h1(vec2i(a, r), s), st_h1(vec2i(b, r), s), f * f * (3.0 - 2.0 * f));
}

struct BkC { d: f32, e: f32, o: vec2f, r: vec4f };
fn bkCells(p: vec2f, size: vec2f, jit: f32, s: u32, edges: bool) -> BkC {
  let n = bkN(size); let z = bkP / vec2f(n); let q = p / z; let c = vec2i(floor(q)); let f = q - floor(q);
  var best = 1e9; var bo = vec2f(0.0); var bc = vec2i(0); var bg = vec2i(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2i(i, j); let k = bkWrap(c + g, n); let h = st_hash(k, s);
      let o = (vec2f(g) + 0.5 + (h.xy - 0.5) * jit - f) * z; let d = dot(o, o);
      if (d < best) { best = d; bo = o; bc = k; bg = g; } } }
  var e = 1.0;
  if (edges) {
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        if (i == 0 && j == 0) { continue; }
        let g = bg + vec2i(i, j); let h = st_hash(bkWrap(c + g, n), s);
        let o = (vec2f(g) + 0.5 + (h.xy - 0.5) * jit - f) * z;
        let dv = o - bo; e = min(e, dot(0.5 * (bo + o), dv / max(length(dv), 1e-9)));
      }
    }
  }
  return BkC(sqrt(best), e, -bo, st_hash(bc, s + 101u));
}

fn bkLens(o: vec2f, a: f32, b: f32) -> f32 {
  let x = abs(o.x) / a; let w = b * max(1.0 - x * x, 0.0);
  return select(abs(o.y) - w, length(vec2f(abs(o.x) - a, o.y)), x > 1.0);
}
`;

export const STROKE = /* wgsl */ `
fn bkStroke(d: f32, w: f32, tx: f32, hold: f32) -> f32 {
  let ww = max(w, tx * 0.6);
  return saturate((ww - abs(d)) / max(tx, w * 0.5) + 0.5) * mix(w / ww, 1.0, hold * saturate(w / tx * 4.0));
}
`;

export const HOLD = /* wgsl */ `
fn ftBkHold(id: i32, fp: f32, top: f32) -> f32 { return fp * exp2(min(0.0, top - 0.01 - ftLevel(id, fp))); }
`;
