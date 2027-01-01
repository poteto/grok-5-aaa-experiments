//
import { Walschaerts, sampleGear } from './gear.js';
import { id34, setZY, inv34 } from './xf.js';

export const TAU = Math.PI * 2;
export const GAUGE_HALF = 0.75;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/*                                                                                          */
export function fitGear(crank = 0.381, rod = 3.3, g = {}) {
  const k = rod / 3.3,
    q = crank / 0.381;
  return {
    r: crank,
    L: rod,
    e: g.e ?? 0,
    lap: 0.034 * q,
    lead: 0.006,
    re: 0.2 * Math.min(1.15, Math.max(0.85, q)),
    T: [1.98 * k, 0.7],
    foot: [-0.03, -0.6],
    Lr: 1.42 * k,
    a: 0.1,
    Lu: 0.4 * Math.max(0.8, k),
    zvOverride: 0.58,
    liftS: 0.18,
    Llift: 0.42,
    Larm: 0.3,
    W: [1.98 * k + 0.48, 1.12],
    ...g,
  };
}
const wheel = (w, station, radius, arm) => (w === null ? null : { station, radius, arm, ...(w || {}) });

/*                                                              */
export function resolveVehicle(v = {}, i = 0) {
  const isLoco = v.type ? v.type === 'loco' || v.type === 'locomotive' : i === 0;
  const look = v.look || v.kind || (isLoco ? 'loco' : i === 1 ? 'tender' : 'box');
  const o = {
    ...v,
    index: i,
    look,
    type: isLoco ? 'loco' : 'car',
    couplerY: v.couplerY ?? 0.876,
    extras: v.extras || [],
    space: v.space,
  };
  if (isLoco) {
    const R = (o.driverRadius = v.driverRadius ?? 0.75);
    const n = v.driverCount ?? 4,
      pitch = v.driverPitch ?? 2 * R + 0.25,
      d0 = v.firstDriver ?? 5.2;
    o.drivers = v.drivers || Array.from({ length: n }, (_, k) => d0 + k * pitch);
    o.mainDriver = v.mainDriver ?? Math.min(o.drivers.length - 1, o.drivers.length >= 4 ? 2 : 1);
    o.mainStation = o.drivers[o.mainDriver];
    o.length = v.length ?? 14.6;
    o.crank = v.crank ?? 0.381;
    o.rod =
      v.rod ??
      (v.cylinder != null
        ? clamp(+(o.mainStation - v.cylinder - 1.48).toFixed(3), 2.4, 3.8)
        : clamp(o.mainStation - 3.2, 2.4, 3.3));
    o.cylinder = v.cylinder ?? +(o.mainStation - o.rod - 1.48).toFixed(3);
    o.cylinderLength = v.cylinderLength ?? 1.12;
    o.bore = v.bore ?? 0.635;
    o.quarter = v.quarter ?? Math.PI / 2;
    const cf = v.lead,
      ct = v.trail;
    o.lead = wheel(cf, 2.4, 0.42, Math.min(1.9, (o.drivers[0] - (cf?.station ?? 2.4)) * 0.8));
    const last = o.drivers[o.drivers.length - 1];
    o.trail = wheel(
      ct,
      Math.min(o.length - 1.3, Math.max(13.2, last + 2.4)),
      0.55,
      Math.max(0.6, Math.min(1.6, ((ct?.station ?? 13.2) - last) * 0.8)),
    );
    o.supports = v.supports || [o.drivers[0], last];
    o.planes = {
      coupling: 0.905,
      main: 1.07,
      eccentric: 1.185,
      link: 1.235,
      lever: 1.27,
      lift: 1.195,
      ...(v.planes || {}),
    };
    o.cylinderZ = v.cylinderZ ?? o.planes.main;
    o.couplerR = v.couplerR ?? +(o.length - 0.2).toFixed(3);
    o.couplerF = v.couplerF ?? null;
    o.gear = fitGear(o.crank, o.rod, v.gear || {});
    o.die = v.die ?? -0.2;
    o.springHeight = v.springHeight ?? 0.9;
    return o;
  }
  o.length = v.length ?? (look === 'tender' ? 9.4 : 13);
  const inset =
    look === 'tender' ? Math.min(2.0, o.length * 0.22) : look === 'caboose' ? 2.3 : +(o.length * 0.14).toFixed(3);
  const trucks = v.trucks || [v.truckF ?? inset, v.truckR ?? +(o.length - inset).toFixed(3)];
  const wb = v.truckWB ?? 1.68,
    wr = v.wheelR ?? 0.42;
  o.trucks = trucks.map((t) => {
    const T = typeof t === 'number' ? { station: t } : { ...t };
    const na = T.count ?? 2,
      w = T.wheelbase ?? wb;
    T.radius = T.radius ?? wr;
    //
    T.axles = T.axles || Array.from({ length: na }, (_, k) => (na === 1 ? 0 : w / 2 - (k * w) / (na - 1)));
    T.wheelbase = T.wheelbase ?? Math.max(0.8, T.axles[0] - T.axles[T.axles.length - 1]);
    return T;
  });
  o.supports = [o.trucks[0].station, o.trucks[o.trucks.length - 1].station];
  o.couplerF = v.couplerF ?? v.pinF ?? (look === 'tender' ? 0.3 : 0.4);
  o.couplerR = v.couplerR ?? v.pinR ?? o.length - 0.4;
  o.springHeight = v.springHeight ?? 0.6;
  return o;
}
export function resolveVehicles(spec) {
  const list = Array.isArray(spec) ? spec : spec.vehicles;
  return list.map((v, i) =>
    resolveVehicle(
      {
        space: spec.space,
        restAngle: spec.restAngle,
        planesIn: spec.planesIn,
        rearCouplerYaw: spec.rearCouplerYaw,
        ...v,
      },
      i,
    ),
  );
}

export const SIDE_PARTS = ['main', 'xhead', 'ecc', 'link', 'die', 'radius', 'lever', 'union', 'valve', 'lift', 'arm'];

function makeGearSet(V) {
  const G = new Walschaerts(V.gear),
    tab = G.table(V.die, 360);
  let ok = true;
  for (let i = 0; i < tab.n; i++)
    if (!Number.isFinite(tab.phi[i]) || Math.abs(tab.phi[i]) > 1.2) {
      ok = false;
      break;
    }
  const rel = G.releaseAngles(tab);
  return { G, tab, ok, release: rel };
}

/*                                                                                      */
export function gearPart(V, gs, st, part, out) {
  const G = gs.G,
    P = V.planes,
    ox = -V.mainStation,
    oy = V.driverRadius;
  let a,
    b = null,
    ang = 0,
    z = P.link;
  switch (part) {
    case 'main':
      a = st.C;
      b = st.X;
      z = P.main;
      break;
    case 'xhead':
      a = st.X;
      z = P.main;
      break;
    case 'ecc':
      a = st.E;
      b = st.F;
      z = P.eccentric;
      break;
    case 'link':
      a = G.T;
      ang = st.psi;
      break;
    case 'die':
      a = st.D;
      ang = st.psi;
      break;
    case 'radius':
      a = st.D;
      b = st.R;
      break;
    case 'lever':
      a = st.R;
      ang = -st.phi;
      z = P.lever;
      break;
    case 'union':
      a = st.K;
      b = st.U;
      z = P.lever;
      break;
    case 'valve':
      a = st.V;
      break;
    case 'lift':
      a = st.Lp;
      b = gs.tab.H;
      z = P.lift;
      break;
    default:
      a = G.W;
      b = gs.tab.H;
      z = P.lift;
  }
  out[0] = ox + a[0];
  out[1] = oy + a[1];
  out[2] = b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : ang;
  out[3] = z;
  return out;
}
/*                                                                                             */
export function restLocal(L, bone, th, out = id34()) {
  const V = L.v,
    pm = V.planesIn === 'transform' ? 1 : 0;
  out.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  const sideSign = bone.side === 'L' ? -1 : 1;
  switch (bone.kind) {
    case 'wheel':
      setZY(out, 0, bone.driven ? -th : 0, 0, -bone.station, bone.radius, 0);
      break;
    case 'truck':
      setZY(out, 0, 0, 0, -bone.origin, 0, 0);
      break;
    case 'coupler':
      setZY(out, 0, 0, bone.dir < 0 && V.rearCouplerYaw !== false ? Math.PI : 0, -bone.station, V.couplerY, 0);
      break;
    case 'cpl':
    case 'rod': {
      const st = sampleGear(L.gs.tab, bone.side === 'L' ? th - V.quarter : th, {});
      if (bone.kind === 'cpl')
        setZY(out, 0, 0, 0, -bone.station + st.C[0], V.driverRadius + st.C[1], pm * sideSign * V.planes.coupling);
      else {
        const g = gearPart(V, L.gs, st, bone.part, [0, 0, 0, 0]);
        setZY(out, 0, g[2], 0, g[0], g[1], pm * sideSign * g[3]);
      }
      break;
    }
    case 'extra':
      if (bone.type !== 'shift') setZY(out, 0, 0, 0, bone.pivot[0], bone.pivot[1], bone.pivot[2]);
      break;
  }
  return out;
}

//
export const ANCHOR_ALIAS = {
  cockFrontR: 'cockRF',
  cockRearR: 'cockRB',
  cockFrontL: 'cockLF',
  cockRearL: 'cockLB',
  sandR: 'sandR1',
  sandL: 'sandL1',
  cabooseStack: 'cabooseStove',
  'cock.frontR': 'cockRF',
  'cock.rearR': 'cockRB',
  'cock.frontL': 'cockLF',
  'cock.rearL': 'cockLB',
  'deck.R': 'cockRF',
  'deck.L': 'cockLF',
};

function defaultAnchors(V) {
  const A = {};
  const add = (name, kind, position, direction, extra = {}) => {
    A[name] = { name, kind, position, direction, frame: 'body', ...extra };
  };
  if (V.type === 'loco') {
    const cx = -V.cylinder,
      h = V.cylinderLength / 2 - 0.15,
      cy = Math.max(0.22, V.driverRadius + V.gear.e - V.bore / 2 - 0.19);
    add('stack', 'stack', [cx, V.stackTop ?? 4.62, 0], [0, 1, 0], { radius: 0.25 });
    for (const [s, z] of [
      ['R', 1],
      ['L', -1],
    ]) {
      const q = z < 0 ? V.quarter : 0;
      add(`cock${s}F`, 'cock', [cx + h, cy, z * (V.cylinderZ + 0.1)], [0.6, -0.22, z * 0.75], {
        side: z,
        end: 'front',
        phase: q,
      });
      add(`cock${s}B`, 'cock', [cx - h, cy, z * (V.cylinderZ + 0.1)], [0.3, -0.22, z * 0.75], {
        side: z,
        end: 'rear',
        phase: q + Math.PI,
      });
      add(`sand${s}1`, 'sand', [-V.drivers[0] + 0.62, 0.12, z * 0.76], [-0.25, -1, 0], { side: z });
      add(`sand${s}2`, 'sand', [-V.mainStation + 0.62, 0.12, z * 0.76], [-0.25, -1, 0], { side: z });
    }
    add('ashpan', 'ashpan', [-V.drivers[V.drivers.length - 1] - 1.55, 1.0, 0], [0, -1, 0]);
  } else if (V.look === 'caboose')
    add(
      'cabooseStove',
      'stove',
      [-Math.min(7.65, V.length * 0.64), Math.max(4.5, (V.height ?? 4) + 0.5), 0.6],
      [0, 1, 0],
    );
  return A;
}
const isPt = (p) => p && typeof p === 'object' && p.length >= 3 && typeof p[0] === 'number';
/*                                                                            */
export function normalizeAnchors(src = {}) {
  const out = {};
  const put = (name, a) => {
    name = ANCHOR_ALIAS[name] || name;
    if (a === null) {
      out[name] = null;
      return;
    }
    if (isPt(a)) {
      out[name] = { ...(out[name] || {}), position: Array.from(a).slice(0, 3) };
      return;
    }
    const p = a && (a.position || a.pos);
    if (!isPt(p)) return;
    const { pos, dir, ...rest } = a;
    out[name] = { ...(out[name] || {}), ...rest, position: Array.from(p).slice(0, 3) };
    if (dir) out[name].direction = Array.from(dir);
    delete out[name].side;
    if (Array.isArray(out[name].contact)) out[name].contact = Array.from(out[name].contact);
  };
  const ns = { 1: 0, '-1': 0 };
  for (const c of Array.isArray(src.cocks) ? src.cocks : [])
    if (c?.pos)
      put(`cock${(c.side ?? c.pos[2]) < 0 ? 'L' : 'R'}${/^(r|b)/.test(c.end || 'front') ? 'B' : 'F'}`, {
        pos: c.pos,
        dir: c.dir || undefined,
      });
  for (const c of Array.isArray(src.sanders) ? src.sanders : [])
    if (c?.pos) {
      const s = c.pos[2] < 0 ? -1 : 1;
      put(`sand${s < 0 ? 'L' : 'R'}${++ns[s]}`, { pos: c.pos, contact: c.contact });
    }
  for (const [k, a] of Object.entries(src)) if (k !== 'cocks' && k !== 'sanders') put(k, a);
  if (typeof src.stackRadius === 'number' && out.stack) out.stack.radius = src.stackRadius;
  return out;
}
function mergeAnchors(A, src, V) {
  for (const [name, o0] of Object.entries(normalizeAnchors(src || {}))) {
    if (o0 === null) {
      delete A[name];
      continue;
    }
    const o = {};
    for (const k in o0) if (o0[k] !== undefined) o[k] = o0[k];
    const z = o.position[2] < 0 ? -1 : 1,
      kind = o.kind || (/^sand/.test(name) ? 'sand' : /^cock/.test(name) ? 'cock' : name);
    const d = A[name] || {
      name,
      kind,
      direction:
        kind === 'sand'
          ? [-0.25, -1, 0]
          : kind === 'cock'
            ? [0.5, -0.22, z * 0.75]
            : name === 'headlamp'
              ? [1, 0, 0]
              : [0, 1, 0],
      frame: 'body',
      ...(kind === 'sand' || kind === 'cock' ? { side: z } : {}),
    };
    A[name] = { ...d, ...o, name };
    if (o.bone) A[name].frame = o.bone;
  }
  for (const a of Object.values(A)) {
    a.vehicle = V.index;
    const l = Math.hypot(...a.direction) || 1;
    a.direction = a.direction.map((x) => x / l);
  }
  return A;
}

function vehicleLayout(V, base) {
  const bones = [],
    index = {};
  const add = (name, kind, o = {}) => {
    const b = { name, kind, local: bones.length, index: base + bones.length, frame: 'chassis', ...o };
    index[name] = b.index;
    bones.push(b);
    return b;
  };
  const L = { v: V, bones, index, base };
  add('body', 'body', { frame: 'body' });
  add('chassis', 'chassis');
  if (V.type === 'loco') {
    let gs = makeGearSet(V);
    if (!gs.ok) {
      console.warn('motion: valve gear did not close; using the fitted default');
      V.gear = fitGear(V.crank, V.rod);
      V.die = -0.15;
      gs = makeGearSet(V);
    }
    L.gs = gs;
    V.drivers.forEach((station, k) => add('driver' + k, 'wheel', { station, radius: V.driverRadius, driven: true }));
    for (const [nm, T, sg] of [
      ['lead', V.lead, -1],
      ['trail', V.trail, 1],
    ])
      if (T) {
        //
        const pivot = T.station - sg * T.arm;
        const t = add(nm + 'Truck', 'truck', { station: T.station, pivot, arm: T.arm, radial: true });
        t.origin = V.truckOrigin === 'axle' ? T.station : pivot;
        add(nm + 'Wheel', 'wheel', { station: T.station, radius: T.radius, truck: t.local });
      }
    for (const s of ['R', 'L']) {
      for (let k = 0; k + 1 < V.drivers.length; k++)
        add(`cpl${k}.${s}`, 'cpl', {
          side: s,
          part: 'cpl',
          station: V.drivers[k + 1],
          length: V.drivers[k + 1] - V.drivers[k],
          z: V.planes.coupling,
        });
      const G = gs.G,
        len = { main: G.L, ecc: G.Lecc, radius: G.Lr, union: G.Lu, lift: G.Llift, arm: G.Larm, lever: G.a + G.b };
      const st = G.solve(0, V.die);
      for (const p of SIDE_PARTS) {
        const z = gearPart(V, gs, st, p, [0, 0, 0, 0])[3];
        add(`${p}.${s}`, 'rod', {
          side: s,
          part: p,
          z,
          length: len[p] ?? 0,
          frame: p === 'main' || p === 'ecc' ? 'bridge' : 'body',
        });
      }
    }
  } else {
    let w = 0;
    V.trucks.forEach((T, k) => {
      const t = add('truck' + k, 'truck', { station: T.station, origin: T.station, wheelbase: T.wheelbase });
      for (const dx of T.axles)
        add('wheel' + w++, 'wheel', { station: T.station - dx, radius: T.radius, truck: t.local, offset: dx });
    });
  }
  if (V.couplerF != null) add('couplerF', 'coupler', { station: V.couplerF, dir: 1, frame: 'body' });
  if (V.couplerR != null) add('couplerR', 'coupler', { station: V.couplerR, dir: -1, frame: 'body' });
  const counts = {};
  for (const e of V.extras) {
    const type = e.type || 'swing';
    counts[type] = (counts[type] || 0) + 1;
    const parent = e.parent || 'body',
      pb = bones.find((b) => b.name === parent) || bones[0];
    add(e.name || `${type}${counts[type] - 1}`, 'extra', {
      frame: pb.frame === 'chassis' ? 'chassis' : 'body',
      freq: type === 'swing' ? 1.1 : type === 'load' ? 2.2 : 6,
      damping: type === 'swing' ? 0.18 : type === 'load' ? 0.3 : 0.2,
      ...e,
      local: bones.length,
      type,
      name: e.name || `${type}${counts[type] - 1}`,
      pivot: e.pivot || e.a || [-(V.supports[0] + V.supports[1]) / 2, 1.5, 0],
    });
  }
  V.space = V.space || 'local';
  const rest = (L.restAngle = V.restAngle ?? 0);
  for (const b of bones) {
    b.rest = restLocal(L, b, rest); //
    b.bind = V.space === 'rest' ? inv34(b.rest, 0, id34(), 0) : null;
    //
    b.place = V.space === 'rest' ? id34() : b.rest;
  }
  L.anchors = mergeAnchors(defaultAnchors(V), V.anchors, V);
  if (L.gs) L.gear = gearInfo(L);
  return L;
}

function gearInfo(L) {
  const V = L.v,
    { G, tab } = L.gs,
    ox = -V.mainStation,
    oy = V.driverRadius,
    P = (p, z = 0) => [ox + p[0], oy + p[1], z];
  const ev = G.events(tab);
  return {
    /*                                                                              */
    solver: G,
    table: tab,
    axle: [ox, oy, 0],
    trunnion: P(G.T),
    reverseShaft: P(G.W),
    armEnd: P(tab.H),
    die: V.die,
    lengths: {
      main: G.L,
      ecc: G.Lecc,
      foot: G.Lfoot,
      radius: G.Lr,
      union: G.Lu,
      leverTop: G.a,
      leverBottom: G.b,
      lift: G.Llift,
      arm: G.Larm,
    },
    liftAt: G.liftS,
    foot: G.foot.slice(),
    slotCenter: G.slotC.slice(),
    eccPin: G.E(0), //
    eccPinL: (() => {
      const [x, y] = G.E(0),
        c = Math.cos(V.quarter),
        s = Math.sin(V.quarter);
      return [c * x - s * y, s * x + c * y];
    })(),
    dropArm: [G.dropX, G.dropZ], //
    crossheadRange: [ox + G.xb, ox + G.xf],
    crossheadY: oy + G.e,
    valveY: oy + G.zv,
    stroke: G.stroke,
    travel: ev.travel,
    cutoff: ev.cutF,
    release: ev.release,
    /*                                                              */
    joints(th = L.restAngle, side = 'R') {
      const st = G.solve(side === 'L' ? th - V.quarter : th, V.die),
        o = {};
      for (const k of tab.keys) o[k] = [ox + st[k][0], oy + st[k][1]];
      o.T = P(G.T).slice(0, 2);
      o.W = P(G.W).slice(0, 2);
      o.H = P(tab.H).slice(0, 2);
      o.psi = st.psi;
      o.phi = st.phi;
      o.valve = st.v;
      return o;
    },
  };
}

/* 
                                                                                               
                                                                                                     
 */
export function rigLayout(spec) {
  if (spec && spec.isLayout) return spec;
  const vs = resolveVehicles(
    spec && (spec.vehicles || spec.length) ? spec : { ...(spec || {}), vehicles: defaultConsist().vehicles },
  );
  const vehicles = [],
    bones = [];
  vs.forEach((V) => {
    const L = vehicleLayout(V, bones.length);
    vehicles.push(L);
    for (const b of L.bones) {
      b.vehicle = V.index;
      bones.push(b);
    }
  });
  if (spec?.anchors && vehicles[0]) {
    const { cabooseStack, cabooseStove, flap, ...rest } = spec.anchors,
      cab = vehicles.find((l) => l.v.look === 'caboose');
    mergeAnchors(vehicles[0].anchors, rest, vehicles[0].v);
    if (cab && (cabooseStack || cabooseStove))
      mergeAnchors(cab.anchors, { cabooseStove: cabooseStove || cabooseStack }, cab.v);
  }
  const lay = {
    isLayout: true,
    vehicles,
    bones,
    count: bones.length,
    gear: vehicles.find((l) => l.gear)?.gear,
    index: (i, name) => vehicles[i]?.index[name] ?? -1,
    bone: (i, name) => bones[vehicles[i]?.index[name]],
    anchors: vehicles.flatMap((l) => Object.values(l.anchors)),
    /*                                                                                                           */
    restPose(angle = 0) {
      const o = new Float64Array(bones.length * 12);
      for (const l of vehicles) for (const b of l.bones) o.set(restLocal(l, b, angle), b.index * 12);
      return o;
    },
  };
  if (lay.gear) lay.gear.phase = beatPhase(lay);
  return lay;
}
/* 
                                                                                                              
                                                                                                           
 */
export function beatPhase({ vehicles }) {
  const L = vehicles.find((l) => l.gear);
  if (!L) return 0;
  return L.v.crankPhase ?? 0;
}

/*                                                               */
export function defaultConsist(list) {
  list = list || [
    { look: 'loco', length: 14.6 },
    { look: 'tender', length: 9.4 },
    ...['canvas', 'box', 'flat', 'box', 'flat', 'canvas', 'caboose'].map((look) => ({
      look,
      length: look === 'caboose' ? 12 : 13,
    })),
  ];
  return {
    space: 'local',
    vehicles: list.map((v, i) => ({
      type: i ? 'car' : 'loco',
      look: v.look || v.kind,
      length: v.length,
      height: v.height,
      mass: v.mass,
    })),
  };
}

/* 
                                                                                                   
                                                                                                
                                                                                       
 */
export function rigPhysics(desc, spec, opts = {}) {
  const lay = rigLayout(spec),
    T = desc.train;
  if (!T?.vehicles) return;
  lay.vehicles.forEach((L, i) => {
    const d = T.vehicles[i],
      V = L.v;
    if (!d) return;
    d.supports = V.supports.slice();
    if (V.type === 'loco') {
      const old = d.axles || [],
        sum = (f) => old.filter(f).reduce((a, x) => a + (x.share ?? 1), 0);
      const sd = sum((x) => x.driven) || 0.84,
        so = sum((x) => !x.driven) || 0.16,
        carry = [V.lead, V.trail].filter(Boolean);
      const sup = (st) => (st - V.supports[0] < V.supports[1] - st ? 0 : 1);
      const mk = (station, radius, driven) => ({
        station,
        radius,
        driven,
        support: sup(station),
        share: driven ? sd / V.drivers.length : so / carry.length,
      });
      d.axles = [
        ...(V.lead ? [mk(V.lead.station, V.lead.radius, false)] : []),
        ...V.drivers.map((s) => mk(s, V.driverRadius, true)),
        ...(V.trail ? [mk(V.trail.station, V.trail.radius, false)] : []),
      ];
      d.steam = {
        ...(d.steam || {}),
        crank: V.crank,
        rod: V.rod,
        cylStation: V.cylinder,
        mainStation: V.mainStation,
        spacing: V.cylinderZ,
      };
    } else if (V.trucks.length === 2) {
      d.axles = V.trucks.flatMap((t, k) =>
        t.axles.map((dx) => ({ station: t.station - dx, radius: t.radius, support: k, share: 1 })),
      );
    }
  });
  if (opts.jets !== false && lay.vehicles[0]) {
    const A = lay.vehicles[0].anchors,
      P = (n) => A[n]?.position.slice();
    if (desc.anchors) {
      //
      const m = {
        stack: 'stack',
        cockFrontR: 'cockRF',
        cockRearR: 'cockRB',
        cockFrontL: 'cockLF',
        cockRearL: 'cockLB',
        sandR: 'sandR1',
        sandL: 'sandL1',
      };
      desc.anchors = { ...desc.anchors };
      for (const k in m) if (A[m[k]]) desc.anchors[k] = P(m[k]);
      return;
    }
    const carried = (desc.jets || []).filter((j) => j.kind === 'cock' && (j.carrier ?? 0) === 0 && j.position);
    const xs = carried.map((j) => j.position[0]),
      mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    for (const j of desc.jets || []) {
      if (j.carrier !== undefined && j.carrier !== 0) continue;
      if (j.kind === 'stack' && A.stack) j.position = P('stack');
      if (!carried.includes(j)) continue;
      const n =
        ANCHOR_ALIAS[j.name] || `cock${j.position[2] < 0 ? 'L' : 'R'}${j.position[0] >= mid - 0.01 ? 'F' : 'B'}`;
      if (A[n]) j.position = P(n);
    }
    for (const b of desc.bursts || [])
      if (b.carrier === 0 && b.beat && A.stack && b.position?.[1] > 3.5) b.position = P('stack');
  }
  return;
}

/* 
                                                                                                                
                                                                                                               
                                                                    
 */
export function legacyOrder(lay) {
  const order = [],
    base = [];
  lay.vehicles.forEach((L, i) => {
    base.push(order.length);
    const names =
      L.v.type === 'loco'
        ? [
            'body',
            'driver0',
            'driver1',
            'driver2',
            'driver3',
            'leadTruck',
            'leadWheel',
            ...['R', 'L'].flatMap((s) => [
              ...['cpl0', 'cpl1', 'cpl2', ...SIDE_PARTS].map((n) => n + '.' + s),
              'body',
              'body',
            ]),
          ]
        : ['body', 'truck0', 'truck1', 'wheel0', 'wheel1', 'wheel2', 'wheel3', 'couplerF', 'couplerR'];
    for (const n of names) order.push(L.index[n] ?? L.base);
  });
  return { order, base };
}
