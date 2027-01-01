export const AW = 2048,
  GUT = 8;

const R = {
  wokIn: [0, 0, 1024, 1024, 0, 0],
  wokOut: [1024, 0, 512, 512, 0, 0],
  cast: [1536, 0, 512, 512, 1, 1],
  wood: [1024, 512, 256, 512, 1, 0],
  lwood: [1280, 512, 256, 512, 1, 0],
  cupIn: [1536, 512, 256, 256, 0, 0],
  cupOut: [1792, 512, 256, 256, 0, 0],
  shaft: [1536, 768, 512, 128, 0, 1],
  neck: [1536, 896, 256, 128, 1, 0],
  ferrule: [1792, 896, 256, 128, 1, 0],
  rim: [0, 1024, 2048, 64, 1, 0],
  lip: [0, 1088, 1024, 64, 1, 1],
  loop: [1024, 1088, 512, 128, 0, 1],
  saddle: [1536, 1152, 256, 192, 0, 0],
  collar: [1792, 1152, 256, 128, 1, 0],
  rivet0: [0, 1152, 128, 128, 0, 0],
  rivet1: [128, 1152, 128, 128, 0, 0],
  rivet2: [256, 1152, 128, 128, 0, 0],
  rivet3: [384, 1152, 128, 128, 0, 0],
  forge: [512, 1152, 256, 256, 1, 1],
};
export const AH_USED = 1408;

const { PI, cos, sin, atan2, hypot } = Math,
  TAU = PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => hypot(a[0], a[1], a[2]),
  nrm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function frameOf(o, ax, L, r) {
  const a = nrm(ax),
    e1 = nrm(cross(Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a));
  return { o, a, e1, e2: cross(a, e1), L, r };
}

export function layout(F, ext) {
  const g0 = frameOf(F.g0.a, sub(F.g0.b, F.g0.a), len(sub(F.g0.b, F.g0.a)), F.g0.r),
    g1 = frameOf(F.g1.a, sub(F.g1.b, F.g1.a), len(sub(F.g1.b, F.g1.a)), F.g1.r);
  const neckL = len(sub(F.g0.b, F.root)),
    neck = frameOf(F.root, sub(F.g0.b, F.root), neckL, 0.014);
  const mm = (x) => x * 1000;
  const size = {
    wokIn: [500, 500],
    wokOut: [500, 500],
    cast: [160, 160],
    forge: [64, 64],
    wood: [mm(TAU * g0.r), mm(g0.L)],
    lwood: [mm(TAU * g1.r), mm(g1.L)],
    cupIn: [156, 156],
    cupOut: [156, 156],
    shaft: [mm(ext.shaft || 0.25), 44],
    neck: [mm(TAU * 0.014), mm(neckL) + 12],
    ferrule: [mm(TAU * g0.r), 36],
    rim: [mm(TAU * F.W.R), 14],
    lip: [mm(TAU * 0.0568), 10],
    loop: [mm(ext.loop || 0.165), 36],
    saddle: [90, 72],
    collar: [mm(TAU * 0.012), 32],
    rivet0: [16, 16],
    rivet1: [16, 16],
    rivet2: [16, 16],
    rivet3: [16, 16],
  };
  const tiles = Object.keys(R).map((name, id) => ({
    name,
    id,
    rect: R[name].slice(0, 4),
    wrap: R[name].slice(4),
    mm: size[name],
  }));
  const T = Object.fromEntries(tiles.map((t) => [t.name, t]));
  return { tiles, T, g0, g1, neck };
}

function cyl(fr, p, v0, vlen, circ) {
  const d = sub(p, fr.o),
    a = dot(d, fr.a),
    x = dot(d, fr.e1),
    y = dot(d, fr.e2),
    r = Math.max(hypot(x, y), 0.002);
  const th = atan2(y, x),
    c = x / r,
    s = y / r,
    tg = add(mul(fr.e1, -s), mul(fr.e2, c));
  return { u: th / TAU + 0.5, v: (a - v0) / vlen, gu: mul(tg, circ / (TAU * r * 1000)), gv: fr.a };
}
const planar = (x, y, half, ex = [1, 0, 0], ey = [0, 0, 1]) => ({
  u: (x / half) * 0.5 + 0.5,
  v: (y / half) * 0.5 + 0.5,
  gu: ex,
  gv: ey,
});

export const WOK_C = 3.4,
  CUP_C = 75;
const bowl = (x, z, c, half, slope) => {
  const r = hypot(x, z),
    k = 1 + c * r * r,
    kr = 1 + 3 * c * r * r;
  const cx = r > 1e-6 ? x / r : 1,
    cz = r > 1e-6 ? z / r : 0,
    sl = slope(r),
    il = 1 / hypot(1, sl),
    g = kr * il;
  const R = [cx * g * il, sl * il * g, cz * g * il],
    T = [-cz * k, 0, cx * k];
  return {
    u: ((x * k) / half) * 0.5 + 0.5,
    v: ((z * k) / half) * 0.5 + 0.5,
    gu: add(mul(R, cx), mul(T, -cz)),
    gv: add(mul(R, cz), mul(T, cx)),
  };
};

const KN = Array.from({ length: 18 }, (_, i) => {
  const h = (k) => {
    const x = sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { a: ((i + h(1) * 0.8) / 18) * TAU - PI, w: 0.025 + 0.05 * h(2), d: 0.7 + 1.1 * h(3), n: (h(4) - 0.4) * 1.6 };
});
export function lipKnock(a) {
  const fromH = Math.abs(atan2(sin(a + PI / 2), cos(a + PI / 2))),
    free = Math.min(1, Math.max(0, (fromH - 0.3) / 0.3), Math.max(0, (PI - fromH - 0.3) / 0.2));
  let dn = 0,
    inw = 0;
  for (const k of KN) {
    const e = atan2(sin(a - k.a), cos(a - k.a)) / k.w;
    if (e * e > 9) continue;
    const g = Math.exp(-e * e);
    dn = Math.max(dn, g * k.d);
    inw += g * k.n;
  }
  return [0, 0];
}

export function mapVerts(G, M, Lo) {
  const { F, AX, nv } = M,
    v = G.v,
    { T, g0, g1, neck } = Lo,
    out = new Float32Array(nv * 12);
  const riv = F.rivets.map((r) => frameOf(r.c, r.n, 0, 0.005));
  for (let i = 0; i < nv; i++) {
    const part = AX[i * 8 + 6];
    if (!part) continue;
    const p = [v[i * 20], v[i * 20 + 1], v[i * 20 + 2]],
      d = [AX[i * 8], AX[i * 8 + 1], AX[i * 8 + 2]],
      s = AX[i * 8 + 4],
      t = AX[i * 8 + 5],
      k = AX[i * 8 + 7];
    let m,
      tile,
      gs = 1,
      kn = [0, 0];
    switch (part) {
      case 1:
      case 2: {
        tile = part === 1 ? T.wokIn : T.wokOut;
        m = bowl(p[0], p[2], WOK_C, 0.25, (r) => 2 * F.W.K * r);
        const e = Math.min(1, Math.max(0, (hypot(p[0], p[2]) / F.W.R - 0.86) / 0.12));
        if (e > 0) {
          const w = e * e * (3 - 2 * e);
          kn = lipKnock(atan2(p[2], p[0])).map((x) => x * w);
        }
        break;
      }
      case 3: {
        tile = T.rim;
        const a = atan2(p[2], p[0]);
        kn = lipKnock(a);
        const c = cos(a),
          sn = sin(a),
          q = t * TAU * 0.8 - 0.6;
        m = { u: a / TAU + 0.5, v: t, gu: [-sn, 0, c], gv: [-c * sin(q), cos(q), -sn * sin(q)] };
        break;
      }
      case 4:
        tile = T.neck;
        m = cyl(neck, p, -0.006, neck.L + 0.012, tile.mm[0]);
        break;
      case 5: {
        tile = T.saddle;
        const r = hypot(p[0], p[2]),
          sl = 2 * F.W.K * r,
          il = 1 / hypot(1, sl);
        m = { u: s, v: t, gu: [1 / Math.max(0.4, 1 - 0.5 * t), 0, 0], gv: [0, -sl * il, il] };
        break;
      }
      case 6: {
        tile = T['rivet' + k];
        const fr = riv[k],
          q = nrm(sub(p, fr.o)),
          h = dot(q, fr.a),
          x = dot(q, fr.e1),
          y = dot(q, fr.e2),
          l = hypot(x, y) || 1e-6;
        const arc = Math.acos(Math.max(-1, Math.min(1, h))) * 5;
        m = planar((x / l) * arc, (y / l) * arc, 8, fr.e1, fr.e2);
        break;
      }
      case 7:
        tile = T.ferrule;
        m = cyl(g0, p, g0.L - 0.022, 0.036, tile.mm[0]);
        break;
      case 8:
      case 12:
      case 13: {
        tile = part === 8 ? T.loop : part === 12 ? T.lip : T.shaft;
        const tg = M.tan && M.tan.get(i);
        const A = tg || [0, 0, 1];
        let Bv = nrm(cross(A, d));
        if (M.tsign && M.tsign[part] < 0) Bv = mul(Bv, -1);
        if (part === 12) {
          const a = atan2(p[2] - F.cup[2], p[0] - F.cup[0]);
          m = { u: a / TAU + 0.5, v: t, gu: [-sin(a), 0, cos(a)], gv: Bv };
        } else m = { u: s / (k || 1), v: t, gu: A, gv: Bv };
        break;
      }
      case 9:
      case 15: {
        const fr = part === 9 ? g0 : g1;
        tile = part === 9 ? T.wood : T.lwood;
        m = cyl(fr, p, 0, fr.L, tile.mm[0]);
        break;
      }
      case 10:
      case 11:
        tile = part === 10 ? T.cupIn : T.cupOut;
        m = bowl(p[0] - F.cup[0], p[2] - F.cup[2], CUP_C, 0.078, (r) => {
          const q = Math.min(r, 0.058);
          return q / Math.sqrt(F.Rs * F.Rs - q * q);
        });
        break;
      case 14:
        tile = T.collar;
        m = cyl(g1, p, g1.L - 0.016, 0.032, tile.mm[0]);
        break;
      default:
        tile = part === 18 ? T.forge : T.cast;
        m = { u: 0, v: 0, gu: d, gv: [0, 0, 0] };
        gs = AX[i * 8 + 3];
    }
    out.set([m.u, m.v, tile.id, gs, m.gu[0], m.gu[1], m.gu[2], kn[0], m.gv[0], m.gv[1], m.gv[2], kn[1]], i * 12);
  }
  return out;
}
