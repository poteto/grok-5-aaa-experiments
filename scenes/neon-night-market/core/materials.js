import { MATS } from './mesh.js';
const defs = MATS.map((m, i) => `const M_${m.toUpperCase()}: i32 = ${i};`).join('\n');

export const MAT_WGSL = /* wgsl */ `
${defs}
const PI = 3.14159265;
struct Surf { alb: vec3f, rough: f32, n: vec3f, metal: f32, emit: vec3f, trans: f32, f0: f32, sheen: f32, sss: f32, alpha: f32, coat: f32 };

fn N3(p: vec3f) -> vec4f { return textureSampleLevel(nz, nzs, p, 0.0); }
fn h21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h22(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

//
struct Pl { uv: vec2f, t: vec3f, b: vec3f };
fn plane(p: vec3f, n: vec3f) -> Pl {
  var o: Pl; let a = abs(n);
  if (a.y > a.x && a.y > a.z) { o.uv = p.xz; o.t = vec3f(1,0,0); o.b = vec3f(0,0,1); }
  else if (a.x > a.z) { o.uv = p.zy; o.t = vec3f(0,0,1); o.b = vec3f(0,1,0); }
  else { o.uv = p.xy; o.t = vec3f(1,0,0); o.b = vec3f(0,1,0); }
  return o;
}
//
fn bump3(p: vec3f, n: vec3f, sc: f32, amp: f32) -> vec3f {
  let e = 0.02; let q = p * sc; let c = N3(q);
  let g = vec3f(N3(q + vec3f(e,0,0)).g - c.g, N3(q + vec3f(0,e,0)).g - c.g, N3(q + vec3f(0,0,e)).g - c.g);
  return normalize(n - (g - n * dot(g, n)) * amp);
}
fn bumpL(p: vec3f, n: vec3f, sc: f32, amp: f32) -> vec3f {
  let e = 0.03; let q = p * sc; let c = N3(q).r;
  let g = vec3f(N3(q + vec3f(e,0,0)).r - c, N3(q + vec3f(0,e,0)).r - c, N3(q + vec3f(0,0,e)).r - c);
  return normalize(n - (g - n * dot(g, n)) * amp);
}
//
fn bond(uv: vec2f, sz: vec2f, off: f32) -> vec4f {
  let row = floor(uv.y / sz.y); let x = uv.x / sz.x + row * off; let col = floor(x);
  let f = vec2f(fract(x), fract(uv.y / sz.y));
  return vec4f((f - 0.5) * sz, h21(vec2f(col, row)), h21(vec2f(col + 17.0, row * 3.1)));
}
fn edgeD(l: vec2f, sz: vec2f) -> f32 { let d = sz * 0.5 - abs(l); return min(d.x, d.y); }
fn edgeN(l: vec2f, sz: vec2f) -> vec2f { let d = sz * 0.5 - abs(l); return select(vec2f(0, sign(l.y)), vec2f(sign(l.x), 0), d.x < d.y); }

fn wetten(s: ptr<function, Surf>, w: f32, porous: f32) {
  if (w <= 0.0) { return; }
  let a = (*s).alb; let dk = mix(a, a * a * 1.6 + a * 0.25, w * porous);
  (*s).alb = mix(dk, a, (*s).metal);
  (*s).rough = mix((*s).rough, min((*s).rough, 0.16), w * 0.8);
}

//
fn gN(q: vec2f, sc: f32, z: f32) -> vec4f { return N3(vec3f(q * sc, z)); }
fn groundH(q: vec2f) -> f32 { return gN(q, 0.11, 0.31).r * 0.5 + gN(q, 0.43, 0.71).a * 0.32 + gN(q, 1.1, 0.13).r * 0.18; }
//
fn stones(q: vec2f, sz: f32) -> vec4f {
  let x = q / sz; let c = floor(x); let f = fract(x);
  var d1 = 9.0; var d2 = 9.0; var id = 0.0; var off = vec2f(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let g = vec2f(f32(i), f32(j)); let o = h22(c + g); let r = g + o - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = fract(o.x * 13.7 + o.y * 7.1); off = r; } else if (d < d2) { d2 = d; }
  } }
  let e = sqrt(d2) - sqrt(d1);
  let h = smoothstep(0.0, 0.45, e) * (0.5 + 0.5 * id);
  return vec4f(h, id, -off * 1.6 * smoothstep(0.0, 0.3, e));
}
//
fn grit(q: vec2f, fp: f32) -> vec3f {
  let l = log2(max(fp, 0.004) / 0.004); let l0 = floor(l); let f = l - l0;
  var o = vec3f(0);
  for (var k = 0; k < 2; k++) {
    let sc = 1.0 / (0.004 * exp2(l0 + f32(k)) * 1.6 * 32.0);
    let c = vec3f(q * sc, 0.37 + 0.21 * (l0 + f32(k)));
    let e = 0.02;
    let a = N3(c).g; let b = N3(c + vec3f(e, 0, 0)).g; let d = N3(c + vec3f(0, e, 0)).g;
    o += vec3f(a - 0.5, b - a, d - a) * select(1.0 - f, f, k == 1);
  }
  return o * (1.0 + 0.6 * (1.0 - abs(2.0 * f - 1.0)));
}
var<private> GGRIT: f32 = 0.5;
fn ground(p: vec3f, fp: f32, time: f32, shelter: f32) -> Surf {
  var s: Surf; s.f0 = 0.035; s.alpha = 1.0; s.n = vec3f(0,1,0);
  let q = p.xz;
  let v1 = sat(1.6 - fp / 0.014); let v2 = sat(1.6 - fp / 0.03); let v3 = sat(1.5 - fp / 0.08);
  var st1 = vec4f(0.5, 0.5, 0, 0); var st2 = st1; var st3 = st1;
  if (v1 > 0.0) { st1 = stones(q, 0.014); }
  if (v2 > 0.0) { st2 = stones(q + 3.7, 0.028); }
  if (v3 > 0.0) { st3 = stones(q + 9.1, 0.09); }
  let grain = (st1.x - 0.5) * v1 * 0.5 + (st2.x - 0.5) * v2 * 0.5 + (st3.x - 0.5) * v3 * 0.1;
  //
  let pc = vec2f(1.9, 3.3); let pq = q + vec2f(0.61 * floor(q.y / pc.y), 0.0);
  let pid = floor(pq / pc); let pf = fract(pq / pc); let pr = h21(pid + 3.0);
  let wob = (gN(q, 0.8, 0.5).r - 0.5) * 0.05;
  let hasP = step(0.75, pr);
  let inP = hasP * step(0.12, pf.x + wob) * step(pf.x + wob, 0.8) * step(0.1, pf.y + wob) * step(pf.y + wob, 0.85);
  let pd = min(min(abs(pf.x + wob - 0.12), abs(pf.x + wob - 0.8)) * pc.x, min(abs(pf.y + wob - 0.1), abs(pf.y + wob - 0.85)) * pc.y);
  let inside = step(0.1, pf.x) * step(pf.x, 0.82) * step(0.08, pf.y) * step(pf.y, 0.87);
  let seam = hasP * inside * (1.0 - smoothstep(0.012, 0.03, pd));
  //
  let cr = gN(q, 0.35, 0.77); let crack = (1.0 - smoothstep(0.0, 0.012, abs(cr.r - 0.5))) * smoothstep(0.55, 0.7, gN(q, 0.15, 0.2).a);
  var H = groundH(q) + inP * 0.015 - crack * 0.05;
  H -= 0.06 * exp(-pow((q.x - 2.75) / 0.25, 2.0)); //
  let level = 0.41 - shelter * 0.08;
  let gr = grit(q, fp * 1.3) * (0.75 - 0.45 * smoothstep(0.015, 0.05, fp));
  let Hg = H + grain * 0.3 + (gN(q, 2.3, 0.6).r - 0.5) * 0.08;
  let pw = 0.008 + fp * 0.4;
  let puddle = smoothstep(level + pw, level - pw, Hg);
  let mid = (gN(q, 1.6, 0.47).a - 0.5) * 0.16;
  let damp = smoothstep(level + 0.2, level + 0.06, H + grain * 0.4 + mid * 1.4 + gr.x * 0.08);
  let wet = 1.0 - shelter * 0.2;
  let broad = gN(q, 0.5, 0.9).r;
  var base = vec3f(0.046, 0.045, 0.044) * (0.6 + 0.8 * broad) * (1.0 + gr.x * 0.6);
  base *= 1.0 + ((st1.y - 0.5) * 0.9 + (st1.x - 0.5) * 0.8) * v1 + (st2.y - 0.5) * 0.35 * v2;
  base = mix(base, base * vec3f(0.8, 0.8, 0.85), inP);
  base = mix(base, vec3f(0.018), max(seam, crack) * 0.8);
  s.alb = max(base, vec3f(0.01)) * mix(1.3, 0.7, wet) * mix(0.95, 0.62, damp) * mix(1.0, 0.7, puddle);
  var r = mix(0.6, 0.15, damp) + grain * 0.3 + gr.x * 0.22 + (st1.y - 0.5) * 0.1 * v1 + (st2.y - 0.5) * 0.1 * v2;
  r = mix(r, 0.22, seam); r += (1.0 - v1) * 0.03;
  s.rough = mix(mix(0.8, clamp(r, 0.12, 0.9), wet), 0.12 + gr.x * 0.1, puddle);
  s.f0 = mix(0.04, 0.025, puddle);
  let e = 0.015; let m0 = gN(q, 0.7, 0.4).a; let mx = N3(vec3f(q * 0.7 + vec2f(e, 0), 0.4)).a; let mz = N3(vec3f(q * 0.7 + vec2f(0, e), 0.4)).a;
  var d = st1.zw * 0.3 * v1 + st2.zw * 0.16 * v2 + st3.zw * 0.02 * v3 - vec2f(mx - m0, mz - m0) * 1.6;
  d += gr.yz * 0.45;
  d *= mix(1.0, 0.28, puddle) * mix(1.0, 0.85, damp);
  if (puddle > 0.01 && wet > 0.5) {
    var rp = vec2f(0);
    for (var k = 0; k < 2; k++) {
      let cs = 0.23 + f32(k) * 0.11; let cc = floor(q / cs + f32(k) * 7.3); let rr = h22(cc + f32(k) * 31.0);
      let ph = fract(time * 1.7 + rr.x * 7.0 + rr.y);
      let ctr = (cc + 0.3 + rr * 0.4 - f32(k) * 7.3) * cs; let dv = q - ctr; let dl = length(dv) + 1e-4;
      let ring = dl - ph * cs * 0.3;
      rp += dv / dl * sin(ring * 260.0) * exp(-abs(ring) * 90.0) * (1.0 - ph);
    }
    d += rp * 0.15 * puddle * v2;
  }
  s.n = normalize(vec3f(d.x, 1.0, d.y));
  s.coat = puddle; GGRIT = sat(0.5 + gr.x * 2.2 + (gN(q, 2.2, 0.83).r - 0.5) * 1.6 * v3);
  return s;
}

//
fn surface(m: i32, p: vec3f, n: vec3f, uv: vec2f, col: vec3f, wear: f32, wet: f32, aux: f32, fp: f32, cheap: bool) -> Surf {
  var s: Surf; s.alb = col; s.n = n; s.rough = 0.6; s.f0 = 0.04; s.alpha = 1.0;
  if (m == M_EMIT) { s.alb = col * 0.2; s.emit = col * aux; s.rough = 0.3; return s; }
  if (m == M_SIGN || m == M_DECAL) {
    let t = textureSampleLevel(atlasT, atlasS, uv, 0.0);
    let g = N3(p * 0.7).r;
    if (m == M_SIGN) { s.alb = t.rgb * col * 0.3; let tube = 0.88 + 0.12 * sin(p.y * 22.0 + g * 4.0); let dirt = smoothstep(0.45, 0.8, N3(vec3f(p.x * 2.5, p.y * 0.5, p.z * 2.5)).a); s.emit = t.rgb * col * aux * (0.65 + 0.6 * g) * tube * (1.0 - 0.3 * dirt); s.rough = 0.25; }
    else { s.alb = t.rgb * col * mix(1.0, 0.6 + 0.5 * g, wear); s.rough = 0.55; wetten(&s, wet, 0.5); }
    return s;
  }
  if (m == M_LANTERN) {
    let rib = 0.75 + 0.25 * sin(uv.y * 220.0);
    let g = N3(p * 3.0).r;
    s.alb = col * 0.4; s.emit = col * aux * rib * (0.75 + 0.5 * g); s.rough = 0.6; return s;
  }
  let lo = N3(p * 0.45); let md = N3(p * 1.9 + 0.37);
  let det = select(sat(1.0 - fp / 0.02), 0.0, cheap);
  let grime = sat((lo.r * 0.6 + md.a * 0.4 - (1.0 - wear) * 0.75) * 2.5);
  var porous = 0.3;
  switch m {
    case M_STEEL: {
      let br = N3(vec3f(uv.x * 0.15, uv.y * 9.0, 0.3)).g;
      s.metal = 1.0; s.rough = 0.24 + 0.14 * br * det + 0.12 * (md.r - 0.5);
      s.alb = col * (0.9 + 0.2 * lo.a);
      s.rough = mix(s.rough, 0.5, grime); s.alb = mix(s.alb, col * vec3f(0.55, 0.45, 0.35), grime * 0.7); s.metal = 1.0 - grime * 0.4;
      if (det > 0.0) { s.n = bumpL(p, n, 1.2, 0.5 * det * (0.4 + wear)); }
      porous = 0.0;
    }
    case M_IRON: {
      let rust = sat(grime * 1.3 + (md.g - 0.5) * wear);
      s.metal = 1.0 - rust; s.alb = mix(col, vec3f(0.16, 0.07, 0.035) * (0.6 + 0.8 * md.r), rust); s.rough = mix(0.42, 0.85, rust);
      if (det > 0.0) { s.n = bump3(p, n, 1.5, (0.3 + rust) * det); }
      porous = rust * 0.6;
    }
    case M_PAINT: {
      let chip = smoothstep(0.62, 0.66, md.a * 0.7 + N3(p * 4.0).g * 0.3 + wear * 0.25 - 0.12);
      s.alb = mix(col * (0.85 + 0.3 * lo.a), vec3f(0.12, 0.08, 0.06), chip);
      s.alb = mix(s.alb, s.alb * vec3f(0.5, 0.45, 0.4), grime * 0.6);
      s.rough = mix(0.38 + 0.2 * md.r, 0.8, chip); porous = 0.1;
      if (det > 0.0) { s.n = bump3(p, n, 2.0, 0.25 * det); }
    }
    case M_WOOD: {
      let w = N3(vec3f(uv.x * 0.2, uv.y * 2.0, 0.1)).r;
      let ring = fract(uv.y * 60.0 + w * 6.0);
      let fib = N3(vec3f(uv.x * 0.3, uv.y * 12.0, 0.6)).g;
      let g = mix(0.5, ring * 0.5 + fib * 0.5, det);
      s.alb = col * (0.65 + 0.6 * g) * (0.8 + 0.4 * lo.a);
      s.alb = mix(s.alb, vec3f(lum(s.alb)) * 0.8, grime * 0.5);
      s.rough = 0.55 + 0.25 * g; porous = 0.8;
      if (det > 0.0) { s.n = bump3(p, n, 2.5, 0.3 * det); }
    }
    case M_BRICK: {
      if (aux < 0.0) { //
        let soot = sat(lo.r * 1.2 - 0.3 + wear * 0.5);
        s.alb = col * (0.7 + 0.6 * md.g) * (0.85 + 0.3 * md.r) * mix(1.0, 0.5, soot); s.rough = 0.85; porous = 0.8;
        if (det > 0.0) { s.n = bump3(p, n, 1.3, 1.0 * det); }
        break;
      }
      let P = plane(p, n); let sz = vec2f(0.225, 0.075);
      let dist = (md.r - 0.5) * 0.006;
      let b = bond(P.uv + dist, sz, 0.5);
      let e = edgeD(b.xy, sz);
      let vis = sat(1.0 - fp / 0.05);
      let mort = (1.0 - smoothstep(0.004, 0.009, e)) * vis;
      var bc = col * (0.6 + 0.8 * b.z) * mix(vec3f(1.0), vec3f(0.8, 0.85, 1.0), b.w * 0.6);
      bc *= 0.75 + 0.5 * md.g;
      bc = mix(col, bc, vis);
      let soot = sat(lo.r * 1.2 - 0.3 + wear * 0.5);
      s.alb = mix(bc, vec3f(0.16, 0.15, 0.14) * (0.6 + 0.6 * md.r), mort * 0.8) * mix(1.0, 0.45, soot);
      s.rough = 0.85; porous = 0.8;
      if (!cheap) {
        let bev = (1.0 - smoothstep(0.004, 0.016, e)) * vis;
        let en = edgeN(b.xy, sz) * bev * 0.7 + (b.zw - 0.5) * 0.12 * vis;
        s.n = normalize(bump3(p, n, 1.3, 0.8 * det) + P.t * en.x + P.b * en.y);
      }
    }
    case M_CONCRETE: {
      let streak = N3(vec3f(p.x * 1.5, p.y * 0.12, p.z * 1.5)).a;
      s.alb = col * (0.7 + 0.6 * lo.r) * (0.85 + 0.3 * md.g) * mix(1.0, 0.5 + 0.6 * streak, wear);
      s.rough = 0.85; porous = 0.9;
      if (det > 0.0) { s.n = bump3(p, n, 1.6, 0.6 * det); }
    }
    case M_TILE: {
      if (aux < 0.0) { s.alb = mix(col, col * vec3f(0.55, 0.45, 0.32), grime * 0.7); s.rough = 0.12 + 0.3 * grime; porous = 0.0; break; }
      let P = plane(p, n); let tsz = select(0.1, aux, aux > 0.01); let sz = vec2f(tsz);
      let b = bond(P.uv, sz, 0.0); let e = edgeD(b.xy, sz); let vis = sat(1.0 - fp / 0.03);
      let gr = (1.0 - smoothstep(0.0015, 0.0035, e)) * vis;
      s.alb = mix(col * (0.9 + 0.2 * b.z), vec3f(0.08, 0.07, 0.06), gr);
      s.alb = mix(s.alb, s.alb * vec3f(0.55, 0.45, 0.32), grime * 0.7);
      s.rough = mix(0.12 + 0.3 * grime, 0.9, gr); porous = 0.0;
      if (!cheap) { let en = edgeN(b.xy, sz) * (1.0 - smoothstep(0.002, 0.007, e)) * 0.5 * vis + (b.zw - 0.5) * 0.05; s.n = normalize(n + P.t * en.x + P.b * en.y); }
    }
    case M_PLASTIC: { s.rough = 0.35 + 0.25 * grime + 0.1 * md.r; s.alb = col * (1.0 - 0.4 * grime); s.trans = 0.08; porous = 0.0; }
    case M_CERAMIC: { s.rough = 0.08 + 0.1 * grime; s.f0 = 0.045; porous = 0.0; s.sss = 0.1; }
    case M_RUBBER: { s.rough = 0.6; s.alb = col * (0.8 + 0.4 * md.r); porous = 0.0; }
    case M_CLOTH, M_NYLON: {
      let ny = m == M_NYLON;
      //
      let warp = N3(p * 0.8 + 0.21);
      let dirA = normalize(vec3f(0.55, 1.0, 0.35)); let dirB = normalize(vec3f(-0.7, 0.8, -0.4));
      let sel = smoothstep(0.4, 0.6, warp.a);
      let pa = dot(p, dirA) * 52.0 + warp.r * 9.0; let pb = dot(p, dirB) * 44.0 + warp.g * 3.0 + warp.r * 7.0;
      let mask = smoothstep(0.3, 0.65, N3(p * 1.3 + 0.6).a) * det;
      let fa = sin(pa); let fb = sin(pb);
      let fold = mix(fa, fb, sel) * mask;
      let slope = mix(dirA * cos(pa), dirB * cos(pb), sel) * mask;
      s.alb = col * (0.88 + 0.24 * md.r) * (1.0 + 0.12 * fold);
      s.rough = select(0.88, 0.55, ny); s.sheen = select(0.4, 0.15, ny); s.f0 = select(0.02, 0.03, ny); s.trans = select(0.05, 0.25, ny); porous = select(0.7, 0.2, ny);
      if (det > 0.0) {
        let nb = bumpL(p * vec3f(1.0, 0.6, 1.0), n, 1.6, 0.6 * det);
        s.n = normalize(nb - (slope - n * dot(slope, n)) * 0.32);
      }
    }
    case M_TARP: {
      s.alb = col * (0.75 + 0.5 * lo.r) * (1.0 - 0.4 * grime); s.rough = 0.4 + 0.2 * md.r; s.trans = 0.3; porous = 0.2;
      if (!cheap) { s.n = bumpL(p, n, 0.9, 1.0); }
      wetten(&s, wet * 0.5, 0.2); return s;
    }
    case M_FOOD: { s.alb = col * (0.7 + 0.6 * N3(p * 6.0).r); s.rough = 0.3 + 0.25 * md.g; s.sss = 0.6; s.trans = 0.1; if (det > 0.0) { s.n = bump3(p, n, 5.0, 0.8 * det); } porous = 0.2; }
    case M_PAPER, M_CARDBOARD: { s.alb = col * (0.85 + 0.3 * md.r) * (1.0 - 0.35 * grime); s.rough = 0.8; s.trans = select(0.0, 0.3, m == M_PAPER); porous = 0.8; }
    case M_GLASS: { s.alb = col * 0.15; s.rough = 0.05 + 0.2 * grime; s.f0 = 0.05; }
    case M_CLEAR: { s.alpha = clamp(select(0.12, aux, aux > 0.0) + grime * 0.2, 0.0, 1.0); s.rough = 0.06 + 0.15 * md.r; s.f0 = 0.04; if (!cheap) { s.n = bumpL(p, n, 1.5, 1.0); } }
    case M_LEAF: { s.alb = col * (0.7 + 0.6 * md.r); s.rough = 0.4; s.trans = 0.35; }
    case M_CORRUGATED: {
      let P = plane(p, n); let ph = P.uv.x * 6.2832 / 0.076; let vis = sat(1.0 - fp / 0.04);
      let rust = sat(grime * 1.4 + (N3(vec3f(p.x * 2.0, p.y * 0.3, p.z * 2.0)).r - 0.5) * wear);
      s.metal = 0.8 * (1.0 - rust); s.alb = mix(col, vec3f(0.17, 0.08, 0.04), rust); s.rough = mix(0.4, 0.8, rust);
      s.n = normalize(n + P.t * cos(ph) * 0.6 * vis); porous = 0.3 * rust;
    }
    default: { s.alb = col * (0.9 + 0.2 * md.r); s.rough = select(0.6, aux, aux > 0.0); }
  }
  //
  if (m == M_PAINT || m == M_CONCRETE || m == M_WOOD || m == M_BRICK || m == M_PLASTIC || m == M_CORRUGATED || m == M_IRON || m == M_TILE) {
    let wall = 1.0 - abs(n.y);
    let st = N3(vec3f(p.x * 2.6, p.y * 0.22, p.z * 2.6) + 0.11).r;
    let run = smoothstep(0.55, 0.85, st) * wall * (0.3 + wear);
    let splash = (1.0 - smoothstep(0.0, 0.25 + 0.4 * md.r, p.y)) * wall * select(0.0, 1.0, p.y > -0.05);
    let blot = smoothstep(0.6, 0.75, N3(p * 0.9 + 0.53).a) * wear;
    s.alb *= (1.0 - 0.35 * sat(run)) * (1.0 - 0.45 * splash) * (1.0 - 0.3 * blot);
    s.rough = clamp(s.rough + 0.15 * blot - 0.1 * run, 0.05, 1.0);
  }
  wetten(&s, sat(wet * (0.6 + 0.8 * md.a)), porous);
  //
  if (m == M_CLOTH) { s.rough = max(s.rough, 0.62); }
  if (m == M_NYLON) { s.rough = max(s.rough, 0.36 + 0.15 * md.g); }
  return s;
}

//
fn D_ggx(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn V_smith(nv: f32, nl: f32, a: f32) -> f32 { let a2 = a * a; let gv = nl * sqrt(nv * nv * (1.0 - a2) + a2); let gl = nv * sqrt(nl * nl * (1.0 - a2) + a2); return 0.5 / max(gv + gl, 1e-5); }
fn F_s(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - sat(c), 5.0); }
fn specF0(s: Surf) -> vec3f { return mix(vec3f(s.f0), s.alb, s.metal); }
//
fn brdf(s: Surf, v: vec3f, l: vec3f, widen: f32) -> vec3f {
  let nl = dot(s.n, l);
  var o = vec3f(0);
  let dif = s.alb * (1.0 - s.metal);
  if (s.trans > 0.0 && nl < 0.0) { o += dif * s.trans * (-nl) / PI; }
  if (s.sss > 0.0) { let w = vec3f(0.35, 0.15, 0.08) * s.sss; o += dif * max((vec3f(nl) + w) / ((1.0 + w) * (1.0 + w)), vec3f(0)) / PI; }
  if (nl <= 0.0) { return o; }
  let nv = max(dot(s.n, v), 1e-3); let h = normalize(v + l);
  let a0 = max(s.rough * s.rough, 0.002); let a = min(1.0, a0 + widen);
  let F = F_s(specF0(s), dot(v, h));
  let comp = 1.0 + specF0(s) * (0.6 * s.rough);
  o += D_ggx(sat(dot(s.n, h)), a) * V_smith(nv, nl, a) * F * nl * comp;
  if (s.sss <= 0.0) { o += dif * (1.0 - F) * nl / PI; }
  if (s.sheen > 0.0) { o += (dif + 0.01) * s.sheen * pow(1.0 - nv, 4.0) * nl * 0.5; }
  return o;
}
`;
