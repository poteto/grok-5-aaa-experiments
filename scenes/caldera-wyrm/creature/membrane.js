import { BONES, BI, WING, WING2D } from './rig.js';
import { add, sub, mul, mad, norm, len, dot, cross, mix3, lerp, clamp, ss, noise1 } from './m.js';
import { aero, NA } from './phys-aero.js';

const M = (a, s) => [a[0] * s, a[1], a[2]];

function flankProbe(body) {
  return (c, dir, fallback) => {
    if (!body) return mad(c, dir, fallback);
    let best = 0;
    const P = body.pos;
    for (let i = 0; i < body.count; i++) {
      const x = P[i * 3] - c[0],
        y = P[i * 3 + 1] - c[1],
        z = P[i * 3 + 2] - c[2];
      const a = x * dir[0] + y * dir[1] + z * dir[2];
      if (a < 0 || a > fallback * 1.8) continue;
      const px = x - dir[0] * a,
        py = y - dir[1] * a,
        pz = z - dir[2] * a;
      if (px * px + py * py + pz * pz < 0.06 && a > best) best = a;
    }
    return mad(c, dir, (best > 0.1 ? best : fallback) * 0.9);
  };
}

export function buildMembrane(body, hasTears, tissue, preMem) {
  let probe = preMem?.flanks ? null : flankProbe(body);
  const panels = [];
  const anchors = [];
  const sinkOf = (p, b) => {
    const si = b >= BI.humerusR ? 1 : 0,
      q = si ? BI.wristR : BI.wristL,
      B = BONES[b],
      d = sub(B.tail, B.head),
      u = dot(sub(p, B.head), d) / dot(d, d);
    if (b === q - 1) return [32 + si, ss(0, 1, u)];
    if (b > q + 1 && b <= q + 13 && (b - q - 2) % 3 === 0) return [32 + si, 1 - ss(0.1, 1, u)];
    if (B.name.startsWith('shin')) return [30 + si, ss(0, 1, u)];
    return [30, 0];
  };
  const anchor = (p, b0, b1 = b0, w = 0) => {
    anchors.push({ p, b0, b1, w, sink: sinkOf(p, b0) });
    return anchors.length - 1;
  };
  ['L', 'R'].forEach((s, si) => {
    const k = si ? 1 : -1,
      id = (n) => BI[n + s];
    const { S, E, W, F } = WING;
    const A = (p, b0, b1, w) => anchor(M(p, k), b0, b1, w);
    const D = WING2D;
    const rail = (nodes) => ({ nodes, cum: cumLen(nodes.map((n) => n.uv)) });
    const fingerRail = (i) => {
      const ids = ['a', 'b', 'c'].map((c) => id(`f${i + 1}${c}`));
      const pts = [W, ...F[i]],
        uv = [D.W, ...D.F[i]],
        nodes = [];
      for (let j = 0; j < 3; j++)
        for (let q = 0; q < 4; q++) {
          const u = q / 4;
          nodes.push({
            a: q === 0 && j ? A(pts[j], ids[j], ids[j - 1], 0.5) : A(mix3(pts[j], pts[j + 1], u), ids[j]),
            uv: [lerp(uv[j][0], uv[j + 1][0], u), lerp(uv[j][1], uv[j + 1][1], u)],
          });
        }
      nodes.push({ a: A(pts[3], ids[2]), uv: uv[3] });
      return rail(nodes);
    };
    const S3 = A(S, id('humerus'), BI.chest, 0.5);
    const armNodes = [];
    for (let q = 0; q <= 4; q++) {
      const u = q / 4;
      armNodes.push({
        a: q ? A(mix3(S, E, u), id('humerus'), id('forearm'), q === 4 ? 0.5 : 0) : S3,
        uv: [lerp(D.S[0], D.E[0], u), lerp(D.S[1], D.E[1], u)],
      });
    }
    for (let q = 1; q <= 6; q++) {
      const u = q / 6;
      armNodes.push({ a: A(mix3(E, W, u), id('forearm')), uv: [lerp(D.E[0], D.W[0], u), lerp(D.E[1], D.W[1], u)] });
    }
    const arm = rail(armNodes);
    const F4 = [0, 1, 2, 3].map(fingerRail);
    const bone = (n) => BONES[id(n)];
    const th = bone('thigh'),
      sh = bone('shin');
    const fl = preMem?.flanks ? preMem.flanks.fl : probe([0, 0.45, 0.2], [1, 0, 0], 1.15);
    const hp = preMem?.flanks ? preMem.flanks.hp : probe([0.5, 0.2, 2.25], norm([1, 0.2, 0]), 1.0);
    const mid3 = mix3(th.head, th.tail, 0.45);
    const kn = add(mix3(th.head, th.tail, 0.9), [-0.1, 0.15, 0.2]);
    const an = add(mix3(sh.head, sh.tail, 0.35), [-0.05, 0.05, 0.15]);
    const inner = rail([
      { a: S3, uv: D.S },
      { a: A([S[0] - 0.1, S[1] - 0.25, -1.0], BI.chest), uv: [lerp(D.S[0], D.flank[0], 0.5), -0.9] },
      { a: A(fl, BI.spine), uv: D.flank },
      { a: A(hp, BI.pelvis, id('thigh'), 0.4), uv: D.hip },
      {
        a: A(add([Math.abs(mid3[0]), mid3[1], mid3[2]], [0.25, 0.1, 0.45]), id('thigh')),
        uv: [lerp(D.hip[0], D.knee[0], 0.5), lerp(D.hip[1], D.knee[1], 0.5)],
      },
      { a: A([Math.abs(kn[0]), kn[1], kn[2]], id('thigh'), id('shin'), 0.5), uv: D.knee },
      { a: A([Math.abs(an[0]), an[1], an[2]], id('shin')), uv: D.ankle },
    ]);
    const na = A([0.75, 0.6, -3.0], BI.neck1, BI.chest, 0.8);
    const proIn = rail([
      { a: na, uv: D.neckAttach },
      { a: A(mix3(S, E, 0.5), id('humerus')), uv: [lerp(S[0], E[0], 0.5), lerp(S[2], E[2], 0.5)] },
      ...armNodes.slice(4),
    ]);
    for (let i = 0; i < 3; i++)
      panels.push({ si, kind: 0, nu: 22, nv: 26, L: F4[i], R: F4[i + 1], sc: D.scallop[i], ctr: D.W, pid: i });
    panels.push({
      si,
      kind: 1,
      nu: 30,
      nv: 26,
      L: inner,
      R: F4[3],
      T: arm,
      sc: D.scallop[3],
      ctr: [(D.E[0] + D.hip[0]) / 2, (D.E[1] + D.hip[1]) / 2],
      pid: 3,
    });
    panels.push({
      si,
      kind: 2,
      nu: 6,
      nv: 16,
      L: proIn,
      pid: 4,
      S: S3,
      bow: edgeDir(D.neckAttach, D.W, D.propatagium),
      bowAt: (() => {
        const e = [D.W[0] - D.neckAttach[0], D.W[1] - D.neckAttach[1]],
          l2 = e[0] ** 2 + e[1] ** 2,
          q = [D.propatagium[0] - D.neckAttach[0], D.propatagium[1] - D.neckAttach[1]];
        return { at: (q[0] * e[0] + q[1] * e[1]) / l2, depth: Math.abs(q[0] * e[1] - q[1] * e[0]) / l2 };
      })(),
    });
  });
  let count = 0,
    uvA,
    hems,
    indexArr;
  const st = preMem?.stat;
  if (st && st.hasTears === !!hasTears) {
    count = st.count;
    uvA = st.uvA;
    hems = st.hems.map((h) => ({ src: h.src, inn: h.inn, n: h.n, base: h.base, P: panels[h.pi] }));
    for (let pi = 0; pi < panels.length; pi++) {
      const P = panels[pi],
        d = st.panelData[pi];
      P.base = d.base;
      P.n = d.n;
      P.e2 = d.e2;
      P.eL = d.eL;
      P.rest = d.rest;
      P.w0 = d.w0;
      P.rl = d.rl;
      P.rr = d.rr;
      P.rt = d.rt;
      P.tab = d.tab;
      P.pl = d.pl;
      P.cr = d.cr;
      P.m2 = d.m2;
      P.T3 = new Float32Array((P.nu + 1) * 3);
    }
    const solid = (vi, inn) => {
      if (!tissue) return true;
      const L = tissue.layers[uvA[vi * 8 + 2]];
      for (const f of [0.15, 0.5, 1]) {
        const u = lerp(uvA[vi * 8], uvA[inn * 8], f),
          v = lerp(uvA[vi * 8 + 1], uvA[inn * 8 + 1], f),
          x = Math.min(tissue.w - 1, (u * tissue.w) | 0),
          y = Math.min(tissue.h - 1, (v * tissue.h) | 0);
        if (L[(y * tissue.w + x) * 4 + 3] < 128) return false;
      }
      return true;
    };
    const hemIdx = [];
    for (const h of hems)
      for (let i = 0; i < h.n - 1; i++) {
        if (solid(h.src + i, h.inn + i) && solid(h.src + i + 1, h.inn + i + 1))
          for (let r = 0; r < 2; r++) {
            const a = h.base + i * 3 + r;
            hemIdx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
          }
      }
    indexArr = new Uint32Array(st.panelIndex.length + hemIdx.length);
    indexArr.set(st.panelIndex, 0);
    indexArr.set(hemIdx, st.panelIndex.length);
  } else {
    const index = [];
    for (const P of panels) {
      P.base = count;
      P.n = (P.nu + 1) * (P.nv + 1);
      count += P.n;
      P.rest = new Float32Array(P.n * 2);
      if (P.kind < 2) {
        const a = P.L.nodes.at(-1).uv,
          b = P.R.nodes.at(-1).uv;
        P.e2 = edgeDir(a, b, P.ctr);
        P.eL = Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
    hems = [];
    for (const P of panels) {
      if (P.kind === 2) continue;
      const W1 = P.nu + 1,
        row = P.base + P.nv * W1;
      const h = { src: row, inn: row - W1, n: W1, base: count, P };
      count += W1 * 3;
      hems.push(h);
    }
    uvA = new Float32Array(count * 8);
    for (const P of panels) {
      let vi = P.base;
      for (let j = 0; j <= P.nv; j++)
        for (let i = 0; i <= P.nu; i++, vi++) {
          const u = i / P.nu,
            v = j / P.nv;
          const q = eval2D(P, u, v, hasTears);
          const bx = WING2D.box;
          uvA.set([(q[0] - bx[0]) / bx[2], (q[1] - bx[1]) / bx[3], P.si, u, v, P.pid, 0, 0], vi * 8);
          P.rest.set(q, (vi - P.base) * 2);
        }
      for (let j = 0; j < P.nv; j++)
        for (let i = 0; i < P.nu; i++) {
          const a = P.base + j * (P.nu + 1) + i,
            b = a + 1,
            c = a + P.nu + 1,
            d = c + 1;
          if (P.si) index.push(a, b, c, b, d, c);
          else index.push(a, c, b, b, c, d);
        }
      P.w0 = new Float32Array(P.nv + 1);
      for (let j = 0; j <= P.nv; j++) {
        const a = j * (P.nu + 1) * 2,
          b = a + P.nu * 2;
        P.w0[j] = Math.hypot(P.rest[a] - P.rest[b], P.rest[a + 1] - P.rest[b + 1]);
      }
      for (let j = 0; j <= P.nv; j++)
        for (let i = 0; i <= P.nu; i++) {
          const u = i / P.nu,
            w = P.w0[j];
          const dmin = P.kind === 2 ? (1 - u) * w : Math.min(u, 1 - u) * w;
          uvA[(P.base + j * (P.nu + 1) + i) * 8 + 6] = P.kind === 1 ? Math.min(dmin, (j / P.nv) * 6) : dmin;
        }
    }
    const solid = (vi, inn) => {
      if (!tissue) return true;
      const L = tissue.layers[uvA[vi * 8 + 2]];
      for (const f of [0.15, 0.5, 1]) {
        const u = lerp(uvA[vi * 8], uvA[inn * 8], f),
          v = lerp(uvA[vi * 8 + 1], uvA[inn * 8 + 1], f),
          x = Math.min(tissue.w - 1, (u * tissue.w) | 0),
          y = Math.min(tissue.h - 1, (v * tissue.h) | 0);
        if (L[(y * tissue.w + x) * 4 + 3] < 128) return false;
      }
      return true;
    };
    for (const h of hems)
      for (let i = 0; i < h.n; i++) {
        for (let r = 0; r < 3; r++)
          uvA.set(uvA.subarray((h.inn + i) * 8, (h.inn + i) * 8 + 8), (h.base + i * 3 + r) * 8);
        for (let r = 0; r < 3; r++) uvA[(h.base + i * 3 + r) * 8 + 6] = -1;
        if (i < h.n - 1 && solid(h.src + i, h.inn + i) && solid(h.src + i + 1, h.inn + i + 1))
          for (let r = 0; r < 2; r++) {
            const a = h.base + i * 3 + r;
            index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
          }
      }
    const loc = (r, x) => {
      const c = r.cum;
      let i = 0;
      while (i < c.length - 2 && c[i + 1] < x) i++;
      return [i * 3, (x - c[i]) / Math.max(1e-6, c[i + 1] - c[i])];
    };
    for (const P of panels) {
      P.rl = [];
      P.rr = [];
      P.rt = [];
      for (let j = 0; j <= P.nv; j++) {
        P.rl.push(...loc(P.L, j / P.nv));
        if (P.R) P.rr.push(...loc(P.R, j / P.nv));
        else P.rr.push(bowAt(P, j / P.nv));
      }
      if (P.T) for (let i = 0; i <= P.nu; i++) P.rt.push(...loc(P.T, i / P.nu));
      P.T3 = new Float32Array((P.nu + 1) * 3);
      P.tab = new Float32Array(P.n * 6);
      for (let j = 0; j <= P.nv; j++)
        for (let i = 0; i <= P.nu; i++) {
          const u = i / P.nu,
            v = j / P.nv,
            su = Math.max(0, Math.sin(Math.PI * u)),
            sc = Math.pow(su, 0.85);
          const free =
            P.kind === 1
              ? Math.pow(su, 0.9) * Math.sin(Math.PI * 0.8 * Math.pow(v, 0.65))
              : P.kind === 0
                ? Math.pow(su, 0.8) * Math.sin(Math.PI * 0.65 * Math.pow(v, 0.7))
                : su * Math.sin(Math.PI * v) * 0.5;
          const edge = P.kind < 2 ? ss(0.55, 1.0, v) * su : 0;
          const ph =
            u * (P.kind === 1 ? 17 : 9) +
            2.2 * Math.sin(v * 4.3 + P.pid * 2 + P.si) +
            1.1 * Math.sin(v * 9 + u * 3) +
            v * 2;
          const hang =
            P.kind === 1
              ? free * 0.5 * (0.7 + 0.5 * Math.sin(v * 7 + u * 3 + P.si))
              : P.kind === 0
                ? Math.pow(su, 0.6) *
                  ss(0.1, 0.6, v) *
                  [0.1, 0.22, 0.38][P.pid] *
                  (0.7 + 0.4 * Math.sin(v * 5 + P.pid * 2.1 + P.si * 2) + 0.4 * ss(0.6, 1, v))
                : 0;
          (P.pl || (P.pl = new Float32Array(P.n * 3))).set(pleat(P, u, v), (j * (P.nu + 1) + i) * 3);
          {
            const cr = noise1(
              u * (P.kind === 1 ? 7 : 3.5) + 0.8 * noise1(v * 2, P.pid + P.si * 9 + 40),
              P.pid * 3 + P.si + 50,
            );
            (P.cr || (P.cr = new Float32Array(P.n)))[j * (P.nu + 1) + i] =
              P.kind === 2 ? 0 : cr * Math.abs(cr) * 1.6 * free * (1.2 - 0.7 * v);
          }
          (P.m2 || (P.m2 = new Float32Array(P.n)))[j * (P.nu + 1) + i] =
            P.kind === 2
              ? 0
              : su * Math.sin(2 * Math.PI * v * 0.85) * (P.kind === 1 ? Math.cos(Math.PI * (u - 0.5)) : 1);
          P.tab.set(
            [
              P.kind === 0 ? sc * v * v : sc,
              free,
              edge * Math.min(1, P.w0[j] / 2 + 0.3),
              (Math.sin(ph) * 0.75 + Math.sin(ph * 1.9 + 1) * 0.25) *
                free *
                (P.kind === 2 ? 0.3 : P.kind === 1 ? 0.3 : 1),
              hang,
              -v * 9 + u * 4 + P.pid * 1.7 + P.si,
            ],
            (j * (P.nu + 1) + i) * 6,
          );
        }
    }
    indexArr = new Uint32Array(index);
  }
  tissue = probe = null;
  function at(R, L, j, o, w = 0) {
    const a = L[j * 2],
      f = L[j * 2 + 1];
    o[w] = R[a] + (R[a + 3] - R[a]) * f;
    o[w + 1] = R[a + 1] + (R[a + 4] - R[a + 1]) * f;
    o[w + 2] = R[a + 2] + (R[a + 5] - R[a + 2]) * f;
  }
  const nA = anchors.length,
    AP = new Float32Array(nA * 3);
  const rails = new Set();
  for (const P of panels)
    for (const r of [P.L, P.R, P.T])
      if (r) {
        rails.add(r);
        r.P3 = new Float32Array(r.nodes.length * 3);
        r.ai = r.nodes.map((n) => n.a * 3);
      }
  const sp = [0, 0, 0],
    SO = BONES.length * 8;
  function xf(X, bi, p, out, o, w) {
    if (X.length > SO) {
      const s = SO + bi * 12;
      sp[0] = X[s] * p[0] + X[s + 1] * p[1] + X[s + 2] * p[2] + X[s + 3];
      sp[1] = X[s + 4] * p[0] + X[s + 5] * p[1] + X[s + 6] * p[2] + X[s + 7];
      sp[2] = X[s + 8] * p[0] + X[s + 9] * p[1] + X[s + 10] * p[2] + X[s + 11];
      p = sp;
    }
    const j = bi * 8,
      qx = X[j],
      qy = X[j + 1],
      qz = X[j + 2],
      qw = X[j + 3];
    const tx = 2 * (qy * p[2] - qz * p[1]),
      ty = 2 * (qz * p[0] - qx * p[2]),
      tz = 2 * (qx * p[1] - qy * p[0]);
    out[o] += w * (p[0] + qw * tx + qy * tz - qz * ty + X[j + 4]);
    out[o + 1] += w * (p[1] + qw * ty + qz * tx - qx * tz + X[j + 5]);
    out[o + 2] += w * (p[2] + qw * tz + qx * ty - qy * tx + X[j + 6]);
  }
  function onRail(r, x, o) {
    const c = r.cum;
    let i = 0;
    while (i < c.length - 2 && c[i + 1] < x) i++;
    const f = (x - c[i]) / Math.max(1e-6, c[i + 1] - c[i]),
      a = i * 3,
      b = a + 3,
      R = r.P3;
    o[0] = R[a] + (R[b] - R[a]) * f;
    o[1] = R[a + 1] + (R[b + 1] - R[a + 1]) * f;
    o[2] = R[a + 2] + (R[b + 2] - R[a + 2]) * f;
    return o;
  }
  const g0 = [0, 0, 0],
    g1 = [0, 0, 0];
  for (const P of panels) {
    const { nu, nv, n } = P,
      W1 = nu + 1;
    P.uu = Float64Array.from({ length: W1 }, (_, i) => i / nu);
    P.rl = Float64Array.from(P.rl);
    P.rr = Float64Array.from(P.rr);
    if (P.kind !== 1) continue;
    P.bowU = Float64Array.from(P.uu, (u) => Math.pow(Math.max(0, Math.sin(Math.PI * u)), 1.2) * 0.48);
    P.mixW = new Float64Array(n);
    P.sagW = new Float64Array(n);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          wv = 1 - Math.sin(Math.PI * v),
          wu = 1 - Math.sin(Math.PI * u);
        P.mixW[j * W1 + i] = (wv + 0.05) / (wv + wu + 0.1);
        P.sagW[j * W1 + i] = Math.max(0, Math.sin(Math.PI * u)) ** 0.7 * ss(0.02, 0.35, v);
      }
  }
  for (const h of hems) h.arc = Float64Array.from({ length: h.n }, (_, i) => Math.sin((Math.PI * i) / (h.n - 1)));
  function relaxFold(P, out, k, dx, dy, dz, billow, b3 = 0) {
    const W1 = P.nu + 1,
      G = P.G || (P.G = new Float32Array(P.n * 3)),
      nu = P.nu,
      nv = P.nv,
      uu = P.uu,
      r = W1 * 3;
    for (let q = 0, o = P.base * 8; q < P.n * 3; q += 3, o += 8) {
      G[q] = out[o];
      G[q + 1] = out[o + 1];
      G[q + 2] = out[o + 2];
    }
    for (let j = 1; j < nv; j++)
      for (let i = 1; i < nu; i++) {
        const q = (j * W1 + i) * 3,
          a = j * W1 * 3,
          b = (j * W1 + nu) * 3,
          u = uu[i],
          top = i * 3,
          bot = (nv * W1 + i) * 3,
          v = j / nv;
        const m = P.mixW[j * W1 + i];
        for (let c = 0; c < 3; c++) G[q + c] = lerp(lerp(G[a + c], G[b + c], u), lerp(G[top + c], G[bot + c], v), m);
      }
    for (let it = billow !== undefined ? 6 : 0; it < 12; it++)
      for (let j = 1; j < nv; j++)
        for (let q = (j * W1 + 1) * 3, e = (j * W1 + nu) * 3; q < e; q++)
          G[q] = 0.25 * (G[q - 3] + G[q + 3] + G[q - r] + G[q + r]);
    for (let j = 1; j <= nv; j++)
      for (let i = 1; i < nu; i++) {
        const q = j * W1 + i,
          o = (P.base + q) * 8,
          v = j / nv;
        if (billow !== undefined) {
          const b2 = billow * P.tab[q * 6 + 1] + b3 * P.m2[q],
            kk = k * (1 - ss(0.8, 1, v));
          out[o] = lerp(out[o], G[q * 3] + dx * b2, kk);
          out[o + 1] = lerp(out[o + 1], G[q * 3 + 1] + dy * b2, kk);
          out[o + 2] = lerp(out[o + 2], G[q * 3 + 2] + dz * b2, kk);
          continue;
        }
        const s = P.sagW[q],
          hgt = P.pl[q * 3],
          sag = P.pl[q * 3 + 1],
          a = P.pl[q * 3 + 2] * s;
        const q3 = q * 3,
          ah = a * hgt;
        out[o] += (G[q3] + dx * ah - out[o]) * k;
        out[o + 1] += (G[q3 + 1] + dy * ah - a * sag - out[o + 1]) * k;
        out[o + 2] += (G[q3 + 2] + dz * ah - out[o + 2]) * k;
        out[o + 7] = lerp(out[o + 7], cavity(hgt, a), k);
      }
  }
  function solve(X, ch, out, ground, floorY, hid = 0) {
    AP.fill(0);
    for (let i = 0; i < nA; i++) {
      const a = anchors[i];
      xf(X, a.b0, a.p, AP, i * 3, 1 - a.w);
      if (a.w) xf(X, a.b1, a.p, AP, i * 3, a.w);
      if (a.sink[1]) AP[i * 3 + 1] -= ch[a.sink[0]] * a.sink[1];
    }
    for (const r of rails)
      for (let i = 0; i < r.ai.length; i++) {
        const a = r.ai[i];
        r.P3[i * 3] = AP[a];
        r.P3[i * 3 + 1] = AP[a + 1];
        r.P3[i * 3 + 2] = AP[a + 2];
      }
    const fold = ch[3],
      retr = ch[8],
      t = ch[15],
      AE = aero(),
      AS = AE ? AE.at(t) : null;
    const bodyUp = [ch[12], ch[13], ch[14]];
    for (const P of panels) {
      const { nu, nv, base } = P,
        W1 = nu + 1,
        ao_ = (P.si * 5 + P.pid) * NA;
      const load = AS ? -AS[ao_] : ch[16 + P.si * 5 + P.pid],
        mode2 = AS ? -AS[ao_ + 1] : 0;
      const flutter = ch[26 + P.si],
        xsl = AS ? 0.3 * AS[ao_ + 5] : ch[28 + P.si];
      const t1 = AS ? AS[ao_ + 3] : t * 17,
        t2 = AS ? AS[ao_ + 3] * 1.63 + P.pid : t * 29 + P.pid,
        fl = AS ? AS[ao_ + 2] : flutter * 0.16,
        fl2 = AS ? 0.4 * fl : flutter * 0.07;
      const La = P.L.P3,
        nL = La.length - 3;
      if (P.kind === 2 && fold > 0) {
        for (let c = 0; c < 3; c++) La[c] = lerp(La[c], AP[P.S * 3 + c], 0.9 * fold);
      }
      const gath = ch[34];
      if (P.kind === 1) {
        const r = Math.max(0.35, 0.85 * gath, ss(0, 0.6, fold) * 0.8);
        for (let n = 12; n <= nL; n += 3) for (let c = 0; c < 3; c++) La[n + c] = lerp(La[n + c], La[9 + c], r);
        const r2 = 0.1 * ss(0.3, 1, fold);
        for (let n = 9; n <= nL; n += 3) for (let c = 0; c < 3; c++) La[n + c] = lerp(La[n + c], La[6 + c], r2);
        const r3 = 0.12 * ss(0.4, 1, fold);
        if (r3 > 0) {
          const Rb = P.R.P3,
            m3 = 12;
          for (let n = 9; n <= nL; n += 3) for (let c = 0; c < 3; c++) La[n + c] = lerp(La[n + c], Rb[m3 + c], r3);
        }
      }
      if (hid && P.kind === 0) {
        for (let j = 0; j <= nv; j++) {
          at(La, P.rl, j, g0);
          at(P.R.P3, P.rr, j, g1);
          const w = Math.hypot(g1[0] - g0[0], g1[1] - g0[1], g1[2] - g0[2]);
          const sl =
            clamp(clamp(1 - w / Math.max(P.w0[j], 0.3)) * 1.4 + retr * 0.25 + xsl * 0.4) * Math.min(1, P.w0[j]);
          const kf = ss(0.25, 1, fold) * clamp(1.3 - w / Math.max(P.w0[j], 0.3)),
            depth = kf * Math.min(0.4, 0.12 + 0.22 * w) * ss(0.03, 0.3, j / nv) * (1 - 0.4 * ss(0.8, 1, j / nv));
          for (let i = 0, q = j * W1, o = (base + q) * 8; i <= nu; i++, q++, o += 8) {
            out[o + 3] = sl;
            out[o + 7] = kf > 0 ? cavity(P.pl[q * 3], depth * P.pl[q * 3 + 2]) : 0;
          }
        }
        continue;
      }
      const la = [La[0], La[1], La[2]],
        lb = [La[nL], La[nL + 1], La[nL + 2]];
      let ra,
        rb,
        inward,
        sc3 = 0,
        pn;
      if (P.kind < 2) {
        const Rb = P.R.P3,
          nR = Rb.length - 3;
        ra = [Rb[0], Rb[1], Rb[2]];
        rb = [Rb[nR], Rb[nR + 1], Rb[nR + 2]];
        const e = sub(rb, lb),
          eL = len(e);
        const back = P.kind === 0 ? ra : onRail(P.T, 0.5, [0, 0, 0]);
        const midE = mix3(lb, rb, 0.5);
        let iw = sub(back, midE);
        const en = norm(e);
        iw = mad(iw, en, -dot(iw, en));
        inward = norm(iw, bodyUp);
        sc3 = (P.sc - (hasTears ? 0.02 : 0) + (P.kind === 0 ? 0.22 * fold : 0.12 * fold)) * Math.min(eL, P.eL * 1.1);
        pn = norm(cross(sub(rb, la), sub(lb, ra)), bodyUp);
        pn = mul(pn, (P.kind === 1 ? 1 : -1) * (P.si ? 1 : -1));
      } else {
        const e = sub(lb, la),
          en = norm(e, bodyUp),
          iw = sub(onRail(P.L, 0.45, [0, 0, 0]), la);
        inward = norm(mad(iw, en, -dot(iw, en)), bodyUp);
        sc3 = len(e);
        pn = mul(norm(cross(sub(lb, la), sub(onRail(P.L, 0.45, [0, 0, 0]), la)), bodyUp), P.si ? -1 : 1);
      }
      const kind = P.kind,
        tab = P.tab,
        pull = clamp(0.4 + 0.4 * fold + 0.4 * retr),
        gain = kind === 1 ? (AS ? 0.17 : 0.15) : kind === 0 ? (AS ? 0.2 : 0.18) : 0.08;
      const ix = inward ? inward[0] : 0,
        iy = inward ? inward[1] : 0,
        iz = inward ? inward[2] : 0;
      if (kind === 1) for (let i = 0; i <= nu; i++) at(P.T.P3, P.rt, i, P.T3, i * 3);
      const gchk = floorY !== null && la[1] - ground(la[0], la[2]) < 16;
      const uu = P.uu,
        bow = P.bowU,
        T3 = P.T3,
        M2 = P.m2,
        CR = P.cr,
        nx0 = pn[0],
        ny0 = pn[1],
        nz0 = pn[2],
        hangK = kind === 0 ? 0.2 : 0.6;
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        at(La, P.rl, j, g0);
        if (kind < 2) at(P.R.P3, P.rr, j, g1);
        else for (let c = 0; c < 3; c++) g1[c] = lerp(lerp(la[c], lb[c], v) + inward[c] * P.rr[j] * sc3, g0[c], pull);
        const w = Math.hypot(g1[0] - g0[0], g1[1] - g0[1], g1[2] - g0[2]);
        const sl =
          clamp(clamp(1 - w / Math.max(P.w0[j], 0.3)) * 1.4 + retr * 0.25 + xsl * 0.4) *
          (kind === 2 ? 1 : Math.min(1, P.w0[j]));
        const amp = (kind === 1 ? 4.5 : Math.min(w, 4.5)) * gain * load,
          pa =
            sl *
            Math.min(kind === 1 ? 0.3 : 0.2, 0.03 + w * 0.09) *
            (0.4 + 0.6 * Math.max(retr, ss(0, 0.5, fold), 1 - ss(0.1, 0.5, load)));
        const kf = kind === 0 ? ss(0.25, 1, fold) * clamp(1.3 - w / Math.max(P.w0[j], 0.3)) : 0,
          depth = kf * Math.min(0.4, 0.12 + 0.22 * w) * ss(0.03, 0.3, v) * (1 - 0.4 * ss(0.8, 1, v));
        const cra = kind === 2 ? 0 : Math.min(w, 6) * 0.015 * (0.6 + Math.abs(load)) * (1 - fold);
        const amp2 = (kind === 1 ? 4.5 : Math.min(w, 4.5)) * gain * mode2;
        for (let i = 0; i <= nu; i++) {
          const u = uu[i],
            q = j * W1 + i,
            o = (base + q) * 8,
            e = q * 6;
          let x, y, z;
          const sN = kind < 2 ? (kind === 1 ? lerp(tab[e], bow[i], 1 - fold) : tab[e]) * sc3 : 0;
          if (kind === 1) {
            const c0 = (1 - u) * (1 - v),
              c1 = u * (1 - v),
              k = i * 3;
            x = (1 - v) * T3[k] + ix * sN * v + (1 - u) * g0[0] + u * g1[0] - (c0 * la[0] + c1 * ra[0]);
            y = (1 - v) * T3[k + 1] + iy * sN * v + (1 - u) * g0[1] + u * g1[1] - (c0 * la[1] + c1 * ra[1]);
            z = (1 - v) * T3[k + 2] + iz * sN * v + (1 - u) * g0[2] + u * g1[2] - (c0 * la[2] + c1 * ra[2]);
          } else if (kind === 0) {
            x = g0[0] + (g1[0] - g0[0]) * u + ix * sN;
            y = g0[1] + (g1[1] - g0[1]) * u + iy * sN;
            z = g0[2] + (g1[2] - g0[2]) * u + iz * sN;
          } else {
            x = g0[0] + (g1[0] - g0[0]) * u;
            y = g0[1] + (g1[1] - g0[1]) * u;
            z = g0[2] + (g1[2] - g0[2]) * u;
          }
          const free = tab[e + 1],
            ed = tab[e + 2];
          let h = free * amp + M2[q] * amp2 + tab[e + 3] * pa * (1 - kf) + CR[q] * cra,
            ao = 0;
          if (kf > 0) {
            const pl = P.pl,
              q3 = q * 3,
              a = depth * pl[q3 + 2];
            h -= a * pl[q3];
            y -= a * pl[q3 + 1];
            ao = cavity(pl[q3], a);
          }
          if (ed > 0 && fl > 0) h += ed * (fl * Math.sin(t1 + tab[e + 5]) + fl2 * Math.sin(t2 + u * 11));
          x += nx0 * h;
          y += ny0 * h - tab[e + 4] * fold * hangK;
          z += nz0 * h;
          if (gchk) {
            const g = ground(x, z) + 0.1;
            if (y < g && g - y < 6) y = g;
          }
          out[o] = x;
          out[o + 1] = y;
          out[o + 2] = z;
          out[o + 3] = sl;
          out[o + 7] = ao;
        }
      }
      if (kind === 1 && fold < 0.6)
        relaxFold(
          P,
          out,
          0.7 * (1 - ss(0, 0.6, fold)),
          pn[0],
          pn[1],
          pn[2],
          4.5 * gain * 1.3 * load,
          4.5 * gain * mode2,
        );
      if (kind === 1 && fold > 0) {
        const l = Math.hypot(ra[0] - la[0], ra[2] - la[2]) || 1,
          ox = (ra[0] - la[0]) / l,
          oz = (ra[2] - la[2]) / l;
        relaxFold(P, out, ss(0.2, 0.9, fold), ox * 0.8, 0.6, oz * 0.8);
      }
      if (gchk && kind === 1)
        for (let q = 0; q < P.n; q++) {
          const o = (base + q) * 8,
            g = ground(out[o], out[o + 2]) + 0.1;
          if (out[o + 1] < g && g - out[o + 1] < 6) out[o + 1] = g;
        }
      if (hid > 1 && kind === 1) continue;
      let sg = P.si ? 1 : -1;
      if (kind === 1) sg = -sg;
      for (let j = 0; j <= nv; j++) {
        const jj = kind === 1 ? j : kind === 0 ? Math.max(j, 1) : clamp(j, 1, nv - 1);
        const r0 = (base + jj * W1) * 8,
          rc = (base + Math.max(0, jj - 1) * W1) * 8,
          rd = (base + Math.min(nv, jj + 1) * W1) * 8;
        for (let i = 0; i <= nu; i++) {
          const o = (base + j * W1 + i) * 8;
          const a = r0 + (i > 0 ? i - 1 : 0) * 8,
            b = r0 + (i < nu ? i + 1 : nu) * 8,
            c = rc + i * 8,
            d = rd + i * 8;
          const ux = out[b] - out[a],
            uy = out[b + 1] - out[a + 1],
            uz = out[b + 2] - out[a + 2],
            vx = out[d] - out[c],
            vy = out[d + 1] - out[c + 1],
            vz = out[d + 2] - out[c + 2];
          let nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          const l = Math.hypot(nx, ny, nz);
          if (l < 1e-7) {
            nx = bodyUp[0];
            ny = bodyUp[1];
            nz = bodyUp[2];
          } else {
            nx *= sg / l;
            ny *= sg / l;
            nz *= sg / l;
          }
          out[o + 4] = nx;
          out[o + 5] = ny;
          out[o + 6] = nz;
        }
      }
    }
    for (const h of hems)
      if (!(hid && h.P.kind < hid))
        for (let i = 0; i < h.n; i++) {
          const a = (h.src + i) * 8,
            b = (h.inn + i) * 8,
            th = 0.035 * (1 - 0.6 * fold) * h.arc[i] + 0.004;
          let dx = out[a] - out[b],
            dy = out[a + 1] - out[b + 1],
            dz = out[a + 2] - out[b + 2];
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l;
          dy /= l;
          dz /= l;
          for (let r = 0; r < 3; r++) {
            const o = (h.base + i * 3 + r) * 8,
              sg = 1 - r,
              out1 = r === 1 ? 1 : -1.5,
              up1 = sg;
            const nx = out[a + 4] * up1 + dx * (r === 1 ? 1 : 0.3),
              ny = out[a + 5] * up1 + dy * (r === 1 ? 1 : 0.3),
              nz = out[a + 6] * up1 + dz * (r === 1 ? 1 : 0.3);
            out[o] = out[a] + (out[a + 4] * up1 + dx * out1) * th;
            out[o + 1] = out[a + 1] + (out[a + 5] * up1 + dy * out1) * th;
            out[o + 2] = out[a + 2] + (out[a + 6] * up1 + dz * out1) * th;
            out[o + 3] = out[a + 3];
            out[o + 4] = nx;
            out[o + 5] = ny;
            out[o + 6] = nz;
            out[o + 7] = 0;
          }
        }
  }
  return { count, index: indexArr, stat: uvA, solve, panels };
}

function pleat(P, u, v) {
  const sd = P.pid * 5 + P.si * 31,
    su = Math.max(0, Math.sin(Math.PI * u));
  if (P.kind === 1) {
    const x = u * 3 + 0.25 * noise1(v * 2, sd) * su + 0.5 * v,
      w = Math.cos(2 * Math.PI * x);
    return [0.35 * w, 0.25, 0.35 * (0.9 - 0.3 * v)];
  }
  const e = su ** 1.2;
  return [e * (1 + 0.2 * noise1(v * 3, sd)), e * (0.25 + 0.3 * v), 0.7];
}

const cavity = (h, a) => clamp(Math.abs(h)) * clamp(a * 4);
function cumLen(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++)
    c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = c.at(-1);
  return c.map((x) => x / T);
}
function edgeDir(a, b, c) {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    l = Math.hypot(ex, ey);
  let n = [-ey / l, ex / l];
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if ((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
  return n;
}
function rail2(r, x) {
  const c = r.cum;
  let i = 0;
  while (i < c.length - 2 && c[i + 1] < x) i++;
  const f = (x - c[i]) / Math.max(1e-6, c[i + 1] - c[i]),
    a = r.nodes[i].uv,
    b = r.nodes[i + 1].uv;
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
}

function bowAt(P, v) {
  const { at: m, depth } = P.bowAt;
  return depth * (v < m ? v / m : (1 - v) / (1 - m));
}
function eval2D(P, u, v, tears) {
  const a = rail2(P.L, v);
  if (P.kind === 2) {
    const p = P.L.nodes[0].uv,
      q = P.L.nodes.at(-1).uv,
      o = bowAt(P, v) * Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [lerp(a[0], lerp(p[0], q[0], v) + P.bow[0] * o, u), lerp(a[1], lerp(p[1], q[1], v) + P.bow[1] * o, u)];
  }
  const b = rail2(P.R, v),
    s = Math.pow(Math.sin(Math.PI * u), 0.85) * (P.sc - (tears ? 0.02 : 0)) * P.eL;
  if (P.kind === 0) return [lerp(a[0], b[0], u) + P.e2[0] * s * v * v, lerp(a[1], b[1], u) + P.e2[1] * s * v * v];
  const T = rail2(P.T, u),
    A0 = P.L.nodes[0].uv,
    A1 = P.L.nodes.at(-1).uv,
    B0 = P.R.nodes[0].uv,
    B1 = P.R.nodes.at(-1).uv;
  return [0, 1].map(
    (k) =>
      (1 - v) * T[k] +
      v * (lerp(A1[k], B1[k], u) + P.e2[k] * s) +
      (1 - u) * a[k] +
      u * b[k] -
      ((1 - u) * (1 - v) * A0[k] + u * (1 - v) * B0[k] + (1 - u) * v * A1[k] + u * v * B1[k]),
  );
}
