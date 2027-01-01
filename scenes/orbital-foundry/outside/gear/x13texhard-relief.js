import { texhardOn, texhardMid } from './x13texhard-core.js';
import { tex4On, tex4Q, tex4Cost } from '../x13/tex4/x13tex4.js';
let on = false;
if (tex4On && texhardOn && texhardMid > 0) {
  const S = (await import('../../lib/texkit_stream.js').catch(() => null))?.streamReg,
    e = S?.list?.get('TX_texhard_surf');
  if (e && !S.sealed && e.spec.layers >= 18) {
    if (e.spec.layers === 18)
      Object.assign(e.spec, {
        layers: 22,
        entry: 'x13texhard_rgen',
        detail:
          e.spec.detail +
          `
fn x13texhard_rh(c:vec2f,n:vec2f)->f32{let w=vec2u(c-n*floor(c/n));var a=(w.x*1973u+w.y*9277u)*747796405u+2891336453u;a=((a>>((a>>28u)+4u))^a)*277803737u;return f32((a^(a>>22u))&65535u)/65535.0;}
fn x13texhard_rfd(sz:f32,t:f32)->f32{return smoothstep(1.5,4.0,sz/t);}
fn x13texhard_rkn(p:vec2f,n:f32,t:f32)->vec3f{
let P=256.0/n;let q=p/P;let a=vec2f(q.x+q.y,q.x-q.y);let f=fract(a)-0.5;let m=max(abs(f.x),abs(f.y))*2.0;
let top=0.15+0.15*x13texhard_rh(floor(a),vec2f(n));
let g=select(vec2f(-1.0,1.0)*sign(f.y),-vec2f(1.0)*sign(f.x),abs(f.x)>abs(f.y))*step(top,m)*2.4/P;
return vec3f(g,0.53-0.95*saturate((m-top)/0.8))*x13texhard_rfd(P*0.7,t);
}
fn x13texhard_rrel(uv:vec2f,texel:f32,k:u32)->vec4f{
let p=fract(uv/0.256)*256.0;let t=max(texel*1000.0,0.1);var o=vec3f(0.0);var c=0.0;
if(k==0u){
let q=p-128.0;let d=abs(q-vec2f(28.0,0.0))-vec2f(14.0,7.0);
if(length(max(d,vec2f(0)))+min(max(d.x,d.y),0.0)<3.8){o=x13texhard_rkn(p,128.0,t)*0.8;c=o.z*0.75;}
let s=abs(q)-vec2f(62.0,18.0);let l=length(s);
if(l<5.2){let b=saturate(1.0-abs(l-4.6)/0.6);o=vec3f(s/max(l,0.01)*sign(q)*1.2*b,0.0);c=-0.55*(1.0-smoothstep(4.2,5.0,l));}
}else if(k==1u){
let n=vec2f(96.0,112.0);let P=256.0/n;let row=floor(p.y/P.y);
let q=vec2f(p.x/P.x+0.5*fract(row*0.5)*2.0,p.y/P.y);let d=(fract(q)-0.5)*P/(P.y*0.47);
let z=sqrt(saturate(1.0-dot(d,d)));let f=x13texhard_rfd(2.2,t);
o=vec3f(-d/max(z,0.35)*0.75*step(0.001,z),(z*(0.85+0.15*x13texhard_rh(floor(q),n))-0.4)*0.95)*f;c=o.z*0.6;
}else if(k==2u){o=x13texhard_rkn(p,96.0,t);c=o.z*0.6;}
else{
let x=p.x-128.0;let d=abs(x)-64.0;let e=max(t*0.6,0.15);
let ins=1.0-smoothstep(-e,e,d);let u=(d-1.6)/1.2;let gr=1.0-smoothstep(0.8,0.8+e*1.6,abs(u));
o=x13texhard_rkn(p,96.0,t)*0.35*ins;c=(o.z-0.3)*ins;
o=vec3f(mix(o.xy,vec2f(sign(x)*clamp(u,-1.0,1.0)*0.9,0.0),gr),0.0);c=mix(c,-0.5,gr);
}
return vec4f(clamp(o.xy/1.5,vec2f(-1.0),vec2f(1.0))*0.5+0.5,clamp(c,-0.6,0.5)*0.5+0.5,0.5);
}
fn x13texhard_rgen(uv:vec2f,t:f32,l:u32)->vec4f{if(l>17u){return x13texhard_rrel(uv,t,l-18u);}return detail(uv,t,l);}`,
      });
    on = true;
    tex4Cost('texhard', { lock: 0.01, work: 0.01, close: 0.02, 'work-2': 0.01 });
  }
}
export const texhardRelief = on;
export const texhardReliefWgsl = (tag) =>
  on
    ? `
fn $w(i: MkIn) -> f32 { let q = ${tex4Q}; let s = 0.55 + 0.45 * q; return min(q * 1.6, 1.0) * mk_ss(0.0009 * s, 0.0005 * s, sqrt(length(i.dpx) * length(i.dpy))); }
fn $l(s0: MkSurf, uv: vec2f, k: u32, dx: vec2f, dy: vec2f, T: vec3f, B: vec3f, w: f32) -> MkSurf {
  var s = s0;
  let t = (tx_layer(TX_texhard_surf, uv, 18u + k, dx, dy).xyz * 2.0 - 1.0) * w;
  s.albedo = saturate(s.albedo * (1.0 + t.z) + max(t.z, -0.3) * 0.04 * (1.0 - mk_ss(0.1, 0.3, mk_lum(s.albedo))));
  s.rough = clamp(s.rough - t.z * 0.3, 0.1, 1.0);
  s.n = normalize(s.n - (T * t.x + B * t.y) * 1.3);
  return s;
}`.replace(/\$/g, 'x13texhard_' + tag + 'r')
    : '';
