//
//
//
import { MAT, SHAPE, CL, dot, sub, mad, mul, clamp, rng } from './kit.js';
import { RAIL_C } from './dims.js';

const LAP = new Set(['brace', 'sway', 'girt', 'sash']);
const RUN = new Set(['stringer', 'chord', 'tie', 'jack']);
const CLS = { decktie: 3, plank: 4, guard: 5, dap: 5, handrail: 6, railpost: 6, floor: 7 };
const NJ = 8;

const ext = (p, d) =>
  (Math.abs(dot(p.ax, d)) * p.L) / 2 + Math.abs(dot(p.ay, d)) * p.hy + Math.abs(dot(p.az, d)) * p.hz;
const rad = (p, d) => Math.abs(dot(p.ay, d)) * p.hy + Math.abs(dot(p.az, d)) * p.hz;

/*                                                                                                  */
export function skinGreat(W, K) {
  const mem = W.parts.filter(
    (p) => p.mat === MAT.WOOD && p.splash < 0 && (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE),
  );
  const cell = 4,
    grid = new Map(),
    key = (i, j, k) => (i + 2048) * 4194304 + (j + 1024) * 2048 + (k + 1024);
  const solid = (p) =>
    p.cl !== CL.FARONLY &&
    p.role !== 'decktie' &&
    p.role !== 'dap' &&
    p.role !== 'plank' &&
    p.role !== 'handrail' &&
    p.role !== 'railpost' &&
    p.role !== 'guard';
  const span = (p, fn) => {
    const e = [0, 1, 2].map((a) => (Math.abs(p.ax[a]) * p.L) / 2 + 0.6);
    for (let i = Math.floor((p.c[0] - e[0]) / cell); i <= Math.floor((p.c[0] + e[0]) / cell); i++)
      for (let j = Math.floor((p.c[1] - e[1]) / cell); j <= Math.floor((p.c[1] + e[1]) / cell); j++)
        for (let k = Math.floor((p.c[2] - e[2]) / cell); k <= Math.floor((p.c[2] + e[2]) / cell); k++) fn(key(i, j, k));
  };
  for (const p of W.parts) {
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
  let stamp = 0;
  const recs = [];
  const Q = rng(1907),
    held = W.R,
    more = K.D.hardware !== 0;
  W.R = Q;
  const iron = (p, o = {}) => ({
    keep: [0.09, 0.85],
    s: p.s,
    seed: Q(),
    flex: p.flex,
    shadow: false,
    age: p.age,
    ...o,
  });
  const pin = (p, c, n, r = 0.055) =>
    W.part(SHAPE.BOLT, MAT.IRON, c, n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], r, r, r, {
      cl: CL.TINY,
      ...iron(p),
    });
  const plate = (p, c, A, N, l, t, w, o) =>
    W.part(SHAPE.TIE, MAT.IRON, mad(c, A, -l / 2), A, N, l, t / 2, w / 2, {
      cl: CL.MID,
      small: 1,
      vis1: 1,
      cast: 1,
      still: 1,
      quiet: 1,
      ...iron(p, { keep: [0.12, 0.8], ...o }),
    });
  for (const p of mem) {
    const src = p.of || p,
      role = src.role;
    const cls = p.deckPitch
      ? 8
      : (CLS[role] ?? (p.flat || (LAP.has(role) && p.hy < p.hz * 0.7) ? 1 : RUN.has(role) ? 2 : 0));
    const J = [];
    let open = [1, 1];
    if (cls < 3 && p.L > 0.7) {
      stamp++;
      span(p, (k) => {
        for (const q of grid.get(k) || []) {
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
          let s = clamp((d - b * e) / den, -p.L / 2, p.L / 2),
            u = clamp(b * s - e, -q.L / 2, q.L / 2);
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
          if (Math.max(oy, ry) > 0.1 || Math.max(oz, rz) > 0.1) continue;
          const f = oy > oz ? (gy > 0 ? 0 : 2) : gz > 0 ? 1 : 3,
            back = (f + 2) & 3;
          const sn = Math.sqrt(den),
            hw = Math.min(1.2, ((rad(q, p.ax) + 0.02) / Math.max(sn, 0.5)) * 0.9);
          const nf = [p.ay, p.az, mul(p.ay, -1), mul(p.az, -1)][f];
          const qLap = q.flat || (LAP.has(q.role) && q.hy < q.hz * 0.7);
          const j = { x: s + p.L / 2, hw, bolt: 0, con: 1 << f, kind: 0, w: 1 };
          if (cls === 1 && (f & 1) === 0) {
            j.bolt = 1 << back;
            j.w = 2.5;
            if (qLap) j.con = 1 << f;
          } else if (nf[1] > 0.6) {
            j.con = 15 & ~(1 << back);
            j.kind = 1;
            j.w = 2;
          } //
          else if (nf[1] < -0.6) {
            j.con = 15 & ~(1 << back);
            j.kind = 3;
            j.w = 1.5;
          } else if (qLap) {
            j.w = 1.2;
          } else {
            j.con = 15 & ~(1 << back);
            j.w = 1.3;
          }
          if (cls === 2 && j.kind === 0 && !qLap) j.bolt = 15;
          J.push(j);
        }
      });
      if (src.bolts?.length && !p.of) for (const j of J) j.bolt = 0;
      if (cls === 2 && role !== 'jack' && !src.inner && !(src.bolts?.length > 1))
        for (let x = 0.7; x < p.L - 0.5; x += 1.6)
          J.push({
            x,
            hw: 0.12,
            bolt: role === 'stringer' ? 10 : 5,
            con: 0,
            kind: 0,
            off: ((x * 0.6) | 0) % 2 ? 0.4 : -0.4,
            w: 1.1,
          });
      if (
        more &&
        !p.of &&
        p.ply &&
        (role === 'strut' || role === 'strain') &&
        p.L > 3 &&
        p.s < K.T1 &&
        K.proj(p.c)[1] > 0
      )
        for (const u of p.L > 7 ? [0.2, 0.5, 0.8] : [0.3, 0.7]) {
          plate(p, mad(p.o, p.ax, p.L * u), p.ax, p.ay, 0.22, p.hy * 2 + 0.06, p.hz * 2 + 0.06);
          J.push({ x: p.L * u, hw: 0.11, bolt: 0, con: 15, kind: 2, w: 3 });
        }
      for (const b of src.bolts || []) {
        if (p.of) break;
        const f = Math.abs(b[3]) > Math.abs(b[4]) ? (b[3] > 0 ? 0 : 2) : b[4] > 0 ? 1 : 3;
        const near = J.find((j) => Math.abs(j.x - b[0]) < 0.5 && j.kind !== 2);
        if (near) {
          near.x = b[0];
          near.bolt |= 1 << f;
          near.kind = 4;
          near.w = 3;
          near.off = f & 1 ? b[1] / p.hy : b[2] / p.hz;
        } else if (!J.some((j) => j.kind === 2 && Math.abs(j.x - b[0]) < j.hw))
          J.push({ x: b[0], hw: 0.15, bolt: 1 << f, con: 0, kind: 4, off: f & 1 ? b[1] / p.hy : b[2] / p.hz, w: 2.8 });
      }
    }
    J.sort((a, b) => b.w - a.w);
    const keep = [];
    for (const j of J) {
      const m = keep.find((k) => Math.abs(k.x - j.x) < Math.max(0.25, k.hw));
      if (m) {
        m.bolt |= j.bolt;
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
    const [s0, l0, u0] = K.proj(p.o),
      R = K.R_(s0);
    if (more && !p.of && !p.inner && p.s < K.T1 && u0 > -32) {
      const N4 = [p.ay, p.az, mul(p.ay, -1), mul(p.az, -1)];
      for (const j of keep)
        for (let f = 0; f < 4; f++) {
          if (!((j.bolt >> f) & 1)) continue;
          const n = N4[f],
            t = f & 1 ? p.ay : p.az,
            hw = f & 1 ? p.hy : p.hz,
            c = mad(mad(p.o, p.ax, j.x), n, f & 1 ? p.hz : p.hy);
          if (dot(n, R) < -0.3 || K.proj(c)[1] < -0.5) {
            if (cls === 2 && j.kind === 0) j.bolt &= ~(1 << f);
            continue;
          }
          if (j.kind === 4) {
            if (cls === 1)
              pin(
                p,
                mad(
                  mad(c, p.ax, j.x < p.L / 2 ? 0.2 : -0.2),
                  t,
                  (j.off || 0) * hw + (hw > 0.15 ? (j.off > 0 ? -0.1 : 0.1) : 0),
                ),
                n,
              );
            continue;
          }
          if (hw > 0.15 && cls === 1) for (const k of [-1, 1]) pin(p, mad(mad(c, p.ax, k * 0.1), t, k * hw * 0.38), n);
          else pin(p, mad(c, t, (j.off || 0) * hw), n, 0.06);
          j.kind = 5;
          j.bolt = 1 << f;
          break;
        }
      if (role === 'decktie' && p.s < K.T0 + 8)
        for (const k of [-1, 1])
          plate(p, mad(mad(p.o, p.ax, k * RAIL_C - l0), p.ay, p.hy + 0.006), p.ax, p.ay, 0.3, 0.016, 0.19, {
            cl: CL.TINY,
            cast: 0,
          });
      if (role === 'guard' && l0 > 0 && p.s < K.T0 + 8)
        for (let x = 0.4; x < p.L - 0.2; x += 1.07) pin(p, mad(mad(p.o, p.ax, x), p.ay, p.hy), p.ay, 0.045);
      if (role === 'batter' && p.cl === CL.NEAR && !p.inner && p.L > 3 && dot(p.ay, R) > 0.8) {
        const k = dot(p.az, K.H_(s0)) > 0 ? 1 : -1,
          n = mul(p.az, k);
        plate(p, mad(mad(p.o, p.ax, p.L - 0.6), n, p.hz + 0.02), p.ax, n, 1.1, 0.05, 0.2);
        if (keep.length < NJ) {
          keep.push({ x: p.L - 0.6, hw: 0.55, bolt: 0, con: 1 << (k > 0 ? 1 : 3), kind: 2 });
          keep.sort((a, b) => a.x - b.x);
        }
      }
    }
    const ply = p.ply || [1, 1];
    p.skin = recs.length;
    recs.push({
      p,
      f: [
        cls,
        ply[0],
        ply[1],
        clamp((src.years ?? 15) / 20),
        -u0,
        l0,
        dot(p.ax, R),
        src.sky ?? 0.6,
        open[0],
        open[1],
        keep.length,
        s0,
        dot(p.ay, R),
        dot(p.az, R),
        dot(p.ax, K.H_(s0)),
        src.inside || 0,
        p.gap || 0.05,
        src.foot || 0,
        src.decay || 0.5,
        0,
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
  W.R = held;
  for (const p of W.parts) delete p.st;
  for (const p of W.parts) {
    if (p.mat === MAT.STONE && p.gstone) p.gflag = p.coping ? 3 : 1;
    else if (p.mat === MAT.IRON && !p.lineside && p.shape !== SHAPE.BUCKET) p.gflag = 1;
  }
  W.skin = {
    n: recs.length,
    split: K.D.split ?? 1,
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
fn gsWood(v:wkV2F,P:wkPart,N:vec3f) -> wkSurface {var s=wkdefaultSurface(N);let S=wParts[u32(P.g.y)-2u];let cls=i32(S.o.x);let yrs=S.o.w;
let L=P.o.w;let h=vec2f(P.x.w,P.y.w);let ax=P.x.xyz;let ay=P.y.xyz;let az=cross(ax,ay);
let A=unpack4x8unorm(P.m.y);let B=unpack4x8unorm(P.m.z);let K=unpack4x8unorm(P.n.w);let sd=f32(P.n.y >> 16u)/65535.;let sid=floor(sd*60000.);
let face=v.mat.z;let lp=v.ext.xyz;let F=f32(face);let foot=g_foot;let isEnd=face>=4u;let odd=(face & 1u)==1u;
let across=select(lp.z,lp.y,odd);let hw0=select(h.y,h.x,odd);let tdir=select(az,ay,odd);
let qx=select(g_dlx.xz,g_dlx.xy,odd);let qy=select(g_dly.xz,g_dly.xy,odd);let fx=max(abs(qx.x)+abs(qy.x),foot*.5);let fy=max(abs(qx.y)+abs(qy.y),foot*.5);
let depth=S.x.x-ax.y*lp.x-ay.y*lp.y-az.y*lp.z;let lat=S.x.y+S.x.z*lp.x+S.c.x*lp.y+S.c.y*lp.z;
let cg=select(f32((u32(-P.g.w) >> (min(face,3u)*5u)) & 31u)/31.,.3,isEnd);let gain=wU.cage[3].z;g_far=!WK_REF&&foot>.08;if (cls==8) {
let pitch=K.z;let gq=fx/pitch;let ph=fract(lp.x/pitch+.2);let gap=mix(gsS(.55,.62,ph),.4,gsS(.15,.5,gq));
let tn=mix(.7+.6*gsH(floor(lp.x/pitch+.2)+sid),1.,gsS(.2,.5,gq));let oil=(1.-gsS(.2,.7,abs(lat)))*(.5+.5*gsN((S.y.w+lp.x)*.3));
s.albedo=mix(vec3f(.095,.087,.08)*tn*(1.-.5*oil),vec3f(.015),gap);s.roughness=.9;s.spec=.5;return s;}var W4=vec4f(v.ext2.x,A.z*.12,.0,1.);if (P.n.x!=0u) {
let au=f32(P.n.x & 0xffffu);let av=f32(P.n.x >> 16u);let nn=f32(P.n.y & 0xffffu);
W4=textureSampleLevel(wAtlas,sLin,vec2f(au+clamp(lp.x/L*nn,.5,nn-.5),av+(select(F,.0,isEnd)+clamp(across/hw0*.5+.5,.125,.875))*4.)/wU.misc.yz,.0);
if (isEnd) {W4=vec4f(.6*S.x.w,W4.y,.0,.9);}}g_w4=W4;let np=select(S.o.z,S.o.y,odd);let pw=2.*hw0/np;let pv=select(.0,gsV(pw,fy),np>1.);
let pu=clamp((across+hw0)/pw,.0,np-.001);let pi=floor(pu);let pc=(pu-pi-.5)*pw;let split=pv>.3;let hw=select(hw0,pw*.5,split);let ac=select(across,pc,split);
let lng=L>11.5;let seg=select(L,L/ceil(L/9.),lng);let sx=lp.x+select(.0,(pi+.3)*seg*.37,lng);let si=floor(sx/seg);let multi=np>1.||lng;
let id=sid+select(.0,pi*17.,split)+select(.0,si*31.,lng);let fid=id+F*101.;
let u1=gsH(id+1.);let u2=gsH(id+2.);let u3=gsH(id+3.);let u4=gsH(fid+4.);let u5=gsH(fid+5.);let e0=select(lp.x,sx-si*seg,lng);let e1=seg-e0;let eD=min(e0,e1);
let opened=select(select(S.y.x,.0,lng&&lp.x>e0+.01),select(S.y.y,.0,lng&&L-lp.x>e1+.01),e1<e0);let isTie=cls==3||cls==7;let young=select(K.w,.0,isTie);
let old=gsS(.05,.7,yrs)*(1.-.7*young);let heavy=gsS(.08,.18,hw);let lay=select(i32(u4*2.99),2,u4<.6)*2;let flip=select(1.,-1.,u5>.5);let wk=vec2f(flip*.22,.7);
let wuv=vec2f(lp.x,ac)*wk+vec2f(u1*3.+F*.37,.5+(u2-.5)*.5);
let ta=wkTW(lay,wuv,qx*wk,qy*wk);var tb=vec4f(.0,.5,.5,ta.g);if (!g_far) {tb=wkTW(lay+1,wuv,qx*wk,qy*wk);}let wa=vec4f(tb.a,ta.b,tb.r,ta.a);
let wb=vec4f(wkslope(tb)*vec2f(flip,1.)*1.5,ta.g,.0);let boost=1.6+.8*gsS(.006,.04,fy)*(1.-gsS(.07,.16,fy));let mid=gsS(.012,.035,fy);
var gA=wa.r+(ta.r-.3)*.3;var gB=wb.b;var gC=wa.g;if (mid>.0) {let ck=vec2f(wk.x*1.2,.28);let cuv=vec2f(lp.x,ac)*ck+vec2f(u3*5.,u1);
let ca=wkTW((lay+2) % 6,cuv,qx*ck,qy*ck);gA=mix(gA,ca.g*.6+ca.a*.4,mid*.7+.3*gsS(.05,.08,foot));gB=mix(gB,ca.g,mid*.7);gC=max(gC,ca.b*mid);}
let grain=saturate(.5+(gA-.5)*boost);let bl=saturate(.5+(gB-.5)*boost);let broad=gsN(lp.x*.35+id*.37)*.55+mix(.5,gsN(lp.x*1.3+fid*.11),gsV(.8,fx))*.45;
let g2=vec2f(-ax.y,-tdir.y);let gl=length(g2);let gd=g2/max(gl,1e-3);let vert=gsS(.3,.7,gl);let gp=vec2f(-gd.y,gd.x);let q=vec2f(lp.x,across);
let fl=vec2f(dot(q,gp),dot(q,gd));let fk=vec2f(.25,.2);
let flow=wkTW(12,fl*fk+vec2f(u1,u2)*5.,vec2f(dot(qx,gp),dot(qx,gd))*fk,vec2f(dot(qy,gp),dot(qy,gd))*fk).grbg;let riv=saturate(.5+(flow.b-.5)*1.3);
// ---- colour of the stick: sun and rain silver the weather faces, sheltered faces keep their brown ----
let dose=W4.x;let shelter=gsS(-.2,-.8,N.y);let upE=select(.0,-ac/max(hw,.01)*gd.y,!isEnd);
var amt=P.g.z+.08+clamp((dose-.6)*.45,-.22,.15)+(bl-.5)*.5+(broad-.5)*.25-max(shelter*.3,cg*.1)+upE*.1*vert;if (multi) {amt+=(u3-.5)*.12;}
let silver=(.2+.6*gsS(.25,.85,amt))*(1.-.7*young);var core=mix(vec3f(.09,.06,.044),vec3f(.076,.06,.05),u3*u3)*(.9+.18*u1);
core=mix(core,vec3f(.12,.092,.07)*(.95+.1*u2),young);let tone=mix(vec3f(.128,.13,.132),vec3f(.138,.133,.126),fract(u3*7.1))*(.9+.22*u2);
var lift=mix(select(1.,B.z*4.,B.z>.0),1.5+.2*u1,young);if (multi) {lift*=mix(1.,.88+.24*fract(u2*3.3),select(pv,1.,lng));}var c=mix(core,tone,silver*.95)*1.08;
if (isTie) {let fade=gsS(.05,.95,A.x)*(.5+.5*dose);
let cc=mix(vec3f(.04,.032,.027),mix(vec3f(.095,.083,.073),vec3f(.13,.127,.124),fract(u3*3.7))*(.7+.6*u2),fade);
c=mix(mix(vec3f(.1,.08,.064),vec3f(.15,.145,.137),gsS(.3,.8,A.x*(.4+.6*dose)+(u3-.5)*.5+(bl-.5)*.5))*(.8+.4*u1),cc,A.y);lift=1.;
} else if (A.y>.0) {c=mix(c,vec3f(.08,.07,.062)*(.75+.5*u2),A.y);}var ao=1.;var sh=1.;var sl=vec2f(.0);var rough=mix(.86,.95,silver);
let expo=saturate(.35+dose)*(1.-.6*cg);if (isEnd) {let d=lp.yz-(vec2f(u1,u2)-.5)*h*1.2;let ang=atan2(d.y,d.x)*.8+u3*10.;let rr=length(d);
let vis=gsV(min(h.x,h.y)*.8,foot);let nz=wkTW(12,(lp.yz+sd)*1.3,g_dlx.yz*1.3,g_dly.yz*1.3);let ah=gsH(floor(ang)+sid);
let sp=gsL((fract(ang)-.3-.4*fract(ah*7.))*rr*1.25+(nz.b-.5)*.012,(.001+.012*rr)*(.5+old),foot)*step(.7,ah)*gsS(.0,.05+.1*fract(ah*3.),rr)*vis;
let ring=mix(.5,fract(rr/.012+nz.g*3.),gsV(.012,foot));c=mix(c,tone*1.1,.3*old*(1.-cg))*(.7+.6*nz.g)*(.9+.2*ring)*mix(.8,1.1,u4*(1.-cg))*(1.-.7*sp);
if (isTie) {c=mix(vec3f(.09,.075,.062),vec3f(.16,.15,.14),u4)*(.6+.7*u1)*(.7+.6*nz.g)*(1.-.8*sp);}c*=mix(.55,1.,W4.w)*lift*(1.-.4*A.w);} else {
let gk=(.55+.45*old)*(.7+.4*expo);c*=mix(1.,.58+.88*grain,gk*(1.-.35*gsS(.06,.16,fy)));let nearF=gsV(.03,fy);if (nearF>.0) {let fk2=vec2f(.5,3.);
let fb2=wkTW(4,q*fk2+u2*3.,qx*fk2,qy*fk2);c*=mix(1.,(.72+.56*fb2.a)*(1.-.6*fb2.b*old),nearF*gk);sl.y+=(fb2.a-.5)*.8*nearF;}
let patchy=gsS(.3,.7,broad*.6+bl*.4+(grain-.5)*.3);c*=mix(1.,mix(.8,1.24,patchy),1.-.5*gsS(.06,.16,fy));sl+=wb.rg*(.6+.8*silver)*gk;
c=mix(c*(1.-.6*min(wa.b,.3)),core*.5,gsS(.3,.8,wa.b)*.7);var chk=saturate(gC*(1.+2.5*gsS(.005,.04,fy)))*(.3+.7*old)*gsV(hw*2.,fy);var stain=.0;
let cv=gsV(min(hw*1.5,.3),fy);if (cv>.0) {let far=gsS(.008,.04,fy);for (var l=0;l<select(2,1,fy>.05);l++) {let lf=f32(l);let cl=1.4+2.2*fract(u4+lf*.37);
let cx=(lp.x+u5*5.+lf*1.3)/cl;let cj=floor(cx);let ch=gsH(cj+fid*.71+lf*7.);let len=.35+.6*fract(ch*5.3);let t=(cx-cj)/len;
if (t<1.&&ch<(.5+.4*heavy-lf*.25)*(.3+.7*old)) {let prof=pow(sin(t*3.14159),.6)*(.5+.8*gsN(lp.x*6.+cj))*(1.-lf*gsS(.03,.05,fy));
let jx=lp.x*1.5+cj;let jog=mix(gsH(floor(jx)),gsH(floor(jx)+1.),gsS(.8,1.,fract(jx)))-.5;
let y0=(select(-.15,.45,l==1)*sign(u5-.5)+(fract(ch*11.3)-.5)*.5)*hw+jog*.008;let w=(.0025+.005*heavy)*prof*(.6+.8*fract(ch*3.7));
let d=ac-y0;let ww=max(w,fy*.55);chk=max(chk,gsL(d,ww,fy)*min(1.,w/ww*4.)*saturate(prof*3.));let stn=(1.-gsS(w,w+.008+.05*far+.01*heavy,abs(d)))*saturate(prof);
stain=max(stain,stn);sl.y+=sign(d)*.4*stn*cv;}}let ek=fid+select(21.,31.,e1<e0);let el=(.25+1.*gsH(ek))*(.4+old);let et=saturate(1.-eD/el)*step(.35,gsH(ek+1.));
let ew=(.003+.006*heavy)*et;let ed=ac-(gsH(ek+2.)-.5)*hw-(gsN(eD*2.+ek)-.5)*.008;chk=max(chk,gsL(ed,max(ew,fy*.5),fy)*saturate(et*2.5)*mix(1.,.7,far));
stain=max(stain,(1.-gsS(ew,ew+.02+.04*far,abs(ed)))*et);chk*=cv;stain*=cv;}let edge=hw-abs(ac);
let aw=.006+(.04+.03*mid)*gsS(.45,.8,gsN(lp.x*2.+fid+sign(ac)*50.))*(.5+B.x)+(wa.r-.5)*.02;let ev=gsV(hw*1.2,fy);let arr=gsL(edge,max(aw,.0),fy)*ev;
c=mix(c,max(c*1.4,mix(core*1.4,tone*1.2,silver)),arr*.5*(.5+B.x));sl.y+=sign(ac)*.6*(1.-gsS(.0,max(.04,fy),edge))*ev;
// ---- water ----
var wet=W4.y*(.5+1.*riv);var rust=W4.z*W4.z*(.3+1.2*riv*riv)*.7;var iron=.0;var con=.0;var nut=.0;
let wick=(1.-gsS(.0,.2+(.9+.6*mid)*(1.-grain*.7)*(.5+old),eD))*mix(1.,.45,opened);wet+=wick*.9;let nearW=1.-gsS(.06,.08,foot);
let stand=gsS(.5,.9,abs(ax.y))*nearW;if (stand>.0) {let fromTop=select(e0,e1,ax.y>.0);let rn=gsRun(fl.x+u1*9.,fromTop,vec2f(3.,2.+3.*u2),vec2f(fy,fx));
wet+=(rn.g*1.1+rn.r*.4)*stand*(.6+.6*old);let fromBot=select(e1,e0,ax.y>.0);wet+=(1.-gsS(.05,.3+.9*(1.-grain)+.6*S.f.y,fromBot))*stand*(.45+.6*S.f.y);}
let hang=gsS(.35,.7,abs(gd.y));if (hang*nearW>.0) {let dt=(hw0+across*sign(gd.y))/max(abs(gd.y),.3);
let rn=gsRun(fl.x+u2*9.+F,dt,vec2f(7.,.5+.5*u3+select(.0,.4,cls==2)),vec2f(fx,fy));
wet+=rn.r*hang*nearW*(.4+.4*old)*(1.+mid)*select(.8,1.3,cls==2)*gsS(.3,.7,flow.a+broad*.3);wet+=gsS(.2,1.,-upE+(grain-.5)*.8)*hang*nearW*.35*old*(.5+broad);}
let bv=gsV(.2,foot);let jv=gsV(.24,foot);if (S.y.z>.0&&jv>.0) {let fb=2228224u << face;let xm=lp.x*100.+gd.x*40.;var ja=0u;var jb=0u;var ha=false;var hb=false;
for (var i=0;i<8;i++) {var J4=S.m;if (i>=4) {J4=S.n;} let jw=J4[i & 3];if (jw==0u) {break;}if ((jw & fb)==0u) {continue;}
if (f32(jw & 4095u)<xm) {ja=jw;ha=true;} else {jb=jw;hb=true;break;}}for (var i=0;i<2;i++) {if (!select(ha,hb,i==1)) {continue;}let jw=select(ja,jb,i==1);
let jx=f32(jw & 4095u)*.01;let jh=f32((jw >> 12u) & 31u)*.04;let dxj=lp.x-jx;let ad=abs(dxj);if (ad>jh+2.4) {continue;}
let kind=(jw >> 25u) & 7u;let jhsh=fract(jx*7.31+sd*13.7);let below=dxj*gd.x;if (((jw >> (21u+face)) & 1u)!=0u) {let inside=1.-gsS(jh,jh+.1+.3*(1.-grain),ad);
let runL=.6+1.2*riv*riv*(.6+.4*jhsh);let run=(1.-gsS(runL*.3,runL,below-jh))*step(.0,below)*gsS(.2,.6,abs(gd.x))*gsS(.2,.6,riv+.2);if (kind==2u) {
rust=max(rust,max(max(inside*.6,run)*(.6+.6*jhsh),hang*(1.-gsS(jh*.7,jh+.1,ad))*gsS(.35,.75,riv)*.9));} else {con=max(con,inside);
wet=max(wet,max(inside*.8,run));if (kind==1u) {wet=max(wet,(1.-gsS(jh,jh+.35,ad))*gsS(.25,.7,riv+.25*upE)*1.1);}}}if (((jw >> (17u+face)) & 1u)!=0u) {
let off=(f32(jw >> 28u)-8.)/7.5*hw0;let two=kind==0u&&hw0>.15&&cls==1;let o2=select(vec2f(.0,off),vec2f(.1,hw0*.38),two);var r=vec2f(dxj,across)-o2;
if (two) {let r2=vec2f(dxj,across)+o2;if (abs(dot(r2,gp))+.3*length(r2)<abs(dot(r,gp))+.3*length(r)) {r=r2;}}let br=select(.055,.07,hw0>.2);let dist=length(r);
if (kind<4u&&dist<br*1.5+foot) {let im=gsL(dist,br*(1.+.3*mid),foot)*bv;iron=max(iron,im);nut=max(nut,gsL(max(abs(r.x),abs(r.y)),br*.4,foot)*bv);sl=mix(sl,r/br*.7,im);}
let dn=dot(r,gd);let sd2=dot(r,gp)-dn*gd.x*.25;let len2=(.6+1.2*jhsh)*(.6+.5*old);let wid=br*(.8+.6*mid+.5*saturate(dn/len2));
let rr2=(1.-gsS(.0,wid*1.2+foot*.5,abs(sd2)+(riv-.5)*.1))*gsS(-br,.0,dn)*(1.-gsS(.0,len2*(.4+.8*riv),dn))*vert;
let halo=(1.-gsS(br,br*(1.6+1.2*grain)+foot*.3,length(r*vec2f(.55,1.1))))*.7;rust=max(rust,max(rr2*(1.+.6*riv),halo)*(.7+.5*old)*jv);}}con*=jv;}if (np>1.) {
let sdj=select(pc-pw*.5,pc+pw*.5,pc<.0);let inner=select((pi<np-1.),(pi>.0),(pc<.0));let seam=select(.0,gsL(sdj,S.f.x*.5,fy),inner);
chk=max(chk,mix(S.f.x/pw*.6,min(.8,seam*1.1),pv));}if (lng&&lp.x>.05&&lp.x<L-.05) {chk=max(chk,min(1.,gsL(select(e0,-e1,e1<e0),.025,fx)*1.5)*gsV(.4,fx));}
let grime=gsS(.12,.9,wet+(.5-grain)*.3);c=mix(c,c*vec3f(.42,.4,.38),grime*(.8-.3*young));c=mix(c,c*vec3f(.4,.38,.4),gsS(.08,.6,rust)*.8);
c=mix(c,vec3f(.1,.06,.04)*(.7+.6*grain),gsS(.6,1.2,rust)*.4);c*=1.-mix(.3,.38,mid)*stain;chk=saturate(chk);c*=1.-.85*chk;ao*=1.-.6*chk;sh*=1.-.7*chk;
ao*=1.-.35*con;sh*=1.-.25*con;let rot=gsS(.5,.9,B.y*(.5+wet)+(.5-grain)*.6)*(1.-young);c=mix(c,vec3f(.06,.042,.03)*(.6+.8*grain),rot*.6);let up=gsS(-.2,.9,N.y);
let fall=exp(-max(depth,.0)/5.)*(1.-gsS(2.,6.,abs(lat)));
var so=saturate(max(A.w,fall*.55*(.4+.6*max(cg,shelter)))*(.6+.55*up)*(.55+.9*(1.-grain)+(riv-.5)*.7)*(1.-.75*young));if (isTie) {so*=.6;}
c=mix(c,vec3f(.032,.03,.029)*(.7+.6*grain),so*.78);let al=abs(lat);if (cls==3) {let along=gsN(S.y.w*.35)*.6+gsN(S.y.w*1.7)*.4;
let oil=(1.-gsS(.2,.65,al+(grain-.5)*.4+(along-.5)*.4))*(.7+.5*along);let seat=1.-gsS(.12,.35,abs(al-${RAIL_C.toFixed(3)})+(grain-.5)*.15);
let walk=gsS(.9,1.05,al)*(1.-gsS(1.2,1.3,al))*up;c=mix(c,vec3f(.17,.155,.14)*(.7+.6*grain),walk*(.4+.5*u2)*(1.-.5*abs(ac)/hw));
c=mix(c,vec3f(.11,.058,.034)*(.7+.6*grain),seat*(.35+.45*up));
c=mix(c,vec3f(.018,.016,.015)*(.7+.6*grain),saturate(oil*(.55+.5*up)));rough-=.35*saturate(oil)*up;
let cin=gsS(.45,.7,flow.a*.5+(1.-grain)*.5+(u3-.5)*.4)*up*(1.-gsS(.8,1.6,al));c=mix(c,vec3f(.03),cin*.65);let gx=lp.x/.45;let gh=gsH(floor(gx)+sid);
let gq=vec2f((fract(gx)-.5)*.45,ac-(fract(gh*7.)-.5)*hw);
let gouge=gsL(length(vec2f(gq.x*.3,(gq.y-gq.x*(fract(gh*3.)-.5)*.6)*2.2))+(grain-.5)*.03,.03,foot)*step(.55,gh)*up*gsV(.1,foot);
c=mix(c,select(vec3f(.18,.13,.09),vec3f(.015),gh>.85),gouge*.6);c*=.85;} else if (cls==4) {
let sc=max(B.w,.4)*up*(1.-gsS(.3,1.,abs(ac)/hw+(grain-.5)*.8))*(.5+.6*gsN(lp.x*1.5+sid));
c=mix(c*.85,vec3f(.14,.125,.11)*(.8+.4*grain),saturate(sc)*.6);rough-=.15*sc;c=mix(c,vec3f(.04,.037,.034),up*gsS(.6,1.,abs(ac)/hw+(flow.a-.5))*.5);} else {
let lie=gsS(.6,.95,N.y)*(.5+.5*saturate(A.w*3.));let bedc=lie*gsS(.3,.7,(1.-grain)*.5+broad*.5+.12-abs(ac)/hw*.15);
c=mix(c,vec3f(.04,.036,.032)*(.6+.8*grain),clamp(bedc+.25*lie,.0,.8));if (cls==5) {c=mix(c*.85,vec3f(.14,.13,.12),up*gsS(.4,.8,broad)*.3);}}
let hag=v.col.y-P.g.x;let moss=gsS(.5,.75,A.z*(1.-gsS(.3,3.,hag))*(1.-.6*dose)+(.5-grain)*.6+up*.15+wet*.1-.1)*old*(1.-gsS(2.,6.,hag));
c=mix(c,mix(vec3f(.055,.065,.03),vec3f(.1,.1,.045),grain),moss*.75);c*=1.-.15*shelter;c*=mix(.55,1.,W4.w)*lift;
c=mix(c,mix(vec3f(.06,.032,.02),vec3f(.11,.075,.055),nut)*(.7+.6*u5),iron);rough=mix(rough,.6,iron);}
if (!isTie) {c*=vec3f(1.07,1.,.92);c=mix(c,vec3f(dot(c,vec3f(.3,.6,.1))),wU.cage[3].y*.6);}s.normal=normalize(N+ax*sl.x+tdir*sl.y);
s.albedo=max(c*gain,vec3f(.012))*mix(vec3f(1.),vec3f(.72,.68,.65),cg);s.roughness=clamp(rough,.3,1.);s.spec=.5;
s.ao=max(ao*mix(.2,1.,W4.w)*mix(.55,1.,S.x.w)*(1.-.35*cg),.02);g_sh=mix(.6,1.,W4.w)*sh*(1.-.33*cg);g_far=false;return s;}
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
c+=vec3f(.03)*scr;s.albedo=c;s.roughness=mix(.8,.92,rust)-.12*nut;s.metallic=.0;s.spec=.3;s.ao=select(1.,.5+.5*saturate(P.g.y*1.3),(P.m.x & 2097152u)!=0u);
s.normal=normalize(N+ax*sl.x+td*sl.y+(ax*(n.b-.5)+az*(g.a-.5))*.3*rust*gsV(.05,ft));return s;}
`;
