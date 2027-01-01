import { SH, RAW, SEEN, PIPES } from '../../../core/speed-host.js';
import * as W from './wgsl.js';

const off = (v) => v === 0 || v === false || v === '0' || v === 'off';
const enabled = (S) => {
  const o = (S && S.opts) || {};
  return !off(o.geo) && !off(o.shade) && !(o.geo && typeof o.geo === 'object' && off(o.geo.shade));
};
const optsOf = (S) => (S && S.opts && typeof S.opts.shade === 'object' && S.opts.shade) || {};
const active = (S, st) => !!(SH.on && RAW && enabled(S) && st && st.ensureFullLive);

const SAVED = 5.8;

const Q = (globalThis.__shade ||= { on: true, info: {}, cur: null });
Q.ready = () => Promise.resolve();

let opticsLoad = null;
export function arm(S, st) {
  try {
    SH.svHold = false;
    SH.svLate = null;
    if (!active(S, st)) return;
    opticsLoad ||= import('../../optics/shade.js').then(
      (m) => m.PARAMS,
      () => null,
    );
    const was = SH.watch2,
      mine = /^s2-(props|props-cut|cut)$/;
    SH.watch2 = { test: (l) => mine.test(l) || !!(was && was.test(l)) };
    SH.svHold = optsOf(S).fold !== 0;
  } catch (e) {
    SH.svHold = false;
  }
}

export function begin(C) {
  try {
    if (!active(C.S, C.st) || C.st.__svNext) return;
    const api = (C.st.__svNext = build(C));
    api.start();
  } catch (e) {
    console.warn('shade: left off (' + (e && e.message) + ')');
  }
}

export async function make(C) {
  SH.svHold = false;
  const set = C.set(),
    X = set && set.sv;
  try {
    if (!active(C.S, C.st)) return null;
    const api = C.st.__svNext || build(C);
    delete C.st.__svNext;
    Q.cur = api;
    C.st.__sv = api;
    const G = (globalThis.__geoQ ||= { list: [], q: {} });
    G.list ||= [];
    const c = {
      name: 'shade-save',
      kind: 'shading',
      min: 0,
      max: 0,
      cost: [[0, 0]],
      filmCost: [[0, 0]],
      saved: SAVED,
      weight: 1,
      onCut: false,
      apply() {},
      ready: () => Q.ready(),
    };
    const i = G.list.findIndex((x) => x.name === c.name);
    if (i < 0) G.list.push(c);
    else G.list[i] = c;
    await api.finish(set);
    return api;
  } catch (e) {
    console.warn('shade: left off (' + (e && e.message) + ')');
    return null;
  } finally {
    SH.svLate = null;
    if (X && !X.Z.b) await X.general();
  }
}

function build(C) {
  const { d, S, host, st, G, U, OFF, XS } = C,
    opt = optsOf(S);
  const info = (Q.info = { state: 'idle', used: 0, stock: 0, compileMs: 0, pipes: 0, cover: 0 });
  let dead = false,
    gen = null,
    job = null,
    now = null,
    opticsP = null,
    set = null,
    X = null,
    ok = false;
  const tail = () => {
    const H = globalThis.__lightHooks;
    return H && H.tails && H.tails[U.byteLength];
  };
  const grab = (V) => {
    V.set(U);
    const T = tail();
    if (T) {
      const r = T.fill(U, T.buf);
      if (r && r !== U) V.set(r);
      V.set(T.buf, U.length);
    }
    return V;
  };
  const FIRE = OFF.L + 60;
  const readOptics = () => {
    const O = globalThis.__optics;
    if (!O || !O.on || !O.cfg || !opticsP) return null;
    const K = new Float32Array(64);
    opticsP.forEach((k, i) => {
      const v = O.cfg[k];
      K[i] = typeof v === 'number' ? v : +v || 0;
    });
    return K;
  };
  const opticsSame = (K) => {
    if (!K) return true;
    const O = globalThis.__optics;
    if (!O || !O.cfg) return false;
    for (let i = 0; i < opticsP.length; i++) {
      const v = O.cfg[opticsP[i]];
      if (Math.fround(typeof v === 'number' ? v : +v || 0) !== K[i]) return false;
    }
    return true;
  };
  const pipe = (desc) => {
    info.pipes++;
    return d.createRenderPipelineAsync(desc);
  };
  const fwdPipe = (f, code, label, extra) => {
    const m = code ? RAW.call(d, { code, label: 'shade-' + label }) : f.D.fragment.module;
    return pipe({
      ...f.D,
      ...extra,
      vertex: { ...f.D.vertex, module: m },
      fragment: { ...f.D.fragment, module: m, ...(extra && extra.fragment) },
    });
  };
  function start() {
    if (job) return job;
    const t0 = performance.now();
    info.state = 'compiling';
    let g = null;
    try {
      g = settings();
    } catch (e) {
      info.error = String((e && e.message) || e).slice(0, 160);
    }
    job = (async () => {
      if (!g) return null;
      opticsP = await opticsLoad;
      g.K = readOptics();
      const fold = (code) => {
        const L = W.layout(code);
        if (!L || L.$n !== g.V.length) throw new Error('uniforms differ');
        const c = W.tables(W.fold(code, L, g.V, g.keep, g.used));
        return W.tight(g.K ? W.optics(c, g.K) : c);
      };
      const work = [];
      const soft = (p) =>
        p.catch((e) => {
          info.error = String((e && e.message) || e).slice(0, 160);
          console.warn('shade: ' + info.error);
        });
      g.light = (Y) =>
        (g.lightP ||= soft(
          (async () => {
            g.lp = await Y.build(fold(W.strip(Y.light)));
            g.Y = Y;
          })(),
        ));
      if (SH.svLate) work.push(g.light(SH.svLate));
      else
        SH.svLate = {
          take: (Y) => {
            g.light(Y);
          },
        };
      for (const f of g.src) {
        if (f.kind === 'cut') {
          const zc = W.cutDepth(f.code);
          if (!zc) continue;
          work.push(
            soft(
              Promise.all([
                fwdPipe(f, W.tight(zc), 'cut-depth', {
                  fragment: { targets: [{ ...f.D.fragment.targets[0], writeMask: 0 }] },
                }),
                fwdPipe(f, null, '', {
                  depthStencil: { ...f.D.depthStencil, depthWriteEnabled: false, depthCompare: 'equal' },
                }),
              ]).then((P) => {
                g.fwd.set(f.p, P);
              }),
            ),
          );
        } else
          work.push(
            soft(
              (async () => {
                g.fwd.set(f.p, [await fwdPipe(f, fold(f.code), 'props')]);
              })(),
            ),
          );
      }
      await Promise.all(work);
      g.t0 = t0;
      return g;
    })().catch((e) => {
      info.error = String((e && e.message) || e).slice(0, 160);
      return null;
    });
    return job;
  }
  function settings() {
    const sc = C.scene(),
      src = [],
      tris = {};
    for (const q of sc.H.chunks || []) tris[q.kind] = (tris[q.kind] || 0) + q.ni / 3;
    const add = (p, kind) => {
      const D = p && PIPES.get(p);
      const c =
        D &&
        D.fragment &&
        D.vertex.module === D.fragment.module &&
        D.layout &&
        D.layout !== 'auto' &&
        SEEN.get(D.fragment.module);
      if (c && (kind !== 'cut' || (D.depthStencil && D.depthStencil.depthWriteEnabled)))
        src.push({ p, D, code: W.strip(c), kind });
    };
    const many = (kind) => opt.cut !== 0 && (tris[kind] || 0) > 10000;
    if (many(1)) add(G.pC, 'cut');
    for (const x of XS)
      if (x.pipe) {
        if (opt.props !== 0) add(x.pipe.pS, 'props');
        if (many(4 + 2 * x.slot)) add(x.pipe.pC, 'cut');
      }
    const T = tail(),
      n = U.length + (T ? T.buf.length : 0);
    const B = sc.H.burner || [0, 1, 0],
      eye = [B[0], B[1] + 0.7, B[2] + 3];
    const vp = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
      F = { sample: 0, samples: 1 };
    const was = sc.probed;
    sc.probed = sc.probes.length > 0;
    const sample = (t) => {
      const save = U.slice();
      try {
        C.fill(U, vp, eye, t, host.w || 1920, host.h || 1080, F, 0);
        return grab(new Float32Array(n));
      } finally {
        U.set(save);
      }
    };
    const keep = new Uint8Array(n).fill(1),
      no = (a, k) => keep.fill(0, a, a + k);
    let V;
    try {
      V = sample(1.2);
      for (let t = 0.1; t < 15; t += 0.37) {
        const V2 = sample(t);
        for (let i = 0; i < n; i++) if (V[i] !== V2[i]) keep[i] = 0;
      }
    } finally {
      sc.probed = was;
    }
    no(0, 24);
    no(OFF.k + 19, 1);
    no(FIRE, 3);
    no(FIRE + 4, 3);
    no(OFF.k11 + 15, 4);
    no(OFF.k11 + 23, 1);
    const R = src.length ? W.tfRow(src[0].code) : -1,
      L = src.length ? W.layout(src[0].code) : null;
    if (R >= 0 && L && L.lr && R + 3 < L.lr.count) no(L.lr.at + (R + 3) * 4, 3);
    return { V, keep, src, sc, used: new Set(), K: null, fwd: new Map(), lp: null, Y: null, lightP: null };
  }
  async function finish(S2) {
    set = S2;
    X = (S2 && S2.sv) || null;
    const g = C.scene() ? await start() : null;
    if (!g) {
      info.state = 'cover only';
      return;
    }
    if (X && X.held) await g.light(X);
    g.idx = Int32Array.from(g.used);
    now = new Float32Array(g.V.length);
    gen = g;
    info.state = 'on';
    info.folded = g.idx.length;
    info.compileMs = Math.round(performance.now() - g.t0);
    if (X && g.Y === X && g.lp) {
      X.Z.b = g.lp;
      X.pick = pick;
    }
  }
  function check() {
    ok = false;
    if (dead || !gen) return false;
    try {
      grab(now);
      const idx = gen.idx,
        V = gen.V;
      let bad = gen.sc !== C.scene() || !opticsSame(gen.K) ? -2 : -1;
      if (bad === -1)
        for (let j = 0; j < idx.length; j++) {
          const i = idx[j];
          if (now[i] !== V[i]) {
            bad = i;
            break;
          }
        }
      if (bad !== -1) {
        info.stock++;
        info.moved = bad;
        return false;
      }
      if (!Q.on) return false;
      info.used++;
      return (ok = true);
    } catch (e) {
      info.error = String(e && e.message);
      return false;
    }
  }
  function pick() {
    if (check()) return gen.lp;
    if (!X.stock) X.general();
    return X.stock || null;
  }
  let aheadOff = opt.cover === 0;
  const wokShare = (drive, cam, t) => {
    const M = drive.wok(t),
      x = M[3],
      y = M[7] + 0.05,
      z = M[11];
    const cx = U[0] * x + U[4] * y + U[8] * z + U[12],
      cy = U[1] * x + U[5] * y + U[9] * z + U[13],
      w = U[3] * x + U[7] * y + U[11] * z + U[15];
    if (!(w > 0.05)) return 0;
    const s = 0.21 / (w * Math.tan(cam.fovY / 2));
    return Math.abs(cx / w) < 1 + 0.5 * s && Math.abs(cy / w) < 1 + 0.5 * s ? s : 0;
  };
  function ahead(e, t, cam, F, RT) {
    if (aheadOff || dead || !Q.on || Q.cover === false || !SH.live || SH.raw) return false;
    try {
      const R = globalThis.__lodstall;
      if (R && (R.shot || R.idle || R.heldName)) return false;
      if (
        !(e instanceof GPUCommandEncoder) ||
        !F ||
        !cam ||
        F.solo ||
        F.samples > 1 ||
        F.off ||
        cam.samples > 1 ||
        cam.shift ||
        cam.path
      )
        return false;
      if (F.RT !== host.RT || RT !== host.RT) return false;
      const drive = S.kitchen && S.kitchen.drive,
        L = SH.lens,
        PX = L && L.PX;
      if (!drive || typeof drive.wok !== 'function' || !PX || PX.F !== F || !Array.isArray(PX.passes)) return false;
      if (wokShare(drive, cam, t) < 0.4) return false;
      let seen = false,
        rec = null;
      for (const r of PX.passes) {
        if (!r.st || !r.st.opaque || r.q.on === false || r.q.enabled === false) continue;
        if (r.name === 'stall2') {
          seen = true;
          continue;
        }
        if (seen) {
          rec = r;
          break;
        }
      }
      if (!rec || rec.name !== 'kitchen' || typeof rec.q.__svAhead !== 'function' || rec.st.opaque !== rec.q.opaque)
        return false;
      e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: RT.dep, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
      }).end();
      if (!rec.q.__svAhead(e, t, cam, F)) return false;
      info.cover++;
      return true;
    } catch (err) {
      aheadOff = true;
      console.warn('shade: ' + (err && err.message));
      return false;
    }
  }
  const rec = [];
  let nrec = 0,
    odd = false;
  const push = (k, a, b, c, f, g) => {
    const r = rec[nrec] || (rec[nrec] = [0, 0, 0, 0, 0, 0]);
    r[0] = k;
    r[1] = a;
    r[2] = b;
    r[3] = c;
    r[4] = f;
    r[5] = g;
    nrec++;
  };
  const R = {
    setPipeline: (p) => push(0, p),
    setBindGroup: (i, g, o, a, n) => {
      if (o !== undefined && (o.length || n))
        push(7, i, g, a === undefined ? Array.from(o) : Array.from(o.subarray ? o.subarray(a, a + n) : o));
      else push(1, i, g);
    },
    setVertexBuffer: (i, b, o, s) => push(8, i, b, o, s),
    pushDebugGroup() {},
    popDebugGroup() {},
    insertDebugMarker() {},
    setIndexBuffer: (b, f, o, s) => push(2, b, f, o, s),
    drawIndexed: (n, i = 1, f = 0, v = 0, fi = 0) => push(3, n, i, f, v, fi),
    draw: (n, i = 1, f = 0, fi = 0) => push(4, n, i, f, fi),
    drawIndexedIndirect: (b, o) => push(5, b, o),
    drawIndirect: (b, o) => push(6, b, o),
  };
  const RP = new Proxy(R, {
    get: (o, k) =>
      o[k] ||
      (typeof k === 'symbol' || k === 'then'
        ? undefined
        : () => {
            odd = true;
          }),
  });
  const issue = (p, r) => {
    switch (r[0]) {
      case 1:
        p.setBindGroup(r[1], r[2]);
        break;
      case 7:
        p.setBindGroup(r[1], r[2], r[3]);
        break;
      case 8:
        if (r[4] !== undefined) p.setVertexBuffer(r[1], r[2], r[3], r[4]);
        else p.setVertexBuffer(r[1], r[2], r[3] || 0);
        break;
      case 2:
        if (r[4] !== undefined) p.setIndexBuffer(r[1], r[2], r[3], r[4]);
        else p.setIndexBuffer(r[1], r[2], r[3] || 0);
        break;
      case 3:
        p.drawIndexed(r[1], r[2], r[3], r[4], r[5]);
        break;
      case 4:
        p.draw(r[1], r[2], r[3], r[4]);
        break;
      case 5:
        p.drawIndexedIndirect(r[1], r[2]);
        break;
      case 6:
        p.drawIndirect(r[1], r[2]);
        break;
    }
  };
  const play = (p, pick) => {
    let on = false,
      bound = null;
    for (let i = 0; i < nrec; i++) {
      const r = rec[i];
      if (r[0] === 0) {
        const q = pick(r[1]);
        on = !!q;
        if (q && q !== bound) {
          p.setPipeline(q);
          bound = q;
        }
      } else if (r[0] < 3 || r[0] > 6 || on) issue(p, r);
    }
  };
  const clients = (p, sc, X) => {
    if (X)
      for (const { cl, f } of X.live) {
        if (cl.dead) continue;
        p.setBindGroup(0, sc.g0);
        p.setBindGroup(1, cl.x.g1);
        try {
          cl.api.draw(p, 'shade', f);
        } catch (err) {
          cl.dead = true;
          console.error(`lodstall: ${cl.name}: ` + (err.stack || err));
        }
      }
  };
  const open = (e, sc, col, dep, clear) => {
    const p = e.beginRenderPass({
      colorAttachments: [
        clear
          ? { view: col, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }
          : { view: col, loadOp: 'load', storeOp: 'store' },
      ],
      depthStencilAttachment: { view: dep, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, sc.g0);
    p.setBindGroup(1, sc.g1);
    return p;
  };
  function rest(e, sc, fc, cull, RT, L) {
    if (!gen || !set || !gen.fwd.size) return false;
    if (!(X && X.pick === pick ? ok : check())) return false;
    nrec = 0;
    odd = false;
    if (fc) set.svReplay(RP, fc, cull, G.pS);
    clients(RP, sc, L);
    if (odd || !nrec) return false;
    for (let i = 0; i < nrec; i++) {
      const c = rec[i][0];
      if (c === 0) break;
      if (c > 2 && c < 7) return false;
    }
    const A = gen.fwd;
    let two = false,
      any = false;
    for (let i = 0; i < nrec; i++)
      if (rec[i][0] === 0) {
        const m = A.get(rec[i][1]);
        if (m) {
          any = true;
          if (m.length > 1) two = true;
        }
      }
    if (!any) return false;
    const p = e.beginRenderPass({
      colorAttachments: [{ view: RT.col, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, sc.g0);
    p.setBindGroup(1, sc.g1);
    play(p, (q) => {
      const m = A.get(q);
      return m ? m[0] : q;
    });
    if (two)
      play(p, (q) => {
        const m = A.get(q);
        return m && m[1] ? m[1] : null;
      });
    p.end();
    return true;
  }
  return {
    ahead,
    rest,
    start,
    finish,
    info,
    dispose() {
      dead = true;
      if (Q.cur && Q.cur.info === info) Q.cur = null;
      if (st.__sv && st.__sv.info === info) st.__sv = null;
    },
  };
}
