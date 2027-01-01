import { cameraAt } from '../../camera.js';
import * as Light from '../../plan/light.js';
import * as lib from './lib.js';
import { CH, clamp, complete, concat, extract, measure, bounds, pieces, transfer, nearest, errPx, P3 } from './lib.js';
import { SHOTS, CLOSE, PICK, ALT, SKIP, BALANCE } from './config.js';
import { PATHS, SEEN, VIEWS, camAt } from './paths.js';
import { TUNE } from './tune.js';
import { plan } from './pick.js';
export const tuned = (t) => ({ ...TUNE, ...t });

export const knobOf = (tune, slot) => (n, d) =>
  num(tune[`b8_${slot}_${n}`] ?? (n === 'alt' ? tune.b8_alt : undefined), d);
export const off = (v) => v === 0 || v === '0';
const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);

export function classOf(E, i) {
  if (!E) return 0;
  const o = i * 4,
    e = E[o],
    mode = Math.floor(e + 0.005),
    cls = Math.min(31, Math.floor(Math.max(E[o + 2] + 0.0001, 0)) >> 5),
    tr = E[o + 3];
  const blade =
    mode === 1 ||
    mode === 2 ||
    (mode === 0 && !(cls >= 4 && cls < 8 && tr < 0.47)) ||
    (mode === 3 && (cls === 8 || cls === 21) && tr > 0.39);
  return blade && e - mode <= 0.94 ? 1 : 0;
}
const q10 = (a) => (clamp(a) * 1024 + 0.5) | 0;

export function codec(tab) {
  const plain = tab.toL.map((L, k) => Float32Array.from(tab.enc[k], (e) => L[q10(e)]));
  const back = plain.map((P) =>
    Float32Array.from({ length: 1025 }, (_, i) => {
      const l = (i / 1024) * 5 - 2.5;
      if (l <= P[0]) return 0;
      if (l >= P[1024]) return 1;
      let a = 0,
        b = 1024;
      while (b - a > 1) {
        const h = (a + b) >> 1;
        if (P[h] < l) a = h;
        else b = h;
      }
      return a / 1024;
    }),
  );
  const qi = (l) => q10(l / 5 + 0.5);
  return {
    read(g, coded) {
      const n = g.position.length / 3,
        G = new Float32Array(n);
      for (let v = 0; v < n; v++) G[v] = (coded ? tab.toL : plain)[classOf(g.extra, v)][q10(g.color[v * 4 + 3])];
      return G;
    },
    code(g) {
      const n = g.position.length / 3;
      for (let v = 0; v < n; v++) g.color[v * 4 + 3] = tab.toU[classOf(g.extra, v)][qi(g.gain[v])];
    },
    plain(g, spill = 0.5) {
      const n = g.position.length / 3,
        C = g.color;
      for (let v = 0; v < n; v++) {
        const k = classOf(g.extra, v),
          l = g.gain[v],
          c = back[k][qi(l)],
          rest = l - plain[k][q10(c)];
        C[v * 4 + 3] = c;
        if (spill && Math.abs(rest) > 0.02) {
          const s = Math.exp(clamp(rest * spill, -0.8, 0.5));
          C[v * 4] *= s;
          C[v * 4 + 1] *= s;
          C[v * 4 + 2] *= s;
        }
      }
    },
  };
}

export function view(e, target, fovY, t = 0) {
  e = Array.from(e);
  const f = lib.norm(lib.sub(Array.from(target), e)),
    r = lib.norm([-f[2], 0, f[0]]),
    u = lib.cross(r, f),
    tv = Math.tan(fovY / 2),
    th = (tv * 16) / 9;
  return {
    t,
    e,
    f,
    r,
    u,
    tv,
    fovY,
    target: Array.from(target),
    at(x, y, z) {
      const a = x - e[0],
        b = y - e[1],
        d = z - e[2],
        q = a * f[0] + b * f[1] + d * f[2];
      if (q < 0.02) return null;
      return [
        0.5 + (0.5 * (a * r[0] + b * r[1] + d * r[2])) / (q * th),
        0.5 - (0.5 * (a * u[0] + b * u[1] + d * u[2])) / (q * tv),
        q,
      ];
    },
    sees(x, y, z, m = 0) {
      const s = this.at(x, y, z);
      return !!s && s[0] > -m && s[0] < 1 + m && s[1] > -m && s[1] < 1 + m;
    },
    ray(sx, sy) {
      const X = (sx * 2 - 1) * th,
        Y = (1 - sy * 2) * tv;
      return lib.norm([0, 1, 2].map((k) => f[k] + r[k] * X + u[k] * Y));
    },
    mm: (d) => (2000 * d * tv) / 1080,
  };
}
const CAMS = new Map();
export function cam(t) {
  let c = CAMS.get(t);
  if (!c) {
    if (CAMS.size > 512) CAMS.clear();
    const q = cameraAt(t);
    c = view(q.position, q.target, q.fovY, t);
    c.fStop = q.fStop;
    c.focus = q.focusDistance;
    CAMS.set(t, c);
  }
  return c;
}
let FILM = null,
  NEAR = null;
const film = () =>
  (FILM ||= Object.values(SHOTS).flatMap((s) =>
    Array.from({ length: 7 }, (_, i) => cam(+(s.t0 + 0.05 + ((s.t1 - s.t0 - 0.1) * i) / 6).toFixed(3))),
  ));
const near = () => (NEAR ||= CLOSE.map((c) => view(c.slice(0, 3), c.slice(3, 6), c[6])));
export const alt = (s) => {
  const c = ALT[s];
  return c && view(c.slice(0, 3), c.slice(3, 6), c[6], SHOTS[s]?.t);
};

export function close(name, s) {
  const P = PATHS[name];
  if (!P) throw new Error('no close path ' + name);
  const c = camAt(P, s),
    v = view(c.position, c.target, c.fovY, P.t + s * (P.rate ?? 0));
  v.focus = c.focusDistance;
  v.fStop = c.fStop;
  return v;
}
const seenOn = (id) => {
  const o = {};
  for (const [k, [mm, share, peak, s]] of Object.entries(SEEN[id] || {})) o[k] = { mm, share, peak, s };
  return o;
};
export function footprint(x, y, z, { close = true, margin = 0.05 } = {}) {
  let m = Infinity;
  for (const L of close ? [film(), near()] : [film()])
    for (const c of L) {
      const s = c.at(x, y, z);
      if (s && s[0] > -margin && s[0] < 1 + margin && s[1] > -margin && s[1] < 1 + margin) m = Math.min(m, c.mm(s[2]));
    }
  return close && !CLOSE.length ? m / (PICK.zoom || 2.5) : m;
}

const KINDS = ['none', 'soil', 'pave', 'kerb', 'rock'];
function floorKind(p) {
  const n = p.name || '',
    m = String(p.mat || ''),
    g = p.gen || '';
  if (/curb/.test(n)) return 3;
  if (/litter|moss|grit|cushion/.test(n)) return 0;
  if (g !== 'wing' && g !== 'ground' && !/nave_floor|soilA-relief/.test(n)) return 0;
  return m === 'pave' ? 2 : m === 'soil' ? 1 : m === 'stone' ? 3 : m === 'rock' ? 4 : /bank/.test(n) ? 1 : 0;
}
export function floorOf(parts, box, ground, c = 0.02) {
  const x0 = box[0],
    z0 = box[2],
    nx = Math.ceil((box[3] - x0) / c),
    nz = Math.ceil((box[5] - z0) / c),
    H = new Float32Array(nx * nz).fill(-9),
    Kd = new Uint8Array(nx * nz);
  for (const p of parts) {
    const k = floorKind(p),
      g = p.geometry;
    if (!k || !g?.index || p.instances || p.far) continue;
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3,
        ax = P[a],
        az = P[a + 2],
        bx = P[b],
        bz = P[b + 2],
        cx = P[d],
        cz = P[d + 2];
      const lx = Math.min(ax, bx, cx),
        hx = Math.max(ax, bx, cx),
        lz = Math.min(az, bz, cz),
        hz = Math.max(az, bz, cz);
      if (hx < x0 || lx > box[3] || hz < z0 || lz > box[5] || Math.min(P[a + 1], P[b + 1], P[d + 1]) > 1) continue;
      const i0 = Math.max(0, Math.ceil((lx - x0) / c - 0.5)),
        i1 = Math.min(nx - 1, Math.floor((hx - x0) / c - 0.5)),
        j0 = Math.max(0, Math.ceil((lz - z0) / c - 0.5)),
        j1 = Math.min(nz - 1, Math.floor((hz - z0) / c - 0.5));
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-12) continue;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * c - cx,
            z = z0 + (j + 0.5) * c - cz,
            u = ((bz - cz) * x + (cx - bx) * z) / det,
            v = ((cz - az) * x + (ax - cx) * z) / det,
            w = 1 - u - v;
          if (u < -1e-3 || v < -1e-3 || w < -1e-3) continue;
          const y = u * P[a + 1] + v * P[b + 1] + w * P[d + 1],
            q = j * nx + i;
          if (y < 1 && y > H[q]) {
            H[q] = y;
            Kd[q] = k;
          }
        }
    }
  }
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  return {
    x0,
    z0,
    c,
    nx,
    nz,
    H,
    K: Kd,
    cell,
    at(x, z) {
      const q = cell(x, z);
      return q < 0 || !Kd[q] ? { h: ground(x, z), kind: 'none' } : { h: H[q], kind: KINDS[Kd[q]] };
    },
  };
}

const modeOf = (E, v) => Math.floor(E[v * 4] + 0.005),
  clsOf = (E, v) => Math.floor(E[v * 4 + 2] + 1e-4) >> 5;

export function eventPlants(acts, C) {
  const out = [];
  const mk = (id, shot, kind, act, part, T) => {
    if (!T.length) return null;
    const g = extract({ ...part.geometry, bind: part.bind }, T);
    g.gain = C.read(g, false);
    const b = bounds(g),
      m = measure(g),
      c = cam(SHOTS[shot].t),
      s = c.at(...m.center);
    const p = {
      id,
      shot,
      kind,
      species: kind,
      owner: 'event',
      ev: { act: act.id, part: part.name, T },
      root: [m.center[0], b[1], m.center[2]],
      height: b[4] - b[1],
      radius: Math.max(b[3] - b[0], b[5] - b[2]) / 2,
      tris: g.index.length / 3,
      box: b,
      share: SHOTS[shot].evShare?.[id] || 0.05,
      depth: s ? s[2] : 9,
      frame: [0, 0, 1, 1],
      parts: [{ mat: 'leaf', geometry: g }],
      geo: g,
      wood: null,
      sprays: [],
    };
    p.near = seenOn(id);
    out.push(p);
    return p;
  };
  for (const act of acts)
    for (const part of act.parts || []) {
      const g = part.geometry;
      if (!g?.index || !g.extra || !part.bind) continue;
      let B = part.bind instanceof Float32Array ? part.bind : Float32Array.from(part.bind);
      if (B.length !== g.position.length) {
        const F = new Float32Array(g.position.length);
        F.set(B.subarray(0, F.length));
        for (let i = B.length - (B.length % 3); i < F.length; i += 3) F[i + 2] = 1;
        B = F;
      }
      const I = g.index,
        E = g.extra;
      if (part.name === 'drop-fern-leaf') {
        const F = [],
          Cv = [];
        const struck = (v) => {
          const a = B[v * 3],
            b = B[v * 3 + 1];
          if (act.struck) return act.struck.some(([b0, n]) => a >= b0 && a < b0 + n);
          return a !== 0 && b !== 0;
        };
        for (let t = 0; t < I.length; t += 3) {
          const v = I[t];
          if (struck(v)) continue;
          (clsOf(E, v) === 21 ? Cv : F).push(t);
        }
        mk('ev-drop-fern', 'drop', 'fern', act, part, F);
        mk('ev-drop-cover', 'drop', 'cover', act, part, Cv);
      } else if (/^crt-dress/.test(part.name) && part.mat === 'leaf') {
        const T = [];
        for (let t = 0; t < I.length; t += 3) T.push(t);
        mk('ev-perch', 'perch', 'fern', act, part, T);
      } else if (part.name === 'drop-leaf') {
        const n = E.length / 4,
          owner = new Int32Array(n).fill(-1),
          L = [];
        let v = 0,
          cur = null;
        while (v < n) {
          let e = v + 1;
          while (e < n && modeOf(E, e) === modeOf(E, v) && E[e * 4 + 2] === E[v * 4 + 2]) e++;
          if (modeOf(E, v) === 3) cur = e - v >= 18 && clsOf(E, v) === 0 ? { v0: e - 18, s1: e, v1: e, T: [] } : null;
          else if (cur && modeOf(E, v) === 1 && Math.floor(E[v * 4 + 2] + 1e-4) === 7) {
            cur.v1 = e;
            owner.fill(L.length, cur.v0, e);
            L.push(cur);
            cur = null;
          } else cur = null;
          v = e;
        }
        const T = [];
        for (let t = 0; t < I.length; t += 3) {
          const k = owner[I[t]];
          if (k >= 0) {
            L[k].T.push(t);
            T.push(t);
          }
        }
        const p = mk('ev-fig', 'drop', 'fig', act, part, T);
        if (!p) continue;
        const full = { ...g, bind: B },
          tw = [],
          bark = act.parts.find((q) => q.name === 'drop-bark');
        if (bark?.bind) {
          const Q = bark.geometry.position,
            K = bark.bind;
          for (let k = 0; k < Q.length / 3; k += 2)
            if (K[k * 3] >= 2 && K[k * 3] < 10) tw.push(Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]);
        }
        const onTwig = (b) => {
          for (let k = 0; k < tw.length; k += 3)
            if ((tw[k] - b[0]) ** 2 + (tw[k + 1] - b[1]) ** 2 + (tw[k + 2] - b[2]) ** 2 < 0.0004) return true;
          return false;
        };
        p.leaves = L.filter((l) => l.T.length).map((l, i) => {
          const q = extract(full, l.T);
          q.gain = C.read(q, false);
          const blade = [],
            stalk = [];
          for (let t = 0; t < q.index.length; t += 3) (modeOf(q.extra, q.index[t]) === 3 ? stalk : blade).push(t);
          const m = measure(q, blade),
            base = [0, 0, 0];
          for (let k = 0; k < 5; k++) for (let a = 0; a < 3; a++) base[a] += g.position[(l.v0 + k) * 3 + a] / 5;
          let size = 0;
          for (const t of blade) {
            const w = q.index[t];
            size = Math.max(
              size,
              Math.hypot(q.position[w * 3] - base[0], q.position[w * 3 + 1] - base[1], q.position[w * 3 + 2] - base[2]),
            );
          }
          const bind = P3(B, l.s1),
            bv = q.index[blade[0]];
          return {
            i,
            geo: q,
            blade,
            stalk,
            base,
            center: m.center,
            normal: m.normal,
            area: m.area,
            col: m.col,
            gain: m.gain,
            size,
            bind,
            extra: lib.P4(q.extra, bv),
            moving: bind[0] !== 0,
            twig: bind[0] !== 0 && onTwig(base),
            seen: footprint(...m.center, { close: false, margin: 0.1 }),
            close: footprint(...m.center),
            near: seenOn('leaf' + i),
            tris: q.index.length / 3,
          };
        });
      }
    }
  return out;
}

export function plantOf(meta, parts, sprays, C) {
  const P = parts
    .filter((p) => p.geometry?.index?.length)
    .map((p) => {
      const g = { ...complete(p.geometry) };
      if (p.mat !== 'bark') g.gain = C.read(g, !!p.occlCoded);
      return { ...p, geometry: g };
    });
  const leaf = P.filter((p) => p.mat !== 'bark').map((p) => p.geometry),
    wood = P.filter((p) => p.mat === 'bark').map((p) => p.geometry);
  return {
    ...meta,
    near: seenOn(meta.id),
    cover: !!meta.cover,
    parts: P,
    geo: leaf.length ? concat(leaf) : null,
    wood: wood.length ? concat(wood) : null,
    sprays: sprays || [],
  };
}

function held(list, c = 0.06) {
  const S = new Set(),
    key = (i, j, k) => ((i + 1024) * 2048 + (j + 1024)) * 2048 + k + 1024,
    raw = new Set();
  const put = (x, y, z) => {
    const i = Math.floor(x / c),
      j = Math.floor(y / c),
      k = Math.floor(z / c),
      q = key(i, j, k);
    if (raw.has(q)) return;
    raw.add(q);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) S.add(key(i + a, j + b, k + d));
  };
  for (const p of list) {
    for (const g of [p.geo, p.wood])
      if (g) {
        const P = g.position,
          I = g.index;
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t] * 3,
            b = I[t + 1] * 3,
            d = I[t + 2] * 3;
          put(P[a], P[a + 1], P[a + 2]);
          put((P[a] + P[b] + P[d]) / 3, (P[a + 1] + P[b + 1] + P[d + 1]) / 3, (P[a + 2] + P[b + 2] + P[d + 2]) / 3);
        }
      }
    for (const r of p.sprays) {
      const A = r.leaves;
      for (let i = 0; i < A.length; i += 16) {
        put(A[i], A[i + 1], A[i + 2]);
        put(A[i] + A[i + 4] * A[i + 3], A[i + 1] + A[i + 5] * A[i + 3], A[i + 2] + A[i + 6] * A[i + 3]);
      }
    }
  }
  return (x, y, z) => S.has(key(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)));
}
function trim(g, test, st) {
  const P = g.position,
    I = g.index,
    J = new Uint32Array(I.length);
  let n = 0,
    cut = 0;
  const at = (v) => test(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  let any = false;
  for (let v = 0, nv = P.length / 3; v < nv && !any; v += 1) if (at(v)) any = true;
  if (!any) return g;
  for (const p of pieces(g)) {
    const b = bounds(g, p.tris),
      size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    if (size < 0.6) {
      if (p.tris.some((t) => at(I[t]) || at(I[t + 1]) || at(I[t + 2]))) {
        cut += p.tris.length;
        continue;
      }
      for (const t of p.tris) {
        J[n++] = I[t];
        J[n++] = I[t + 1];
        J[n++] = I[t + 2];
      }
    } else
      for (const t of p.tris) {
        if (at(I[t]) || at(I[t + 1]) || at(I[t + 2])) {
          cut++;
          continue;
        }
        J[n++] = I[t];
        J[n++] = I[t + 1];
        J[n++] = I[t + 2];
      }
  }
  if (cut) st.trimmed = (st.trimmed || 0) + cut;
  return cut ? { ...g, index: J.slice(0, n) } : g;
}

const uvFits = (u, v) => Math.abs(u) < 4 && Math.abs(v) < 4,
  uvFixed = (u, v) => u >= 0 && u < 63.99 && v >= 0 && v < 3.99;
export function narrow(g, st) {
  const C = g.color,
    E = g.extra,
    I = g.index,
    U = g.uv;
  for (let i = 0; i < C.length; i++) if (!(C[i] >= 0 && C[i] <= 1)) C[i] = C[i] > 0 ? Math.min(1, C[i]) : 0;
  const maskOf = (t) => {
    const a = I[t] * 4,
      b = I[t + 1] * 4,
      c = I[t + 2] * 4;
    let m = 0;
    for (let k = 0; k < 4; k++) if (E[a + k] !== E[b + k] || E[a + k] !== E[c + k]) m |= 1 << k;
    return m;
  };
  let all = 0,
    fits = true,
    fixed = true;
  for (let t = 0; t < I.length; t += 3) all |= maskOf(t);
  for (let i = 0; i < U.length; i += 2) {
    if (fits && !uvFits(U[i], U[i + 1])) fits = false;
    if (fixed && !uvFixed(U[i], U[i + 1])) fixed = false;
  }
  const wide = all & (all - 1),
    uvBad = !fits && !fixed;
  if (!wide && !uvBad) return [g];
  const by = new Map();
  for (const p of pieces(g)) {
    let m = 0,
      a = true,
      w = true;
    for (const t of p.tris) {
      m |= maskOf(t);
      if (uvBad)
        for (let j = 0; j < 3; j++) {
          const u = U[I[t + j] * 2],
            v = U[I[t + j] * 2 + 1];
          if (!uvFits(u, v)) a = false;
          if (!uvFixed(u, v)) w = false;
        }
    }
    const keep = m ? [3, 1, 0, 2].find((k) => m & (1 << k)) : -1;
    if (m & (m - 1)) {
      st.flattened = (st.flattened || 0) + 1;
      const v0 = I[p.tris[0]];
      for (let k = 0; k < 4; k++)
        if (k !== keep && m & (1 << k)) {
          const val = E[v0 * 4 + k];
          for (const t of p.tris) for (let j = 0; j < 3; j++) E[I[t + j] * 4 + k] = val;
        }
    }
    if (!a && !w) {
      st.uvWide = (st.uvWide || 0) + p.tris.length;
      for (const t of p.tris)
        for (let j = 0; j < 3; j++) {
          const o = I[t + j] * 2;
          U[o] = clamp(U[o], -3.99, 3.99);
          U[o + 1] = clamp(U[o + 1], -3.99, 3.99);
        }
      a = true;
    }
    const key = (wide ? keep : 0) + (uvBad && !a ? 'w' : '');
    let L = by.get(key);
    if (!L) by.set(key, (L = []));
    for (const t of p.tris) L.push(t);
  }
  for (const s of ['', 'w']) {
    const L = by.get('-1' + s);
    if (!L) continue;
    const k = [...by.keys()].find((q) => q !== '-1' + s && q.endsWith('w') === (s === 'w'));
    if (k) {
      const D = by.get(k);
      for (const t of L) D.push(t);
      by.delete('-1' + s);
    }
  }
  return by.size === 1 ? [g] : [...by.values()].map((L) => extract(g, L));
}

function partsOf(x) {
  if (!x) return [];
  if (Array.isArray(x)) return x.flatMap(partsOf);
  if (x.done && !x.position) x = x.done();
  if (x.build && !x.position && !x.geometry) x = x.build();
  if (x.position) return [{ mat: 'leaf', geometry: x }];
  if (x.parts) return partsOf(x.parts);
  if (x.geometry) {
    let g = x.geometry;
    if (g.done && !g.position) g = g.done();
    else if (g.build && !g.position) g = g.build();
    return [{ ...x, mat: x.mat || 'leaf', geometry: g }];
  }
  return [];
}
function levelsOf(out) {
  if (out?.levels)
    return out.levels
      .map((l, i) => ({ err: l.err ?? i * 0.002, parts: partsOf(l.geo ?? l.geometry ?? l.parts) }))
      .filter((l) => l.parts.length);
  const parts = partsOf(out);
  return parts.length ? [{ err: 0, parts }] : [];
}
function check(g, what) {
  const n = g.position.length / 3;
  for (const c in CH) {
    const A = g[c];
    if (A.length !== n * CH[c]) throw new Error(`${what}: ${c} has ${A.length} values for ${n} vertices`);
    for (let i = 0; i < A.length; i++) if (!Number.isFinite(A[i])) throw new Error(`${what}: ${c}[${i}] is ${A[i]}`);
  }
  for (const c of ['gain', 'bind'])
    if (g[c]) {
      if (g[c].length !== n * (c === 'gain' ? 1 : 3)) throw new Error(`${what}: ${c} length`);
      for (let i = 0; i < g[c].length; i++)
        if (!Number.isFinite(g[c][i])) throw new Error(`${what}: ${c}[${i}] is ${g[c][i]}`);
    }
  for (let i = 0; i < g.index.length; i++) if (g.index[i] >= n) throw new Error(`${what}: index out of range`);
}
const count = (L) => L.parts.reduce((s, p) => s + p.geometry.index.length / 3, 0);

export function shared(B) {
  const cache = new Map(),
    floors = {};
  const get = (id) => {
    if (cache.has(id)) return cache.get(id);
    const e = B.index.get(id);
    const p = e ? e.load() : null;
    cache.set(id, p);
    return p;
  };
  const metas = [...B.index.values()].map((e) => e.meta).sort((a, b) => b.share - a.share);
  const sun = Array.from(Light.SUN_DIR),
    O = Light.OPENINGS || [];
  const lit = (x, y, z) => {
    let k = 0;
    const t = x * sun[0] + y * sun[1] + z * sun[2];
    for (const o of O) {
      if (t - o.t0 < -1.5) continue;
      const d = Light.openD(o, x, y, z, 0);
      if (d > 0.3) continue;
      const v = Math.min(1, (0.3 - d) / 0.6) * (1 - 0.5 * (o.fleck || 0));
      if (v > k) k = v;
    }
    return k;
  };
  const shotAt = (z) => (z < -9 ? 'drop' : 'perch');
  const floorMap = (s) => (floors[s] ||= floorOf(B.env(s), SHOTS[s].box, B.ground));
  return { B, get, metas, sun, lit, shotAt, floorMap, taken: new Set() };
}

export async function runSlot(S, slot, mod) {
  const { B } = S,
    tune = tuned(B.tune || {}),
    st = { items: [] },
    jobs = [],
    gone = [];
  const one = (x) => (typeof x === 'string' ? S.get(x) : x);
  const many = (x) =>
    []
      .concat(x || [])
      .map(one)
      .filter(Boolean);
  const guard = (L, o = {}) => {
    if (o.cut === false || off(tune.b8_cut)) return () => '';
    const own = L.length ? held(L, o.pad || 0.06) : () => false,
      src = L.filter((p) => !p.ev);
    return (x, y, z) => (own(x, y, z) ? '' : B.blocked(x, y, z, src));
  };
  const take = (L) => {
    for (const p of L) {
      if (S.taken.has(p.id)) throw new Error(`${p.id} is already replaced`);
    }
    for (const p of L) {
      S.taken.add(p.id);
      gone.push(p);
    }
  };
  const bal = BALANCE[slot] || {},
    k0 = num(tune[`b8_${slot}_rgb`], 1),
    rgb = [0, 1, 2].map((i) => (bal.rgb?.[i] ?? 1) * k0),
    lift = (bal.lift || 0) + num(tune[`b8_${slot}_lift`], 0),
    balance = lift !== 0 || rgb.some((v) => v !== 1);
  const add = (L, out, o = {}) => {
    const nm = o.name || L[0]?.id || `${slot}-${jobs.length}`;
    if (SKIP.some((s) => (typeof s === 'string' ? s === nm : s.test(nm)))) {
      (st.skipped ||= []).push(nm);
      return null;
    }
    const levels = levelsOf(out);
    if (!levels.length) return null;
    const what = `${slot}/${o.name || L[0]?.id || 'add'}`,
      ev = L.find((p) => p.ev)?.ev || null;
    if (ev && L.some((p) => !p.ev || p.ev.part !== ev.part))
      throw new Error(`${what}: replace event geometry on its own`);
    const srcs = L.map((p) => p.geo || p.wood).filter(Boolean),
      src = srcs.length ? (srcs.length === 1 ? srcs[0] : concat(srcs)) : null;
    const test = guard(L, o);
    let nearF = null;
    for (const lv of levels)
      lv.parts = lv.parts
        .map((p) => {
          const had = { wind: !!p.geometry.wind, bind: !!p.geometry.bind };
          let g = { ...complete(p.geometry) };
          for (const c of ['color', 'extra', 'uv', 'wind']) g[c] = g[c].slice();
          const own = B.bindsWind && !o.air && !p.air;
          const want = [];
          if (src && !had.wind && !ev && !own && !o.rawWind && !p.rawWind) want.push('wind');
          if (ev && !had.bind) want.push('bind');
          if (want.length) {
            nearF ||= nearest(src, { reach: 0.4 });
            transfer(g, src, want, { near: nearF, rigid: o.rigid ?? !!ev });
          } else if (src && !ev && !own && !o.rawWind && !p.rawWind && !o.still) {
            const W = g.wind,
              bareW = (v) => W[v * 4] === 0 && W[v * 4 + 1] === 0 && W[v * 4 + 2] === 0 && W[v * 4 + 3] === 0;
            let any = false;
            for (let v = 0, n = W.length / 4; v < n && !any; v++) any = bareW(v);
            if (any) {
              nearF ||= nearest(src, { reach: 0.4 });
              const tmp = { position: g.position, index: g.index };
              transfer(tmp, src, ['wind'], { near: nearF, rigid: o.rigid ?? false });
              for (let v = 0, n = W.length / 4; v < n; v++)
                if (bareW(v)) for (let k = 0; k < 4; k++) W[v * 4 + k] = tmp.wind[v * 4 + k];
            }
          }
          if (ev && had.bind && g.bind && src?.bind) {
            const Bd = g.bind;
            let moved = false,
              srcMoved = false;
            for (let i = 0; i < Bd.length && !moved; i += 3) moved = Bd[i] !== 0 || Bd[i + 1] !== 0;
            for (let i = 0; i < src.bind.length && !srcMoved; i += 3)
              srcMoved = src.bind[i] !== 0 || src.bind[i + 1] !== 0;
            if (!moved && srcMoved) {
              nearF ||= nearest(src, { reach: 0.4 });
              g.bind = Bd.slice();
              transfer(g, src, ['bind'], { near: nearF, rigid: o.rigid ?? true });
            }
          }
          if (p.mat === 'leaf' && !g.gain) g.gain = B.C.read(g, false);
          if (ev && !g.bind) {
            g.bind = new Float32Array(g.position.length);
            for (let i = 2; i < g.bind.length; i += 3) g.bind[i] = 1;
          }
          if (balance && p.mat === 'leaf') {
            const C = g.color;
            for (let i = 0; i < C.length; i += 4) {
              C[i] *= rgb[0];
              C[i + 1] *= rgb[1];
              C[i + 2] *= rgb[2];
            }
            if (lift && g.gain) {
              g.gain = g.gain.slice();
              for (let i = 0; i < g.gain.length; i++) g.gain[i] += lift;
            }
          }
          check(g, what);
          g = trim(g, test, st);
          return { ...p, geometry: g };
        })
        .filter((p) => p.geometry.index.length >= 3);
    const live = levels.filter((l) => l.parts.length);
    if (!live.length) return null;
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const p of live[0].parts) {
      const q = bounds(p.geometry);
      for (let i = 0; i < 3; i++) {
        b[i] = Math.min(b[i], q[i]);
        b[i + 3] = Math.max(b[i + 3], q[i + 3]);
      }
    }
    const job = {
      slot,
      name: o.name || L[0]?.id || `${slot}-${jobs.length}`,
      from: L,
      src,
      ev,
      levels: live,
      box: b,
      o,
      film: out?.film,
    };
    job.plan = plan(job, tune);
    job.level = job.plan.level;
    jobs.push(job);
    st.items.push({
      id: job.name,
      was: L.reduce((s, p) => s + (p.tris || 0), 0),
      levels: live.map(count),
      err: live.map((l) => l.err),
      level: job.level,
      keep: job.plan.keep.join(''),
    });
    return job;
  };
  const K = {
    ...(B.probe ? { floorProbe: B.probe } : {}),
    slot,
    lib,
    tune,
    shots: SHOTS,
    sun: S.sun,
    engine: B.engine || null,
    H: B.H || null,
    offline: !B.engine,
    k: (n, d) => num(tune[`b8_${slot}_${n}`] ?? (n === 'alt' ? tune.b8_alt : undefined), d),
    stat: (o) => Object.assign(st, o),
    get: (id) => S.get(id),
    get plants() {
      return S.metas.map((m) => S.get(m.id)).filter(Boolean);
    },
    meta: S.metas,
    list({ shot, kind, cover, maxDepth = 1e9, minShare = 0, ev = false, where } = {}) {
      const kinds = kind && [].concat(kind);
      return S.metas
        .filter(
          (m) =>
            (!shot || m.shot === shot) &&
            (!kinds || kinds.includes(m.kind)) &&
            (cover || !m.cover) &&
            (ev || !m.isEv) &&
            m.depth <= maxDepth &&
            m.share >= minShare &&
            !S.taken.has(m.id) &&
            (!where || where(m)),
        )
        .map((m) => S.get(m.id))
        .filter(Boolean);
    },
    remove(x) {
      const L = many(x);
      take(L);
      return L.length;
    },
    replace(x, out, o) {
      const L = many(x);
      if (!L.length) {
        (st.missing ||= []).push(String(x?.id || x));
        return null;
      }
      for (const p of L) if (S.taken.has(p.id)) throw new Error(`${p.id} is already replaced`);
      const j = add(L, out, o);
      if (j) take(L);
      return j;
    },
    add(out, o) {
      return add([], out, o);
    },
    cam,
    view,
    close,
    alt,
    paths: PATHS,
    views: VIEWS,
    footprint,
    lit: S.lit,
    ground: B.ground,
    floor: (x, z) => S.floorMap(S.shotAt(z)).at(x, z),
    floorMap: (s) => S.floorMap(s),
    env: (s) => B.env(s),
    guard: (x, o) => guard(many(x), o),
    blocked(x, y, z, p) {
      if (p !== this._gp || !this._gt) {
        this._gp = p;
        this._gt = guard(many(p));
      }
      return this._gt(x, y, z);
    },
  };
  const t0 = performance.now();
  try {
    await (mod.build || mod.default?.build || mod.default || mod)(K);
  } catch (e) {
    for (const p of gone) S.taken.delete(p.id);
    throw e;
  }
  st.ms = st.genMs = Math.round(performance.now() - t0);
  st.was = gone.reduce((s, p) => s + (p.tris || 0), 0);
  st.drawn = jobs.reduce((s, j) => s + count(j.levels[j.level]), 0);
  st.source = jobs.reduce((s, j) => s + count(j.levels[0]), 0);
  const skin = off(tune[`b8_${slot}_noskin`] === undefined ? 1 : 1 - num(tune[`b8_${slot}_noskin`], 0))
    ? null
    : mod.skin || mod.default?.skin;
  if (num(tune[`b8_${slot}_noskin`], 0)) for (const j of jobs) if (j.o.skin) j.o = { ...j.o, skin: null };
  if (skin)
    for (const j of jobs)
      if (j.ev && !j.o.skin) j.o = { ...j.o, skin: (m, c) => skin(m, { ...c, k: K.k, id: j.name }) };
  return { slot, jobs, gone, st };
}
