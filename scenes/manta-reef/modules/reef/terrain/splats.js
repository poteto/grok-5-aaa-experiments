import { stream, makeLattice, lnoise, sstep } from './common.js';

export const TILE = 3.2;
export const SWORDS = 12;

export const CH = { skel: 0, bump: 1, cav: 2, grain: 3, pore: 4, crust: 5, frag: 6, knob: 7 };

export function layoutSplats(seed, TILE) {
  const r = stream(seed * 31 + 7),
    R = (a, b) => a + (b - a) * r();
  const r2 = stream(seed * 53 + 11),
    R2 = (a, b) => a + (b - a) * r2();
  const L = makeLattice(seed + 5);
  const zone = (x, y, k, f = 4) => lnoise(L, x * f, y * f, k * 3.3 + 0.5);
  const out = [],
    col = [];
  const m = (v) => v / TILE;
  const emit = (list, x, y, rx, ry, an, h, sd, shape, ch, p0 = 0, p1 = 0, p2 = 0) => {
    x -= Math.floor(x);
    y -= Math.floor(y);
    const e = Math.max(rx, ry) * (shape === 3 ? 2.3 : 1.5);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const X = x + i,
          Y = y + j;
        if (X + e < 0 || X - e > 1 || Y + e < 0 || Y - e > 1) continue;
        list.push(X, Y, rx, ry, an, h, sd, shape, ch, p0, p1, p2);
      }
  };
  const A = TILE * TILE;
  const lump = (ch, x, y, rad, h, lob = 0.2, wear = 0, steep = 0.5, el = R(0.65, 1)) =>
    emit(out, x, y, m(rad), m(rad * el), R(0, 6.283), h, r(), 0, ch, lob, wear, steep);
  const stick = (ch, x, y, len, rad, h, an = R(0, 6.283)) =>
    emit(out, x, y, m(len), m(rad), an, h, r(), 1, ch, R(-0.25, 0.25), R(0.1, 0.4), 0);
  const pit = (ch, x, y, rad, d, lob = 0.25) =>
    emit(out, x, y, m(rad), m(rad * R(0.55, 1)), R(0, 6.283), d, r(), 2, ch, lob, 0, 0);
  const each = (perM2, fn) => {
    const n = Math.round(perM2 * A);
    for (let i = 0; i < n; i++) fn(r(), r());
  };
  each(40, (x, y) => lump(CH.skel, x, y, R(0.12, 0.24), R(0.02, 0.045), 0.2, 0.1, 0.1));
  each(13, (x, y) => {
    const rad = 0.09 + 0.15 * r() * r(),
      h = rad * R(0.28, 0.42) + 0.012;
    const broken = r() < 0.4;
    lump(CH.skel, x, y, rad, h, R(0.12, 0.22), broken ? R(0.7, 1) : R(0, 0.3), broken ? 0.75 : R(0.2, 0.5));
    const k = 2 + ((r() * 4) | 0);
    for (let i = 0; i < k; i++) {
      const a = R(0, 6.283),
        d = m(rad * R(0.45, 0.95));
      lump(
        CH.skel,
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        rad * R(0.4, 0.65),
        h * R(0.6, 0.9),
        0.18,
        broken ? 0.5 : 0.1,
        0.4,
      );
    }
  });
  const bump = (x, y, rad, keep) => {
    const h = rad * R(0.3, 0.5),
      wear = R(0, 1),
      steep = R(0.3, 0.8),
      el = R(0.65, 1),
      an = R(0, 6.283),
      sd = r();
    if (r2() > keep * (0.45 + 0.75 * sstep(-0.35, 0.35, zone(x, y, 9, 5)))) return;
    const q = rad * R2(0.8, 1.1);
    emit(
      out,
      x,
      y,
      m(q),
      m(q * Math.min(1, el * R2(0.75, 1.05))),
      an,
      h * R2(0.75, 1.1),
      sd,
      0,
      CH.bump,
      R2(0.2, 0.34),
      Math.min(1, wear + R2(0, 0.3)),
      steep,
    );
  };
  each(16, (x, y) => {
    const spread = R(0.08, 0.2),
      k = 5 + ((r() * 8) | 0),
      keep = R2(0.4, 1.1);
    for (let i = 0; i < k; i++) {
      const a = R(0, 6.283),
        d = m(spread * Math.sqrt(r())),
        rad = 0.022 + 0.04 * r() * r();
      bump(x + Math.cos(a) * d, y + Math.sin(a) * d, rad, keep);
    }
  });
  each(110, (x, y) => bump(x, y, 0.018 + 0.05 * r() * r(), 1));
  each(12, (x, y) => {
    const rad = 0.03 + 0.06 * r() * r();
    pit(CH.cav, x, y, rad, rad * R(0.5, 0.8), 0.3);
  });
  each(110, (x, y) => {
    if (r() > 0.3 + 0.7 * sstep(-0.4, 0.4, zone(x, y, 7, 6))) return;
    const rad = 0.02 + 0.04 * r() * r();
    pit(CH.cav, x, y, rad, rad * R(0.15, 0.28), 0.3);
  });
  each(260, (x, y) => {
    if (r() > 0.2 + 0.8 * sstep(-0.3, 0.4, zone(x, y, 3, 8))) return;
    const rad = 0.006 + 0.018 * r() ** 3;
    pit(CH.pore, x, y, rad, rad * R(0.7, 1.0), 0.15);
  });
  each(1400, (x, y) => {
    if (r() > 0.3 + 0.7 * sstep(-0.4, 0.4, zone(x, y, 3, 8))) return;
    const rad = R(0.0025, 0.006);
    pit(CH.pore, x, y, rad, rad * 0.7, 0.15);
  });
  each(2200, (x, y) => {
    const rad = R(0.008, 0.024);
    lump(CH.grain, x, y, rad, rad * R(0.25, 0.45), 0.25, 0, 0.3);
  });
  each(4.5, (x, y) => {
    const spread = R(0.08, 0.2),
      k = Math.round(6 + spread * 70);
    lump(CH.crust, x, y, spread * 0.7, 1, 0.3, 0, 0);
    for (let i = 0; i < k; i++) {
      const a = R(0, 6.283),
        d = spread * (0.35 + 0.8 * r());
      lump(CH.crust, x + m(Math.cos(a) * d), y + m(Math.sin(a) * d), R(0.025, 0.075), R(0.65, 1), 0.3, 0, 0);
    }
  });
  each(10, (x, y) => lump(CH.crust, x, y, R(0.015, 0.045), R(0.6, 0.9), 0.3, 0, 0));
  each(10, (x, y) => {
    if (zone(x, y, 5) < 0.0) return;
    const an = R(0, 6.283),
      len = R(0.025, 0.05),
      rad = R(0.009, 0.015);
    stick(CH.frag, x, y, len, rad, rad * 1.1, an);
    if (r() < 0.6) {
      const b = an + (r() < 0.5 ? 0.8 : -0.8);
      stick(
        CH.frag,
        x + Math.cos(b) * m(len * 0.5),
        y + Math.sin(b) * m(len * 0.5),
        len * 0.6,
        rad * 0.8,
        rad * 0.9,
        b,
      );
    }
  });
  const colonies = [];
  const addCol = (perM2, r0, r1, gap = 1.1) =>
    each(perM2, (x, y) => {
      if (r() > 0.45 + 0.55 * sstep(-0.5, 0.5, zone(x, y, 6))) return;
      const rad = R(r0, r1),
        sd = r(),
        sp = r(),
        keep = r();
      const u = r(),
        pat = u < 0.24 ? (u / 0.24) * 0.39 : u < 0.34 ? 0.81 + (u - 0.24) * 1.8 : 0.41 + ((u - 0.34) / 0.66) * 0.38;
      for (const c of colonies) {
        let dx = Math.abs(c.x - x),
          dy = Math.abs(c.y - y);
        dx = Math.min(dx, 1 - dx);
        dy = Math.min(dy, 1 - dy);
        if (Math.hypot(dx, dy) < m((c.rad + rad) * gap)) return;
      }
      colonies.push({ x, y, rad, sd, sp, pat, keep });
      emit(col, x, y, m(rad), m(rad), R(0, 6.283), rad, sd, 3, 0, sp, pat, keep);
      if (pat < 0.4 || pat > 0.8) {
        const big = pat > 0.8,
          kr = big ? 0.024 : 0.014,
          n = Math.round((Math.PI * (rad * 1.5) ** 2) / (kr * kr * 2.6));
        const ks = R2(0.7, 1.05),
          pack = R2(0.6, 0.9),
          tall = R2(0.75, 1.05),
          long = R2(0.7, 0.95),
          dir = R2(0, 6.283),
          comb = r2() < 0.2;
        for (let i = 0; i < n; i++) {
          const a = R(0, 6.283),
            d = m(rad * 1.7 * Math.sqrt(r())),
            q = kr * R(0.75, 1.25);
          const h = q * R(0.6, 1.0),
            el = R(0.85, 1),
            an = R(0, 6.283),
            s2 = r();
          if (r2() > pack) continue;
          const v = ks * R2(0.7, 1.25),
            qq = q * v;
          emit(
            out,
            x + Math.cos(a) * d,
            y + Math.sin(a) * d,
            m(qq * 1.1),
            m(qq * el * long * R2(0.85, 1.1)),
            comb ? dir + R2(-0.5, 0.5) : an,
            h * v * tall * R2(0.7, 1.2),
            s2,
            0,
            CH.knob,
            R2(0.12, 0.3),
            R2(0, 0.45),
            R2(0.3, 0.7),
          );
        }
      }
    });
  addCol(1.0, 0.16, 0.22);
  addCol(6, 0.09, 0.16);
  addCol(13, 0.045, 0.09);
  addCol(18, 0.018, 0.045);
  return { splats: new Float32Array(out), cols: new Float32Array(col), colonies };
}

export function layoutBroad(seed, TILE) {
  const r = stream(seed * 17 + 3),
    R = (a, b) => a + (b - a) * r();
  const L = makeLattice(seed + 23);
  const zn = (x, y, k) => {
    const a = x * 6.2832,
      b = y * 6.2832;
    return lnoise(L, Math.cos(a) * 1.1 + k * 7, Math.sin(a) * 1.1 + Math.cos(b) * 0.8, Math.sin(b) * 1.1 + k);
  };
  const out = [],
    m = (v) => v / TILE,
    A = TILE * TILE;
  const emit = (x, y, rx, ry, an, h, shape, ch, p0, p1, p2) => {
    const sd = r(),
      e = Math.max(rx, ry) * 1.5;
    x -= Math.floor(x);
    y -= Math.floor(y);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const X = x + i,
          Y = y + j;
        if (X + e < 0 || X - e > 1 || Y + e < 0 || Y - e > 1) continue;
        out.push(X, Y, rx, ry, an, h, sd, shape, ch, p0, p1, p2);
      }
  };
  const each = (perM2, fn) => {
    const n = Math.round(perM2 * A);
    for (let i = 0; i < n; i++) fn(r(), r());
  };
  each(10, (x, y) => {
    const rad = R(0.25, 0.45);
    emit(x, y, m(rad), m(rad * R(0.6, 1)), R(0, 6.28), R(0.03, 0.06), 0, 0, 0.2, 0.1, 0.1);
  });
  each(7, (x, y) => {
    const rad = 0.14 + 0.2 * r() * r(),
      h = rad * R(0.25, 0.35) + 0.02,
      br = r() < 0.4;
    emit(x, y, m(rad), m(rad * R(0.6, 1)), R(0, 6.28), h, 0, 0, 0.22, br ? 0.8 : 0.2, br ? 0.6 : 0.3);
    for (let i = 0; i < 3; i++) {
      const a = R(0, 6.28),
        d = m(rad * 0.8),
        q = rad * R(0.4, 0.6);
      emit(x + Math.cos(a) * d, y + Math.sin(a) * d, m(q), m(q * 0.8), a, h * 0.75, 0, 0, 0.2, 0.2, 0.3);
    }
  });
  each(64, (x, y) => {
    if (r() > 0.15 + 0.85 * sstep(-0.3, 0.3, zn(x, y, 1))) return;
    const rad = 0.05 + 0.13 * r() * r();
    emit(x, y, m(rad), m(rad * R(0.5, 1)), R(0, 6.28), rad * R(0.25, 0.5), 0, 1, 0.25, R(0, 0.9), R(0.3, 0.8));
  });
  each(12, (x, y) => {
    if (r() > 0.3 + 0.7 * sstep(-0.3, 0.3, zn(x, y, 2))) return;
    const rad = 0.05 + 0.16 * r() * r();
    emit(x, y, m(rad), m(rad * R(0.35, 1)), R(0, 6.28), rad * 0.45 + 0.01, 2, 2, 0.3, 0, 0);
  });
  each(1.5, (x, y) => {
    const len = R(0.25, 0.6),
      rad = R(0.08, 0.16);
    emit(x, y, m(len), m(rad), R(0, 6.28), R(0.03, 0.06), 1, 0, R(-0.4, 0.4), 0.4, 0);
  });
  return new Float32Array(out);
}

export const SPLAT_VS = `
struct SP { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(0) var<storage, read> sp: array<SP>;
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) b: vec4f, @location(3) @interpolate(flat) c: vec4f };
@vertex fn svs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  let s = sp[ii];
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let e = select(1.45, 2.3, s.b.w > 2.5);
  var ext = s.a.zw * e;
  if (s.b.w > 0.5 && s.b.w < 1.5) { ext = vec2f(s.a.z + s.a.w * 1.3, s.a.w * 1.3 + s.a.z * 0.7); }
  let l = cs[vi] * ext;
  let c = cos(s.b.x); let n = sin(s.b.x);
  let w = s.a.xy + vec2f(c * l.x - n * l.y, n * l.x + c * l.y);
  var o: SO; o.pos = vec4f(w.x * 2.0 - 1.0, 1.0 - w.y * 2.0, 0.0, 1.0); o.q = l; o.a = s.a; o.b = s.b; o.c = s.c;
  return o;
}
fn hs(x: f32) -> f32 { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
fn lobes(an: f32, sd: f32) -> f32 {
  let ph = sd * 90.0;
  return 0.42 * sin(an * 2.0 + ph) + 0.33 * sin(an * 3.0 + ph * 1.7) + 0.25 * sin(an * 5.0 - ph * 2.3) + 0.16 * sin(an * 9.0 + ph * 3.1) + 0.09 * sin(an * 17.0 - ph * 4.3);
}
`;

export const SPLAT_FS = `
struct S2 { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn sfs(i: SO) -> S2 {
  let sd = i.b.z; let shape = i.b.w; let H = i.b.y;
  var v = 0.0;
  if (shape < 0.5) {
    let q = i.q / i.a.zw;
    var l = length(q) / (1.0 + i.c.y * lobes(atan2(q.y, q.x), sd));
    //
    if (i.c.z > 0.3) {
      for (var k = 0; k < 3; k++) {
        let fa = hs(sd + f32(k) * 0.37) * 6.2832;
        let fd = dot(q, vec2f(cos(fa), sin(fa))) / (0.62 + 0.3 * hs(sd * 3.0 + f32(k)));
        l = max(l, mix(l, max(l, fd), smoothstep(0.3, 0.7, i.c.z)));
      }
    }
    if (l >= 1.0) { discard; }
    let t = 1.0 - l * l;
    //
    let dome = t * (2.0 - t);
    let steep = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
    v = mix(dome, steep * (0.7 + 0.3 * t), i.c.w);
    //
    let wa = hs(sd) * 6.2832;
    let crown = 1.15 - 0.4 * i.c.z + dot(q, vec2f(cos(wa), sin(wa))) * 0.35 * i.c.z;
    let k = 0.2; let hh = clamp(0.5 + 0.5 * (crown - v) / k, 0.0, 1.0);
    v = mix(crown, v, hh) - k * hh * (1.0 - hh);
    v = max(v, 0.0) * H;
  } else if (shape < 1.5) {
    let L = i.a.z; let rad = i.a.w;
    let x = clamp(i.q.x, -L, L); let u = x / L;
    let rr = rad * (1.0 - i.c.z * (u * 0.5 + 0.5)) * (1.0 + 0.1 * sin(u * 9.0 + sd * 50.0));
    let d = length(vec2f((i.q.x - x) * 1.4, i.q.y - i.c.y * L * (u * u - 0.4) * 0.8)) / rr;
    if (d >= 1.0) { discard; }
    let t = 1.0 - d * d;
    v = (1.0 - (1.0 - t) * (1.0 - t)) * H * (1.0 - 0.2 * u * (hs(sd) - 0.5) * 2.0);
  } else {
    let q = i.q / i.a.zw;
    let l = length(q) / (1.0 + i.c.y * lobes(atan2(q.y, q.x), sd));
    if (l >= 1.0) { discard; }
    v = smoothstep(1.0, 0.5, l) * H;
  }
  var o: S2; o.a = vec4f(0.0); o.b = vec4f(0.0);
  let ch = i32(i.c.x + 0.5);
  let sel = select(vec4f(0.0), vec4f(v), vec4i(0, 1, 2, 3) == vec4i(ch & 3));
  if (ch < 4) { o.a = sel; } else { o.b = sel; }
  return o;
}
`;

export const COL_FS = `
@fragment fn cfs(i: SO) -> @location(0) vec4f {
  let q = i.q / i.a.z; let sd = i.b.z * 100.0;
  var d = 0.9 - length(q) / (1.0 + 0.2 * lobes(atan2(q.y, q.x), i.b.z));
  for (var k = 0; k < 8; k++) {
    let f = f32(k) + sd;
    let an = f32(k) * 0.785 + hs(f) * 1.2;
    let c = vec2f(cos(an), sin(an)) * (0.5 + 0.55 * hs(f + 0.31));
    let rr = 0.32 + 0.3 * hs(f + 0.77);
    let o = q - c;
    let e = rr * (1.0 + 0.32 * lobes(atan2(o.y, o.x), hs(f + 0.5))) - length(o);
    let kk = 0.15; let hh = clamp(0.5 + 0.5 * (e - d) / kk, 0.0, 1.0);
    d = mix(d, e, hh) + kk * hh * (1.0 - hh);
  }
  d = min(d, 2.25 - length(q));
  if (d <= 0.0) { discard; }
  return vec4f(d * i.b.y, i.c.y, i.c.z, i.b.y + floor(i.c.w * 8.0));
}
`;
