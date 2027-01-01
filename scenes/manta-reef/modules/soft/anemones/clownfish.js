import { buildClownMesh } from './clown-mesh.js';
import { makeSchedule, fishState, samplePath } from './clown-path.js';
import { storageBuffer } from '../../../engine/gpu.js';

const TAU = Math.PI * 2;
const NSPINE = 12;

export const CLOWN_GUEST = {
  vertex: `
struct Fish {
  m: mat4x4f,          //
  a: vec4f,            //
  b: vec4f,            //
  c: vec4f,            //
  spine: array<vec4f, ${NSPINE}>, //
};
fn fishAt(ii: u32) -> Fish {
  let o = ii * ${7 + NSPINE}u;
  var f: Fish;
  f.m = mat4x4f(guestData[o], guestData[o + 1u], guestData[o + 2u], guestData[o + 3u]);
  f.a = guestData[o + 4u]; f.b = guestData[o + 5u]; f.c = guestData[o + 6u];
  for (var k = 0u; k < ${NSPINE}u; k++) { f.spine[k] = guestData[o + 7u + k]; }
  return f;
}

fn spineAt(f: Fish, s: f32) -> vec4f {
  let x = clamp(s, 0.0, 1.0) * f32(${NSPINE - 1});
  let i = min(u32(floor(x)), ${NSPINE - 2}u);
  let t = x - f32(i);
  return mix(f.spine[i], f.spine[i + 1u], t);
}
fn rotY(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
fn rotZ(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
fn rotX(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }

struct Def { p: vec3f, n: vec3f };

fn deform(f: Fish, p0: vec3f, n0: vec3f, ext: vec4f) -> Def {
  var p = p0; var n = n0;
  let part = i32(ext.x + 0.5);
  let r = ext.y; let q = ext.z;
  //
  if (part == 4 || part == 5) {
    let side = select(-1.0, 1.0, part == 4);
    let base = vec3f(side * 0.075, -0.045, 0.23);
    let ph = f.a.w + select(3.14159, 0.0, part == 4) + f.c.z * side;
    let sweep = (sin(ph - r * 0.9) * 0.75 + 0.25) * f.b.x;   //
    let feather = cos(ph - r * 0.9) * 0.6 * f.b.x;           //
    var d = p - base;
    d = rotX(d, feather * r);
    d = rotY(d, side * sweep * (0.4 + 0.6 * r));
    d = rotZ(d, side * 0.25 * sin(ph) * f.b.x * r);
    n = rotY(rotX(n, feather * r), side * sweep);
    p = base + d;
  }
  //
  if (part == 1 || part == 2 || part == 6 || part == 7) {
    let rip = sin(f.a.y * 1.0 - q * 5.0 + f.c.x * 6.0) * 0.012 * r * r * (0.5 + f.b.x);
    p.x += rip;
  }
  if (part == 3) {
    //
    let lag = sin(f.a.y - 1.4) * 0.10 * f.a.z * r;
    p.x += lag * r;
  }
  //
  let s = clamp(0.5 - p.z, 0.0, 1.0);
  let sp = spineAt(f, s);
  let c = cos(sp.z); let sn = sin(sp.z);
  let lx = p.x;
  let pz = 0.5 - s; //
  var o: Def;
  let rx = lx * c; let rz = -lx * sn;
  o.p = vec3f(sp.x + rx, p.y, sp.y + rz + (p.z - pz));
  o.n = vec3f(n.x * c + n.z * sn, n.y, -n.x * sn + n.z * c);
  return o;
}



fn guestVertex(pos: vec3f, nrm: vec3f, uv: vec2f, ext: vec4f, ii: u32) -> GuestV {
  let f = fishAt(ii);
  let d = deform(f, pos, nrm, ext);
  return GuestV((f.m * vec4f(d.p * f.a.x, 1.0)).xyz, safeNorm((f.m * vec4f(d.n, 0.0)).xyz), finCover(ext));
}
//
fn finCover(ext: vec4f) -> f32 {
  let part = i32(ext.x + 0.5);
  if (part == 0 || part == 8) { return 1.0; }
  let pect = part == 4 || part == 5;
  let thin = select(0.5, 0.4, pect);
  var c = mix(1.0, thin, smoothstep(0.1, 0.65, ext.y));
  if (!pect) { c = mix(c, 0.8, smoothstep(0.85, 1.0, ext.y)); }
  return c;
}
fn safeNorm(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-12)); }
`,
  surface: `
fn barMask(s: f32, y: f32, c: f32, w: f32, bulge: f32) -> f32 {
  //
  //
  let wedge = exp(-(y * y) / 0.16);
  let front = c - w - bulge * wedge;
  let back = c + w - bulge * 0.35 * wedge;
  return max(front - s, s - back);
}


fn guestSurface(i: GuestIn) -> SoftSurf {
  let part = i32(clamp(i.ext.x, 0.0, 8.0) + 0.5);
  //
  let s = clamp(0.5 - i.lp.z, 0.0, 1.2);
  let y = clamp(i.lp.y, -0.5, 0.5);
  let fr = clamp(i.ext.y, 0.0, 1.0);
  let fq = clamp(i.ext.z, 0.0, 1.0);
  let lp = clamp(i.lp, vec3f(-0.6), vec3f(0.6));
  var N = i.N;

  //
  let fc = guestData[i.ii * ${7 + NSPINE}u + 6u];
  let aa = max(i.dlp.z * 1.5, 0.0015);
  let fine = smoothstep(0.012, 0.04, i.dlp.z);
  var nRays = 13.0;
  if (part == 2) { nRays = 8.0; } else if (part == 3) { nRays = 10.0; } else if (part == 4 || part == 5) { nRays = 9.0; } else if (part >= 6) { nRays = 4.0; }
  let rq = fq * nRays;
  let rf = clamp(1.5 - (i.dext.z * nRays) * 1.2, 0.0, 1.0);
  let dpx = i.dpx; let dpy = i.dpy;
  let dqx = i.dex.z * nRays; let dqy = i.dey.z * nRays;

  //
  //
  let orange = mix(vec3f(0.92, 0.24, 0.02), vec3f(0.95, 0.34, 0.03), fc.w);
  let orangeDeep = orange * vec3f(0.82, 0.65, 0.75);
  let white = vec3f(0.7, 0.7, 0.68);
  let black = vec3f(0.012, 0.010, 0.010);
  var col = mix(orange, orangeDeep, smoothstep(0.0, 0.18, y) * 0.8);
  var rough = 0.3;
  var trans = 0.0;
  var spec = 1.0;
  var ao = 1.0;

  if (part == 8) {
    //
    let r = clamp(i.uv.x, 0.0, 1.0);
    let iris = smoothstep(0.30, 0.38, r) * (1.0 - smoothstep(0.78, 0.88, r));
    let flecks = 0.85 + 0.3 * vnoise3(lp * 900.0);
    col = mix(vec3f(0.008, 0.008, 0.01), vec3f(0.50, 0.24, 0.04) * flecks, iris);
    col = mix(col, vec3f(0.05, 0.03, 0.02), smoothstep(0.86, 1.0, r));
    rough = 0.1; spec = 1.0;
  } else {
    //
    let yn = clamp(y / 0.18, -2.0, 2.0);
    let wob = (vnoise3(vec3f(yn * 3.0, s * 6.0, 2.0)) - 0.5) * 0.006;      //
    let sb = s + wob;
    let b1 = barMask(sb, yn, 0.205 + 0.02 * yn * yn, 0.030, 0.0);          //
    let b2 = barMask(sb, yn, 0.49, 0.046 + 0.008 * (1.0 - min(abs(yn), 1.0)), 0.05); //
    let b3 = barMask(sb, yn, 0.735, 0.026, 0.0);                           //
    var bd = min(b1, min(b2, b3));
    if (part >= 3) { bd = 1.0; }
    //
    let edge = mix(0.012, 0.008, fc.w);
    let inWhite = clamp(0.5 - bd / (2.0 * aa), 0.0, 1.0);
    let inBlack = max(clamp(0.5 - (bd - edge) / (2.0 * aa), 0.0, 1.0) - inWhite, 0.0);

    if (part == 0) {
      //
      col = mix(col, col * vec3f(1.0, 1.12, 1.3), smoothstep(-0.05, -0.16, y) * 0.5);
      //
      let gill = s - (0.165 + 0.03 * yn * yn);
      let gw = exp(-(gill * gill) / 0.00002) * smoothstep(0.9, 0.5, abs(yn + 0.1));
      col *= 1.0 - 0.25 * gw;
      ao *= 1.0 - 0.3 * gw;
      //
      let mouth = exp(-((y + 0.012) * (y + 0.012)) / 0.00001) * (1.0 - smoothstep(0.015, 0.04, s));
      col *= 1.0 - 0.7 * mouth;
      //
      let sc = vnoise3(lp * vec3f(160.0, 220.0, 160.0));
      let rowsN = sin(s * 420.0 + sin(y * 300.0) * 1.5) * 0.5 + 0.5;
      let near = clamp(1.0 - aa * 250.0, 0.0, 1.0);
      col *= 0.985 + (0.07 * (sc - 0.5) + 0.03 * (rowsN - 0.5)) * near;
      //
      let g1 = vnoise3(lp * 140.0) - 0.5; let g2 = vnoise3(lp * 140.0 + 7.0) - 0.5;
      N = safeNorm(N + vec3f(0.0, g1, g2) * 0.12 * near);
      //
      ao *= 1.0 - 0.45 * fc.y * smoothstep(0.05, -0.17, y);
    }
    col = col * (1.0 - inWhite - inBlack) + white * inWhite + black * inBlack;

    if (part >= 1) {
      //
      let ph = rq * 6.2831853;
      let ridge = pow(0.5 + 0.5 * cos(ph), 4.0);
      let rayMask = rf * smoothstep(0.05, 0.35, fr);
      //
      let T = safeNorm(cross(dpy, N) * dqx + cross(N, dpx) * dqy);
      let slope = -sin(ph) * select(0.18, 0.08, part == 4 || part == 5) * rayMask;
      N = safeNorm(N + T * slope * sign(dot(cross(dpx, dpy), N) + 1e-6));
      col *= 1.0 - 0.22 * ridge * rayMask + 0.06 * rayMask;
      //
      let root = 1.0 - smoothstep(0.0, 0.35, fr);
      col *= 1.0 - 0.25 * root;
      ao = 1.0 - 0.35 * root;
      trans = mix(0.35, 0.85, smoothstep(0.1, 0.8, fr)) * (1.0 - 0.4 * ridge * rayMask);
      //
      let mw = 0.05 + 0.025 * vnoise3(vec3f(fq * 20.0, f32(part), 1.0));
      var em = smoothstep(1.0 - mw - 0.05, 1.0 - mw + 0.02, fr) * 0.92;
      if (part == 1 || part == 2) {
        //
        em = max(em, smoothstep(0.93, 0.985, fq) * smoothstep(0.2, 0.6, fr) * 0.92);
      }
      if (part == 3) { em = smoothstep(0.90, 0.97, fr) * 0.92; }
      if (part == 4 || part == 5) {
        em = smoothstep(0.86, 0.99, fr) * 0.55;
        trans = min(trans + 0.1, 0.95);
        col = mix(col, col * vec3f(1.0, 1.15, 1.4), 0.5 * smoothstep(0.2, 0.9, fr));
      }
      col = mix(col, black, em);
      trans *= 1.0 - 0.9 * em;
      rough = 0.8; spec = 0.25;
    }
  }

  var sf: SoftSurf;
  sf.albedo = col; sf.N = N; sf.V = i.V; sf.rough = rough; sf.spec = spec;
  sf.trans = trans; sf.thickMM = 2.0; sf.ldMM = vec3f(3.0, 2.2, 1.8);
  sf.ao = ao; sf.cav = ao; sf.sheen = 0.0; sf.wrap = 20.0; sf.fine = fine;
  //
  sf.fluor = col * mix(0.14, 0.09, smoothstep(0.2, 0.5, col.b));
  return sf;
}
`,
};

const FISH_FLOATS = 16 + 12 + NSPINE * 4;

function qrot(q, v) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
const m3 = (a, b) => {
  const r = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[i * 3 + k] * b[k * 3 + j];
      r[i * 3 + j] = s;
    }
  return r;
};
const smooth = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

function phaseTable(rateFn, duration, n = 1024) {
  const tab = new Float32Array(n + 1);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    tab[i] = acc;
    acc += rateFn(((i + 0.5) / n) * duration) * (duration / n);
  }
  tab[n] = acc;
  const cycles = Math.max(1, Math.round(acc));
  const k = cycles / acc;
  for (let i = 0; i <= n; i++) tab[i] *= k;
  return (t) => {
    const u = ((((t / duration) % 1) + 1) % 1) * n;
    const i = Math.min(Math.floor(u), n - 1);
    return (tab[i] + (tab[i + 1] - tab[i]) * (u - i)) * TAU;
  };
}

export function createClownfish(ctx, host) {
  const { device } = ctx;
  const duration = ctx.layout.DURATION;
  const rng = ctx.engine.rng('clownfish');
  const R1 = (a, b) => a + (b - a) * rng.next();
  const mesh = host.mesh || buildClownMesh(0.7);
  const { Rd: R } = host;
  const crownAt = host.crownAt || ((x, z) => host.crownY(Math.hypot(x, z)));
  const under = (x, z, yaw, L) => {
    const dx = Math.sin(yaw) * L * 0.35,
      dz = Math.cos(yaw) * L * 0.35;
    return Math.max(crownAt(x, z), 0.5 * (crownAt(x, z) + Math.max(crownAt(x + dx, z + dz), crownAt(x - dx, z - dz))));
  };
  const reef = ctx.shared && ctx.shared.reef;
  const room = (p) => (reef && typeof reef.sdf === 'function' ? reef.sdf(host.F.toWorld(p)) : 9);
  const camA = host.camAngle ?? 0;
  const el = Math.min(0.6, Math.max(0.05, host.camRise ?? 0.3));
  const hidden = (x, y, z) => {
    let sum = 0;
    for (const [da, w] of [
      [0, 0.4],
      [0.5, 0.22],
      [-0.5, 0.22],
      [1.6, 0.08],
      [-1.6, 0.08],
    ]) {
      const c = Math.cos(camA + da),
        s = Math.sin(camA + da);
      let h = 0;
      for (let d = 0.05; d < 0.7; d += 0.05) {
        const px = x + c * d,
          pz = z + s * d;
        if (px * px + pz * pz < 1.5 * R * R) h = Math.max(h, crownAt(px, pz) - (y + el * d));
      }
      sum += w * h;
    }
    return sum;
  };
  const FAMILY = [
    { L: 0.12, home: 0.05, span: 0.7, rad: [0.35, 0.9], depth: 0.16, n: 9, tone: 0.0 },
    { L: 0.096, home: -0.95, span: 0.65, rad: [0.45, 0.95], depth: 0.18, n: 10, tone: 0.5 },
    { L: 0.077, home: 1.05, span: 0.6, rad: [0.45, 0.95], depth: 0.2, n: 11, tone: 1.0 },
  ];
  const flip = rng.next() < 0.5 ? -1 : 1;
  const route = (F) => {
    const sites = [];
    let u = R1(-1, 1),
      dir = u > 0 ? -1 : 1;
    for (let i = 0; i < F.n; i++) {
      let best = null,
        bs = -1e9;
      for (let c = 0; c < 10; c++) {
        let v = u + dir * R1(0.35, 0.9);
        if (Math.abs(v) > 1) v = u - dir * R1(0.35, 0.9);
        const a = camA + flip * (F.home + v * F.span),
          r = R1(F.rad[0], F.rad[1]) * R;
        const x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          y = crownAt(x, z);
        const sc = -hidden(x, y + 0.1 * F.L, z) + 0.1 * y + R1(0, 0.01) - (room([x, y + 0.03, z]) < F.L * 0.6 ? 1 : 0);
        if (sc > bs) {
          bs = sc;
          best = { v, a, x, z };
        }
      }
      dir = best.v > u ? 1 : -1;
      u = best.v;
      if (Math.abs(u) > 0.6) dir = -Math.sign(u);
      const kind = (i + Math.round(F.tone * 2)) % 5;
      const nest = kind === 3 ? 1 : kind === 1 ? 0 : 0.5;
      const depth = F.depth + (nest === 1 ? -0.18 : nest === 0 ? 0.25 : R1(-0.04, 0.06));
      const ha = camA + 0.3 * (best.a - camA) + (rng.next() < 0.5 ? -1 : 1) * R1(1.15, 2.0);
      const yaw = Math.atan2(Math.cos(ha), Math.sin(ha));
      let y = under(best.x, best.z, yaw, F.L) + depth * F.L;
      if (nest < 1) y += Math.min(hidden(best.x, y, best.z), 0.2 * F.L);
      sites.push({
        p: [best.x, y, best.z],
        yaw,
        nest,
        dwell: nest === 1 ? R1(2.2, 3.2) : R1(1.6, 3.4),
        dart: 0.8,
        arc: 0.01,
        tilt: R1(-0.22, 0.22),
        trim: R1(-0.12, 0.14),
      });
    }
    return sites.map((s, i) => {
      const n = sites[(i + 1) % sites.length];
      const d = Math.hypot(n.p[0] - s.p[0], n.p[1] - s.p[1], n.p[2] - s.p[2]);
      let arc = s.arc;
      for (let k = 1; k < 8; k++) {
        const e = k / 8,
          x = s.p[0] + (n.p[0] - s.p[0]) * e,
          y = s.p[1] + (n.p[1] - s.p[1]) * e,
          z = s.p[2] + (n.p[2] - s.p[2]) * e;
        arc = Math.max(arc, Math.min(0.1, (crownAt(x, z) + 0.3 * F.L - y) / Math.sin(Math.PI * e)));
      }
      return { ...s, arc, dart: Math.max(s.dart, d / (F.L * 2.2)) };
    });
  };
  const NS = 360;
  const track = (S, L) => {
    const o = new Float32Array(NS * 9);
    for (let k = 0; k < NS; k++) {
      const st = samplePath(S, (k / NS) * duration),
        dx = Math.sin(st.yaw) * L * 0.35,
        dz = Math.cos(st.yaw) * L * 0.35;
      for (let j = 0; j < 3; j++) o.set([st.p[0] + dx * (j - 1), st.p[1], st.p[2] + dz * (j - 1)], k * 9 + j * 3);
    }
    return o;
  };
  const gap = (A, B, sh, stop) => {
    let m = 1e9;
    for (let k = 0; k < NS && m > stop; k++) {
      const a = k * 9,
        b = ((k + sh) % NS) * 9;
      if (Math.abs(A[a + 3] - B[b + 3]) > 0.2 || Math.abs(A[a + 5] - B[b + 5]) > 0.2) continue;
      for (let i = 0; i < 9; i += 3)
        for (let j = 0; j < 9; j += 3) {
          m = Math.min(
            m,
            Math.hypot(A[a + i] - B[b + j], (A[a + i + 1] - B[b + j + 1]) * 0.7, A[a + i + 2] - B[b + j + 2]),
          );
        }
    }
    return m;
  };
  const fish = [];
  for (const F of FAMILY) {
    let pick = null;
    for (let tries = 0; tries < 4; tries++) {
      const S = makeSchedule(route(F), duration, R1(0, 6)),
        T = track(S, F.L);
      for (let sh = 0; sh < (fish.length ? NS : 1); sh += 9) {
        let m = 1e9;
        for (const o of fish) m = Math.min(m, gap(o.T, T, sh, pick ? pick.sep : -1));
        if (!pick || m > pick.sep) pick = { ...F, S: { ...S, shift: (sh / NS) * duration }, sep: m, T0: T, sh };
        if (m > 0.07) break;
      }
      if (pick.sep > 0.05) break;
    }
    pick.T = new Float32Array(NS * 9);
    pick.T.set(pick.T0.subarray(pick.sh * 9));
    pick.T.set(pick.T0.subarray(0, pick.sh * 9), (NS - pick.sh) * 9);
    delete pick.T0;
    delete pick.sh;
    pick.seed = rng.next();
    fish.push(pick);
  }
  for (const f of fish) {
    for (const s of f.S.segs)
      if (s.nest === 1)
        s.p = [s.p[0], s.p[1] + 0.12 * f.L + Math.min(hidden(s.p[0], s.p[1] + 0.12 * f.L, s.p[2]), 0.15 * f.L), s.p[2]];
    const st = [];
    for (let i = 0; i < 512; i++) st.push(samplePath(f.S, ((i + 0.5) / 512) * duration));
    const at = (t) => st[Math.min(511, Math.floor((t / duration) * 512))];
    const quick = 0.1 / f.L;
    f.beatPh = phaseTable(
      (t) => {
        const s = at(t);
        return (1.2 + 1.6 * Math.min(s.speed / f.L, 4) + s.nest * 0.9) * Math.sqrt(quick);
      },
      duration,
      512,
    );
    f.pectPh = phaseTable(
      (t) => {
        const s = at(t);
        return (3.4 + 1.0 * s.nest - 1.0 * smooth(1.5, 3, s.speed / f.L)) * Math.sqrt(quick);
      },
      duration,
      512,
    );
  }
  const ub = storageBuffer(device, FISH_FLOATS * 4 * fish.length, 'clown.u');
  const data = new Float32Array(FISH_FLOATS * fish.length);
  const rep = [];
  const states = fish.map(() => null);
  const hr = host.F.rot;
  const hx = qrot(hr, [1, 0, 0]),
    hy = qrot(hr, [0, 1, 0]),
    hz = qrot(hr, [0, 0, 1]);
  const H3 = [hx[0], hy[0], hz[0], hx[1], hy[1], hz[1], hx[2], hy[2], hz[2]];
  function spine(phase, amp, curl, o) {
    const n = NSPINE,
      ds = 1 / (n - 1);
    const ang = (s) =>
      amp * (0.15 + 1.5 * s * s) * Math.sin(TAU * (s / 0.95) - phase) + curl * Math.max(s - 0.2, 0) * 1.2;
    let mean = 0;
    for (let k = 0; k < 4; k++) mean += ang((k / 3) * 0.3);
    mean /= 4;
    let x = 0,
      z = 0.5;
    for (let k = 0; k < n; k++) {
      const s = k * ds;
      data[o + k * 4] = x;
      data[o + k * 4 + 1] = z;
      data[o + k * 4 + 2] = ang(s) - mean;
      data[o + k * 4 + 3] = 0;
      const am = ang(s + ds * 0.5) - mean;
      x -= Math.sin(am) * ds;
      z -= Math.cos(am) * ds;
    }
    const km = Math.round(0.35 * (n - 1));
    const cx = data[o + km * 4],
      cz = data[o + km * 4 + 1] - (0.5 - km * ds);
    for (let k = 0; k < n; k++) {
      data[o + k * 4] -= cx;
      data[o + k * 4 + 1] -= cz;
    }
  }
  function update(t) {
    rep.length = 0;
    fish.forEach((f, i) => {
      const st = fishState(f.S, t, f.L);
      states[i] = st;
      const bl = st.sp / f.L;
      const o = i * FISH_FLOATS;
      const wag = Math.sin((t * TAU * (29 + 4 * i)) / duration + f.seed * 6) * 0.1 * (0.5 + 0.7 * st.nest);
      const yaw = st.yaw + wag * 0.5,
        pitch = st.pitch,
        roll = st.roll + 0.12 * Math.sin((t * TAU * (23 + 3 * i)) / duration + f.seed * 6) * (0.5 + st.nest);
      const cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch),
        cr = Math.cos(roll),
        sr = Math.sin(roll);
      const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
      const Rx = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
      const Rz = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
      const M = m3(H3, m3(m3(Ry, Rx), Rz));
      const wp = host.F.toWorld(st.p);
      data.set([M[0], M[3], M[6], 0, M[1], M[4], M[7], 0, M[2], M[5], M[8], 0, wp[0], wp[1], wp[2], 1], o);
      const beatPh = f.beatPh(t),
        pectPh = f.pectPh(t);
      const swim = smooth(0.3, 2.5, bl);
      const amp = 0.1 + 0.22 * swim + 0.14 * st.nest;
      const pectAmp = (1 - 0.75 * smooth(1.5, 3.5, bl)) * (0.8 + 0.3 * st.nest);
      data.set([f.L, beatPh, amp, pectPh], o + 16);
      data.set([pectAmp, 0, 0, swim], o + 20);
      data.set([f.seed, st.nest, 0.3 * Math.sin((t * TAU * 5) / duration + i), f.tone], o + 24);
      const curl = Math.max(-1, Math.min(1, -st.yawRate * 0.25)) * 0.5 + wag;
      spine(beatPh, amp, curl, o + 28);
      const P = (s, lx = 0) => {
        const k = Math.min(Math.floor(s * (NSPINE - 1)), NSPINE - 2),
          u = s * (NSPINE - 1) - k;
        const a = o + 28 + k * 4,
          b = a + 4;
        const x = data[a] + (data[b] - data[a]) * u + lx,
          z = data[a + 1] + (data[b + 1] - data[a + 1]) * u;
        const l = [x * f.L, 0, z * f.L];
        return [
          M[0] * l[0] + M[1] * l[1] + M[2] * l[2] + wp[0],
          M[3] * l[0] + M[4] * l[1] + M[5] * l[2] + wp[1],
          M[6] * l[0] + M[7] * l[1] + M[8] * l[2] + wp[2],
        ];
      };
      rep.push({ a: P(0.12), b: P(0.62), r: f.L * 0.32, k: 1 });
      rep.push({ a: P(0.62), b: P(0.95), r: f.L * 0.2, k: 1 });
    });
    device.queue.writeBuffer(ub, 0, data);
    return rep;
  }
  const worldState = (i) => {
    const o = i * FISH_FLOATS;
    return {
      p: [data[o + 12], data[o + 13], data[o + 14]],
      fwd: [data[o + 8], data[o + 9], data[o + 10]],
      up: [data[o + 4], data[o + 5], data[o + 6]],
      L: fish[i].L,
      st: states[i],
    };
  };
  return {
    fish,
    states,
    update,
    worldState,
    get repulsors() {
      return rep;
    },
    guest: {
      vertices: mesh.vertices,
      indices: mesh.indices,
      instances: fish.length,
      buffer: ub,
      shadow: (c) => c === 0,
    },
  };
}
