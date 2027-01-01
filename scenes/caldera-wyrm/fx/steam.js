import { f } from '../engine/util.js';
import { rng, clamp } from '../engine/math.js';

function sources(W, R, ok, seen) {
  if (Array.isArray(W.fumaroles) && W.fumaroles.length)
    return W.fumaroles
      .filter((s) => s.position)
      .map((s) => ({ p: s.position.slice(), s: clamp(s.strength ?? 0.5), kind: s.kind || 'fracture' }));
  const out = [],
    flow = W.flow || [],
    cand = [];
  for (let i = 0; i < 8000 && flow.length; i++) {
    const q = flow[Math.floor(R() * flow.length)],
      a = R() * 6.283,
      d = 25 + 600 * R() ** 1.5;
    const x = q[0] + Math.cos(a) * d,
      z = q[2] + Math.sin(a) * d,
      ld = W.sample('lavaDist', x, z);
    if (ld < 6) continue;
    const h0 = W.height(x, z);
    if (Math.abs(W.height(x + 15, z) - h0) + Math.abs(W.height(x, z + 15) - h0) > 16) continue;
    const fr = W.sample('fracture', x, z),
      su = W.sample('sulfur', x, z);
    cand.push({
      x,
      z,
      sc: fr + su + 0.6 * Math.exp(-ld / 30) + 0.6 * R() + seen(x, h0 + 30, z),
      kind: ld < 40 ? 'margin' : 'fracture',
    });
  }
  cand.sort((a, b) => b.sc - a.sc);
  const heads = [];
  for (const c of cand) {
    if (heads.length >= 6) break;
    if (
      Math.hypot(c.x - W.vent[0], c.z - W.vent[2]) > 250 &&
      W.sample('lavaDist', c.x, c.z) < 250 &&
      heads.every((h) => Math.hypot(h.x - c.x, h.z - c.z) > 170) &&
      ok([c.x, W.height(c.x, c.z), c.z])
    )
      heads.push(c);
  }
  heads.forEach((h, i) => {
    const S = Math.max(0.25, 1 - i * 0.13 - 0.08 * R()),
      n = 1 + Math.floor(R() * 2.6),
      dir = R() * 6.28;
    for (let k = 0; k < n; k++) {
      const o = k * (12 + 25 * R()),
        x = h.x + Math.cos(dir) * o,
        z = h.z + Math.sin(dir) * o;
      if (k && W.sample('lavaDist', x, z) < 4) continue;
      out.push({ p: [x, W.height(x, z), z], s: S * (k ? 0.35 + 0.3 * R() : 1), kind: h.kind });
    }
  });
  return out;
}

function sightLines(E) {
  const L = [],
    F = E.film;
  if (!F?.camera || !F?.path) return L;
  const W = E.W,
    casc = (W.flow || []).filter((p, i, a) => Math.hypot(p[0] - W.vent[0], p[2] - W.vent[2]) < 480);
  const pick = casc.length ? [0.1, 0.35, 0.6, 0.85].map((k) => casc[Math.floor(k * (casc.length - 1))]) : [];
  const D_ = E.duration || 30,
    last = Array.isArray(F.shots) ? F.shots[F.shots.length - 1] : null;
  const leave = Math.max((Number(F.liftoff) || 0) + 1, Math.min(D_ - 2, last?.start ?? last?.t0 ?? D_ - 4));
  for (let t = 0.25; t < D_; t += t > leave - 1 ? 0.5 : 1) {
    const c = F.camera(t),
      q = F.path(t);
    if (!c?.position || !q?.position) continue;
    const fov = ((c.fovY || 40) * Math.PI) / 180;
    L.push({
      a: c.position,
      b: [q.position[0], q.position[1] + 6, q.position[2]],
      fov,
      w: Math.hypot(c.position[0] - q.position[0], c.position[2] - q.position[2]) > 900 ? 0.5 : 1,
    });
    const fw = q.forward;
    if (
      fw &&
      t > leave &&
      (q.grounded ?? 0) < 0.5 &&
      Math.hypot(c.position[0] - q.position[0], c.position[2] - q.position[2]) < 500
    )
      for (const m of [25, 60, 100, 150, 200])
        L.push({
          a: c.position,
          b: [q.position[0] + fw[0] * m, q.position[1] + fw[1] * m + 4, q.position[2] + fw[2] * m],
          fov,
          w: 1,
          ahead: 1,
        });
    const fx = c.target[0] - c.position[0],
      fz = c.target[2] - c.position[2];
    for (const b of pick) {
      const dx = b[0] - c.position[0],
        dz = b[2] - c.position[2];
      if ((fx * dx + fz * dz) / (Math.hypot(fx, fz) * Math.hypot(dx, dz) || 1) > Math.cos(Math.min(1.4, fov)))
        L.push({ a: c.position, b, fov, w: 1, casc: 1 });
    }
  }
  return L;
}
function blocks(L, p, H, R, gas = false) {
  let worst = 0;
  for (const { a, b, fov, w: lw, casc, ahead } of L) {
    if (gas && (casc || lw < 1)) continue;
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      l2 = dx * dx + dz * dz || 1;
    const t = ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / l2;
    if (t < -0.02 || (t - 1.05) * Math.sqrt(l2) > (casc ? 0 : ahead ? 600 : gas ? 160 : 120)) continue;
    const cx = a[0] + dx * t,
      cz = a[2] + dz * t,
      cy = a[1] + (b[1] - a[1]) * t,
      dist = Math.sqrt(l2) * Math.max(t, 0);
    const off = Math.hypot(p[0] - cx, p[2] - cz);
    if (p[1] + H < cy - dist * fov * 0.35 - 10 || p[1] > cy + dist * fov * 0.5 + 10) continue;
    const core = ahead
      ? Math.max(15, dist * fov * 0.2) + R
      : gas
        ? Math.max(12, dist * fov * 0.14) + R * 0.8
        : Math.max(15, dist * fov * 0.22) + R * 0.6;
    const w = lw * (t <= 1.05 || gas || ahead ? 1 : 0.5) * clamp(1 - (off - core * 0.6) / (core * 0.8));
    worst = Math.max(worst, w);
  }
  return worst;
}

function gasSources(W, R, seen, L, w, views, sx) {
  const flow = W.flow || [];
  if (flow.length < 2) return [];
  const leavePts = views.filter((v) => v.late).map((v) => v.e);
  const mid = views.filter((v) => !v.late);
  const dist2 = (v, x, z) => Math.hypot(x - v.e[0], z - v.e[2]);
  const inFrame = (x, z) =>
    mid.map((v) => {
      const l = dist2(v, x, z);
      return l > 200 && l < 1000 ? sx(v, x + w[0] * 20, z + w[1] * 20) : 9;
    });
  let along = 0;
  const c = [];
  for (let i = 1; i < flow.length; i++) {
    const a = flow[i - 1],
      b = flow[i];
    along += Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (along < 420) continue;
    for (const o of [-80, -50, -25, 0, 25, 50, 80]) {
      const fl = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        x = b[0] - ((b[2] - a[2]) / fl) * o,
        z = b[2] + ((b[0] - a[0]) / fl) * o,
        y = W.height(x, z);
      if (Math.abs(y - W.height(b[0], b[2])) > 12 || W.sample('lavaDist', x, z) > 8) continue;
      let bl = 0;
      for (const [m, H, r] of [
        [0, 40, 14],
        [18, 65, 18],
        [50, 90, 26],
      ])
        bl = Math.max(bl, blocks(L, [x + w[0] * m, y, z + w[1] * m], H, r, true));
      if (bl > 0.4) continue;
      if (leavePts.some((e) => Math.hypot(e[0] - x, e[2] - z) < 120)) continue;
      const fs = inFrame(x, z);
      let n = 0,
        cut = 0;
      for (const o2 of fs) {
        const m = Math.abs(o2);
        n += 0.6 * clamp((1.05 - m) / 0.45);
        if (m > 0.9 && m < 1.4) cut += 0.25;
      }
      c.push({
        x,
        y,
        z,
        fs,
        sc:
          Math.min(n, 1.5) * 2 -
          Math.min(cut, 1) +
          seen(x, y + 50, z) * 0.3 +
          W.sample('open', x, z) * 0.5 +
          0.5 * R() -
          bl * 2 -
          Math.abs(o) * 0.004,
      });
    }
  }
  c.sort((a, b) => b.sc - a.sc);
  const heads = [],
    top = c.slice(0, 400);
  while (heads.length < 3) {
    let best = null,
      bs = -1e9;
    for (const q of top) {
      let sc = q.sc,
        ok = true;
      for (const h of heads) {
        if (Math.hypot(h.x - q.x, h.z - q.z) < 100) {
          ok = false;
          break;
        }
        for (let i = 0; i < q.fs.length; i++)
          if (Math.abs(q.fs[i]) < 1) sc -= 1.5 * clamp(1 - Math.abs(q.fs[i] - h.fs[i]) / 0.45);
      }
      if (ok && sc > bs) {
        const near = Math.min(1e9, ...L.map(({ a }) => Math.hypot(a[0] - q.x, a[2] - q.z)));
        if (near >= 170) {
          bs = sc;
          best = { ...q, near, best: sc };
        }
      }
    }
    if (!best || (heads.length >= 2 && bs < heads[0].best - 3 && mid.length)) break;
    heads.push(best);
  }
  return heads.map((h, i) => ({ p: [h.x, h.y, h.z], s: [0.95, 0.6, 0.4][i] - 0.08 * R(), kind: 'gas', near: h.near }));
}

const bow = (lean) => Math.min(0.4, 0.55 * lean);
const ax = (a, lean, H) => H * (lean * a - bow(lean) * a * (1 - a));
const ay = (a, lean, H) => H * (a + lean * bow(lean) * a * (1 - a));

let ENG = null;
export function placeSteam(E) {
  ENG = E;
  steamLightWGSL = lightSrc();
  const { W } = E,
    R = rng(8123 + (E.seed || 0)),
    w = W.wind || [0.8, 0.6],
    wl = Math.hypot(w[0], w[1]) || 1,
    wd = [w[0] / wl, w[1] / wl],
    L = sightLines(E);
  const perch = E.film?.perch?.position || W.perch?.position || [0, 0, 0],
    vent = W.vent;
  let sun = E.lightConfig?.sun || [-0.935, 0.292, -0.199];
  const sl = Math.hypot(...sun) || 1;
  sun = sun.map((v) => v / sl);
  const out = [],
    views = [],
    D_ = E.duration || 30,
    F = E.film;
  const last = Array.isArray(F?.shots) ? F.shots[F.shots.length - 1] : null,
    leave = last?.start ?? last?.t0 ?? D_ - 4;
  for (let t = 1; F?.camera && t < D_; t += 1.5) {
    const c = F.camera(t);
    if (!c?.target) continue;
    const d = [c.target[0] - c.position[0], c.target[2] - c.position[2]],
      l = Math.hypot(...d) || 1;
    views.push({
      e: c.position,
      d: [d[0] / l, d[1] / l],
      h: Math.atan(Math.tan(((c.fovY || 40) * Math.PI) / 360) * 1.6),
      late: t > leave,
    });
  }
  const sx = (v, x, z) => {
    const a = x - v.e[0],
      b = z - v.e[2],
      fw = a * v.d[0] + b * v.d[1];
    return fw > 1 ? (b * v.d[0] - a * v.d[1]) / fw / Math.tan(v.h) : 9;
  };
  const seen = (x, y, z) => {
    let n = 0;
    for (const v of views) {
      if (v.late) continue;
      const a = x - v.e[0],
        b = z - v.e[2],
        l = Math.hypot(a, b);
      if (l > 200 && l < 1300) {
        const cs = (a * v.d[0] + b * v.d[1]) / l;
        if (cs > Math.cos(v.h * 0.8)) n += 0.3 * (1.3 - l / 1500);
      }
    }
    return Math.min(n, 1.5);
  };
  const fum = sources(
    W,
    R,
    (p) => Math.hypot(p[0] - perch[0], p[2] - perch[2]) > 90 && blocks(L, p, 80, 20) < 0.4,
    seen,
  ).sort((a, b) => b.s - a.s);
  const heads = [];
  for (const s of fum) {
    const h = heads.find((q) => Math.hypot(q.p[0] - s.p[0], q.p[2] - s.p[2]) < 110);
    if (h) h.s = clamp(h.s + 0.35 * s.s);
    else heads.push({ ...s });
  }
  const list = [
    ...gasSources(W, R, seen, L, wd, views, sx),
    ...heads.filter((s) => s.s >= 0.25 && W.sample('lavaDist', s.p[0], s.p[2]) < 60).slice(0, 4),
  ];
  list.forEach((s) => {
    const gas = s.kind === 'gas';
    if (out.length >= MAXS) return;
    const [x, , z] = s.p,
      y = W.ground ? W.ground(x, z) : s.p[1];
    const along = Math.hypot(x - vent[0], z - vent[2]);
    if (along < 230 || Math.hypot(x - perch[0], z - perch[2]) < 60 || (!gas && s.kind === 'crater')) return;
    let H = gas ? 50 + 40 * s.s * (0.9 + 0.2 * R()) : 45 + 80 * Math.pow(s.s, 1.3) * (0.85 + 0.3 * R());
    let dens = gas ? 0.6 + 0.2 * s.s : 0.7 + 0.2 * s.s;
    const beside = !gas && along < 330 && W.sample('lavaDist', x, z) < 80;
    if (beside) H = Math.min(H, 50);
    const shelter = W.layers.shelter ? W.sample('shelter', x, z) : 0.5;
    let lean = gas
      ? 0.85 + 0.9 * (1.25 - s.s) * (0.7 + 0.5 * R())
      : 0.7 + (0.8 * (1 - clamp(shelter, 0, 0.7)) * (0.7 + 0.6 * R())) / (0.8 + 0.3 * s.s);
    if (!gas && s.s < 0.75) {
      let sh = 0;
      for (let d = 10; d < 4000; d *= 1.2) sh = Math.max(sh, W.height(x + sun[0] * d, z + sun[2] * d) - y - sun[1] * d);
      if (sh > H) return;
    }
    const ang = (R() - 0.5) * 0.3,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      dx = wd[0] * ca - wd[1] * sa,
      dz = wd[0] * sa + wd[1] * ca;
    const grow = gas ? 0.2 + 0.1 * R() : 0.18 + 0.06 * R(),
      r0 = (gas ? 0.08 + 0.03 * R() : 0.06 + 0.03 * R()) * H;
    let b = 0;
    for (const a of [0, 0.35, 0.7, 1]) {
      const o = ax(a, lean, H);
      b = Math.max(
        b,
        blocks(
          L,
          [x + dx * o, y, z + dz * o],
          ay(a, lean, H) + r0 + grow * a * H,
          (r0 + grow * a * H) * (gas ? 1.1 : 1.2),
          gas,
        ) * (a > 0.9 ? 0.5 : a > 0.6 ? 0.8 : 1),
      );
    }
    if (b > 0.55) return;
    H *= 1 - 0.3 * b;
    dens *= 1 - 0.6 * b;
    if (gas) H = Math.min(H, 30 + s.near * 0.5);
    let lo = y;
    for (let k = 0; k < 8; k++)
      lo = Math.min(lo, W.height(x + Math.cos(k * 0.785) * r0 * 1.5, z + Math.sin(k * 0.785) * r0 * 1.5));
    const sink = (gas ? 3 : 1) + clamp(y - lo, 0, H * 0.15);
    out.push({
      position: [x, y - sink, z],
      height: H + sink,
      radius: r0 + grow * H,
      strength: s.s,
      kind: s.kind,
      r0,
      grow,
      lean,
      dir: [dx, dz],
      dens,
      seed: Math.floor(R() * 900) + 1,
      crack: gas ? 1 : 0,
    });
  });
  const td = Number(F?.touchdown);
  if (F?.camera && Number.isFinite(td) && td > 0) {
    const sh = (Array.isArray(F.shots) ? F.shots : []).find(
        (q) => (q.start ?? q.t0) <= td && (q.end ?? q.t1 ?? 1e9) > td,
      ),
      i0 = sh ? F.shots.indexOf(sh) : -1;
    const a0 = Math.max(td - 4, sh ? (sh.start ?? sh.t0) : 0),
      nx = F.shots?.[i0 + 1],
      a1 = Math.min(td + 2, nx && i0 >= 0 ? (nx.start ?? nx.t0) : 1e9);
    const behind = (p) => {
      for (let t = a0 + 0.1; t < a1; t += 0.5) {
        const c = F.camera(t),
          m = steamMid(p, 0.5),
          d = [c.target[0] - c.position[0], c.target[2] - c.position[2]],
          v = [m[0] - c.position[0], m[2] - c.position[2]],
          l = Math.hypot(...v);
        const half = Math.atan(Math.tan(((c.fovY || 40) * Math.PI) / 360) * 1.8) + 0.1;
        if (
          l > Math.hypot(perch[0] - c.position[0], perch[2] - c.position[2]) &&
          (d[0] * v[0] + d[1] * v[1]) / (Math.hypot(...d) * l || 1) > Math.cos(half)
        )
          return true;
      }
      return false;
    };
    return out.filter((p) => p.kind === 'gas' || !behind(p));
  }
  return out;
}
export const steamMid = (p, k) => {
  const o = ax(k, p.lean, p.height);
  return [p.position[0] + p.dir[0] * o, p.position[1] + ay(k, p.lean, p.height), p.position[2] + p.dir[1] * o];
};

export const MAXS = 12;

const NP = 6;

const TUNE = {
  tau: 2.8,
  sun: 1.8,
  amb: 1.2,
  bo: 1.0,
  noise: 1.3,
  sc: 1.05,
  sh: 1.25,
  fwd: 1.3,
  speed: 1.0,
  ms: 1.05,
  fr: 1.2,
  wan: 0.9,
  puff: 1.15,
};
const K = (C, k) => C['s_' + k] ?? TUNE[k];

export const STEAM_DECL = /* wgsl */ `
struct fx_St { o: vec4f, d: vec4f, e: vec4f, g: vec4f, c: vec4f, push: vec4f };
struct fx_StU { n: vec4f, s: array<fx_St, ${MAXS}> };
@in uniform fx_st: fx_StU;
fn fx_sax(S: fx_St, a: f32) -> vec2f {
  let b = min(0.4, 0.55 * S.d.z) * a * (1.0 - a); return S.o.w * vec2f(S.d.z * a - b, a + S.d.z * b);
}
fn fx_sw(S: fx_St, a: f32) -> vec3f {
  let c = fx_sax(S, a); return S.o.xyz + vec3f(S.d.x * c.x + S.push.x * a * a, c.y, S.d.y * c.x + S.push.z * a * a);
}
`;

const has = (n) => {
  try {
    return !!ENG && new RegExp(`fn\\s+${n}\\s*\\(`).test(ENG.wgsl('light'));
  } catch {
    return false;
  }
};
const lightSrc = () => {
  const vis = has('lightSunVisibility') ? 'lightSunVisibility(pv)' : 'lightProbe(pv).sunVis';
  return (
    STEAM_DECL +
    /* wgsl */ `
@out tex fx_so: rgba16float;
fn fx_svis(S: fx_St, a: f32) -> f32 { let pv = fx_sw(S, a); return ${vis}; }
@compute @workgroup_size(${MAXS}, 2) fn main(@builtin(global_invocation_id) id: vec3u) {
  if f32(id.x) >= fx_st.n.x { return; }
  let S = fx_st.s[id.x]; let row = f32(id.y); let k = 0.12 + 0.63 * row;
  let p = fx_sw(S, k); let rd = normalize(p - F.eye.xyz);
  var Lp = lightProbe(p);
  var md = defaultMedium(); md.extinction = 0.02; md.albedo = vec3f(0.96, 0.97, 0.98); md.g = 0.6;
  var Z = Lp; Z.sunVis = 0.0; Z.sky = vec3f(0); Z.bounce = vec3f(0);
  let zero = lightMedia(Z, rd, md);

  let Lq = lightProbe(S.o.xyz + vec3f(0, 8, 0));
  var K = Z; K.sky = Lp.sky; var B = Z; B.bounce = max(Lp.bounce, Lq.bounce * (1.0 - row));
  let sky = max(lightMedia(K, rd, md) - zero, vec3f(0));
  let bo = max(lightMedia(B, rd, md) - zero, vec3f(0));

  let sun = min(mix(Lp.sun, vec3f(luma(Lp.sun)) * vec3f(1.18, 0.97, 0.78), 0.4), SUNC);
  let v0 = fx_svis(S, 0.08 + 0.25 * row); let v1 = fx_svis(S, 0.58 + 0.25 * row);
  textureStore(fx_so, vec2u(id.x * 3u, id.y), vec4f(sun, v0));
  textureStore(fx_so, vec2u(id.x * 3u + 1u, id.y), vec4f(mix(vec3f(luma(sky)), sky, 0.5), v1));
  let bd = select(Lp.bounceDir.x, Lp.bounceDir.z, id.y == 1u);
  textureStore(fx_so, vec2u(id.x * 3u + 2u, id.y), vec4f(bo, bd));
}`
  );
};

export let steamLightWGSL = lightSrc();

export const steamWGSL = (C) => {
  steamLightWGSL = lightSrc();
  const NST = Math.round(C.stSteps * 1.4);
  return (
    STEAM_DECL +
    /* wgsl */ `
fn fx_sv(i: i32, j: i32, r: i32) -> vec4f { return textureLoad(fx_sl, vec2i(i * 3 + j, r), 0); }
@in tex fx_sl;
const fx_NP = ${f(NP)};

struct fx_G { ch: vec2f, pp: vec2f, Lc: f32, icc: f32, bow: f32, T: f32, sd: i32, far: f32 };
fn fx_sL(S: fx_St, w: vec3f) -> vec3f { return vec3f(dot(w.xz, S.d.xy), w.y, dot(w.xz, vec2f(-S.d.y, S.d.x))); }

fn fx_sco(S: fx_St, G: fx_G, p: vec3f) -> vec3f {
  let s0 = sat(p.y / S.o.w); let l = fx_sL(S, p - vec3f(S.push.x, 0, S.push.z) * s0 * s0);
  let u = clamp(dot(l.xy, G.ch) * G.icc, -0.5, 1.3); let uc = sat(u);

  return vec3f(dot(l.xy, G.pp) - G.bow * uc * (1.0 - uc) + min(u, 0.0) * G.bow, l.z, u * G.Lc);
}
fn fx_sr(S: fx_St, u: f32) -> f32 { return S.e.w + S.d.w * S.o.w * pow(u, 0.75); }
fn fx_sreach(r: f32, u: f32) -> f32 { return r * (2.6 + 1.0 * min(u * 2.0, 1.0)); }
fn fx_sh3(G: fx_G, j: i32) -> vec3f { return h33(vec3i(j, G.sd, 23)); }

struct fx_Sf { m: f32, o: vec2f, g: vec3f, st: f32, r: f32, off: vec2f };

fn fx_smean(S: fx_St, G: fx_G, c: vec3f) -> fx_Sf {
  let u = c.z / G.Lc; let uc = sat(u); let r0 = fx_sr(S, uc);
  let e = G.T - u * fx_NP;
  let j = i32(floor(e)); let fr = fract(e); let sm = fr * fr * (3.0 - 2.0 * fr);
  let h = mix(fx_sh3(G, j), fx_sh3(G, j + 1), sm) - 0.5;
  let e2 = e * 0.37 + 11.0; let j2 = i32(floor(e2)); let f2 = fract(e2);
  let h2 = mix(fx_sh3(G, j2 + 977), fx_sh3(G, j2 + 978), f2 * f2 * (3.0 - 2.0 * f2)) - 0.5;
  let grow = smoothstep(0.0, 0.6, uc); let g1 = smoothstep(0.03, 0.35, uc);
  let off = (h.xy * 0.9 + h2.xy * 1.5) * r0 * grow * ${f(K(C, 'wan'))} * (1.0 - 0.4 * G.far);
  let surge = sat(0.55 + h2.z * 1.0 + h.z * 0.7);
  let r = r0 * (0.75 + 0.5 * surge);
  var o = c.xy - off;

  let drag = smoothstep(0.1, 0.8, uc) * sat(S.d.z * 1.1);
  let lee = sat(-o.x / r);
  let on = vec2f(o.x / (1.0 + 0.75 * lee * drag), o.y / (1.0 + 0.2 * uc)) / r;

  let life = 0.85 + 0.45 * surge;
  let st = (1.0 - smoothstep(life * 0.3, life, uc)) * (0.8 + 0.35 * surge);
  let env = 1.0 - smoothstep(0.8, 1.0, u);
  let rad = length(on);
  var m = exp(-rad * rad * 1.2) * st * env * 0.9;
  var g = vec3f(on, 0) * m * 0.6;

  let ej = i32(floor(e * 1.5)); let sp = G.Lc / (fx_NP * 1.5);
  for (var k = 0; k < 3; k++) {
    let jj = ej - 1 + k; let hh = h33(vec3i(jj, G.sd, 57));
    let dd = ((e * 1.5) - (f32(jj) + 0.25 + 0.5 * hh.x)) * sp;
    let rl = r * (0.6 + 0.45 * hh.y);
    let an = hh.z * 6.283 + F.eye.w * 0.25 * (hh.x - 0.5);
    let cl = vec2f(cos(an), sin(an)) * r * (0.25 + 0.4 * hh.x) * (1.0 - 0.5 * G.far);
    let ra = min(rl, sp * 1.1);
    let dl = vec3f((o - cl) / rl, dd / ra);
    let edge = sat((1.5 * sp - abs(((e * 1.5) - (f32(jj) + 0.5)) * sp)) / (0.5 * sp));
    let w = sat(1.0 - dot(dl, dl) * 0.6); let ml = w * w * 1.3 * st * env * edge * g1 * ${f(K(C, 'puff'))};
    m = max(m, ml) + 0.25 * min(m, ml); g += dl * ml * 1.8;
  }
  return fx_Sf(m * 1.15, on, g, st * env, r, off);
}
const fx_ROT = mat3x3f(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
fn fx_sbil(x: f32) -> f32 { return (x - 0.59) * 3.4; }

fn fx_steam(ro: vec3f, rd: vec3f, ta: f32, tb: f32, jit: f32, pix: f32, acc: ptr<function, fx_Acc>) {
  let n = min(i32(fx_st.n.x), ${MAXS});
  for (var i = 0; i < ${MAXS}; i++) {
    if i >= n || (*acc).T < 0.03 { break; }
    let S = fx_st.s[i]; let oc = S.c.xyz - ro; let tc = dot(oc, rd);
    if tc < ta || tc >= tb { continue; }
    let cq = oc - rd * tc; let d2 = S.c.w * S.c.w - dot(cq, cq); if d2 <= 0.0 { continue; }
    let kk = sqrt(d2); let H = S.o.w; let t0 = max(tc - kk, 0.0); let t1 = min(tc + kk, (*acc).far);
    if t1 <= t0 { continue; }
    let ch = vec2f(S.d.z, 1.0) * H; let Lc = length(ch);
    let rate = (5.0 + Lc * 0.07) * ${f(K(C, 'speed'))};
    let G = fx_G(ch, vec2f(-ch.y, ch.x) / Lc, Lc, 1.0 / (Lc * Lc), min(0.4, 0.55 * S.d.z) * Lc, F.eye.w * rate / Lc * fx_NP + S.g.y * 0.37, i32(S.g.y), smoothstep(600.0, 1400.0, tc));

    var a = t1; var b = t0; let cs = 2.0 * kk / 20.0;
    for (var j = 0; j < 20; j++) { let t = t0 + (f32(j) + 0.5) * cs; if t > t1 + cs { break; }
      let p = ro + rd * t - S.o.xyz; if p.y < -cs { continue; }
      let c = fx_sco(S, G, p); let u = c.z / Lc; let rr = fx_sreach(fx_sr(S, sat(u)), sat(u)) + cs * 0.6;
      if u > -0.08 - cs * 0.6 / Lc && u < 1.0 + cs * 0.6 / Lc && dot(c.xy, c.xy) < rr * rr { a = min(a, t - cs); b = max(b, t + cs); }
      }
    a = max(a, t0); b = min(b, t1); if b <= a { continue; }
    let nS = clamp(ceil((b - a) / max(H * 0.035, a * pix * 2.0)), 10.0, ${f(NST)});
    let ds = (b - a) / nS; var t = a + fract(jit + f32(i) * 0.618) * ds;

    let A0 = fx_sv(i, 0, 0); let A1 = fx_sv(i, 0, 1); let K0 = fx_sv(i, 1, 0); let K1 = fx_sv(i, 1, 1);
    let B0 = fx_sv(i, 2, 0); let B1 = fx_sv(i, 2, 1);
    let vis4 = vec4f(A0.a, A1.a, K0.a, K1.a); let lit = max(max(vis4.x, vis4.y), max(vis4.z, vis4.w)) > 0.01;
    let mu = dot(rd, SUN);

    let ph1 = min(mix(fx_hg(mu, 0.75), fx_hg(mu, 0.3), 0.4) + 0.25, 8.0) * ${f(K(C, 'fwd'))};
    let ph2 = (fx_hg(mu, 0.35) * 0.75 + 0.4) * ${f(K(C, 'ms'))};
    let chu = ch / Lc;
    let sl = fx_sL(S, SUN); let sq = vec3f(dot(sl.xy, G.pp), sl.z, dot(sl.xy, chu));
    let kl = normalize(vec3f(sl.x * 0.7, 1.0, sl.z * 0.7)); let kq = vec3f(dot(kl.xy, G.pp), kl.z, dot(kl.xy, chu));
    let bl = fx_sL(S, normalize(vec3f(B0.a, -0.8, B1.a))); let bq = vec3f(dot(bl.xy, G.pp), bl.z, dot(bl.xy, chu));
    let sunC = mix(A0.rgb, A1.rgb, 0.5) * 0.25 * ${f(K(C, 'sun'))};
    let ambK = ${f((K(C, 'amb') * C.stAmb) / 1.45)};
    let glow = B0.rgb / (0.6 + luma(B0.rgb) / max(luma(K0.rgb) * ambK, 0.01)) * ${f((K(C, 'bo') * C.stBo) / 1.6)} * vec3f(1.0, 0.95, 0.8);
    let trav = G.T / fx_NP * Lc;
    let sc = ${f((K(C, 'sc') * 1) / C.stScale)} / (0.5 * (H + Lc));
    let kr = fx_ROT * kl * sc; let sqr = fx_ROT * sl * sc; let drift = vec3f(chu * trav, 0);
    let lod = clamp(log2(max(tc, 50.0) * pix * sc * 128.0), 0.0, 3.0);
    let fine = sat(1.7 - lod * 0.6);
    let seed = fract(S.g.y * vec3f(0.1371, 0.3113, 0.7331));
    let far = G.far;
    let tau = S.g.x * ${f((K(C, 'tau') * C.stTau) / 2)};
    let churn = vec3f(0.5, 0.3, -1.0) * F.eye.w * 0.025;
    for (var j = 0; j < ${NST}; j++) { if f32(j) >= nS || (*acc).T < 0.03 { break; }
      let tt = t; t += ds; let p = ro + rd * tt - S.o.xyz;
      if p.y < -1.5 { continue; }
      let c = fx_sco(S, G, p); let ur = c.z / Lc; let u = max(ur, 0.0);
      if ur < -0.08 || u > 1.0 { continue; }
      let lim = fx_sreach(fx_sr(S, u), u); if dot(c.xy, c.xy) > lim * lim { continue; }
      let M = fx_smean(S, G, c); if M.m < 0.06 { continue; }

      let slip = clamp(M.o.x, -1.5, 1.5) * rate * (F.eye.w - 15.0) * 0.05;
      let nq = fx_ROT * ((fx_sL(S, p) - drift - vec3f(chu * slip, 0) - vec3f(G.pp * M.off.x, M.off.y) * 0.4) * sc) + seed;
      let n0 = fx_n(nq, lod);
      var n1 = vec4f(0.59, 0.53, 0.5, 0.5);
      let wq = vec3f(nq.y, nq.z * 0.8, nq.x) * 2.4 + churn + (n0.zwz - 0.5) * 0.1;
      if fine > 0.0 { n1 = mix(n1, fx_n(wq, min(lod + 1.25, 3.0)), fine); }
      let b0 = fx_sbil(n0.x); let b1 = fx_sbil(n1.x); let fil = (n0.y - 0.53) * 1.2 + (n1.y - 0.53) * 1.6;
      let wisp = sat(smoothstep(0.25, 0.95, u) * 0.9 + 0.35 * far + (1.0 - M.st) * 0.4 + (n0.z - 0.5) * 0.5 + sat(-M.o.x) * 0.2);
      let nz = (mix(b0, fil, 0.15 + 0.4 * wisp) + b1 * (0.5 - 0.15 * wisp)) * ${f(K(C, 'noise'))};
      let guard = smoothstep(0.06, 0.3, M.m);

      let thr = 0.5 + 0.1 * u - 0.2 * (1.0 - smoothstep(0.0, 0.2, u));
      let v = M.m * 1.35 - thr + nz * (mix(0.32, 0.47, smoothstep(0.05, 0.4, u)) + 0.23 * wisp);
      let core = sat(v / (0.22 + 0.6 * wisp + 0.08 * lod)) * guard;
      let fr = sat((v + 0.35 + 0.25 * fil) / 0.5) * guard;
      var d = core * (0.8 + 0.5 * sat(v)) + fr * fr * (0.1 + 0.3 * wisp) * ${f(K(C, 'fr'))} * (1.0 - core);
      if d < 0.005 { continue; }
      let root = smoothstep(-0.08, 0.0, ur + 0.03) * smoothstep(-1.0, 2.0 + H * (0.02 + 0.08 * S.g.z) * clamp(1.0 + 0.6 * b0, 0.4, 1.8), p.y + 0.5 * S.e.w * (1.0 - S.g.z));
      d *= (1.0 - 0.65 * smoothstep(0.1, 1.0, u)) * root * smoothstep(50.0, 150.0, tt) * (1.0 - smoothstep(0.85 * lim, lim, length(c.xy)));
      let al = 1.0 - exp(-d * tau / (M.r + 4.0) * ds);
      let gl = length(M.g); let Nn = M.g / max(max(gl, M.m * 0.6), 1e-4);
      let rr = M.r;

      let nk = fx_sbil(fx_n(nq + kr * (rr * 0.4), min(lod + 0.5, 3.0)).x);
      let ao = clamp(0.88 + 0.32 * dot(Nn, kq) + 0.35 * clamp(b0 - nk, -1.0, 1.0) - 0.1 * sat(M.m - 0.4) + 0.1 * b1, 0.55, 1.35);
      var col = mix(K0.rgb, K1.rgb, u) * ambK * ao;
      if lit {
        let vx = clamp((u - 0.08) * 4.0, 0.0, 3.0);
        let vis = mix(mix(vis4.x, vis4.y, sat(vx)), mix(vis4.z, vis4.w, sat(vx - 2.0)), sat(vx - 1.0));
        if vis > 0.005 {

          let proj = dot(M.o, sq.xy); let cross2 = max(dot(M.o, M.o) - proj * proj, 0.0);
          let span2 = sqrt(max(1.25 - cross2, 0.0));
          let through = max(span2 - proj, 0.0) * (0.5 + 0.5 * length(sq.xy));
          let l1 = fx_sbil(fx_n(nq + sqr * (rr * 0.2), lod).x);
          let l2 = fx_sbil(fx_n(nq + sqr * (rr * 0.55), min(lod + 0.6, 3.0)).x);
          let near = sat((M.m * 1.35 - thr + 0.15 + l1 * 0.6) / 0.7) * 1.6 + sat((M.m * 1.35 - thr + 0.1 + l2 * 0.6 - 0.3 * proj) / 0.8) * 2.2;
          let form = sat(0.5 - 0.9 * dot(Nn, sq)) * 2.6 + clamp((l1 - b0) * 0.8, -0.8, 1.2);
          let od = max(through * 1.9 * M.st + near * 1.15 + form * 0.8 - 0.6, 0.0) * ${f(K(C, 'sh'))} * (1.0 - 0.45 * u);
          col += sunC * vis * (1.0 - 0.25 * far) * (ph1 * exp(-od * 0.7) + ph2 * 1.05 * exp(-od * 0.3) * (0.55 + 0.45 * sat(M.m * 1.3)) + 0.15 * exp(-od * 0.1));
        }
      }
      if glow.r > 0.002 {
        col += glow * exp(-max(p.y, 0.0) / (8.0 + H * 0.18)) * (0.3 + 1.2 * sat(dot(Nn, bq) * 0.9 + 0.25 - (b0 - nk) * 0.3));
      }
      (*acc).L += (*acc).T * al * col; (*acc).w += (*acc).T * al * tt; (*acc).T *= 1.0 - al;
    }
  }
}`
  );
};
