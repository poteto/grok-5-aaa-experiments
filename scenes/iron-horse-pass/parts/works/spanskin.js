//
//
//
//
import { MAT, SHAPE, CL, dot, sub, mad, mul, clamp, hash1 as shash } from './kit.js';
import { RAIL_C } from './dims.js';
import { CBSKIN } from './chasm-bridge-glsl.js';
const hash1 = (i) => shash(i) + 0.5;

const LAP = new Set(['brace', 'sway', 'girt', 'sash']);
const RUN = new Set(['stringer', 'chord', 'tie', 'jack']);
const CLS = { decktie: 3, plank: 4, guard: 5, dap: 5, handrail: 6, railpost: 6, floor: 7 };
const POSTS = new Set(['batter', 'post', 'endpost']);
const NJ = 8;
const WEB = new Set(['brace', 'strut', 'knee', 'strain', 'diagonal', 'thrust', 'girt']);
//
//

const ext = (p, d) =>
  (Math.abs(dot(p.ax, d)) * p.L) / 2 + Math.abs(dot(p.ay, d)) * p.hy + Math.abs(dot(p.az, d)) * p.hz;
const rad = (p, d) => Math.abs(dot(p.ay, d)) * p.hy + Math.abs(dot(p.az, d)) * p.hz;
const isLap = (q) => q.flat || (LAP.has(q.role) && q.hy < q.hz * 0.7);

/*                                                                                                  */
export function skinGreat(W, K) {
  const D = K.D;
  const mem = W.parts.filter(
    (p) => p.mat === MAT.WOOD && p.splash < 0 && (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE),
  );
  const cell = 4,
    grid = new Map(),
    key = (i, j, k) => (i + 2048) * 4194304 + (j + 1024) * 2048 + (k + 1024);
  const solid = (p) => p.cl !== CL.FARONLY && CLS[p.role] === undefined;
  const span = (p, fn) => {
    const ex = (Math.abs(p.ax[0]) * p.L) / 2 + 0.6,
      ey = (Math.abs(p.ax[1]) * p.L) / 2 + 0.6,
      ez = (Math.abs(p.ax[2]) * p.L) / 2 + 0.6;
    const i1 = Math.floor((p.c[0] + ex) / cell),
      j1 = Math.floor((p.c[1] + ey) / cell),
      k1 = Math.floor((p.c[2] + ez) / cell);
    for (let i = Math.floor((p.c[0] - ex) / cell); i <= i1; i++)
      for (let j = Math.floor((p.c[1] - ey) / cell); j <= j1; j++)
        for (let k = Math.floor((p.c[2] - ez) / cell); k <= k1; k++) fn(key(i, j, k));
  };
  const near1 = (D.near1 ?? 95) + 15;
  for (const p of W.parts) {
    if (p.s > near1 + 10) continue;
    if (!(
      (p.mat === MAT.WOOD && p.splash < 0 && solid(p)) ||
      (p.mat === MAT.IRON && p.vis1 !== undefined && p.shape === SHAPE.TIE)
    ))
      continue;
    span(p, (k) => {
      let l = grid.get(k);
      if (!l) grid.set(k, (l = []));
      l.push(p);
    });
  }
  const st = new Map();
  const station = (s) => {
    const k = Math.round(s);
    let q = st.get(k);
    if (!q) st.set(k, (q = { k, o: K.C(k, 0, 0), R: K.R_(k), H: K.H_(k), g: K.Y(k + 1) - K.Y(k) }));
    return q;
  };
  let stamp = 0;
  const recs = [];
  for (const p of mem) {
    const src = p.of || p,
      role = src.role,
      wx = p.wx || src.wx;
    const cls = p.deckPitch ? 8 : (CLS[role] ?? (isLap(p) || isLap(src) ? 1 : RUN.has(role) ? 2 : 0));
    const q0 = station(p.s),
      R = q0.R,
      H = q0.H,
      d0 = sub(p.o, q0.o),
      ds = dot(d0, H);
    const s0 = q0.k + ds,
      l0 = dot(d0, R),
      u0 = d0[1] - ds * q0.g;
    const J = [],
      open = [1, 1];
    const N4 = [p.ay, p.az, mul(p.ay, -1), mul(p.az, -1)];
    const hsh = hash1(Math.floor(p.seed * 9e6) + 17);
    const low = !!K.cv && p.s > K.cv.s0 && p.s < K.cv.s1 && u0 > -22;
    if (cls < 3 && p.L > 0.7 && p.s < near1) {
      stamp++;
      span(p, (k) => {
        const list = grid.get(k);
        if (!list) return;
        for (const q of list) {
          if (q === p || q === src || q.st === stamp) continue;
          q.st = stamp;
          const r = sub(q.c, p.c),
            b = dot(p.ax, q.ax);
          if (q.mat === MAT.IRON) {
            const t = dot(r, p.ax),
              y = dot(r, p.ay),
              z = dot(r, p.az);
            if (Math.abs(t) > p.L / 2 + 0.3 || Math.abs(y) > p.hy + 0.15 || Math.abs(z) > p.hz + 0.15) continue;
            const ring = q.hy > 0.1 && q.hz > 0.1,
              f = Math.abs(y) / p.hy > Math.abs(z) / p.hz ? (y > 0 ? 0 : 2) : z > 0 ? 1 : 3;
            J.push({
              x: t + p.L / 2,
              hw: Math.min(1.2, ext(q, p.ax)),
              bolt: 0,
              con: ring ? 15 : 1 << f,
              kind: 2,
              w: 3,
            });
            continue;
          }
          if (Math.abs(b) > 0.8) continue;
          const d = dot(p.ax, r),
            e = dot(q.ax, r),
            den = 1 - b * b;
          let s = clamp((d - b * e) / den, -p.L / 2, p.L / 2);
          const u = clamp(b * s - e, -q.L / 2, q.L / 2);
          s = clamp(d + b * u, -p.L / 2, p.L / 2);
          const g = mad(mad(r, q.ax, u), p.ax, -s);
          const gy = dot(g, p.ay),
            gz = dot(g, p.az),
            gx = dot(g, p.ax);
          const ey = ext(q, p.ay),
            ez = ext(q, p.az);
          if (Math.abs(gx) > 0.01 || Math.abs(s) > p.L / 2 - 0.05) {
            if (
              cls !== 1 &&
              Math.abs(gx) < ext(q, p.ax) + 0.12 &&
              Math.abs(gy) < ey + p.hy * 0.5 &&
              Math.abs(gz) < ez + p.hz * 0.5
            )
              open[s > 0 ? 1 : 0] = 0;
            if (Math.abs(gx) > 0.05) continue;
          }
          const oy = Math.abs(gy) - p.hy - rad(q, p.ay),
            oz = Math.abs(gz) - p.hz - rad(q, p.az);
          const endOn = Math.abs(u) > q.L / 2 - 0.05;
          const ry = Math.abs(gy) - p.hy - (endOn ? Math.abs(dot(q.ax, p.ay)) * 0.1 : 0) - rad(q, p.ay),
            rz = Math.abs(gz) - p.hz - (endOn ? Math.abs(dot(q.ax, p.az)) * 0.1 : 0) - rad(q, p.az);
          if (Math.max(oy, ry) > 0.1 || Math.max(oz, rz) > 0.1) {
            //
            if (
              low &&
              cls === 1 &&
              gy < 0 &&
              oy < 0.4 &&
              Math.max(oz, rz) < 0.1 &&
              Math.abs(q.ax[1]) > 0.8 &&
              !isLap(q)
            )
              J.push({ x: clamp(s + p.L / 2, 0.24, p.L - 0.24), hw: 0.14, bolt: 1, con: 0, kind: 7, w: 2.45 });
            continue;
          }
          const f = oy > oz ? (gy > 0 ? 0 : 2) : gz > 0 ? 1 : 3,
            back = (f + 2) & 3;
          const sn = Math.sqrt(den),
            hw = Math.min(1.2, ((rad(q, p.ax) + 0.02) / Math.max(sn, 0.5)) * 0.9);
          const nf = N4[f],
            qLap = isLap(q);
          const j = { x: s + p.L / 2, hw, bolt: 0, con: 1 << f, kind: 0, w: 1 };
          if (cls === 1 && (f & 1) === 0) {
            j.bolt = 1 << back;
            j.w = 2.5;
            j.x = clamp(j.x, 0.16, p.L - 0.16);
          } else if (nf[1] > 0.6) {
            j.con = 15 & ~(1 << back);
            j.kind = 1;
            j.w = 2;
            if (!qLap) j.bolt = 15 & ~(1 << f) & ~(1 << back);
          } else if (nf[1] < -0.6) {
            j.con = 15 & ~(1 << back);
            j.kind = 3;
            j.w = 1.5;
          } else if (qLap) {
            j.w = 1.6;
            j.bolt = 1 << back;
            j.kind = 4;
          } //
          else {
            j.con = 15 & ~(1 << back);
            j.w = 1.3;
          }
          if (cls === 2 && j.kind === 0 && !qLap) j.bolt = 15;
          if (cls === 2 && (role === 'chord' || role === 'tie' || role === 'jack') && j.bolt) {
            j.bolt = 0;
            j.w = 1;
          }
          J.push(j);
        }
      });
      if (cls === 2 && (role === 'chord' || role === 'tie') && !src.inner && K.span) {
        const sg = dot(p.ax, H) > 0 ? 1 : -1;
        for (let i = 1; i < K.span.NP; i++)
          for (const d of [-0.75, 0.75]) {
            const x = (K.T0 + i * K.span.pw + d - s0) * sg;
            if (x > 0.3 && x < p.L - 0.3) J.push({ x, hw: 0.12, bolt: 5, con: 0, kind: 5, off: 0, w: 2.2 });
          }
      } else if (cls === 2 && role !== 'jack' && !src.inner)
        for (let x = 0.6; x < p.L - 0.5; x += 1.3)
          J.push({
            x,
            hw: 0.12,
            bolt: role === 'stringer' ? 10 : 5,
            con: 0,
            kind: 5,
            off: ((x * 0.77) | 0) % 2 ? 0.4 : -0.4,
            w: role === 'stringer' ? 1.1 : 2.2,
          });
      if (src.onto && cls === 1)
        for (const u of [0.15, 0.85]) J.push({ x: p.L * u, hw: 0.1, bolt: 1, con: 0, kind: 0, w: 3 });
      //
      if (cls === 1 && src.bolts && !src.onto)
        for (const b of src.bolts) {
          if (J.some((j) => j.bolt && Math.abs(j.x - b[0]) < 0.4)) continue;
          const f = Math.abs(b[3]) > Math.abs(b[4]) ? (b[3] > 0 ? 0 : 2) : b[4] > 0 ? 1 : 3;
          J.push({ x: clamp(b[0], 0.16, p.L - 0.16), hw: 0.14, bolt: 1 << f, con: 0, kind: 0, w: 2.4 });
        }
      if (low && !src.inner && p === src) {
        //
        let fo = -1,
          best = 0.6;
        for (let f = 0; f < 4; f++) {
          const d = dot(N4[f], R) * (wx && wx.l < 0 ? -1 : 1);
          if (d > best) {
            best = d;
            fo = f;
          }
        }
        const add7 = (x, m, hw = 0.14, off = 0, w = 2.4) => {
          if (!J.some((j) => j.bolt & m && Math.abs(j.x - x) < 0.45))
            J.push({ x: clamp(x, 0.24, p.L - 0.24), hw, bolt: m, con: 0, kind: 7, off, w });
        };
        if (cls === 1 && !src.onto)
          for (const j of J) {
            if (!(j.bolt & 1)) continue;
            const ins = Math.min(p.L / 3, 0.3 + 0.12 * Math.max(Math.abs(p.cut[j.x < p.L / 2 ? 1 : 3]), 0));
            j.x = clamp(j.x, ins, p.L - ins);
            //
            if (j.kind === 2) {
              j.bolt &= ~1;
              J.push({ x: j.x, hw: 0.14, bolt: 1, con: 0, kind: 7, w: 3.1 });
            }
          }
        if (cls === 1 && !src.onto && p.L > 1.5) {
          //
          for (const x of [0.3, p.L - 0.3]) if (!J.some((j) => j.bolt & 1 && Math.abs(j.x - x) < 1.2)) add7(x, 1);
          if (p.L > 8) add7(p.L / 2, 1);
        }
        if (fo >= 0 && cls !== 1) {
          const m = 1 << fo,
            deep = (fo & 1 ? p.hy : p.hz) > 0.2;
          if (role === 'stringer') {
            //
            for (const j of J)
              if (j.kind === 5 || j.kind === 1) {
                j.bolt = 0;
                j.w = 0.5;
              }
            const n = Math.max(3, Math.round(p.L / 1.25));
            for (let i = 0; i < n; i++) {
              const x = 0.45 + ((p.L - 0.9) * i) / (n - 1),
                end = i === 0 || i === n - 1 || i === n >> 1;
              if (!J.some((j) => j.kind === 2 && Math.abs(j.x - x) < j.hw + 0.15))
                J.push({
                  x,
                  hw: end ? 0.44 : 0.14,
                  bolt: m,
                  con: 0,
                  kind: 7,
                  off: end ? 0 : i & 1 ? 0.5 : -0.5,
                  w: 2.6,
                });
            }
          } else if (role === 'chord' || role === 'tie') {
            for (let x = 0.7; x < p.L - 0.6; x += 1.4) add7(x, m, 0.14, Math.round(x) & 1 ? 0.3 : -0.3, 1.8);
          } else if (WEB.has(role) && p.L > 1.2) {
            add7(0.4, m, deep ? 0.44 : 0.14);
            add7(p.L - 0.4, m, deep ? 0.44 : 0.14);
            if (role === 'brace' && p.L > 3) add7(p.L / 2, m);
          } else if (role === 'bolster' || role === 'sill')
            for (let x = 0.8; x < p.L - 0.6; x += 1.6) add7(x, m, 0.14, 0, 1.8);
        }
        if (cls === 0 && src.bolts)
          for (const b of src.bolts)
            if (b[0] > 0 && b[0] < p.L)
              add7(b[0], 1 << (Math.abs(b[3]) > Math.abs(b[4]) ? (b[3] > 0 ? 0 : 2) : b[4] > 0 ? 1 : 3));
      }
      //
      if (role === 'diagonal' && !src.inner && p.hy < p.hz)
        for (const u of [0.12, 0.88]) J.push({ x: p.L * u, hw: 0.14, bolt: 5, con: 0, kind: 5, w: 2 });
      //
      if (POSTS.has(role) && p.L > 2.2 && !src.inner && Math.abs(p.ax[1]) > 0.8) {
        let m = 0;
        for (let f = 0; f < 4; f++) if (Math.abs(dot(N4[f], H)) > 0.7) m |= 1 << f;
        const top = p.ax[1] > 0 ? p.L : 0,
          bot = p.L - top,
          sg = p.ax[1] > 0 ? 1 : -1;
        if (m && hsh < 0.85) J.push({ x: top - sg * 0.42, hw: 0.42, bolt: m, con: 0, kind: 6, w: 2.8 });
        if (m && hsh < 0.6 && !(src.foot >= 1))
          J.push({ x: bot + sg * 0.55, hw: 0.4, bolt: m, con: 0, kind: 6, w: 2.6 });
      }
    }
    J.sort((a, b) => b.w - a.w);
    const keep = [];
    for (const j of J) {
      const m = keep.find((k) => Math.abs(k.x - j.x) < Math.max(0.25, Math.min(k.hw, 0.4)));
      if (m) {
        if (low && m.kind !== 6) {
          if (m.kind === 7 && j.kind !== 7) {
            if (j.bolt) {
              m.kind = j.kind;
              m.hw = j.hw;
              m.bolt |= j.bolt;
            }
          } else if (j.kind === 7 && m.kind !== 7) {
            if (!m.bolt && m.kind !== 2) {
              m.kind = 7;
              m.hw = j.hw;
              m.off = j.off;
              m.bolt = j.bolt;
            }
          } else m.bolt |= j.bolt;
        } else if (m.kind !== 6) m.bolt |= j.bolt;
        m.con |= j.con;
        continue;
      }
      if (keep.length < NJ) keep.push(j);
    }
    keep.sort((a, b) => a.x - b.x);
    if (p.cut.some((v) => v)) {
      if (p.cut[0] || p.cut[1]) open[0] = 0;
      if (p.cut[2] || p.cut[3]) open[1] = 0;
    }
    //
    const ply = p.ply || (low && role === 'stringer' && p === src && p.hy > 0.24 ? [2, 1] : [1, 1]);
    const hwF = wx ? wx.hw : 2;
    //
    const grow = wx ? wx.grow : 0;
    const dc = wx ? wx.up - u0 : 0;
    //
    let expo = 0;
    if (wx && wx.zone === 'tower')
      expo = wx.s < K.T0 + 1.5 && wx.s > K.T0 - 1.8 ? 1 : wx.s > K.T1 - 1.5 && wx.s < K.T1 + 1.8 ? -1 : 0;
    const inner = src.inner ? 1 : 0;
    p.skin = recs.length;
    recs.push({
      p,
      f: [
        cls,
        ply[0],
        ply[1],
        src.young || 0,
        -u0,
        l0,
        dot(p.ax, R),
        hwF + grow * dc,
        open[0],
        open[1],
        keep.length,
        s0,
        dot(p.ay, R),
        dot(p.az, R),
        grow,
        inner + (wx ? 0 : 2),
        p.gap || (low && role === 'stringer' ? 0.022 : 0.05),
        src.foot || 0,
        wx ? wx.above - dc : 20,
        wx ? wx.damp : 0,
        wx ? wx.shade : 0,
        expo,
        wx ? (wx.zone === 'truss' ? 2 : wx.zone === 'tower' ? 1 : 0) : 0,
        dot(p.ax, H),
      ],
      j: keep.map(
        (j) =>
          (clamp(Math.round(j.x * 100), 0, 4095) |
            (clamp(Math.round(j.hw * 25), 1, 31) << 12) |
            (j.bolt << 17) |
            (j.con << 21) |
            (j.kind << 25) |
            (clamp(Math.round((j.off || 0) * 7.5 + 8), 0, 15) << 28)) >>>
          0,
      ),
    });
  }
  for (const p of W.parts) delete p.st;
  for (const p of W.parts) {
    if (p.mat === MAT.STONE && p.gstone) p.gflag = p.coping ? 3 : 1;
    else if (p.mat === MAT.IRON && !p.lineside && p.shape !== SHAPE.BUCKET) p.gflag = 1;
  }
  W.skin = {
    n: recs.length,
    split: D.split ?? 1,
    put(p, F, U, o, base) {
      const r = recs[p.skin],
        a = (base + p.skin) * 32;
      F[o + 29] = 2 + base + p.skin;
      F.set(r.f.slice(0, 16), a);
      U.set(r.j, a + 16);
      F.set(r.f.slice(16), a + 24);
    },
  };
}

const FILL = 0.12;
export const SKIN = /* wgsl */ `
fn gsV(sz:f32,ft:f32) -> f32 {return smoothstep(2.,4.,sz/ft);}
fn gsL(d:f32,w:f32,ft:f32) -> f32 {let h=max(ft*.5,1e-4);return saturate((min(d+h,w)-max(d-h,-w))/(2.*h));}
fn gsH(x:f32) -> f32 {var v=bitcast<u32>(i32(floor(x*8.)))*747796405u+2891336453u;v=((v >> ((v >> 28u)+4u)) ^ v)*277803737u;return f32(((v >> 22u) ^ v) >> 8u)/16777216.;}
fn gsN(x:f32) -> f32 {let i=floor(x);let f=x-i;return mix(gsH(i),gsH(i+1.),f*f*(3.-2.*f));}
fn gsS(a:f32,b:f32,x:f32) -> f32 {return smoothstep(a,b,x);}
fn gsF(l:i32,a:f32,d:f32,k:vec2f,ft:vec2f) -> vec4f {return wkTW(l,vec2f(a,d)/k,vec2f(ft.x/k.x,.0),vec2f(.0,ft.y/k.y));}
fn gsRun(a:f32,d:f32,k:vec2f,ft:vec2f) -> vec2f {let t=max(d,.0)/k.y;let u=vec2f(a/k.x,.37+t*.12);let dx=vec2f(ft.x/k.x,.0);let dy=vec2f(.0,ft.y/k.y*.12);
let g=wkTW(12,u,dx,dy);let r=wkTW(12,u*vec2f(2.7,1.)+.41,dx*2.7,dy).r;let grp=(g.g-.5)*1.;
return vec2f(gsS(.55+t*.7,.8+t*.7,r+grp),gsS(.48+t*.4,.7+t*.4,g.r+grp));}
// one family of drying checks along a face: x coverage, y signed offset across the lips
fn gsChk(x:f32,y:f32,hw:f32,cl:f32,odds:f32,w0:f32,seed:f32,fy:f32) -> vec2f {
let cx=x/cl;let cj=floor(cx);let ch=gsH(cj*1.31+seed);
if (ch>odds) {return vec2f(.0);}
let h1=fract(ch*17.31);let h2=fract(ch*7.77);let h3=fract(ch*3.19);
let len=.2+.5*h1;let t=(cx-cj-(1.-len)*h2)/len;
if (t<=.0||t>=1.) {return vec2f(.0);}
let prof=saturate(min(t,1.-t)*4.);
let jog=(gsN(x*2.3+seed+cj*3.)-.5)*.05+(gsN(x*11.+cj+seed*.3)-.5)*.012;
let y0=(h3-.5)*1.3*hw+(t-.5)*(fract(ch*11.9)-.5)*.4*hw+jog*min(hw/.15,1.2);
let w=w0*(.6+.8*fract(ch*5.3))*prof*(.3+1.3*gsN(x*6.1+cj*7.+seed));
let d=y-y0;let ww=max(w,fy*.5);
return vec2f(saturate(gsL(d,ww,fy)*min(1.2,w/ww*3.2))*saturate(prof*4.),clamp(d/(ww+.015),-1.,1.)*(1.-gsS(ww,ww+.03,abs(d)))*prof);}
// growth rings of the log a stick was sawn from, cut by the face: x latewood, y slope across the face
fn gsRing(x:f32,y:f32,hw:f32,u:vec3f,seed:f32,fy:f32,warp:f32) -> vec2f {
let rp=.014+.014*u.x;
// the pith lies off the face and wanders along the stick, so the rings open into long arches
let py=(u.y-.5)*hw*1.6+(gsN(x*.6+seed)-.5)*hw*.8;
let pz=.03+.14*u.z+(gsN(x*.7+seed*1.7)-.5)*.2+warp*.03;
let dy=y-py;let r=length(vec2f(dy,pz));
let ph=r/rp+gsN(r*14.+seed)*2.5;
let g=abs(dy)/max(r,1e-3)/rp;let aa=max(g*fy,.08);
let f=fract(ph);let lw=gsS(.55-aa,.8,f)*(1.-gsS(1.-aa,1.,f));
let vis=1.-gsS(.35,.8,aa);
return vec2f(mix(.3,lw,vis),sign(dy)*(f-.7)*vis);}
fn gsWood(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {if (wParts[u32(P.g.y)-2u].o.x>9.5) {return cbWood(v,P,N);}var s=wkdefaultSurface(N);let S=wParts[u32(P.g.y)-2u];let cls=i32(S.o.x);
let L=P.o.w;let h=vec2f(P.x.w,P.y.w);let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);
let A=unpack4x8unorm(P.m.y);let B=unpack4x8unorm(P.m.z);let K=unpack4x8unorm(P.n.w);let sd=f32(P.n.y >> 16u)/65535.;let sid=floor(sd*60000.);
let face=v.mat.z;let lp=v.ext.xyz;let F=f32(face);let foot=g_foot;let isEnd=face>=4u;let odd=(face & 1u)==1u;
let across=select(lp.z,lp.y,odd);let hw0=select(h.y,h.x,odd);let tdir=select(az,ay,odd);
let qx=select(g_dlx.xz,g_dlx.xy,odd);let qy=select(g_dly.xz,g_dly.xy,odd);let fx=max(abs(qx.x)+abs(qy.x),foot*.5);let fy=max(abs(qx.y)+abs(qy.y),foot*.5);
let dyw=ax.y*lp.x+ay.y*lp.y+az.y*lp.z;let depth=S.x.x-dyw;let lat=S.x.y+S.x.z*lp.x+S.c.x*lp.y+S.c.y*lp.z;
let gain=wU.cage[3].z;g_far=!WK_REF&&foot>.03;
if (cls==8) {
let pitch=K.z;let gq=fx/pitch;let ph=fract(lp.x/pitch+.2);let gap=mix(gsS(.55,.62,ph),.4,gsS(.15,.5,gq));
let tn=mix(.7+.6*gsH(floor(lp.x/pitch+.2)+sid),1.,gsS(.2,.5,gq));let oil=(1.-gsS(.2,.7,abs(lat)))*(.5+.5*gsN((S.y.w+lp.x)*.3));
s.albedo=mix(vec3f(.095,.087,.08)*tn*(1.-.5*oil),vec3f(.015),gap);s.roughness=.9;s.spec=.5;g_far=false;return s;}
let isTie=cls==3||cls==7;
// ---- where this point stands in the frame ----
let Rt=normalize(ax*S.x.z+ay*S.c.x+az*S.c.y+vec3f(1e-5,.0,.0));let Hd=vec3f(Rt.z,.0,-Rt.x);
let framed=S.c.w<1.5;let inner=select(.0,S.c.w,framed);
let hwF=max(S.x.w-S.c.z*dyw,1.);let inset=hwF-abs(lat);let outw=dot(N,Rt)*sign(lat);
let along=dot(N,Hd);
// open end of a tower: its transverse face looks out over the river
let openEnd=select(.0,saturate(along*S.g.y*1.5+.4),S.g.y!=.0);
let under=gsS(.8,2.,depth);
var enc=gsS(-.05,1.3,inset)*under;
enc=max(enc,inner*.6*gsS(-.6,.6,inset)*under);
enc*=1.-.8*saturate(outw)*(1.-gsS(.2,1.2,inset));
enc=max(enc,saturate(-outw)*.6*under*(1.-gsS(.5,2.,inset)));
enc*=1.-.85*openEnd;
enc*=mix(1.,.85,gsS(10.,35.,depth));
if (!framed) {enc=.0;}
// the far flank, seen through the frame
let back=select(.0,(1.-gsS(-.7*hwF,.1*hwF,lat))*under*(1.-.75*openEnd),framed);

let np=select(S.o.z,S.o.y,odd);let pw=2.*hw0/np;let pv=select(.0,gsV(pw,fy),np>1.);
let pu=clamp((across+hw0)/pw,.0,np-.001);let pi=floor(pu);let pc=(pu-pi-.5)*pw;let split=pv>.3;let hw=select(hw0,pw*.5,split);let ac=select(across,pc,split);
let id=sid+select(.0,pi*17.,split);let fid=id+F*101.;
let u1=gsH(id+1.);let u2=gsH(id+2.);let u3=gsH(id+3.);let u4=gsH(fid+4.);let u5=gsH(fid+5.);
let e0=lp.x;let e1=L-lp.x;let eD=max(min(e0,e1),.0);let opened=select(S.y.x,S.y.y,e1<e0);
let young=select(S.o.w,.0,isTie);let old=1.-.75*young;let heavy=gsS(.08,.16,hw);
// level of detail from the camera's distance alone, so that it does not flicker with the slope of a face
let lod=distance(v.wpos,frame.camPos.xyz)/max(wU.wind.w,300.);
let near=1.-gsS(.11,.17,lod); // detail that only the close shots resolve
let wide=gsS(.12,.2,lod);
// rough close-up timber, drawn only while the eye stands beside the trestle (metres, whatever the resolution)
let cr=frame.camPos.xyz-wU.cage[0].xyz;let chd=wU.cage[1].xy;
let camD=distance(v.wpos,frame.camPos.xyz);
let nb=select(.0,wU.cage[3].w*gsS(-58.,-46.,dot(cr.xz,chd))*(1.-gsS(45.,60.,length(vec2f(dot(cr.xz,vec2f(-chd.y,chd.x)),cr.y))))*(1.-gsS(55.,75.,camD)),frame.camPos.w<1e8);
let kG=wU.cage[2].w;let kC=wU.cage[3].x;

// ---- grain: one tap of sawn figure along the stick and one of slow soiling ----
var grain=.5;var mot=.5;var drift=.5;var chkT=.0;var knot=.0;var sl=vec2f(.0);
var fig=.0;var fib=.0;var grey=.0;var streak=.5;var ck2=.0;var nc=.0;var ring=vec2f(.3,.0);
let g2=vec2f(-ax.y,-tdir.y);let gl=length(g2);let gd=g2/max(gl,1e-3);
if (nb>.0&&!isEnd) {
// sawn figure, checks and greying of the authored boards, one board to a face
let lay=WT0+i32(u1*2.99);let flip=select(1.,-1.,u5>.5);let row=floor(fract(u2*7.3+F*.37)*4.);
let wk=vec2f(flip*(.22+.14*u4),min(.22/(2.*max(hw,.05)),.5));
let wuv=vec2f(lp.x*wk.x+u1*7.+F*.37,(row+.5)*.25+ac*wk.y);
let ta=wkT(lay,wuv,qx*wk,qy*wk);
nc=nb*step(.02,ta.r+ta.g+ta.b);
let tb=wkT(lay,wuv+vec2f(.0,max(.003,fy*wk.y)),qx*wk,qy*wk);
fig=clamp((ta.r-.27)*2.6,-.7,1.3)*nc;
fib=clamp((ta.g-.86)*5.,-1.5,1.)*nc;
grey=clamp((ta.b-.47)*2.6,-1.2,1.2)*nc;
ck2=saturate((.66-ta.g)*3.5)*nc;
sl=vec2f(.0,(tb.r-ta.r)*1.6+(tb.g-ta.g)*2.)*nc;
// water runs plumb down the face
let hz2=select(vec2f(.0,1.),vec2f(-gd.y,gd.x),gl>.2);let gd2=select(vec2f(1.,.0),gd,gl>.2);let q=vec2f(lp.x,ac);
let dk=vec2f(.45+.25*u2,.16);let dq=vec2f(dot(qx,hz2),dot(qx,gd2))*dk;let eq=vec2f(dot(qy,hz2),dot(qy,gd2))*dk;
let tm=wkT(WT0+3,vec2f(dot(q,hz2),dot(q,gd2))*dk+vec2f(u4*3.+F*.31,u1*5.),dq,eq);
streak=mix(.5,tm.r*.5+tm.g*.5,nc);
drift=mix(drift,.5+(tm.b-.56)*.35+(ta.b-.47)*.3,nc);
}
if (wide<1.&&!isEnd&&nc<1.) {
let lay=i32(u1*2.99)*2;let flip=select(1.,-1.,u5>.5);let wk=vec2f(flip*.2,.36);
let wuv=vec2f(lp.x,ac)*wk+vec2f(u1*7.+F*.37,u2*3.+F*.21);
let ta=wkTW(lay,wuv,qx*wk,qy*wk);
let bk=vec2f(.08,.4);let dn=wkTW(12,vec2f(lp.x,ac)*bk+vec2f(u3*5.,F*.41+u4),qx*bk,qy*bk);
let k=1.-wide;
grain=.5+((ta.a-.5)*.8+(ta.g-.5)*.5)*k;mot=.5+(ta.g-.5)*k;drift=.5+(dn.g-.5)*k;chkT=ta.b*k;
if (foot<.025) {let tb=wkT(lay+1,wuv,qx*wk,qy*wk);knot=tb.r;sl=wkslope(tb)*vec2f(flip,1.)*.6*(1.-gsS(.012,.025,foot));}
}
let slow=gsN(lp.x*.35+id*.37); // along the stick, survives into the wide shots

// ---- colour ----
let Ld=frame.sunDir.xyz;let sunF=dot(N,Ld);
let dose=saturate(.5+.7*sunF+.3*max(N.y,.0))*(1.-.6*enc)*(1.-.4*S.g.x);
let shelter=gsS(-.2,-.8,N.y);let up=gsS(-.2,.9,N.y);
let vert=gsS(.3,.7,gl);
let upE=select(.0,-ac/max(hw,.01)*gd.y,!isEnd);
var amt=P.g.z+(dose-.6)*.4+(drift-.5)*.65+(mot-.5)*.3+(slow-.5)*.4-shelter*.3-enc*.15+upE*.08*vert;
let u6=fract(u3*7.77+u1*3.1);
amt+=grey*.1*kG-fig*.06+nb*((u6-.5)*.25-.06);
let silver=gsS(.25,.85,amt)*(1.-.75*young);
var core=mix(vec3f(.094,.061,.043),vec3f(.062,.052,.047),u3*u3)*(.8+.4*u1);
core=mix(core,vec3f(.15,.106,.074)*(.9+.2*u2),young);
// silvered lignin with a faint cool cast that holds against the low warm sun
let tone=mix(vec3f(.118,.13,.146),vec3f(.138,.139,.14),fract(u3*7.1))*(.82+.36*u2);
var lift=select(1.,B.z*4.,B.z>.0);if (np>1.) {lift*=mix(1.,.9+.2*fract(u2*3.3),pv);}
// close by the timber reads darker and the palest sticks come down
if (nb>.0&&!isTie) {let u7=fract(u2*9.31+u3*1.7);lift*=max(.6,1.-nb*(.16+.14*u7*u7+.35*gsS(.85,1.3,lift)));}
var c=mix(core,tone,silver*.95);
if (isTie) {let fade=gsS(.05,.95,A.x)*(.5+.5*dose);
let cc=mix(vec3f(.04,.032,.027),mix(vec3f(.095,.083,.073),vec3f(.13,.127,.124),fract(u3*3.7))*(.75+.5*u2),fade);
c=mix(mix(vec3f(.1,.08,.064),vec3f(.15,.145,.137),gsS(.3,.8,A.x*(.4+.6*dose)+(u3-.5)*.5))*(.8+.4*u1),cc,A.y);lift=1.;
} else if (A.y>.0) {c=mix(c,vec3f(.075,.066,.06)*(.85+.3*u2),A.y);}
var ao=1.;var sh=1.;var rough=mix(.86,.95,silver);var iron=.0;var nut=.0;
if (isEnd) {
// end grain drinks water and weathers darker
c*=mix(vec3f(.62,.6,.58),vec3f(.85,.83,.8),select(.0,.6,cls==1))*(.8+.4*u4)*mix(.7,1.,opened)*(1.-.4*A.w);
if (nb>.0) {
// growth rings round the pith and splits running out from it
let d=lp.yz-(vec2f(u2,u3)-.5)*h*.9;let rr=length(d);
let nz=wkT(WT0+3,(lp.yz+u1*3.)*1.7,g_dlx.yz*1.7,g_dly.yz*1.7);
let rp=.035+.02*u3;let ring=gsS(.4,.9,fract(rr/rp+nz.b*1.5))*gsV(rp*1.5,foot);
let ang=atan2(d.y,d.x)/6.283*5.+u4*7.+nz.b*.4;let ai=floor(ang);
let sp=gsL((fract(ang)-.5)*1.2566*rr,.003+.009*saturate(rr*6.),foot)*step(.45,gsH(ai+id))*gsS(.0,.05,rr);
let rim=min(h.x-abs(lp.y),h.y-abs(lp.z));
let sp2=gsL(d.y+d.x*(u4-.5)+(nz.b-.5)*.03,.006+.008*saturate(rr*5.),foot)*step(.1,min(h.x,h.y))*step(-.05,d.x*sign(u5-.5));
c*=max(.1,1.-nb*(.35*ring+.85*max(sp,sp2)+.35*(1.-gsS(.0,.03+.04*nz.b,rim))+.5*(.56-nz.b)+.25*(1.-gsS(.0,.08,rr))));}
} else {
let gk=(.6+.4*old);
c*=1.+(grain-.5)*1.3*gk;
c*=.8+.4*gsS(.3,.7,drift*.6+slow*.4);
c*=1.-.4*saturate(knot);
var chk=chkT*.55*old*near;var stain=.0;
if (nb>.0) {
let gi=(.75+.5*fract(u3*3.91+F*.27))*kG*(.75+.25*old);
ring=gsRing(lp.x,ac,hw,vec3f(fract(u1*5.1),fract(u4*3.3),fract(u5*6.7)),fid,fy,grey);
let rk=nb*gi*(.35+1.*gsN(lp.x*.9+fid*1.3))*select(1.,.85,cls==1);
c*=max(.45,1.+(.3-ring.x)*.5*rk-fig*.3*gi+fib*.18*gi+grey*.14*gi);
sl.y+=ring.y*.5*rk;
// dark fungal lines in the open grain of silvered wood
c*=1.-.25*silver*gsS(.4,1.2,-grey-fib*.5)*kG;
chk=max(chk,ck2*old*kC*.7);}
if (nb>.0&&hw>.04) {
// crisp drying checks, a shake down heavy sticks and splits in from the ends
let kv=nb*min(kC,1.5)*old*gsV(hw*4.,fy)*select(1.,.6,isTie);
let r0=fract(u5*3.3+u6);
let a1=gsChk(lp.x+u4*9.,ac,hw,1.3+1.5*u5,.4+.4*r0,.007+.005*heavy,fid,fy);
let a2=gsChk(lp.x+u3*5.,ac,hw,.6+.6*u4,.2+.35*r0,.005+.002*heavy,fid+57.,fy);
var cc=max(a1.x,a2.x);var cz=a1.y+a2.y;
let shk=fract(u1*8.3+u4*2.1);
if (shk<.1+.4*heavy&&L>1.&&!isTie) {let c0=L*.4*fract(shk*13.);let cl=min(L-c0,.7+1.8*fract(shk*7.3));let t=(lp.x-c0)/max(cl,.1);
if (t>.0&&t<1.) {let prof=saturate(min(t,1.-t)*5.);let nz=gsN(lp.x*3.7+fid);
let y0=(fract(shk*21.)-.5)*.6*hw+(gsN(lp.x*.9+fid)-.5)*.25*hw+(nz-.5)*.015+fig*.003;
let w=(.007+.006*heavy)*prof*(.4+1.1*nz);let d=ac-y0;let ww=max(w,fy*.55);
cc=max(cc,saturate(gsL(d,ww,fy)*min(1.2,w/ww*3.5)));stain=(1.-gsS(ww,ww+.03,abs(d)))*prof*kv*.7;
cz+=clamp(d/(ww+.015),-1.,1.)*(1.-gsS(ww,ww+.035,abs(d)))*prof;}}
let eh=fract(u2*3.7+u4+select(.0,.5,e1<e0));
if (eh<.5) {let et=saturate(1.-eD/(.25+.9*fract(eh*9.)));
let ew=(.01+.006*heavy)*et*sqrt(et)*(.7+.6*gsN(lp.x*5.+fid));let ed=ac-((fract(eh*17.)-.5)*hw+(gsN(lp.x*1.5+fid)-.5)*.05);
let ww=max(ew,fy*.5);cc=max(cc,gsL(ed,ww,fy)*min(1.,ew/ww*3.)*saturate(et*5.));
cz+=clamp(ed/(ww+.015),-1.,1.)*(1.-gsS(ww,ww+.018,abs(ed)))*et;}
chk=max(chk,cc*kv);sl.y+=cz*.8*kv;
// the lower lip of a check catches light
let lipS=select(1.,-1.,gd.y<-.3);c*=1.+.25*saturate(cz*lipS)*(1.-cc)*kv;}
// one long check on some faces of the heavier sticks, and short ones from the ends
let cv=gsV(min(hw*1.6,.3),fy)*(1.-nb);
if (cv>.0&&!isTie) {
if (u4<.4+.4*heavy) {let c0=L*(.05+.4*fract(u4*13.1));let cl=min(L-c0-.1,.8+2.6*fract(u5*7.3));let t=(lp.x-c0)/max(cl,.1);
if (t>.0&&t<1.) {let prof=sin(t*3.14159);let y0=(fract(u4*31.7)-.5)*hw*.7+(gsN(lp.x*1.3+fid)-.5)*.02;
let w=(.006+.007*heavy)*prof;let d=ac-y0;let ww=max(w,fy*.5);
chk=max(chk,gsL(d,ww,fy)*min(1.,w/ww*3.)*old);stain=(1.-gsS(w,w+.03+fy*.5,abs(d)))*prof*old;}}
let ek=fid+select(21.,31.,e1<e0);let eh=gsH(ek);
if (eh<.4&&eD<1.) {let et=saturate(1.-eD/(.3+.7*fract(eh*9.)));let ew=(.004+.005*heavy)*et;let ed=ac-(fract(eh*17.)-.5)*hw;
chk=max(chk,gsL(ed,max(ew,fy*.5),fy)*saturate(et*2.)*old*.8);}
chk*=cv;stain*=cv;}
// worn arrises in stretches
let edge=hw-abs(ac);let ev=gsV(hw*1.4,fy);
if (ev>.0) {let an=gsN(lp.x*1.1+fid+sign(ac)*50.);let aw=.008+.03*gsS(.5,.85,an)*(.5+B.x);
let arr=gsL(edge,aw,fy)*ev;c=mix(c,c*1.3+vec3f(.006),arr*.6*(1.-nb));sl.y+=sign(ac)*.6*(1.-gsS(.0,max(.045,fy),edge))*ev;
if (nb>.0) {
// knocked and splintered arrises; the face cups a little
let vn=ac/max(hw,.01);let an2=gsN(lp.x*3.7+fid*.7+sign(ac)*20.);
let wear=(.01+.035*gsS(.4,.9,an)+.035*gsS(.65,.9,an2))*min(1.,hw/.12);
let wn=(1.-gsS(wear*.6,wear+fy*.7,edge+grey*.012))*nb*ev;
let chip=wn*gsS(.55,.7,an2*.6+an*.5);
c=mix(c,core*1.5,chip*.6);c*=1.-.3*wn*(1.-chip);
sl.y+=sign(ac)*.5*wn+(vn*(fract(u4*3.1)-.5)*.5+vn*vn*vn*.3)*nb;ao*=1.-.15*wn;}}
// ---- water, iron and contact ----
var wet=(1.-gsS(.0,.3+.6*drift,eD))*mix(.9,.4,opened)*(.6+.4*old);
var rust=.0;var con=.0;
let stand=gsS(.5,.9,abs(ax.y));let hang=gsS(.35,.7,abs(gd.y));
if (stand>.0) {let fromTop=select(e0,e1,ax.y>.0);let fromBot=select(e1,e0,ax.y>.0);
wet+=(1.-gsS(.1,1.+2.2*drift*drift,fromTop))*stand*gsS(.3,.65,drift+.3*(u4-.5))*.8*old;
wet+=(1.-gsS(.05,.4+.7*drift+.8*S.f.y,fromBot))*stand*(.45+.55*S.f.y);}
wet+=gsS(.3,1.,-upE+(drift-.5)*.6)*hang*.35*old;
if (nb>.0&&!isTie) {
wet*=1.+(streak-.5)*.9*nb;
// water that stood on the upper edge runs down in uneven fingers; on stringers cinder water from the deck
let fromE=hw0+across*gd.y;let lie=gsS(.5,.9,abs(gd.y))*vert;
let gate=gsS(.35,.75,gsN(lp.x*.7+id*.9+F*3.));
let fg=saturate((streak-.3)*1.8);
let deck=select(.0,1.,cls==2&&depth<1.5);
wet+=(1.-gsS(.0,(.06+.5*fg*fg)*(1.+deck*.6),fromE+grey*.02))*lie*max(gate,deck*.6)*(.5+.3*deck)*nb*old;
let fromTop=select(e0,e1,ax.y>.0);
wet+=(1.-gsS(.0,(.5+1.6*u5)*(.4+1.1*streak),fromTop+grey*.3))*gsS(.3,.7,abs(gd.x))*.35*nb*old*step(.5,u6);
wet+=gsS(.3,1.,-grey)*.4*shelter*nb;}
let jv=near;
if (S.y.z>.0&&jv>.0) {let fb=2228224u << face;let xm=lp.x*100.+gd.x*30.;var ja=0u;var jb=0u;var ha=false;var hb=false;
for (var i=0;i<8;i++) {var J4=S.m;if (i>=4) {J4=S.n;} let jw=J4[i & 3];if (jw==0u) {break;}if ((jw & fb)==0u) {continue;}
if (f32(jw & 4095u)<xm) {ja=jw;ha=true;} else {jb=jw;hb=true;break;}}
for (var i=0;i<2;i++) {if (!select(ha,hb,i==1)) {continue;}let jw=select(ja,jb,i==1);
let jx=f32(jw & 4095u)*.01;let jh=f32((jw >> 12u) & 31u)*.04;let dxj=lp.x-jx;let ad=abs(dxj);if (ad>jh+2.) {continue;}
let kind=(jw >> 25u) & 7u;let jhsh=fract(jx*7.31+sd*13.7);let below=dxj*gd.x;let hasB=((jw >> (17u+face)) & 1u)!=0u;
if (((jw >> (21u+face)) & 1u)!=0u) {let inside=1.-gsS(jh,jh+.12+.25*drift,ad);
let runL=.6+1.2*jhsh;let run=(1.-gsS(runL*.2,runL,below-jh))*mix(step(.0,below),gsS(-.1,.3,below+(streak-.5)*.5),nb)*gsS(.2,.6,abs(gd.x))*(.5+.8*drift);
if (kind==2u) {rust=max(rust,max(inside*.5,run)*(.6+.5*jhsh));} else {con=max(con,inside);wet=max(wet,max(inside*.8,run*.8));}}
if (hasB) {
if (kind==7u) {
if (nb>.0) {
let off=(f32(jw >> 28u)-8.)/7.5*hw0;
let pair=jh>.4||(cls==1&&hw0>.11&&jhsh<.8);
let o2=select(vec2f(.0,off+(jhsh-.5)*hw0*.2),select(vec2f(.11,hw0*.35),vec2f(.07,hw0*.5),jh>.4),pair);
var r=vec2f(dxj,across)-o2;
if (pair) {let r2=vec2f(dxj,across)+o2;if (dot(r2,r2)<dot(r,r)) {r=r2;}}
let br=min(select(.058,.064,hw0>.18),hw*.62);let sq=max(abs(r.x),abs(r.y));let dist=mix(length(r),sq,.8);
let im=saturate(gsL(dist,br,foot)*1.6)*nb;iron=max(iron,im);nut=max(nut,gsL(sq,br*.36,foot)*im);
sl=mix(sl,r/br*.7,im);
let dn=dot(r,gd);let sd2=dot(r,vec2f(-gd.y,gd.x));let len2=(.25+.6*jhsh)*(.5+streak)*(.6+.4*old);let wid=br*(.8+.4*saturate(dn/len2));
let rr2=(1.-gsS(wid*.3,wid*1.2+foot*.5,abs(sd2)+(streak-.5)*.04))*gsS(-br,.0,dn)*(1.-gsS(.0,len2,dn))*vert;
rust=max(rust,max(rr2,(1.-gsS(br,br*1.7,dist))*.6)*(.6+.4*old)*nb);}
} else if (kind==6u) {
// strap over a splice, two bolts
let sw=min(hw0*.6,.11);let m=gsL(ad,jh,fx)*gsL(across,sw,fy)*jv;
iron=max(iron,m);let bq=vec2f(ad-jh*.55,across);nut=max(nut,gsL(max(abs(bq.x),abs(bq.y)),.035,foot)*m);
let rr=(1.-gsS(.0,1.3*(.5+jhsh),below-jh))*mix(step(.0,below),gsS(-.1,.3,below),nb)*(1.-gsS(sw*.6,sw*1.3+foot*.5,abs(across)+(drift-.5)*.08));
rust=max(rust,max(rr,(1.-gsS(sw,sw+.06,abs(across)))*(1.-gsS(jh,jh+.12,ad))*.6)*(.6+.4*old));
} else {
let off=(f32(jw >> 28u)-8.)/7.5*hw0;let mid=gsS(.04,.075,lod);
// a pair of bolts close up draws together into one mark further off
let two=kind==0u&&cls==1&&hw0>.11;let o2=select(vec2f(.0,off),vec2f(.13,hw0*.38)*(1.-mid),two);var r=vec2f(dxj,across)-o2;
if (two) {let r2=vec2f(dxj,across)+o2;if (dot(r2,r2)<dot(r,r)) {r=r2;}}
let pin=kind==1u||kind==4u;
// washer and the dark stain round it, held near a pixel and a half so that laps read from the far cameras
let br0=select(select(.06,.075,hw0>.18),.05,pin);let br=mix(select(min(max(br0,lod*1.5),max(br0,hw0*.9)),mix(.055,min(max(br0,lod*1.5),max(br0,hw0*.9)),mid),two),min(.058,hw*.62),nb);
let dist=mix(length(r),max(abs(r.x),abs(r.y)),.75*nb);
let im=saturate(gsL(dist,br,min(foot,br))*1.3)*jv*select(1.,.8,pin);iron=max(iron,im);nut=max(nut,gsL(max(abs(r.x),abs(r.y)),br*.4,foot)*im*(1.-mid));
sl=mix(sl,r/br*.6,im*(1.-mid));
let dn=dot(r,gd);let sd2=dot(r,vec2f(-gd.y,gd.x));let len2=(.5+1.*jhsh)*(.5+.5*old)*mix(1.,.3+.6*streak,nb);let wid=br*(.9+.5*saturate(dn/len2));
let rr2=(1.-gsS(wid*.3,wid*1.3+foot*.5,abs(sd2)))*gsS(-br,.0,dn)*(1.-gsS(.0,len2,dn))*vert;
let halo=(1.-gsS(br,br*mix(2.6,1.7,nb)+lod*.4,dist))*mix(.9,.6,nb);
rust=max(rust,max(rr2,halo)*(.6+.5*old)*select(1.,.6,pin));}}}}
con*=jv;rust*=jv;
if (np>1.) {let sdj=select(pc-pw*.5,pc+pw*.5,pc<.0);let inn=select((pi<np-1.),(pi>.0),(pc<.0));let seam=select(.0,gsL(sdj,S.f.x*.5,fy),inn);
chk=max(chk,mix(S.f.x/pw*.6,min(.8,seam*1.1),pv));}
// damp rising from the foot of the bent
let above=S.f.z+dyw;let dampF=(1.-gsS(.0,2.5+3.*drift,above))*select(.0,1.,framed);
wet+=dampF*.6;
let grime=gsS(.08,1.,wet);c=mix(c,c*vec3f(.42,.4,.39),grime*(.88-.3*young));
c=mix(c,c*vec3f(.42,.4,.41),gsS(.08,.7,rust)*.8);
c=mix(c,vec3f(.1,.06,.042),gsS(.6,1.1,rust)*.35);
c*=1.-.28*stain;chk=saturate(chk);c*=1.-mix(.8,.82,nb)*chk;ao*=1.-mix(.4,.55,nb)*chk;sh*=1.-mix(.5,.65,nb)*chk;
ao*=1.-.4*con;sh*=1.-.4*con;c*=1.-.18*con;
// soot under the deck, heaviest near the centre line and on upper faces
let fall=exp(-max(depth,.0)/4.5)*(1.-gsS(1.5,5.,abs(lat)));
var so=saturate(max(A.w*.9,fall*.7*(.45+.55*max(enc,shelter)))*select(1.,.6,S.g.z>1.5)*(.6+.5*up)*(.7+.6*drift)*(1.-.7*young));if (isTie) {so*=.6;}
c=mix(c,vec3f(.032,.03,.029)*(.8+.4*grain+grey*.3-fig*.2),so*.75*(1.+(streak-.5)*.6));
let al=abs(lat);
if (cls==3) {let al2=gsN(S.y.w*.35)*.6+gsN(S.y.w*1.7)*.4;
let oil=(1.-gsS(.2,.65,al+(grain-.5)*.3+(al2-.5)*.4))*(.7+.5*al2);let seat=1.-gsS(.12,.35,abs(al-${RAIL_C.toFixed(3)}));
c=mix(c,vec3f(.11,.058,.034),seat*(.35+.45*up));
c=mix(c,vec3f(.018,.016,.015),saturate(oil*(.55+.5*up)));rough-=.3*saturate(oil)*up;c*=.85;}
else if (cls==4) {let sc=max(B.w,.4)*up*(1.-gsS(.3,1.,abs(ac)/hw));c=mix(c*.85,vec3f(.14,.125,.11),saturate(sc)*.5);}
else {let lie=gsS(.6,.95,N.y)*(.4+.6*saturate(fall*2.));c=mix(c,vec3f(.045,.041,.037),lie*(.25+.35*gsS(.35,.65,drift)));}
let moss=gsS(.55,.8,S.f.w*(1.-gsS(.5,5.,above))*(1.-.6*dose)+(drift-.5)*.8+up*.15)*old;
c=mix(c,mix(vec3f(.055,.062,.035),vec3f(.09,.092,.05),grain),moss*.55);
}
c*=1.-.15*shelter;
c*=lift;
if (!isTie) {c=mix(c,vec3f(dot(c,vec3f(.3,.6,.1))),wU.cage[3].y*.6);}
c=mix(c,mix(mix(vec3f(.022,.019,.018),vec3f(.05,.03,.022),nb*saturate((streak-.45)*1.)),mix(vec3f(.08,.068,.06),vec3f(.13,.11,.095),nb),nut)*(.8+.4*u5),iron);rough=mix(rough,.7,iron);
s.normal=normalize(N+ax*sl.x+tdir*sl.y);
// depth: the outer skin stands clear of a darker, browner interior and a dimmer far flank
var alb=max(c*gain,vec3f(.01));
alb*=mix(vec3f(1.),vec3f(.6,.55,.52),enc*(1.-.3*nb))*mix(1.,.6+.12*nb,back);
s.albedo=alb;s.roughness=clamp(rough,.3,1.);s.spec=.5*(1.-.8*iron*nb);
s.ao=max(ao*(1.-.35*enc)*(1.-.2*back),.05);g_sh=sh*(1.-.45*enc)*(1.-.4*back)*(1.-mix(.5,.75,nb)*iron);
// light thrown back from the sunlit gorge onto faces turned from the sun
let away=1.-gsS(-.1,.35,sunF);let side=1.-gsS(.5,.9,abs(N.y));
let fillK=(away*side*(.5+.5*abs(along))*(1.+1.*openEnd)+S.g.x*.7*(1.-away*.5))*(1.-.55*enc)*(1.-.5*back)+(shelter*.9+enc*away*.5)*nb*(1.-.4*back)*(1.-iron);
if (fillK>.01&&framed) {let fl=mix(vec3f(dot(frame.sunE.rgb,vec3f(.33))),frame.sunE.rgb,.5);
s.emissive=alb*WK_G0*wU.misc.w*fl*fillK*${FILL}*ao;}
g_far=false;return s;}
${CBSKIN}
// ---- masonry ----
fn gsStoneWx(c0:vec3f,p:vec3f,N:vec3f,a:f32,below:f32,hag:f32,hwat:f32,cav:f32,bid:f32,ft:f32,k:f32) -> vec4f {var c=c0;let vert=1.-gsS(.5,.8,abs(N.y));
let f2=vec2f(ft);let big=gsF(12,a,below,vec2f(16.,24.),f2).grbg;let sm=gsF(12,a+1.2,below,vec2f(4.,7.),f2).grbg;
let r1=gsRun(a,below,vec2f(14.,10.+10.*big.a),f2);let band=1.-gsS(.3,1.5+2.5*big.a,below+(sm.b-.5)*1.2+(bid-.5)*.5);
let wash=saturate(max(band*.85,max(r1.g*1.2,r1.r)*(.6+.7*sm.b)))*vert;c*=mix(1.,.65+.6*big.a,k);c=mix(c,c*vec3f(.36,.35,.33),wash*.85*k);
let fe=gsRun(a+11.3,below,vec2f(11.,8.),f2).g*gsS(.5,.7,big.a)*vert;c=mix(c,c*vec3f(1.1,.72,.55),saturate(fe*1.4)*.7);
let lime=gsS(.75,.95,sm.b*.6+big.a*.5+(bid-.5)*.3)*(1.-gsS(1.,6.,below))*vert*(1.-wash);c=mix(c,vec3f(.26,.255,.24),lime*.2);var sn=vec2f(.0);if (k>.9) {
sn=wkstain(p,big.a,sm.b);g_stn=mix(mix(vec3f(1.),vec3f(.4,.4,.34),sn.x*.9),vec3f(.8,.5,.32),sn.y*.7);c=mix(c,c*vec3f(.38,.38,.33),sn.x*.85);
c=mix(c,vec3f(.12,.07,.045)*(.6+.8*sm.b),sn.y*.6);}let tide=.8+1.8*big.a+(bid-.5)*.5+(sm.b-.5)*.6;
let damp=max(1.-gsS(tide*.5,tide,hag),1.-gsS(1.,3.5+2.*big.a,hwat+(sm.b-.5)));
let shade=1.-.5*gsS(.0,.6,dot(N,normalize(vec3f(frame.sunDir.x,.3,frame.sunDir.z))));c=wkwetC(c,damp*.5*k);
let moss=gsS(.55,.75,damp*(.45+.45*shade)+cav*.4+(sm.a-.5)*.7+wash*.15-.1);c=mix(c,mix(vec3f(.05,.058,.03),vec3f(.095,.098,.05),sm.b),moss*.75);
let wet=max(1.-gsS(.2,1.2,hwat+(sm.b-.5)),sn.x*.5)*k;return vec4f(wkwetC(c,wet*.6),wet);}
fn gsMasonry(v:wkV2F,N:vec3f,tone:f32) -> wkSurface {var s=wkdefaultSurface(N);let tb=wkuvm();
let hag=v.ext.y;let hwat=v.ext.z;let course=abs(v.ext.w);let cap=v.ext.w<.0;let seed=floor(v.ext2.x*997.);let ft=max(g_foot,1e-4);let flat_=abs(N.y)>.7;
let ch=max(course,.3)*select(1.,1.6,cap||flat_);let k=1./(14.*ch);var t=v.uv*k+fract(seed*.137)*7.;if (cap&&!flat_) {t=vec2f(v.uv.x*k*.6,v.uv.y*k*.5);}
let A=wkT(6,t,g_dux*k,g_duy*k);let B0=wkT(7,t,g_dux*k,g_duy*k);let rk=wkT(14,v.uv*.5+A.r*3.,g_dux*.5,g_duy*.5);
let B=vec4f(B0.r,.4+.5*A.a,B0.b*.5,gsS(.55,.8,B0.a));let vis=gsV(ch*1.2,ft);let far=gsS(.03,.2,ft/ch);let mort=saturate(B.r*(1.+.8*far))*mix(.5,1.,vis);
let open_=saturate(.72+(B.g-.72)*(.8+.4*far));let tn=saturate(.45+(A.r-.5)*(.6+.3*far)+(B0.g-.5)*1.+(rk.a-.5)*.7);
var c=mix(vec3f(.115,.112,.108),vec3f(.235,.222,.205),tn);c*=mix(.75,1.15,open_);c=mix(c,c*1.15+.005,B.b*.6);c*=1.-.35*B.a;
c=mix(c,vec3f(.07,.067,.062),mort*.6);var sl=wkslope(A)*(1.3+.5*far)+wkslope(rk)*.9;let Ld=frame.sunDir.xyz;let ln=dot(Ld,N);var sh=1.;
if (ln>.0&&vis>.0&&frame.camPos.w<1e8) {let ls=vec2f(dot(Ld,tb[0]),dot(Ld,tb[1]))/max(ln,.3)*.045;let lod=max(.0,log2(ft*k*1024.));var occ=.0;
for (var i=1;i<4;i++) {let r=f32(i*i)*.1;occ=max(occ,textureSampleLevel(wTex,wSmp,t+ls*r,6,lod).a-A.a-r);}sh=1.-.55*gsS(.0,.12,occ)*vis;}var below=v.uv.y;
if (flat_) {c=mix(c*.8,vec3f(.045,.042,.04),saturate(B.r+(1.-B.g))*.7);below=30.;sl*=.5;}else if (cap) {c*=.75;}
let bk=min(v.ext2.z,1.)*.85*(1.-gsS(wU.wake2.w*.45,wU.wake2.w*.8+1.,distance(v.wpos,frame.camPos.xyz)));
c=mix(c,vec3f(.06,.057,.053)*select(1.,.6,v.ext2.z>1.5),bk);let w=gsStoneWx(c,v.col.xyz,N,v.uv.x+seed,below,hag,hwat,saturate(mort+(.7-B.g)),tn,ft,1.);
s.albedo=w.rgb*tone*vec3f(1.,.97,.92);s.roughness=mix(.9,.5,w.a);s.spec=.7;s.ao=mix(.5,1.,open_)*v.ext2.y*(1.-.6*bk);
s.normal=normalize(N+(tb[0]*sl.x+tb[1]*sl.y)*(1.-bk));g_sh=mix(.85,sh*mix(.7,1.,open_),vis) ;return s;}
fn gsLaid(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {let ash=(P.m.x & 4194304u)!=0u;var s:wkSurface;if (ash) {s=waSurf(v,P,N);} else {s=wkstoneSurf(v,P,N);}
let sd=floor(f32(P.n.y >> 16u)/4.);let face=v.mat.z;let lp=v.ext.xyz;let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);let sg=sign(ay.y+1e-3);
let ft=max(g_foot,1e-4);let r1=gsH(sd);let r2=gsH(sd+1.);let r3=gsH(sd+2.);var q=vec2f(lp.x,P.x.w-lp.y*sg);var sz=vec2f(P.o.w,2.*P.x.w);var T=ax;var Bt=-ay*sg;
var dx=vec2f(g_dlx.x,-g_dlx.y*sg);var dy=vec2f(g_dly.x,-g_dly.y*sg);var G=az;
if (face>=4u) {q.x=lp.z+P.y.w;sz.x=2.*P.y.w;T=az;dx.x=g_dlx.z;dy.x=g_dly.z;G=ax*select(-1.,1.,face==5u);}
else if ((face & 1u)==0u) {q.y=lp.z+P.y.w;sz.y=2.*P.y.w;Bt=az;dx.y=g_dlx.z;dy.y=g_dly.z;G=ay*select(1.,-1.,face==2u);}else if (face==3u) {G=-az;}
q=clamp(q,vec2f(.0),sz);let coping=(P.m.x & 268435456u)!=0u;let vis=gsV(sz.y,ft);let n=wkT(11,q*1.1+r1*7.,dx*1.1,dy*1.1);
let e2=min(q,sz-q);let e=min(e2.x,e2.y);var c=s.albedo*(.82+.36*r3)*mix(vec3f(.95,1.,1.06),vec3f(1.1,.98,.88),r2);var sl=vec2f(.0);
let cs=vec2f(step(.5,fract(r1*7.)),step(.5,fract(r2*5.)));let cq=mix(q,sz-q,cs);let cr=sz.y*(.18+.3*fract(r3*9.));let cd=cq.x*(.6+.6*r2)+cq.y-cr+(n.a-.5)*.06;
let chip=(1.-gsS(-ft,ft+.005,cd))*step(r1,.5)*vis;let lip=(1.-gsS(.0,.03+ft,abs(cd)))*step(r1,.5)*vis;c=mix(c,c*1.4+vec3f(.015),chip*.8)*(1.-.4*lip);
sl+=(cs*2.-1.)*.8*chip;let tool=select(step(.8,r2)*.7,1.,coping);let ph=(q.x*.7+q.y)/.04;let st=(fract(ph)-.5)*gsV(.04,ft)*tool*(.4+n.g);
c*=1.+.35*st;sl+=vec2f(.6,.8)*st*.6;let jw=.015+.035*gsS(.45,.75,n.g+(r3-.5)*.4);let jn=gsL(e,jw,ft)*vis;c*=1.-.55*jn;s.ao*=1.-.4*jn;g_sh*=1.-.4*jn;
let rn=gsRun(q.x+r1*20.,q.y,vec2f(2.5,sz.y*1.3),vec2f(ft));c*=1.-.45*saturate(rn.r*1.3)*step(.35,r3)*(1.-abs(G.y));
let below=select(P.g.w-v.col.y,q.y,P.g.w<-900.||coping);let along=dot(v.col.xz,vec2f(-G.z,G.x));
let w=gsStoneWx(c,v.col.xyz,G,along,below,v.col.y-P.g.x,v.col.y-P.g.y,max(jn,v.ext2.y),r3,ft,select(.6,.3,coping));s.albedo=w.rgb;
s.normal=normalize(s.normal+T*sl.x+Bt*sl.y);return s;}
// ---- ironwork: blacked and scaled iron, rust breaking out at edges, bolt holes and the lower side ----
fn gsIron(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {var s=wkdefaultSurface(N);let A=unpack4x8unorm(P.m.y);let shape=v.mat.w & 15u;
let sd=f32(P.n.y >> 16u)/65535.;let lp=v.ext.xyz;let ft=max(g_foot,1e-4);let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);let boxy=shape==0u||shape==9u;
let face=v.mat.z;let odd=(face & 1u)==1u;let hw=select(P.y.w,P.x.w,odd);let ac=select(lp.z,lp.y,odd);let td=select(az,ay,odd);let side=boxy&&face<4u;
let q=select(vec2f(lp.x+lp.y,lp.z+lp.y*.5),vec2f(lp.x,ac),side);let n=wkT(13,q*1.3+sd*7.,vec2f(ft*1.3,.0),vec2f(.0,ft*1.3));
let g=gsF(12,dot(v.col.xz,vec2f(.8,.6))+sd*9.,-v.col.y,vec2f(1.7,3.3),vec2f(ft)).grbg;let e=select(1.,min(hw-abs(ac),min(lp.x,P.o.w-lp.x)),side);
let edge=(1.-gsS(.0,.025+ft,e+(n.b-.5)*.03))*gsV(hw*2.,ft);let low=select(.0,saturate(-td.y*ac/max(hw,.01)),side);
var bloom=(n.b-.5)*.8+(g.a-.5)*.6+(g.b-.5)*.5+edge*.4+low*.2+(fract(sd*7.7)-.5)*.3+(A.x-.6)*.3;var head=.0;var sl=vec2f(.0);
if (side&&face==0u&&P.o.w>.4&&hw>.05) {let nb=max(2.,round(P.o.w/.35));let pitch=(P.o.w-.24)/(nb-1.);let bi=clamp(round((lp.x-.12)/pitch),.0,nb-1.);
let d=vec2f(lp.x-.12-bi*pitch,ac-select(.0,(fract(bi*.5)*2.-.5)*hw*.8,hw>.12));let r=min(.04,hw*.45);head=gsL(max(abs(d.x),abs(d.y)),r,ft)*gsV(r*3.,ft);
sl=d/r*.6*head;bloom+=(1.-gsS(r,r*3.,length(d)))*.35;}let rust=gsS(.1,.45,bloom);let rc=mix(vec3f(.06,.036,.026),vec3f(.1,.052,.03),g.b)*(1.-.5*n.a);
var c=mix(vec3f(.02,.018,.017)*(.8+.4*n.g),rc,rust*.7);let nut=select(head,1.,!boxy&&face==1u&&shape!=12u&&shape!=1u);c=mix(c,c*1.4+vec3f(.004),nut*.6);
if (!boxy&&shape!=12u&&shape!=1u) {c=mix(c,rc*.7,.4*fract(sd*3.3));}let scr=gsL((fract((q.x*.3+q.y)/.09+n.b*.2)-.5)*.09,.002,ft)*gsS(.6,.8,g.a)*gsV(.09,ft);
c+=vec3f(.03)*scr;let ic=1.-gsS(45.,70.,distance(v.wpos,frame.camPos.xyz));s.albedo=c*mix(1.,.45,ic);g_sh=1.-.4*ic;s.roughness=mix(.8,.92,rust)-.12*nut;s.metallic=.0;s.spec=.3-.2*ic;s.ao=select(1.,.5+.5*saturate(P.g.y*1.3),(P.m.x & 2097152u)!=0u);
s.normal=normalize(N+ax*sl.x+td*sl.y+(ax*(n.b-.5)+az*(g.a-.5))*.3*rust*gsV(.05,ft));return s;}
`;
