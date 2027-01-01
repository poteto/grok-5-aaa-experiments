import { BONES } from '../../creature/rig.js';
import { ss, clamp } from './util.js';
import { buildTubes } from './tubes.js';
import { findPanels, bakeFolds, SHADE, MW, MH, MIPS } from './memb.js';
import { TUBE, HIDE } from './place.js';
import { COST, CLOSE_COST } from './cost.js';
import { fitCapsules, gapAt } from './clear.js';

export const CFG = {
  px: 0.7,
  pxLo: 6.0,
  low: 0.6,
  lowLo: 1.2,
  morph: 1.7,
  fade: 0.25,
  hand: [0.12, 0.25],
  reach: [0.09, 0.06],
  gain: 1,
  tubeSlope: 1.3,
  tubeCav: 0.45,
  tubeHold: 0.03,
  clawSlope: 1.0,
  clawCav: 0.6,
  clawHold: 0.05,
  farBoost: 0.4,
  farTubeHold: 0.08,
  memNormal: 0.04,
  memShade: 1.2,
  memCav: 0.45,
  memOpen: 0.33,
  foldShade: 1.0,
  memHold: 0.03,
  foldHold: 0.0,
  memFar: 1.2,
  foldFinger: 0.55,
  tubeK: [1, 0.6],
  clawK: [0.9, 0.6],
  heavy: [4, 5, 6],
  heavyK: 2.2,
  proj: 0.8,
  budget: [40000, 120000],
  fingerClear: [0.6, 1.0],
  clawClear: [-0.4, 0],
  force: -1,
  only: '',
};

const NB = BONES.length;
const KINDS = [11, 15, 20];

function inWorker(msg, here) {
  return new Promise((ok, no) => {
    let w;
    const fall = () => {
      try {
        w?.terminate();
      } catch {}
      try {
        ok(here());
      } catch (e) {
        no(e);
      }
    };
    try {
      w = new Worker(new URL('./work.js', import.meta.url), { type: 'module' });
    } catch {
      fall();
      return;
    }
    w.onmessage = (e) => {
      if (e.data?.err) {
        fall();
        return;
      }
      w.terminate();
      ok(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      fall();
    };
    w.postMessage(msg);
  });
}
function startBuild(M, nH, nI) {
  const sub = {
    n: M.n - nH,
    att: M.att.slice(nH * 20),
    src: M.src.slice(nH * 16),
    idx: M.idx.slice(nI).map((i) => i - nH),
  };
  const fix = (B) => {
    for (let v = 0; v < B.nv; v++) {
      B.rec[v * 12] += nH;
      B.rec[v * 12 + 1] += nH;
      B.rec[v * 12 + 2] += nH;
    }
    for (const T of B.tubes) for (let i = 0; i < T.hide.length; i++) T.hide[i] += nH;
    return B;
  };
  return inWorker({ M: sub }, () => buildTubes(sub, 0, 0, {})).then(fix);
}
function startBake(mem) {
  let n = 0;
  for (const P of mem.panels) n = Math.max(n, P.base + (P.nu + 1) * (P.nv + 1));
  const m = {
    stat: mem.stat.slice(0, n * 8),
    panels: mem.panels.map(({ base, nu, nv, si, pid }) => ({ base, nu, nv, si, pid })),
  };
  return inWorker({ mem: m }, () => bakeFolds(m));
}

export function create(E) {
  const st = {
    active: false,
    q: 0,
    tris: 0,
    base: 0,
    finger: 0,
    claw: 0,
    membrane: 0,
    levels: [0, 0, 0, 0],
    memMB: 0,
    loadMs: 0,
  };
  let q = 0,
    C = null,
    S = null,
    X = null,
    ch = null,
    cur = null,
    build = null,
    bakeP = null,
    dead = false;
  const bufs = [];
  let bytes = 0;
  const g = E.g;
  const own = (b, n) => {
    bufs.push(b);
    bytes += n;
    return b;
  };
  const sb = (n, d) => own(g.sbo(n, d), n);
  const fail = (e) => {
    unclaim();
    st.active = false;
    st.error = String(e?.message || e);
    S = null;
    if (keep) E.device.queue.writeBuffer(keep, 0, new Float32Array(4));
    console.warn('geo/wings: off:', st.error);
  };
  let keep = null,
    claimed = null,
    claimIdx = null,
    forced = null;
  function unclaim() {
    if (claimed) {
      try {
        claimed.release?.();
      } catch {}
      claimed = null;
    }
  }
  function claim(M, nI) {
    const b = E.geo?.body;
    if (claimed || !b?.claim || !b.active) return;
    try {
      if (!claimIdx) {
        const A = M.att,
          I = M.idx,
          l = [];
        for (let t = nI; t < I.length; t += 3) if (KINDS.includes(A[I[t] * 20 + 11])) l.push(I[t], I[t + 1], I[t + 2]);
        claimIdx = Uint32Array.from(l);
      }
      b.claim(KINDS.slice());
      claimed = b;
    } catch (e) {
      console.warn('geo/wings: no claim:', e.message);
    }
  }
  const api = {
    name: 'wings',
    kind: 'geometry',
    weight: 1.6,
    min: 0,
    max: 1,
    cost: COST,
    closeCost: CLOSE_COST,
    cfg: CFG,
    apply(v) {
      q = clamp(+v || 0, 0, 1);
      st.q = q;
    },
    tris: () => st.tris,
    stats: () => ({ ...st, levels: st.levels.slice() }),
    dispose(all) {
      dead = true;
      unclaim();
      globalThis.__geoWingsShade = null;
      if (keep && all !== true) E.device.queue.writeBuffer(keep, 0, new Float32Array(4));
      if (S) {
        S.pass.enabled = false;
        S.hide.enabled = false;
        S.hand.enabled = false;
        S.restore();
      }
      S = null;
      st.active = false;
      for (const b of bufs) b.destroy();
      bufs.length = 0;
    },
    attach(c) {
      try {
        if (!E.device || !c.M || !c.body?.meshes?.[1] || !c.mem?.panels || !c.R?.c_wdet) return;
        C = c;
        const H = c.body.meshes[0];
        const map = g.tex(MW, MH * 4, 'rgba16float', { mips: MIPS, label: 'geo/wingsMap' }),
          ku = g.ubo(48);
        keep = ku;
        bytes += MW * MH * 4 * 8 * 1.34;
        c.R.gw_map = g.named.gw_map = map;
        c.R.gw_k = g.named.gw_k = ku;
        globalThis.__geoWingsShade = SHADE;
        c.map = map;
        c.ku = ku;
        c.MB = findPanels(c.mem);
        build = startBuild(c.M, H.count, H.index.length);
        build.catch(() => {});
        c.caps = fitCapsules(c.M, H.count);
        c.tail = c.M.idx.slice(H.index.length);
        c.nMem = c.mem.count;
        claim(c.M, H.index.length);
        bakeP = startBake(c.mem);
        bakeP.catch(() => {});
      } catch (e) {
        C = null;
        fail(e);
      }
    },
    pose(x, c, m) {
      X = x;
      ch = c;
      cur = m;
    },
    async ready(r) {
      if (!C || dead) return;
      const t0 = performance.now();
      claim(C.M, C.body.meshes[0].index.length);
      try {
        S = await setup(r);
        st.active = true;
        st.loadMs = Math.round(performance.now() - t0);
      } catch (e) {
        fail(e);
      }
      C = null;
      build = null;
      bakeP = null;
    },
    draw(rp) {
      return S ? S.draw(rp) : false;
    },
    forceLevel(l) {
      forced = l === 'finest' || l === 'coarsest' || l === 'base' ? l : null;
      st.forced = forced;
      return forced;
    },
  };
  async function setup(r) {
    const dev = E.device,
      { M, R, DL, origin, MB, map, ku, caps } = C,
      nb = M.n;
    const [mips, pT, pH, B] = await Promise.all([
      bakeP,
      g.compute('geo/wingsTube', TUBE),
      g.compute('geo/wingsHide', HIDE),
      build,
    ]);
    mips.forEach((m, l) =>
      dev.queue.writeTexture({ texture: map.t, mipLevel: l }, m, { bytesPerRow: (MW >> l) * 8 }, [
        MW >> l,
        (MH * 4) >> l,
      ]),
    );
    const gw_o = sb(B.nv * 64),
      gw_r = sb(B.rec.byteLength, B.rec),
      gw_att = sb(B.att.byteLength, B.att);
    const Wt = new Float32Array(B.nodes * 4),
      gw_w = sb(Wt.byteLength);
    const MAXJ = 4096,
      Jt = new Uint32Array(MAXJ * 4),
      jT = sb(Jt.byteLength);
    const U = new Float32Array(20),
      gw_u = own(g.ubo(80), 80);
    const ib = (a) => own(g.buf(a.byteLength, GPUBufferUsage.INDEX, a), a.byteLength);
    const tI = ib(B.idx);
    const bindT = r.bs.bind({ ...R, c_out: gw_o, c_att: gw_att });
    const cT = pT.bind({ gw_u, c_out: R.c_out, gw_o, gw_w, gw_j: jT, gw_r, gw_att });
    const CP = new Float32Array(caps.length * 8),
      nCap = caps.length;
    let t0 = caps.findIndex((c) => BONES[c.b].name.startsWith('tail')),
      t1 = t0;
    while (t1 >= 0 && t1 < caps.length && BONES[caps[t1].b].name.startsWith('tail')) t1++;
    const TP = t0 < 0 ? CP.subarray(0, 0) : CP.subarray(t0 * 8, t1 * 8),
      nTail = TP.length / 8;
    let nh = 0;
    for (const T of B.tubes) nh += T.hide.length;
    const hd = new Uint32Array((nh + 2) * 2).fill(B.tubes.length);
    let hi = 0;
    B.tubes.forEach((T, k) => {
      for (const v of T.hide) {
        hd[hi++] = v;
        hd[hi++] = k;
      }
    });
    const on = new Uint32Array(B.tubes.length + 4),
      gw_on = sb(on.byteLength);
    const cH = pH.bind({ gw_src: R.c_out, gw_hide: sb(hd.byteLength, hd), gw_on });
    const skip = new Map(),
      groups = [];
    for (const p of DL?.parts || []) {
      if (!/^claws/.test(p.name || '') || !p.rc) continue;
      const foot = /Foot/.test(p.name),
        left = /L$/.test(p.name),
        mine = [];
      B.tubes.forEach((T, k) => {
        if (T.fam === 'claw' && T.foot === foot && T.left === left) mine.push(k);
      });
      if (!mine.length) continue;
      const grp = { mine, on: false, p, far: p.far, share: 1, held: false };
      groups.push(grp);
      for (const k of mine) B.tubes[k].grp = grp;
      for (const rg of [p.rc, ...(p.r || [])]) if (rg) skip.set(rg.first * 4096 + (rg.n % 4096), { rg, grp });
    }
    let cI = null,
      cRest = null,
      srcIdx;
    {
      const own_ = new Int32Array(nb).fill(-1);
      B.tubes.forEach((T, k) => {
        for (const v of T.hide) own_[v] = k;
      });
      const lists = B.tubes.map(() => []),
        rest = [],
        I = C.tail;
      for (let t = 0; t < I.length; t += 3) {
        const k = own_[I[t]];
        if (k >= 0 && own_[I[t + 1]] === k && own_[I[t + 2]] === k) lists[k].push(I[t], I[t + 1], I[t + 2]);
      }
      if (claimed)
        for (let t = 0; t < claimIdx.length; t += 3) {
          const k = own_[claimIdx[t]];
          if (k < 0 || own_[claimIdx[t + 1]] !== k || own_[claimIdx[t + 2]] !== k)
            rest.push(claimIdx[t], claimIdx[t + 1], claimIdx[t + 2]);
        }
      srcIdx = new Uint32Array(lists.reduce((a, l) => a + l.length, rest.length) + 3);
      let at = 0;
      const put = (l) => {
        srcIdx.set(l, at);
        const o = { first: at, n: l.length };
        at += l.length;
        return o;
      };
      cRest = put(rest);
      B.tubes.forEach((T, k) => {
        T.src = T.all = put(lists[k]);
      });
      if (claimed) cI = ib(srcIdx);
    }
    claimIdx = null;
    if (skip.size && DL.draw) {
      const prev = DL.draw;
      let target = null;
      const wrap = {
        setPipeline(p) {
          target.setPipeline(p);
        },
        setBindGroup(i, b, ...a) {
          target.setBindGroup(i, b, ...a);
        },
        setIndexBuffer(b, f, ...a) {
          target.setIndexBuffer(b, f, ...a);
        },
        setVertexBuffer(i, b, ...a) {
          target.setVertexBuffer(i, b, ...a);
        },
        draw(n, ...a) {
          target.draw(n, ...a);
        },
        drawIndexed(n, c, f, ...a) {
          if (f !== undefined) {
            const s = skip.get(f * 4096 + (n % 4096));
            if (s && s.rg.n === n) {
              s.grp.drawn = true;
              if (hiding && s.grp.on) return;
            }
          }
          target.drawIndexed(n, c, f, ...a);
        },
        drawIndirect(...a) {
          target.drawIndirect(...a);
        },
        drawIndexedIndirect(...a) {
          target.drawIndexedIndirect(...a);
        },
      };
      const proxy = new Proxy(wrap, {
        get(o, k) {
          if (k in o) return o[k];
          const v = target[k];
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      DL.draw = function (rp, ...a) {
        if (!hiding && !(claimed && claimed.active())) return prev.call(this, rp, ...a);
        target = rp;
        try {
          return prev.call(this, proxy, ...a);
        } finally {
          target = null;
        }
      };
    }
    const edgeOf = (si, f, s) => {
      const G = MB.grids.find((G) => G.dense && G.si === si && G.pid === Math.min(f, 3));
      if (!G) return -1;
      return G.base + Math.round(clamp(s, 0, 1) * G.nv) * (G.nu + 1) + (f > 2 ? G.nu : 0);
    };
    for (const T of B.tubes) {
      T.pos = new Float32Array(T.nodes.length * 3);
      T.cl = B.clusters.filter((c) => B.tubes[c.tube] === T);
      if (T.fam === 'finger') for (const n of T.nodes) n.m = edgeOf(T.f >> 2, T.f & 3, T.arc[n.r] / T.L);
      T.ne = T.nodes.map((_, k) => {
        const a = T.cl[Math.max(0, k - 1)].e,
          b = T.cl[Math.min(T.cl.length - 1, k)].e;
        return [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      });
    }
    for (const c of B.clusters) c.lvNow = 2;
    const tubeBase = B.tubes.reduce((a, T) => a + T.coarse, 0);
    const memTris = [0, 1].map((d) => MB.grids.reduce((a, G) => a + (G.dense === !!d ? G.idx.length / 3 : 0), 0));
    B.rec = B.att = B.idx = null;
    const W_ = E.W || {},
      gfn = W_.ground || W_.height;
    const groundAt = (x, z) => {
      if (!gfn) return -1e9;
      try {
        const h = gfn.call(W_, x, z);
        return Number.isFinite(h) ? h : -1e9;
      } catch {
        return -1e9;
      }
    };
    const sun = E.lightConfig?.sun || [0, 1, 0];
    let keyf = null;
    try {
      const K = await import('../../light/keylight.js');
      keyf = K.makeKeylight(E, sun, E.lightConfig.sunColor || [1, 1, 1]);
    } catch {
      keyf = null;
    }
    const key = [0, 1, 0];
    let keyOn = false;
    const setKey = (nm, a, b, c, d) => {
      if (nm === 'kl0') {
        key[0] = a;
        key[1] = b;
        key[2] = c;
      } else if (nm === 'kl3') keyOn = d > 0;
    };
    let nT = 0,
      hiding = false,
      dense = false;
    const cam = { e: [0, 0, 0], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tx: 1, ty: 1 };
    const depth = (x, y, z) => (x - cam.e[0]) * cam.f[0] + (y - cam.e[1]) * cam.f[1] + (z - cam.e[2]) * cam.f[2];
    const seen = (x, y, z, rad) => {
      if (forced) return true;
      x -= cam.e[0];
      y -= cam.e[1];
      z -= cam.e[2];
      const d = x * cam.f[0] + y * cam.f[1] + z * cam.f[2];
      if (d < -rad) return false;
      const sx = x * cam.r[0] + y * cam.r[1] + z * cam.r[2],
        sy = x * cam.u[0] + y * cam.u[1] + z * cam.u[2];
      return Math.abs(sx) < d * cam.tx + rad * 1.5 && Math.abs(sy) < d * cam.ty + rad * 1.5;
    };
    const posed = (b, p, out, o) => {
      const j = b * 8;
      let x = p[0],
        y = p[1],
        z = p[2];
      if (X.length >= NB * 20) {
        const s = NB * 8 + b * 12;
        const a = X[s] * x + X[s + 1] * y + X[s + 2] * z + X[s + 3],
          bb = X[s + 4] * x + X[s + 5] * y + X[s + 6] * z + X[s + 7],
          c = X[s + 8] * x + X[s + 9] * y + X[s + 10] * z + X[s + 11];
        x = a;
        y = bb;
        z = c;
      }
      const qx = X[j],
        qy = X[j + 1],
        qz = X[j + 2],
        qw = X[j + 3],
        tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      out[o] = x + qw * tx + qy * tz - qz * ty + X[j + 4] + origin[0];
      out[o + 1] = y + qw * ty + qz * tx - qx * tz + X[j + 5] + origin[1];
      out[o + 2] = z + qw * tz + qx * ty - qy * tx + X[j + 6] + origin[2];
    };
    let gq = 0,
      fl = -1,
      tau = 1,
      tau2 = 1,
      K = 1000,
      K1 = 1000,
      pres = 0;
    const weigh = (o, e0, e1, d, kk) => {
      d = Math.max(d, 0.5);
      const ppm = (K * CFG.proj) / d,
        reach = ss(CFG.reach[0], CFG.reach[1], d / K1);
      let w1 = ss(1, CFG.morph, (e1 * ppm) / (tau2 * kk[1])) * reach * pres,
        w0 = Math.min(1, ss(1, CFG.morph, (e0 * ppm) / (tau * kk[0])) * (w1 > 0 ? 1 : 0));
      if (fl >= 0) {
        w1 = fl < 2 ? 1 : 0;
        w0 = fl < 1 ? 1 : 0;
      }
      Wt[o] = w1;
      Wt[o + 1] = w0;
    };
    const KU = new Float32Array(12);
    let kOn = false;
    const sideD = [0, 0],
      sideN = [0, 0],
      P3 = [0, 0, 0],
      P3b = [0, 0, 0];
    function cur3(m, out, o) {
      out[o] = cur[m * 8] + origin[0];
      out[o + 1] = cur[m * 8 + 1] + origin[1];
      out[o + 2] = cur[m * 8 + 2] + origin[2];
    }
    function select(f) {
      nT = 0;
      hiding = false;
      on.fill(0);
      for (const s of skip.values()) s.grp.on = s.grp.drawn = false;
      const fold = ch ? ch[3] : 0;
      dense = MB.hasDense && fold > 0.1;
      st.base = st.tris = tubeBase + memTris[+dense];
      st.finger = st.claw = st.membrane = 0;
      st.levels.fill(0);
      gq = forced ? (forced === 'base' ? 0 : 1) : q;
      fl = forced === 'finest' ? 0 : forced === 'coarsest' ? 1 : CFG.force;
      if (gq <= 0 && kOn) {
        KU[0] = 0;
        dev.queue.writeBuffer(ku, 0, KU, 0, 4);
        kOn = false;
      }
      if (gq <= 0 || !X || !f?.cam) return;
      const c = f.cam,
        T = f.T || E.T,
        H = T?.outH || f.height || 1080;
      const rl = Math.hypot(c.r[0], c.r[1], c.r[2]),
        ul = Math.hypot(c.u[0], c.u[1], c.u[2]);
      for (let i = 0; i < 3; i++) {
        cam.e[i] = c.eye[i];
        cam.f[i] = c.f[i];
        cam.r[i] = c.r[i] / rl;
        cam.u[i] = c.u[i] / ul;
      }
      cam.tx = c.tx;
      cam.ty = c.ty;
      K = H / (2 * c.ty);
      K1 = 1080 / (2 * c.ty);
      pres = forced ? 1 : clamp(gq / CFG.fade, 0, 1);
      pick(f, fold);
      keyOn = false;
      if (keyf)
        try {
          keyf(f, setKey);
        } catch {
          keyOn = false;
        }
      const L = keyOn ? key : sun;
      let lx = L[0],
        ly = L[1] + 0.35,
        lz = L[2];
      const ll = Math.hypot(lx, ly, lz) || 1;
      lx /= ll;
      ly /= ll;
      lz /= ll;
      shade(lx, ly, lz);
      if (!hiding) return;
      U[0] = cam.e[0];
      U[1] = cam.e[1];
      U[2] = cam.e[2];
      U[4] = lx;
      U[5] = ly;
      U[6] = lz;
      U[7] = 1 / K1;
      U[8] = CFG.gain;
      U[9] = 0.85 + 0.15 * gq;
      U[10] = CFG.farBoost;
      U[11] = CFG.farTubeHold;
      U[12] = CFG.tubeSlope;
      U[13] = CFG.tubeCav;
      U[14] = CFG.clawSlope;
      U[15] = CFG.clawCav;
      U[16] = CFG.tubeHold;
      U[17] = CFG.clawHold;
      dev.queue.writeBuffer(gw_u, 0, U);
      dev.queue.writeBuffer(gw_w, 0, Wt);
      if (nT) {
        dev.queue.writeBuffer(jT, 0, Jt, 0, nT * 4);
        dev.queue.writeBuffer(gw_on, 0, on);
      }
    }
    function pick(f, fold) {
      tau = CFG.pxLo * Math.pow(CFG.px / CFG.pxLo, gq);
      tau2 = CFG.lowLo * Math.pow(CFG.low / CFG.lowLo, gq);
      if (!f.override && CFG.heavy.includes(f.shot)) {
        const hk = 1 + (CFG.heavyK - 1) * (1 - ss(0.2, 0.8, gq));
        tau *= hk;
        tau2 *= hk;
      }
      const fk = 1 + (CFG.foldFinger - 1) * ss(0.3, 0.95, fold),
        shut = ss(0.45, 0.9, fold);
      for (let i = 0; i < nCap; i++) {
        const c = caps[i];
        posed(c.b, c.a, CP, i * 8);
        CP[i * 8 + 3] = c.r0;
        posed(c.b, c.c, CP, i * 8 + 4);
        CP[i * 8 + 7] = c.r1;
      }
      for (const Tb of B.tubes) {
        for (let k = 0; k < Tb.nodes.length; k++) {
          const n = Tb.nodes[k];
          if (dense && n.m >= 0) cur3(n.m, Tb.pos, k * 3);
          else posed(n.b, n.p, Tb.pos, k * 3);
        }
        if (Tb.fam === 'claw') {
          const P = Tb.pos,
            gy = Math.max(groundAt(P[0], P[2]), groundAt(P[3], P[5]));
          Tb.gy = gy;
          Tb.near = gy > -1e8 ? ss(2.5, 1.0, Math.min(P[1], P[4]) - gy) : 0;
          Tb.room = ss(
            CFG.clawClear[0],
            CFG.clawClear[1],
            Math.min(gapAt(TP, nTail, P[0], P[1], P[2]), gapAt(TP, nTail, P[3], P[4], P[5])),
          );
        } else
          for (let k = 0; k < Tb.nodes.length; k++)
            Tb.nodes[k].room = ss(
              CFG.fingerClear[0],
              CFG.fingerClear[1],
              gapAt(CP, nCap, Tb.pos[k * 3], Tb.pos[k * 3 + 1], Tb.pos[k * 3 + 2]) - Tb.nodes[k].rad,
            );
        for (const cl of Tb.cl) {
          const o = cl.k * 3,
            P = Tb.pos;
          const rad =
            0.5 * Math.hypot(P[o] - P[o + 3], P[o + 1] - P[o + 4], P[o + 2] - P[o + 5]) + Tb.rad + (dense ? 0.8 : 0.3);
          cl.vis = seen((P[o] + P[o + 3]) / 2, (P[o + 1] + P[o + 4]) / 2, (P[o + 2] + P[o + 5]) / 2, rad);
        }
      }
      sideD[0] = sideD[1] = sideN[0] = sideN[1] = 0;
      for (const G of MB.grids) {
        if (G.dense !== dense || G.pid > 2) continue;
        for (let k = 1; k < 4; k++) {
          cur3(G.base + ((G.nv * k) >> 2) * (G.nu + 1) + (G.nu >> 1), P3, 0);
          sideD[G.si] += Math.hypot(cam.e[0] - P3[0], cam.e[1] - P3[1], cam.e[2] - P3[2]);
          sideN[G.si]++;
        }
      }
      const gap = sideN[0] && sideN[1] ? sideD[1] / sideN[1] - sideD[0] / sideN[0] : 0;
      const farK = [1 + 3 * shut * ss(1.5, 3.5, -gap), 1 + 3 * shut * ss(1.5, 3.5, gap)];
      const budget = CFG.budget[0] + (CFG.budget[1] - CFG.budget[0]) * gq,
        kk = [1, 1];
      for (let pass = 0; pass < 6; pass++) {
        let total = 0;
        for (const Tb of B.tubes) {
          const off = CFG.only && CFG.only !== Tb.fam,
            k0 = Tb.fam === 'claw' ? CFG.clawK : CFG.tubeK,
            fk2 = Tb.fam === 'finger' ? farK[Tb.f >> 2] : 1;
          kk[0] = k0[0] * fk2;
          kk[1] = k0[1] * fk2;
          for (let k = 0; k < Tb.nodes.length; k++) {
            const o = k * 3,
              w = (Tb.n0 + k) * 4;
            weigh(w, Tb.ne[k][0], Tb.ne[k][1], depth(Tb.pos[o], Tb.pos[o + 1], Tb.pos[o + 2]), kk);
            if (off || Tb.grp?.held) Wt[w] = Wt[w + 1] = 0;
            else if (Tb.grp && Tb.grp.share < 1) Wt[w] *= Tb.grp.share;
            if (Tb.fam === 'claw') {
              Wt[w + 2] = Tb.gy > -1e8 ? Tb.gy : 0;
              Wt[w + 3] = Tb.near;
            } else Wt[w + 2] = fk * Tb.nodes[k].room;
          }
          if (Tb.fam === 'claw') {
            const a = Tb.n0 * 4,
              b = a + 4;
            Wt[a] = Wt[b] = Math.max(Wt[a], Wt[b]);
            Wt[a + 1] = Wt[b + 1] = Math.max(Wt[a + 1], Wt[b + 1]);
          }
          Tb.on = false;
          for (const cl of Tb.cl) {
            const a = cl.n0 * 4,
              live = Math.max(Wt[a], Wt[a + 4]) > 0;
            cl.lvNow = !live ? Tb.nl : Tb.nl < 2 || Math.max(Wt[a + 1], Wt[a + 5]) > 0 ? 0 : 1;
            if (cl.vis && live) {
              Tb.on = true;
              total += (cl.lv[cl.lvNow].n - cl.lv[Tb.nl].n) / 3;
            }
          }
        }
        st.load = Math.round(total);
        if (total <= budget || fl >= 0) break;
        const up = 1.1 + 0.6 * Math.min(1, total / budget - 1);
        tau *= up;
        if (pass > 2) tau2 *= up;
      }
      for (const Tb of B.tubes)
        if (Tb.fam === 'claw' && Tb.room < 1) {
          Wt[Tb.n0 * 4] *= Tb.room;
          Wt[Tb.n0 * 4 + 4] *= Tb.room;
        }
      for (const s of skip.values()) if (!s.grp.on) s.grp.on = s.grp.mine.some((k) => B.tubes[k].on);
      let tris = memTris[+dense];
      st.membrane = tris;
      B.tubes.forEach((Tb, k) => {
        if (Tb.grp?.on) Tb.on = true;
        if (!Tb.on) {
          tris += Tb.coarse;
          st[Tb.fam] += Tb.coarse;
          st.levels[3] += Tb.coarse;
          return;
        }
        on[k] = 1;
        hiding = true;
        for (const cl of Tb.cl) {
          if (!cl.vis) continue;
          const s = 1 << cl.lvNow,
            cols = (Tb.W - 1) / s + 1,
            rows = ((cl.r1 - cl.r0) * Tb.sv) / s + 1,
            per = Math.max(1, Math.floor(512 / cols));
          for (let r0 = 0; r0 < rows && nT < MAXJ; r0 += per) {
            const o = nT++ * 4;
            Jt[o] = Tb.v0 + (cl.r0 * Tb.sv + r0 * s) * Tb.W;
            Jt[o + 1] = cols;
            Jt[o + 2] = s | ((cols * Math.min(per, rows - r0)) << 8);
            Jt[o + 3] = Tb.W;
          }
          const t = cl.lv[cl.lvNow].n / 3;
          tris += t;
          st[Tb.fam] += t;
          st.levels[cl.lvNow === Tb.nl ? 3 : cl.lvNow ? 2 : 0] += t;
        }
        const nc = Tb.ncaps || 0;
        if (nc && nT < MAXJ) {
          const o = nT++ * 4;
          Jt[o] = Tb.c0;
          Jt[o + 1] = nc;
          Jt[o + 2] = 1 | (nc << 8);
          Jt[o + 3] = nc;
        }
      });
      st.tris = tris;
    }
    function shade(lx, ly, lz) {
      const bc = E.creature?.bounds?.center,
        far = bc ? ss(CFG.reach[0] * 1.5, CFG.reach[1], Math.max(1, depth(bc[0], bc[1], bc[2])) / K1) : 1;
      KU[0] = CFG.only && CFG.only !== 'membrane' ? 0 : pres * far * CFG.gain;
      KU[1] = CFG.memNormal;
      KU[2] = CFG.memShade;
      KU[3] = CFG.foldShade;
      KU[4] = CFG.memCav;
      KU[5] = CFG.memHold;
      KU[6] = CFG.foldHold;
      KU[7] = CFG.memFar;
      KU[10] = CFG.memOpen;
      for (const G of MB.grids) {
        if (G.dense !== dense || G.pid !== 1) continue;
        const m = (G.base + (G.nv >> 1) * (G.nu + 1)) * 8,
          e = m + G.nu * 8;
        const ax = cur[e] - cur[m],
          ay = cur[e + 1] - cur[m + 1],
          az = cur[e + 2] - cur[m + 2],
          al = Math.hypot(ax, ay, az) || 1;
        const c = (ax * lx + ay * ly + az * lz + 0.8 * ay + 0.5 * (ax * cam.u[0] + ay * cam.u[1] + az * cam.u[2])) / al;
        KU[8 + G.si] = clamp(c * 6 + 0.6, -1, 1);
      }
      dev.queue.writeBuffer(ku, 0, KU);
      kOn = true;
    }
    const restore = () => {
      for (const G of groups) {
        G.p.far = G.far;
        G.share = 1;
        G.held = false;
      }
    };
    const hand = E.pass({
      stage: 'pre',
      name: 'geo/wingsHand',
      order: -9,
      run(enc, f) {
        if (!groups.length) return;
        restore();
        const show = DL.cfg?.show,
          c = f?.cam;
        if (
          !S ||
          forced ||
          CFG.force >= 0 ||
          q <= 0 ||
          q >= CFG.hand[1] ||
          !show ||
          !c ||
          !X ||
          (CFG.only && CFG.only !== 'claw')
        )
          return;
        const k1 = 1080 / (2 * c.ty),
          out = 1 - clamp(q / CFG.hand[0], 0, 1);
        for (const G of groups) {
          let d = 1e9;
          for (const pr of G.p.probes || []) {
            P3b[0] = pr.x;
            P3b[1] = pr.y;
            P3b[2] = pr.z;
            posed(pr.b, P3b, P3, 0);
            d = Math.min(d, (P3[0] - c.eye[0]) * c.f[0] + (P3[1] - c.eye[1]) * c.f[1] + (P3[2] - c.eye[2]) * c.f[2]);
          }
          d = Math.max(d, 0.5) / k1;
          const w0 = ss(show[0], show[1], (G.far || 1) * d);
          if (w0 <= 0) continue;
          const w = w0 * out;
          const u = w <= 0.002 ? -0.5 : 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(w, 0.999)) / 3);
          G.p.far = (show[0] + (show[1] - show[0]) * u) / d;
          G.held = w > 0.002;
          G.share = G.held ? 0 : clamp((q - CFG.hand[0]) / (CFG.hand[1] - CFG.hand[0]), 0, 1);
        }
      },
    });
    const pass = E.pass({
      stage: 'pre',
      name: 'geo/wingsPlace',
      order: -6,
      run(enc, f) {
        try {
          select(f);
        } catch (e) {
          hiding = false;
          fail(e);
          return;
        }
        if (!nT) return;
        const p = enc.beginComputePass({ label: 'geo/wingsPlace' });
        if (nT) {
          p.setPipeline(pT.pipe);
          p.setBindGroup(0, cT);
          p.dispatchWorkgroups(8, nT);
        }
        p.end();
      },
    });
    const hide = E.pass({
      stage: 'light',
      name: 'geo/wingsHide',
      order: 10000,
      run(enc) {
        if (!hiding || !S) return;
        const p = enc.beginComputePass({ label: 'geo/wingsHide' });
        p.setPipeline(pH.pipe);
        p.setBindGroup(0, cH);
        p.dispatchWorkgroups(Math.ceil(hd.length / 128));
        p.end();
      },
    });
    let rf = 0,
      rn = 0,
      rp_ = null;
    const flush = () => {
      if (rn) rp_.drawIndexed(rn, 1, rf);
      rn = 0;
    };
    const emit = (L) => {
      if (rn && rf + rn === L.first) {
        rn += L.n;
        return;
      }
      flush();
      rf = L.first;
      rn = L.n;
    };
    const draw = (rp) => {
      rp_ = rp;
      if (cI && claimed && claimed.active()) {
        rp.setPipeline(r.bs.pipe);
        rp.setBindGroup(0, r.bb);
        rp.setIndexBuffer(cI, 'uint32');
        emit(cRest);
        for (const Tb of B.tubes) if (!(hiding && Tb.on) && !Tb.grp?.drawn) emit(Tb.src);
        flush();
      }
      for (const s of skip.values()) s.grp.drawn = false;
      if (hiding) {
        rp.setPipeline(r.bs.pipe);
        rp.setBindGroup(0, bindT);
        rp.setIndexBuffer(tI, 'uint32');
        for (const Tb of B.tubes) if (Tb.on) for (const cl of Tb.cl) if (cl.vis) emit(cl.lv[cl.lvNow]);
        flush();
      }
      return false;
    };
    st.memMB = +(bytes / 1048576).toFixed(1);
    st.clawBase = B.tubes.reduce((a, T) => a + (T.fam === 'claw' ? T.coarse : 0), 0);
    st.sourceTris = { finger: 0, claw: 0 };
    for (const cl of B.clusters) st.sourceTris[cl.fam] += cl.lv[0].n / 3;
    return { pass, hide, hand, restore, draw };
  }
  return api;
}
