import { bakeGroupedContact } from '../../physics/tufts.js';

export const GRID = 48,
  CELL = 0.035,
  HEAD = 2 + (GRID * GRID) / 4;

export function patchPose(src, base) {
  const head = `
fn cc(i: u32) -> vec4f { return lag[${base}u + i]; }
fn ccH(i: u32) -> f32 { return lag[${base + 2}u + (i >> 2u)][i & 3u]; }
fn ccAt(p: vec2f) -> f32 {
  let h = cc(0u); let g = clamp((p - h.xy) * h.z, vec2f(0.0), vec2f(${GRID - 1.01}));
  let i = vec2u(g); let f = fract(g); let k = i.y * ${GRID}u + i.x;
  return mix(mix(ccH(k), ccH(k + 1u), f.x), mix(ccH(k + ${GRID}u), ccH(k + ${GRID + 1}u), f.x), f.y);
}
`;
  const setup = `
  let ccOn = cc(0u).w > 0.5; var ccV = vec4f(0.0); var ccG = vec4f(0.0); var ccY = -1e3; var ccW = 0.0; var ccK = 0.0; var ccS = vec3f(0.0); var ccD = vec3f(0.0); var ccF = f;
  if (ccOn) {
    ccV = cc(${HEAD}u + li); ccG = cc(1u); ccY = ccAt(root.xz);
    // fur rooted near the surface lies on it; fur on a buried limb stays in its shaft
    ccW = smoothstep(-0.05, -0.012, root.y - ccY) * (1.0 - earP) * (1.0 - 0.8 * min(1.0, legP)) * (1.0 - smoothstep(L * 1.3, L * 1.3 + 0.03, root.y - ccY));
    ccK = min(ccV.w * ccG.x * (0.8 + 0.35 * fract(seed * 7.31)), 0.85) * (1.0 - earP);
    ccD = ccV.xyz * ccG.z; ccD -= n * min(dot(ccD, n), 0.0); ccS = ccV.xyz * ccG.z - n * dot(ccV.xyz * ccG.z, n);
    let fc = f + ccS * 1.6; if (dot(fc, fc) > 0.02) { ccF = safeN(fc); }
  }
  let ccB = cross(ccF, n);
  var prevC = root;
`;
  const step = `
    var segC = seg;
    if (ccOn) {
      let gx = g.x + max(g.y, 0.0) * ccK * 0.7 * s; let gy = g.y * (1.0 - ccK * (0.45 + 0.55 * s));
      let rc = root + ccF * gx + n * gy + ccB * g.z * (1.0 + ccK) + bend * min(s / 0.6, 1.2) * (1.0 - 0.5 * ccK);
      segC = length(rc - prevC); prevC = rc;
      // drag trails the tips along the surface the skin is sliding over
      p = rc + (sw + flare) * s * s * (1.0 - ccK) + ccD * L * s * (0.4 + 0.6 * s) * 0.9;
      if (ccW > 0.0) {
        let lim = ccY - ccG.y * L + 0.004 * fract(seed * 3.1);
        let qn = prev + safeN(p - prev) * segC;
        if (qn.y < lim) {
          let d = qn - prev; let dy = clamp(lim - prev.y, -segC * 0.95, segC * 0.5);
          var hz = d.xz + ccF.xz * segC * 0.7 + ccS.xz * segC; if (dot(hz, hz) < 1e-12) { hz = vec2f(1.0, 0.3); }
          hz = normalize(hz) * sqrt(max(segC * segC - dy * dy, 0.0));
          p = mix(qn, prev + vec3f(hz.x, dy, hz.y), ccW);
        }
      }
    }
    p = prev + safeN(p - prev) * segC;`;
  const orig = src;
  let miss = false;
  const put = (a, b) => {
    if (!src.includes(a)) miss = true;
    else src = src.replace(a, b);
  };
  put('@compute @workgroup_size(64) fn poseLocks', head + '@compute @workgroup_size(64) fn poseLocks');
  put('  for (var k = 1u; k < K; k++) {', setup + '  for (var k = 1u; k < K; k++) {');
  put('\n    p = prev + safeN(p - prev) * seg;', step);
  put(
    'vdyn[v * 6u] = vec4f(p + n * s0.z + c * s0.z * 0.3, 0.0);',
    `var lift = s0.z; if (cc(0u).w > 0.5) { let y = ccAt(p.xz); lift *= mix(1.0, clamp((p.y - y) / max(s0.z * 2.0, 0.004), 0.2, 1.0), smoothstep(-0.05, -0.012, p.y - y)); }
  vdyn[v * 6u] = vec4f(p + n * lift + c * lift * 0.3, 0.0);`,
  );
  put('posed[q + 7u] = vec4f(b, 0.0);', 'posed[q + 7u] = vec4f(b, ccK * ccG.w);');
  return miss ? orig : src;
}

export function patchDraw(src) {
  const a = '  // keep roots on the skin\n';
  if (!src.includes(a)) return src;
  return src.replace(
    a,
    '  { let m = saturate(posed[q + 7u].w); if (m > 0.0) { let k2 = m * smoothstep(0.05, 0.5, sc); let du = dot(disp, Uv); let dn = max(dot(disp, N), 0.0); disp -= N * dn * 0.8 * k2; disp += Bv * dot(disp, Bv) * 0.5 * k2; disp -= Uv * du * 0.4 * k2; } }\n' +
      a,
  );
}

export const LOOK = { press: 0.85, give: 0.12, drag: 0.8, mat: 1.0, lead: 0.35, keep: 0.75, spread: 0.035 };

export function bakeCoat(tufts, { matrices, top, off, win, ground, fur, ...o }) {
  let seen, before;
  const felt = (x, z, t, dx, dz) => {
    if (t !== seen) {
      seen = t;
      before = win.buried(t) ? win.impact - 0.05 : t - LOOK.lead;
    }
    const a = off(x, z, t);
    return Math.max(a, off(x, z, before), 0.5 * (off(x + dx, z + dz, t) + a));
  };
  return bakeGroupedContact({
    tufts,
    matrices,
    surface: o.surface || felt,
    relative: !o.surface,
    now: o.surface ? null : off,
    ground,
    fur,
    t0: -0.5,
    t1: win.duration + 0.2,
    hz: 12,
    keep: LOOK.keep,
    spread: LOOK.spread,
    release: win.release,
    ...o,
  });
}

export function limbShare(T) {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < T.n; i++) {
    lo = Math.min(lo, T.root[3 * i + 1]);
    hi = Math.max(hi, T.root[3 * i + 1]);
  }
  const s = new Float32Array(T.n);
  for (let i = 0; i < T.n; i++) s[i] = T.root[3 * i + 1] - lo < 0.4 * (hi - lo) && hi - lo > 0.2 ? 0.7 : 0;
  return s;
}

export function coatContact(st, W) {
  return {
    attach(fox, locks, boneOf) {
      const win = st.win,
        N = locks.length,
        block = new Float32Array((HEAD + N) * 4);
      let mem = null;
      const off = (x, z, t) => (W.snow ? W.snow.offset(x, z, t) : 0),
        surface = (x, z, t) => st.top(x, z) + off(x, z, t),
        matrices = (t) => fox.boneMatrices(t);
      const bakeNow = () => {
        const t0 = performance.now();
        const T = (st.coatT = {
          n: N,
          root: new Float32Array(3 * N),
          tip: new Float32Array(3 * N),
          normal: new Float32Array(3 * N),
          loft: new Float32Array(N),
          bone: new Uint16Array(N),
          gain: new Float32Array(N),
          shaft: new Float32Array(N),
        });
        locks.forEach((k, i) => {
          const e = k.pts[k.pts.length - 1];
          T.root.set(k.p, 3 * i);
          T.tip.set(e, 3 * i);
          T.normal.set(k.n, 3 * i);
          T.loft[i] = Math.max(
            0.006,
            (e[0] - k.p[0]) * k.n[0] + (e[1] - k.p[1]) * k.n[1] + (e[2] - k.p[2]) * k.n[2],
            k.len * 0.4,
          );
          T.bone[i] = boneOf(k);
          const nm = st.names[T.bone[i]] || '';
          T.gain[i] =
            k.reg === 2 || k.reg >= 7 || /^(eye|lid|ear)/.test(nm)
              ? 0
              : k.reg === 6 || nm === 'jaw'
                ? 0.4
                : nm === 'head'
                  ? 0.65
                  : 0.75 +
                    0.25 * Math.sin(k.p[0] * 60 + Math.sin(k.p[1] * 45) * 2) * Math.sin(k.p[2] * 55 + k.p[1] * 40);
          T.shaft[i] = /radius|meta|tibia|toe/.test(nm) ? 0.7 : 0;
        });
        mem = st.coatMem = bakeCoat(T, { matrices, top: st.top, off, win, ground: st.ground, fur: st.fur });
        st.coatStats = { ...mem.stats, ms: Math.round(performance.now() - t0) };
        console.log('physics coat', JSON.stringify(st.coatStats));
      };
      return {
        bake: () => {
          if (!mem) {
            bakeNow();
            locks = null;
          }
        },
        block,
        fill(t) {
          if (!mem || !st.feat.coat) {
            block[3] = 0;
            return 4;
          }
          const c = fox.evaluate(t).com,
            x0 = Math.round(c[0] / CELL - GRID / 2) * CELL,
            z0 = Math.round(c[2] / CELL - GRID / 2) * CELL;
          const inside = win.inside(t);
          block.set([x0, z0, 1 / CELL, 1, LOOK.press, LOOK.give, LOOK.drag, LOOK.mat]);
          for (let j = 0; j < GRID; j++)
            for (let i = 0; i < GRID; i++)
              block[8 + j * GRID + i] = surface(x0 + i * CELL, z0 + j * CELL, t) - inside * 0.5;
          mem.read(t, block, HEAD * 4);
          return block.length;
        },
      };
    },
  };
}
