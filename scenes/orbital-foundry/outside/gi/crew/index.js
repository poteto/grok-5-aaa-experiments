import { L } from './hook.js';
import { traceWgsl, DIRS, UROWS } from './trace.js';
import { buildProxies, warmParts } from './proxy.js';
import { GI_STRENGTH } from './strength.js';
import { GI_ENV_WGSL, GI_SUN_WGSL } from '../hook.js';
const G = globalThis,
  cfg = G.__cfg || {},
  strength = +(cfg.giStrength ?? GI_STRENGTH);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const up = Math.min(1, Math.max(0, (strength - 1) * 2));

const FIT = [1.6, 0.6, up, 1 + 1.2 * up];
let S = null;

const vivid = (c) => {
  const y = dot(c, [0.2126, 0.7152, 0.0722]);
  return c.map((v) => Math.min(0.9, Math.max(0, y + (v - y) * (1 + 0.4 * up))));
};
function shared(device) {
  if (S?.device === device) return S;
  return (S = {
    device,
    buf: device.createBuffer({ label: 'gi-crew', size: L.ROWS * 16, usage: 136 }),
    B: new Float32Array(L.TMP * 4),
    W: new Float32Array(L.NSP * 12),
  });
}
const reg = () => {
  (G.__gi ||= {}).crewData = (d) => shared(d).buf;
};
if (strength > 0) reg();
function pipes(device, ctx) {
  const D = shared(device);
  return (D.pipes ||= (async () => {
    const omit = ['motion', 'emission', 'lobes', 'source', 'albedo'];
    const module = device.createShaderModule({
      code: ctx.wgsl(0, { omit }) + traceWgsl(GI_ENV_WGSL + '\n' + GI_SUN_WGSL),
      label: 'gi-crew',
    });
    const ent = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
    const layout = device.createBindGroupLayout({
      entries: [ent(0, 'uniform'), ent(1, 'storage'), ent(2, 'read-only-storage')],
    });
    const pl = device.createPipelineLayout({ bindGroupLayouts: [ctx.layout(omit), layout] });
    const [prep, bounce, gather] = await Promise.all(
      ['gcPrep', 'gcBounce', 'gcGather'].map((entryPoint) =>
        device.createComputePipelineAsync({
          label: 'gi-crew-' + entryPoint,
          layout: pl,
          compute: { module, entryPoint },
        }),
      ),
    );
    return { omit, layout, prep, bounce, gather };
  })());
}
export const attach = (...a) =>
  strength > 0 &&
  (reg(),
  create(...a).catch((e) => {
    G.__outside?.errors?.push('gi crew: ' + e.message);
  }));
export const warm = (d, c) => {
  if (strength > 0) {
    reg();
    pipes(d, c).catch(() => 0);
  }
};
async function create(device, ctx, rec, sc) {
  const D = shared(device),
    P = await pipes(device, ctx),
    B = D.B;
  const i = Math.max(
    0,
    ctx.film.shots.findIndex((s) => s.id === rec.id || G.__outsideLook?.byShot?.[s.id] === rec),
  );
  const at = buildProxies(rec, ctx.scene, i, ctx.film.shots[i]),
    warm = up > 0 ? warmParts(rec, ctx.scene, i, ctx.film.shots[i]) : null;
  const U = new Float32Array(UROWS * 4),
    ub = device.createBuffer({ size: U.byteLength, usage: 72 });
  const put = (A, r, a, b = 0, c = 0, d = 0) => {
    const o = r * 4;
    if (typeof a === 'number') {
      A[o] = a;
      A[o + 1] = b;
      A[o + 2] = c;
      A[o + 3] = d;
    } else {
      A[o] = a[0];
      A[o + 1] = a[1];
      A[o + 2] = a[2];
      A[o + 3] = b;
    }
  };
  DIRS.forEach((d, k) => put(U, 24 + k, d));
  const h = rec.hull,
    rooms = (sc.rooms || []).slice(0, 2);
  put(U, 0, 0, 0, 0, 1 + 0.4 * up);
  put(U, 2, h.o, h.r);
  put(U, 3, h.x);
  put(U, 20, ...FIT);
  rooms.forEach((r, k) => {
    const b = 8 + k * 6;
    put(U, b, r.o, 1);
    put(U, b + 1, r.x, r.door[0]);
    put(U, b + 2, r.y, r.door[1]);
    put(U, b + 3, r.z, r.wall);
    put(U, b + 4, r.min);
    put(U, b + 5, r.max);
  });
  device.queue.writeBuffer(ub, 0, U);
  const dyn = U.slice(20, 28),
    fixed = rec.id === 'lock' ? 10 : 8;
  let grp = null,
    done = null;
  const ctr = (cs) => {
    const m = [0, 0, 0];
    for (const c of cs) for (let a = 0; a < 3; a++) m[a] += (c.a[a] + c.b[a]) / 2 / cs.length;
    return m;
  };
  rec.__giCrew = {
    frame(enc, f) {
      const Tg = f.targets,
        cam = f.camera;
      if (!cam?.forward || done === enc) return;
      done = enc;
      const step = Math.max(fixed, Math.ceil(Tg.width / L.MAXW), Math.ceil(Tg.height / L.MAXH));
      const gw = Math.ceil(Tg.width / step),
        gh = Math.ceil(Tg.height / step),
        reach = 1.8;
      const eye = Array.from(f.camPos || cam.position),
        fw = cam.forward,
        rt = cam.right,
        uv = cam.up,
        ty = cam.tanHalfY,
        tx = ty * (cam.aspect || Tg.width / Tg.height);
      const by = new Map();
      for (const c of at(f.local ?? 0)) {
        if (!Number.isFinite(c.a[0] + c.a[1] + c.a[2] + c.b[0] + c.b[1] + c.b[2] + c.r)) continue;
        if (!by.has(c.own)) by.set(c.own, []);
        by.get(c.own).push(c);
      }
      let cls = [];
      const loose = [];
      for (const [own, cs] of by) (own < 16 ? cls : loose).push({ cs, m: ctr(cs) });
      for (const l of loose) {
        let b,
          bd = 1.6;
        for (const c of cls) {
          const d = len(sub(c.m, l.m));
          if (d < bd) {
            bd = d;
            b = c;
          }
        }
        if (b) b.cs = b.cs.concat(l.cs);
        else cls.push(l);
      }
      for (const c of cls) {
        c.m = ctr(c.cs);
        c.r = 0;
        for (const p of c.cs) c.r = Math.max(c.r, len(sub(p.a, c.m)) + p.r, len(sub(p.b, c.m)) + p.r);
        const v = sub(c.m, eye),
          z = dot(v, fw),
          R = (c.r + reach) * 1.4;
        c.d = len(v);
        c.seen = z > -R && Math.abs(dot(v, rt)) - z * tx < R && Math.abs(dot(v, uv)) - z * ty < R && c.d < 60;
      }
      cls = cls
        .filter((c) => c.seen)
        .sort((a, b) => a.d - b.d)
        .slice(0, L.NCL);
      B.fill(0, 0, L.PRIM * 4);
      let n = 0;
      const all = [0, 0, 0];
      cls.forEach((c, k) => {
        const cs = c.cs.slice(0, Math.min(34, L.NPRIM - n));
        const room = rooms.find((r) => {
          const v = sub(c.m, r.o),
            y = dot(v, r.y);
          return y < 0.3 && y > r.min[1] && Math.abs(dot(v, r.x)) < r.max[0] && Math.abs(dot(v, r.z)) < r.max[2];
        });
        let ax,
          o,
          sp = 0.6;
        if (room) {
          ax = room.y;
          const y = dot(sub(c.m, room.o), ax),
            y0 = Math.max(room.min[1] + 0.15, y - 0.6);
          sp = Math.min(0.6, Math.max(0.2, (0.4 - y0) / 2));
          o = c.m.map((v, a) => v + ax[a] * (y0 - y));
        } else {
          const v = sub(c.m, h.o),
            x = dot(v, h.x),
            rv = v.map((w, a) => w - h.x[a] * x),
            D0 = len(rv) || 1;
          ax = rv.map((w) => w / D0);
          const off = D0 - h.at(x),
            o0 = Math.max(0.2, off - 0.6);
          o = c.m.map((v, a) => v + ax[a] * (o0 - off));
        }
        const b = L.CL + k * 4;
        put(B, b, c.m, c.r);
        put(B, b + 1, o, sp);
        put(B, b + 2, n, cs.length, cs.length, 0);
        put(B, b + 3, ax);
        for (const p of cs) {
          const j = L.PRIM + n++ * L.PW;
          let ab = sub(p.b, p.a),
            l2 = dot(ab, ab);
          if (l2 < 1e-4) {
            ab = [0.01, 0, 0];
            l2 = 1e-4;
          }
          put(B, j, p.a, p.r);
          put(B, j + 1, ab, 1 / l2);
          put(B, j + 2, p.own < 16 || !up ? p.alb : vivid(p.alb), p.piece);
          put(B, j + 11, k);
        }
        for (let a = 0; a < 3; a++) all[a] += c.m[a] / cls.length;
      });
      let R = 0;
      for (const c of cls) R = Math.max(R, len(sub(c.m, all)) + c.r + reach);
      const hf = (step >> 1) + 0.5;
      put(B, 0, eye, cls.length ? 1 : 0);
      put(B, 1, [rt[0] / tx, rt[1] / tx, rt[2] / tx], gw);
      put(B, 2, [uv[0] / ty, uv[1] / ty, uv[2] / ty], gh);
      put(B, 3, fw, step);
      put(B, 4, up);
      put(B, 7, Tg.width, Tg.height, hf, hf);
      put(B, 8, all, R);
      device.queue.writeBuffer(D.buf, 0, B, 0, (L.PRIM + n * L.PW) * 4);
      if (!cls.length) return;
      let ns = 0;
      if (warm) {
        const near = (s) => {
          const ab = sub(s.b, s.a),
            l2 = Math.max(dot(ab, ab), 1e-4);
          let bd = 1e9;
          for (const c of cls) {
            const t = Math.min(1, Math.max(0, dot(sub(c.m, s.a), ab) / l2));
            bd = Math.min(
              bd,
              len(
                sub(
                  c.m,
                  s.a.map((v, a) => v + ab[a] * t),
                ),
              ) - c.r,
            );
          }
          return bd;
        };
        for (const s of warm(f.local ?? 0)
          .map((s) => ({ ...s, d: near(s) }))
          .filter((s) => s.d < s.r)
          .sort((a, b) => a.d - b.d)
          .slice(0, L.NSP)) {
          let ab = sub(s.b, s.a),
            l2 = dot(ab, ab);
          if (l2 < 1e-4) {
            ab = [0.01, 0, 0];
            l2 = 1e-4;
          }
          put(D.W, ns * 3, s.a, s.r);
          put(D.W, ns * 3 + 1, ab, 1 / l2);
          put(D.W, ns * 3 + 2, s.col);
          ns++;
        }
        if (ns) device.queue.writeBuffer(D.buf, L.SP * 16, D.W, 0, ns * 12);
      }
      dyn.set([gw, gh, step, n, cls.length, ns]);
      device.queue.writeBuffer(ub, 80, dyn);
      if (grp?.T !== Tg)
        grp = {
          T: Tg,
          g0: ctx.bind(Tg, P.omit),
          g1: device.createBindGroup({
            layout: P.layout,
            entries: [ub, D.buf, G.__gi.data(device)].map((buffer, binding) => ({ binding, resource: { buffer } })),
          }),
        };
      const c = enc.beginComputePass({ label: 'gi-crew' });
      c.setBindGroup(0, grp.g0);
      c.setBindGroup(1, grp.g1);
      c.setPipeline(P.prep);
      c.dispatchWorkgroups(
        Math.ceil((L.NPRIM * 6 + L.NCL * L.NE * L.ND + (L.NCL * L.SM * L.SM) / 4 + cls.length * L.NP) / 64),
      );
      c.setPipeline(P.bounce);
      c.dispatchWorkgroups(Math.ceil((n * 6) / 64));
      c.setPipeline(P.gather);
      c.dispatchWorkgroups(Math.ceil(gw / 8), Math.ceil(gh / 8));
      c.end();
    },
  };
}
