import { gpuMesh } from './pack.js';
import { readVerts, readIndex, ahead } from './codec.js';

const sees = (pl, x, y, z, R) => {
  for (let k = 0; k < pl.length; k++) {
    const p = pl[k];
    if (p[0] * x + p[1] * y + p[2] * z + p[3] < -R) return false;
  }
  return true;
};

let scratchI = null;
const listRoom = (n) => {
  if (!scratchI || scratchI.length < n) scratchI = new Uint32Array(Math.ceil(n * 1.25) + 3);
  return scratchI;
};
function dynList(r, D, g) {
  const gl = r.gl;
  let cur = gl.createBuffer();
  const L = {
    m: D.over(g, cur, 0, 0, null),
    cpu: null,
    n: 0,
    size: 0,
    put(src, f, n) {
      this.cpu.set(src.subarray(f, f + n), this.n);
      this.n += n;
    },
    send() {
      this.m.indexCount = this.n;
      this.m.drawRange[1] = this.n;
      if (!this.n) {
        this.cpu = null;
        return;
      }
      const old = cur,
        buf = (cur = gl.createBuffer());
      this.m.vlodBuf = buf;
      r.state.bindVAO(null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.cpu, gl.STATIC_DRAW, 0, this.n);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.deleteBuffer(old);
      this.cpu = null;
    },
    free() {
      gl.deleteBuffer(cur);
    },
  };
  return L;
}

function runs(P, I, n, size = 1536 * 3) {
  const out = [];
  for (let f = 0; f < n; f += size) {
    const e = Math.min(n, f + size);
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let t = f; t < e; t++) {
      const i = I[t] * 3,
        x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    out.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, f, e - f]);
  }
  return out;
}

function pool(r, GpuMesh, D, kind, cap, pre) {
  const ws = kind.stride / 4,
    all = [];
  let scratch = null;
  const P = {
    cap,
    used: 0,
    sent: 0,
    evicted: 0,
    frame: 0,
    all,
    drop(B) {
      for (const p of B.pages) {
        B.A.at[p] = -1;
        B.A.in[p] = null;
      }
      P.used -= B.n;
      P.evicted += B.pages.length;
      B.dl.free();
      B.g.dispose();
      all.splice(all.indexOf(B), 1);
      B.A.batches.splice(B.A.batches.indexOf(B), 1);
      B.A.epoch = -1;
    },
    last(B) {
      let m = -1;
      for (const p of B.pages) if (B.A.seen[p] > m) m = B.A.seen[p];
      return m;
    },
    make(n) {
      const old = all
        .map((B) => [P.last(B), B])
        .filter((x) => x[0] < P.frame)
        .sort((a, b) => a[0] - b[0]);
      for (const [, B] of old) {
        if (P.used + n <= cap) return true;
        P.drop(B);
      }
      return P.used + n <= cap;
    },
    load(A, pages) {
      const G = A.N.pages;
      let n = 0;
      for (const p of pages) n += G.tab[p * 4 + 1];
      if (!n) return;
      if (!scratch || scratch.length < n * ws) scratch = new Uint32Array(Math.ceil(n * ws * 1.25));
      const B = { A, pages, n, g: null, dl: null };
      let at = 0;
      for (const p of pages) {
        const v0 = G.tab[p * 4],
          k = G.tab[p * 4 + 1],
          got = pre.peek(A.id0 + p);
        if (got) scratch.set(got.V, at * ws);
        else readVerts(G.data, v0, k, ws, scratch, at * ws);
        A.at[p] = at;
        A.in[p] = B;
        at += k;
      }
      B.g = gpuMesh(
        r,
        GpuMesh,
        { stride: kind.stride, wide: kind.wide, tangents: kind.tangents, n, data: scratch.subarray(0, n * ws) },
        'finegeo.batch',
        A.g0.bounds,
      );
      B.dl = dynList(r, D, B.g);
      all.push(B);
      A.batches.push(B);
      P.used += n;
      P.sent += n * kind.stride;
    },
    trim() {
      scratch = null;
    },
  };
  return P;
}

export async function installClusters(ctrl, built, S) {
  const r = ctrl.renderer,
    vl = ctrl.vlod,
    gl = r.gl,
    D = vl.inner.D;
  const { GpuMesh } = await globalThis.__wmImp('./engine/mesh.js');
  const sel = vl.inner.sel,
    I = vl.inner;
  const { viewOf } = await globalThis.__wmImp('./vlod/select.js');
  const live = [];
  let total = 0,
    kind = null;
  for (const N of built.nodes) {
    const node = r.scene.find(N.node);
    const g0 = node && node.mesh;
    if (!g0 || !g0.buffers || g0.vertexCount !== N.verts || g0.indexCount !== N.count0) {
      S.missed.push(N.node);
      continue;
    }
    const P0 = new Float32Array(g0.vertexCount * 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, g0.buffers.positions.buf);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 0, P0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    if (
      Math.abs(P0[0] - N.sig[0]) > 0.01 ||
      Math.abs(P0[1] - N.sig[1]) > 0.01 ||
      Math.abs(P0[P0.length - 1] - N.sig[2]) > 0.01
    ) {
      S.missed.push(N.node);
      continue;
    }
    const M = node.worldMatrix;
    if (Math.abs(M[12]) + Math.abs(M[13]) + Math.abs(M[14]) > 1e-6 || Math.abs(M[0] - 1) > 1e-6) {
      S.missed.push(N.node);
      continue;
    }
    kind ||= N.pages;
    if (N.pages.stride !== kind.stride) {
      S.missed.push(N.node);
      continue;
    }
    const L = N.levels,
      st = N.stride,
      T = N.tab,
      np = N.count * L;
    let fine = 0,
      baseT = 0;
    for (let i = 0; i < N.count; i++) {
      fine += T[i * st + 5];
      baseT += T[i * st + 5 + L * 3];
    }
    total += N.pages.n;
    const rest = runs(P0, N.base, N.restN);
    live.push({
      N,
      node,
      g0,
      fine: fine / 3,
      baseT: baseT / 3,
      pick: new Int8Array(N.count).fill(-2),
      want: new Int8Array(N.count),
      al: new Float32Array(N.count),
      at: new Int32Array(np).fill(-1),
      in: new Array(np).fill(null),
      batches: [],
      seen: new Int32Array(np),
      rest,
      cut: new Uint8Array(rest.length).fill(2),
      on: false,
      tris: 0,
      hist: new Int32Array(L + 1),
      epoch: -1,
    });
  }
  const out = { live, bytes: 0, cpuBytes: 0, pool: null, dispose() {} };
  if (!live.length) return out;
  const cap = Math.min(total, Math.floor(((S.poolMB || 80) * 1e6) / kind.stride));
  const pre = ahead();
  let ids = 0;
  for (const A of live) {
    A.id0 = ids;
    ids += A.N.count * A.N.levels;
  }
  const P = pool(r, GpuMesh, D, kind, cap, pre);
  let lists = 0;
  out.pool = P;
  Object.defineProperty(out, 'bytes', { get: () => lists + P.used * kind.stride });
  for (const A of live) {
    out.cpuBytes += A.N.pages.data.byteLength;
    A.bl = dynList(r, D, A.g0);
    lists += A.N.base.length * 4;
  }
  let epoch = 0,
    lastKey = '',
    lastShot = null,
    kept = null,
    keptK = 1;
  const choose = (A, i, k) => {
    const N = A.N,
      L = N.levels,
      o = i * N.stride,
      al = A.al[i] * k;
    let l = 0;
    while (l < L && N.tab[o + 6 + l * 3] <= al) l++;
    const was = A.pick[i];
    if (was >= 0 && was !== l && A.on && !S.exact) {
      if (was < l && N.tab[o + 6 + was * 3] > al * 0.85) l = was;
      else if (was > l && N.tab[o + 6 + (was - 1) * 3] <= al * 1.1) l = was;
    }
    return l;
  };
  const need = (k, fixed) => {
    let v = 0,
      t = 0;
    for (const A of live) {
      if (!A.use) continue;
      const L = A.N.levels,
        tab = A.N.pages.tab;
      for (let i = 0; i < A.N.count; i++) {
        let l = A.want[i];
        if (l === 100) l = fixed ? 0 : choose(A, i, k);
        A.next[i] = l;
        if (l >= 0 && l < L) {
          const p = (i * L + l) * 4;
          v += tab[p + 1];
          t += tab[p + 3];
        }
      }
    }
    return [v, t / 3];
  };
  for (const A of live) A.next = new Int8Array(A.N.count);
  const plans = new Map();
  const foot = (v, x, y, z, R) => Math.max(Math.hypot(x - v.eye[0], y - v.eye[1], z - v.eye[2]) - R * 0.6, 1) / v.ppu;
  const planOf = (id, h) => {
    const k = (I.cuts || []).find((q) => q.id === id);
    if (!k || !I.camAt) return null;
    let p = plans.get(id);
    if (p && p.h === h) return p;
    const V = [];
    for (let i = 0; i < 7; i++) {
      const t = k.t0 + (k.t1 - k.t0) * (0.005 + (0.99 * i) / 6),
        cam = I.camAt(t);
      if (!cam) return null;
      const v = viewOf(cam, h);
      try {
        v.lens.blur = v.blur = I.blurOf(cam, t);
      } catch (e) {
        v.lens.blur = null;
      }
      V.push(v);
    }
    p = { h, of: new Map() };
    for (const A of live) {
      const N = A.N,
        T = N.tab,
        mm = new Float32Array(N.count).fill(Infinity),
        al = new Float32Array(N.count).fill(Infinity);
      for (let i = 0; i < N.count; i++) {
        const o = i * N.stride,
          x = T[o],
          y = T[o + 1],
          z = T[o + 2],
          R = T[o + 3];
        for (const v of V) {
          if (!sees(v.planes || [], x, y, z, R * 1.15 + 20)) continue;
          const f = foot(v, x, y, z, R);
          mm[i] = Math.min(mm[i], f);
          al[i] = Math.min(al[i], f * sel.blurAt(v.lens, x, y, z, R));
        }
      }
      const cut = Uint8Array.from(A.rest, (q) =>
        V.some((v) => sees(v.planes || [], q[0], q[1], q[2], q[3] * 1.15 + 20)) ? 1 : 0,
      );
      p.of.set(A, { mm, al, cut });
    }
    plans.set(id, p);
    return p;
  };
  const select = (c) => {
    const v = c.view,
      E = v.eye,
      pl = v.planes || [];
    const here = S.share ? S.share() : null,
      far = (here && S.wideTau && S.wideTau[here]) || 1;
    const fixed = c.fixed != null || c.full;
    const plan = here && !fixed && !v.ortho ? planOf(here, v.height || 1080) : null;
    let key = plan
      ? 'plan,' + here + ',' + plan.h
      : E[0] +
        ',' +
        E[1] +
        ',' +
        E[2] +
        ',' +
        v.ppu +
        ',' +
        c.fixed +
        ',' +
        c.full +
        ',' +
        c.shot +
        ',' +
        here +
        ',' +
        (pl[0] ? pl[0][0] + ',' + pl[0][2] : '');
    let tk = '';
    for (const f of fams) tk += ',' + S.tau(f);
    key += tk;
    if (key === lastKey && !S.dirty) {
      follow();
      return;
    }
    const roam = !plan && !fixed && !S.exact && !v.ortho && v.lens && v.lens.fwd;
    if (roam) {
      const W = v.lens.fwd,
        now = performance.now(),
        D0 = (v.cam && v.cam.focusDistance) || 500;
      if (kept && kept.tk === tk && !S.dirty) {
        const moved = Math.hypot(E[0] - kept.e[0], E[1] - kept.e[1], E[2] - kept.e[2]) / Math.min(D0, kept.d);
        const turned = 1 - (W[0] * kept.w[0] + W[1] * kept.w[1] + W[2] * kept.w[2]),
          zoom = Math.abs(Math.log(v.ppu / kept.ppu));
        const inside = moved < 0.25 && turned < 0.004 && zoom < 0.2;
        if (inside && (now - kept.t < 400 || (moved < 0.08 && turned < 0.001 && zoom < 0.06))) return;
      }
      kept = { e: [E[0], E[1], E[2]], w: [W[0], W[1], W[2]], ppu: v.ppu, d: D0, t: now, tk };
    } else kept = null;
    const pad = (x, y, z, R) => (roam ? R * 1.1 + 0.3 * Math.hypot(x - E[0], y - E[1], z - E[2]) + 10 : R * 1.05 + 2);
    lastKey = key;
    S.dirty = false;
    if (c.shot !== lastShot) {
      lastShot = c.shot;
      for (const A of live)
        if (A.on) {
          A.on = false;
          A.epoch = -1;
        }
    }
    P.frame++;
    for (const A of live) {
      const N = A.N,
        L = N.levels,
        st = N.stride,
        T = N.tab,
        tau = S.tau(N.fam);
      A.use = (tau < Infinity && !(S.rest && S.rest.includes(c.shot))) || c.fixed != null;
      if (!A.use) continue;
      const reach = S.reach(N.fam),
        gain = (S.gain[N.fam] || 1) / (S.force != null ? 1 : far);
      if (plan) {
        const Q = plan.of.get(A);
        A.pick.fill(-2);
        for (let i = 0; i < N.count; i++) {
          if (Q.mm[i] === Infinity) A.want[i] = -1;
          else if (Q.mm[i] > reach) A.want[i] = L;
          else {
            A.want[i] = 100;
            A.al[i] = (Q.al[i] * tau) / gain;
          }
        }
        continue;
      }
      for (let i = 0; i < N.count; i++) {
        const o = i * st,
          x = T[o],
          y = T[o + 1],
          z = T[o + 2],
          R = T[o + 3];
        if (!sees(pl, x, y, z, pad(x, y, z, R))) {
          A.want[i] = -1;
          continue;
        }
        if (c.fixed != null) {
          A.want[i] = Math.min(c.fixed, L);
          continue;
        }
        if (c.full) {
          A.want[i] = 100;
          A.al[i] = 0;
          continue;
        }
        const mm = Math.max(Math.hypot(x - E[0], y - E[1], z - E[2]) - R * 0.6, 1) / v.ppu;
        if (mm > reach) {
          A.want[i] = L;
          continue;
        }
        A.want[i] = 100;
        A.al[i] = (mm * tau * (v.lens ? sel.blurAt(v.lens, x, y, z, R) : 1)) / gain;
      }
    }
    let k = 1,
      [nv, nt] = need(k, c.full);
    const most = (here && S.wideTau && S.wideTau[here] && S.wideTris) || (!here && S.freeTris) || S.maxTris || 3e6,
      over = () => nv > cap * 0.95 || nt > most;
    if (!fixed && over()) {
      let lo = 1,
        hi = 1.3;
      for (let n = 0; n < 12; n++) {
        [nv, nt] = need(hi, false);
        if (!over()) break;
        lo = hi;
        hi *= 1.3;
      }
      for (let n = 0; n < 4; n++) {
        const m = (lo + hi) / 2;
        [nv, nt] = need(m, false);
        if (over()) lo = m;
        else hi = m;
      }
      k = hi;
      [nv, nt] = need(k, false);
    }
    if (roam) {
      if (k < keptK && k > keptK / 1.3) {
        k = keptK;
        [nv, nt] = need(k, false);
      }
      keptK = k;
    } else keptK = 1;
    S.fit = k;
    for (const A of live)
      if (A.use)
        for (let i = 0; i < A.N.count; i++) {
          const l = A.next[i];
          if (l >= 0 && l < A.N.levels) A.seen[i * A.N.levels + l] = P.frame;
        }
    for (const A of live) {
      if (!A.use) continue;
      const L = A.N.levels,
        tab = A.N.pages.tab;
      let miss = [],
        n = 0,
        have = 0;
      for (let i = 0; i < A.N.count; i++) {
        const l = A.next[i];
        if (l < 0 || l >= L) continue;
        const p = i * L + l;
        have += tab[p * 4 + 1];
        if (A.at[p] < 0) {
          miss.push(p);
          n += tab[p * 4 + 1];
        }
      }
      if (!n) continue;
      if (A.batches.length >= (plan ? (S.exact ? 1 : 2) : 6) || !P.make(n)) {
        for (const B of A.batches.slice()) P.drop(B);
        miss = [];
        for (let i = 0; i < A.N.count; i++) {
          const l = A.next[i];
          if (l >= 0 && l < L) miss.push(i * L + l);
        }
        if (!P.make(have)) {
          for (const B of P.all.slice())
            if (B.A !== A) {
              let live1 = 0;
              for (const p of B.pages) if (B.A.seen[p] === P.frame) live1 += B.A.N.pages.tab[p * 4 + 1];
              if (live1 < B.n * 0.5) {
                const O = B.A,
                  keep = B.pages.filter((p) => O.seen[p] === P.frame);
                P.drop(B);
                P.load(O, keep);
              }
              if (P.used + have <= cap) break;
            }
        }
      }
      P.load(A, miss);
    }
    for (const A of live) {
      const N = A.N,
        L = N.levels,
        st = N.stride,
        T = N.tab,
        tab = N.pages.tab;
      if (!A.use) {
        A.on = false;
        A.tris = 0;
        continue;
      }
      let dirty = A.epoch !== epoch,
        any = false,
        n = 0;
      A.hist.fill(0);
      for (let i = 0; i < N.count; i++) {
        const l = A.next[i];
        if (l >= 0) {
          A.hist[l]++;
          if (l < L) {
            any = true;
            n += tab[(i * L + l) * 4 + 3];
          }
        }
        if (A.pick[i] !== l) {
          A.pick[i] = l;
          dirty = true;
        }
      }
      if (!any) {
        A.on = false;
        A.tris = 0;
        A.epoch = -1;
        continue;
      }
      const Q = plan && plan.of.get(A);
      for (let i = 0; i < A.rest.length; i++) {
        const q = A.rest[i],
          s = Q ? Q.cut[i] : sees(pl, q[0], q[1], q[2], pad(q[0], q[1], q[2], q[3])) ? 1 : 0;
        if (A.cut[i] !== s) {
          A.cut[i] = s;
          dirty = true;
        }
      }
      if (dirty) {
        A.epoch = epoch;
        A.bl.n = 0;
        let all = N.base.length;
        for (const B of A.batches) {
          B.dl.n = 0;
          B.want = 0;
        }
        for (let i = 0; i < N.count; i++) {
          const l = A.pick[i];
          if (l >= 0 && l < L) {
            const p = i * L + l;
            A.in[p].want += tab[p * 4 + 3];
            all += tab[p * 4 + 3];
          }
        }
        const C = listRoom(all);
        let o1 = N.base.length;
        A.bl.cpu = C;
        for (const B of A.batches) {
          B.dl.cpu = C.subarray(o1, o1 + B.want);
          o1 += B.want;
        }
        for (let i = 0; i < A.rest.length; i++) if (A.cut[i]) A.bl.put(N.base, A.rest[i][4], A.rest[i][5]);
        for (let i = 0; i < N.count; i++) {
          const l = A.pick[i],
            o = i * st;
          if (l < 0) continue;
          if (l < L) {
            const p = i * L + l,
              d = A.in[p].dl;
            const got = pre.take(A.id0 + p),
              c1 = tab[p * 4 + 3],
              off = A.at[p];
            if (got) {
              const s = got.I,
                o = d.cpu;
              for (let e = 0, q = d.n; e < c1; e++) o[q + e] = s[e] + off;
            } else readIndex(N.pages.data, tab[p * 4 + 2], c1, d.cpu, d.n, off);
            d.n += c1;
          } else A.bl.put(N.base, T[o + 4 + L * 3], T[o + 5 + L * 3]);
        }
        for (const B of A.batches) B.dl.send();
        A.bl.send();
        A.n = n;
        S.uploads++;
      }
      A.on = true;
      A.tris = (A.n + A.bl.n) / 3;
    }
    P.trim();
    scratchI = null;
    if (here && !fixed && !v.ortho) {
      if (here !== preFor) {
        preFor = here;
        preH = v.height || 1080;
        if (!(preNext && S.rest && S.rest.includes(here))) {
          pre.clear();
          preNext = null;
          preDue = true;
        }
      }
    } else if (preFor) {
      preFor = preNext = null;
      preDue = false;
      pre.stop();
    }
  };
  let preDue = false,
    preH = 1080,
    preNext = null;
  const follow = () => {
    if (!preDue) return;
    const k = (I.cuts || []).find((q) => q.id === preFor),
      t = I.S ? I.S.t : ctrl.time;
    if (!k || t < k.t0 + (k.t1 - k.t0) * 0.3) return;
    preDue = false;
    const here = preFor;
    preTimer = setTimeout(() => {
      preTimer = 0;
      if (!dead && preFor === here)
        try {
          prepare(here, preH);
        } catch (e) {
          pre.clear();
        }
    }, 0);
  };
  let preFor = null,
    preTimer = 0;
  const prepare = (here, h) => {
    const cuts = I.cuts || [],
      at = cuts.findIndex((q) => q.id === here);
    if (at < 0) return;
    let next = null;
    for (let i = 1; i < cuts.length; i++) {
      const id = cuts[(at + i) % cuts.length].id;
      if (!(S.rest && S.rest.includes(id))) {
        next = id;
        break;
      }
    }
    const plan = next && planOf(next, h);
    if (!plan) return;
    const far = (S.wideTau && S.wideTau[next]) || 1,
      most = (S.wideTau && S.wideTau[next] && S.wideTris) || S.maxTris || 3e6;
    const C = ctrl.finegeo && ctrl.finegeo.budget,
      pick = [];
    let q = null;
    if (C && !C.hold && C.plan && C.plan.shots && C.b && C.b.q != null) {
      const at0 = (id) => {
        const s = C.plan.shots.find((x) => x.name === id);
        return s && s.keys && s.keys[0] ? s.keys[0].q : null;
      };
      const a = at0(here),
        b = at0(next);
      if (a != null && b != null) q = Math.max(-1, Math.min(1, b + C.b.q - a));
    }
    for (const A of live) {
      const N = A.N,
        L = N.levels,
        Q = plan.of.get(A);
      let tau = S.tau(N.fam),
        reach = S.reach(N.fam);
      if (q != null) {
        const was = S.q[N.fam];
        S.q[N.fam] = q;
        tau = S.tau(N.fam);
        reach = S.reach(N.fam);
        S.q[N.fam] = was;
      }
      if (!(tau < Infinity)) continue;
      const gain = (S.gain[N.fam] || 1) / (S.force != null ? 1 : far),
        lv = new Int8Array(N.count),
        al = new Float32Array(N.count);
      for (let i = 0; i < N.count; i++) {
        if (Q.mm[i] === Infinity) lv[i] = -1;
        else if (Q.mm[i] > reach) lv[i] = L;
        else {
          lv[i] = 100;
          al[i] = (Q.al[i] * tau) / gain;
        }
      }
      pick.push({ A, lv, al });
    }
    const level = (A, i, a) => {
      const N = A.N,
        o = i * N.stride;
      let l = 0;
      while (l < N.levels && N.tab[o + 6 + l * 3] <= a) l++;
      return l;
    };
    const over = (k) => {
      let nv = 0,
        nt = 0;
      for (const { A, lv, al } of pick) {
        const L = A.N.levels,
          tab = A.N.pages.tab;
        for (let i = 0; i < lv.length; i++)
          if (lv[i] === 100) {
            const l = level(A, i, al[i] * k);
            if (l < L) {
              nv += tab[(i * L + l) * 4 + 1];
              nt += tab[(i * L + l) * 4 + 3] / 3;
            }
          }
      }
      return nv > cap * 0.95 || nt > most;
    };
    let k = 1;
    if (over(1)) {
      let lo = 1,
        hi = 1.3;
      for (let n = 0; n < 12 && over(hi); n++) {
        lo = hi;
        hi *= 1.3;
      }
      for (let n = 0; n < 4; n++) {
        const m = (lo + hi) / 2;
        if (over(m)) lo = m;
        else hi = m;
      }
      k = hi;
    }
    const jobs = [],
      ws = kind.stride / 4;
    let bytes = 0;
    for (const { A, lv, al } of pick) {
      const G = A.N.pages,
        L = A.N.levels,
        tab = G.tab;
      for (let i = 0; i < lv.length; i++) {
        if (lv[i] !== 100) continue;
        const l = level(A, i, al[i] * k);
        if (l >= L) continue;
        const p = (i * L + l) * 4,
          n = tab[p + 1],
          m = tab[p + 3];
        if (!n) continue;
        bytes += (n * ws + m) * 4;
        if (bytes > 64e6) break;
        const end = p + 4 < tab.length ? tab[p + 4] : G.data.length;
        jobs.push({ id: A.id0 + i * L + l, S: G.data.slice(tab[p], end), split: tab[p + 2] - tab[p], n, W: ws, m });
      }
    }
    preNext = next;
    pre.ask(jobs);
  };
  const fams = [...new Set(live.map((a) => a.N.fam))];
  let dead = false;
  await vl.register('fine', {
    id: 'clusters',
    early: true,
    always: true,
    levels: [{ name: 'fine', error: 0, triangles: 0 }],
    bounds: [0, 0, 0, 1],
    base: 0,
    fade: false,
    apply(c) {
      if (!dead)
        try {
          select(c);
        } catch (e) {
          dead = true;
          for (const A of live) {
            A.on = false;
            A.tris = 0;
          }
          console.warn('[finegeo] clusters: ' + e.message);
        }
      return 0;
    },
    show(on) {
      if (!on) {
        kept = null;
        for (const A of live) {
          A.on = false;
          A.tris = 0;
          lastKey = '';
        }
      }
    },
  });
  for (const A of live.slice()) {
    const N = A.N,
      b = A.g0.bounds;
    const desc = {
      id: N.key.replace('|', '-'),
      node: A.node,
      levels: [
        { name: 'fine', error: 0, triangles: A.fine + N.restN / 3 },
        { name: 'base', error: 1e6, triangles: N.count0 / 3 },
      ],
      bounds: [b.center[0], b.center[1], b.center[2], b.radius],
      base: N.count0 / 3,
      fade: false,
      always: true,
      apply() {
        return A.on ? { drawn: A.tris, level: 0 } : { active: false, drawn: 0, level: 1 };
      },
      draw(give, it, pass) {
        if (!A.on || (pass !== 'main' && pass !== 'prepass')) return false;
        give(A.bl.m);
        for (const B of A.batches) if (B.dl.n) give(B.dl.m);
      },
    };
    const got = await vl.register('fine', desc);
    if (!got) {
      live.splice(live.indexOf(A), 1);
      S.missed.push(N.node);
    }
  }
  out.dispose = () => {
    dead = true;
    clearTimeout(preTimer);
    pre.stop();
    for (const B of P.all.slice()) P.drop(B);
    for (const A of live) {
      A.on = false;
      A.bl.free();
    }
  };
  r.state.reset();
  return out;
}
