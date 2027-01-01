import { EDIT, SHOT_LIST, DURATION, shotIndex } from '../core/edit.js';
import { TEAMS } from '../core/teams.js';
import { WORLD } from '../core/world.js';
import * as CAM from '../camera.js';

export function filmCamera(t, services = {}) {
  const i = shotIndex(t),
    S = SHOT_LIST[i];
  const sampler = TEAMS.surge?.sample || (EDIT.rig === 'legacy' ? null : TEAMS.camera.sample);
  let c;
  if (sampler) {
    c = { ...sampler(S, t, { impacts: services.impacts || WORLD.impacts, world: WORLD, services, shot: S }) };
    c.fovY ??= 2 * Math.atan((EDIT.sensorHeightMm ?? 24) / 2 / (c.focalMm || 24));
    if (c.fovY > Math.PI) c.fovY *= Math.PI / 180;
  } else c = { ...CAM.authoredCamera(t) };
  c.shot = i;
  c.t = t;
  return c;
}

export function sampleCams(get = filmCamera, per = 4, extra = []) {
  const out = [];
  for (const S of SHOT_LIST) {
    const t1 = Math.min(S.t1 ?? DURATION, DURATION),
      n = Math.max(2, Math.min(8, Math.round(per * Math.max(0.5, (t1 - S.t0) / 5))));
    for (let k = 0; k < n; k++) out.push(frame(get(S.t0 + 0.02 + ((t1 - S.t0 - 0.04) * k) / (n - 1)), S.index, S.id));
  }
  for (const c of extra)
    out.push(
      frame(
        { ...c, fovY: c.fovY ?? 2 * Math.atan(12 / (c.focalMm || 35)) },
        c.shot ?? SHOT_LIST.length,
        c.id || 'extra',
      ),
    );
  return out;
}

function moved(list) {
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1],
      b = list[i];
    if (
      a.shot === b.shot &&
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > 25
    )
      return true;
  }
  return false;
}

export function fromList(list, per = 4, extra = []) {
  const by = new Map(),
    retimed = moved(list);
  let prev = null,
    key = null;
  for (const c of list) {
    const k = c.shot ?? 0,
      jump =
        prev &&
        Math.hypot(
          c.position[0] - prev.position[0],
          c.position[1] - prev.position[1],
          c.position[2] - prev.position[2],
        ) > 25;
    if (!retimed) {
      key = k;
      if (!by.has(k)) by.set(k, []);
    } else if (!prev || jump) {
      key = by.size;
      by.set(key, []);
    }
    by.get(key).push(c);
    prev = c;
  }
  const out = [];
  let si = 0;
  for (const [k, L] of by) {
    const A = L[0].position,
      B = L[L.length - 1].position,
      moved = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    const n = Math.min(per, L.length, Math.max(2, Math.ceil(moved / 8) + 1));
    for (let i = 0; i < n; i++)
      out.push(
        frame(
          L[n === 1 ? 0 : Math.round((i / (n - 1)) * (L.length - 1))],
          si,
          typeof k === 'number' ? (SHOT_LIST[k]?.id ?? String(k)) : (k?.id ?? String(k)),
        ),
      );
    si++;
  }
  for (const c of extra)
    out.push(frame({ ...c, fovY: c.fovY ?? 2 * Math.atan(12 / (c.focalMm || 35)) }, c.into ?? si, c.id || 'extra'));
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function frame(c, shot, id) {
  const f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, c.up || [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan(c.fovY / 2);
  return {
    pos: [...c.position],
    target: [...c.target],
    f,
    r,
    u,
    ty,
    tx: (ty * 16) / 9,
    fovY: c.fovY,
    t: c.t,
    shot,
    id,
  };
}

export function makeView(world, cams, o = {}) {
  const H = o.height || 1080,
    margin = o.margin ?? 1.15,
    W = 320,
    Hh = 180,
    tol = o.tol ?? 1.2;
  const solid = world.meshes.filter(
    (m) =>
      m.geo?.ni &&
      !m.proxyOnly &&
      !(m.inst && m.inst[15]) &&
      !(m.noHeight && m.shadow === false) &&
      !/iron|cage|post|bal|murette|eave/.test(m.name || ''),
  );
  for (const c of cams) c.depth = new Float32Array(W * Hh).fill(1e9);
  for (const m of solid) {
    const { f, idx, ni, nv } = m.geo,
      cnt = m.inst ? m.inst.length / 16 : 1;
    const X = new Float32Array(nv * 3),
      P = new Float32Array(nv * 3);
    for (let q = 0; q < cnt; q++) {
      const M = m.inst ? m.inst.subarray(q * 16, q * 16 + 12) : null;
      for (let v = 0; v < nv; v++) {
        const x = f[v * 8],
          y = f[v * 8 + 1],
          z = f[v * 8 + 2];
        if (M) {
          X[v * 3] = M[0] * x + M[1] * y + M[2] * z + M[3];
          X[v * 3 + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
          X[v * 3 + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
        } else {
          X[v * 3] = x;
          X[v * 3 + 1] = y;
          X[v * 3 + 2] = z;
        }
      }
      for (const c of cams) {
        const D = c.depth;
        const [px, py, pz] = c.pos,
          [fx, fy, fz] = c.f,
          [rx, ry, rz] = c.r,
          [ux, uy, uz] = c.u;
        const sx = W / 2 / (c.tx * margin),
          sy = Hh / 2 / (c.ty * margin);
        for (let v = 0; v < nv * 3; v += 3) {
          const x = X[v] - px,
            y = X[v + 1] - py,
            z = X[v + 2] - pz,
            d = x * fx + y * fy + z * fz;
          P[v + 2] = d;
          if (d < 1) continue;
          const id = 1 / d;
          P[v] = W / 2 + (x * rx + y * ry + z * rz) * id * sx;
          P[v + 1] = Hh / 2 - (x * ux + y * uy + z * uz) * id * sy;
        }
        for (let t = 0; t < ni; t += 3) {
          const a = idx[t] * 3,
            b = idx[t + 1] * 3,
            e = idx[t + 2] * 3;
          const da = P[a + 2],
            db = P[b + 2],
            de = P[e + 2];
          if (da < 1 || db < 1 || de < 1) continue;
          const ax = P[a],
            ay = P[a + 1],
            bx0 = P[b],
            by0 = P[b + 1],
            cx0 = P[e],
            cy0 = P[e + 1];
          const x0 = Math.min(ax, bx0, cx0),
            x1 = Math.max(ax, bx0, cx0),
            y0 = Math.min(ay, by0, cy0),
            y1 = Math.max(ay, by0, cy0);
          if (x1 < 0 || y1 < 0 || x0 >= W || y0 >= Hh) continue;
          const i0 = Math.max(0, Math.floor(x0 + 0.5)),
            i1 = Math.min(W - 1, Math.floor(x1 - 0.5)),
            j0 = Math.max(0, Math.floor(y0 + 0.5)),
            j1 = Math.min(Hh - 1, Math.floor(y1 - 0.5));
          if (i1 < i0 || j1 < j0) {
            const i = Math.floor((ax + bx0 + cx0) / 3),
              j = Math.floor((ay + by0 + cy0) / 3);
            if (i >= 0 && j >= 0 && i < W && j < Hh) {
              const d = (da + db + de) / 3,
                k = j * W + i;
              if (d < D[k]) D[k] = d;
            }
            continue;
          }
          const bx = bx0 - ax,
            by = by0 - ay,
            cx = cx0 - ax,
            cy = cy0 - ay,
            det = bx * cy - by * cx;
          if (Math.abs(det) < 1e-9) continue;
          for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
              const ex = i + 0.5 - ax,
                ey = j + 0.5 - ay,
                s = (ex * cy - ey * cx) / det,
                g = (bx * ey - by * ex) / det;
              if (s < -0.02 || g < -0.02 || s + g > 1.02) continue;
              const d = da + s * (db - da) + g * (de - da);
              if (d < D[j * W + i]) D[j * W + i] = d;
            }
        }
      }
    }
  }
  const nShots = Math.max(...cams.map((c) => c.shot)) + 1;
  function look(p, n = null, r = 0.6, o2 = {}) {
    const shots = new Array(nShots).fill(0);
    let fp = 0,
      fpFar = 0,
      graze = 0,
      face = 0;
    if (p[1] + r < (o.floor ?? -2.5)) return { fp, fpFar, shots, graze, face };
    for (const c of cams) {
      const x = p[0] - c.pos[0],
        y = p[1] - c.pos[1],
        z = p[2] - c.pos[2];
      const d = x * c.f[0] + y * c.f[1] + z * c.f[2];
      if (d < 1) continue;
      const sx = (x * c.r[0] + y * c.r[1] + z * c.r[2]) / d / c.tx,
        sy = (x * c.u[0] + y * c.u[1] + z * c.u[2]) / d / c.ty;
      const rr = r / d / c.ty;
      if (Math.abs(sx) > margin + rr || Math.abs(sy) > margin + rr) continue;
      let ndv = 1;
      if (n) {
        const l = Math.hypot(x, y, z);
        ndv = -(n[0] * x + n[1] * y + n[2] * z) / l;
        if (ndv < (o2.minFacing ?? -0.2)) continue;
      }
      const ci = Math.floor(((sx / margin) * 0.5 + 0.5) * W),
        cj = Math.floor((0.5 - (sy / margin) * 0.5) * Hh);
      const k = Math.max(1, Math.min(6, Math.ceil((rr / margin) * Hh * 0.5)));
      let vis = !!o2.noOcclusion;
      for (let j = cj - k; j <= cj + k && !vis; j++)
        for (let i = ci - k; i <= ci + k; i++) {
          if (i < 0 || j < 0 || i >= W || j >= Hh) {
            vis = true;
            break;
          }
          if (d - r - tol <= c.depth[j * W + i]) {
            vis = true;
            break;
          }
        }
      if (!vis) continue;
      const f = (2 * c.ty * d) / H;
      if (!fp || f < fp) fp = f;
      if (f > fpFar) fpFar = f;
      if (!shots[c.shot] || f < shots[c.shot]) shots[c.shot] = f;
      graze = Math.max(graze, 1 - Math.min(1, Math.abs(ndv) * 3));
      face = Math.max(face, ndv);
    }
    return { fp, fpFar, shots, graze, face };
  }
  const seen = (p, n, r, o2) => look(p, n, r, o2).fp;
  return { cams, look, seen, height: H, shots: SHOT_LIST.map((s) => s.id) };
}
