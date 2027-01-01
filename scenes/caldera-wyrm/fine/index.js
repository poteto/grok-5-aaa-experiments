import { createPages, SURF, SID, LEVELS } from './pages.js';
import { prepHide } from './hide-prep.js';
import { HIDE_GEN } from './hide-gen.js';
import * as H from './hooks.js';
import { attachWing } from './wing.js';
import { attachRock } from './rock.js';
import { qualityAt, wideAt, COST, PLAN, FREE } from './quality.js';
import { guardDraw } from './guard.js';

const TUNE = {
  hide: 1,
  hidePost: 0.7,
  wing: 1,
  fold: 1,
  rock: 1,
  rockPost: 1,
  grit: 1,
  rebuild: 1,
  hideTone: 1,
  hideGain: 0.99,
  wingGain: 0.98,
  rockGain: 0.97,
  land: 0.85,
  landGain: 0.985,
  landSun: 1,
  landPost: 1,
  landRock: 1,
  far: 1.25,
  farWing: 1,
  farRock: 1,
  haze: 1.8,
  r0: 1,
  r1: 1,
  r2: 1,
  r3: 1,
  l0: 1,
  l1: 1,
  l2: 1,
  l3: 1,
};

export function createFine(E) {
  const o = E.ctx?.options || {};
  if (o.fine === false || !E.device || !E.g) return null;
  if (globalThis.location && /[?&]fine=0\b/.test(location.search)) return null;
  if ((E.device.limits?.maxTextureDimension2D || 0) < 8192) return null;
  try {
    return make(E, o);
  } catch (e) {
    console.warn('fine: off:', e?.message || e);
    return null;
  }
}

function make(E, o) {
  const g = E.g,
    dev = E.device;
  const P = createPages(g, dev, typeof o.fine === 'object' ? o.fine : {});
  const tune = { ...TUNE, ...(o.fine?.tune || {}) };
  const setTune = (t) => {
    Object.assign(tune, t);
    Object.keys(TUNE).forEach((k, i) => (P.cfg.k[i] = tune[k]));
    P.cfg.kv++;
    E.shadeCache?.reset?.();
  };
  setTune({});
  if (o.fine?.levers)
    ['ground', 'hide', 'steps', 'relief'].forEach((k, i) => {
      if (o.fine.levers[k] !== undefined) P.cfg.x[i] = o.fine.levers[k];
    });
  if (o.fine?.debug) P.cfg.debug = o.fine.debug;
  const urlQ = globalThis.location ? /[?&]fineq=(-?[0-9.]+)/.exec(location.search) : null;
  const q0 = o.fine?.q ?? (urlQ ? +urlQ[1] : undefined);
  let driven = q0 !== undefined,
    cap = Infinity;
  const Q = qualityAt(q0 ?? 1);
  let heldQ = Q.q,
    fixedBias = o.fine?.bias;
  let shotNow = -1;
  const putQ = () => {
    P.cfg.bias = fixedBias ?? Q.bias;
    P.cfg.perFrame = Math.min(cap, o.fine?.perFrame ?? Q.perFrame);
    P.cfg.far = Q.far;
    P.cfg.rich = Q.rich;
    P.cfg.low = Q.low;
    P.cfg.reach = Q.reach;
    P.cfg.lean = Q.q <= 0;
    P.cfg.x[4] = wideAt(Q.q, shotNow);
    heldQ = Q.q;
  };
  putQ();
  const own = [];
  const sb = (d) => {
    const b = g.sbo(d.byteLength, d);
    own.push(b);
    return b;
  };
  let hide = null,
    pose = null,
    ready = false,
    forceFull = !!o.fine?.full;
  const sources = [];
  let part = -1,
    partNext = null;
  let tick = 0,
    lastEye = null,
    lastF = null,
    ahead = null,
    wasFull = false;
  const off = (e) => {
    console.warn('fine: off:', e?.message || e);
    api.error = String(e?.message || e);
    ready = false;
    P.cfg.gain = 0;
    try {
      P.flush();
    } catch {}
  };
  const V = { e: [0, 0, 0], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tx: 1, ty: 1, pa: 0.001, margin: 1.15 };
  const setView = (eye, f, r, u, tx, ty, h) => {
    V.e = eye;
    V.f = f;
    V.r = r;
    V.u = u;
    V.tx = tx;
    V.ty = ty;
    V.pa = (2 * ty) / h;
  };
  const look = (x, y, z, rad) => {
    const dx = x - V.e[0],
      dy = y - V.e[1],
      dz = z - V.e[2];
    const zc = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
    if (zc < -rad) return -1;
    const zz = Math.max(zc, 0.1);
    const xc = dx * V.r[0] + dy * V.r[1] + dz * V.r[2];
    if (Math.abs(xc) - rad * 1.5 > zz * V.tx * V.margin) return -1;
    const yc = dx * V.u[0] + dy * V.u[1] + dz * V.u[2];
    if (Math.abs(yc) - rad * 1.5 > zz * V.ty * V.margin) return -1;
    return Math.max(0.3, Math.sqrt(dx * dx + dy * dy + dz * dz) - rad * 0.5) * V.pa;
  };
  const fell = new Map();
  const api = {
    P,
    V,
    look,
    tune,
    setTune,
    sources,
    sb,
    own,
    note(e) {
      console.warn(e?.message || e);
      (api.skipped ||= []).push(String(e?.message || e).slice(0, 160));
    },
    fits(code) {
      const L = dev.limits,
        b = g.constructor.parse(code).binds,
        n = (f) => b.filter((x) => f(x.k)).length;
      return (
        n((k) => k === 'ro' || k === 'rw') <= L.maxStorageBuffersPerShaderStage &&
        n((k) => k.startsWith('tex')) <= L.maxSampledTexturesPerShaderStage
      );
    },
    used(code) {
      return fell.get(code) ?? code;
    },
    hook(code, f) {
      try {
        const c = f(code);
        if (!api.fits(c)) return code;
        guardDraw(g, c, code, (e) => {
          api.note(e);
          fell.set(c, code);
        });
        return c;
      } catch (e) {
        api.note(e);
        return code;
      }
    },
    set full(v) {
      forceFull = !!v;
    },
    get full() {
      return forceFull;
    },
    get q() {
      return Q.q;
    },
    apply(q) {
      driven = true;
      qualityAt(q, Q);
      P.cfg.perFrame = Math.min(cap, o.fine?.perFrame ?? Q.perFrame);
    },
    budget(pages) {
      cap = pages == null ? Infinity : Math.max(0, pages);
      P.cfg.perFrame = Math.min(cap, o.fine?.perFrame ?? Q.perFrame);
    },
    consumer: {
      name: 'fine',
      kind: 'texture',
      cost: COST,
      weight: 1,
      min: -1,
      max: 1,
      apply(q) {
        api.apply(q);
      },
    },
    levers(v = {}) {
      ['ground', 'hide', 'steps', 'relief'].forEach((k, i) => {
        if (v[k] !== undefined) P.cfg.x[i] = v[k];
      });
      E.shadeCache?.reset?.();
    },
    set(o2) {
      if (o2.gain !== undefined) P.cfg.gain = o2.gain;
      if (o2.debug !== undefined) P.cfg.debug = o2.debug;
      if (o2.bias !== undefined) P.cfg.bias = fixedBias = o2.bias;
      if (o2.perFrame) P.cfg.perFrame = o2.perFrame;
      if (o2.tune) setTune(o2.tune);
      E.shadeCache?.reset?.();
    },
    stats: () => ({
      ...P.stats,
      q: Q.q,
      perLevel: P.stats.perLevel.slice(),
      slots: P.cap + 8,
      ...(api.error && { error: api.error }),
      ...(api.skipped && { skipped: api.skipped }),
    }),
    body(code) {
      return hide ? api.hook(code, H.hookBody) : code;
    },
    creature(body, mem, R, origin, baking) {
      try {
        attachWing(api, E, mem, R, origin, () => pose);
      } catch (e) {
        api.hookWing = null;
        api.note(e);
      }
      try {
        api.attachHide(body, origin, baking);
      } catch (e) {
        hide = null;
        api.note(e);
      }
    },
    attachHide(body, origin, baking) {
      let prep = body.finePrep;
      body.finePrep = null;
      if (prep === undefined) prep = prepHide(body);
      if (!prep) return;
      const bind = { h_map: sb(prep.map), h_ch: sb(prep.charts), h_bin: sb(prep.bins), h_sc: sb(prep.scales) };
      hide = { probes: prep.probes, origin };
      api.hideReady = baking.then(() => {
        if (!g.named.c_hideD) throw new Error('no hide detail');
        P.addGen('hide', HIDE_GEN, { ...bind, h_D: g.named.c_hideD });
      });
      api.hideReady.catch(() => {});
      const pr = prep.probes,
        n = pr.length / 12,
        groups = [];
      for (let i = 0; i < n;) {
        const b = pr[i * 12 + 3];
        let j = i,
          cx = 0,
          cy = 0,
          cz = 0;
        while (j < n && pr[j * 12 + 3] === b) {
          cx += pr[j * 12];
          cy += pr[j * 12 + 1];
          cz += pr[j * 12 + 2];
          j++;
        }
        const m = j - i;
        cx /= m;
        cy /= m;
        cz /= m;
        let r = 0;
        for (let k = i; k < j; k++)
          r = Math.max(r, Math.hypot(pr[k * 12] - cx, pr[k * 12 + 1] - cy, pr[k * 12 + 2] - cz));
        groups.push({ b, i, j, c: [cx, cy, cz], r: r + 0.5 });
        i = j;
      }
      const S = SURF[SID.hide];
      const W = new Float32Array(n * 5),
        GW = 64,
        GH = 36,
        zb = new Float32Array(GW * GH),
        z0 = new Float32Array(GW * GH),
        rLo = new Float32Array(GW * GH),
        rHi = new Float32Array(GW * GH),
        rC = new Uint8Array(GW * GH),
        dens = prep.dens,
        mix = prep.mix;
      let nb = 0;
      for (let i = 0; i < n; i++) nb = Math.max(nb, pr[i * 12 + 3] + 1, mix[i * 2] + 1);
      const BM = new Float32Array(nb * 24);
      api.probes = pr;
      api.depth = { zb, GW, GH };
      sources.unshift((w) => {
        zb.fill(1e9);
        z0.fill(1e9);
        if (!pose || !hide) return;
        const X = pose.X,
          bias = P.bias;
        const NB = X.length >= nb * 20 ? X.length / 20 : 0;
        for (let b = 0; b < nb; b++) {
          const j = b * 8,
            o = b * 24,
            qx = X[j],
            qy = X[j + 1],
            qz = X[j + 2],
            qw = X[j + 3];
          BM[o] = 1 - 2 * (qy * qy + qz * qz);
          BM[o + 1] = 2 * (qx * qy - qz * qw);
          BM[o + 2] = 2 * (qx * qz + qy * qw);
          BM[o + 3] = X[j + 4] + origin[0] - V.e[0];
          BM[o + 4] = 2 * (qx * qy + qz * qw);
          BM[o + 5] = 1 - 2 * (qx * qx + qz * qz);
          BM[o + 6] = 2 * (qy * qz - qx * qw);
          BM[o + 7] = X[j + 5] + origin[1] - V.e[1];
          BM[o + 8] = 2 * (qx * qz - qy * qw);
          BM[o + 9] = 2 * (qy * qz + qx * qw);
          BM[o + 10] = 1 - 2 * (qx * qx + qy * qy);
          BM[o + 11] = X[j + 6] + origin[2] - V.e[2];
          for (let r = 0; r < 3; r++)
            for (let c = 0; c < 4; c++) {
              if (!NB) {
                BM[o + 12 + r * 4 + c] = BM[o + r * 4 + c];
                continue;
              }
              const q = NB * 8 + b * 12 + c;
              BM[o + 12 + r * 4 + c] =
                BM[o + r * 4] * X[q] +
                BM[o + r * 4 + 1] * X[q + 4] +
                BM[o + r * 4 + 2] * X[q + 8] +
                (c === 3 ? BM[o + r * 4 + 3] : 0);
            }
        }
        let cnt = 0;
        for (const G of groups) {
          const o = G.b * 24 + 12,
            [cx, cy, cz] = G.c;
          const gf = look(
            BM[o] * cx + BM[o + 1] * cy + BM[o + 2] * cz + BM[o + 3] + V.e[0],
            BM[o + 4] * cx + BM[o + 5] * cy + BM[o + 6] * cz + BM[o + 7] + V.e[1],
            BM[o + 8] * cx + BM[o + 9] * cy + BM[o + 10] * cz + BM[o + 11] + V.e[2],
            G.r + 0.5,
          );
          if (gf < 0 || gf * 2 ** bias > S.texel * 2 ** P.end) continue;
          const m = o - 12;
          for (let i = G.i; i < G.j; i++) {
            const k = i * 12,
              x = pr[k],
              y = pr[k + 1],
              z = pr[k + 2];
            let dx = BM[o] * x + BM[o + 1] * y + BM[o + 2] * z + BM[o + 3],
              dy = BM[o + 4] * x + BM[o + 5] * y + BM[o + 6] * z + BM[o + 7],
              dz = BM[o + 8] * x + BM[o + 9] * y + BM[o + 10] * z + BM[o + 11];
            const a = pr[k + 4],
              b = pr[k + 5],
              c = pr[k + 6];
            let nx = BM[m] * a + BM[m + 1] * b + BM[m + 2] * c,
              ny = BM[m + 4] * a + BM[m + 5] * b + BM[m + 6] * c,
              nz = BM[m + 8] * a + BM[m + 9] * b + BM[m + 10] * c;
            const w2 = mix[i * 2 + 1];
            if (w2 > 0.05) {
              const m2 = mix[i * 2] * 24,
                o2 = m2 + 12;
              dx += (BM[o2] * x + BM[o2 + 1] * y + BM[o2 + 2] * z + BM[o2 + 3] - dx) * w2;
              dy += (BM[o2 + 4] * x + BM[o2 + 5] * y + BM[o2 + 6] * z + BM[o2 + 7] - dy) * w2;
              dz += (BM[o2 + 8] * x + BM[o2 + 9] * y + BM[o2 + 10] * z + BM[o2 + 11] - dz) * w2;
              nx += (BM[m2] * a + BM[m2 + 1] * b + BM[m2 + 2] * c - nx) * w2;
              ny += (BM[m2 + 4] * a + BM[m2 + 5] * b + BM[m2 + 6] * c - ny) * w2;
              nz += (BM[m2 + 8] * a + BM[m2 + 9] * b + BM[m2 + 10] * c - nz) * w2;
            }
            const zc = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
            if (zc < 0.2) continue;
            const sx = (dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (zc * V.tx),
              sy = (dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (zc * V.ty);
            if (Math.abs(sx) > 1.05 + 0.3 / (zc * V.tx) || Math.abs(sy) > 1.05 + 0.3 / (zc * V.ty)) continue;
            const el = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
            const facing = -(nx * dx + ny * dy + nz * dz) / el;
            const gi =
              Math.min(GH - 1, Math.max(0, ((sy * 0.5 + 0.5) * GH) | 0)) * GW +
              Math.min(GW - 1, Math.max(0, ((sx * 0.5 + 0.5) * GW) | 0));
            if (facing > 0.1 && zc < z0[gi]) z0[gi] = zc;
            const q = cnt++ * 5;
            W[q] = i;
            W[q + 1] = el;
            W[q + 2] = gi;
            W[q + 3] = zc;
            W[q + 4] = pr[k + 7] > 0.6 ? facing : 1;
          }
        }
        if (!cnt) return;
        for (let y = 0; y < GH; y++)
          for (let x = 0; x < GW; x++) {
            const k = y * GW + x;
            let lo = z0[k],
              hi = 0,
              c = 0;
            if (x > 0 && z0[k - 1] < lo) lo = z0[k - 1];
            if (x < GW - 1 && z0[k + 1] < lo) lo = z0[k + 1];
            for (let a = Math.max(0, x - 2), b = Math.min(GW - 1, x + 2); a <= b; a++) {
              const v = z0[y * GW + a];
              if (v < 1e8) {
                c++;
                if (v > hi) hi = v;
              }
            }
            rLo[k] = lo;
            rHi[k] = hi;
            rC[k] = c;
          }
        for (let y = 0; y < GH; y++)
          for (let x = 0; x < GW; x++) {
            const k = y * GW + x;
            if (z0[k] > 1e8) {
              let hi = 0,
                c = 0;
              for (let b = Math.max(0, y - 2), e = Math.min(GH - 1, y + 2); b <= e; b++) {
                const j = b * GW + x;
                c += rC[j];
                if (rHi[j] > hi) hi = rHi[j];
              }
              zb[k] = c >= 4 ? hi : 1e9;
            } else zb[k] = Math.min(rLo[k], y > 0 ? rLo[k - GW] : 1e9, y < GH - 1 ? rLo[k + GW] : 1e9);
          }
        for (let q = 0; q < cnt * 5; q += 5) {
          const i = W[q],
            el = W[q + 1],
            behind = W[q + 3] - zb[W[q + 2]],
            facing = W[q + 4];
          let drop = 0;
          if (facing < -0.6) drop = 1;
          if (behind > 1.8) drop = Math.max(drop, behind > 3.5 ? 2 : 1);
          const k = i * 12,
            lod = Math.log2((el * V.pa) / S.texel) + bias + dens[i];
          const pad = 24;
          P.request(
            SID.hide,
            pr[k + 8] * S.w - pad,
            pr[k + 9] * S.h - pad,
            pr[k + 10] * S.w + pad,
            pr[k + 11] * S.h + pad,
            drop ? Math.min(Math.max(lod, 0) + drop, Math.max(lod, LEVELS - 2)) : lod,
            w - drop,
          );
        }
      });
    },
    pose(X, ch, cur) {
      pose = { X, ch, cur };
    },
    membrane(code) {
      return api.hookWing ? api.hookWing(code) : code;
    },
    async ready() {
      try {
        await api.hideReady;
        api.hideReady = null;
        await P.ready();
        await api.land?.ready;
        ready = true;
      } catch (e) {
        off(e);
      }
    },
    run(enc, f) {
      if (!ready) return;
      try {
        step(enc, f);
      } catch (e) {
        off(e);
      }
    },
    dispose() {
      ready = false;
      P.dispose();
      for (const b of own) b.destroy?.();
    },
  };
  const view = (c, h) =>
    setView(
      c.eye,
      c.f,
      c.r.map((v) => v / c.tx),
      c.u.map((v) => v / c.ty),
      c.tx,
      c.ty,
      h,
    );
  const nextView = (f, T) => {
    const S = E.film?.shots;
    if (!S || !E.ctx.camera) return null;
    const s = S[f.shot];
    if (!s || s.end - f.t > 0.8) return null;
    const n = S[(f.shot + 1) % S.length],
      key = n.start + ':' + T.w + ':' + T.h;
    if (ahead?.key !== key) {
      const c = E.ctx.camera(n.start + 0.05);
      if (!c?.fwd) return null;
      const ty = Math.tan(c.fov / 2),
        tx = (ty * T.w) / T.h;
      ahead = { key, eye: c.position, f: c.fwd, r: c.right.map((v) => v * tx), u: c.up.map((v) => v * ty), tx, ty };
    }
    return ahead;
  };
  function step(enc, f) {
    const t0 = performance.now(),
      c = f.cam,
      T = f.T || E.T;
    const full = forceFull || !f.continuous || f.settling || f.capture || E.capture;
    if (!driven) {
      const v = f.override ? FREE : (PLAN[f.shot] ?? 1);
      if (v !== Q.q) qualityAt(v, Q);
    }
    const sn = f.override ? -1 : f.shot,
      turned = sn !== shotNow && wideAt(heldQ, sn) !== wideAt(heldQ, shotNow);
    shotNow = sn;
    if (Q.q !== heldQ || turned) {
      const jump = turned || !f.continuous || f.capture || E.capture || (full && !f.settling);
      if (jump || Math.abs(Q.q - heldQ) > 0.04 || Q.q === 0 || Math.abs(Q.q) === 1) {
        putQ();
        tick = 0;
        wasFull = false;
        if (jump) E.shadeCache?.reset?.();
      }
    }
    const gather = (next) => {
      P.begin();
      view(c, T.h);
      for (const s of sources) s(1);
      if (next) {
        view(next, T.h);
        for (const s of sources) s(-40);
        view(c, T.h);
      }
    };
    if (full) {
      const same =
        wasFull &&
        f.settling &&
        f.continuous &&
        lastEye === c.eye[0] + c.eye[1] * 3 + c.eye[2] * 7 + c.f[0] * 11 + c.ty * 13 + f.t * 17;
      if (!same) {
        P.setAuto(0);
        gather(null);
        if (P.count > P.cap) {
          let lo = 0,
            hi = Math.min(3, Math.max(0.15, 0.8 * Math.log2(P.count / P.cap)));
          P.setAuto(hi);
          gather(null);
          while (P.count > P.cap && hi < 3) {
            lo = hi;
            hi = Math.min(3, hi + 0.4);
            P.setAuto(hi);
            gather(null);
          }
          for (let i = 0; i < 3 && hi - lo > 0.06; i++) {
            const m = (lo + hi) / 2;
            P.setAuto(m);
            gather(null);
            if (P.count > P.cap) lo = m;
            else hi = m;
          }
          if (P.auto !== hi) {
            P.setAuto(hi);
            gather(null);
          }
        }
      }
      P.commit(enc, f.adaptDt || 1 / 60, true, same);
      tick = 0;
      part = -1;
    } else {
      const moved =
        !lastF ||
        c.f[0] * lastF[0] + c.f[1] * lastF[1] + c.f[2] * lastF[2] < 0.9995 ||
        Math.abs(c.ty / lastF[3] - 1) > 0.02;
      const every = Math.round(Q.every);
      if (moved) {
        let next = f.override ? null : nextView(f, T);
        gather(next);
        if (next && P.count > P.cap * 0.95) gather(null);
        lastF = [c.f[0], c.f[1], c.f[2], c.ty];
        part = -1;
        tick = 1;
        P.commit(enc, f.adaptDt || 1 / 60, false);
      } else {
        if (part < 0 && tick % every === 0) {
          P.begin();
          part = 0;
          partNext = f.override ? null : nextView(f, T);
        }
        tick++;
        if (part >= 0) {
          const ns = sources.length,
            i = part++;
          if (i < ns) {
            view(c, T.h);
            sources[i](1);
          } else if (partNext && sources[i - ns]) {
            view(partNext, T.h);
            sources[i - ns](-40);
          }
          if (part >= (partNext ? 2 * ns : ns)) {
            part = -1;
            lastF = [c.f[0], c.f[1], c.f[2], c.ty];
            if (partNext && P.count > P.cap * 0.95) gather(null);
            P.commit(enc, f.adaptDt || 1 / 60, false);
          } else P.commit(enc, f.adaptDt || 1 / 60, false, true);
        } else P.commit(enc, f.adaptDt || 1 / 60, false, true);
      }
    }
    wasFull = full;
    lastEye = c.eye[0] + c.eye[1] * 3 + c.eye[2] * 7 + c.f[0] * 11 + c.ty * 13 + f.t * 17;
    if (P.stats.changed & 2 && f.historyValid) api.rockChanged?.(full);
    P.stats.cpuMs = +(performance.now() - t0).toFixed(3);
  }
  try {
    attachRock(api, E);
  } catch (e) {
    api.note(e);
  }
  E.pass({
    stage: 'pre',
    name: 'fine/stream',
    order: -5,
    run(enc, f) {
      api.run(enc, f);
    },
  });
  return api;
}
