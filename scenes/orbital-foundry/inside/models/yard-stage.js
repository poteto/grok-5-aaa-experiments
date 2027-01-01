//
//
//
//
//
//

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return mul(a, 1 / l);
};
export const FOUNDRY_STAGE = [14, 0, 60];

/*                                                                               */
export function yardFrame(s) {
  const x = norm(s.forward || s.flow || [1, 0, 0]);
  let z = s.view || s.normal || (s.up ? cross(x, s.up) : [0, 0, 1]);
  z = norm(sub(z, mul(x, dot(z, x))));
  return { x, y: cross(z, x), z };
}
export function stageMatrix(s, offset = [0, 0, 0]) {
  const { x, y, z } = yardFrame(s),
    p = s.position;
  const o = [0, 1, 2].map((i) => p[i] - x[i] * offset[0] - y[i] * offset[1] - z[i] * offset[2]);
  return [...x, 0, ...y, 0, ...z, 0, ...o, 1];
}
export function qmat(q, p = [0, 0, 0]) {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    0,
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    0,
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
    0,
    p[0],
    p[1],
    p[2],
    1,
  ];
}
export function mmul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const xp = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
export const xd = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2]);
export function minv(m) {
  //
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  const t = xd(o, [m[12], m[13], m[14]]);
  o[12] = -t[0];
  o[13] = -t[1];
  o[14] = -t[2];
  return o;
}
export function mquat(X) {
  const [a, b, c, , d, e, f, , g, h, i] = X,
    t = a + e + i;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(f - h) / s, (g - c) / s, (b - d) / s, s / 4];
  }
  if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    return [s / 4, (d + b) / s, (g + c) / s, (f - h) / s];
  }
  if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    return [(d + b) / s, s / 4, (h + f) / s, (g - c) / s];
  }
  const s = Math.sqrt(1 + i - a - e) * 2;
  return [(g + c) / s, (h + f) / s, s / 4, (b - d) / s];
}

//
export const RETIRED_ROLES = ['other', 'berth', 'arm', 'scale', 'foundry', 'habitat'];
export const retired = (m, root = 'yard') => (m.group == null || m.group === root) && RETIRED_ROLES.includes(m.role);

/*                                                                                                                           */
export function driveAt(drives, t) {
  const o = {};
  for (const d of drives || []) {
    if (d.rate != null) {
      o[d.joint] = (d.from || 0) + d.rate * t;
      continue;
    }
    const T = d.period || 30,
      u = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / T) + (d.phase ?? Math.PI / 2));
    o[d.joint] = (d.from || 0) + ((d.to ?? 1) - (d.from || 0)) * u;
  }
  return o;
}

const remap = (v, D, k = '') => {
  if (Array.isArray(v)) {
    if (v.length === 3 && v.every((n) => typeof n === 'number'))
      return /normal|forward|up$|offset|approach/i.test(k) ? xd(D, v) : xp(D, v);
    if (v.length === 4 && k === 'quat') return mquat(mmul(D, qmat(v)));
    return v.map((q) => remap(q, D, k));
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([n, q]) => [n, remap(q, D, n)]));
  return v;
};

/* 
                                                                                                   
                                                                                                    
 */
export function installYard(asm, { plan, info, id = 'yard-main', model = 'yard', moveFoundry = true, quietIn }) {
  const V =
    asm.instances.find((i) => i.model === 'vessel' && i.variantOf == null) ||
    asm.instances.find((i) => /vessel/.test(i.model || ''));
  if (!V || !info) return asm;
  const W = qmat(V.quat || [0, 0, 0, 1], V.position),
    root = plan.frame?.group || 'yard';
  const meltShots = quietIn || info.quietIn || (plan.events || []).filter((e) => e.kind === 'melt').map((e) => e.shot);
  const others = (plan.shots || []).map((s) => s.id).filter((s) => !meltShots.includes(s));
  let gone = (plan.masses || []).filter((m) => retired(m, root)).map((m) => m.id);
  gone.push(...(plan.lights || []).filter((l) => /^docklamp/.test(l.id || '')).map((l) => l.id));
  let instances = asm.instances.filter((i) => !String(i.id).startsWith('vessel@')).map((i) => ({ ...i }));
  const v = instances.find((i) => i.id === V.id);
  delete v.shots;
  let sites = asm.sites || [];
  const H = info.habitat;
  if (H)
    instances = instances.map((i) =>
      i.model === 'habitat'
        ? {
            ...i,
            group: undefined,
            position: xp(W, H.position),
            quat: mquat(
              mmul(W, stageMatrix({ position: [0, 0, 0], forward: H.forward || [0, 0, 1], up: H.axis || [1, 0, 0] })),
            ),
            replaces: [...(i.replaces || []), 'hab'],
          }
        : i,
    );
  else {
    for (const i of instances) if (i.model === 'habitat') gone.push(...(i.replaces || []), i.group || 'hab');
    instances = instances.filter((i) => i.model !== 'habitat');
  }
  for (const i of instances)
    if (moveFoundry && i.model === 'foundry' && info.stage && !i.group) {
      const N = mmul(W, stageMatrix(info.stage, FOUNDRY_STAGE)),
        D = mmul(N, minv(qmat(i.quat, i.position)));
      i.position = N.slice(12, 15);
      i.quat = mquat(N);
      if (i.id === 'foundry')
        sites = sites.map((s) => (s.kind === 'melt' && s.instance === 'foundry' ? remap(s, D) : s));
    }
  if (info.foundry === false) instances = instances.filter((i) => i.id !== 'foundry');
  instances = instances
    .filter((i) => !/^foundry@/.test(i.id))
    .map((i) => (i.id === 'foundry' ? (({ shots, ...r }) => r)(i) : i));
  if (info.omitWings || info.omitDrive || info.vesselParams) v.params = { ...(v.params || {}), ...vesselParams(info) };
  instances.push({
    id,
    model,
    position: W.slice(12, 15),
    quat: mquat(W),
    scale: 1,
    fit: true,
    replaces: gone,
    ...(info.lodBias ? { lodBias: info.lodBias } : {}),
    ...(info.lods ? { lods: info.lods } : {}),
  });
  //
  //
  const off = info.castRuns && info.castHot !== false && info.castHotOff?.length ? info.castHotOff : null,
    some = info.castHotSkip?.length ? { castHotSkip: info.castHotSkip } : null;
  if (info.castRuns && (info.castHot === false || off))
    instances[instances.length - 1].params = some && off ? some : { castHot: false };
  if (off) {
    const on = (plan.shots || []).map((s) => s.id).filter((s) => !off.includes(s));
    if (on.length)
      instances.push({
        id: id + '.castHot',
        model,
        group: id,
        position: [0, 0, 0],
        quat: [0, 0, 0, 1],
        scale: 1,
        params: { castHot: 'only', ...some },
        shots: on,
        ...(info.lodBias ? { lodBias: info.lodBias } : {}),
        ...(info.lods ? { lods: info.lods } : {}),
      });
  }
  //
  const wideShots = (plan.shots || []).filter(
    (s) =>
      !s.event &&
      !s.coverage &&
      (['dawn', 'reveal', 'medium'].includes(s.id) || (s.animation?.focus?.radius || 0) >= 150),
  );
  const when = (q) => q.shots || (q.inMelt ? undefined : others);
  //
  let LL = (info.lights || []).map((l, k) => ({ ...l, id: l.id || 'y' + k })),
    all = (plan.shots || []).map((s) => s.id);
  if (info.lightOverrides)
    LL = LL.flatMap((l) => {
      const hit = Object.entries(info.lightOverrides).filter(([s, o]) => all.includes(s) && l.id in o);
      if (!hit.length) return [l];
      const rest = (when(l) || all).filter((s) => !hit.some((h) => h[0] === s));
      return [
        ...(rest.length ? [{ ...l, shots: rest }] : []),
        ...hit
          .filter((h) => h[1][l.id])
          .map(([s, o]) => {
            const { gain = 1, ...x } = o[l.id],
              n = { ...l, ...x, id: l.id + '@' + s, shots: [s] };
            return { ...n, color: n.color.map((c) => c * gain) };
          }),
      ];
    });
  else LL = info.lights || [];
  const lights = LL.map((l, k) => {
    const { inMelt, shots, ...r } = l,
      o = {
        kind: 'lamp',
        radius: 2,
        priority: 0,
        static: !l.group || l.group === 'root',
        ...r,
        id: id + ':' + (l.id || 'y' + k),
      };
    delete o.group;
    const s = when(l);
    if (s) o.shots = s;
    else delete o.shots;
    if (l.group && l.group !== 'root') o.attach = { id, group: l.group };
    else {
      o.position = xp(W, l.position);
      if (l.end) o.end = xp(W, l.end);
      if (l.direction) o.direction = norm(xd(W, l.direction));
    }
    return o;
  });
  const effects = [];
  (info.fxMelt || []).forEach((m, k) => {
    const { inMelt, ...r } = m;
    const o = { type: 'melt', kelvin: 1900, intensity: 1, ...r, id: id + ':m' + k, shots: when(m) };
    if (m.a) o.a = xp(W, m.a);
    if (m.b) o.b = xp(W, m.b);
    if (m.position) o.position = xp(W, m.position);
    if (m.axis) o.axis = xd(W, m.axis);
    effects.push(o);
  });
  if (info.stage && info.streamGlow !== false) {
    const F = mmul(W, stageMatrix(info.stage));
    effects.push({
      type: 'melt',
      kind: 'stream',
      id: id + ':gap',
      a: xp(F, [-14, 0, 0]),
      b: xp(F, [15, 0, 0]),
      radius: 2.6,
      kelvin: 2000,
      intensity: 1,
      light: 0.5,
      shots: others,
      ...(info.streamGlow || {}),
    });
  }
  (info.arcs || []).forEach((a, k) => {
    const { inMelt, a: A0, b: B0, ...r } = a,
      at = xp(W, A0),
      base = {
        type: 'weld',
        intensity: 1,
        ...r,
        scale: Math.min(r.scale ?? 2, info.arcMax ?? 1.8),
        id: id + ':w' + k,
        seam: [at, xp(W, B0)],
        position: at,
        normal: norm(xd(W, a.normal)),
      };
    if (a.shots) {
      effects.push(base);
      return;
    }
    const far = [];
    for (const s of wideShots) {
      const K = s.camera?.keys || [],
        c = K.length ? K[Math.floor(K.length / 2)].position : s.camera?.position,
        q = c ? Math.hypot(...sub(c, at)) / (info.arcRange || 800) : 1;
      if (q >= 0.8) far.push(s.id);
      else effects.push({ ...base, id: base.id + '@' + s.id, scale: Math.max(0.6, base.scale * q), shots: [s.id] });
    }
    if (far.length) effects.push({ ...base, shots: far });
  });
  for (const e of effects) {
    if (e.a === undefined) delete e.a;
    if (e.b === undefined) delete e.b;
    if (!e.shots) delete e.shots;
  }
  return {
    ...asm,
    instances,
    sites,
    lights: [...(asm.lights || []), ...lights],
    effects: [...(asm.effects || []), ...effects],
    drives: info.drives || [],
  };
}

//
const D2R = Math.PI / 180;
const basisOf = (f, up) => {
  f = norm(f);
  let r = cross(f, up);
  if (Math.hypot(...r) < 1e-4) r = cross(f, [1, 0, 0]);
  r = norm(r);
  return { f, r, u: cross(r, f) };
};
export function groupWorld(plan, id) {
  const G = new Map(plan.groups.map((g) => [g.id, g]));
  let m = qmat([0, 0, 0, 1]);
  for (let g = G.get(id), n = 0; g && n < 64; g = G.get(g.parent), n++)
    m = mmul(qmat(g.quat || euler(g.rotation || [0, 0, 0]), g.position || [0, 0, 0]), m);
  return m;
}
function euler([a, b, c]) {
  //
  const q = (ax, d) => {
    const s = Math.sin((d * D2R) / 2),
      o = [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos((d * D2R) / 2)];
    return o;
  };
  const m = (p, r) => [
    p[3] * r[0] + p[0] * r[3] + p[1] * r[2] - p[2] * r[1],
    p[3] * r[1] - p[0] * r[2] + p[1] * r[3] + p[2] * r[0],
    p[3] * r[2] + p[0] * r[1] - p[1] * r[0] + p[2] * r[3],
    p[3] * r[3] - p[0] * r[0] - p[1] * r[1] - p[2] * r[2],
  ];
  return m(m(q([0, 0, 1], c), q([0, 1, 0], b)), q([1, 0, 0], a));
}

/* 
                                                                                                                
                                                                                                                         
                                                                                                          
 */
export function wideView(plan, W, v) {
  const up = xd(W, v.up || [0, 1, 0]),
    fov = v.fovY || 38,
    dip = Math.acos(plan.planet.radius / Math.hypot(...plan.planet.center));
  const P0 = xp(W, v.position),
    T0 = xp(W, v.target),
    P1 = xp(W, v.to || v.position),
    T1 = xp(W, v.targetTo || (v.to && add(v.target, mul(sub(v.to, v.position), 0.25))) || v.target);
  const mid = [0, 1, 2].map((i) => (P0[i] + P1[i]) / 2),
    tm = [0, 1, 2].map((i) => (T0[i] + T1[i]) / 2);
  let B = basisOf(sub(tm, mid), up);
  if (v.roll) {
    const c = Math.cos(v.roll * D2R),
      s = Math.sin(v.roll * D2R);
    B = basisOf(B.f, add(mul(B.u, c), mul(B.r, s)));
  }
  //
  const e = -dip - Math.atan((v.horizon ?? -0.25) * Math.tan((fov * D2R) / 2)),
    h = (v.heading ?? -13) * D2R;
  const hs = (a) => [Math.cos(a), 0, Math.sin(a)];
  const fs = add(mul(hs(h), Math.cos(e)), [0, Math.sin(e), 0]),
    S = basisOf(fs, [0, 1, 0]);
  //
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => S.f[i] * B.f[j] + S.r[i] * B.r[j] + S.u[i] * B.u[j]));
  const toW = (s) => [0, 1, 2].map((j) => R[0][j] * s[0] + R[1][j] * s[1] + R[2][j] * s[2]);
  const sun = (el) => {
    const a = h + (v.sunAz ?? 25) * D2R,
      b = el * D2R - dip;
    return toW(add(mul(hs(a), Math.cos(b)), [0, Math.sin(b), 0]));
  };
  const el = v.sunEl ?? 1.5;
  return {
    camera: {
      ease: 'linear',
      fovY: fov,
      keys: [
        { u: 0, position: P0, target: T0, up: B.u, fovY: fov },
        { u: 1, position: P1, target: T1, up: B.u, fovY: fov },
      ],
    },
    sun: v.sun
      ? { dir: norm(xd(W, v.sun)), strength: v.strength ?? 1 }
      : { dir: sun(el), dirEnd: sun(v.sunElEnd ?? el), strength: v.strength ?? 1 },
    planet: { rotation: R },
  };
}

const FAR_CREW = { fronts: 2, farLook: { scale: 4, max: 5, spatter: 0.8, light: 1.5 } };

/*                                                                                                                 */
export const vesselParams = (info) => ({
  ...(info.vesselParams || {}),
  ...(info.omitWings ? { omitWings: info.omitWings } : {}),
  ...(info.omitDrive ? { omitDrive: true } : {}),
});

/*                                                              */
export function adaptPlan(plan0, info, W) {
  const plan = JSON.parse(JSON.stringify(plan0)),
    root = plan.frame?.group || 'yard';
  const shot = (id) => plan.shots.find((s) => s.id === id);
  const cam = (s, D) => {
    for (const k of s.camera.keys) {
      k.position = xp(D, k.position);
      k.target = xp(D, k.target);
      if (k.up) k.up = xd(D, k.up);
    }
    if (s.camera.up) s.camera.up = xd(D, s.camera.up);
  };
  const move = (kind, st) => {
    const e = plan.events.find((q) => q.kind === kind);
    if (!e || !st) return;
    const g = plan.groups.find((q) => q.id === e.stage.group),
      O = groupWorld(plan, g.id),
      N = mmul(W, stageMatrix(st)),
      D = mmul(N, minv(O));
    const L = mmul(minv(g.parent ? groupWorld(plan, g.parent) : qmat([0, 0, 0, 1])), N);
    g.position = L.slice(12, 15);
    g.quat = mquat(L);
    delete g.rotation;
    const P = (k) => {
      if (e[k]) e[k] = xp(D, e[k]);
    };
    ['position', 'from', 'to', 'rigOrigin'].forEach(P);
    for (const k of ['approach', 'normal']) if (e[k]) e[k] = xd(D, e[k]);
    if (e.keepOut) e.keepOut.center = xp(D, e.keepOut.center);
    e.stage.position = N.slice(12, 15);
    e.stage.quat = mquat(N);
    for (const m of plan.mainMasses || [])
      if (m.stage === g.id) {
        m.center = xp(D, m.center);
        m.quat = mquat(mmul(D, qmat(m.quat)));
        if (m.origin) m.origin = xp(D, m.origin);
      }
    const s = shot(e.shot);
    if (!s) return;
    cam(s, D);
    if (s.sun) for (const k of ['dir', 'dirEnd', 'mid']) if (s.sun[k]) s.sun[k] = xd(D, s.sun[k]);
    const R0 = s.planet?.rotation || [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      Di = minv(D);
    s.planet = { ...(s.planet || {}), rotation: R0.map((r) => xd(Di, r)) };
    const A = s.animation;
    if (A) {
      if (A.focus) A.focus.center = xp(D, A.focus.center);
      if (A.lanes) A.lanes = A.lanes.map((l) => ({ ...l, a: xp(D, l.a), b: xp(D, l.b) }));
      if (A.work && kind !== 'melt')
        A.work = (info.work || []).map((w) => ({ ...w, a: xp(W, w.a), b: xp(W, w.b), normal: xd(W, w.normal) }));
    }
    if (st.sun) s.sun = { dir: norm(xd(W, st.sun)), strength: 1 };
    if (st.look) s.look = { ...s.look, ...st.look };
    if (st.exposure) s.exposure = st.exposure;
  };
  move('melt', info.stage);
  move('tether', info.tow);
  const gone = new Set(plan.masses.filter((m) => retired(m, root)).map((m) => m.id));
  plan.lights = plan.lights.filter((l) => !/^docklamp/.test(l.id || ''));
  const c = info.bounds ? [0, 1, 2].map((i) => (info.bounds.min[i] + info.bounds.max[i]) / 2) : [-150, -20, 0],
    ext = info.bounds ? sub(info.bounds.max, info.bounds.min) : [900, 260, 360];
  plan.mainMasses = plan.mainMasses.filter((m) => m.id !== 'cradle' && (info.habitat || m.id !== 'habitat'));
  plan.mainMasses.unshift({
    id: 'yard-main',
    what: info.description || 'Construction yard',
    model: 'yard',
    origin: W.slice(12, 15),
    center: xp(W, c),
    extent: ext,
    quat: mquat(W),
  });
  const work = (info.work || []).map((w) => ({
    size: 3,
    count: 1,
    start: 0,
    ...w,
    a: xp(W, w.a),
    b: xp(W, w.b),
    normal: norm(xd(W, w.normal)),
  }));
  const rad = Math.hypot(...ext) / 2;
  //
  const crewFor = (v) => {
    const keep = [];
    for (const w of work) {
      const d = v ? Math.hypot(...sub(w.a, xp(W, v.position))) : 800;
      if (keep.length < (info.crew ?? 2) && keep.every((k) => Math.hypot(...sub(k.a, w.a)) > d * 0.15))
        keep.push({ ...w, count: 1, size: Math.min(w.size, info.crewSize ?? 3) });
    }
    return keep;
  };
  if (info.medium && !shot('medium') && shot('dawn') && info.withMedium)
    plan.shots.push({
      ...JSON.parse(JSON.stringify(shot('dawn'))),
      id: 'medium',
      tracks: {},
      buildFirst: false,
      phase: 'day',
    });
  const views = [
    ['dawn', info.camera],
    ['reveal', info.reveal],
    ['medium', info.medium],
  ];
  (info.extraViews || []).forEach((v, i) => {
    //
    const src = shot(v.from || 'dawn');
    plan.shots.push({
      ...JSON.parse(JSON.stringify(src)),
      id: 'x' + i,
      buildFirst: false,
      ...(v.from ? {} : { tracks: {}, phase: 'day', duration: v.duration || 4 }),
    });
    views.push(['x' + i, v]);
  });
  for (const [id, v] of views) {
    const s = shot(id);
    if (!s) continue;
    if (v) {
      const q = wideView(plan, W, v);
      s.camera = q.camera;
      s.sun = q.sun;
      s.planet = q.planet;
      s.exposure = v.exposure ?? 1;
      delete s.fill;
      s.look = v.look || {
        rig: { rim: 0, dome: 0.02, domeOut: 1, subj: 1, rest: 1, subjSun: 1, restSun: 1, spill: 0 },
      };
      if (v.phase) s.phase = v.phase;
      if (v.sky != null) s.sky = v.sky;
    }
    //
    for (const g of plan.groups) if (/^welder\d+$/.test(g.id) && g.shots) g.shots = g.shots.filter((q) => q !== id);
    s.animation = {
      focus: {
        center: xp(W, v?.focus || c),
        radius:
          v?.radius ||
          (id === 'medium'
            ? 200
            : id[0] === 'x'
              ? Math.min(rad, 520, Math.max(200, Math.hypot(...sub(v.position, v.target)) / 2))
              : Math.min(rad, 520)),
      },
      density: 0.5,
      only: true,
      take: (s.animation?.take || []).filter((t) => !gone.has(t) && !/^weld/.test(t)),
      work: crewFor(v),
      lanes: (info.lanes || []).map((l) => ({ ...l, a: xp(W, l.a), b: xp(W, l.b) })),
    };
    //
    Object.assign(s.animation, FAR_CREW, info.animation || {}, v?.animation || {});
  }
  const seam = shot('seam');
  if (seam?.shadow?.[0]) seam.shadow[0] = { center: xp(W, c), half: rad };
  plan.yardInstalled = info.name || true;
  return plan;
}

/*
 */
export function yardShot(plan, info, name, W) {
  const v = typeof name === 'string' ? info[name] : name;
  if (!v) return null;
  const id = name === 'camera' ? 'dawn' : name === 'reveal' ? 'reveal' : 'medium';
  const P = {
    frame: plan.frame,
    planet: plan.planet,
    events: [],
    masses: [],
    lights: [],
    mainMasses: [],
    groups: [],
    shots: [{ id }],
  };
  const { id: _, ...s } = adaptPlan(P, { ...info, extraViews: [], camera: v, reveal: v, medium: v }, W).shots[0];
  if (v.phase) s.phase = v.phase;
  else if (id === 'medium') s.phase = 'day';
  return s;
}

const WING_PARTS =
  /^(radiator-(panel|edges|manifold|manifold-fwd|yoke)|header-backing|coolant-headers|manifold-taps|fluid-channels|supply-lines)$/;
export function omitWings(m, side) {
  if (!side) return m;
  const drop = (z) => (side === 'inboard' ? z < -37 : side === 'outboard' ? z > 37 : Math.abs(z) > 37);
  const M = m.mesh,
    P = M.positions,
    I = M.indices,
    O = new Uint32Array(I.length);
  let n = 0;
  const wing = (x, y, z) => x > -295 && x < -155 && y < 6 && y > -45 && drop(z);
  for (const p of m.parts) {
    //
    const st = n,
      K3 = (i) => (side === 'inboard' ? P[3 * i + 2] < 0 : side === 'outboard' ? P[3 * i + 2] > 0 : true);
    const near = WING_PARTS.test(p.name) && p.bounds.max[0] < -140;
    if (!near) {
      O.set(I.subarray(p.start, p.start + p.count), n);
      n += p.count;
    } else
      for (let i = p.start; i < p.start + p.count; i += 3) {
        const a = I[i],
          b = I[i + 1],
          c = I[i + 2];
        if (K3(a) || K3(b) || K3(c)) continue;
        O[n++] = a;
        O[n++] = b;
        O[n++] = c;
      }
    p.start = st;
    p.count = n - st;
  }
  M.indices = O.slice(0, n);
  m.triangles = n / 3;
  for (const b of m.bodies || [])
    b.shapes = b.shapes.filter((s) => !(s.type === 'hull' && s.points.every((q) => wing(...q))));
  return m;
}

/*                                                                                                          */
const DRIVE_PARTS =
  /^(reactor-|nozzle-|bell-hoops|feed-pipes|pipe-clips|throat-|turbopumps|thrust-booms|boom-nodes|shadow-shield|shield-liner|shield-webs)/;
export function omitDrive(m, on) {
  if (!on) return m;
  const M = m.mesh,
    I = M.indices,
    O = new Uint32Array(I.length);
  let n = 0;
  for (const p of m.parts) {
    const st = n;
    if (!(DRIVE_PARTS.test(p.name) && p.bounds.max[0] < -200)) {
      O.set(I.subarray(p.start, p.start + p.count), n);
      n += p.count;
    }
    p.start = st;
    p.count = n - st;
  }
  M.indices = O.slice(0, n);
  m.triangles = n / 3;
  const aft = (s) => (s.type === 'hull' ? s.points.every((q) => q[0] < -214) : s.offset ? s.offset[0] < -225 : false);
  for (const b of m.bodies || []) if (b.group === 'root') b.shapes = b.shapes.filter((s) => !aft(s));
  m.lights = (m.lights || []).filter((l) => !(l.position && l.position[0] < -225));
  m.sockets = (m.sockets || []).filter((q) => !/^main-drive/.test(q.name));
  return m;
}
