import { wrap } from '../../../surfaces/kit.js';
import { NAVE_SPILLS, NAVE_SPOUT, NAVE_FRAME, NAVE_FRAME as F, naveRimR } from '../flow.js';
import { POUR_TAKE as T } from './take.js';

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const TOP = 1.198;
const CH = T.channel,
  AL = CH.along,
  CX = T.X0 - T.hlip[2],
  CZ = T.Z0 + T.hlip[0];

export function pourChannel(hx) {
  const n = AL.length - 1,
    q = Math.min(n - 1e-6, Math.max(0, ((hx - AL[0][0]) / (AL[n][0] - AL[0][0])) * n)),
    i = Math.floor(q),
    u = q - i;
  const g = (k) => mix(AL[i][k], AL[i + 1][k], u);
  return { fl: g(1), hw: g(2), wy: g(3), fw: g(4), wt: g(5) };
}

const rimAt = (s, dr = 0) => {
  const x = CX + s;
  let r = naveRimR(Math.asin(Math.min(0.9, Math.abs(x)) / 0.75)) + dr;
  return Math.sqrt(Math.max(0, r * r - x * x)) - CZ;
};

const TH = Math.max(0.055, Math.min(0.065, (CH.thick || 0.05) * 1.4));

function wallTop(hx) {
  const c = pourChannel(hx),
    r0 = rimAt(c.hw);
  const front = Math.min(TOP, c.fl + Math.max(0.05, (c.wy - c.fl) * 0.6));
  const t = mix(TOP + 0.004, front, ss(r0 + 0.03, Math.max(r0 + 0.08, 0.0), hx));
  return mix(T.bowlY - 0.06, t, ss(r0 - 0.14, r0 - 0.01, hx));
}

function append(g, V, I, like) {
  const n0 = g.position.length / 3,
    n = V.length;
  for (const k of Object.keys(g)) {
    const a = g[k];
    if (!a || !a.length || k === 'index') continue;
    const s = a.length / n0;
    if (s !== Math.floor(s)) return false;
  }
  for (const k of Object.keys(g)) {
    const a = g[k];
    if (!a || !a.length || k === 'index') continue;
    const s = a.length / n0,
      b = new a.constructor((n0 + n) * s);
    b.set(a);
    for (let i = 0; i < n; i++) {
      const src = V[i][k] || a.subarray(like * s, like * s + s);
      for (let j = 0; j < s; j++) b[(n0 + i) * s + j] = src[j] ?? a[like * s + j];
    }
    g[k] = b;
  }
  const ix = new Uint32Array(g.index.length + I.length);
  ix.set(g.index);
  for (let i = 0; i < I.length; i++) ix[g.index.length + i] = n0 + I[i];
  g.index = ix;
  return true;
}

function winding(g) {
  const P = g.position,
    N = g.normal,
    I = g.index;
  let s = 0;
  for (let t = 0; t < I.length && Math.abs(s) < 50; t += 3 * 97) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
      v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    s += Math.sign(n[0] * N[a] + n[1] * N[a + 1] + n[2] * N[a + 2]);
  }
  return s >= 0 ? 1 : -1;
}

function section(hx) {
  const c = pourChannel(hx),
    wt = Math.max(wallTop(hx), c.fl + 0.05),
    H = wt - c.fl,
    fl = c.fl - 0.004;
  const flare = CH.flare || 0.35,
    r0 = rimAt(0);
  const deep = TH * 0.8 + 0.08 * ss(0.0, r0 + 0.06, hx);
  const inner = (h) => Math.min(c.hw, c.fw + flare * h);
  const S = [],
    cap = TH * 0.45;
  const add = (s, y, cs, cy, cav, wear) => S.push([s, y, cs, cy, cav, wear]);
  const yb = fl - deep * 0.5;
  for (let i = 0; i <= 5; i++) {
    const s = ((c.fw - 0.03) * i) / 5;
    add(s, fl, s, yb, 0.5, 0);
  }
  const hTop = H - cap;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8,
      h = hTop * t * t * 0.6 + hTop * t * 0.4;
    const s = i === 0 ? c.fw - 0.012 : Math.max(c.fw - 0.012, inner(h) - 0.02 * (1 - ss(0, 0.04, h)));
    const hh = i === 0 ? 0.004 : h;
    add(s, fl + hh, s + TH * 0.5, Math.max(yb, fl + hh - deep * 0.5 * (1 - ss(0, 0.06, hh))), 0.5 - 0.3 * t, 0.1 * t);
  }
  const si = inner(hTop);
  for (let i = 1; i <= 7; i++) {
    const a = (Math.PI * i) / 8;
    add(si + TH / 2 - (Math.cos(a) * TH) / 2, fl + hTop + Math.sin(a) * cap, si + TH / 2, fl + hTop - 0.01, 0, 0.6);
  }
  const so = si + TH,
    yo = fl - deep,
    ro = Math.min(0.06, deep * 0.9);
  const outer = (h) => Math.min(c.hw, c.fw + flare * Math.max(h, 0)) + TH;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6,
      y = mix(fl + hTop, yo + ro, t),
      bead = 0.008 * Math.exp(-((t - 0.3) ** 2) / 0.02);
    add(
      Math.max(outer(y - fl), so - 0.02) + bead,
      y,
      outer(y - fl) - TH / 2,
      Math.max(y, yb),
      t > 0.4 && t < 0.6 ? 0.5 : 0.1 * t,
      0.4 * (1 - t) + bead * 40,
    );
  }
  const sc = Math.max(outer(0), so - 0.02);
  for (let i = 1; i <= 5; i++) {
    const a = ((Math.PI / 2) * i) / 5;
    add(sc - ro + Math.cos(a) * ro, yo + ro - Math.sin(a) * ro, sc - ro, Math.max(yb, yo + ro * 0.8), 0.3, 0.2);
  }
  for (let i = 1; i <= 5; i++) {
    const s = (sc - ro) * (1 - i / 5);
    add(s, yo - 0.012 * Math.sin(((Math.PI / 2) * i) / 5), s, yb, 0.4, 0);
  }
  return S;
}

function closeNotch(g) {
  const P = g.position,
    A0 = -0.5,
    A1 = 0.2,
    NB = 35,
    top = new Float32Array(NB),
    idx = [];
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1] - F.water;
    if (y < 1.08 || y > TOP + 0.03) continue;
    const [x, z] = F.l(P[i], P[i + 2]);
    if (z < 0.5) continue;
    const a = Math.atan2(x, z);
    if (a <= A0 || a >= A1) continue;
    const b = Math.min(NB - 1, Math.floor(((a - A0) / (A1 - A0)) * NB));
    top[b] = Math.max(top[b], y);
    idx.push(i, ((a - A0) / (A1 - A0)) * NB - 0.5);
  }
  for (let b = 0; b < NB; b++)
    if (!top[b]) {
      let l = b,
        r = b;
      while (l > 0 && !top[l]) l--;
      while (r < NB - 1 && !top[r]) r++;
      top[b] = top[l] && top[r] ? mix(top[l], top[r], (b - l) / (r - l)) : top[l] || top[r] || TOP;
    }
  const sm = Array.from(top, (_, b) => {
    let s = 0,
      w = 0;
    for (let k = -2; k <= 2; k++) {
      const q = top[Math.min(NB - 1, Math.max(0, b + k))],
        g = 3 - Math.abs(k);
      s += q * g;
      w += g;
    }
    return s / w;
  });
  for (let k = 0; k < idx.length; k += 2) {
    const q = Math.min(NB - 1.001, Math.max(0, idx[k + 1])),
      b = Math.floor(q),
      lift = Math.max(0, TOP - mix(sm[b], sm[b + 1], q - b));
    if (lift < 0.002) continue;
    const i = idx[k],
      y = P[i + 1] - F.water;
    P[i + 1] += lift * ss(1.08, TOP - lift - 0.01, y);
  }
}

export function pourCutRim(g) {
  const P = g.position,
    N = g.normal;
  let n = 0,
    like = -1,
    best = 1e9;
  const c0 = pourChannel(-0.1);
  closeNotch(g);
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1] - F.water;
    if (y < 0.8 || y > TOP + 0.03) continue;
    const [x, z] = F.l(P[i], P[i + 2]);
    if (z < 0.3) continue;
    const s = Math.abs(x - CX),
      hx = z - CZ;
    if (s > c0.hw + 0.2) continue;
    const dd = Math.abs(s - (c0.hw + 0.12)) + Math.abs(y - TOP) * 3 + (N[i + 1] < 0.8 ? 1 : 0);
    if (dd < best) {
      best = dd;
      like = i / 3;
    }
    const c = pourChannel(hx);
    if (s > c.hw + TH * 0.6) continue;
    const floor = c.fl - 0.02 + (Math.max(0, s - c.fw) / (CH.flare || 0.35)) * 0.8;
    const lim = mix(floor, wallTop(hx) - 0.03, ss(c.hw - 0.01, c.hw + TH * 0.3, s));
    if (y > lim) {
      P[i + 1] = lim + F.water;
      n++;
    }
  }
  if (like < 0 || !g.index) return n;
  const col = g.color ? Array.from(g.color.subarray(like * 4, like * 4 + 4)) : [0.3, 0.28, 0.23, 1];
  const ex = g.extra ? Array.from(g.extra.subarray(like * 4, like * 4 + 4)) : [0.3, 0, 0, 0.7];
  const uv0 = g.uv ? [g.uv[like * 2], g.uv[like * 2 + 1]] : [0, 0];
  const rows = [],
    x0 = Math.max(AL[0][0], rimAt(0) - 0.2),
    NA = 26;
  for (let i = 0; i <= NA; i++) rows.push({ hx: mix(x0, -0.012, i / NA), k: 0, dx: 0 });
  for (let i = 1; i <= 5; i++) {
    const a = ((Math.PI / 2) * i) / 5;
    rows.push({ hx: -0.012 + 0.012 * Math.sin(a), k: 1 - Math.cos(a), dx: 0.014 * Math.sin(a) });
  }
  const G = rows.map((r) => {
    const S = section(r.hx),
      full = [
        ...S.slice(1)
          .reverse()
          .map((q) => [-q[0], q[1], -q[2], q[3], q[4], q[5]]),
        ...S,
      ];
    const c = pourChannel(r.hx);
    return full.map((q) => {
      const k = r.k * 0.92,
        s = mix(q[0], q[2], k),
        y = mix(q[1], q[3], k);
      const back = Math.max(0, c.fl - y) * 0.5 * ss(-0.1, 0, r.hx);
      return { p: [CX + s, y, CZ + r.hx + r.dx - 0.012 - back], cav: q[4], wear: q[5] };
    });
  });
  const M = G[0].length,
    V = [],
    I = [],
    w = winding(g);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const W = (p) => F.w(p[0], p[1] + F.water, p[2]);
  const mid = (M - 1) >> 1,
    o = crs(sub(G[5][mid + 1].p, G[5][mid].p), sub(G[6][mid].p, G[5][mid].p))[1] > 0 ? 1 : -1;
  for (let j = 0; j < G.length; j++) {
    let arc = 0;
    for (let i = 0; i < M; i++) {
      const q = G[j][i];
      if (i) arc += Math.hypot(...sub(q.p, G[j][i - 1].p));
      const du = sub(G[j][Math.min(M - 1, i + 1)].p, G[j][Math.max(0, i - 1)].p),
        dv = sub(G[Math.min(G.length - 1, j + 1)][i].p, G[Math.max(0, j - 1)][i].p);
      let nn = crs(du, dv).map((v) => v * o);
      const l = Math.hypot(...nn) || 1;
      nn = nn.map((v) => v / l);
      const d = F.d(nn[0], nn[2]),
        sh = 1 - 0.55 * q.cav;
      V.push({
        position: W(q.p),
        normal: [d[0], nn[1], d[1]],
        uv: [uv0[0] + arc, uv0[1] + q.p[2]],
        color: [col[0] * sh, col[1] * sh, col[2] * sh, 1 - 0.4 * q.cav],
        wind: [0, q.wear * 0.3 - q.cav * 0.3, 0, q.cav * 0.8],
        extra: [Math.min(1, 0.3 + q.wear * 0.4 - q.cav * 0.4), q.cav * 0.3, Math.max(0, (TOP - q.p[1]) * 1.6), ex[3]],
      });
    }
  }
  for (let j = 0; j < G.length - 1; j++)
    for (let i = 0; i < M - 1; i++) {
      const a = j * M + i,
        b = a + 1,
        c = a + M,
        d = c + 1;
      if (o * w > 0) I.push(a, b, d, a, d, c);
      else I.push(a, d, b, a, c, d);
    }
  append(g, V, I, like);
  return n;
}

export function pourFillRim(g) {
  const P = g.position,
    c0 = pourChannel(-0.2),
    r0 = rimAt(0);
  for (let i = 0; i < P.length; i += 3) {
    const [x, z] = F.l(P[i], P[i + 2]);
    if (z < 0.3) continue;
    const s = x - CX,
      hx = z - CZ;
    const k = 1 - ss(c0.hw - 0.03, c0.hw + 0.08, Math.abs(s));
    if (k <= 0) continue;
    const r = Math.hypot(x, z),
      R = naveRimR(Math.atan2(x, z));
    const under = Math.min(T.bowlY, pourChannel(hx).wy - 0.02);
    let nz = z,
      ny = mix(T.bowlY, under, k * ss(r0 - 0.3, r0 - 0.1, hx));
    if (r > R - 0.04) {
      nz = z + 0.03 * k;
      ny = mix(T.bowlY, Math.min(T.bowlY, pourChannel(nz - CZ).wy - 0.05), k);
    }
    const w = F.w(x, ny + F.water, nz);
    P[i] = w[0];
    P[i + 1] = w[1];
    P[i + 2] = w[2];
  }
}

const f = (v) => (+v).toFixed(4),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`;

export function pourWetStone(m, K, rock) {
  const F = NAVE_FRAME;
  const fans = NAVE_SPILLS.map((s) => {
    const [x, z] = F.l(s.to[0], s.to[2]);
    return `  { let da = (ang - ${f(s.angle)}) * 0.8; let hw = ${f(s.width / 2)}; let fl = ${f(Math.sqrt(s.flow))};
    let spread = hw + 0.03 + drop * ${f(0.25 + 0.3 * Math.sqrt(s.flow))};
    let e = abs(da + st * 0.12) - spread;
    wet = max(wet, (1.0 - smoothstep(-0.02, 0.16, e)) * (0.75 + 0.25 * fl) * below);
    run = max(run, (1.0 - smoothstep(-0.04, 0.05, abs(da + st * 0.06) - hw * 0.9)) * below);
    let dl = length(rel - ${v2([x, z])});
    wet = max(wet, (1.0 - smoothstep(0.1, ${f(0.35 + 0.4 * s.flow)}, dl + st * 0.3)) * (1.0 - smoothstep(0.1, ${f(0.3 + 0.4 * s.flow)}, hgt + st * 0.3)) * fl); }`;
  }).join('\n');
  const help =
    K.wgsl +
    /* wgsl */ `
var<private> pourNotch: f32 = 0.0;
fn pourWet(wp: vec3f) -> vec2f {
  pourNotch = 0.0;
  let rel0 = wp.xz - ${v2([F.c[0], F.c[2]])};
  if (dot(rel0, rel0) > 4.0 || wp.y > ${f(NAVE_SPOUT.from[1] + 0.1)}) { return vec2f(0.0); }
  let rel = vec2f(dot(rel0, ${v2(F.ex)}), dot(rel0, ${v2(F.ef)}));
  let ang = atan2(rel.x, max(rel.y, 0.05)); let drop = max(${f(F.c[1])} - wp.y, 0.0); let hgt = wp.y - ${f(F.water)};
  let su = select(ang * 0.8, rel.x, rel.y < 0.15);
  let s1 = tnoise4(vec2f(su * 2.2, wp.y * 0.25 + 0.3)) - 0.5; let s2 = tnoise4(vec2f(su * 7.0 + 0.7, wp.y * 0.7)) - 0.5;
  let st = s1.x * 1.2 + s2.y * 0.7;
  let below = (1.0 - smoothstep(${f(F.c[1] + 0.01)}, ${f(F.c[1] + 0.06)}, wp.y)) * smoothstep(-0.3, 0.0, rel.y);
  var wet = 0.0; var run = 0.0;
  ${fans}
  { let da = abs(ang - ${f(NAVE_SPILLS[0].angle)}) * 0.8 - ${f(NAVE_SPILLS[0].width / 2)};
    let nt = (1.0 - smoothstep(0.0, 0.08, da + st * 0.04)) * smoothstep(${f(F.c[1] - 0.15)}, ${f(F.c[1] - 0.08)}, wp.y) * (1.0 - smoothstep(${f(F.c[1] + 0.02)}, ${f(F.c[1] + 0.05)}, wp.y)) * step(0.5, rel.y);
    wet = max(wet, nt); run = max(run, nt); pourNotch = nt;
  }
  let ds = ${f(NAVE_SPOUT.from[1])} - wp.y;
  let cone = (1.0 - smoothstep(0.05 + ds * 0.3, 0.2 + ds * 0.5, abs(rel.x + st * 0.2))) * smoothstep(0.0, 0.15, ds) * step(${f(F.c[1] - 0.02)}, wp.y) * (1.0 - smoothstep(0.2, 0.4, rel.y));
  wet = max(wet, cone * 0.9); run = max(run, cone * smoothstep(0.0, 0.3, st));
  return saturate(vec2f(wet + st * 0.5 * step(0.01, wet), run * (0.6 + st)));
}
`;
  const body = `  let pourK = saturate(srfNavePourK());
if (pourK > 0.0) { let ww = pourWet(si.wp) * pourK;
  if (ww.x > 0.0) {
    let dk = wetAlbedo(s.albedo, 0.8) * vec3f(0.78, 0.8, 0.72);
    s.albedo = mix(s.albedo, dk * mix(1.0, 0.75, ww.y), ww.x * ${rock ? '0.8' : '0.9'});
    s.roughness = mix(s.roughness, min(s.roughness, 0.32), ww.y * 0.8);
    s.albedo *= 1.0 - 0.45 * pourNotch * pourK;
  } }`;
  return wrap(m, body, help, 'wtrNave');
}
