import { makeRng, clamp, smooth, MAT } from '../../core/geo.js';
import { bh } from '../../core/boards.js';
import { facadePlan, SHEETS } from './plan.js';
import { EXPAND, COMPOSE } from './compose.js';
import { CAL } from './calib.js';
import { RESID } from './resid.js';
import { shader } from './shader.js';
import { wxOf, houseWx, fitRelief } from './weather.js';

export const knobs = [1, 1, 1, 0];

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function predict(key, col, f) {
  const W = CAL[key],
    n = f.length,
    l = lum(col),
    b = CAL[key + 'b'] || [1, 1, 1];
  return [0, 1, 2].map((ch) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += f[i] * (W[ch][i] * col[ch] + W[ch][n + i] * l + W[ch][2 * n + i] * 0.05);
    return Math.max(s * b[ch], 0.004);
  });
}
const fw = (age, o, ex, m) => {
  const a = age - 0.6,
    e = ex - 0.55;
  return [1, a, o, e, m, a * e, o * e, o * m, a * a];
};

function oldMeans(P, facing) {
  const eave = P.eave ?? 0.35,
    L = 0.25 + eave * 2.2,
    wx = P.weather || 0;
  const he = P.hEave || P.h,
    topY = Math.min(P.h, he + (P.h - he) * 0.4);
  let e = 0,
    d = 0,
    n = 0;
  for (let i = 0; i < 12; i++) {
    const x = (P.w * (i + 0.5)) / 12,
      f = P.footAt ? P.footAt(x) : 0,
      t = P.top ? P.top(x) : P.h;
    for (let j = 0; j < 12; j++) {
      const y = f + ((topY - f) * (j + 0.5)) / 12,
        up = y - f;
      e += smooth(0, L, t - y) * (0.35 + 0.65 * facing);
      let dm = 0;
      for (const c of [0.2, 0.5, 0.8]) {
        let q = (1 - smooth(0, 0.35 + 0.5 * c + 0.125, up)) * 0.9;
        if (wx)
          q = Math.max(q * 0.8, (1 - smooth(0, (0.5 + 1.1 * c + 0.35) * (0.6 + 0.6 * wx), up)) * (0.55 + 0.45 * wx));
        dm += q / 3;
      }
      d += dm;
      n++;
    }
  }
  return [e / n, d / n];
}

export async function load(env) {
  const dev = env.dev,
    opt = env.options || {},
    wx = wxOf(opt);
  const names = [];
  for (let s = 0; s < SHEETS; s++) for (const c of 'tefhk') names.push(`b${s}_${c}`);
  names.push('b0_c', 'm_r', 'm_g', 'm_b', 'm_a', 'd_t', 'd_h', 'd_r');
  const imgsP = Promise.all(names.map((n) => env.image(`data/${n}.webp`)));
  const pipesP = Promise.all([env.compute(EXPAND), env.compute(COMPOSE)]);
  const fac = new Map();
  for (const P of env.panels) {
    if (!P.wall || P.kind !== 1 || !P.misc || !(P.misc[0] > 0) || !P.obj.info.house) continue;
    let F = fac.get(P.key);
    if (!F) fac.set(P.key, (F = { P, ids: [], i: fac.size }));
    F.ids.push(P.id);
  }
  const list = [...fac.values()];
  let area = 0;
  for (const F of list) area += F.P.w * F.P.h;
  const AS = 2048,
    PAD = 8;
  let ppm = Math.min(56, Math.sqrt((AS * AS * 2 * 0.72) / Math.max(area, 1)));
  let layers = 1;
  for (let tries = 0; tries < 8; tries++) {
    const px = ppm * 1.25,
      py = ppm * 0.8;
    for (const F of list) {
      F.px = Math.min(px, (AS - 2 * PAD) / F.P.w);
      F.py = Math.min(py, (AS - 2 * PAD) / F.P.h);
      F.aw = Math.ceil(F.P.w * F.px) + 2 * PAD;
      F.ah = Math.ceil(F.P.h * F.py) + 2 * PAD;
    }
    let x = 0,
      y = 0,
      row = 0;
    layers = 1;
    for (const F of [...list].sort((a, b) => b.ah - a.ah)) {
      if (x + F.aw > AS) {
        x = 0;
        y += row;
        row = 0;
      }
      if (y + F.ah > AS) {
        x = 0;
        y = 0;
        row = 0;
        layers++;
      }
      F.ax = x;
      F.ay = y;
      F.al = layers - 1;
      x += F.aw;
      row = Math.max(row, F.ah);
    }
    if (layers <= 3) break;
    ppm *= 0.85;
  }
  const C = new Array(Math.max(list.length, 1) * 40).fill(0);
  const T = [0, 0, 0, 0];
  for (const k of ['o1', 'o2', 'o3']) for (const w of CAL[k]) T.push(...w);
  const tiles = [],
    HS = new Map();
  const GN = 36,
    gBase = list.length * 4,
    oBase = gBase + list.length * GN * 8;
  const sun = env.sun || [0.4, 0.7, 0.5],
    sl = Math.hypot(sun[0], sun[2]) || 1;
  for (const F of list) {
    const P = F.P,
      b = P.obj,
      house = b.spec && b.spec.plan;
    const L = (F.L = facadePlan(P, house, wx)),
      W = L.W || null;
    const facing = P.facing ?? clamp(0.5 + (0.8 * (P.N[0] * sun[0] + P.N[2] * sun[2])) / sl);
    const mat = typeof P.mat === 'number' ? P.mat : (MAT[P.mat] ?? 1);
    const kind = mat === 1 ? 1 : mat === 2 ? 2 : 3;
    const old = clamp(b.info.weather || 0, 0, 1.3),
      age = clamp(P.age ?? 0.5);
    const [ex, dm] = oldMeans(P, facing);
    const gain = kind === 1 ? b.info.wallGain || [1, 1, 1] : [1, 1, 1];
    let g0 = (P.misc[3] || 1) * (L.sty === 2 ? 0.97 : 0.975);
    const was = P.wx && P.wx.was;
    if (was && L.sty === 2) g0 *= (1 - (0.75 * was.bw) / L.pitch) / (1 - (0.75 * L.bw) / L.pitch);
    else if (was && was.dep > L.dep) g0 *= 1 - ((0.9 * (was.dep - L.dep)) / L.pitch) * (0.4 + 0.8 * facing);
    let tgt =
      kind === 3
        ? predict(
            'o3',
            P.paint,
            [age - 0.6, old, 0, (age - 0.6) ** 2, (age - 0.6) * old, 0, 0].reduce((a, v) => (a.push(v), a), [1]),
          )
        : predict(kind === 1 ? 'w1' : 'w2', P.paint, fw(age, old, ex, dm));
    const rs =
      kind === 1 &&
      RESID[
        `${b.name}:${L.seed}:${P.w.toFixed(2)}:${P.h.toFixed(2)}:${P.paint[0].toFixed(3)}:${P.paint[1].toFixed(3)}`
      ];
    if (rs) tgt = tgt.map((v, i) => v * rs[i]);
    tgt = tgt.map((v, i) => v * g0 * gain[i]);
    const red = P.paint[0] / Math.max(P.paint[1], 1e-3);
    F.cls = house && house.wk === 'brown' ? 1 : clamp((4 - red) / 2);
    if (kind === 1) tgt = tgt.map((v, i) => v * (1 - F.cls * [0.09, 0.13, 0.14][i]));
    F.tgt = tgt;
    F.gain = gain;
    F.kind = kind;
    const jb = C.length / 4;
    for (let k = 0; k <= L.nb; k++) {
      const h = (c) => bh(k, c, L.seed),
        inner = k > 0 && k < L.nb;
      C.push(
        inner ? (h(0) - 0.5) * 0.2 : 0,
        inner ? (h(1) - 0.5) * 0.03 : 0,
        h(2),
        inner ? 0.022 : 0,
        L.bw * 0.5,
        (h(3) - 0.5) * 0.24,
        (h(4) - 0.5) * 0.06,
        0,
      );
    }
    const bb = C.length / 4;
    for (const m of L.members) {
      const q = W ? W.base[m.i] : m,
        lo = q.low || q;
      C.push(
        m.foot,
        m.top,
        q.splice,
        m.r,
        q.val,
        q.fade,
        q.wear,
        q.damp,
        lo.val,
        lo.fade,
        lo.wear,
        lo.damp,
        q.fresh,
        lo.fresh,
        0,
        0,
      );
    }
    const R = makeRng(L.seed + 991),
      ob = C.length / 4;
    let no = 0;
    for (const o of P.ops || []) {
      const win = o.kind === 'window' || o.kind === 'vent';
      const cw = o.casing ?? (o.trim ? (o.trim.w ?? 0.1) : P.trim ? P.trim.w : 0.08);
      C.push(o.x0, o.y0, o.x1, o.y1, win ? 0 : 1, cw, R(), 1);
      no++;
    }
    const gable = P.h - (P.hEave || P.h) > 0.5;
    const nl = Math.floor(R() * 1.5 + (P.w / 3.5) * L.sev * (gable ? 0.4 : 1));
    for (let i = 0; i < nl; i++) {
      const x = R() * P.w;
      C.push(
        x,
        L.top(x) + 0.05,
        R.range(0.05, 0.18),
        R.range(0.6, 2.2),
        2,
        0,
        R(),
        R.range(0.3, 0.7) * (0.5 + 0.6 * L.sev) * (gable ? 0.6 : 1),
      );
      no++;
    }
    for (const m of P.marks || []) {
      C.push(m.x, m.y ?? L.top(m.x), m.r || 0.1, m.len || 1.2, 2, 0, R(), m.k || 0.7);
      no++;
    }
    let eb = 0;
    if (W) {
      const dt = (a) => a[0] * sun[0] + a[1] * sun[1] + a[2] * sun[2];
      F.fit = fitRelief(W, dt(P.U), dt(P.V), dt(P.N));
      eb = C.length / 4;
      W.M.forEach((e, i) =>
        C.push(
          e.val,
          e.fade,
          e.wear,
          e.tide,
          e.zone,
          e.reach,
          e.grey,
          e.shel,
          e.tint,
          e.lowtint,
          e.lowval,
          e.wet,
          e.runY,
          e.runL,
          e.runA,
          L.members[i].splice,
          e.lowfade || 0,
          e.lap,
          e.hue * F.fit.hueK,
          0,
        ),
      );
    }
    let gap = 0.4;
    if (env.layout && env.layout.height) {
      gap = 0;
      for (let i = 0; i < 5; i++) {
        const x = (P.w * (i + 0.5)) / 5;
        const wx = P.o[0] + P.U[0] * x + P.N[0] * 0.3,
          wz = P.o[2] + P.U[2] * x + P.N[2] * 0.3;
        gap += Math.max(0, P.o[1] + L.footAt(x) - Math.max(env.layout.height(wx, wz), 0)) / 5;
      }
    }
    const sev = L.sev * (opt.sev ?? 1);
    let wk = (0.006 + 0.1 * Math.pow(sev, 2.2)) * (0.6 + 0.7 * facing) * (L.humble ? 1.15 : 0.55);
    wk = wk * (1 + 1.2 * F.cls) + 0.14 * F.cls * (0.5 + facing);
    if (kind === 3) wk = 0.3;
    wk *= (opt.wear ?? 1) * ((P.wx && P.wx.wear) ?? 1);
    C.splice(
      F.i * 40,
      40,
      F.ax,
      F.ay,
      F.aw,
      F.ah,
      P.w,
      P.h,
      F.px,
      F.py,
      L.pitch,
      L.bw,
      L.amt,
      L.sty,
      jb,
      bb,
      L.nb,
      L.seed,
      ob,
      no,
      sev,
      facing,
      P.eave ?? 0.35,
      L.humble,
      F.cls,
      kind,
      ...tgt,
      0,
      gap,
      (P.wx && P.wx.joint) || 0,
      Math.min(P.h, (P.hEave || P.h) + (P.h - (P.hEave || P.h)) * 0.4),
      wk,
      F.al,
      W ? W.k : 0,
      eb,
      gBase,
      0,
      gable ? 1 : 0,
      W ? W.con : 1,
      oBase,
    );
    for (let y = 0; y < F.ah; y += 8) for (let x = 0; x < F.aw; x += 8) tiles.push(x, y, F.i, 1);
    F.sev = sev;
    F.facing = facing;
    F.W = W;
    const fl = P.o[1] + L.footAt(P.w / 2),
      rd = P.o[1] + P.h;
    if (!HS.has(b)) HS.set(b, { sev: L.sev, floor: fl, ridge: rd });
    else {
      const q = HS.get(b);
      q.floor = Math.min(q.floor, fl);
      q.ridge = Math.max(q.ridge, rd);
    }
  }
  const [imgs, [pE, pC]] = await Promise.all([imgsP, pipesP]);
  const src = env.array({ width: 1024, data: imgs, mips: false });
  const A = env.array({ width: 1024, layers: SHEETS, storage: true });
  const B = env.array({ width: 1024, layers: SHEETS * 2, storage: true });
  const E = env.array({ width: 1024, layers: 2, storage: true });
  const m0 = (t) => t.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 });
  env.dispatch(pE, [src.createView(), m0(A), m0(B), m0(E)], 128, 128, SHEETS + 2);
  env.mips(A);
  env.mips(B);
  env.mips(E);
  const Ct = env.array({ width: AS, layers, storage: true, mips: 5 });
  let acc = new Uint32Array(4);
  if (list.length) {
    const nt = tiles.length / 4,
      rows = Math.ceil(nt / 4096),
      ta = new Uint32Array(rows * 4096 * 4);
    ta.set(tiles);
    const cb = env.buffer(new Float32Array(C)),
      tb = env.buffer(ta);
    const ab = env.buffer(new Uint32Array(oBase + list.length * 4), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const smp = dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    env.dispatch(pC, [cb, tb, E.createView({ dimension: '2d' }), smp, m0(Ct), ab], 4096, rows, 1);
    env.mips(Ct);
    acc = new Uint32Array(await env.readBuf(ab, ab.size));
    cb.destroy();
    tb.destroy();
    ab.destroy();
  }
  dev.queue.onSubmittedWorkDone().then(() => {
    src.destroy();
  });
  for (const i of imgs) i.close && i.close();
  const enc = (lib, flip) => lib + (flip < 0 ? 32 : 0);
  for (const F of list) {
    const L = F.L,
      n = acc[F.i * 4 + 3];
    const mean = [0, 1, 2].map((c) => (n ? acc[F.i * 4 + c] / 256 / n : 1));
    const norm = mean.map((v) => clamp(1 / Math.max(v, 0.2), 0.5, 2.2));
    F.mean = mean;
    const at = T.length / 4;
    T.push(...F.tgt, F.sev, ...norm, F.cls, ...F.gain, F.kind, at + 4, L.nb, L.n, F.facing);
    for (const m of L.members) {
      const lo = m.low || m;
      T.push(
        enc(m.lib, m.flip),
        m.off,
        m.foot,
        m.splice,
        enc(lo.lib, lo.flip),
        lo.off,
        m.top,
        m.r,
        m.tilt,
        m.cup,
        m.bow,
        m.ph + (m.fresh > 0 ? 8 : 0),
      );
    }
    const W = F.W;
    if (W) {
      const P = F.P,
        fit = F.fit;
      let ps = 0;
      for (const p of fit.proud) ps += Math.abs(p) / L.nb;
      const ops = (P.ops || []).slice(0, 8);
      const gb = at + 4 + L.n * 3 + 2 + L.n * 3 + ops.length;
      T.push(W.k, W.rel, ps, W.con, ops.length, gb, fit.tiltK, fit.rake);
      W.M.forEach((e, i) =>
        T.push(
          fit.proud[i],
          e.tilt,
          e.joint,
          e.tint,
          e.lowfix ? e.lowtint : e.tint,
          e.twist,
          e.zone,
          e.reach,
          e.lap * fit.lapK * Math.min(1, W.k * 1.2),
          e.hue * fit.hueK,
          0,
          0,
        ),
      );
      for (const o of ops) T.push(o.x0, o.y0, o.x1, o.y1);
      const on = [0, 1, 2].map((c) => clamp(1 / Math.max(n ? acc[oBase + F.i * 4 + c] / 256 / n : 1, 0.2), 0.5, 2.2));
      const cells = [];
      for (let i = 0; i < GN; i++) {
        const g = gBase + (F.i * GN + i) * 8,
          cn = acc[g + 3];
        cells.push(
          cn > 8
            ? {
                o: [0, 1, 2].map((c) => (acc[g + c] / 256 / cn) * on[c]),
                n: [0, 1, 2].map((c) => (acc[g + 4 + c] / 256 / cn) * norm[c]),
              }
            : null,
        );
      }
      for (let i = 0; i < GN; i++) {
        let q = cells[i];
        for (let r = 1; !q && r < 6; r++)
          for (let j = 0; j < GN && !q; j++)
            if (cells[j] && Math.abs((j % 6) - (i % 6)) + Math.abs(((j / 6) | 0) - ((i / 6) | 0)) <= r) q = cells[j];
        q = q || { o: [1, 1, 1], n: [1, 1, 1] };
        T.push(...q.n, 0, ...q.o.map((v, c) => clamp(v / Math.max(q.n[c], 0.05), 0.5, 2)), 0);
      }
    }
    for (const id of F.ids)
      env.setPanel(id, [
        (F.ax + PAD) / AS,
        (F.ay + PAD) / AS,
        F.px / AS,
        F.py / AS,
        at,
        F.al,
        W ? at + 4 + L.n * 3 : 0,
        0,
      ]);
  }
  for (const b of env.objs) {
    if (!b.info.house) continue;
    const h = b.spec && b.spec.plan;
    const q = HS.get(b);
    let tk = 0,
      dk = 0,
      fl = 0,
      rd = 0;
    if (wx > 0 && h) {
      const S = houseWx(h, q ? q.sev : 0.5);
      tk = S.trim * wx;
      dk = S.k * wx;
      fl = q ? q.floor : (b.y ?? 0);
      rd = q ? q.ridge : fl + 5;
    }
    env.setObj(b.index, [
      h && h.kind !== 'cottage' ? 1 : 0,
      b.bb ? b.bb.lo[1] : 0,
      tk,
      1,
      dk,
      fl,
      (((h && h.seed) || b.index) * 0.618) % 1,
      rd,
    ]);
  }
  if (opt.log)
    console.log(
      'walls',
      JSON.stringify({
        n: list.length,
        ppm,
        layers,
        s: list.slice(0, 12).map((F) => [F.P.obj.name, F.sev.toFixed(2), F.mean.map((v) => +v.toFixed(2))]),
      }),
    );
  return { a: A, b: B, c: Ct, e: E, data: new Float32Array(T) };
}

export const wgsl = () => shader();
