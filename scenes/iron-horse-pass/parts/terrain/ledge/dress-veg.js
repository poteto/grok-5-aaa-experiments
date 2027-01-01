import { PAL, f4 } from './kit.js';
export const CARDS = 7,
  STRIDE = 16;
export const vegWGSL = (G, K) =>
  G.common +
  `
struct DvI {p: vec4f,a: vec4f,c: vec4f,b: vec4f};
@group(1) @binding(4) var<storage,read> dvI: array<DvI>;
struct VO {@builtin(position) pos: vec4f,@location(0) w: vec3f,@location(1) uv: vec4f,@location(2) col: vec3f,@location(3) @interpolate(flat) k: vec2f};
@vertex fn vs(@builtin(vertex_index) vi: u32,@builtin(instance_index) ii: u32) -> VO {
let g=dvI[ii];let c=vi/6u;let e=vi%6u;
let q=vec2f(select(-1.0,1.0,e==1u||e==2u||e==4u),select(0.0,1.0,e==2u||e==4u||e==5u));
let h=hash33(vec3f(g.a.w*91.0,f32(c)*7.3,1.7));let s=g.p.w;
let an=f32(c)*2.4+g.a.w*6.28;let rd=vec3f(cos(an),0.0,sin(an));let tg=vec3f(-rd.z,0.0,rd.x);let Y=vec3f(0.0,1.0,0.0);
var o: vec3f;var n: vec3f;
if(g.a.z<0.5){
var ctr=Y*(0.25+0.4*h.y)+rd*(0.25+0.4*h.x);var r=0.25+0.2*h.z;
var up=normalize(Y+rd*(h.x*1.6-0.3));
if(c==0u){ctr=Y*0.42;r=0.5;up=Y;}
if(c==1u){ctr=Y*0.5;r=0.5;up=normalize(rd+Y*0.25);}
o=ctr+normalize(tg+rd*(h.z-0.5))*q.x*r*1.3+up*(q.y*2.0-1.0)*r*0.85;
n=normalize(o-Y*0.05);
} else {
let ot=select(0.0,1.0,c>2u);
o=rd*0.3*ot+tg*q.x*(0.75-0.25*ot)+(Y+rd*0.35*h.x)*q.y*(1.0-0.3*ot);
n=normalize(vec3f(o.x,0.8,o.z));
}
o.y=max(o.y,-0.05);
let w=g.p.xyz+vec3f(o.x+g.a.x*o.y,o.y,o.z+g.a.y*o.y)*s;
let L=frame.sunDir.xyz;let ctr=g.p.xyz+Y*s*0.7;
let sun=lgSun(ctr+L*s*0.6,Y,floor(g.b.w*0.5)/8.0);
let hgt=saturate(o.y);let d=saturate(dot(n,L)*0.6+0.45);
let back=pow(saturate(dot(normalize(frame.camPos.xyz-w),-L)*0.5+0.5),4.0)*0.35;
let amb=lgAmb(ctr,n,g.b.xyz,fract(g.b.w*0.5)*2.0)*g.c.w*${f4(K.vamb)};
let col=g.c.rgb*(frame.sunE.rgb*sun*(d*d*1.1+back*vec3f(1.0,0.95,0.5))*mix(0.35,1.1,hgt)*${f4(K.vgain)}+amb*mix(0.5,1.15,hgt));
return VO(frame.viewProj*vec4f(w,1.0),w,vec4f(q,0.0,g.a.w*17.0+h.y+f32(c)*0.37),col,vec2f(g.a.z,lgPx(w)/s));
}
@fragment fn fs(i: VO) -> GOut {
let q=i.uv.xy;let sd=i.uv.w;let px=i.k.y;
let nz=noise3(vec3f(q*0.35,sd))-0.5;
var m: f32;var sh: f32;
if(i.k.x<0.5){
let fine=noise3(vec3f(q*1.3,sd+0.3)).w-0.5;
m=0.68-length(vec2f(q.x,q.y*2.0-1.0))+nz.y*1.9+nz.w*1.1+fine*1.0*(1.0-smoothstep(0.05,0.2,px));
sh=1.0+(nz.z*1.6+fine*1.2)*(1.0-0.6*smoothstep(0.05,0.25,px));
} else {
let x=q.x/(0.35+0.65*q.y);let col=floor(x*9.0);let r=hash13(vec3f(col,sd,3.0));
let blade=(1.0-q.y/((0.45+0.55*r)*(1.0-0.45*x*x)))-abs(fract(x*9.0)-0.5)*1.8;
let far=smoothstep(0.04,0.12,px);
m=select(mix(blade,0.62*(1.0-0.6*x*x)+nz.y-q.y,far),-1.0,abs(x)>1.0);
sh=mix(0.7+0.6*fract(r*7.3),1.0,far)*(0.7+0.5*q.y);
}
if(m<0.0){discard;}
return makeOut(i.col*clamp(sh,0.4,1.6),i.w,i.w);
}
`;
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const SH = [
  [0.062, 0.09, 0.034],
  [0.082, 0.104, 0.04],
  [0.11, 0.116, 0.05],
  [0.135, 0.098, 0.045],
];
export function packPlants(list) {
  const D = new Float32Array(list.length * STRIDE);
  list.forEach((p, i) => {
    const x = p.hue * 2.999,
      j = x | 0,
      g = 0.8 + 0.45 * p.seed;
    const c = (
      p.kind ? mix3(PAL.turfDamp, PAL.turfDry, p.hue).map((v) => v * 1.35) : mix3(SH[j], SH[j + 1], x - j)
    ).map((v) => v * g);
    D.set(
      [
        p.x,
        p.y,
        p.z,
        p.s,
        p.lx,
        p.lz,
        p.kind,
        p.seed,
        ...c,
        p.ao,
        ...p.bn,
        Math.min(p.sky, 0.99) + 2 * Math.round(p.sun * 8),
      ],
      i * STRIDE,
    );
  });
  return D;
}
