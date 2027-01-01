//
import { LOCO as L } from './model/locoSpec.js';
import { LB, SB, gear } from './model/locoRig.js';
import { sampleGear } from './model/gear.js';
import { mul34, xf34 } from './model/track.js';
import { rigSpec, PARTS, BASE, BONE_COUNT, extraBase } from './rigspec.js';

export const STRIDE = 32;
const ID = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);

export function pose34({ position: p, quaternion: [x, y, z, w] }, o = ID()) {
  o[0] = 1 - 2 * (y * y + z * z);
  o[1] = 2 * (x * y + z * w);
  o[2] = 2 * (x * z - y * w);
  o[3] = 2 * (x * y - z * w);
  o[4] = 1 - 2 * (x * x + z * z);
  o[5] = 2 * (y * z + x * w);
  o[6] = 2 * (x * z + y * w);
  o[7] = 2 * (y * z - x * w);
  o[8] = 1 - 2 * (x * x + y * y);
  o[9] = p[0];
  o[10] = p[1];
  o[11] = p[2];
  return o;
}
function set(o, az, ay, x, y, z) {
  const c = Math.cos(az),
    s = Math.sin(az),
    cy = Math.cos(ay),
    sy = Math.sin(ay);
  o[0] = cy * c;
  o[1] = s;
  o[2] = -sy * c;
  o[3] = -cy * s;
  o[4] = c;
  o[5] = sy * s;
  o[6] = sy;
  o[7] = 0;
  o[8] = cy;
  o[9] = x;
  o[10] = y;
  o[11] = z;
}
const seg = (o, a, b, ox, oy) => set(o, Math.atan2(b[1] - a[1], b[0] - a[0]), 0, ox + a[0], oy + a[1], 0);
const st = {};
const relYaw = (M, d) => Math.atan2(-(d[0] * M[6] + d[2] * M[8]), d[0] * M[0] + d[2] * M[2]);

/*                                                 */
export function poseLocal(i, { crank, run, yaw = [0, 0], aim = [0, 0] }, out) {
  const V = rigSpec.vehicles[i];
  set(out[0], 0, 0, 0, 0, 0);
  V.extras.forEach((e, k) => set(out[extraBase(i) + k], 0, 0, ...e.pivot));
  if (i === 0) {
    const { g: G, tab } = gear();
    for (let k = 0; k < 4; k++) set(out[LB.drivers[k]], -crank, 0, -L.drivers[k], L.R, 0);
    const truck = (tb, wb, station, arm, r, a, fwd) => {
      const px = -(station + fwd * arm),
        d = fwd * arm;
      set(out[tb], 0, a, px, 0, 0);
      set(out[wb], -run / r, a, px + Math.cos(a) * d, r, -Math.sin(a) * d);
    };
    truck(LB.leadTruck, LB.leadWheel, L.lead, L.truckArm, L.Rl, yaw[0], 1);
    truck(LB.trailTruck, LB.trailWheel, L.trail, L.trailArm, L.Rt, yaw[1], -1);
    for (let s = 0; s < 2; s++) {
      sampleGear(tab, crank - (s * Math.PI) / 2, st);
      const b = LB.side(s),
        ox = -L.main,
        oy = L.R;
      for (let k = 0; k < 3; k++) set(out[b + k], 0, 0, -L.drivers[k + 1] + st.C[0], oy + st.C[1], 0);
      seg(out[b + SB.main], st.C, st.X, ox, oy);
      set(out[b + SB.xhead], 0, 0, ox + st.X[0], oy + st.X[1], 0);
      seg(out[b + SB.ecc], st.E, st.F, ox, oy);
      set(out[b + SB.link], st.psi, 0, ox + G.T[0], oy + G.T[1], 0);
      set(out[b + SB.die], st.psi, 0, ox + st.D[0], oy + st.D[1], 0);
      seg(out[b + SB.radius], st.D, st.R, ox, oy);
      set(out[b + SB.lever], -st.phi, 0, ox + st.R[0], oy + st.R[1], 0);
      seg(out[b + SB.union], st.K, st.U, ox, oy);
      set(out[b + SB.valve], 0, 0, ox + st.V[0], oy + st.V[1], 0);
      seg(out[b + SB.lift], st.Lp, tab.H, ox, oy);
      seg(out[b + SB.arm], G.W, tab.H, ox, oy);
    }
    return out;
  }
  const h = V.truckWB / 2;
  V.trucks.forEach((T, k) => {
    const a = yaw[k],
      c = Math.cos(a),
      s = Math.sin(a);
    set(out[1 + k], 0, a, -T, 0, 0);
    [h, -h].forEach((d, j) => set(out[3 + 2 * k + j], -run / V.wheelR + i * 1.7, a, -T + c * d, V.wheelR, -s * d));
  });
  set(out[7], 0, aim[0], -V.couplerF, V.couplerY, 0);
  set(out[8], 0, Math.PI + aim[1], -V.couplerR, V.couplerY, 0);
  return out;
}

export function createFallback(ctx) {
  const tr = ctx.train,
    Lay = ctx.layout,
    VS = rigSpec.vehicles,
    nv = Math.min(VS.length, tr.vehicles.length);
  const off = [];
  VS.reduce((o, v, i) => {
    off.push(tr.vehicles[i]?.offset ?? o);
    return o + v.length;
  }, 0);
  const loc = PARTS.map((p) => p.map(ID)),
    tmp = ID(),
    Ms = VS.map(ID);
  const now = new Float64Array(BONE_COUNT * 12),
    prev = new Float64Array(BONE_COUNT * 12);
  const { phase } = gear(),
    D = ctx.physics?.duration ?? Lay.DURATION ?? 35;
  const cl = (t) => Math.min(D, Math.max(-(tr.preroll ?? 0), t));
  const d3 = (a, b) => [a[0] - b[0], 0, a[2] - b[2]];
  function solve(t, W) {
    const q = tr.state(t),
      s0 = q.s ?? tr.frontS(t);
    const crank =
      q.beats !== undefined && !ctx.physics?.fallback ? (q.beats * Math.PI) / 2 + phase : (q.wheelDistance ?? s0) / L.R;
    for (let i = 0; i < nv; i++) pose34(tr.pose(i, t), Ms[i]);
    for (let i = 0; i < nv; i++) {
      const V = VS[i],
        s = s0 - off[i],
        M = Ms[i],
        st2 = { crank, run: s };
      if (i) {
        st2.yaw = V.trucks.map((T) => relYaw(M, Lay.trackTangent(s - T)));
        const aimAt = (j, mine, theirs, dir) => {
          const a = xf34(M, [-mine, L.couplerY, 0]),
            b = xf34(Ms[j], [-theirs, L.couplerY, 0]);
          return Math.max(-0.26, Math.min(0.26, relYaw(M, dir > 0 ? d3(b, a) : d3(a, b))));
        };
        st2.aim = [
          aimAt(i - 1, V.couplerF, VS[i - 1].couplerR, 1),
          i + 1 < nv ? aimAt(i + 1, V.couplerR, VS[i + 1].couplerF, -1) : 0,
        ];
      } else {
        const radial = (station, arm, fwd) => {
          const p = xf34(M, [-(station + fwd * arm), 0, 0]),
            a = Lay.trackPos(s - station);
          return relYaw(M, fwd > 0 ? d3(a, p) : d3(p, a));
        };
        st2.yaw = [radial(L.lead, L.truckArm, 1), radial(L.trail, L.trailArm, -1)];
      }
      poseLocal(i, st2, loc[i]);
      loc[i].forEach((m, b) => {
        mul34(M, m, tmp);
        W.set(tmp, (BASE[i] + b) * 12);
      });
    }
  }
  const rig = {
    fallback: true,
    nv,
    table: new Float32Array(BONE_COUNT * STRIDE),
    gpu: null,
    t: NaN,
    prevT: NaN,
    matrices: now,
    prevMatrices: prev,
    matricesAt(t, o = new Float32Array(BONE_COUNT * 12)) {
      solve(t, o);
      return o;
    },
    index: (i, name) => {
      const k = PARTS[i]?.indexOf(name) ?? -1;
      return k < 0 ? -1 : BASE[i] + k;
    },
    pose: (i, t) => tr.pose(i, t),
    apply: (i, t, p) => xf34(pose34(tr.pose(i, t)), p),
    stationOf: (i, t) => tr.frontS(cl(t)) - off[i],
    update(t, fr) {
      const pt = typeof fr === 'number' ? fr : (fr?.prevT ?? t);
      if (t === rig.t && pt === rig.prevT) return rig;
      solve(pt, prev);
      solve(t, now);
      for (let b = 0; b < BONE_COUNT; b++)
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 4; c++) {
            rig.table[b * STRIDE + r * 4 + c] = now[b * 12 + c * 3 + r];
            rig.table[b * STRIDE + 12 + r * 4 + c] = prev[b * 12 + c * 3 + r];
          }
      rig.t = t;
      rig.prevT = pt;
      if (rig.gpu) ctx.device.queue.writeBuffer(rig.gpu, 0, rig.table);
      return rig;
    },
    gpuBuffer() {
      if (!rig.gpu) {
        rig.gpu = ctx.device.createBuffer({
          size: rig.table.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        ctx.device.queue.writeBuffer(rig.gpu, 0, rig.table);
      }
      return rig.gpu;
    },
    dispose() {
      rig.gpu?.destroy();
      rig.gpu = null;
    },
  };
  return rig;
}

/*                                                              */
export function fallbackPhysics(desc) {
  rigSpec.vehicles.forEach((V, i) => {
    const d = desc.train?.vehicles?.[i];
    if (!d) return;
    if (!i) {
      const old = d.axles || [],
        sum = (f) => old.filter(f).reduce((a, x) => a + (x.share ?? 1), 0),
        sd = sum((x) => x.driven) || 0.84,
        so = sum((x) => !x.driven) || 0.16;
      const ax = (station, radius, driven) => ({
        station,
        radius,
        driven,
        support: station < 7.8 ? 0 : 1,
        share: driven ? sd / 4 : so / 2,
      });
      d.supports = [L.drivers[0], L.drivers[3]];
      d.axles = [ax(L.lead, L.Rl, false), ...L.drivers.map((s) => ax(s, L.R, true)), ax(L.trail, L.Rt, false)];
      d.steam = {
        ...(d.steam || {}),
        crank: L.crank,
        rod: L.mainRod,
        cylStation: L.cyl,
        mainStation: L.main,
        spacing: L.cylZ,
      };
    } else {
      d.supports = V.trucks.slice();
      d.axles = V.trucks.flatMap((T, k) =>
        [-1, 1].map((j) => ({ station: T + (j * V.truckWB) / 2, radius: V.wheelR, support: k, share: 1 })),
      );
    }
  });
}
