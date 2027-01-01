export function makePlacement(ctx) {
  const { layout, shared } = ctx;
  const reef = shared && shared.reef;
  const macro = heightPatch({ heightAt: (x, z) => layout.macroHeight(x, z) }, 0, 0, 40, 0.2);
  const heightAt = (x, z) => {
    if (reef && typeof reef.surfaceAt === 'function') {
      const r = reef.surfaceAt(x, z);
      if (typeof r === 'number' && Number.isFinite(r)) return r;
      if (r && typeof r === 'object') {
        const y = r.y ?? r.height ?? (r.position && r.position[1]) ?? (r.pos && r.pos[1]);
        if (Number.isFinite(y)) return y;
      }
    }
    return macro(x, z);
  };
  const normalAt = (x, z, e = 0.15) => {
    if (reef && typeof reef.surfaceAt === 'function') {
      const r = reef.surfaceAt(x, z);
      if (r && typeof r === 'object' && (r.normal || r.n)) {
        const n = r.normal || r.n;
        return [n[0], n[1], n[2]];
      }
    }
    const hx = heightAt(x + e, z) - heightAt(x - e, z),
      hz = heightAt(x, z + e) - heightAt(x, z - e);
    const n = [-hx / (2 * e), 1, -hz / (2 * e)];
    const l = Math.hypot(...n);
    return n.map((v) => v / l);
  };
  const halfSpan = (layout.MANTA_DISC_WIDTH || 3.6) / 2;
  const bodyLen = layout.MANTA_BODY_LENGTH || 1.9;
  const manta = [];
  const NM = 480;
  for (let i = 0; i < NM; i++) {
    const s = i / NM;
    let p,
      f,
      curv = 0;
    if (layout.mantaPath && layout.mantaPath.at) {
      p = layout.mantaPath.at(s);
      f = layout.mantaPath.tangent(s);
      if (layout.mantaPath.curvature) curv = layout.mantaPath.curvature(s);
    } else {
      const m = layout.mantaAt(s);
      p = m.position;
      f = m.forward;
      curv = m.curvature || 0;
    }
    let rx = -f[2],
      rz = f[0];
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ux = -f[1] * f[0],
      uy = 1 - f[1] * f[1],
      uz = -f[1] * f[2];
    const ul = Math.hypot(ux, uy, uz) || 1;
    const bank = Math.max(-0.52, Math.min(0.52, curv * 1.6));
    manta.push({ p, f, r: [rx, 0, rz], u: [ux / ul, uy / ul, uz / ul], bank, cb: Math.cos(bank), sb: Math.sin(bank) });
  }
  const GC = 4.0,
    REACH = 3.5 + 6.0;
  const grid = new Map();
  const gkey = (i, k) => i * 4096 + k;
  for (let i = 0; i < NM; i++) {
    const p = manta[i].p;
    const i0 = Math.floor((p[0] - REACH) / GC),
      i1 = Math.floor((p[0] + REACH) / GC);
    const k0 = Math.floor((p[2] - REACH) / GC),
      k1 = Math.floor((p[2] + REACH) / GC);
    for (let a = i0; a <= i1; a++)
      for (let b = k0; b <= k1; b++) {
        const key = gkey(a, b);
        let l = grid.get(key);
        if (!l) {
          l = [];
          grid.set(key, l);
        }
        l.push(i);
      }
  }
  const RUN = 16,
    runs = [];
  for (let i = 0; i < NM; i += RUN) {
    const c = [0, 0, 0];
    for (let k = i; k < i + RUN; k++) for (let a = 0; a < 3; a++) c[a] += manta[k].p[a] / RUN;
    let r = 0;
    for (let k = i; k < i + RUN; k++) {
      const p = manta[k].p;
      r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]));
    }
    runs.push({ c, r: r + 1e-6 });
  }
  const order = new Int32Array(runs.length),
    near = new Float64Array(runs.length);
  const mantaDist = (q) => {
    let best = 6.0;
    if (!grid.has(gkey(Math.floor(q[0] / GC), Math.floor(q[2] / GC)))) return best;
    let nr = 0;
    for (let g = 0; g < runs.length; g++) {
      const R = runs[g],
        dx = q[0] - R.c[0],
        dy = q[1] - R.c[1],
        dz = q[2] - R.c[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - R.r;
      if (d > 9.5) continue;
      let k = nr++;
      while (k > 0 && near[k - 1] > d) {
        near[k] = near[k - 1];
        order[k] = order[k - 1];
        k--;
      }
      near[k] = d;
      order[k] = g;
    }
    for (let g = 0; g < nr && near[g] <= best + 3.5; g++)
      for (let c = order[g] * RUN, e = c + RUN; c < e; c++) {
        const m = manta[c];
        const dx = q[0] - m.p[0],
          dy = q[1] - m.p[1],
          dz = q[2] - m.p[2];
        if (dx * dx + dy * dy + dz * dz > (best + 3.5) * (best + 3.5)) continue;
        const lf = dx * m.f[0] + dy * m.f[1] + dz * m.f[2];
        let lr = dx * m.r[0] + dz * m.r[2];
        let lu = dx * m.u[0] + dy * m.u[1] + dz * m.u[2];
        const cb = m.cb,
          sb = m.sb;
        const br = lr * cb - lu * sb,
          bu = lr * sb + lu * cb;
        lr = br;
        lu = bu;
        const ar = Math.abs(lr);
        const sx = Math.min(ar / halfSpan, 1);
        const halfChord = bodyLen * 0.5 * (1 - 0.75 * sx * sx) + 0.1;
        const fwdLim = halfChord,
          backLim = halfChord + (ar < 0.25 ? 1.2 : 0);
        const ef = lf > fwdLim ? lf - fwdLim : lf < -backLim ? -backLim - lf : 0;
        const er = Math.max(ar - halfSpan, 0);
        if (ef >= best || er >= best) continue;
        const heave = 0.3 + 0.55 * halfSpan * Math.pow(sx, 1.8) * (lu > 0 ? 1.1 : 0.85);
        const eu = Math.max(Math.abs(lu) - heave, 0);
        const d = Math.sqrt(ef * ef + er * er + eu * eu);
        if (d < best) {
          best = d;
          if (d === 0) return 0;
        }
      }
    return best;
  };
  const mantaClear = (p, r) => mantaDist(p) >= 1.0 + r;
  const cam = [];
  for (let i = 0; i < 120; i++) cam.push(layout.cameraAt((i / 120) * layout.DURATION).position);
  const camClear = (p, r) => {
    for (const c of cam) if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 1.2 + r) return false;
    return true;
  };
  const anchorClear = (p, r) => {
    for (const a of layout.ANEMONE_ANCHORS)
      if (Math.hypot(p[0] - a.x, p[2] - a.z) < a.size * 0.6 + 0.25 + r) return false;
    return true;
  };
  const clear = (p, r) => mantaClear(p, r) && camClear(p, r) && anchorClear(p, r);
  let attach = null;
  if (reef && reef.attachPoints) {
    const src = typeof reef.attachPoints === 'function' ? reef.attachPoints() : reef.attachPoints;
    if (Array.isArray(src)) {
      attach = src
        .map((a) => {
          const pos = a.pos || a.position || a.p || [a.x, a.y, a.z];
          const normal = a.normal || a.n || [0, 1, 0];
          return {
            pos: [pos[0], pos[1], pos[2]],
            normal: [normal[0], normal[1], normal[2]],
            kind: a.kind || a.type || a.tag || '',
            size: a.size || a.radius || 1,
            raw: a,
          };
        })
        .filter((a) => a.pos.every(Number.isFinite));
    }
  }
  return { heightAt, normalAt, clear, mantaClear, mantaDist, camClear, anchorClear, attach, hasReef: !!reef };
}

export function auditMantaClearance(kit, P, swayFrac = 0.6) {
  const out = [];
  const nodes = kit.skel.nodes;
  const CS = 0.2,
    HD = CS * 0.866;
  for (const org of kit.orgs) {
    const base = org.pos;
    if (
      org.audited &&
      org.audited.frac === swayFrac &&
      org.audited.nodes === org.nodeCount &&
      org.audited.r === org.radius
    ) {
      org.mantaGap = org.audited.gap;
      if (org.audited.v) out.push(org.audited.v);
      continue;
    }
    const reachMax = org.radius * org.scale * 1.5 + 0.2;
    const dc = P.mantaDist(org.centerW);
    if (dc - reachMax - Math.min(reachMax * swayFrac, 1.0) * (org.swayScale ?? 1) > 1.0) {
      org.mantaGap = dc - org.radius * org.scale;
      continue;
    }
    const cells = new Map();
    const add = (p, r) => {
      const key =
        (Math.floor(p[0] / CS) * 73856093) ^ (Math.floor(p[1] / CS) * 19349663) ^ (Math.floor(p[2] / CS) * 83492791);
      const reach = Math.hypot(p[0] - base[0], p[1] - base[1], p[2] - base[2]);
      const infl = r + Math.min(reach * swayFrac, 1.0) * (org.swayScale ?? 1);
      const c = cells.get(key);
      if (!c)
        cells.set(key, {
          p: [
            (Math.floor(p[0] / CS) + 0.5) * CS,
            (Math.floor(p[1] / CS) + 0.5) * CS,
            (Math.floor(p[2] / CS) + 0.5) * CS,
          ],
          infl,
        });
      else if (infl > c.infl) c.infl = infl;
    };
    for (let i = org.nodeStart; i < org.nodeStart + org.nodeCount; i++) add(nodes[i].p, nodes[i].radius || 0);
    const o0 = kit.toWorld(org, [0, 0, 0]),
      ax = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].map((a) => kit.toWorld(org, a).map((v, i) => v - o0[i]));
    const w = [0, 0, 0];
    for (const mi of org.meshes) {
      const m = kit.meshes[mi];
      for (let k = 0; k < m.verts.length; k++) {
        const p = m.verts[k].p;
        for (let a = 0; a < 3; a++) w[a] = o0[a] + ax[0][a] * p[0] + ax[1][a] * p[1] + ax[2][a] * p[2];
        add(w, 0.01);
      }
    }
    let worst = 1e9,
      wp = null;
    for (const c of cells.values()) {
      const d = P.mantaDist(c.p) - c.infl - HD;
      if (d < worst) {
        worst = d;
        wp = c.p;
      }
    }
    org.mantaGap = worst;
    const v = worst < 1.0 ? { org: org.index, kind: org.kind, dist: worst, p: wp } : null;
    org.audited = { frac: swayFrac, nodes: org.nodeCount, r: org.radius, gap: worst, v };
    if (v) out.push(v);
  }
  return out;
}

export function heightPatch(P, cx, cz, half, cell = 0.025) {
  const n = Math.ceil((2 * half) / cell) + 1,
    x0 = cx - half,
    z0 = cz - half;
  const G = new Float64Array(n * n).fill(NaN);
  const at = (i, j) => {
    const k = j * n + i;
    let v = G[k];
    if (v !== v) v = G[k] = P.heightAt(x0 + i * cell, z0 + j * cell);
    return v;
  };
  return (x, z) => {
    const fx = (x - x0) / cell,
      fz = (z - z0) / cell,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return P.heightAt(x, z);
    const tx = fx - i,
      tz = fz - j;
    const a = at(i, j),
      b = at(i + 1, j),
      c = at(i, j + 1),
      d = at(i + 1, j + 1);
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  };
}
