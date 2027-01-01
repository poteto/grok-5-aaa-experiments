const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const ok3 = (v) => v && v.length >= 3 && [v[0], v[1], v[2]].every(Number.isFinite);

export function makePortals(list, room, grow = 0.1) {
  if (!Array.isArray(list) || !room) return null;
  const out = [];
  for (const o of list) {
    if (!ok3(o?.min) || !ok3(o?.max)) return null;
    const lo = [0, 1, 2].map((i) => Math.min(o.min[i], o.max[i]) - grow),
      hi = [0, 1, 2].map((i) => Math.max(o.min[i], o.max[i]) + grow);
    const pts = [];
    for (let k = 0; k < 8; k++)
      pts.push(room.toWorld([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]));
    out.push(pts);
  }
  return out;
}

const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

export function portalRect(portals, cam, pad = 0.04) {
  const near = 0.05;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const pts of portals) {
    const q = pts.map((p) => {
      const d = sub(p, cam.position);
      return [dot(d, cam.right) / cam.tanX, dot(d, cam.up) / cam.tanY, dot(d, cam.fwd)];
    });
    if (
      q.every((v) => v[2] < near) ||
      q.every((v) => v[0] > v[2]) ||
      q.every((v) => -v[0] > v[2]) ||
      q.every((v) => v[1] > v[2]) ||
      q.every((v) => -v[1] > v[2])
    )
      continue;
    let a0 = Infinity,
      b0 = Infinity,
      a1 = -Infinity,
      b1 = -Infinity;
    const add = (v) => {
      const x = v[0] / v[2],
        y = v[1] / v[2];
      a0 = Math.min(a0, x);
      a1 = Math.max(a1, x);
      b0 = Math.min(b0, y);
      b1 = Math.max(b1, y);
    };
    for (const v of q) if (v[2] >= near) add(v);
    for (const [i, j] of EDGES) {
      const a = q[i],
        b = q[j];
      if (a[2] >= near !== b[2] >= near) {
        const t = (near - a[2]) / (b[2] - a[2]);
        add([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
      }
    }
    a0 = Math.max(-1, a0 - pad);
    b0 = Math.max(-1, b0 - pad);
    a1 = Math.min(1, a1 + pad);
    b1 = Math.min(1, b1 + pad);
    if (a1 <= a0 || b1 <= b0) continue;
    x0 = Math.min(x0, a0);
    y0 = Math.min(y0, b0);
    x1 = Math.max(x1, a1);
    y1 = Math.max(y1, b1);
  }
  return x1 > x0 ? [x0, y0, x1, y1] : null;
}

export function rectFrustum(cam, [x0, y0, x1, y1]) {
  const dir = (x, y) => [0, 1, 2].map((i) => cam.fwd[i] + cam.right[i] * x * cam.tanX + cam.up[i] * y * cam.tanY);
  const fwd = norm(dir((x0 + x1) / 2, (y0 + y1) / 2)),
    right = norm(cross(fwd, cam.up)),
    up = cross(right, fwd);
  let tanX = 0.01,
    tanY = 0.01;
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
    [(x0 + x1) / 2, y0],
    [(x0 + x1) / 2, y1],
    [x0, (y0 + y1) / 2],
    [x1, (y0 + y1) / 2],
  ]) {
    const d = dir(x, y),
      z = Math.max(dot(d, fwd), 1e-3);
    tanX = Math.max(tanX, Math.abs(dot(d, right)) / z);
    tanY = Math.max(tanY, Math.abs(dot(d, up)) / z);
  }
  return { fwd, right, up, tanX, tanY };
}

export function pixelRect([x0, y0, x1, y1], W, H, pad = 2) {
  const a = Math.max(0, Math.floor((x0 + 1) * 0.5 * W) - pad),
    b = Math.max(0, Math.floor((1 - y1) * 0.5 * H) - pad);
  return [
    a,
    b,
    Math.min(W, Math.ceil((x1 + 1) * 0.5 * W) + pad) - a,
    Math.min(H, Math.ceil((1 - y0) * 0.5 * H) + pad) - b,
  ];
}

export function openingsFor(room, shared) {
  const own = room?.src?.windows ?? room?.src?.openings;
  if (Array.isArray(own)) return { list: own, own: true };
  const c = shared?.['buildings.chapel'];
  if (!room || !Array.isArray(c?.windows) || !ok3(c.origin)) return null;
  if (Math.hypot(...sub(c.origin, room.origin)) > 0.1 || Math.abs((c.rotY ?? 0) - room.rotY) > 0.01) return null;
  const list = [...c.windows, ...(c.door?.min ? [c.door] : [])];
  const dw = c.doorway;
  if (ok3(dw?.min) && ok3(dw?.max)) {
    const mid = [0, 1, 2].map((i) => (dw.min[i] + dw.max[i]) / 2),
      ax = [0, 1, 2].find((i) => Math.abs(dw.max[i] - dw.min[i]) < 0.05) ?? 2;
    const side = (s) => {
      const p = mid.slice();
      p[ax] += s;
      return room.inside(room.toWorld(p));
    };
    if (!(side(0.5) && side(-0.5))) list.push(dw);
  }
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const o of list)
    if (ok3(o?.min) && ok3(o?.max))
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], o.min[i], o.max[i]);
        hi[i] = Math.max(hi[i], o.min[i], o.max[i]);
      }
  if (c.outer?.hw > 0) {
    lo[0] = -c.outer.hw;
    hi[0] = c.outer.hw;
  }
  if (c.outer?.hd > 0) {
    lo[2] = Math.min(lo[2], -c.outer.hd);
    hi[2] = Math.max(hi[2], c.outer.hd);
  }
  const within = (p) => {
    const q = room.toLocal(p);
    return (
      q[0] > lo[0] + 0.1 &&
      q[0] < hi[0] - 0.1 &&
      q[2] > lo[2] + 0.1 &&
      q[2] < hi[2] - 0.1 &&
      q[1] > 0 &&
      q[1] < hi[1] + 1.5
    );
  };
  return { list, own: false, within };
}

export function createCulling(E, part, slotOf) {
  const DEFAULT = ['grass', 'trees', 'water'];
  const S = { on: false, rect: null, empty: false, slots: null, F2: null, fr: null, px: null };
  let key = null,
    shell,
    portals = null,
    src = null;
  const wrapped = new WeakSet();
  const culled = (d) => S.on && d.owner !== part.name && S.slots.includes(slotOf(d));
  const narrows = (owner) => /^grass-geometry/.test(owner || '');
  const wrapPart = (p) => {
    if (wrapped.has(p) || !narrows(p.name) || typeof p.api.update !== 'function') return;
    wrapped.add(p);
    const u = p.api.update;
    p.api.update = function (F, enc) {
      return u.call(this, S.F2 && culled({ owner: p.name, slot: p.slot }) ? S.F2 : F, enc);
    };
  };
  const wrapHook = (h) => {
    if (wrapped.has(h) || !narrows(h.owner)) return;
    wrapped.add(h);
    const r = h.run;
    h.run = function (enc, F) {
      if (!culled(h)) return r.call(this, enc, F);
      if (S.empty && h.stage !== 'pre') return;
      return r.call(this, enc, S.F2 || F);
    };
  };
  const wrapDraw = (d) => {
    if (wrapped.has(d) || !d.draw) return;
    wrapped.add(d);
    const r = d.draw,
      nar = narrows(d.owner);
    d.draw = function (rp, v, F) {
      if (v.kind !== 'main' || !culled(d) || (v.width && v.width !== E.T.w)) return r.call(this, rp, v, F);
      if (S.empty) return;
      const G = nar && S.F2 ? S.F2 : F;
      if (!S.px) return r.call(this, rp, v, G);
      rp.setScissorRect(S.px[0], S.px[1], S.px[2], S.px[3]);
      try {
        return r.call(this, rp, v, G);
      } finally {
        rp.setScissorRect(0, 0, E.T.w, E.T.h);
      }
    };
  };
  return {
    state: S,
    frame(F, room, want, scissor, auto = true) {
      S.on = false;
      S.F2 = null;
      S.fr = null;
      S.px = null;
      S.rect = null;
      S.empty = false;
      if (want === false || want === 0 || want === '0' || want === 'false' || !room) return null;
      if (key !== room || shell !== E.shared['buildings.chapel']) {
        key = room;
        shell = E.shared['buildings.chapel'];
        src = openingsFor(room, E.shared);
        portals = src && makePortals(src.list, room);
      }
      if (!portals || !room.inside(F.cam.position)) return null;
      if (!want && !src.own && !(auto && src.within(F.cam.position))) return null;
      S.slots = Array.isArray(want) ? want : typeof want === 'string' && want !== 'true' ? want.split(',') : DEFAULT;
      for (const p of E.parts) wrapPart(p);
      for (const h of E.hooks) wrapHook(h);
      for (const d of E.draws) if (d.owner !== part.name && S.slots.includes(slotOf(d))) wrapDraw(d);
      const cam = F.cam,
        rect = portalRect(portals, cam);
      S.on = true;
      S.rect = rect;
      S.empty = !rect;
      if (!rect) return { rect: null, empty: true };
      const [x0, y0, x1, y1] = rect;
      if ((x1 - x0) * (y1 - y0) > 3.2) {
        S.on = false;
        return { rect, empty: false };
      }
      const fr = (S.fr = rectFrustum(cam, rect));
      const m = E.persp(cam.position, fr.right, fr.up, fr.fwd, fr.tanX, fr.tanY);
      S.F2 = { ...F, viewProj: m, viewProjStable: m };
      if (scissor) S.px = pixelRect(rect, E.T.w, E.T.h);
      return { rect, empty: false, viewProj: m, ...fr };
    },
    off() {
      S.on = false;
      S.F2 = null;
      S.fr = null;
      S.px = null;
      S.rect = null;
      S.empty = false;
    },
  };
}
