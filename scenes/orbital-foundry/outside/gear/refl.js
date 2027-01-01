//
//
//

import { mirrorCode } from './mirror.js';

const v3 = (v) => `vec3f(${[0, 1, 2].map((i) => (+v[i]).toFixed(4)).join(', ')})`;
const v4 = (v, w) => `vec4f(${[v[0], v[1], v[2], w].map((a) => (+a).toFixed(3)).join(', ')})`;
const f1 = (a) => (+a).toFixed(4);
const NS = 11; //

const vadd = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

//
const FRAMINGS = [
  [0.35, 12, -0.5, 0.45, -0.6, 1],
  [0.22, -16, -0.55, 0.3, 0.6, -1],
  [0.45, 22, -0.45, 0.6, 0.4, 1],
  [0.28, -9, -0.5, 0.5, -0.3, -1],
  [0.4, -20, -0.52, 0.35, 0.7, 1],
  [0.25, 18, -0.55, 0.65, -0.7, -1],
];

//
const SHOTS = {
  wide: { k: 0 },
  work: { k: 1 },
  'work-2': { k: 2 },
  close: { k: 3, slots: [1, 0, 3] },
  lock: { k: 4, slots: [2, 5, 1], inside: true },
};

/* 
                                                                                                                   
                                                
 */
function layout(R, C, id, dur, up, who, k) {
  const wi = who ? Math.max(0, 'ABC'.indexOf(who)) + (who > 'C' ? who.charCodeAt(0) : 0) : 0;
  const S0 = SHOTS[id];
  if (S0) k = S0.k;
  const slot = S0?.slots ? S0.slots[wi % 3] : [4, 3, 5, 0, 2, 3, 1, 2, 4][(k % 3) * 3 + (wi % 3)];
  const [lift, rl0, hh, ht, cs, bow] = FRAMINGS[slot];
  const seed = (k * 3 + wi * 5) % 8;
  let ref = [0, 0, 0],
    refU = [0, 0, 0],
    pos = [0, 0, 0],
    side = bow,
    sunS = slot % 3 ? 1 : -1,
    fol = 0,
    roll = (rl0 * Math.PI) / 180,
    trav = 0;
  if (typeof C?.cam === 'function') {
    const h = who && globalThis.__gearSurf?.heads?.[id]?.[who];
    const S = [];
    let rl = 0,
      sn = 0;
    const sun = C.earth?.sun || C.sun?.dir || C.sun;
    for (let i = 0; i < 10; i++) {
      const t = (dur * (i + 0.5)) / 10,
        cam = C.cam(t);
      if (!cam?.position || !cam.target) continue;
      const fw = vnorm(vadd(cam.position, cam.target, -1)),
        rt = vnorm(vcross(cam.up || [0, 1, 0], fw)),
        cu = vcross(fw, rt);
      rl += Math.atan2(-vdot(up, rt), vdot(up, cu));
      if (sun?.length >= 3) sn += vdot(sun, rt);
      const M = h?.pose(t);
      if (!M) continue;
      const X = [M[0], M[1], M[2]],
        Y = [M[4], M[5], M[6]],
        Z = [M[8], M[9], M[10]];
      const P = vadd(vadd(vadd([M[12] + (C.crew?.dx || 0), M[13], M[14]], X, h.c[0]), Y, h.c[1]), Z, h.c[2]);
      const V = vnorm(vadd(cam.position, P, -1)),
        r2 = vnorm(vcross(cam.up || [0, 1, 0], V)),
        u2 = vcross(V, r2);
      S.push({ P, F: vnorm(Z), U: vnorm(Y), V, rt: r2, up: u2, seen: vdot(vnorm(Z), V) > -0.3 });
    }
    const a = rl / 10;
    if (Math.abs(a) < 1.2) roll += Math.max(-0.12, Math.min(0.12, a * 0.5));
    if (Math.abs(sn) > 1) sunS = sn > 0 ? 1 : -1;
    if (S.length) {
      const seen = S.filter((s) => s.seen).length > 2 ? S.filter((s) => s.seen) : S;
      const mean = (key) => seen.reduce((m, s) => vadd(m, s[key], 1 / seen.length), [0, 0, 0]);
      ref = vnorm(mean('F'));
      refU = vnorm(mean('U'));
      pos = mean('P');
      //
      let mx = 0,
        mt = 0;
      for (const s of seen) {
        const d = vadd(s.F, ref, -1);
        mx = Math.max(mx, Math.hypot(vdot(d, s.rt), vdot(d, s.up)));
        mt = Math.max(mt, Math.abs(s.P[0] - pos[0]));
      }
      const amt = R.follow ?? 1;
      fol = Math.max(0.001, Math.min(1.5, 0.4 / Math.max(mx, 0.05)) * amt); //
      trav = Math.min(0.5, 0.35 / Math.max(mt, 0.7)) * amt;
    }
  }
  const inside = (R.inside || {})[id] ?? !!S0?.inside;
  return [
    v4(ref, roll),
    v4([side, seed, lift], sunS),
    v4(pos, fol),
    v4([hh, ht, cs], bow),
    v4(refU, trav),
    v4([inside ? 1 : 0, 0, 0], 0),
  ];
}

/*                                                  */
function shotCode(R) {
  const O = globalThis.__outside,
    film = globalThis.__gearSurf?.film || [];
  let up = '',
    dipc = '',
    crew = '',
    data = [],
    base = 0,
    lay = '';
  const ups = [],
    lays = [];
  film.forEach((q, k) => {
    const C = O?.[q.id],
      G = globalThis.__gearSurf?.env || {};
    const A = G[q.id] || C?.built?.astro?.env || C?.crew?.raw?.env;
    if (!C && !A) return;
    const look = globalThis.__outsideLook,
      rec = look?.shots?.[q.id];
    let e = A?.up || C?.earth?.up;
    try {
      const m = rec && look.earthOf?.(rec);
      if (m?.up) e = m.up;
    } catch {}
    const rd = A?.radiusDeg || C?.earth?.radiusDeg;
    if (rd && !R.fixedUp) dipc += `if (k == ${k}) { return ${f1(Math.sin(((90 - rd) * Math.PI) / 180))}; } `;
    if (e && !R.fixedUp) {
      up += `if (k == ${k}) { return normalize(${v3(e)}); } `;
    }
    if (!C) return;
    const dur = q.duration || q.end - q.start || 5,
      u0 = vnorm(Array.from(e || R.up));
    const L0 = (who) => {
      try {
        return layout(R, C, q.id, dur, u0, who, k);
      } catch (err) {
        console.warn('gear: visor layout', err);
        return layout(R, null, q.id, dur, u0, who, k);
      }
    };
    lay += `if (k == ${k}) { return ${lays.length}; } `;
    lays.push(...L0(null));
    if (!R.track || !C.crew?.ids?.length) return;
    const ids = C.crew.ids.slice(0, 4);
    const rows = [];
    let n = 0;
    for (const id of ids) {
      const S = [];
      for (let i = 0; i < NS; i++) {
        const j = C.crew.joints((dur * i) / (NS - 1), id);
        if (!j?.head || !j.pelvis) {
          S.length = 0;
          break;
        }
        const mid = j.chest || j.pelvis.map((v, a) => (v + j.head[a]) / 2);
        S.push(v4(j.head, id === 'A' ? 2 : 1), v4(j.pelvis, 0), v4(j.handL || mid, 0), v4(j.handR || mid, 0));
      }
      if (S.length) {
        rows.push(...S);
        n++;
        ups.push(lays.length);
        lays.push(...L0(id));
      }
    }
    if (C.crew.bag && R.bag) {
      const S = [];
      try {
        for (let i = 0; i < NS; i++) {
          const b = C.crew.bag((dur * i) / (NS - 1)),
            p =
              b?.position ||
              (b?.matrix && [b.matrix[12], b.matrix[13], b.matrix[14]]) ||
              (b?.length === 16 && [b[12], b[13], b[14]]);
          if (!p) {
            S.length = 0;
            break;
          }
          const M = b.matrix || (b.length === 16 ? b : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]),
            hs = (b.size?.length === 3 ? b.size : [0.7, 0.5, 0.42]).map((v) => v / 2);
          S.push(
            v4(p, 3),
            v4([M[0], M[1], M[2]], hs[0]),
            v4([M[4], M[5], M[6]], hs[1]),
            v4([M[8], M[9], M[10]], hs[2]),
          );
        }
      } catch {
        S.length = 0;
      }
      if (S.length) {
        rows.push(...S);
        n++;
        ups.push(-1);
      }
    }
    if (!n) return;
    crew += `if (k == ${k}) { return vec4f(${base}.0, ${n}.0, ${f1(q.start)}, ${f1(dur)}); } `;
    data.push(...rows);
    base += rows.length;
  });
  const at = film
    .map((q, k) => `if (t >= ${(q.start - 0.001).toFixed(4)} && t < ${q.end.toFixed(4)}) { return ${k}; }`)
    .join(' ');
  return `fn gr_shot(t: f32) -> i32 { ${at} return -1; }
fn gr_dipAt(t: f32) -> f32 { let k = gr_shot(t); ${dipc}return ${f1(Math.sin((R.dip * Math.PI) / 180))}; }
fn gr_upAt(t: f32) -> vec3f { let k = gr_shot(t); ${up}return normalize(${v3(R.up)}); }
fn gr_crewAt(t: f32) -> vec4f { let k = gr_shot(t); ${crew}return vec4f(0.0); }
${lays.length ? `const gr_lays = array<vec4f, ${lays.length}>(${lays.join(',')});` : ''}
var<private> gr_self: i32 = -1;
var<private> gr_mine: i32 = -1;
fn gr_lay(i: i32, t: f32) -> vec4f {
  ${
    lays.length
      ? `if (gr_mine >= 0) { return gr_lays[gr_mine + i]; }
  let b = gr_layAt(gr_shot(t)); if (b >= 0) { return gr_lays[b + i]; }`
      : ''
  }
  if (i == 0) { return vec4f(0.0, 0.0, 0.0, 0.2); }
  if (i == 1) { return vec4f(1.0, 2.0, 0.35, 1.0); }
  if (i == 3) { return vec4f(-0.55, 0.45, -0.5, 1.0); }
  return vec4f(0.0);
}
fn gr_layAt(k: i32) -> i32 { ${lay}return -1; }
${
  data.length
    ? `const gr_trk = array<vec4f, ${data.length}>(${data.join(',')});
fn gr_tk(i: i32) -> vec4f { return gr_trk[i]; }
const gr_own = array<i32, ${ups.length}>(${ups.join(',')});
//                                         
fn gr_find(o: vec3f, time: f32) {
  let K = gr_crewAt(time); let n = i32(K.y);
  gr_self = -1; gr_mine = -1;
  if (n == 0) { return; }
  let i0 = i32(round(clamp((time - K.z) / K.w, 0.0, 1.0) * ${NS - 1}.0));
  var best = 0.8;
  for (var c = 0; c < n; c++) {
    let b = i32(K.x) + c * ${NS * 4}; let q = gr_own[b / ${NS * 4}];
    let d = distance(gr_trk[b + i0 * 4].xyz, o);
    if (q >= 0 && d < best) { best = d; gr_self = c; gr_mine = q; }
  }
}`
    : 'fn gr_tk(i: i32) -> vec4f { return vec4f(0.0); }\nfn gr_find(o: vec3f, time: f32) { }'
}`;
}

export function reflCode(R) {
  const H = R.hull || { on: false, r: 4.5, x0: -26, x1: 26, c: [0, 0] };
  const dip = Math.sin((R.dip * Math.PI) / 180),
    D = Math.PI / 180;
  const arc = (th) => (th * D * H.r).toFixed(3);
  const rails = (R.rails || [])
    .map((q) => {
      const a = [q.from[0], q.from[1] * D * H.r],
        b = [q.to[0], q.to[1] * D * H.r];
      return `rl = max(rl, gr_seg(s, vec2f(${f1(a[0])}, ${f1(a[1])}), vec2f(${f1(b[0])}, ${f1(b[1])}), 0.035, fw));`;
    })
    .join('\n    ');
  const holes = (R.holes || [])
    .map(
      (
        q,
      ) => `{ let hd = gr_box(s - vec2f(${f1(q.x)}, ${arc(q.th)}), vec2f(${f1(q.len / 2 - 0.15)}, ${f1(q.w / 2 - 0.15)})) - 0.15;
    colr = mix(colr, ${v3(q.c)} * (0.5 + 0.8 * smoothstep(0.0, -0.5, hd)), 1.0 - smoothstep(-fw, fw, hd));
    colr = mix(colr, vec3f(0.5) * (nl + 0.1), mk_line(hd - 0.06, 0.05, fw)); }`,
    )
    .join('\n  ');
  return /* wgsl */ `
var<private> gr_rel: vec3f = vec3f(0.0);
var<private> gr_up: vec3f = ${v3(R.up)};
${shotCode(R)}
var<private> gr_dip: f32 = ${f1(dip)};
const gr_gain = ${f1(R.gain)};
const gr_gold = ${v3(R.gold)};
const gr_hc = vec2f(${f1(H.c[0])}, ${f1(H.c[1])});
const gr_hr = ${f1(H.r)};

fn gr_n3(p: vec3f) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mk_h3(i), mk_h3(i + vec3i(1, 0, 0)), u.x), mix(mk_h3(i + vec3i(0, 1, 0)), mk_h3(i + vec3i(1, 1, 0)), u.x), u.y),
             mix(mix(mk_h3(i + vec3i(0, 0, 1)), mk_h3(i + vec3i(1, 0, 1)), u.x), mix(mk_h3(i + vec3i(0, 1, 1)), mk_h3(i + vec3i(1, 1, 1)), u.x), u.y), u.z);
}
fn gr_fbm(p: vec2f, n: i32) -> f32 {
  var q = p; var a = 0.5; var s = 0.0; var t = 0.0;
  for (var k = 0; k < n; k++) { s += a * mk_vn(q, 11u + u32(k)); t += a; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 7.3; a *= 0.5; }
  return s / t;
}
fn gr_box(p: vec2f, b: vec2f) -> f32 { let d = abs(p) - b; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
fn gr_rep(v: f32, p: f32) -> f32 { return (fract(v / p + 0.5) - 0.5) * p; }
fn gr_seg(p: vec2f, a: vec2f, b: vec2f, w: f32, f: f32) -> f32 { let pa = p - a; let ba = b - a; let h = saturate(dot(pa, ba) / max(dot(ba, ba), 1e-6)); return mk_line(length(pa - ba * h), w, f); }

//                     
fn gr_sky(R: vec3f, L: vec3f, blur: f32) -> vec3f {
  let up = gr_up;
  let h = dot(R, up);
  let e = h + gr_dip;
  let aa = max(0.004, blur);
  var sky = vec3f(0.10, 0.24, 0.7) * exp(-max(e, 0.0) * 110.0) * 0.6 + vec3f(0.02, 0.05, 0.16) * exp(-max(e, 0.0) * 30.0) * 0.4;
  sky += vec3f(${f1(R.space)}) * vec3f(1.0, 0.95, 0.9);
  if (e > aa) { return sky; }
  let tx = normalize(cross(up, select(vec3f(0, 0, 1), vec3f(1, 0, 0), abs(up.z) > 0.9))); let tz = cross(tx, up);
  let d = 1.0 / max(-e + 0.08, 0.08);
  let g = vec2f(dot(R, tx), dot(R, tz)) * d * 2.2 + 3.7;
  let far = saturate(d / 8.0);
  let w = gr_fbm(g * 0.6, 3);
  let cl = gr_fbm(g * vec2f(1.2, 1.8) + w * 2.4, select(5, 3, blur > 0.05));
  let fine = mk_vn(g * 14.0, 4u);
  let cover = mix(smoothstep(0.47, 0.68, cl + (fine - 0.5) * 0.12), 0.35, far * 0.8);
  //                                                       
  var ground = mix(vec3f(0.02, 0.07, 0.24), vec3f(0.03, 0.11, 0.30), w);
  let gl = pow(max(dot(reflect(R, up), L), 0.0), 50.0);
  ground += vec3f(1.0, 0.92, 0.8) * gl * 1.2;
  let day = 0.55 + 0.45 * saturate(dot(L, up) * 1.5 + 0.5);
  var c = mix(ground, vec3f(0.82, 0.85, 0.92), cover) * day;
  c = mix(c, vec3f(0.25, 0.42, 0.85) * day, saturate(far * 0.9 + 0.06));
  c += vec3f(0.2, 0.4, 1.0) * exp(min(e, 0.0) * 50.0) * 0.6 * day;
  return mix(c, sky, smoothstep(-aa, aa, e));
}

//                                                                                                     
fn gr_hit(P: vec3f, R: vec3f, grow: f32) -> f32 {
  ${H.on ? '' : 'return -1.0;'}
  let o = P.yz - gr_hc; let d = R.yz;
  let lo = length(o);
  let r = gr_hr + max(lo - gr_hr, 0.0) * grow;
  let a = dot(d, d); let b = dot(o, d); let cc = lo * lo - r * r;
  let disc = b * b - a * cc;
  if (disc < 0.0 || a < 1e-6) { return -1.0; }
  let t = (-b - sqrt(disc)) / a;
  if (t < 0.0) { return -1.0; }
  let x = P.x + R.x * t;
  if (x < ${f1(H.x0)} || x > ${f1(H.x1)}) { return -1.0; }
  return t;
}
fn gr_hullC(Q: vec3f, R: vec3f, L: vec3f, t: f32) -> vec3f {
  let n2 = normalize(Q.yz - gr_hc); let N = vec3f(0.0, n2);
  var th = degrees(atan2(n2.y, n2.x)); if (th < 0.0) { th += 360.0; }
  let s = vec2f(Q.x, th * 0.01745 * gr_hr);
  let fw = 0.008 + t * 0.006;
  let ring = floor(s.x / 1.83); let col = floor(s.y / 1.2 + ring * 0.37);
  let hv = mk_h2v(vec2i(i32(ring), i32(col)), 5u) - 0.5;
  let nl = max(dot(N, L), 0.0);
  let seam = max(mk_line(gr_rep(s.x, 1.83), 0.018, fw), mk_line(gr_rep(s.y + ring * 0.444, 1.2), 0.01, fw) * 0.8);
  var colr: vec3f;
  if (th > ${f1(R.tile[0])} && th < ${f1(R.tile[1])}) {
    let tc = mk_h2(vec2i(floor(s / 0.25)), 9u);
    colr = vec3f(0.05 + 0.03 * tc) * (nl + 0.15);
  } else {
    //                                                                                    
    let fx = fract(s.x / 1.83) - 0.5; let fy = fract(s.y / 1.2 + ring * 0.37) - 0.5;
    let wob = vec3f(hv.x * 0.2 + fx * 0.18, 0.0, 0.0) + vec3f(0.0, -n2.y, n2.x) * (hv.y * 0.2 + fy * 0.1);
    let Nb = normalize(N + wob);
    let RR = reflect(R, Nb);
    let sky = gr_sky(RR, L, 0.02);
    let lit = 0.35 + 0.65 * smoothstep(-0.3, 0.5, dot(N, L));
    //                                                                        
    let ang = dot(RR, normalize(L + vec3f(0.0, 0.0, 0.001)));
    let band = smoothstep(0.1, 0.95, 0.5 + 0.5 * sin((dot(RR, N) * 2.4 + hv.x * 1.2 + fx * 0.25) * 3.1416));
    let streak = mk_vn(s * vec2f(0.8, 9.0) + hv * 20.0, 8u);
    let tone = (0.22 + 1.05 * band) * (0.72 + 0.56 * (hv.y + 0.5)) * (0.88 + 0.24 * streak) * (1.0 - 0.35 * smoothstep(0.4, 0.5, abs(fx)));
    let sheen = pow(max(ang, 0.0), 8.0) * 0.3 + pow(max(ang, 0.0), 60.0) * 1.5;
    colr = sky * 0.75 + vec3f(0.5, 0.5, 0.51) * lit * tone + vec3f(1.0, 0.97, 0.92) * sheen;
    //           
    colr *= 1.0 - 0.8 * seam;
    colr *= 1.0 - 0.3 * mk_line(gr_rep(s.y, 0.6), 0.006, fw);
    //                                       
    let cell = floor(s / vec2f(0.9, 0.6)); let hc = mk_h2(vec2i(cell), 21u);
    let q = (fract(s / vec2f(0.9, 0.6)) - 0.5) * vec2f(0.9, 0.6);
    if (hc > 0.78) {
      let bd = gr_box(q, vec2f(0.1 + 0.18 * fract(hc * 37.0), 0.08 + 0.1 * fract(hc * 53.0)));
      colr = mix(colr, colr * (0.35 + 0.9 * fract(hc * 91.0)), 1.0 - smoothstep(-fw, fw, bd));
      colr *= 1.0 - 0.5 * mk_line(bd, 0.012, fw);
    }
    var rl = 0.0;
    ${rails || 'rl = mk_line(gr_rep(s.y, 2.6), 0.025, fw) * step(0.25, fract(s.x / 1.2));'}
    colr = mix(colr, vec3f(0.8, 0.6, 0.3) * (nl + 0.2), rl);
  }
  ${holes}
  return colr;
}

//                                 
fn gr_cabin(P: vec3f, R: vec3f) -> vec3f {
  let o = P.yz - gr_hc; let a = max(dot(R.yz, R.yz), 1e-4); let b = dot(o, R.yz); let c = dot(o, o) - gr_hr * gr_hr;
  let t = min((-b + sqrt(max(b * b - a * c, 0.0))) / a, 6.0);
  let Q = P + R * t; let s = vec2f(Q.x, atan2(Q.z - gr_hc.y, Q.y - gr_hc.x) * gr_hr);
  let cell = floor(s / 0.5); let q = fract(s / 0.5) - 0.5; let h = mk_h2(vec2i(cell), 31u);
  var col = vec3f(0.10 + 0.12 * h) * (0.6 + 0.4 * smoothstep(0.5, 0.42, max(abs(q.x), abs(q.y))));
  if (h > 0.85) { col = mix(col, vec3f(1.6, 1.4, 1.1), step(abs(q.y), 0.08) * step(abs(q.x), 0.4)); }
  return col;
}

fn gr_sph(o: vec3f, d: vec3f, c: vec3f, r: f32) -> f32 { let q = o - c; let b = dot(q, d); let h = b * b - dot(q, q) + r * r; if (h < 0.0) { return -1.0; } return -b - sqrt(h); }
fn gr_ell(o: vec3f, d: vec3f, c: vec3f, r: vec3f) -> f32 {
  let oo = (o - c) / r; let dd = d / r; let a = dot(dd, dd); let b = dot(oo, dd); let cc = dot(oo, oo) - 1.0; let h = b * b - a * cc;
  if (h < 0.0) { return -1.0; } return (-b - sqrt(h)) / a;
}
fn gr_cap(o: vec3f, d: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let ba = b - a; let oa = o - a; let baba = max(dot(ba, ba), 1e-6); let bard = dot(ba, d); let baoa = dot(ba, oa); let rdoa = dot(d, oa); let oaoa = dot(oa, oa);
  let A = max(baba - bard * bard, 1e-7); let B = baba * rdoa - baoa * bard; let C = baba * oaoa - baoa * baoa - r * r * baba;
  var h = B * B - A * C;
  if (h >= 0.0) { let t = (-B - sqrt(h)) / A; let y = baoa + t * bard; if (y > 0.0 && y < baba) { return t; }
    let oc = select(oa, o - b, y > 0.0); let bb = dot(d, oc); let cc = dot(oc, oc) - r * r; h = bb * bb - cc; if (h > 0.0) { return -bb - sqrt(h); } }
  return -1.0;
}
fn gr_capn(p: vec3f, a: vec3f, b: vec3f) -> vec3f { let ba = b - a; let h = saturate(dot(p - a, ba) / max(dot(ba, ba), 1e-6)); return normalize(p - a - ba * h); }
fn gr_cloth(n: vec3f, L: vec3f, up: vec3f, alb: vec3f, p: vec3f) -> vec3f {
  let fold = 0.94 + 0.06 * sin(p.y * 30.0 + p.z * 23.0 + 4.0 * sin(p.x * 13.0 + p.z * 9.0));
  let k = saturate(dot(n, L) * 0.8 + 0.2);
  return alb * fold * (k * 0.75 + 0.1 + 0.12 * saturate(0.5 - 0.5 * dot(n, up)) * vec3f(0.85, 0.92, 1.1));
}

//                                                                                                    
fn gr_near(d: vec3f, L: vec3f, up: vec3f) -> vec4f {
  ${
    R.body
      ? `
  let side = abs(d.x);
  //                                                          
  let edge = -0.88 + 0.07 * exp(-side * side * 12.0) + 0.10 * smoothstep(0.4, 0.85, side) + 0.15 * smoothstep(0.0, -0.6, d.z);
  let cov = smoothstep(edge + 0.06, edge - 0.06, d.y);
  if (cov <= 0.0) { return vec4f(0.0); }
  let depth = saturate((edge - d.y) * 3.0);
  let n = normalize(vec3f(d.x * 1.1, 1.0 - depth * 0.8, 0.35 + depth * 0.6));
  let g = d.xz / max(-d.y, 0.3);
  let fold = 0.9 + 0.16 * mk_vn(g * vec2f(10.0, 22.0), 41u);
  //                                             
  let pad = 1.0 - smoothstep(-0.05, 0.1, gr_box(g - vec2f(0.0, 0.36), vec2f(0.16, 0.08)));
  let k = 0.35 + 0.65 * saturate(dot(n, L) * 0.7 + 0.3);
  let c = vec3f(0.55, 0.54, 0.52) * fold * (1.0 - 0.25 * pad) * (0.1 + 0.55 * k) * mix(1.0, 0.7, depth);
  return vec4f(c, cov);`
      : 'return vec4f(0.0);'
  }
}

//                                 
fn gr_fig(o: vec3f, d: vec3f, L: vec3f, hd: vec3f, pv: vec3f, hl: vec3f, hr: vec3f, kind: f32, best: vec4f) -> vec4f {
  var r = best; var t = select(1e9, best.w, best.w > 0.0);
  let W = vec3f(0.68, 0.67, 0.64); let up = gr_up;
  if (kind > 2.5) { //             
    let h = gr_ell(o, d, hd, vec3f(0.3, 0.22, 0.22));
    if (h > 0.0 && h < t) { let p = o + d * h; r = vec4f(gr_cloth(normalize(p - hd), L, up, W * (0.8 + 0.2 * step(0.1, fract(p.x * 8.0))), p), h); }
    return r;
  }
  let ax = hd - pv; let la = length(ax); let u = ax / max(la, 1e-3);
  let mid = pv + ax * 0.3;
  let oc = mid - o; let al = dot(oc, d);
  if (al < -1.2 || length(oc - d * al) > 1.3) { return r; }
  var h = gr_sph(o, d, hd, 0.16);
  if (h > 0.0 && h < t) { t = h; let n = normalize(o + d * h - hd); let fw = normalize((hl + hr) * 0.5 - mid + 1e-4);
    r = vec4f(select(gr_cloth(n, L, up, W, n), vec3f(0.25, 0.2, 0.14) * (0.4 + max(dot(n, L), 0.0)), dot(n, fw) > 0.2 && dot(n, u) < 0.5), h); }
  let a = pv + u * 0.1; let b = hd - u * 0.3;
  h = gr_cap(o, d, a, b, 0.2);
  if (h > 0.0 && h < t) { t = h; let p = o + d * h; r = vec4f(gr_cloth(gr_capn(p, a, b), L, up, W, p), h); }
  let side = normalize(cross(u, (hl + hr) * 0.5 - mid + vec3f(1e-3, 2e-3, 0.0)));
  for (var i = 0; i < 2; i++) {
    let s = f32(i) * 2.0 - 1.0; let hand = select(hr, hl, i == 0);
    let sh = b + side * s * 0.2 * sign(dot(hand - mid, side) * s + 1e-4);
    let el = mix(sh, hand, 0.5) + normalize(sh - b) * 0.08 - u * 0.08;
    h = gr_cap(o, d, sh, el, 0.085);
    if (h > 0.0 && h < t) { t = h; let p = o + d * h; r = vec4f(gr_cloth(gr_capn(p, sh, el), L, up, W, p), h); }
    h = gr_cap(o, d, el, hand, 0.065);
    if (h > 0.0 && h < t) { t = h; let p = o + d * h; r = vec4f(gr_cloth(gr_capn(p, el, hand), L, up, W, p), h); }
    let hp = pv + side * s * 0.12; let ft = hp - u * 0.85;
    h = gr_cap(o, d, hp, ft, 0.1);
    if (h > 0.0 && h < t) { t = h; let p = o + d * h; let band = kind > 1.5 && abs(dot(hp - p, u) - 0.28) < 0.03;
      r = vec4f(gr_cloth(gr_capn(p, hp, ft), L, up, select(W, vec3f(0.5, 0.05, 0.04), band), p), h); }
  }
  return r;
}

fn gr_crew(o: vec3f, d: vec3f, L: vec3f, time: f32) -> vec4f {
  var r = vec4f(0.0, 0.0, 0.0, -1.0);
  let K = gr_crewAt(time); let n = i32(K.y);
  if (n == 0) { return r; }
  let f = clamp((time - K.z) / K.w, 0.0, 1.0) * ${NS - 1}.0; let i0 = min(i32(f), ${NS - 2}); let w = f - f32(i0);
  for (var c = 0; c < n; c++) {
    let b = i32(K.x) + (c * ${NS} + i0) * 4;
    let h0 = gr_tk(b); let hd = mix(h0.xyz, gr_tk(b + 4).xyz, w);
    if (c == gr_self || distance(hd, o) < select(${f1(R.crewMin ?? 1.8)}, 0.5, h0.w > 2.5)) { continue; }
    if (h0.w > 2.5) {
      let ax = gr_tk(b + 1); let ay = gr_tk(b + 2); let az = gr_tk(b + 3);
      let Mb = mat3x3f(normalize(ax.xyz), normalize(ay.xyz), normalize(az.xyz)); let hs = vec3f(ax.w, ay.w, az.w);
      let lo = (o - hd) * Mb; let ld = d * Mb;
      let inv = 1.0 / (ld + vec3f(1e-6)); let t1 = (-hs - lo) * inv; let t2 = (hs - lo) * inv;
      let tn = min(t1, t2); let tf = max(t1, t2);
      let t0 = max(max(tn.x, tn.y), tn.z); let te = min(min(tf.x, tf.y), tf.z);
      if (t0 > 0.0 && t0 < te && (r.w < 0.0 || t0 < r.w)) {
        let q = lo + ld * t0; var nl = vec3f(0.0, 0.0, -sign(ld.z));
        if (tn.x >= t0) { nl = vec3f(-sign(ld.x), 0.0, 0.0); } else if (tn.y >= t0) { nl = vec3f(0.0, -sign(ld.y), 0.0); }
        let strap = step(abs(abs(q.x) - hs.x * 0.5), 0.018);
        let rim = smoothstep(0.86, 0.97, max(max(min(abs(q.x) / hs.x, abs(q.y) / hs.y), min(abs(q.y) / hs.y, abs(q.z) / hs.z)), min(abs(q.x) / hs.x, abs(q.z) / hs.z)));
        let alb = mix(vec3f(0.6, 0.6, 0.58), vec3f(0.45, 0.38, 0.2), strap) * (1.0 - 0.4 * rim);
        r = vec4f(gr_cloth(Mb * nl, L, gr_up, alb, q), t0);
      }
      continue;
    }
    r = gr_fig(o, d, L, hd, mix(gr_tk(b + 1).xyz, gr_tk(b + 5).xyz, w), mix(gr_tk(b + 2).xyz, gr_tk(b + 6).xyz, w), mix(gr_tk(b + 3).xyz, gr_tk(b + 7).xyz, w), h0.w, r);
  }
  return r;
}

fn gr_env(P: vec3f, R: vec3f, L: vec3f, blur: f32) -> vec3f {
  let t = gr_hit(P, R, 0.0);
  if (t > 0.0) { return gr_hullC(P + R * t, R, L, t); }
  return gr_sky(R, L, blur);
}

fn gr_far(P: vec3f, R: vec3f, L: vec3f, blur: f32, time: f32) -> vec4f {
  let cr = gr_crew(P, R, L, time);
  ${
    H.on
      ? `if (length(P.yz - gr_hc) < gr_hr - 0.1 && P.x > ${f1(H.x0)} && P.x < ${f1(H.x1)}) {
    if (cr.w > 0.0) { return vec4f(cr.rgb * 0.6, 0.0); }
    return vec4f(gr_cabin(P, R), 1.0);
  }`
      : ''
  }
  //                                                                                       
  var Rh = R;
  ${H.on && R.lean ? `{ let toH = normalize(vec3f(0.0, gr_hc - P.yz)); Rh = normalize(mix(R, toH, ${f1(R.lean)})); }` : ''}
  let t = gr_hit(P, Rh, ${f1(R.grow)});
  if (cr.w > 0.0 && (t < 0.0 || cr.w < t)) { return vec4f(cr.rgb * 0.85, 0.0); }
  if (t > 0.0) { return vec4f(gr_hullC(P + Rh * t, Rh, L, t), 0.0); }
  return vec4f(gr_sky(R, L, blur), 1.0);
}

${mirrorCode(R, H)}
//                                                                             
fn gr_mirror(P: vec3f, R: vec3f, Ro: vec3f, L: vec3f, M: mat3x3f, blur: f32, time: f32) -> vec4f {
  gr_find(P, time);
  ${
    R.compose !== false
      ? `${H.on ? `if (gr_lay(5, time).x > 0.5 || !(length(P.yz - gr_hc) < gr_hr - 0.1 && P.x > ${f1(H.x0)} && P.x < ${f1(H.x1)})) ` : ''}{
    //                                                                                      
    var N = normalize(R + normalize(OF.cam.xyz - P)); var C = P;
    let rl = length(gr_rel);
    if (rl > 0.08 && rl < 0.3) { C = P - M * gr_rel; N = (M * gr_rel) / 0.15; }
    return gr_composed(C, N, normalize(OF.cam.xyz - C), L, M, blur * 0.075, time);
  }`
      : ''
  }
  ${
    R.compose !== false && !H.on
      ? ''
      : `let nr = gr_near(Ro, L * M, gr_up * M);
  if (nr.a > 0.99) { return vec4f(nr.rgb, 0.0); }
  let far = gr_far(P, R, L, blur, time);
  return vec4f(mix(far.rgb, nr.rgb, nr.a), far.a * (1.0 - nr.a));`
  }
}
`;
}
