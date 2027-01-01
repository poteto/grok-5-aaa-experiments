import { Rng, noise, clamp, sat, mix, sstep, TAU } from '../../corals/util.js';
import { limb, carry, curve, gather } from '../../corals/limb.js';
import { growBody, detail } from '../../corals/massive.js';
import { GRID, PUSH, gridReset, gridAdd, gridSense, densReset, densAt } from '../../corals/grid.js';
import { PAT } from '../../corals/species.js';
import { lastEnvelope } from '../../corals/branch.js';

const FORMS = {
  branch: {
    step: 0.03,
    space: 0.054,
    lbr: 0.065,
    theta: 0.8,
    r0: 0.0115,
    rmax: 0.019,
    trop: 0.09,
    out: 0.06,
    wander: 0.085,
    avoid: 0.15,
    roots: 9,
    flat: 1,
    cap: 1,
    spread: 0.75,
    max: 320,
    fork: 0.5,
  },
  hispid: {
    step: 0.022,
    space: 0.04,
    lbr: 0.042,
    theta: 0.7,
    r0: 0.0098,
    rmax: 0.015,
    trop: 0.1,
    out: 0.06,
    wander: 0.1,
    avoid: 0.18,
    roots: 22,
    flat: 1,
    cap: 1,
    spread: 0.8,
    max: 260,
    fork: 0.65,
  },
  bush: {
    step: 0.016,
    space: 0.03,
    lbr: 0.026,
    theta: 0.55,
    r0: 0.0095,
    rmax: 0.014,
    trop: 0.06,
    out: 0.14,
    wander: 0.1,
    avoid: 0.25,
    roots: 14,
    flat: 1.5,
    cap: 2,
    spread: 0.4,
    max: 130,
    fork: 1.0,
  },
  column: {
    step: 0.03,
    space: 0.048,
    lbr: 0.07,
    theta: 0.6,
    r0: 0.013,
    rmax: 0.018,
    trop: 0.12,
    out: 0.07,
    wander: 0.09,
    avoid: 0.15,
    roots: 36,
    flat: 1.1,
    cap: 4,
    spread: 0.8,
    max: 120,
    fork: 0.5,
  },
};

const REGROW = {
  branch: {
    ...FORMS.branch,
    space: 0.056,
    lbr: 0.058,
    theta: 1.0,
    r0: 0.0115,
    trop: 0.09,
    out: 0.1,
    wander: 0.1,
    avoid: 0.11,
    roots: 11,
    spread: 0.9,
    max: 440,
    fork: 0.42,
    sweep: 1.15,
    calm: 4,
    stand: true,
  },
  hispid: {
    ...FORMS.hispid,
    space: 0.041,
    lbr: 0.037,
    theta: 0.98,
    r0: 0.0102,
    trop: 0.09,
    out: 0.1,
    wander: 0.13,
    avoid: 0.13,
    roots: 19,
    spread: 0.9,
    max: 340,
    fork: 0.48,
    sweep: 1.1,
    calm: 4.2,
    stand: true,
  },
  bush: {
    step: 0.016,
    space: 0.032,
    lbr: 0.02,
    theta: 0.85,
    r0: 0.0118,
    rmax: 0.02,
    trop: 0.09,
    out: 0.08,
    wander: 0.2,
    avoid: 0.25,
    roots: 12,
    flat: 1.12,
    cap: 2,
    spread: 0.7,
    max: 130,
    fork: 0.8,
    sweep: 0,
    calm: 9,
  },
  column: {
    ...FORMS.column,
    space: 0.046,
    lbr: 0.05,
    theta: 0.85,
    r0: 0.0138,
    trop: 0.15,
    out: 0.08,
    wander: 0.1,
    avoid: 0.12,
    roots: 14,
    flat: 1.05,
    spread: 0.65,
    max: 150,
    fork: 0.5,
    sweep: 1.5,
    calm: 5,
  },
};

const AO_SCALE = 0.76;

const NONE = new Float32Array(0);
const Pp = new Float32Array(900),
  Rr = new Float32Array(300),
  At = new Float32Array(1200),
  idx = new Int32Array(300),
  PR = new Float64Array(3),
  DO = new Float64Array(12);

const BUSH = {
  pocillopora: { ...REGROW.bush, lbr: 0.019, r0: 0.0112, max: 145 },
  stylophora: { ...REGROW.bush, lbr: 0.021, r0: 0.0114, flat: 1.0, fork: 1.0, wander: 0.15, max: 140 },
};

const ARBOR = {
  ...REGROW.branch,
  space: 0.058,
  lbr: 0.064,
  theta: 0.95,
  r0: 0.0125,
  rmax: 0.021,
  trop: 0.09,
  wander: 0.09,
  roots: 11,
  spread: 0.85,
  sweep: 1.2,
  fork: 0.5,
  arbor: true,
};

export const ANTLER_HABITS = {
  candle: {
    theta: 0.65,
    trop: 2.0,
    out: 0.65,
    wander: 0.6,
    sweep: 1.7,
    lbr: 1.08,
    sp0: 0.75,
    gauge: 1.08,
    tip: 0.12,
    lat: 0.3,
  },
  tangle: {
    theta: 1.2,
    trop: 0.7,
    out: 1.3,
    wander: 1.5,
    sweep: 0.75,
    lbr: 0.92,
    space: 0.97,
    sp0: 1.15,
    gauge: 0.92,
    tip: 0,
    lat: 0.48,
  },
  stout: { theta: 0.9, trop: 1.3, lbr: 1.1, space: 1.06, gauge: 1.28, tip: 0.2, lat: 0.36, soft: 1.3 },
};
export const BUSH_HABITS = {
  paddle: { flat: 1.7, gauge: 1.15, space: 1.03, tip: 0.1, theta: 1.05 },
  needle: { flat: 1.0, gauge: 0.8, space: 0.9, lbr: 0.85, tip: -0.15, wander: 0.8 },
  upright: { trop: 2.2, out: 0.5, theta: 0.7, sp0: 0.6, gauge: 1.05, tip: 0.05 },
};
const varied = (P, V) => {
  const Q = { ...P };
  for (const k of ['theta', 'trop', 'out', 'wander', 'sweep', 'lbr', 'space']) if (V[k]) Q[k] = P[k] * V[k];
  if (V.flat) Q.flat = V.flat;
  return Q;
};

export function growAntlers(M, s, F, rng, name, full = false, mid = false) {
  const v0 = M.nv,
    i0 = M.ni,
    st = rng.s;
  const e = detail(s),
    lod = e < 0.02 ? 0 : e < 0.04 ? 1 : e < 0.07 ? 2 : 3;
  const same =
    name !== 'arbor' && !(mid && lod === 2) && !(full && (F.form === 'branch' || F.form === 'hispid') && lod >= 1);
  const env =
    (same && lastEnvelope(s, F, st)) ||
    grow(M, s, F, rng, false, true, null, name === 'arbor' ? { name } : null, full, mid);
  M.nv = v0;
  M.ni = i0;
  rng.s = st;
  const out = grow(M, s, F, rng, true, false, env, { name }, full, mid);
  return name === 'arbor' ? out : env;
}

function grow(M, s, F, rng, alt, dry, env0, K = null, full = false, mid = false) {
  const cap = env0 ? env0.H : 0;
  const e = detail(s),
    R = s.rmean;
  const arbor = !!K && K.name === 'arbor';
  const form = F.form === 'branch' && R < 0.24 && !arbor ? 'hispid' : F.form,
    stag = form === 'branch' || form === 'hispid',
    hisp = form === 'hispid';
  const V = alt && K ? (stag ? ANTLER_HABITS[K.name] : BUSH_HABITS[K.name]) || null : null;
  const P0 = alt ? (arbor ? ARBOR : K && BUSH[K.name] && s.dist < 12 ? BUSH[K.name] : REGROW[form]) : FORMS[form],
    P = V ? varied(P0, V) : P0,
    Q = FORMS[form],
    bush = F.form === 'bush',
    col = F.form === 'column';
  const stand = stag,
    wideK = stand ? sstep(0.15, 0.6, R) : 0;
  const hr = new Rng(s.seed + 7717);
  const lod = e < 0.02 ? 0 : e < 0.04 ? 1 : e < 0.07 ? 2 : 3;
  mid = mid && lod === 2;
  const coarse = mid
    ? bush
      ? 1.6
      : hisp
        ? 1.6
        : 1.42
    : full && stag && lod >= 2
      ? (hisp ? [1.1, 1.25, 1.85, 2.6] : [1.1, 1.25, 1.55, 2.0])[lod]
      : (alt && stag ? [1.1, 1.25, 1.7, 2.5] : stag ? [1.1, 1.25, 1.8, 2.6] : [1, 1.2, 1.8, 2.6])[lod] *
        (F.form === 'bush' ? 1.15 : hisp && lod >= 2 ? 1.2 : 1);
  const open = stag && !hisp ? rng.next() * 0.7 * (alt ? 0.6 : 1) : 0;
  const space = Math.max(
    P.space * coarse * rng.range(0.9, 1.15) * (1 + 0.15 * open),
    R / (P.stand ? (R > 0.55 ? 19 : 15) : stag ? 15 : lod < 2 ? 14 : 13),
  );
  const k0 = space / Q.space;
  const step = P.step * Math.max(1, k0 * 0.9) * (lod >= 2 ? (mid ? 1.15 : 1.3) : 1);
  const thickK = Math.pow(k0, stag ? 0.75 : 0.65) * rng.range(0.92, 1.15) * mix(0.92, 1.12, s.expo);
  let crowd = 0;
  for (let k = 0; k < s.con.length; k++) if (s.con[k] !== 0) crowd += 1 / s.con.length;
  let H = Math.min(
    s.hmax,
    Math.max(
      0.07,
      R *
        F.h *
        rng.range(0.8, 1.25) *
        mix(0.9, 1.15, (((s.clone * 2654435761) >>> 0) % 97) / 96) *
        mix(1.1, 0.95, s.expo) *
        (hisp
          ? F.form === 'branch'
            ? 0.7
            : 1
          : stag
            ? (1 + 0.15 * crowd * sstep(0.15, 0.4, R)) * mix(1.1, 0.8, sstep(0.3, 0.7, R)) * [0.95, 0.95, 0.9, 0.8][lod]
            : F.form === 'column'
              ? 0.7
              : 1),
    ),
  );
  if (arbor) H = s.hmax;
  else if (stand) H = Math.min(H, Math.max(0.1, H * mix(1, 0.82, wideK)), 0.25 + 0.55 * R);
  const old = sstep(0.35, 0.85, s.life);
  const mat0 = M.mat,
    uv0 = M.uvs;
  M.mat = hisp ? PAT.TUFT : PAT.NODULE;
  M.uvs = 1 / (hisp ? 0.45 : 0.3);
  const core = (hisp && lod >= 1) || (full && stag && lod >= 2);
  const bare0 = M.bare;
  if (dry) M.bare = true;
  const base = core
    ? growBody(M, s, F, rng, {
        scale: full ? 0.88 : 0.8,
        h: Math.min(0.5, (H / R) * (full && !hisp ? 0.3 : 0.4)),
        lobe: 1.6,
        clean: true,
        coarse: 2.4,
        minA: 8,
        maxA: 16,
        minR: 2,
        maxR: 4,
        ao: 0.4 + 0.07 * lod,
        edge: 0,
      })
    : stag
      ? growBody(M, s, F, rng, {
          scale: lod >= 2 ? 0.85 : 0.75,
          crust: true,
          thick: 0.03,
          lobe: 1.2,
          clean: true,
          coarse: 3,
          minA: 8,
          maxA: 16,
          minR: 2,
          maxR: 4,
          ao: 0.55,
          dead: 0.7,
          edge: 0,
        })
      : growBody(M, s, F, rng, {
          scale: 0.75,
          h: F.form === 'column' ? 0.12 : 0.1,
          lobe: 1.5,
          clean: true,
          coarse: 2.5,
          minA: 8,
          maxA: 24,
          minR: 2,
          maxR: 5,
          ao: 0.45,
          dead: 0.3 * old,
          edge: 0.1,
        });
  M.mat = mat0;
  M.uvs = uv0;
  M.bare = bare0;
  const inv = 1 / space;
  gridReset();
  const add = (x, y, z, id) => gridAdd(x, y, z, inv, id, branches[id].parent);
  const branches = [];
  let Lx = s.lx * 0.5 + s.upU * 0.5,
    Ly = s.ly * 0.5 + s.upH * 0.5 + 0.3,
    Lz = s.lz * 0.5 + s.upV * 0.5;
  {
    const l = Math.hypot(Lx, Ly, Lz);
    Lx /= l;
    Ly /= l;
    Lz /= l;
  }
  const nSteps = Math.ceil(((H + R) * 1.5) / step);
  const ph = rng.range(0, 100);
  const habit = hr.int(0, 2),
    hO = [1.3, 0.6, 1][habit],
    hT = [0.9, 1.5, 1][habit];
  const leanA = hr.range(0, TAU),
    leanK = alt && P.sweep ? hr.range(0.02, 0.05) : 0,
    leanX = Math.cos(leanA) * leanK,
    leanZ = Math.sin(leanA) * leanK;
  const lbr = Math.max(step * 1.2, P.lbr * (1 + 0.25 * open) * rng.range(0.8, 1.25) * mix(1.15, 0.9, s.expo) * k0);
  const maxB = Math.max(Math.round(P.max / (stag ? (k0 * k0) / coarse ** 0.6 : k0 * k0)) + 6, 20);
  let nLat = 0;
  const g0 = s.gnd[0];
  const spawn = (x, y, z, dx, dy, dz, t, parent, at, gen) => {
    const l = Math.hypot(dx, dy, dz) || 1;
    const b = {
      id: branches.length,
      p: [x, y, z],
      t0: t,
      dx: dx / l,
      dy: dy / l,
      dz: dz / l,
      next: lbr * rng.range(0.75, 1.25),
      run: 0,
      parent,
      at,
      gen,
      alive: true,
      end: 0,
      tone: rng.next(),
      vigor: rng.range(0.75, 1.2),
      trop: rng.range(P.stand ? 0.4 : 0.6, 1.5),
      bx: P.stand ? rng.sym(0.4) : 0,
      bz: P.stand ? rng.sym(0.4) : 0,
      start: 0,
      kids: 1,
      turned: false,
      sib: -1,
      runner: false,
      life: 0,
      crowd: 0,
      load: NONE,
      far: NONE,
    };
    branches.push(b);
    return b;
  };
  const nRoots = clamp(
    Math.round((P.roots * (R / 0.3) ** 1.5) / (k0 * k0)),
    alt ? (hisp || col ? 4 : bush ? 4 : 3) : hisp ? 6 : 4,
    P.roots * 3,
  );
  for (let q = 0; q < nRoots; q++) {
    const a = q * 2.4 + rng.sym(0.5),
      f = q === 0 ? 0.05 : Math.sqrt((q + 0.5) / nRoots) * P.spread;
    const r = s.r(a) * f * (P.stand ? 0.95 : alt && P.sweep ? 0.85 : 0.9),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      y = (core ? s.ground(x, z) : base.heightAt(x, z)) - (stag ? 0.04 : 0.025);
    const sp =
      ((V && V.sp0) || 1) *
      (alt && P.sweep
        ? 0.3 + (f / P.spread) * (col ? 1.4 : P.stand ? 1.2 : 1.6) * (0.7 + 0.3 * hO)
        : F.form === 'bush'
          ? alt
            ? 0.15 + (f / P.spread) * 1.1 * hO
            : 0.2 + (f / P.spread) * 2.2
          : F.form === 'column'
            ? 0.2 + f * 1.1
            : 0.25 + f * 1.0);
    const b = spawn(
      x,
      y,
      z,
      Math.cos(a) * sp + Lx * 0.6 + rng.sym(0.25),
      0.8 + Ly * 0.4,
      Math.sin(a) * sp + Lz * 0.6 + rng.sym(0.25),
      0,
      -1,
      0,
      0,
    );
    b.start =
      F.form === 'bush' && !alt
        ? 0
        : Math.floor(
            (f * 0.4 + rng.next() * 0.3) * (R / step) * (P.stand ? 0.25 : hisp || F.form === 'column' ? 0.4 : 0.7),
          );
    b.next *= alt && P.sweep ? 0.6 + 0.4 * b.tone : 0.6;
  }
  if (form === 'branch') {
    const nr = alt ? clamp(Math.round(R / 0.11), 2, 5) : clamp(Math.round(R / 0.08), 2, 7);
    for (let q = 0; q < nr; q++) {
      const a = (q / nr) * TAU + rng.sym(0.4),
        x = Math.cos(a) * 0.03,
        z = Math.sin(a) * 0.03;
      const b = spawn(x, base.heightAt(x, z) - 0.03, z, Math.cos(a), 0.15, Math.sin(a), 0, -1, 0, 0);
      b.runner = true;
      b.vigor = 1.3;
    }
  }
  const domeK = stag ? (alt ? rng.range(0.65, 1.05) : rng.range(0.5, 1.1)) : alt ? 1.1 : 1;
  const trop = P.trop * (alt ? (bush ? hT : 0.5 + 0.5 * hT) : 1) * rng.range(0.7, 1.4) * (1 - 0.3 * open),
    theta = P.theta * rng.range(0.8, 1.2) * (1 + 0.15 * open);
  let EQ = 0,
    EH = 0;
  const lenMax = P.sweep ? env0.len * (arbor ? 1.5 : stand ? 1.6 : 1.5) : 1e9;
  const r0 = P.r0,
    hmax = s.hmax,
    wobK = hisp ? 0.3 : stag ? 0.35 : alt ? 0.3 : 0.2;
  const fol = stand ? 0.92 : 0.7,
    e0 = 1.04 + (K ? 0.04 : 0),
    e1 = K ? 1.1 : 1.06,
    ehK = P.stand ? 1.1 : 0.7,
    dk = domeK * 0.5,
    dc1 = P.stand ? 0.3 : 0.1;
  const wb = wobK + 1e-6,
    wLo = 1 - wb,
    wHi = 1 + wb;
  const inside = (x, y, z) => {
    const a = Math.atan2(z, x),
      r = Math.sqrt(x * x + z * z);
    s.probe(a, r, r0, PR);
    const lim = PR[0],
      g = PR[1];
    EH = (y - mix(g0, g, fol)) / H;
    EQ = r / Math.max(lim, 0.02);
    if (y - g0 > hmax) return false;
    const c = PR[2];
    if (stand) {
      if (y < g - 0.02) return false;
      if (EQ > mix(e0 + wb * 0.5, e1, c)) return false;
      const roof = 1 - mix(dk, dc1, c) * EQ * EQ * EQ;
      if (EH + wb * ehK < roof && EQ <= mix(e0 - wb * 0.5, e1, c)) return true;
      if (EH - wb * ehK >= roof) return false;
      const wob = 1 + wobK * noise(x * 3 + ph, y * 3, z * 3);
      if (EQ > mix(1.04 + (wob - 1) * 0.5 + (K ? 0.04 : 0), K ? 1.1 : 1.06, c)) return false;
      return EH - (wob - 1) * ehK < roof;
    }
    if (EH <= -0.3 || EQ > mix(wHi, 1, c)) return false;
    const shape = bush ? Math.sqrt(EQ * EQ + EH * EH) : Math.max(EQ * 0.95, EH / (1 - dk * EQ * EQ));
    if (shape >= wHi) return false;
    if (shape < wLo && EQ <= mix(wLo, 1, c)) return true;
    const wob = 1 + wobK * noise(x * 3 + ph, y * 3, z * 3);
    if (EQ > mix(wob, 1, c)) return false;
    return shape < wob && EH > -0.3;
  };
  const youngRun = space * 2.2;
  const sense = (x, y, z, b) => gridSense(x, y, z, inv, space, b.id, b.parent, b.sib, b.run < youngRun);
  const breakT = old > 0.1 && stag && rng.chance(0.7 * old + 0.1) ? Math.floor(nSteps * rng.range(0.4, 0.7)) : -1;
  const breakA = rng.range(0, TAU);
  const w = P.wander,
    f9 = (alt ? P.calm : stag ? 4 : 7) / k0,
    sweep = P.sweep,
    pstand = P.stand,
    avoid = P.avoid,
    out0 = P.out;
  const cu = s.cu * 0.5,
    cv = s.cv * 0.5,
    wq0 = pstand ? 0.8 : 0.65,
    wqT = pstand ? 0.18 : 0.3,
    wqO = 0.12,
    dyMin = pstand ? 0.1 : -0.1;
  let rmin = Infinity;
  for (let k = 0; k < s.rad.length; k++) rmin = Math.min(rmin, s.rad[k]);
  const calm = Math.max(0.02, rmin - 0.3 * (s.rmax - rmin) - 1e-6) * wq0;
  let gmax = -Infinity;
  for (let k = 0; k < s.gnd.length; k++) gmax = Math.max(gmax, s.gnd[k]);
  const gTop = gmax + 0.06 + 1e-6;
  const stopN = bush || hisp ? 9 : 6,
    stopD = space * (sweep ? 0.43 : stag ? 0.45 : 0.55);
  const live = [];
  let seen = 0;
  for (let t = 0; t < nSteps; t++) {
    let nt = 0;
    for (let q = 0; q < live.length; q++) {
      const b = live[q];
      if (b.alive) live[nt++] = b;
    }
    for (; seen < branches.length; seen++) if (branches[seen].alive) live[nt++] = branches[seen];
    live.length = nt;
    if (!nt) break;
    for (let q = 0; q < nt; q++) {
      const b = live[q];
      if (b.start > t) continue;
      const n = b.p.length,
        x = b.p[n - 3],
        y = b.p[n - 2],
        z = b.p[n - 1];
      let dx = b.dx,
        dy = b.dy,
        dz = b.dz;
      const ahead = b.runner ? 9 : sense(x + dx * step, y + dy * step, z + dz * step, b);
      const cx = PUSH[0],
        cy = PUSH[1],
        cz = PUSH[2];
      const cl = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const ox = x - cu,
        oz = z - cv,
        ol = Math.sqrt(ox * ox + oz * oz) + 0.04;
      if (b.runner) {
        const len = step * b.vigor,
          nx = x + dx * len,
          nz = z + dz * len;
        const a = Math.atan2(nz, nx),
          rr = Math.hypot(nx, nz);
        if (rr > s.r(a) * 0.8) {
          b.runner = false;
          b.dy = 0.6;
          b.vigor = 1;
          continue;
        }
        const ny = Math.max(base.heightAt(nx, nz), s.ground(nx, nz)) + P.r0 * thickK * 0.2;
        b.p.push(nx, ny, nz);
        b.run += len;
        b.next -= len;
        add(nx, ny, nz, b.id);
        const tw = noise(nx * 5 + ph, 0, nz * 5) * 0.25,
          c0 = Math.cos(tw),
          s0 = Math.sin(tw);
        b.dx = dx * c0 - dz * s0;
        b.dz = dx * s0 + dz * c0;
        const l2 = Math.hypot(b.dx, b.dz);
        b.dx /= l2;
        b.dz /= l2;
        b.dy = 0;
        if (b.next <= 0 && branches.length - nLat < maxB) {
          b.next = lbr * rng.range(1.2, 2.0);
          spawn(
            nx,
            ny,
            nz,
            dx * 0.7 + Lx + rng.sym(0.6),
            Ly,
            dz * 0.7 + Lz + rng.sym(0.6),
            t,
            b.id,
            b.p.length / 3 - 1,
            1,
          );
        }
        continue;
      }
      let tr = stag ? trop * b.trop * (b.life ? 0.5 : 1) : alt ? trop * b.trop : trop,
        out = out0;
      if (sweep) {
        const u = sat(b.run / (space * 5 * b.vigor + 1e-4));
        tr = trop * b.trop * mix(0.25, sweep, u * u * (3 - 2 * u)) * (b.life ? 0.7 : 1) * (step > 0.04 ? 1.2 : 1);
        out *= 1.6 - 1.8 * u;
        const rxz = Math.sqrt(x * x + z * z),
          wq = rxz < calm ? 0 : sstep(wq0, 1.05, rxz / Math.max(0.02, s.r(Math.atan2(z, x))));
        tr += wqT * wq;
        out -= wqO * wq;
      }
      if (pstand) {
        dx += b.bx * tr;
        dz += b.bz * tr;
      }
      const fx = x * f9,
        fy = y * f9,
        fz = z * f9;
      dx += Lx * tr + (ox / ol) * out + leanX + noise(fx + ph, fy, fz) * w;
      dy += Ly * tr + noise(fx, fy + ph, fz) * w * 0.6;
      dz += Lz * tr + (oz / ol) * out + leanZ + noise(fx, fy, fz + ph) * w;
      if (cl > 0) {
        dx += (cx / cl) * avoid;
        dy += (cy / cl) * avoid * 0.5;
        dz += (cz / cl) * avoid;
      }
      if (dy < dyMin) dy = dyMin;
      if (pstand && n > 6 && !(y + dy * step * 3 > gTop)) {
        const clr = y + dy * step * 3 - s.ground(x + dx * step * 3, z + dz * step * 3);
        if (clr < 0.06) dy += 0.3 * sat((0.06 - clr) / 0.08);
      }
      let l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx /= l;
      dy /= l;
      dz /= l;
      const len = step * b.vigor;
      let nx = x + dx * len,
        ny = y + dy * len,
        nz = z + dz * len;
      if (!inside(nx, ny, nz)) {
        if (n > 6 && EQ > 0.8 && EH < 0.8 && !b.turned) {
          b.turned = true;
          const keep = P.sweep ? 0.8 : 0.4,
            turn = P.sweep ? 0.4 : 1;
          dx = dx * keep + Lx * 0.6 * turn;
          dy = dy * keep + Ly * 0.8 * turn;
          dz = dz * keep + Lz * 0.6 * turn;
          l = Math.hypot(dx, dy, dz);
          b.dx = dx / l;
          b.dy = dy / l;
          b.dz = dz / l;
          continue;
        }
        if (n > 6 || t > nSteps * 0.5) {
          b.alive = false;
          continue;
        }
      }
      if (n > stopN && ahead < stopD) {
        b.alive = false;
        continue;
      }
      b.dx = dx;
      b.dy = dy;
      b.dz = dz;
      b.p.push(nx, ny, nz);
      b.run += len;
      b.next -= len;
      if (b.life && b.run > b.life) {
        b.alive = false;
        add(nx, ny, nz, b.id);
        continue;
      }
      add(nx, ny, nz, b.id);
      if (breakT === t && EH > 0.3 && Math.cos(Math.atan2(nz, nx) - breakA) > 0.4) {
        b.alive = false;
        b.end = 3;
        if (rng.chance(0.7) && n > 6) {
          const c = spawn(x, y, z, dx + rng.sym(0.8), dy + 0.4, dz + rng.sym(0.8), t, b.id, n / 3 - 1, b.gen + 1);
          c.vigor = 0.75;
        }
        continue;
      }
      if (
        b.next <= 0 &&
        b.gen < 9 &&
        GRID.n * step < lenMax &&
        (branches.length - nLat <
          (stag ? maxB * (hisp || P.stand ? 1 : 0.5 + 0.5 * Math.min(1, t / (nSteps * 0.5))) : maxB) ||
          (stag && nLat < maxB * 0.35 && !b.life))
      ) {
        const full =
          branches.length - nLat >= maxB * (hisp || P.stand ? 1 : 0.5 + 0.5 * Math.min(1, t / (nSteps * 0.5)));
        b.next = lbr * (P.stand ? rng.range(0.5, 1.6) : stag ? rng.range(0.6, 1.5) : rng.range(0.75, 1.25));
        let px = -dz,
          pz = dx;
        let pl = Math.hypot(px, pz);
        if (pl < 1e-3) {
          px = 1;
          pz = 0;
          pl = 1;
        }
        px /= pl;
        pz /= pl;
        const qx = dy * pz,
          qy = dz * px - dx * pz,
          qz = -dy * px;
        let best = -9,
          sx = 0,
          sy = 0,
          sz = 0;
        for (let c = 0; c < 3; c++) {
          const an = rng.range(0, TAU),
            ca = Math.cos(an),
            sa = Math.sin(an);
          const vx = px * ca + qx * sa,
            vy = qy * sa,
            vz = pz * ca + qz * sa;
          const sc = stag
            ? ((vx * ox + vz * oz) / ol) * 0.5 + vy * 0.6 + rng.next() * 1.4
            : ((vx * ox + vz * oz) / ol) * 0.7 + vy * 0.6 + rng.next() * 1.2;
          if (sc > best) {
            best = sc;
            sx = vx;
            sy = vy;
            sz = vz;
          }
        }
        const th = theta * (stag ? rng.range(0.65, 1.35) : rng.range(0.75, 1.25)),
          ct = Math.cos(th),
          st = Math.sin(th);
        const c = spawn(
          nx,
          ny,
          nz,
          dx * ct + sx * st,
          dy * ct + sy * st + 0.1,
          dz * ct + sz * st,
          t,
          b.id,
          b.p.length / 3 - 1,
          b.gen + 1,
        );
        const rc = P.fork * st;
        const rx = dx - sx * rc,
          ry = dy - sy * rc,
          rz = dz - sz * rc,
          rl = Math.hypot(rx, ry, rz);
        b.dx = rx / rl;
        b.dy = ry / rl;
        b.dz = rz / rl;
        c.sib = b.id;
        if (stag && (full || rng.chance(V ? V.lat : alt ? 0.36 : 0.4))) {
          c.life = lbr * (P.stand ? rng.range(1.0, 3.0) : alt ? rng.range(1.5, 2.8) : rng.range(0.6, 2.4));
          nLat++;
          b.dx = dx;
          b.dy = dy;
          b.dz = dz;
        }
      }
    }
  }
  let top = 0;
  for (const b of branches) {
    const n = b.p.length / 3;
    if (n < 2 || (n < 3 && b.gen > 0 && lod >= 2)) continue;
    const st = lod ? 3 : 2;
    let k = 0;
    for (; k < n - 1; k += st) if (b.p[k * 3 + 1] > top) top = b.p[k * 3 + 1];
    if (lod < 2 && n - 1 - (k - st) > 1 && b.p[n * 3 - 5] > top) top = b.p[n * 3 - 5];
    if (b.p[n * 3 - 2] > top) top = b.p[n * 3 - 2];
  }
  const deadA = rng.range(0, TAU),
    deadPatch = old > 0.2 && rng.chance(0.45);
  if (dry) return { H: Math.max(top, 0.05), deadA, deadPatch, len: GRID.n * step };
  if (P.sweep) {
    const goal = (env0.len * (arbor ? 1.3 : col ? 1.1 : full && lod >= 2 ? 1.45 : P.stand ? 1.25 : 1.15)) / step,
      nb0 = branches.length;
    for (let pass = 0; pass < 3 && GRID.n < goal; pass++)
      for (let q = 0; q < nb0 && GRID.n < goal; q++) {
        const b = branches[(q * 61 + pass * 3 + 5) % nb0];
        if (b.life || b.runner || branches.length > maxB * (full ? 2.2 : 1.5)) continue;
        const n = b.p.length / 3;
        const k = Math.max(2, (n * (0.38 + 0.15 * pass + 0.15 * b.tone)) | 0);
        if (k >= n - 2) continue;
        const o = k * 3,
          x = b.p[o],
          y = b.p[o + 1],
          z = b.p[o + 2],
          an = (Math.hypot(x, z) > 0.03 ? Math.atan2(z, x) : b.tone * 40) + hr.sym(1.1);
        const c = spawn(
          x,
          y,
          z,
          (b.p[o + 3] - x) * 0.8 + Math.cos(an) * step * (P.stand ? 1.1 : 0.7) + Lx * step * 0.5,
          (b.p[o + 4] - y) * 0.8 + Ly * step * 0.5,
          (b.p[o + 5] - z) * 0.8 + Math.sin(an) * step * (P.stand ? 1.1 : 0.7) + Lz * step * 0.5,
          0,
          b.id,
          k,
          b.gen + 1,
        );
        c.sib = b.id;
        const want = Math.max(3, Math.round((lbr * hr.range(1.5, 3.2)) / step));
        for (let i = 0; i < want; i++) {
          const m = c.p.length,
            sw = P.stand ? 0.13 : 0.22;
          let dx = c.dx + Lx * sw,
            dy = c.dy + Ly * sw,
            dz = c.dz + Lz * sw;
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l;
          dy /= l;
          dz /= l;
          const nx = c.p[m - 3] + dx * step,
            ny = c.p[m - 2] + dy * step,
            nz = c.p[m - 1] + dz * step;
          c.run = i * step;
          if (!inside(nx, ny, nz) || (i > 0 && sense(nx, ny, nz, c) < space * 0.7)) break;
          c.dx = dx;
          c.dy = dy;
          c.dz = dz;
          c.p.push(nx, ny, nz);
        }
        if (c.p.length < (lod < 2 ? 12 : 9)) c.p.length = 3;
        else for (let i = 3; i < c.p.length; i += 3) add(c.p[i], c.p[i + 1], c.p[i + 2], c.id);
        c.life = 1;
        c.alive = false;
      }
  }
  for (let q = branches.length - 1; q > 0; q--) {
    const b = branches[q];
    if (b.parent >= 0 && b.p.length > 3) branches[b.parent].kids += b.kids;
  }
  const fine = alt,
    tree = stag && !hisp;
  if (fine) {
    if (P.sweep) gather(branches, clamp(R * (col ? 0.5 : P.stand ? 0.2 : 0.4), 0.06, P.stand ? 0.13 : 0.22), H * 0.4);
    curve(branches, P.sweep ? (P.stand ? 0.05 : 0.07) : 0.06, P.sweep ? (P.stand ? 3 : 4) : 2);
    carry(branches);
    if (K && stag) trim(branches, s, new Rng(s.seed + 911), step, k0, arbor);
  }
  const dc = space * 1.5,
    bare = M.bare;
  if (!bare) densReset(dc);
  for (let m = 1; m <= 3; m++) {
    DO[m * 3] = Lx * dc * m * 0.8;
    DO[m * 3 + 1] = Ly * dc * m * 0.8;
    DO[m * 3 + 2] = Lz * dc * m * 0.8;
  }
  const dK = step / space;
  const dens = (x, y, z) => {
    let c = 0;
    const x3 = x * 0.3,
      z3 = z * 0.3;
    for (let m = 3; m < 12; m += 3) {
      const X = x + DO[m],
        Y = y + DO[m + 1],
        Z = z + DO[m + 2];
      c += densAt(X, Y, Z, dc);
      c += 0.5 * densAt(X + x3, Y, Z + z3, dc);
    }
    return c * dK;
  };
  const sides =
    [6, 5, 4, 3][lod] +
    (mid && !hisp ? 1 : 0) +
    (fine && lod < 2 && !hisp && !bush ? 1 : 0) +
    (stag && lod === 3 && (s.dist < 22 || full) ? 1 : 0) +
    (col ? [2, 1, 1, 1][lod] : 0);
  const stride = [2, 3, 3, 3][lod];
  M.canopy = bush ? (fine ? 0.5 : 0.55) : [0.35, 0.45, 0.5, 0.5][lod];
  if (stag) M.uvs = (uv0 / thickK ** 0.3) * (P.stand ? 0.85 : 1);
  const gauge = [0.97, 1.03, 1.08][habit] * hr.range(0.97, 1.03) * (V ? V.gauge : 1),
    taperTo = hr.range(0.6, 0.68) + 0.04 * lod - (P.stand ? 0.14 : 0) + (V ? V.tip : 0),
    reach = hr.range(0.14, 0.19) * (P.stand ? 1.15 : 1);
  const squash =
    arbor || !alt || top <= g0 + 0.02 || cap <= g0 + 0.02
      ? 1
      : clamp((cap - g0) / (top - g0), P.stand ? 0.85 : 0.75, bush || P.stand ? 1.1 : 1.25);
  const loadE = tree ? 0.31 : hisp ? 0.28 : 0.27,
    capK = (tree ? [1.75, 1.9, 2, 1.9][lod] : hisp ? 1.7 : 1.65) - 0.2 * (1 - sstep(0.15, 0.3, R));
  const DP = env0 || { deadA, deadPatch };
  const fr = new Rng(s.seed + 517);
  const soft =
    (arbor ? 0.03 : bush ? 0.025 * (1 + 0.25 * lod) : 0.022 * [1, 1.08, 1.2, 1.4][lod]) * ((V && V.soft) || 1);
  const occ = (hisp ? 0.08 : stag ? 0.07 : 0.1) * (fine ? (bush ? 0.88 : stag && lod < 2 ? 0.65 : AO_SCALE) : 1);
  const aoLo = fine ? (bush ? 0.5 : 0.52) : 0.48,
    aoHi = fine && !bush ? 1.14 : 1.1,
    aoMin = (stag ? 0.34 : 0.32) + 0.03 * lod + (fine && !bush ? 0.02 : 0);
  const tipL = hisp ? 0.045 : stag ? 0.065 : 0.035,
    tipK = col
      ? 0.55
      : bush
        ? fine
          ? 0.62
          : 0.6
        : (lod ? 0.8 : 0.75) - 0.08 * lod - (fine && lod < 2 ? 0.02 : 0) + (P.stand ? 0.08 - 0.03 * lod : 0);
  let lastL = NaN,
    lastP = 0;
  const attr = (q, A) => {
    A[0] = At[q * 4];
    A[1] = At[q * 4 + 1];
    A[2] = At[q * 4 + 2];
    A[3] = At[q * 4 + 3];
  };
  for (const b of branches) {
    const n = b.p.length / 3;
    if (n < 2) continue;
    if (n < 3 && b.gen > 0 && lod >= 2 && !mid) continue;
    let ni = 1,
      last = 0;
    const main = b.kids > 2;
    const st = !fine
      ? stride
      : lod < 2
        ? main && !hisp && (lod === 0 || s.dist < 7)
          ? 1
          : lod === 0
            ? stag
              ? 2
              : 1
            : 2
        : (main && n > 9 && tree && lod === 2) || (mid && n > 6 && (main || tree))
          ? 2
          : 3;
    for (let k = st; k < n - 1; k += fine && lod === 0 && n - k < 5 ? 1 : st) {
      if (ni < 300) idx[ni] = k;
      ni++;
      last = k;
    }
    if (lod < 2 && n - 1 - last > 1) {
      if (ni < 300) idx[ni] = n - 2;
      ni++;
    }
    if (ni < 300) idx[ni] = n - 1;
    ni++;
    const ex = b.p[n * 3 - 3],
      ez = b.p[n * 3 - 1],
      gb = stand ? s.ground(ex, ez) : 0;
    const isDead = DP.deadPatch && b.gen > 0 && Math.cos(Math.atan2(ez, ex) - DP.deadA) > 0.7;
    const m = Math.min(ni, 290);
    const rb0 = fine ? 0 : Math.min(P.rmax, P.r0 * (1 + (stag ? 0.25 : 0.18) * Math.log2(b.kids)));
    const rk0 = stag ? (b.life ? 0.85 : 1) * (0.82 + 0.36 * b.tone) : col ? 0.8 + 0.4 * b.tone : 1;
    const rk =
      (b.life ? 0.9 : 1) *
      (P.stand ? 0.8 + 0.42 * b.tone : 0.85 + 0.3 * b.tone) *
      gauge *
      P.r0 *
      thickK *
      (lod >= 2 ? 1.06 : 1);
    const tone = fine && b.parent >= 0 ? mix(branches[b.parent].tone, b.tone, 0.5) : b.tone;
    if (fine) b.tone = tone;
    const bp = b.p,
      gref = stand ? mix(g0, gb, 0.9) : g0,
      capB = capK * (b.crowd ? 1.08 : 1),
      vig = fine ? b.vigor : 1;
    for (let q = 0; q < m; q++) {
      const k = idx[q],
        x = bp[k * 3],
        y = bp[k * 3 + 1],
        z = bp[k * 3 + 2];
      Pp[q * 3] = x;
      Pp[q * 3 + 1] = y > g0 ? g0 + (y - g0) * squash : y;
      Pp[q * 3 + 2] = z;
      const fromTip = ((n - 1 - k) * step * vig) / k0,
        hh = sat((y - gref) / H);
      let r;
      if (fine) {
        const dist = (b.far[k] * step) / k0;
        const L = b.load[k] + (b.crowd ? b.crowd * (1 - sstep(0.05, 0.4, hh)) : 0);
        if (L !== lastL) {
          lastL = L;
          lastP = Math.pow(L, loadE);
        }
        r = rk * Math.min(capB, Math.max(lastP, 1 + Math.min(0.25, dist * 0.6)));
        if (r > soft) r = soft + (r - soft) * (bush ? 0.4 : 0.45);
        r *=
          b.end === 3
            ? mix(0.9, 1, sat(fromTip / 0.1))
            : stag
              ? mix(taperTo - 0.04, 1, fromTip >= reach ? 1 : Math.pow(sat(fromTip / reach), 0.8))
              : col
                ? mix(0.72, 1.08, sstep(0, 0.16, fromTip))
                : mix(taperTo + 0.14, 1, fromTip >= reach ? 1 : Math.pow(sat(fromTip / reach), 0.8));
        r *= 1 + (b.gen === 0 ? 0.3 : 0.12) * (1 - sstep(0, b.gen === 0 ? 0.1 : 0.04, (k * step) / k0));
      } else {
        r = mix(rb0, P.r0, stag ? Math.sqrt(k / n) : k / n) * thickK * rk0;
        if (stag && r > 0.022) r = 0.022 + (r - 0.022) * 0.4;
        if (b.end !== 3)
          r *= stag
            ? mix(lod >= 2 ? 0.75 : 0.62, 1, sstep(0, 0.1, fromTip))
            : col
              ? mix(0.65, 1.1, sstep(0, 0.15, fromTip))
              : mix(0.9, 1.05, sstep(0.08, 0.0, fromTip));
        if (b.gen === 0 && k === 0 && !stag) r *= 1.3;
      }
      Rr[q] = r;
      At[q * 4] = clamp(Math.exp(-dens(x, y, z) * occ) * mix(aoLo, aoHi, sstep(0, 0.9, hh)), aoMin, 1);
      At[q * 4 + 1] = b.end === 3 || isDead ? 0 : (1 - sstep(0.005, tipL, fromTip)) * tipK;
      At[q * 4 + 2] = isDead
        ? 1
        : stag
          ? (1 - sstep(0.0, fine ? 0.12 : 0.16, hh)) * (0.4 + 0.35 * old)
          : (1 - sstep(0.0, 0.25, hh)) * old * 0.7;
      At[q * 4 + 3] = tone;
    }
    const wob = lod < 2 || mid ? (P.stand ? 0.1 : 0.06) : 0;
    if (b.end === 3) {
      limb(M, s, Pp, Rr, m, sides, attr, lod < 2 ? 0.1 : stag ? 0.8 : 0.45, b.tone * 6, 0, wob, P.flat);
      continue;
    }
    const dome =
      mid && fine && main && !hisp
        ? 1
        : !fine || lod >= 2
          ? 0
          : lod === 0
            ? stag && b.life
              ? 1
              : 2
            : stag && !main
              ? 0
              : 1;
    limb(
      M,
      s,
      Pp,
      Rr,
      m,
      sides,
      attr,
      dome ? (stag ? 1.3 : 1.05) : stag ? (lod < 2 ? 1.2 : 0.8) : bush ? 0.45 : 0.8,
      b.tone * 6,
      dome,
      wob,
      P.flat,
    );
    if (K && !isDead && lod < 3 && m >= 3) {
      let bare = 0,
        q = m - 1;
      while (q > 0 && b.load[idx[q]] <= 1.01) {
        bare += Math.hypot(Pp[q * 3] - Pp[q * 3 - 3], Pp[q * 3 + 1] - Pp[q * 3 - 2], Pp[q * 3 + 2] - Pp[q * 3 - 1]);
        q--;
      }
      const unit = (bush ? 0.09 : 0.1) * Math.max(1, k0 * 0.8);
      if (bare > unit * (lod === 2 && !mid ? 1.5 : lod ? 1.25 : 1.3)) {
        const nf = Math.min(lod ? 1 + (lod === 1 || mid ? 1 : 0) : 2, Math.floor(bare / unit)),
          roll0 = fr.range(0, TAU);
        for (let f = 0; f < nf; f++) {
          const j = clamp(Math.round(mix(q, m - 1, 0.35 + (0.4 * (f + fr.next() * 0.6)) / nf)), 1, m - 2);
          const tx = Pp[j * 3 + 3] - Pp[j * 3 - 3],
            ty = Pp[j * 3 + 4] - Pp[j * 3 - 2],
            tz = Pp[j * 3 + 5] - Pp[j * 3 - 1],
            tl = Math.hypot(tx, ty, tz) || 1;
          side(
            M,
            s,
            Pp[j * 3],
            Pp[j * 3 + 1],
            Pp[j * 3 + 2],
            tx / tl,
            ty / tl,
            tz / tl,
            roll0 + f * 2.6 + fr.sym(0.5),
            Rr[j] + unit * fr.range(0.35, 0.6),
            Rr[j] * 0.78,
            At[j * 4],
            At[(m - 1) * 4 + 1] * 0.85,
            tone,
            bush ? 0.6 : 1.0,
          );
        }
      }
    }
  }
  M.canopy = 0;
  M.uvs = uv0;
  return { H: Math.max(top, 0.05) };
}

function trim(branches, s, rng, step, k0, arbor) {
  const tips = [];
  for (const b of branches) {
    const n = b.p.length / 3;
    if (n >= 3) tips.push(b.p[n * 3 - 2] - s.ground(b.p[n * 3 - 3], b.p[n * 3 - 1]));
  }
  if (tips.length < 4) return;
  tips.sort((a, b) => a - b);
  const ceil = tips[Math.floor(tips.length * (arbor ? 0.9 : 0.85))] * 1.05 + 0.03;
  const bareMax = Math.max(5, Math.round(((arbor ? 0.24 : 0.2) * Math.max(1, k0 * 0.7)) / step));
  for (const b of branches) {
    const n = b.p.length / 3,
      p = b.p;
    if (n < 5 || b.runner || b.end === 3) continue;
    let f = n - 1;
    while (f > 0 && b.load[f - 1] <= 1.01) f--;
    let e = Math.min(n - 1, f + Math.round(bareMax * rng.range(0.8, 1.25)));
    const lim = ceil * rng.range(0.95, 1.08),
      gd = s.ground(p[n * 3 - 3], p[n * 3 - 1]);
    while (e > f + 3 && p[e * 3 + 1] - gd > lim) e--;
    if (e >= n - 1) continue;
    p.length = (e + 1) * 3;
    b.load = b.load.slice(0, e + 1);
    b.far = b.far.slice(0, e + 1);
    for (let k = e; k >= f; k--) b.far[k] = e - k + 1;
  }
}

const SQ = new Float32Array(6),
  SR = new Float32Array(2);
function side(M, s, x, y, z, tx, ty, tz, roll, len, r, ao, tip, tone, cone) {
  let bx = tz,
    bz = -tx,
    l = Math.hypot(bx, bz);
  if (l < 0.1) {
    bx = 1;
    bz = 0;
    l = 1;
  }
  bx /= l;
  bz /= l;
  const cx = ty * bz,
    cy = tz * bx - tx * bz,
    cz = -ty * bx,
    ca = Math.cos(roll),
    sa = Math.sin(roll);
  let dx = bx * ca + cx * sa + tx * 0.8,
    dy = cy * sa + ty * 0.8 + 0.25,
    dz = bz * ca + cz * sa + tz * 0.8;
  l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  SQ[0] = x;
  SQ[1] = y;
  SQ[2] = z;
  SQ[3] = x + dx * len;
  SQ[4] = y + dy * len;
  SQ[5] = z + dz * len;
  SR[0] = r * 1.15;
  SR[1] = r * 0.72;
  limb(
    M,
    s,
    SQ,
    SR,
    2,
    3,
    (k, A) => {
      A[0] = k ? Math.min(1, ao + 0.12) : ao * 0.92;
      A[1] = k ? tip : 0;
      A[2] = 0;
      A[3] = tone;
    },
    cone,
    roll,
  );
}
