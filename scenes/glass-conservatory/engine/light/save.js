import { U, B } from '../frame/base.js';
import { tex } from '../gpu.js';
import { L } from '../../world/plan/ground.js';

export const STEPS = [
  ['dof', 1, 1],
  ['means', 1, 0],
  ['glow', 0, 0],
  ['form', 0, 0],
  ['contact', 0, 1],
  ['slow', 0, 1],
  ['still', 0, 1],
];

const WARM = 8;
const MAX_DT = 0.04;
const MAX_MOVE = 0.03;
const MAX_TURN = 0.006;
const EDGE = (L.z0 + L.wz1) / 2;
const inHall = (p) => !!p && p[2] > EDGE;

export function saveWanted(t = {}) {
  const off = t.heir === 0 || t.h_form === 0,
    v = t.form_save,
    o = {};
  const names = typeof v === 'string' ? v.split(/[,+ ]/) : null;
  STEPS.forEach(([n, d], i) => {
    let on = v == null ? d : names ? names.includes(n) : i < +v;
    if (t['form_save_' + n] != null) on = +t['form_save_' + n] > 0;
    o[n] = !off && !!on;
  });
  return o;
}

const MV = 'let uv = i.uv + textureLoad(mv, min(vec2i(i.uv * P.res.xy), vec2i(P.res.xy) - 1), 0).xy;';
const CARRY1 =
  U(0) +
  B(['ha', 'mv', 'sm:s']) +
  `@fragment fn fs(i: FSOut) -> @location(0) vec4f { ${MV} return textureSampleLevel(ha, sm, uv, 0.0); }`;
const CARRY2 =
  U(0) +
  B(['ha', 'hb', 'mv', 'sm:s']) +
  `struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: FSOut) -> O { ${MV} return O(textureSampleLevel(ha, sm, uv, 0.0), textureSampleLevel(hb, sm, uv, 0.0)); }`;

const CARRYG =
  U(0) +
  B(['ha', 'hb', 'mv']) +
  `struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: FSOut) -> O {
  ${MV} let dim = vec2f(textureDimensions(ha)); let q = vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0));
  return O(textureLoad(ha, q, 0), textureLoad(hb, q, 0));
}`;

const fwd = (c) => {
  const f = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
    l = Math.hypot(...f) || 1;
  return f.map((v) => v / l);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const cos = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function calm(r, cam) {
  const T = r.temporal,
    p = T?.prevCam;
  if (!T || T.reset || !p || T.frames < WARM || T.dt > MAX_DT || r.skip?.gi) return false;
  return (
    dist(p.position, cam.position) <= MAX_MOVE &&
    cos(fwd(p), fwd(cam)) >= Math.cos(MAX_TURN) &&
    Math.abs(p.fovY - cam.fovY) <= MAX_TURN
  );
}

function onPath(r, cam, t) {
  const path = r.spdPath;
  if (!path || cam.free) return false;
  let c;
  try {
    c = path(t);
  } catch (e) {
    return false;
  }
  return (
    !!c?.position &&
    dist(c.position, cam.position) < 0.05 &&
    cos(fwd(c), fwd(cam)) > 0.9995 &&
    Math.abs(c.fovY - cam.fovY) < 0.01
  );
}

const PLAN = {
  mContact: ['means', 4, 0, 1],
  mMass: ['means', 4, 1, 1],
  mGlow: ['means', 4, 2, 1],
  mLocal: ['means', 4, 3, 1],
  glow: ['glow', 2, 1, 1],
  form: ['form', 4, 2, 2],
  contact: ['contact', 4, 0, 2],
};

const SLOW = { glow: ['glow', 3, 0, 1], form: ['form', 3, 1, 1], contact: ['contact', 3, 2, 1] };

export function saveInit(pc, r, mk, HDR) {
  const t = r.opts?.tune || {},
    want = saveWanted(t);
  if (t.heir === 0 || t.h_form === 0) return;
  const S = (pc.heirSave = { set: { ...want }, now: {}, ok: false, groups: {}, built: false });
  const hall = Object.fromEntries(STEPS.map(([n, , h]) => [n, !!h]));
  S.build = () => {
    if (S.built) return S.built;
    const n0 = pc.jobs.length;
    mk('heirCarry1', CARRY1, HDR);
    mk('heirCarry2', CARRY2, [HDR, HDR]);
    mk('heirCarryG', CARRYG, [HDR, HDR]);
    return (S.built = Promise.all(pc.jobs.splice(n0)).then(
      () => {
        S.ready = true;
      },
      (e) => {
        if (t.hstrict) throw e;
        console.warn('form savings skipped: ' + (e?.message || e));
      },
    ));
  };
  const paced = () => S.set.glow || S.set.form || S.set.contact;
  if (paced() || t.form_keep) pc.jobs.push(S.build());
  S.none = tex(pc.d, 1, 1, HDR, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
  S.none.v = S.none.createView();
  S.update = (v = {}) => {
    for (const k in v) S.set[k] = !!v[k];
    S.groups = {};
    return paced() ? S.build() : Promise.resolve();
  };
  S.dirty = () => {
    S.groups = {};
    S.since = 0;
    S.ok = false;
  };
  S.since = 0;
  r.features.push({ name: 'hrform-save', owner: 'form', resetHistory: () => S.dirty() });
  let shot,
    cut,
    last = -1,
    was = [];
  S.begin = (cam, time) => {
    if (r.shadows?.liveAt && !r.shadows.heirLiveAt) saveAttach(r, pc);
    const h = inHall(cam.position),
      T = r.temporal || {},
      f = T.frames || 0;
    for (const [n] of STEPS) S.now[n] = S.set[n] && (!hall[n] || h);
    let at;
    try {
      at = r.spdPath?.(time)?.shot;
    } catch (e) {
      at = undefined;
    }
    if (T.reset || pc.u[9] > 0.5 || cam.shot !== shot || at !== cut || f !== last + 1) S.dirty();
    else S.since++;
    shot = cam.shot;
    cut = at;
    last = f;
    S.f = f;
    const now = swapped(r, pc);
    if (now.length !== was.length || now.some((x, i) => x !== was[i])) S.dirty();
    was = now;
    S.ok = S.since >= WARM && calm(r, cam) && !pc.set.giDebug && !r.env.debugView;
  };
  S.sharp = (lim = 0.7) => {
    if (!S.now.dof || !(lim > 0)) return false;
    const fd = pc.u[20],
      cs = pc.u[21],
      top = pc.u[22];
    if (!(fd > 0) || !(cs >= 0) || !(top >= 0)) return false;
    if (top <= lim || cs === 0) return true;
    const near = 1 / (1 / fd + lim / cs),
      cam = pc.cam;
    return cs / fd <= lim && (near <= 0.3 || (near <= 1.7 && fd >= 5 && cam.fovY >= 0.9 && onPath(r, cam, pc.t)));
  };
  S.due = (g, key = 0) => {
    const [step, n, at, len] = (S.now.slow && SLOW[g]) || PLAN[g],
      G = (S.groups[g] ||= { f: -9, key: null, cz: null });
    const held = S.ok && S.now[step] && G.f === S.f - 1 && G.key === key && G.cz === pc.cz;
    G.f = S.f;
    G.key = key;
    G.cz = pc.cz;
    if (!held) return true;
    if (step !== 'means' && !S.ready) return true;
    return (((S.f - at) % n) + n) % n < len;
  };
  S.carry = (e, out, ha, hb) =>
    hb ? pc.pass(e, 'heirCarry2', out, { ha, hb, mv: r.mvTex }) : pc.pass(e, 'heirCarry1', out, { ha, mv: r.mvTex });
  S.carryGlow = (e, out, ha, hb) => pc.pass(e, 'heirCarryG', out, { ha, hb, mv: r.mvTex });
}

function swapped(r, pc) {
  const G = r.grade,
    out = [G?.look, G?.held?.at];
  for (const p of pc.heirMass?.parts || []) for (const k in p.res) out.push(p.res[k]);
  return out;
}

function saveAttach(r, pc) {
  const S = pc.heirSave,
    sh = r.shadows;
  const at = (sh.heirLiveAt = sh.liveAt);
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('l.live') === '2') return;
  sh.liveAt = (c, t, cam) => {
    const g = at(c, t, cam);
    if (!S.set.still || !cam?.position) return g;
    return g * Math.min(1, Math.max(0, EDGE + 1 - cam.position[2]));
  };
}
