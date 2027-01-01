const ALL = ['shadow', 'refl', 'gbuffer', 'light', 'glass', 'fog', 'comp', 'before'];
const NONE = {};

function declared(S, C) {
  let q = C.skipHost && typeof C.skipHost === 'object' ? C.skipHost : S.hostSkip;
  if (q === undefined && S.stall && S.stall.hideStock && S.stall.pass && !S.stall.error) {
    const st = S.stall,
      air = () => !(st.look && st.look.hostFog);
    q = {
      pass: 'stall',
      shadow: 1,
      refl: 1,
      gbuffer: 1,
      light: 1,
      glass: () => !(st.look && st.look.rain === 1),
      before: ['light-room'],
      fog: air,
      comp: air,
    };
  }
  if (!q) return null;
  if (q === true || q === 1) q = ALL;
  if (Array.isArray(q)) q = Object.fromEntries(q.map((k) => [k, 1]));
  return q;
}

export function makeSkip(S, st) {
  const C = st.cfg;
  let frames = 0,
    src,
    src2,
    spec = null,
    owner = null,
    ahead = [];
  const out = {};
  const release = () => {
    for (const r of ahead)
      if (r.held) {
        r.r.st.opaque = r.f;
        r.held = false;
      }
  };
  return (R, PX) => {
    if (frames < 1e9) frames++;
    if (!PX || st.on === false || !C.skip || frames <= (C.skipAfter ?? 3)) {
      release();
      return NONE;
    }
    const key = S.hostSkip !== undefined ? S.hostSkip : S.stall && S.stall.pass;
    if (key !== src || C.skipHost !== src2 || spec === null) {
      src = key;
      src2 = C.skipHost;
      spec = declared(S, C) || false;
      release();
      ahead = [];
      owner = null;
      if (spec) {
        owner = spec.pass ? PX.passes.find((r) => r.name === spec.pass) || null : null;
        if (spec.pass && !owner) spec = false;
        else if (owner && spec.before)
          ahead = PX.passes
            .filter(
              (r) =>
                r.st.opaque &&
                r.order < owner.order &&
                (spec.before === 1 || spec.before === true || [].concat(spec.before).includes(r.name)),
            )
            .map((r) => ({ r, f: r.st.opaque, held: false }));
        st.info.skip = spec ? ALL.filter((k) => spec[k]) : [];
      }
    }
    if (!spec) return NONE;
    if (owner && (owner.q.on === false || owner.q.enabled === false || R.off === owner.name)) {
      release();
      return NONE;
    }
    for (const k of ALL) {
      const v = spec[k];
      out[k] = typeof v === 'function' ? !!v() : !!v;
    }
    for (const r of ahead) {
      if (out.before && !r.held) {
        r.r.st.opaque = () => {};
        r.held = true;
      } else if (!out.before && r.held) {
        r.r.st.opaque = r.f;
        r.held = false;
      }
    }
    return out;
  };
}
