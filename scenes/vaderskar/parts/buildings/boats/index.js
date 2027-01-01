import {
  TUNING,
  waterplane,
  fitPlanes,
  respond,
  poseAt,
  eyeFor,
  stats,
  oscillate,
  soft,
  swellSet,
  swellFit,
  swellClock,
  periodsFor,
  keepWet,
} from './motion.js';
import { sampleWater } from './water.js';
import { patch, trim, SHADOW } from './shader.js';

const STRIDE = 40,
  XF = 24;
const NONE = { wrap: (api) => api };
const xf = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
const xfd = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];
const DEG = 180 / Math.PI;

function pose(out, o, c, ax, P) {
  const su = Math.tan(P[2]),
    sv = Math.tan(P[1]);
  let nx = -(su * ax[0] - sv * ax[1]),
    ny = 1,
    nz = -(su * ax[1] + sv * ax[0]);
  const l = Math.hypot(nx, ny, nz);
  nx /= l;
  ny /= l;
  nz /= l;
  const k = 1 / (1 + ny),
    x = nz,
    z = -nx;
  const r = [1 - k * z * z, -z, k * x * z, z, ny, -x, k * x * z, x, 1 - k * x * x];
  const cy = Math.cos(P[5] || 0),
    sy = Math.sin(P[5] || 0);
  for (let j = 0; j < 3; j++) {
    const a = r[j],
      b = r[6 + j];
    r[j] = cy * a - sy * b;
    r[6 + j] = sy * a + cy * b;
  }
  const du = P[3] || 0,
    dv = P[4] || 0,
    T = [ax[0] * du - ax[1] * dv, P[0], ax[1] * du + ax[0] * dv];
  for (let i = 0; i < 3; i++) {
    const a = r[i * 3],
      b = r[i * 3 + 1],
      d = r[i * 3 + 2];
    out[o + i * 4] = a;
    out[o + i * 4 + 1] = b;
    out[o + i * 4 + 2] = d;
    out[o + i * 4 + 3] = c[i] - (a * c[0] + b * c[1] + d * c[2]) + T[i];
  }
}
const apply = (X, o, p, out) => {
  for (let i = 0; i < 3; i++)
    out[i] = X[o + i * 4] * p[0] + X[o + i * 4 + 1] * p[1] + X[o + i * 4 + 2] * p[2] + X[o + i * 4 + 3];
  return out;
};
const shift = (X, o, x, y, z) => {
  X[o] = 1;
  X[o + 1] = 0;
  X[o + 2] = 0;
  X[o + 3] = x;
  X[o + 4] = 0;
  X[o + 5] = 1;
  X[o + 6] = 0;
  X[o + 7] = y;
  X[o + 8] = 0;
  X[o + 9] = 0;
  X[o + 10] = 1;
  X[o + 11] = z;
};

function clearance(B, F, self, q, k0, k1) {
  const NB = 16,
    u0 = -q.L * 0.7,
    du = (q.L * 1.4) / NB,
    lo = new Float32Array(NB).fill(9),
    hi = new Float32Array(NB).fill(-9);
  let umin = 9,
    umax = -9,
    ytop = 0;
  const [ax, az] = q.ax,
    c = q.c;
  for (let k = k0; k < k1; k++) {
    const dx = F[k * 10] - c[0],
      dz = F[k * 10 + 2] - c[2],
      y = F[k * 10 + 1] - c[1];
    const u = dx * ax + dz * az,
      v = -dx * az + dz * ax,
      i = Math.floor((u - u0) / du);
    if (i < 0 || i >= NB) continue;
    if (v < lo[i]) lo[i] = v;
    if (v > hi[i]) hi[i] = v;
    if (u < umin) umin = u;
    if (u > umax) umax = u;
    if (y > ytop) ytop = y;
  }
  let gap = 1;
  const test = (x, y, z) => {
    y -= c[1];
    if (y < -0.1 || y > ytop + 0.1) return;
    const dx = x - c[0],
      dz = z - c[2],
      u = dx * ax + dz * az,
      v = -dx * az + dz * ax;
    if (u < umin - gap || u > umax + gap || Math.abs(v) > q.B * 0.7 + gap) return;
    for (let i = 0; i < NB; i++) {
      if (lo[i] > hi[i]) continue;
      const a = Math.max(umin, u0 + i * du),
        b = Math.min(umax, u0 + (i + 1) * du);
      const ex = Math.max(a - u, u - b, 0),
        ez = Math.max(lo[i] - v, v - hi[i], 0),
        d = Math.hypot(ex, ez);
      if (d < gap) gap = d;
    }
  };
  const reach = q.L * 0.7 + 1;
  for (const b of B.objs) {
    if (b === self || !b.ranges || !b.ranges[0] || !b.center) continue;
    if (Math.hypot(b.center[0] - c[0], b.center[2] - c[2]) > b.radius + reach || b.center[1] - b.radius > c[1] + 2)
      continue;
    const r = b.ranges[Math.min(1, b.ranges.length - 1)],
      ib = B.ib;
    for (let k = r.first; k < r.first + r.solid; k += 3) {
      const A = ib[k] * 10,
        Bv = ib[k + 1] * 10,
        C = ib[k + 2] * 10;
      const x0 = Math.min(F[A], F[Bv], F[C]),
        x1 = Math.max(F[A], F[Bv], F[C]),
        z0 = Math.min(F[A + 2], F[Bv + 2], F[C + 2]),
        z1 = Math.max(F[A + 2], F[Bv + 2], F[C + 2]);
      if (x1 < c[0] - reach || x0 > c[0] + reach || z1 < c[2] - reach || z0 > c[2] + reach) continue;
      if (
        Math.min(F[A + 1], F[Bv + 1], F[C + 1]) > c[1] + ytop + 0.1 ||
        Math.max(F[A + 1], F[Bv + 1], F[C + 1]) < c[1] - 0.1
      )
        continue;
      for (const [s, e] of [
        [A, Bv],
        [Bv, C],
        [C, A],
      ]) {
        const len = Math.hypot(F[e] - F[s], F[e + 2] - F[s + 2]),
          n = Math.min(40, Math.max(1, Math.ceil(len / 0.25)));
        for (let j = 0; j < n; j++) {
          const f = j / n;
          test(F[s] + (F[e] - F[s]) * f, F[s + 1] + (F[e + 1] - F[s + 1]) * f, F[s + 2] + (F[e + 2] - F[s + 2]) * f);
        }
      }
    }
  }
  return gap;
}

function collect(B) {
  const H = new Uint16Array(B.vb),
    F = new Float32Array(B.vb),
    U8 = new Uint8Array(B.vb),
    nvAll = B.vb.byteLength / STRIDE;
  const boats = [],
    mats = new Set();
  let panels = false;
  for (const b of B.objs) {
    const recs = b.ctx && b.ctx.boatRecs;
    if (!recs) continue;
    delete b.ctx.boatRecs;
    const r0 = recs[0];
    if (!r0 || b.info.oneSided || b.ranges.some((r) => r.solid < r.count || r.open)) continue;
    let base = Infinity;
    for (const r of b.ranges) for (let k = r.first; k < r.first + r.count; k++) if (B.ib[k] < base) base = B.ib[k];
    if (!Number.isFinite(base)) continue;
    while (base > 0 && H[(base - 1) * 20 + 19] === b.index) base--;
    const total = recs.reduce((a, r) => a + (r ? r.g.nv : 0), 0);
    if (
      recs.length !== b.ranges.length ||
      recs.some((r) => !r || r.g.nv < r.end) ||
      base + total > nvAll ||
      H[(base + total - 1) * 20 + 19] !== b.index
    )
      continue;
    for (let k = base; k < base + total; k++) {
      mats.add(U8[k * STRIDE + 27]);
      if (H[k * 20 + 18]) panels = true;
    }
    const c = xf(b.m, r0.c),
      d = xfd(b.m, [r0.ax[0], 0, r0.ax[1]]);
    const boat = {
      name: b.name,
      b,
      base,
      nv: total,
      c,
      ax: [d[0], d[2]],
      L: r0.L,
      B: r0.B,
      D: r0.D,
      draft: r0.draft,
      lods: [],
      buoys: [],
      lines: [],
    };
    {
      const low = new Array(9).fill(null);
      for (let k = r0.a; k < r0.hull; k++) {
        const o = (base + k) * 10,
          dx = F[o] - c[0],
          dz = F[o + 2] - c[2],
          y = F[o + 1] - c[1];
        const u = dx * d[0] + dz * d[2],
          v = -dx * d[2] + dz * d[0];
        if (Math.abs(v) > r0.B * 0.3) continue;
        const i = Math.floor((u / r0.L + 0.45) / 0.1);
        if (i >= 0 && i < 9 && (!low[i] || y < low[i][2])) low[i] = [u, v, y];
      }
      boat.keel = low
        .filter((q) => q && -q[2] > r0.draft * 0.75)
        .map(([u, v, y]) => [u, v, Math.max(0.04, Math.min(-y, r0.draft * 1.2) - 0.05)]);
    }
    boat.wood = !!(b.ctx.marine && b.ctx.marine.hull && b.ctx.marine.hull.wood);
    boat.gap = clearance(B, F, b, boat, base + r0.a, base + r0.hull);
    let at = 0;
    recs.forEach((r, l) => {
      const lod = { at, nv: r.g.nv, r, range: b.ranges[l], buoys: [], lines: [] };
      for (const q of r.buoys) {
        let x = 0,
          z = 0;
        for (let k = q.a; k < q.b; k++) {
          x += F[(base + at + k) * 10];
          z += F[(base + at + k) * 10 + 2];
        }
        const n = q.b - q.a;
        x /= n;
        z /= n;
        let j = boat.buoys.findIndex((o) => Math.hypot(o.c[0] - x, o.c[2] - z) < 0.5);
        if (j < 0) j = boat.buoys.push({ c: [x, c[1], z], ax: boat.ax }) - 1;
        lod.buoys.push({ ...q, j });
      }
      for (const q of r.lines) {
        const n = q.pts.length;
        if (q.caps || q.b - q.a !== n * q.ring) continue;
        const P = q.pts.map((p) => xf(b.m, p)),
          A = P[0],
          Z = P[n - 1];
        let sag = 0;
        for (let i = 1; i < n - 1; i++) {
          const f = i / (n - 1);
          sag = Math.max(sag, (A[1] + (Z[1] - A[1]) * f - P[i][1]) / (4 * f * (1 - f)));
        }
        const floor = q.pts.map((p, i) =>
          Math.min(P[i][1], Math.max(c[1], xf(b.m, [p[0], r.G(p[0], p[2]), p[2]])[1]) + 0.01),
        );
        const buoy = boat.buoys.findIndex((o) => Math.hypot(o.c[0] - Z[0], o.c[2] - Z[2]) < 0.4);
        const line = {
          a: q.a,
          b: q.b,
          ring: q.ring,
          P,
          sag,
          floor,
          buoy,
          span: Math.hypot(Z[0] - A[0], Z[1] - A[1], Z[2] - A[2]),
        };
        lod.lines.push(line);
        boat.lines.push(line);
      }
      boat.lods.push(lod);
      at += r.g.nv;
    });
    for (const r of recs) r.g = null;
    for (const l of boat.lods) l.r = null;
    boats.push(boat);
  }
  return { boats, mats: [...mats], panels };
}

function sagFor(L, span) {
  const e0 = (8 * L.sag * L.sag) / (3 * L.span) + 1e-4,
    q = (L.span - span) / e0;
  const extra = e0 * (1 + (q > 0 ? 3 * Math.tanh(q / 3) : 0.93 * Math.tanh(q / 0.93)));
  return Math.sqrt((extra * 3 * span) / 8);
}

const A1 = [0, 0, 0],
  Z1 = [0, 0, 0];
function ends(X, off, boat, L) {
  const n = L.P.length,
    A = L.P[0],
    Z = L.P[n - 1];
  apply(X, boat.slot * XF + off, A, A1);
  if (L.buoy >= 0) apply(X, boat.buoys[L.buoy].slot * XF + off, Z, Z1);
  else {
    Z1[0] = Z[0];
    Z1[1] = Z[1];
    Z1[2] = Z[2];
  }
  return Math.max(Math.hypot(Z1[0] - A1[0], Z1[1] - A1[1], Z1[2] - A1[2]), 0.05);
}
function hang(X, off, boat, L) {
  const n = L.P.length,
    A = L.P[0],
    Z = L.P[n - 1];
  const s2 = sagFor(L, ends(X, off, boat, L));
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1),
      w = 4 * f * (1 - f),
      p = L.P[i];
    const x = p[0] + (A1[0] - A[0]) * (1 - f) + (Z1[0] - Z[0]) * f,
      z = p[2] + (A1[2] - A[2]) * (1 - f) + (Z1[2] - Z[2]) * f;
    let y = p[1] + (A1[1] - A[1]) * (1 - f) + (Z1[1] - Z[1]) * f - (s2 - L.sag) * w;
    if (i > 0 && i < n - 1) y = Math.max(y, L.floor[i]);
    shift(X, (L.slot + i) * XF + off, x - p[0], y - p[1], z - p[2]);
  }
  return s2;
}

async function compile(ctx, desc) {
  const dev = ctx.device,
    W = ctx.wgsl;
  const dirs = [];
  const code = desc.code.replace(/^[ \t]*(enable|requires|diagnostic)\b[^;]*;/gm, (s) => {
    dirs.push(s.trim());
    return '';
  });
  dev.pushErrorScope('validation');
  const mod = dev.createShaderModule({
    code:
      'diagnostic(off, derivative_uniformity);\n' +
      dirs.join('\n') +
      '\n' +
      W.shared +
      W.output({ mode: 0, cutoff: 0.5, depthOnly: !!desc.shadowOnly, debug: false, clip: false }) +
      '\n' +
      code,
    label: 'boats.check',
  });
  const scope = dev.popErrorScope();
  const errs = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error');
  const err = await scope;
  if (errs.length || err) throw new Error('shader: ' + (errs[0] ? errs[0].message : err.message));
  return ctx.pipeline(desc);
}

export function attachBoats(ctx, { R, B, draws, warn }) {
  const opt = (ctx.options && ctx.options.buildings) || {};
  const release = () => {
    for (const b of B.objs) if (b.ctx && b.ctx.boatRecs) delete b.ctx.boatRecs;
  };
  let o = opt.boats;
  if (typeof o === 'string' && o !== '' && Number.isFinite(+o)) o = +o;
  o = typeof o === 'number' ? { strength: o } : o;
  if (o === false || o === 'false' || o === 'off' || (o && o.strength === 0)) {
    release();
    return NONE;
  }
  o = typeof o === 'object' && o ? o : {};
  const strength = Number.isFinite(+o.strength) && +o.strength > 0 ? Math.min(+o.strength, 3) : 1;
  if (ctx.defineParams)
    ctx.defineParams({ boatMotion: { value: strength, min: 0, max: 3, label: 'Moored boat motion' } });
  const say = (m) => (warn || console.warn)('boats stay still: ' + m);
  const note = (m) => (warn || console.warn)('boats ride the swell alone: ' + m);
  try {
    return setup(ctx, R, B, draws, { ...o, strength }, say, note);
  } catch (e) {
    release();
    say((e && e.message) || e);
    return NONE;
  }
}

function setup(ctx, R, B, draws, o, say, note) {
  const t0 = performance.now(),
    dev = ctx.device;
  const { boats, mats, panels } = collect(B);
  if (!boats.length) return NONE;
  if (!ctx.has || !ctx.has('water')) {
    say('no water in this scene');
    return NONE;
  }
  const cfg = {
    ...TUNING,
    ...o,
    gain: {
      ...TUNING.gain,
      ...(typeof o.gain === 'number' ? { heave: o.gain, roll: o.gain, pitch: o.gain } : o.gain || {}),
    },
    swell: {
      ...TUNING.swell,
      ...(typeof o.swell === 'number' ? { strength: o.swell } : o.swell === false ? { strength: 0 } : o.swell || {}),
    },
  };
  const byRange = new Map(),
    mine = new Set(boats.map((q) => q.b));
  for (const q of boats) for (const l of q.lods) byRange.set(l.range, { q, l });
  const pick0 = R.pick,
    solid0 = R.drawSolid,
    part0 = R.drawPart,
    cast0 = R.drawCasters;
  let probe = null,
    hide = false;
  const kept = new WeakMap();
  const without = (L) => {
    let k = kept.get(L);
    if (!k) {
      k = L.filter((e) => !byRange.has(e.r));
      kept.set(L, k);
    }
    return k;
  };
  const seen = new Map();
  const pick = function (...a) {
    return probe || pick0.apply(this, a);
  };
  const solid = function (pass, L, ...a) {
    return solid0.call(this, pass, hide && L ? without(L) : L, ...a);
  };
  const part =
    part0 &&
    function (pass, L, ...a) {
      return part0.call(this, pass, hide && L ? without(L) : L, ...a);
    };
  const restore = () => {
    R.pick = pick0;
    R.drawSolid = solid0;
    if (part0) R.drawPart = part0;
    R.drawCasters = cast0;
  };
  const groups = [];
  R.pick = pick;
  R.drawSolid = solid;
  if (part0) R.drawPart = part;
  try {
    const all = [...byRange.keys()].map((r) => ({ r, d: 0, one: false }));
    const record = (d, hiding) => {
      const spans = [],
        v = { key: 'boats-probe', kind: 'main', camPos: [0, 0, 0], planes: null };
      const pass = new Proxy(
        {},
        { get: (_, k) => (k === 'drawIndexed' ? (n, i, first) => spans.push([first || 0, n]) : () => {}) },
      );
      probe = all;
      hide = hiding;
      try {
        d.draw(pass, v, {});
      } finally {
        probe = null;
        hide = false;
      }
      return spans;
    };
    const owner = (first) => {
      for (const [r, e] of byRange) if (first >= r.first && first < r.first + r.count) return e;
      return null;
    };
    for (const d of draws) {
      if (typeof d.code !== 'string' || !/struct BV\b/.test(d.code) || typeof d.draw !== 'function') continue;
      const spans = record(d, false).filter((s) => owner(s[0]));
      if (!spans.length) continue;
      if (record(d, true).some((s) => owner(s[0]))) throw new Error(`cannot separate boats from draw ${d.label}`);
      if ((d.alpha || 'opaque') !== 'opaque') throw new Error('boats use cutout materials');
      const per = new Map();
      for (const s of spans) {
        const e = owner(s[0]);
        if (!per.has(e.l.range)) per.set(e.l.range, []);
        per.get(e.l.range).push(s);
      }
      groups.push({ d, per, draw0: d.draw });
    }
  } catch (e) {
    restore();
    throw e;
  }
  if (!groups.length) {
    restore();
    throw new Error('no draw shows the boats');
  }
  let nv = 0,
    slots = 0;
  for (const q of boats) {
    q.at = nv;
    nv += q.nv;
    q.slot = slots++;
    for (const u of q.buoys) u.slot = slots++;
    for (const L of q.lines) {
      L.slot = slots;
      slots += L.P.length;
    }
  }
  const vbData = new Uint8Array(nv * STRIDE),
    slotData = new Uint32Array(nv),
    src = new Uint8Array(B.vb);
  for (const q of boats) {
    vbData.set(src.subarray(q.base * STRIDE, (q.base + q.nv) * STRIDE), q.at * STRIDE);
    slotData.fill(q.slot, q.at, q.at + q.nv);
    for (const l of q.lods) {
      const o0 = q.at + l.at;
      for (const u of l.buoys) slotData.fill(q.buoys[u.j].slot, o0 + u.a, o0 + u.b);
      for (const L of l.lines)
        for (let k = L.a; k < L.b; k++) slotData[o0 + k] = L.slot + Math.floor((k - L.a) / L.ring);
    }
  }
  let ni = 0;
  for (const q of boats) for (const l of q.lods) ni += l.range.count;
  const ibData = new Uint32Array(ni),
    rebase = new Map();
  ni = 0;
  for (const q of boats)
    for (const l of q.lods) {
      const r = l.range;
      rebase.set(r, ni - r.first);
      for (let k = 0; k < r.count; k++) ibData[ni + k] = B.ib[r.first + k] - q.base + q.at;
      ni += r.count;
    }
  for (const g of groups)
    for (const [r, L] of g.per)
      g.per.set(
        r,
        L.map(([f, n]) => [f + rebase.get(r), n]),
      );
  for (const q of boats) for (const l of q.lods) l.span = [l.range.first + rebase.get(l.range), l.range.solid];
  const owned = [];
  const buf = (data, usage, label) => {
    const b = dev.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | 8, label });
    dev.queue.writeBuffer(b, 0, data);
    owned.push(b);
    return b;
  };
  const X = new Float64Array(slots * XF),
    X32 = new Float32Array(slots * XF);
  for (let k = 0; k < slots; k++) {
    shift(X, k * XF, 0, 0, 0);
    shift(X, k * XF + 12, 0, 0, 0);
  }
  X32.set(X);
  let layout, bind, vb, sb, ib, xb;
  const jobs = [];
  const slotLayout = { arrayStride: 4, attributes: [{ shaderLocation: 7, offset: 0, format: 'uint32' }] };
  try {
    const codes = groups.map((g) =>
      patch(o.trim === false ? g.d.code : trim(g.d.code, { panels, mats }), (g.d.layouts || []).length + 1),
    );
    const fbCodes = groups.map((g) =>
      g.d.fallbackCode ? patch(g.d.fallbackCode, (g.d.layouts || []).length + 1) : null,
    );
    vb = buf(vbData, 32, 'boats.vb');
    sb = buf(slotData, 32, 'boats.slot');
    ib = buf(ibData, 16, 'boats.ib');
    xb = buf(X32, 128, 'boats.x');
    layout = dev.createBindGroupLayout({
      label: 'boats',
      entries: [{ binding: 0, visibility: 3, buffer: { type: 'read-only-storage' } }],
    });
    bind = dev.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: xb } }] });
    groups.forEach((g, i) => {
      g.desc = {
        label: 'boats' + (i ? i : ''),
        code: codes[i],
        ...(fbCodes[i] && { fallbackCode: fbCodes[i] }),
        buffers: [...g.d.buffers, slotLayout],
        layouts: [...(g.d.layouts || []), layout],
        cull: g.d.cull || 'none',
        shadow: false,
      };
      jobs.push(
        compile(ctx, g.desc).then((p) => {
          g.pipes = p;
        }),
      );
    });
  } catch (e) {
    restore();
    owned.forEach((b) => b.destroy());
    throw e;
  }
  const shadowDesc = {
    label: 'boats-caster',
    code: SHADOW,
    buffers: [{ arrayStride: STRIDE, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }, slotLayout],
    layouts: [layout],
    cull: 'none',
    shadow: 'dynamic',
    shadowOnly: true,
  };
  let shadowPipes = null;
  jobs.push(
    compile(ctx, shadowDesc).then((p) => {
      shadowPipes = p;
    }),
  );
  const tc = performance.now();
  let compileMs = 0;
  const compiled = Promise.all(jobs).then(() => {
    compileMs = Math.round(performance.now() - tc);
  });
  compiled.catch(() => {});
  let on = false,
    ready = false,
    amount = 1,
    lastT = NaN,
    lastP = NaN,
    lastA = NaN,
    info = { state: 'loading' };
  const added = [],
    P = [0, 0, 0, 0, 0, 0];
  const level = () => {
    const v = ctx.params ? ctx.params.boatMotion : undefined;
    return v !== undefined && Number.isFinite(+v) ? Math.min(3, Math.max(0, +v)) : cfg.strength;
  };
  const isBake = (v, f) => v.bake || v.kind === 'bake' || (f && f.bake) || (v.frame && v.frame.bake);
  const place = (t, off) => {
    for (const q of boats) {
      poseAt(q.tl, t, P);
      if (amount !== 1) {
        for (let i = 0; i < 3; i++) P[i] *= amount;
        for (let i = 3; i < 6; i++) P[i] *= Math.min(amount, 1.5);
        if (amount > 1) keepWet(q.keel, P);
      }
      pose(X, q.slot * XF + off, q.c, q.ax, P);
      for (const u of q.buoys) {
        poseAt(u.tl, t, P);
        for (let i = 0; i < 6; i++) P[i] *= amount;
        pose(X, u.slot * XF + off, u.c, u.ax, P);
      }
      for (const L of q.lines) hang(X, off, q, L);
    }
  };
  const setOn = (v) => {
    if (v === on) return;
    on = v;
    if (ctx.invalidateShadows) ctx.invalidateShadows();
  };
  const bindAll = (pass) => {
    pass.setVertexBuffer(0, vb);
    pass.setVertexBuffer(1, sb);
    pass.setIndexBuffer(ib, 'uint32');
  };
  const inView = (v, b) => {
    if (!v.planes) return true;
    for (let k = 0; k < 4; k++) {
      const p = v.planes[k];
      if (p[0] * b.center[0] + p[1] * b.center[1] + p[2] * b.center[2] + p[3] < -b.radius - 0.2) return false;
    }
    return true;
  };
  const listFor = (v, f) => {
    let e = seen.get(v.key);
    if (!e || e.v !== v || e.f !== f) {
      const refl = v.kind === 'reflection';
      const L = pick0
        .call(R, v.lodEye || v.camPos, v.planes, (v.lodScale || 1) * (refl ? 2.5 : 1), refl ? 1 : 0, false)
        .filter((q) => byRange.has(q.r));
      e = { v, f, L };
      seen.set(v.key, e);
    }
    return e.L;
  };
  async function load() {
    const t1 = performance.now();
    const dur = Math.min(Math.max(ctx.duration || 30, 5), 120);
    const nT = Math.ceil((cfg.pre + dur + cfg.post) * cfg.hz) + 1,
      times = Array.from({ length: nT }, (_, i) => i / cfg.hz - cfg.pre);
    const bodies = [];
    for (const q of boats) {
      q.view = eyeFor(ctx.shots, q.c);
      q.loc = waterplane(q.L, q.B);
      const [ax, az] = q.ax,
        world = (c, loc) => loc.map(([u, v]) => [c[0] + ax * u - az * v, c[2] + az * u + ax * v]);
      q.body = bodies.push({ eye: q.view.eye, lodY: q.view.lodY, pts: world(q.c, q.loc), foot: 0.35 }) - 1;
      for (const u of q.buoys) {
        u.loc = waterplane(0.8, 0.8, 3, 3);
        u.body = bodies.push({ eye: q.view.eye, lodY: q.view.lodY, pts: world(u.c, u.loc), foot: 0.25 }) - 1;
      }
    }
    const swellOn = cfg.swell.strength > 0;
    let W = null,
      water = { tier: 'swell' };
    if (cfg.probe !== false || !swellOn) {
      try {
        W = await sampleWater(ctx, bodies, times, { field: cfg.field });
        water = W.tier;
      } catch (e) {
        if (!swellOn) throw e;
        water = { tier: 'swell', why: [String((e && e.message) || e).slice(0, 300)] };
        note(water.why[0]);
      }
    }
    const t2 = performance.now();
    const wd = ((ctx.layout && ctx.layout.wind) || ctx.wind || {}).dir || [0.8, -0.6];
    const set = swellSet(wd, cfg);
    for (const q of boats) q.T = periodsFor(String(q.name), q.L, cfg, q.wood);
    const clock = swellOn
      ? swellClock(
          set,
          boats
            .filter((q) => q.view.seen && q.view.dist < 120)
            .map((q) => ({ c: q.c, ax: q.ax, loc: q.loc, T: q.T, seen: [q.view.t0, q.view.t1] })),
          cfg,
        )
      : 0;
    const stimes = times.map((t) => t + clock);
    const rate = cfg.hz * cfg.sub,
      skip = Math.round(cfg.pre * rate),
      end = Math.round((cfg.pre + dur) * rate);
    const tl = (res) => ({ res, t0: -cfg.pre, rate, skip });
    const r3 = (v) => +v.toFixed(3);
    const desc = (a, k, i0, i1) => {
      const s = stats(a, i0, i1);
      return { sd: r3(s.sd * k), peak: r3(Math.max(s.hi - s.mean, s.mean - s.lo) * k) };
    };
    const move = (a, k, i0, i1) => {
      const s = stats(a, i0, i1);
      return { sd: r3(s.sd * k), peak: r3(s.peak * k), travel: r3((s.hi - s.lo) * k) };
    };
    const three = (res, i0, i1) => ({
      heaveCm: move(res.heave, 100, i0, i1),
      rollDeg: move(res.roll, DEG, i0, i1),
      pitchDeg: move(res.pitch, DEG, i0, i1),
      surgeCm: move(res.surge, 100, i0, i1),
      swayCm: move(res.sway, 100, i0, i1),
      yawDeg: move(res.yaw, DEG, i0, i1),
    });
    const report = [];
    const place1 = (q, res, i) => {
      ['heave', 'roll', 'pitch', 'surge', 'sway', 'yaw'].forEach((k, j) => {
        P[j] = res[k][i];
      });
      pose(X, q.slot * XF, q.c, q.ax, P);
      for (const u of q.buoys)
        pose(X, u.slot * XF, u.c, u.ax, [u.tl.res.heave[i], u.tl.res.roll[i], u.tl.res.pitch[i], 0, 0, 0]);
    };
    for (const q of boats) {
      const w = W && W.per[q.body],
        fit = W ? fitPlanes(W.data, W.nPts, w.first, q.loc, nT) : null;
      const win = q.view.seen ? [q.view.t0, q.view.t1] : [0, dur];
      const a0 = Math.max(0, Math.round((win[0] + cfg.pre) * rate)),
        a1 = Math.min((nT - 1) * cfg.sub + 1, Math.round((win[1] + cfg.pre) * rate));
      const free = Math.max(0, q.gap - 0.06),
        big = Math.max(1, cfg.swell.strength);
      const share = (need) => Math.min(1, free / (need * big));
      const room = {
        surge: share(cfg.limit.surge * 1.6),
        sway: share(cfg.limit.sway * 1.6),
        yaw: share(cfg.limit.yaw * q.L * 0.5 * 1.6),
      };
      q.drive = { span: [skip, end], seen: q.view.seen ? [a0, a1] : null, T: q.T, room };
      q.swell = swellFit(set, q.c, q.ax, q.loc, stimes);
      const { res, raw, level: corr } = respond(fit, q.L, cfg, q.swell, q.drive);
      for (let i = 0; i < res.heave.length; i++) {
        P[0] = res.heave[i];
        P[1] = res.roll[i];
        P[2] = res.pitch[i];
        keepWet(q.keel, P);
        res.heave[i] = P[0];
        res.roll[i] = P[1];
        res.pitch[i] = P[2];
      }
      q.tl = tl(res);
      q.fit = fit;
      q.raw = raw;
      for (const u of q.buoys) {
        const f = W ? fitPlanes(W.data, W.nPts, W.per[u.body].first, u.loc, nT) : null,
          out = {};
        const sw = swellOn
          ? respond(null, 4.5, cfg, swellFit(set, u.c, u.ax, waterplane(q.L, q.B), stimes), q.drive).res
          : null;
        for (const ax of ['heave', 'roll', 'pitch']) {
          let r = sw ? Float64Array.from(sw[ax], (v) => v * (ax === 'heave' ? 1 : 2)) : null;
          if (f) {
            const m = stats(f[ax]).mean,
              x = oscillate(
                f[ax].map((v) => v - m),
                cfg.hz,
                cfg.sub,
                0.6,
                0.4,
              ).map((v) => soft(v * cfg.gain[ax], ax === 'heave' ? cfg.waterLimit.heave : 0.12));
            r = r ? r.map((v, i) => v + x[i]) : x;
          }
          out[ax] = r;
        }
        u.tl = tl(out);
      }
      const sag = q.lines.map((L) => [Infinity, 0]);
      for (let i = a0; i < a1 && q.lines.length; i += 3) {
        place1(q, res, i);
        q.lines.forEach((L, j) => {
          const s = sagFor(L, ends(X, 0, q, L));
          sag[j][0] = Math.min(sag[j][0], s);
          sag[j][1] = Math.max(sag[j][1], s);
        });
      }
      const f0 = Math.round(cfg.pre * cfg.hz),
        f1 = Math.round((cfg.pre + dur) * cfg.hz);
      report.push({
        id: q.name,
        at: [r3(q.c[0]), r3(q.c[2])],
        shot: q.view.seen ? q.view.shot : null,
        dist: Math.round(q.view.dist),
        shore: w ? r3(w.shore) : null,
        lines: q.lines.length,
        buoys: q.buoys.length,
        water: fit
          ? {
              heaveMm: desc(fit.heave, 1000, f0, f1),
              levelMm: desc(fit.level, 1000, f0, f1),
              waveMm: desc(fit.wave, 1000, f0, f1),
              rollDeg: desc(fit.roll, DEG, f0, f1),
              pitchDeg: desc(fit.pitch, DEG, f0, f1),
            }
          : null,
        periods: Object.fromEntries(Object.entries(q.T).map(([k, v]) => [k, r3(v)])),
        swellCorr: Object.fromEntries(Object.entries(corr).map(([k, v]) => [k, r3(v)])),
        gap: r3(q.gap),
        sag: q.lines.map((L, j) => ({ span: r3(L.span), rest: r3(L.sag), min: r3(sag[j][0]), max: r3(sag[j][1]) })),
        motion: three(res, skip, end),
        inShot: three(res, a0, a1),
      });
    }
    const t3 = performance.now();
    await compiled;
    const t4 = performance.now();
    info = {
      state: 'on',
      strength: cfg.strength,
      water,
      gain: cfg.gain,
      swell: {
        strength: cfg.swell.strength,
        clock: r3(clock),
        rollDamping: cfg.roll.z,
        periods: set.map((s) => r3((2 * Math.PI) / s.w)),
        lengths: set.map((s) => r3((2 * Math.PI) / s.k)),
      },
      hz: cfg.hz,
      pre: cfg.pre,
      until: r3(times[nT - 1]),
      sea: W ? W.sea : null,
      draws: groups.length,
      verts: nv,
      ms: {
        attach: attachMs,
        ...(W ? W.ms : {}),
        integrate: Math.round(t3 - t2),
        compile: compileMs,
        waitCompile: Math.round(t4 - t3),
        ready: Math.round(t4 - t1),
      },
      boats: report,
    };
  }
  function install() {
    for (const g of groups) {
      g.d.draw = function (pass, v, f) {
        if (!on || isBake(v, f)) return g.draw0.call(this, pass, v, f);
        hide = true;
        try {
          return g.draw0.call(this, pass, v, f);
        } finally {
          hide = false;
        }
      };
      added.push(
        ctx.addDraw({
          ...g.desc,
          pipelines: g.pipes,
          bindGroups: [...(g.d.bindGroups || []), bind],
          reflect: g.d.reflect,
          order: g.d.order,
          bake: false,
          visible: (v) => on && !isBake(v),
          draw: (pass, v, f) => {
            const L = listFor(v, f);
            let bound = false;
            for (const e of L) {
              const S = g.per.get(e.r);
              if (!S) continue;
              if (!bound) {
                bindAll(pass);
                bound = true;
              }
              for (const s of S) pass.drawIndexed(s[1], 1, s[0]);
            }
          },
        }),
      );
    }
    const caster = draws.find((d) => d.shadow === 'static' && d.drawShadow);
    if (caster) {
      const cast = caster.drawShadow;
      caster.drawShadow = function (pass, v, f) {
        if (!on || isBake(v, f) || !(v.vkMap && v.vkMap.live)) return cast.call(this, pass, v, f);
        hide = true;
        try {
          return cast.call(this, pass, v, f);
        } finally {
          hide = false;
        }
      };
      undo.push(() => {
        caster.drawShadow = cast;
      });
      R.drawCasters = function (pass, lod, filter) {
        return cast0.call(this, pass, lod, hide ? (b) => !mine.has(b) && (!filter || filter(b)) : filter);
      };
      added.push(
        ctx.addDraw({
          ...shadowDesc,
          pipelines: shadowPipes,
          bindGroups: [bind],
          reflect: false,
          bake: false,
          visible: (v) => on && !!v.vkDyn,
          draw: () => {},
          drawShadow: (pass, v) => {
            const tx = v.texel || 0.01,
              lod = tx < 0.02 ? 0 : tx < 0.06 ? 1 : 2;
            let bound = false;
            for (const q of boats) {
              if (!inView(v, q.b) || (tx > 0.2 && q.b.info.maxDist && q.b.info.maxDist < 300)) continue;
              const l = q.lods[Math.min(q.b.info.hero && tx < 0.25 ? Math.min(lod, 1) : lod, q.lods.length - 1)];
              if (!l.span[1]) continue;
              if (!bound) {
                bindAll(pass);
                bound = true;
              }
              pass.drawIndexed(l.span[1], 1, l.span[0]);
            }
          },
        }),
      );
    }
    for (const g of groups)
      undo.push(() => {
        g.d.draw = g.draw0;
      });
  }
  const undo = [];
  const dispose = () => {
    for (const u of undo.splice(0)) u();
    for (const d of added.splice(0)) d.remove();
    restore();
    for (const b of owned.splice(0)) b.destroy();
    on = ready = false;
  };
  const api = {
    stats: () => info,
    pose: (id, t) => {
      const q = boats.find((b) => b.name === id);
      return q && q.tl ? poseAt(q.tl, t) : null;
    },
    boats,
    cfg,
  };
  const attachMs = Math.round(performance.now() - t0);
  return {
    wrap(host) {
      const { update, ready: ready0, stats: stats0, dispose: dispose0 } = host;
      return Object.assign(host, {
        boats: api,
        async ready(c) {
          if (ready0) await ready0.call(host, c);
          try {
            await load();
            install();
            ready = true;
            amount = level();
            setOn(amount > 0);
            if (ctx.share) ctx.share('buildings.boats', api);
          } catch (e) {
            info = { state: 'off', why: String((e && e.message) || e) };
            say(info.why);
            dispose();
          }
        },
        update(f, enc) {
          if (update) update.call(host, f, enc);
          if (!ready || f.bake) return;
          amount = level();
          setOn(amount > 0);
          if (!on) return;
          const t = f.t,
            p = f.reset || f.still || f.prevT === undefined ? t : f.prevT;
          if (t === lastT && p === lastP && amount === lastA) return;
          lastT = t;
          lastP = p;
          lastA = amount;
          place(t, 0);
          if (p === t) for (let k = 0; k < slots; k++) X.copyWithin(k * XF + 12, k * XF, k * XF + 12);
          else place(p, 12);
          X32.set(X);
          dev.queue.writeBuffer(xb, 0, X32);
        },
        stats() {
          return { ...(stats0 ? stats0.call(host) : {}), boats: info };
        },
        dispose() {
          dispose();
          if (dispose0) dispose0.call(host);
        },
      });
    },
  };
}
