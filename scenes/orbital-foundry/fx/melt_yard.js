//
//
import { yardShots, yardMesh, sub, add, mul, len, norm, cross, fl } from './melt_yard_lib.js';

const LOOK = {
  gain: 1.3,
  river: 0.88,
  bite: 0.85,
  cut: 0.45,
  base: 0.5,
  vein: 0.75,
  k0: 0.25,
  drift: 8,
  rush: 16,
  r: 3.1,
  crown: 0.7,
  P: 17,
  S: 30,
  mill: 1.0,
  bar: 0.36,
  lcut: 0.5,
  lseg: 0.75,
  lg: 2.5,
  react: 0.1,
  mv: 1,
};
const ss = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const mix = (a, b, t) => a + (b - a) * t;

//
function builder() {
  const V = [],
    I = [];
  function loft(rows, n, sec) {
    const base = V.length / 16;
    for (let r = 0; r <= rows; r++) {
      const q = sec(r / rows),
        e = 2 / (q.sq || 2),
        w = (v) => Math.sign(v) * Math.abs(v) ** e;
      for (let j = 0; j <= n; j++) {
        const th = (j / n) * Math.PI * 2 - Math.PI / 2,
          c = Math.cos(th),
          d = Math.sin(th);
        const off = add(mul(q.side, w(c) * q.hw), mul(q.up, w(d) * q.hh));
        const nn = norm(add(mul(q.side, c / q.hw), mul(q.up, d / q.hh)));
        V.push(...add(q.c, off), q.m, ...nn, q.hw, c, d, q.heat, q.sp + 10 * (+q.solid || 0), ...q.ax, 0);
      }
    }
    for (let r = 0; r < rows; r++)
      for (let j = 0; j < n; j++) {
        const a = base + r * (n + 1) + j,
          b = a + n + 1;
        I.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
  return { V, I, loft };
}

export function prepareYardMelt(ctx, shots, sets, C) {
  const R = yardShots(ctx, shots, sets, C, (q) => !/:gap$/.test(q.id));
  if (!R) return null;
  const K = { ...LOOK, ...R.O };
  //
  const main = R.runs;
  R.create = async (device) => {
    const { V, I, loft } = builder();
    for (const s of R.streams) {
      const L = len(sub(s.b, s.a)),
        d = norm(sub(s.b, s.a)),
        side = norm(cross(d, [0, 1, 0])),
        up = cross(side, d);
      loft(Math.ceil(L), 16, (u) => {
        const x = u * L,
          k = K.r * (s.radius / 2.6);
        const pinch = 1 - 0.15 * Math.exp(-(((x - (L / 2 + 1.5)) / 4) ** 2));
        const w = 1 + 0.07 * Math.sin(x * 0.23 + 1) + 0.04 * Math.sin(x * 0.57);
        const tp = mix(0.8, 1, ss(0, 6, x)) * (1 - 0.15 * u);
        return {
          ax: d,
          c: add(s.a, mul(d, x - 2 + u * 3)),
          side,
          up,
          hw: k * 1.15 * w * pinch * tp,
          hh: k * w * pinch * tp,
          m: x + 300,
          heat: mix(1, 0.8, u),
          sp: 1,
        };
      });
    }
    const { up, across: side } = R.F,
      nFree = I.length;
    for (const r of main) {
      const liquid = r.kind === 'melt',
        bar = !liquid && r.id !== 'mill';
      const clear = (x, f, dflt, w) => {
        let v = dflt;
        for (const g of r.rolls || []) {
          const t = f(g);
          if (t != null && t < v) v = Math.min(v, mix(t, dflt, ss(1.5, 1.5 + w, Math.abs(x - g.s))));
        }
        return v;
      };
      loft(Math.ceil((r.s1 - r.s0) / (bar ? 4 : 1)), 12, (u) => {
        const x = mix(r.s0, r.s1, u);
        const hw = clear(x, (g) => g.half - 0.05, Math.min(r.gap - 0.1, r.w / 2 + r.wander * 0.6), 2);
        const top = clear(
          x,
          (g) => (g.top == null ? null : g.top - 0.08),
          r.y + (liquid ? K.crown : bar ? 0 : 0.25),
          3,
        );
        const bot = r.floor + 0.05;
        return {
          ax: [1, 0, 0],
          c: R.at(x, (top + bot) / 2, r.z0),
          side,
          up,
          hw,
          hh: (top - bot) / 2,
          sq: liquid ? 2.4 : 4,
          m: x + (bar ? r.z0 * 9 : 0),
          heat: bar
            ? K.bar * Math.min(1, r.heat[0] / 0.3) * (0.55 + 0.45 * Math.sin(Math.PI * u))
            : mix(1.1, 0.6, ss(0, 130, x)),
          solid: bar ? 2 : !liquid,
          sp: 1.3,
        };
      });
    }
    //
    const code = R.GLSL + CODE(K);
    const M = await yardMesh(device, ctx, V, I, code, 4, 4);
    return {
      geometry(f, i) {
        const c = R.clock(i, f.t),
          cp = R.clock(i, f.tPrev ?? f.t);
        M.data.set([c, Math.max(0, Math.min(0.1, c - cp)), K.gain, 0]);
        M.draw(f, I.length, R.has[i] ? 0 : nFree);
      },
      dispose: M.dispose,
    };
  };
  return R;
}

const CODE = (K) => /* wgsl */ `
const DRIFT=${fl(K.drift)}; const RUSH=${fl(K.rush)};
struct FxV{ @builtin(position) clip:vec4f, @location(0) w:vec3f, @location(1) n:vec3f, @location(2) q:vec4f, @location(3) @interpolate(flat) k:vec2f, @location(4) face:vec2f, @location(5) back:vec3f }
@vertex fn fx_vs(@location(0) a:vec4f,@location(1) b:vec4f,@location(2) c:vec4f,@location(3) e:vec4f)->FxV{
  var o:FxV; o.w=yrel(a.xyz); o.n=ydir(b.xyz); o.clip=OF.vp*vec4f(o.w,1); o.q=vec4f(a.w,c.x,c.y,b.w);
  let so=floor(c.w/10.0); o.k=vec2f(so,c.w-10.0*so); let ax=ydir(e.xyz); o.back=-ax*U[0].y*mix(DRIFT,RUSH,0.5*(1.0-min(so,1.0)))*step(so,1.5)*(c.w-10.0*so)*${fl(K.mv)}; let cr=normalize(cross(ax,o.w)); o.face=vec2f(c.z,dot(normalize(o.n),select(cr,-cr,dot(cr,OF.up.xyz)<0.0))); return o; }
fn hi1(n:f32)->f32{ var x=u32(i32(n)+100000)*747796405u+2891336453u; x=((x>>((x>>28u)+4u))^x)*277803737u; return f32((x>>22u)^x)/4294967295.0; }
fn h3(p:vec3f)->f32{ var q=fract(p*vec3f(0.1031,0.1030,0.0973)); q+=dot(q,q.yxz+33.33); return fract((q.x+q.y)*q.z); }
fn nz(p:vec3f)->f32{ let i=floor(p); let u=fract(p); let w=u*u*(3.0-2.0*u);
  let a=mix(mix(h3(i),h3(i+vec3f(1,0,0)),w.x),mix(h3(i+vec3f(0,1,0)),h3(i+vec3f(1,1,0)),w.x),w.y);
  let j=i+vec3f(0,0,1); let b=mix(mix(h3(j),h3(j+vec3f(1,0,0)),w.x),mix(h3(j+vec3f(0,1,0)),h3(j+vec3f(1,1,0)),w.x),w.y);
  return mix(a,b,w.z); }
//                                                                                                               
//                                      
fn lobes(m:f32,P:f32,seed:f32,ln:f32,tail:f32)->f32{
  let c=floor(m/P); var acc=0.0;
  for(var k=-1;k<=1;k++){
    let i=c+f32(k); let id=i*7.0+seed*7919.0;
    let x=(m-(i+0.25+0.5*hi1(id))*P)/(P*ln*(0.7+0.6*hi1(id+1.0)));
    let z=select(x/tail,x,x>0.0);
    let g=max(1.0-z*z,0.0);
    acc=max(acc,g*g*(0.55+0.45*hi1(id+2.0)));
  }
  return acc;
}
fn ramp(h:f32)->vec3f{
  let x=max(h,0.0);
  let c=mix(mix(vec3f(1.0,0.09,0.01),vec3f(1.0,0.25,0.025),smoothstep(0.2,0.65,x)),vec3f(1.0,0.52,0.17),smoothstep(0.7,1.25,x));
  return c*(x*x*(0.6+0.8*x));
}
fn fx_surface(v:FxV)->FxSurf{
  var s:FxSurf; s.pos=v.w; s.prevPos=v.w+OF.camDelta.xyz+v.back; s.n=normalize(v.n); s.rough=1.0; s.metal=1.0; s.reactive=${fl(K.react)};
  s.albedo=vec3f(0.0);
  let t=U[0].x; let solid=v.k.x; let sp=v.k.y; let heat=v.face.x;
  let ro=v.q.yz; let line=step(1.1,sp);
  let u=mix(v.face.y,clamp(ro.x*0.9,-1.0,1.0),line);
  let mc=v.q.x/sp-t*DRIFT*step(solid,1.5); let mf=v.q.x/sp-t*RUSH;
  let px=length(v.w)/OF.misc.x;
  let aa=clamp(px*1.3/v.q.w,0.03,0.5);
  let o=line*5.0;
  let fine=(nz(vec3f(mc*0.35,u*2.2,o+1.0))-0.5)*(1.0-smoothstep(0.3,1.0,px));
  //                                                                               
  let r1=lobes(mc+u*1.5,${fl(K.P)},1.0+o,0.36,1.2);
  let r2=lobes(mc-u*1.5+${fl(K.P * 0.5)},${fl(K.P * 1.17)},2.0+o,0.36,1.3);
  let r3=lobes(mc,${fl(K.P * 1.9)},3.0+o,0.2,1.5);
  let w=${fl(K.river)}*(0.92+0.12*heat)*mix(1.0,1.12,line);
  let bite=${fl(K.bite)}*select(1.2-0.3*heat,mix(1.6,0.6,saturate((heat-0.6)/0.6)),line>0.5);
  let top=w-r1*bite-r3*${fl(K.cut)};
  let bot=-w+r2*bite+r3*${fl(K.cut)};
  let inside=min(top-u,u-bot)+fine*0.35;
  let soft=0.05+aa;
  let river=smoothstep(-soft,soft,inside);
  let mid=0.5*(top+bot);
  let core=saturate(1.0-abs(u-mid)/(max(0.5*(top-bot),0.2)+aa*0.6));
  //                                                   
  let surge=lobes(mf+abs(u-mid)*2.0,${fl(K.S)},4.0+o,0.24,2.4);
  let streak=nz(vec3f(mf*0.13,u*2.6,o+6.0));
  let rim=(1.0-smoothstep(0.0,0.4+aa,-inside))*0.08;
  var h=(river*${fl(K.base)}*(0.8+0.4*surge)+river*${fl(K.vein)}*pow(core,0.7)*(${fl(K.k0)}+0.9*surge)*(0.7+0.6*streak))*select(mix(0.75,1.05,heat),heat,line>0.5);
  h=(h+rim*(1.0-river))*(1.0-line*${fl(K.lcut)}*r3);
  // on the line only structure along the run survives at this range: long open stretches between rafts
  if(line>0.5&&solid<0.5){
    let seg=lobes(mc+abs(u)*3.0+fine*3.0,26.0,21.0,0.3,1.8);
    let hot=lobes(mf,34.0,22.0,0.22,2.2);
    let e=1.0-smoothstep(0.55,1.0+aa,abs(u)+fine*0.4-(0.5-seg)*-0.4);
    let cov=smoothstep(0.08,0.4,seg+fine*0.2);
    let hl=(cov*e*(0.42+0.75*pow(core*0.4+0.6*(1.0-u*u),1.2)*hot)*heat)+ (0.22*e);
    h=mix(h,max(hl,0.18*e),${fl(K.lseg)});
  }
  let sc=lobes(mc,14.0,11.0,0.35,1.6)+(fine)*0.4;
  let hs=${fl(K.mill)}*heat*(1.0-0.6*sc);
  s.emit=ramp(mix(h,hs,solid))*U[0].z*mix(1.0,${fl(K.lg)},line);
  return s;
}`;
