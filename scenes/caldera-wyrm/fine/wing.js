import { SURF, SID, LEVELS } from './pages.js';
import { WING_GEN, wingLayout, LW, LH } from './wing-gen.js';
import { hookWing } from './hooks.js';

function grids(mem) {
  const G = mem.panels.map((P) => ({ base: P.base, nu: P.nu, nv: P.nv, dense: false, finger: P.kind === 0 }));
  let end = 0;
  for (const P of mem.panels) end = Math.max(end, P.base + (P.nu + 1) * (P.nv + 1));
  const S = mem.stat;
  let i = end;
  while (i < mem.count && S[i * 8 + 6] < -0.5) i++;
  while (i < mem.count) {
    let j = i;
    while (j < mem.count && S[j * 8 + 6] >= -0.5) j++;
    const n = j - i;
    let nu = 0;
    while (i + nu + 1 < j && S[(i + nu + 1) * 8 + 4] === S[i * 8 + 4]) nu++;
    if (nu > 0 && n % (nu + 1) === 0) G.push({ base: i, nu, nv: n / (nu + 1) - 1, dense: true });
    i = j;
    while (i < mem.count && S[i * 8 + 6] < -0.5) i++;
  }
  return G;
}

export function attachWing(api, E, mem, R, origin, getPose) {
  if (!mem?.panels || !R.c_wdet) return;
  const lay = E.g.upload(LW, LH, wingLayout(mem), 'rgba32float', { label: 'fine/wingLayout' });
  api.own.push(lay);
  api.P.addGen('wing', WING_GEN, { w_tis: R.c_tis, w_det: R.c_wdet, w_lay: lay });
  api.hookWing = (code) => api.hook(code, hookWing);
  const G = grids(mem),
    S = mem.stat,
    P = api.P;
  api.grids = G;
  const WO = SURF[SID.wing],
    WF = SURF[SID.fold],
    OY = (8192 * 11) / 18;
  const GW = 64,
    GH = 36,
    zw = new Float32Array(GW * GH),
    cells = [];
  api.sources.push((w) => {
    const pose = getPose();
    if (!pose) return;
    const M = pose.cur,
      fold = pose.ch[3],
      bias = P.bias,
      V = api.V;
    const open = fold < 0.9,
      shut = fold > 0.45;
    const live = mem.live ?? mem.count,
      covered = fold >= 0.45 && G.some((g) => g.dense && g.base < live);
    zw.fill(1e9);
    let nc = 0;
    const zb = api.depth?.zb;
    for (const g of G) {
      if (g.base >= live) continue;
      if (g.finger && covered) continue;
      const W1 = g.nu + 1,
        last = (g.base + g.nv * W1 + g.nu) * 8,
        first = g.base * 8;
      if (M[first] === M[last] && M[first + 1] === M[last + 1] && M[first + 2] === M[last + 2]) continue;
      const st = g.nu > 12 ? 3 : 2;
      for (let j = 0; j < g.nv; j += st)
        for (let i = 0; i < g.nu; i += st) {
          const i1 = Math.min(g.nu, i + st),
            j1 = Math.min(g.nv, j + st);
          const a = (g.base + j * W1 + i) * 8,
            b = (g.base + j * W1 + i1) * 8,
            c = (g.base + j1 * W1 + i) * 8,
            d = (g.base + j1 * W1 + i1) * 8;
          const x = (M[a] + M[d]) / 2 + origin[0],
            y = (M[a + 1] + M[d + 1]) / 2 + origin[1],
            z = (M[a + 2] + M[d + 2]) / 2 + origin[2];
          const rad = 0.5 * Math.hypot(M[a] - M[d], M[a + 1] - M[d + 1], M[a + 2] - M[d + 2]) + 0.1;
          const fp = api.look(x, y, z, rad);
          if (fp < 0) continue;
          const dx = x - V.e[0],
            dy = y - V.e[1],
            dz = z - V.e[2],
            zc = Math.max(0.2, dx * V.f[0] + dy * V.f[1] + dz * V.f[2]);
          const sx = (dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (zc * V.tx),
            sy = (dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (zc * V.ty);
          const rx = rad / (zc * V.tx),
            ry = rad / (zc * V.ty);
          const x0 = Math.max(0, Math.floor(((sx - rx) * 0.5 + 0.5) * GW)),
            x1 = Math.min(GW - 1, Math.floor(((sx + rx) * 0.5 + 0.5) * GW));
          const y0 = Math.max(0, Math.floor(((sy - ry) * 0.5 + 0.5) * GH)),
            y1 = Math.min(GH - 1, Math.floor(((sy + ry) * 0.5 + 0.5) * GH));
          if (x0 > x1 || y0 > y1) continue;
          const ci = Math.min(GW - 1, Math.max(0, ((sx * 0.5 + 0.5) * GW) | 0)),
            cj = Math.min(GH - 1, Math.max(0, ((sy * 0.5 + 0.5) * GH) | 0));
          const mx = (x1 - x0) >> 2,
            my = (y1 - y0) >> 2;
          for (let y = Math.min(cj, y0 + my); y <= Math.max(cj, y1 - my); y++)
            for (let x = Math.min(ci, x0 + mx); x <= Math.max(ci, x1 - mx); x++)
              if (zc < zw[y * GW + x]) zw[y * GW + x] = zc;
          const C = cells[nc] || (cells[nc] = {});
          nc++;
          C.a = a;
          C.b = b;
          C.c = c;
          C.d = d;
          C.fp = fp;
          C.zc = zc - rad;
          C.i0 = x0;
          C.i1 = x1;
          C.j0 = y0;
          C.j1 = y1;
        }
    }
    for (let q = 0; q < nc; q++) {
      const C = cells[q],
        { a, b, c, d, fp } = C;
      let seen = false;
      for (let j = C.j0; j <= C.j1 && !seen; j++)
        for (let i = C.i0; i <= C.i1; i++) {
          const k = j * GW + i;
          if ((!zb || C.zc < zb[k] + 0.4) && (open || C.zc < zw[k] + 0.3)) {
            seen = true;
            break;
          }
        }
      const side = Math.round(S[a + 2]),
        pid = Math.round(S[a + 5]);
      if (open) {
        const X = (k) => S[k] * 8192,
          Y = (k) => S[k + 1] * OY + side * 8192;
        const lod = Math.log2((fp / WO.texel) * 0.8) + bias + (seen ? 0 : 1);
        if (lod < P.end)
          P.request(
            SID.wing,
            Math.min(X(a), X(b), X(c), X(d)),
            Math.min(Y(a), Y(b), Y(c), Y(d)),
            Math.max(X(a), X(b), X(c), X(d)),
            Math.max(Y(a), Y(b), Y(c), Y(d)),
            lod,
            w,
          );
      }
      if (shut && pid < 4) {
        const fu = (u) => (pid === 3 ? Math.min(1, Math.max(0, (u - 0.5) * 2)) : u);
        const u0 = fu(S[a + 3]),
          u1 = fu(S[b + 3]);
        if (pid === 3 && S[b + 3] < 0.5) continue;
        const v0 = S[a + 4],
          v1 = S[c + 4],
          o = (side * 4 + pid) * 1024;
        const lod = Math.log2((fp / WF.texel) * 0.9) + bias + (seen ? 0 : 1.5);
        if (lod < P.end)
          P.request(
            SID.fold,
            Math.min(v0, v1) * 8192,
            o + Math.min(u0, u1) * 1020,
            Math.max(v0, v1) * 8192,
            o + Math.max(u0, u1) * 1020,
            lod,
            w,
          );
      }
    }
  });
}
