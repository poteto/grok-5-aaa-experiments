import { lerp3, clamp, mix, Out, curve } from './lib.js';
import { KINDS, spine, growBlade, foot } from './blade.js';
import { exposure } from './light.js';

const FALL = [
  [0, 0.5],
  [0.3, 0.9],
  [0.6, 1.25],
  [1, 1.05],
];
export const LEAD = { age: 0.12, k: 2.0, t: 1.3, ao: 0.24, lt: 0.8, hue: 0.1, fall: FALL, deep: [-0.15, 0.15], lod: 0 };
export const MID = { age: 0.4, k: 1.17, t: 1.0, ao: 0.0, lt: 0, hue: 0, fall: FALL, deep: [-0.18, 0.03], lod: 1 };
export const OLD = {
  age: 0.75,
  k: 0.91,
  t: 0.8,
  ao: -0.24,
  lt: -0.8,
  hue: -0.3,
  fall: [
    [0, 0.85],
    [1, 1.05],
  ],
  deep: [-0.24, -0.03],
  lod: 2,
};
const BODY = { ...OLD, k: 1.1, ao: -0.18 };

export const PIECES = [
  {
    name: 'chain-frame',
    kind: 'chain',
    at: [-3.65, -17.6],
    lift: 0.25,
    tone: 1.1,
    phase: 0.41,
    want: 0.4,
    replaces: 'chain-shade',
    base: [-4.15, -17.75, -3.35, -16.35],
    cut: [-4.0, -17.65, -3.75, -17.4],
    open: [
      [0, 0.22],
      [0.1, 0.19],
      [0.2, 0.165],
      [0.3, 0.17],
      [0.36, 0.22],
      [0.42, 0.27],
      [0.5, 0.32],
    ],
    box: [-4.8, -18.4, -2.5, -15.9],
    top: 1.3,
    fronds: [
      [
        LEAD,
        [
          [0.488, 0.463, 4.135],
          [0.46, 0.33, 4.089],
          [0.415, 0.229, 4.045],
          [0.359, 0.165, 4.004],
          [0.298, 0.16, 3.975],
          [0.239, 0.208, 3.958],
          [0.184, 0.273, 3.95],
        ],
        {
          roll: -1.069,
          vee: 0.2,
          wide: 1.36,
          seed: 141,
          stipe: 0.08,
          gap: 0.52,
          k: 2.8,
          ao: 0.36,
          fall: [
            [0, 0.8],
            [0.2, 1.1],
            [0.5, 1.3],
            [0.8, 1.35],
            [1, 1.25],
          ],
          deep: [-0.1, 0.3],
          hue: 0.9,
        },
      ],
      [
        OLD,
        [
          [0.488, 0.461, 4.153],
          [0.485, 0.367, 4.132],
          [0.468, 0.28, 4.134],
          [0.442, 0.209, 4.155],
          [0.41, 0.158, 4.192],
          [0.374, 0.131, 4.243],
          [0.337, 0.116, 4.3],
        ],
        { roll: -0.467, seed: 154, lod: 1, k: 1.15, ao: -0.15 },
      ],
      [
        LEAD,
        [
          [0.488, 0.464, 4.121],
          [0.472, 0.384, 4.066],
          [0.436, 0.328, 3.986],
          [0.388, 0.303, 3.9],
          [0.338, 0.317, 3.824],
          [0.291, 0.351, 3.759],
          [0.243, 0.394, 3.7],
        ],
        {
          roll: -0.686,
          wide: 1.34,
          seed: 167,
          age: 0.25,
          stipe: 0.1,
          hue: 0.6,
          fall: [
            [0, 0.6],
            [0.3, 1],
            [0.6, 1.3],
            [1, 1.25],
          ],
          k: 2.5,
          deep: [-0.15, 0.25],
        },
      ],
      [
        OLD,
        [
          [0.491, 0.46, 4.168],
          [0.491, 0.391, 4.145],
          [0.484, 0.323, 4.151],
          [0.47, 0.262, 4.186],
          [0.453, 0.21, 4.239],
          [0.432, 0.173, 4.313],
          [0.41, 0.15, 4.4],
        ],
        { roll: -0.316, seed: 180 },
      ],
      [
        BODY,
        [
          [0.496, 0.461, 4.157],
          [0.488, 0.409, 4.215],
          [0.477, 0.365, 4.286],
          [0.464, 0.333, 4.373],
          [0.45, 0.316, 4.473],
          [0.435, 0.317, 4.579],
          [0.42, 0.337, 4.679],
        ],
        { roll: 0.191, twist: -0.11, seed: 579987 },
      ],
      [
        BODY,
        [
          [0.503, 0.461, 4.159],
          [0.519, 0.402, 4.211],
          [0.536, 0.349, 4.277],
          [0.555, 0.308, 4.36],
          [0.574, 0.28, 4.458],
          [0.593, 0.268, 4.57],
          [0.61, 0.274, 4.688],
        ],
        { roll: 0.081, twist: -0.087, seed: 126030 },
      ],
      [
        BODY,
        [
          [0.499, 0.46, 4.173],
          [0.501, 0.396, 4.248],
          [0.503, 0.344, 4.347],
          [0.507, 0.308, 4.47],
          [0.51, 0.292, 4.611],
          [0.515, 0.297, 4.76],
          [0.519, 0.321, 4.902],
        ],
        { roll: -0.148, twist: 0.181, seed: 128801 },
      ],
      [
        BODY,
        [
          [0.491, 0.46, 4.172],
          [0.47, 0.4, 4.252],
          [0.449, 0.354, 4.351],
          [0.427, 0.325, 4.469],
          [0.406, 0.316, 4.602],
          [0.387, 0.328, 4.74],
          [0.373, 0.359, 4.873],
        ],
        { roll: -0.017, twist: -0.502, seed: 963220 },
      ],
      [
        BODY,
        [
          [0.505, 0.459, 4.183],
          [0.521, 0.386, 4.269],
          [0.541, 0.33, 4.382],
          [0.563, 0.296, 4.517],
          [0.586, 0.288, 4.668],
          [0.608, 0.305, 4.82],
          [0.627, 0.344, 4.956],
        ],
        { roll: -0.021, twist: 0.064, seed: 23168 },
      ],
      [
        BODY,
        [
          [0.495, 0.458, 4.196],
          [0.488, 0.405, 4.319],
          [0.483, 0.371, 4.466],
          [0.479, 0.358, 4.629],
          [0.476, 0.365, 4.797],
          [0.477, 0.392, 4.957],
          [0.481, 0.394, 5.121],
        ],
        { roll: -0.13, twist: -0.525, seed: 56548 },
      ],
      [
        BODY,
        [
          [0.481, 0.46, 4.168],
          [0.447, 0.392, 4.21],
          [0.408, 0.343, 4.272],
          [0.367, 0.318, 4.352],
          [0.327, 0.317, 4.446],
          [0.291, 0.341, 4.547],
          [0.263, 0.386, 4.647],
        ],
        { roll: 0.128, twist: 0.086, seed: 791417 },
      ],
      [
        OLD,
        [
          [0.483, 0.46, 4.168],
          [0.456, 0.405, 4.16],
          [0.425, 0.366, 4.172],
          [0.392, 0.346, 4.202],
          [0.359, 0.347, 4.246],
          [0.331, 0.366, 4.297],
          [0.308, 0.407, 4.347],
        ],
        { roll: 0.128, twist: 0.086, seed: 77, k: 1.04, ao: -0.12 },
      ],
      [
        MID,
        [
          [0.491, 0.46, 4.172],
          [0.465, 0.4, 4.185],
          [0.437, 0.354, 4.217],
          [0.408, 0.325, 4.269],
          [0.381, 0.316, 4.335],
          [0.357, 0.328, 4.407],
          [0.338, 0.359, 4.473],
        ],
        { roll: -0.017, twist: -0.502, seed: 78, lod: 2 },
      ],
      [
        OLD,
        [
          [0.488, 0.463, 4.135],
          [0.463, 0.376, 4.189],
          [0.423, 0.313, 4.245],
          [0.375, 0.271, 4.304],
          [0.321, 0.269, 4.375],
          [0.269, 0.299, 4.458],
          [0.22, 0.351, 4.55],
        ],
        { roll: -1.069, vee: 0.2, seed: 79, k: 1.4, ao: 0.04, lt: -0.2, wide: 1.2, hue: 0 },
      ],
    ],
  },
];

const fr = (x) => x - Math.floor(x),
  tri = (x) => Math.abs(fr(x) - 0.5) * 4 - 1,
  sm = (x) => x * (1.5 - 0.5 * x * x);

function toneAt(id, [x, y, z], age) {
  const pr = fr(id * 0.0313725 + 0.137),
    po = pr * 9,
    px = fr(pr * 5.731 + 0.13) - 0.5,
    py = fr(pr * 11.37 + 0.57) - 0.5,
    pz = fr(pr * 23.17 + 0.81) - 0.5;
  const g1 = sm(tri((x * 0.93 + y * 0.61 + z * 0.77) * 0.6 + po)),
    g2 = sm(tri((-x * 0.67 + y * 0.83 + z * 0.97) * 0.6 + 0.3 * g1 + po * 1.7));
  const g3 = sm(tri((x * 0.41 - y * 0.37 + z * 1.21) * 0.6 - 0.3 * g2 + po * 2.3)),
    g4 = sm(tri((-x * 0.81 + y * 0.37 - z * 0.62) * 0.6 + 0.35 * g2 - po));
  const grp = sm(clamp(g1 + g2 + g3 * 0.6, -1, 1)),
    mat = sm(clamp((g4 + g3 * 0.8 - g1 * 0.4) * 1.2 - py * 0.3, -1, 1));
  const dA = px * 0.4 + (grp * 0.6 - mat * 0.8) * 0.45,
    occ = clamp(-grp * 0.3 - g3 * 0.2, -0.6, 0.3);
  const spray = sm(
    clamp(
      (tri(x * 1.9 + y * 1.3 + z * 1.5 + po * 3.1 + g2 * 0.4) * 0.6 + tri(-x * 1.4 + y * 1.7 + z * 1.8 - po) * 0.6) *
        1.3,
      -1,
      1,
    ),
  );
  const shoot = sm(
    clamp(
      tri((x * 0.83 + y * 0.52 - z * 0.71) * 1.1 + po * 5.3) * 0.8 +
        tri((-x * 0.45 + y * 0.91 + z * 0.66) * 1.3 - po * 2.1) * 0.7,
      -1,
      1,
    ),
  );
  const fresh = sm(clamp(pz * 1.1 + px * 0.7 + shoot * 0.75 - (age - 0.4) * 0.8, -1, 1));
  return [
    -1.07 * dA + Math.log2(1 + occ) + 0.9 * 0.55 * 0.5 * spray + 0.8 * 0.34 * (fresh > 0 ? fresh * 0.7 : fresh),
    (py + mat * 1.2) * 0.85,
  ];
}

function toneId(P, want, hue, age) {
  const n = P.length;
  let best = 0,
    bs = 1e9;
  for (let id = 0; id < 32; id++) {
    let l = 0,
      l2 = 0,
      h = 0;
    for (const p of P) {
      const t = toneAt(id, p, age);
      l += t[0];
      l2 += t[0] * t[0];
      h += t[1];
    }
    l /= n;
    h /= n;
    const e = Math.abs(l - want) + 0.6 * Math.sqrt(Math.max(0, l2 / n - l * l)) + 0.25 * Math.abs(h - hue);
    if (e < bs) {
      bs = e;
      best = id;
    }
  }
  return best;
}

const cached = (f, c = 0.03) => {
  const m = new Map(),
    i = 1 / c;
  return (x, y, z) => {
    const a = Math.floor(x * i),
      b = Math.floor(y * i),
      d = Math.floor(z * i),
      k = ((a + 512) * 256 + (b + 32)) * 2048 + (d + 1536);
    let v = m.get(k);
    if (v === undefined) m.set(k, (v = f((a + 0.5) * c, (b + 0.5) * c, (d + 0.5) * c)));
    return v;
  };
};
const seenBy = (cams, m) => (x, y, z) => {
  for (const c of cams) {
    const [u, v, d] = c.sc(x, y, z);
    if (d > 0.1 && u > -m && u < 1 + m && v > -m && v < 1 + m) return true;
  }
  return false;
};

function guards(P, env) {
  const V = env.cam(23),
    K = seenBy(env.cams('corridor'), 0.02),
    B = P.box;
  const hard = cached(
    (x, y, z) => x >= B[0] && z >= B[1] && x <= B[2] && z <= B[3] && y <= P.top && !K(x, y, z) && !env.bad(x, y, z),
  );
  const soft = cached((x, y, z) => {
    if (!hard(x, y, z)) return false;
    const [u, v] = V.sc(x, y, z);
    return u >= curve(P.open, v);
  });
  return { V, hard, soft };
}

export function compose(P, env, src) {
  const kd = KINDS[P.kind],
    { V, hard, soft } = guards(P, env);
  const root = [P.at[0], env.ground(P.at[0], P.at[1]), P.at[1]],
    M = new Out(32768),
    log = [],
    spans = [];
  const g0 = src.col ? src.col[1] : 0.07,
    col0 = [0.55 * g0, g0, 0.36 * g0];
  P.fronds.forEach(([rank, drawn, o], id) => {
    const { t, ao, k, hue: h, lt, ...rest } = { ...rank, ...o },
      W = drawn.map((q) => V.pt(...q)),
      b = W[0];
    const col = [col0[0] * k * (1 + 0.2 * h), col0[1] * k, col0[2] * k * (1 - 0.25 * h)];
    for (const s of [1, 0.93, 0.86, 0.78, 0.7]) {
      const path = W.map((p) => {
        const q = lerp3(b, p, s);
        q[1] = Math.max(q[1], env.ground(q[0], q[2]) + 0.03);
        return q;
      });
      path[0] = b;
      const { o: pts, L } = spine(path, 16);
      let miss = 0;
      for (let i = 4; i <= 16; i++) if (!soft(...pts[i])) miss++;
      if (miss > 2) continue;
      const v0 = M.n,
        i0 = M.ni,
        a0 = M.area;
      const plant = toneId(
        [7, 10, 13, 15].map((j) => pts[j]),
        lt,
        P.want + h * 0.5,
        mix(0.12, 0.5, rest.age),
      );
      growBlade(M, kd, {
        ...rest,
        pts,
        L,
        col,
        tr: clamp(kd.tr * t, 0.3, 1.2),
        gain: ao,
        plant,
        phase: P.phase,
        ok: soft,
      });
      let hit = 0;
      for (let i = v0; i < M.n; i += 2) if (!hard(M.d[i * 20], M.d[i * 20 + 1], M.d[i * 20 + 2]) && ++hit > 3) break;
      if (hit > 3) {
        M.n = v0;
        M.ni = i0;
        M.area = a0;
        continue;
      }
      spans.push([v0, M.n, M.area - a0]);
      if (s < 1) log.push(`${id}:${s}`);
      return;
    }
    log.push(`${id}:lost`);
  });
  const area = M.area;
  const lift = Math.min(0.25, P.lift ?? 0.1);
  const GW = 160,
    GH = 90,
    Z = new Float32Array(GW * GH).fill(1e9),
    who = new Int16Array(GW * GH).fill(-1),
    seen = new Float32Array(spans.length);
  spans.forEach(([v0, v1], j) => {
    for (let i = v0; i < v1; i += 3) {
      const o = i * 20;
      if (M.d[o + 16] >= 2) continue;
      const [u, v, d] = V.sc(M.d[o], M.d[o + 1], M.d[o + 2]),
        x = Math.floor(u * GW),
        y = Math.floor(v * GH);
      if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
      const c = y * GW + x;
      if (d < Z[c]) {
        Z[c] = d;
        who[c] = j;
      }
    }
  });
  let tot = 0;
  for (let c = 0; c < who.length; c++)
    if (who[c] >= 0) {
      seen[who[c]]++;
      tot++;
    }
  let m = 0,
    c = 0,
    n = 0;
  spans.forEach(([v0, v1, A], j) => {
    let gm = 0,
      gc = 0,
      gn = 0;
    for (let i = v0; i < v1; i++)
      if (M.d[i * 20 + 16] < 2) {
        gm += M.d[i * 20 + 11];
        gc += M.d[i * 20 + 9];
        gn++;
      }
    const w = seen[j] / (tot || 1) + (0.1 * A) / (area || 1);
    if (gn) {
      m += (gm / gn) * w;
      c += (gc / gn) * w;
      n += w;
    }
  });
  const off = src.gain + lift - m / (n || 1),
    ck = (g0 * (P.tone ?? 1)) / (c / (n || 1) || g0);
  for (let i = 0; i < M.n; i++) {
    const o = i * 20;
    M.d[o + 11] += off;
    if (M.d[o + 16] < 2) {
      M.d[o + 8] *= ck;
      M.d[o + 9] *= ck;
      M.d[o + 10] *= ck;
    }
  }
  foot(M, root, 0.1, 0.1, src.gain, 0, P.phase);
  return { M, root, log, area, gain: src.gain + lift };
}

function measure(H, X, old) {
  let g = 0,
    w = 0,
    area = 0;
  const col = [0, 0, 0];
  const take = (C, E, gain, v0, v1, A) => {
    area += A;
    const n = v1 - v0,
      st = Math.max(1, (n / 300) | 0),
      wt = (A * st) / n;
    for (let v = v0; v < v1; v += st) {
      if (E[v * 4] >= 2) continue;
      g += gain(v) * wt;
      w += wt;
      for (let k = 0; k < 3; k++) col[k] += C[v * 4 + k] * wt;
    }
  };
  const tri = (P, I, t) => {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      d = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[d] - P[a],
      vy = P[d + 1] - P[a + 1],
      vz = P[d + 2] - P[a + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    return 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
  };
  let by = null;
  const apv = new Map();
  for (const p of old) {
    if (p._m?.length && !p._i?.length) {
      if (!by) {
        by = new Map();
        for (const q of H.parts)
          if (q.geometry && !q.instances && !by.has(q.geometry.position)) by.set(q.geometry.position, q);
      }
      for (const [k, v0, v1] of p._m) {
        const q = by.get(k),
          G = q?.geometry;
        if (!G || q.mat !== 'leaf' || !G.extra || !G.color) continue;
        let per = apv.get(G);
        if (per === undefined) {
          const I = G.index,
            st = 3 * Math.max(1, (I.length / 6000) | 0);
          let A = 0;
          for (let t = 0; t < I.length; t += st) A += tri(G.position, I, t);
          apv.set(G, (per = (A * st) / 3 / (G.position.length / 3)));
        }
        take(G.color, G.extra, X.full ? X.of(q) : (v) => X.at(G, v), v0, v1, per * (v1 - v0));
      }
      continue;
    }
    for (const q of H.geo(p)) {
      const G = q.geometry,
        E = G.extra,
        C = G.color,
        I = G.index;
      if (q.mat !== 'leaf' || !E || !C) continue;
      const st = 3 * Math.max(1, (I.length / 3000) | 0);
      let A = 0;
      for (let t = 0; t < I.length; t += st) A += tri(G.position, I, t);
      take(
        C,
        E,
        (v) => (X.full ? X.fromPlain(C[v * 4 + 3]) : X.at(G, v)) + (G.atGain ? G.atGain[v] : 0),
        0,
        C.length / 4,
        (A * st) / 3,
      );
    }
  }
  return { gain: w ? g / w : 0, col: w ? col.map((c) => c / w) : null, area };
}

export async function after(parts, ctx) {
  const H = ctx.hr;
  if (!H || !H.shots.some((s) => s.name === 'drop') || !H.shots.some((s) => s.name === 'corridor')) return;
  const X = exposure(ctx.engine),
    K = seenBy(H.cams('corridor'), 0);
  const G = H.garden,
    env = {
      cam: H.cam,
      cams: H.cams,
      ground: G?.ground ? (x, z) => G.ground(x, z) : H.ground,
      bad: (x, y, z) => H.bad(x, y, z) || H.clearD(x, y, z) < 0 || H.sunD(x, y, z) < 0,
    };
  const inK = (p) => {
    const A = H.pts(p);
    let n = 0,
      t = 0;
    for (let i = 0; i < A.length; i += 3) {
      t++;
      if (K(A[i], A[i + 1], A[i + 2])) n++;
    }
    return t ? n / t : 0;
  };
  for (const P of PIECES) {
    if (!H.on(P.name)) continue;
    const near = H.find({
      kind: 'fern',
      src: ['house', 'more'],
      in: P.base,
      where: (p) => !p.event && !p.specimen && !p.wall && !p.pot && !p.host && p.kind === 'fern' && inK(p) < 0.2,
    });
    const was = H.find({ name: P.replaces });
    if (!near.length) {
      H.note(P.name, 'no crowns to match');
      continue;
    }
    const C = P.cut,
      old = near.filter(
        (p) =>
          p.src === 'house' &&
          p.height > 0.5 &&
          p.root[0] > C[0] &&
          p.root[2] > C[1] &&
          p.root[0] < C[2] &&
          p.root[2] < C[3],
      );
    const src = measure(H, X, near),
      { M, root, log, area, gain } = compose(P, env, src);
    if (!M.n) continue;
    const cut = H.remove([...was, ...old]);
    const g = M.build(),
      L = new Float32Array(M.n);
    for (let i = 0; i < M.n; i++) L[i] = clamp(g.color[i * 4 + 3], -1.5, 1.2);
    const part = H.add(P.name, g, { kind: 'fern', root, wind: 'raw' });
    const Wd = part.geometry.wind;
    for (let i = 0; i < Wd.length; i += 4) {
      Wd[i] *= 0.4;
      Wd[i + 2] *= 0.5;
    }
    X.pack(part, L);
    H.note(P.name, {
      cut,
      tris: M.ni / 3,
      area: +area.toFixed(2),
      was: +src.gain.toFixed(3),
      gain: +gain.toFixed(3),
      col: src.col && +src.col[1].toFixed(3),
      log: log.join(' '),
    });
  }
}
