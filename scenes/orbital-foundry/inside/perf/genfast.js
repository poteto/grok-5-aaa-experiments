//
//
//
//
//

const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('genfast: missing anchor ' + a.slice(0, 40));
  return s.replace(a, () => b);
};

const PUT =
  'fn put(kind: u32, c: vec2f, e0: vec3f, base: f32, mat: u32, orient: u32, taper: f32, seed: u32, sink: f32) {';
const HOLD = 'HOLD = select(select(0u, 1u, L.level >= 2u), 2u, L.level >= 5u);';
const EXPAND = '@compute @workgroup_size(64) fn expand(';
const SETUP = 'REF = C.i.x; R = xf(roots[REF >> 4u]);';

const RECORD_COUNT = 3; //
export const PLACE_ARGS = 560; //

const setupFace = (ref) => `REF = ${ref}; R = xf(roots[REF >> 4u]);
  FC = faceOf(R, REF & 15u); CH.on = false;
  if ((R.info & (1u << 28u)) != 0u) { CH = chainOf(roots[R.seed], roots[R.seed + 1u]); R.seed = CH.seed; }`;
const unpackRecord = `AVG = sMat(R); BEND = (d.info & 256u) != 0u; FADE = d.h.y; PITCH = d.h.z;`;
const placeRecord = `putNow(d.info & 15u, d.c.xy, d.q.xyz, d.c.z, d.info >> 16u, (d.info >> 4u) & 15u, d.q.w, d.seed, d.h.x);`;
const packRecord = `var d: Solid; d.c = vec3f(c, base); d.info = kind | (orient << 4u) | select(0u, 256u, BEND) | (mat << 16u);
  d.q = vec4f(e0, taper); d.h = vec3f(sink, FADE, PITCH); d.seed = seed; d.aux = REF;`;

//
export const HOLD_EARLY = 8;
export const holdCode = (LEVELS) =>
  `HOLD = select(select(0u, 2u, L.level >= ${Math.max(0, LEVELS - 4)}u), select(select(0u, 1u, L.level >= 2u), 2u, L.level >= 5u), (L.mode & ${HOLD_EARLY}u) != 0u);`;

//
export function fastGenSource(GEN, ARGS, { MAXV, LEVELS, spread = true }) {
  try {
    if (
      !GEN.includes(SETUP) ||
      !GEN.includes(
        'if ((R.info & (1u << 28u)) != 0u) { CH = chainOf(roots[R.seed], roots[R.seed + 1u]); R.seed = CH.seed; }',
      )
    )
      return null;
    //
    if ((GEN.match(/\bAVG = /g) || []).length !== 1 || (GEN.match(/\bPITCH = /g) || []).length !== 1) return null;
    const records = MAXV; //
    let g = sub(
      GEN,
      PUT,
      `const REC0 = ${MAXV}u; const NREC = ${records}u;
${PUT}
  let slot = atomicAdd(&cnt[${RECORD_COUNT}], 1u);
  if (slot >= NREC) { return; }
  ${packRecord}
  vis[REC0 + slot] = d;
}
${PUT.replace('fn put(', 'fn putNow(')}`,
    );
    //
    if (spread && GEN.includes(HOLD)) g = sub(g, HOLD, holdCode(LEVELS));
    g = sub(
      g,
      EXPAND,
      `@compute @workgroup_size(64) fn place(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= min(atomicLoad(&cnt[${RECORD_COUNT}]), NREC)) { return; }
  let d = vis[REC0 + i];
  ${setupFace('d.aux')}
  ${unpackRecord}
  ${placeRecord}
}
${EXPAND}`,
    );
    const a =
      ARGS +
      `\n@compute @workgroup_size(1) fn argsPlace() { disp(${PLACE_ARGS / 4}u, min(cnt[${RECORD_COUNT}], ${records}u)); }\n`;
    return { GEN: g, ARGS: a, records, visBytes: (MAXV + records) * 64 };
  } catch (e) {
    console.warn(String(e));
    return null;
  }
}

//
export function genLayout(device, extra = []) {
  const e = [0, 1, 2, 3, 4, 5, 6, 7].map((binding) => ({
    binding,
    visibility: 4,
    buffer: {
      type:
        binding === 0 || binding === 7 ? 'uniform' : binding === 1 || binding === 5 ? 'read-only-storage' : 'storage',
    },
  }));
  e.push({ binding: 8, visibility: 4, texture: { sampleType: 'unfilterable-float' } });
  for (const x of extra) e.push({ binding: x.binding, visibility: 4, buffer: { type: x.type || 'storage' } });
  const bgl = device.createBindGroupLayout({ entries: e });
  return { bgl, layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }) };
}

//
export function rangeHasRelief(u32, a, b) {
  for (let i = a; i < b; i++) {
    const info = u32[i * 16 + 3];
    if (((info >> 15) & 31) !== 0 && (info & 7) !== 3) return true;
  }
  return false;
}

//
//
export function strided(code, name, countExpr) {
  const head = new RegExp(
    `@compute @workgroup_size\\(64\\) fn ${name}\\(@builtin\\(global_invocation_id\\) (\\w+): vec3u\\) \\{`,
  );
  const m = head.exec(code);
  if (!m) throw new Error('genfast: no entry ' + name);
  if (!code.slice(m.index).split('\n').slice(0, 3).join('\n').includes(`${m[1]}.x + ${m[1]}.y * 65535u * 64u`))
    throw new Error('genfast: index form ' + name);
  return code.replace(
    m[0],
    () => `@compute @workgroup_size(64) fn ${name}(@builtin(global_invocation_id) g_: vec3u, @builtin(num_workgroups) nw_: vec3u) {
  let total_ = ${countExpr};
  for (var k_ = 0u; k_ < 64u; k_++) { let i_ = g_.x + k_ * nw_.x * 64u; if (i_ >= total_) { break; } ${name}_one(vec3u(i_, 0u, 0u)); }
}
fn ${name}_one(${m[1]}: vec3u) {`,
  );
}
