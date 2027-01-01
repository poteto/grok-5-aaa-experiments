import { tex4On, tex4Q, tex4Cost, tex4Keep, tex4KeepWgsl, tex4KeepAt } from '../x13/tex4/x13tex4.js';
let live = false;
const LIFT = (1 / Math.max(0.4, 1 - 0.8 * (1 - tex4Keep('texcover')))).toFixed(3);
const sub = (s, a, b) => {
  if (!s.includes(a)) throw a;
  return s.replace(a, () => b);
};
const GEN = `
var<private> x13texcover_mm:f32=1.;
var<private> x13texcover_flat:f32;
var<private> x13texcover_S4:x13texcover_S;
var<private> x13texcover_p4:vec2f;
fn x13texcover_N(p:vec2f,s:u32)-> f32{return x13texcover_n(p,vec2i(8192),s);}
fn x13texcover_wv(p0:vec2f,t:f32)-> vec2f{
let yp=1.3;
let p=p0+(vec2f(x13texcover_N(p0/40.,101u),x13texcover_N(p0/40.,102u))-.5)*3.;
var o=vec2f(.0);
let kw=x13texcover_k(yp*2.6,t);
if(kw > .0){
let y=p/yp;let c=floor(y);let fr=y-c-.5;let ci=vec2i(c);
let par=f32((ci.x+ci.y)& 1);
let hw=x13texcover_r(vec2i(ci.x,7),103u);let hf=x13texcover_r(vec2i(ci.y,9),104u);
let sw=.8+.4*x13texcover_N(vec2f(c.x*3.1,p.y/9.),105u);let sf=.8+.4*x13texcover_N(vec2f(p.x/9.,c.y*3.1),106u);
let qa=fr*2.1;
let ca=.5+.5*cos((fr.y+par)*3.14159);let cb=.5-.5*cos((fr.x+par)*3.14159);
let A=sqrt(saturate(1.-qa.x*qa.x))*(.2+.8*ca)*sw*(.9+.2*hw.x);
let B=sqrt(saturate(1.-qa.y*qa.y))*(.2+.8*cb)*sf*(.9+.2*hf.x);
let h=max(A,B)-.62;
o+=vec2f(h*.24,h*.5)*kw;
}
let kr=x13texcover_k(2.6,t);
if(kr > .0){
let g=yp*5.;let r=p/g;let rc=floor(r);let rf=(r-rc-.5)*g;
let rw=max(.7,t*.7);
let kv=.15+.6*smoothstep(.3,.8,x13texcover_N(p/35.,109u));
let va=kv*smoothstep(.2,.9,x13texcover_N(vec2f(rc.x*1.7,p.y/18.),107u))*1.3;let vb=kv*smoothstep(.2,.9,x13texcover_N(vec2f(p.x/18.,rc.y*1.7),108u))*1.3;
let ua=rf/rw;let over=f32((i32(rc.x)+i32(rc.y))& 1);
let near=exp(-dot(ua,ua)*.4);
let crimp=.85+.15*cos((p.x+p.y)*3.14159/yp)*kw;
let m=max(exp(-ua.x*ua.x*1.5)*va*(1.-.5*near*over),exp(-ua.y*ua.y*1.5)*vb*(1.-.5*near*(1.-over)))*crimp;
let gr=max(x13texcover_g((abs(ua.x)-1.7)*1.3)*va,x13texcover_g((abs(ua.y)-1.7)*1.3)*vb);
o+=vec2f((m*.9-gr*.25-.06)*.14,(m*.08-gr*.1+.003)*.7)*kr*(.7/rw);
}
return o;
}
fn x13texcover_st4(S:x13texcover_S,t:f32)-> vec3f{
let R=S.row;let s=R.x;let d=R.y;let pitch=R.z;let str=R.w;let w=S.rw*1.2;
if(abs(d)> 7. || str <=.0){return vec3f(.0);}
let q=s/pitch;let id=floor(q);let u=q-id;
let r=x13texcover_r(vec2i(i32(id),17),51u);
let k=1.-smoothstep(.2,.5,t/pitch);
let e=(u-.5)*2.;
let dd=d-(r.x-.5)*.2-e*.18;
let arch=sqrt(saturate(1.-e*e*1.08));
let hw=w*(.7+.3*arch)*(.94+.12*r.x);
let a=dd/hw;let pr=sqrt(saturate(1.-a*a));
let tw=sin((s/(w*2.6)+clamp(a,-1.,1.)*.6)*6.2832)*x13texcover_k(1.8,t);
let hx=(fract(q+.5)-.5)*pitch;
let ch=x13texcover_g(d/max(1.7,t));
let dm=exp(-(hx*hx*.8+d*d)/1.3)*k;
let th=pr*(.25+.75*arch)*(.92+.08*tw);
let cov=smoothstep(.0,.4,pr)*smoothstep(.0,.3,arch)*k*str;
let h=(-.6*ch-.45*dm+th*.9*1.25*k)*str;
let c=(-.3*ch*(1.-cov)-.45*dm*(1.-cov)+cov*(.1+.12*tw-.15*(1.-pr)))*str;
return vec3f(h,c,cov);
}
var<private> x13texcover_far:f32;
fn x13texcover_sw(u:f32)-> vec2f{
let a=x13texcover_g(select(u*.7,u,u > .0));let b=x13texcover_g((u-1.6)*.8);
return vec2f(a-.4*b-.06,a*.12-b*.2-.005);
}
fn x13texcover_pk4(P:vec4f,t:f32)-> vec2f{
if(P.w <=.0 || P.y > 30.){return vec2f(.0);}
let k=smoothstep(.3,.65,x13texcover_N(vec2f(P.x/55.,P.z*3.7),111u))*P.w*x13texcover_k(8.,t)*1.2;
if(k <=.01){return vec2f(.0);}
var o=vec2f(.0);let G=15.;let c0=floor(P.x/G);
for(var j=-1;j <=1;j++){
let c=c0+f32(j);let ci=vec2i(i32(c),i32(P.z));
let r=x13texcover_r(ci,112u);let r2=x13texcover_r(ci,113u);
let len=10.+18.*r.y*r.y;let e=P.y/len;
if(r2.x < .4 || e >=1.){continue;}
let env=smoothstep(.0,.2,e)*pow(1.-e,1.3);
let w=(2.6+2.*r2.x)*(.6+.8*env);
let sg=select(-1.,1.,fract(r.y*7.3)> .5);
let u=sg*(P.x-(c+r.x)*G-(r2.y-.5)*1.2*P.y-(fract(r.x*9.7)-.5)*14.*e*e)/w;
o+=x13texcover_sw(u)*env*(.5+.6*r2.x)*k;
}
return o;
}
fn x13texcover_cr4(l:vec2f,seed:i32)-> vec2f{
let G=vec2f(44.,20.);let c0=floor(l/G);var o=vec2f(.0);
let lean=(x13texcover_r(vec2i(seed,3),123u).x-.5)*.4;
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let c=c0+vec2f(f32(i),f32(j));let ci=vec2i(c)+vec2i(seed*31,seed*17);
let r=x13texcover_r(ci,121u);let r2=x13texcover_r(ci,122u);
if(r2.x < .62-x13texcover_far*.3){continue;}
let L=20.+18.*r2.y;var e=l-(c+r)*G;
let an=lean+(fract(r2.x*13.1)-.5)*.25;e=vec2f(e.x+an*e.y,e.y-an*e.x);
let s=e.x/L+.5;if(s <=.0 || s >=1.){continue;}
let env=sin(s*3.14159);let w=(3.+1.5*r.x)*(.6+.6*env);
let u=select(-1.,1.,r.y > .5)*(e.y-(fract(r.x*5.3)-.5)*8.*env)/w;
o+=x13texcover_sw(u)*env*env*(.5+r2.x-.6);
}}
return o;
}
fn x13texcover_beside(a:vec2f,layer:u32,t:f32)-> vec2f{
let k=x13texcover_k(10.,t)*.6;
if(k <=.0){return vec2f(.0);}
let bi=min(vec2u(a/32.),vec2u(31u));let cell=(layer*32u+bi.y)*32u+bi.x;
let gv=tx_layout(GRID+cell/4u);let code=u32(gv[cell&3u]);
var best=vec3f(.0);var id0=0;
for(var n=0u;n < min(code%64u,12u);n++){
let iv=tx_layout(code/64u+n/4u);let id=u32(iv[n&3u]);
let A=tx_layout(id);let B=tx_layout(id+1u);
let e=A.zw-A.xy;let L=length(e);let u=e/L;let d=a-A.xy;
let s=dot(d,u)/L;if(s <=.0 || s >=1.){continue;}
let cc=dot(d,vec2f(-u.y,u.x))-B.z*(.6*sin(3.14159*s)+.7*s*s);
let x=cc*sign(B.x)/abs(B.x);
let w=smoothstep(-3.2,-2.,x)*(1.-smoothstep(2.2,3.4,x))*smoothstep(.0,.15,s)*(1.-smoothstep(.7,1.,s))*saturate(B.y/4.);
if(w > best.z){best=vec3f(dot(d,u),cc,w);id0=i32(id);}
}
if(best.z <=.01){return vec2f(.0);}
return x13texcover_cr4(best.xy*x13texcover_mm/(1.+.5*x13texcover_far),id0)*best.z*k;
}
fn x13texcover_f4(a:vec2f,t0:f32,layer:u32)-> vec2f{
let S=x13texcover_S4;let p=x13texcover_p4;let t=t0*x13texcover_mm;
let st=x13texcover_st4(S,t);
var kw=1.-x13texcover_flat;
if(layer==2u){kw=select(.75*(1.-.6*smoothstep(150.,280.,length(p))),.25,a.y > 800.);}
var w=vec2f(.0);
if(kw > .0){w=x13texcover_wv(p,t)*kw;}
var o=w*(1.-st.z)+st.xy+x13texcover_pk4(S.pk,t);
if(layer < 3u){o+=x13texcover_beside(a,layer,t)*saturate(S.mid*3.);}
return o;
}
fn x13texcover_wr(p:vec2f,t:f32)-> vec2f{
let G=vec2f(90.,24.);let q=vec2f(.8*p.x+.6*p.y,.8*p.y-.6*p.x);let c0=floor(q/G);var o=vec2f(.0);
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let c=c0+vec2f(f32(i),f32(j));let ci=vec2i(c);
let r=x13texcover_r(ci,171u);let r2=x13texcover_r(ci,172u);
let ctr=(c+r)*G;
let grp=x13texcover_N(ctr/110.,173u);
if(r2.x > .15+smoothstep(.3,.65,grp)*.65){continue;}
let an=(x13texcover_N(ctr/200.,174u)-.5)*1.+(r2.y-.5)*.2;
let L=60.+50.*r2.y;let e=x13texcover_rot(q-ctr,an);
let s=e.x/L+.5;if(s <=.0 || s >=1.){continue;}
let env=sin(s*3.14159);let w=max((6.+3.*r.x)*(.5+.7*env),t*1.5);
let u=select(-1.,1.,r.y > .5)*(e.y-(fract(r.x*5.3)-.5)*14.*env)/w;
let a=x13texcover_g(select(u*.6,u*.9,u > .0));let b=x13texcover_g((u-1.6)*.7);
o+=vec2f((a-.45*b)*2.2,a*.13-b*.14)*env*env*(.6+.6*fract(r2.x*7.1));
}}
return o;
}
fn x13texcover_pk5(P:vec4f,t:f32)-> vec2f{
if(P.w <=.0){return vec2f(.0);}
let G=38.;let c0=floor(P.x/G);var o=vec2f(.0);
for(var j=-1;j <=1;j++){
let c=c0+f32(j);let ci=vec2i(i32(c),i32(P.z));
let r=x13texcover_r(ci,181u);let r2=x13texcover_r(ci,182u);let r3=x13texcover_r(ci,183u);
let e=P.y/(16.+24.*r.y);
if(r2.x < .5 || e >=1.){continue;}
let env=smoothstep(.0,.25,e)*(1.-e)*(1.-e)*1.6;
let w=max((4.+4.*r3.x)*(.6+.7*env),t*1.5);
let u=select(-1.,1.,r3.y > .5)*(P.x-(c+r.x)*G-(r2.y-.5)*2.2*P.y-(r3.y-.5)*30.*e*e)/w;
o+=x13texcover_sw(u)*vec2f(2.2,1.)*env*(.4+.8*r2.x-.4);
}
return o*P.w;
}
fn x13texcover_f5(a:vec2f,t0:f32,layer:u32)-> vec2f{
let S=x13texcover_S4;let p=x13texcover_p4;let t=t0*x13texcover_mm;
x13texcover_far=1.;
let R=S.row;var o=vec2f(.0);
if(R.w > .0 && abs(R.y)< 12.){
let w=max(2.4,t*1.3);let ch=x13texcover_g(R.y/w);let lip=x13texcover_g((abs(R.y)-w*2.2)/w);
let pull=(.7+.6*x13texcover_N(vec2f(R.x/30.,3.3),161u))*R.w*0.95;
o+=vec2f((lip*.35-ch)*1.2,(lip*.14-ch*.24))*pull;
}
o+=x13texcover_pk5(S.pk,t)*1.3;
if(layer < 3u){o+=x13texcover_beside(a,layer,t/1.5)*vec2f(1.5,1.2)*1.*saturate(S.mid*3.);}
{let kf=1.5*(1.-smoothstep(2.5,4.,t))*(.5+.5*saturate(S.mid*1.5))*(1.-x13texcover_flat);if(kf > .0){o+=x13texcover_wr(p,t)*kf;}}
return o*select(1.,.4,layer==2u);
}
fn detail(uv:vec2f,texel:f32,layer0:u32)-> TxD{
let layer=layer0&3u;
if(layer0 > 3u){
var e=tx_d();let a=uv*1000.;let t=texel*1000.;
if(t > 8. || t < .45 || (layer==3u && a.y >=960.)){return e;}
let d0=x13texcover_d3(uv,texel,layer);e.rough=d0.rough*.0;
let o=x13texcover_f5(a,t,layer)*(1.-smoothstep(3.,5.,t*x13texcover_mm));
e.height=o.x*.001/x13texcover_mm;e.color=vec3f(clamp(1.+o.y,.4,1.5));
return e;
}
var d=x13texcover_d3(uv,texel,layer);
let a=uv*1000.;let t=texel*1000.;let tm=t*x13texcover_mm;
let k=1.-smoothstep(.55,1.,tm);
if(k > .0 && !(layer==3u && a.y >=960.)){
let o=x13texcover_f4(a,t,layer)*k*mix(${LIFT},1.,smoothstep(.3,.7,tm));
d.height+=o.x*.001*.6/x13texcover_mm;
let ce=d.color.g*.5;let tv=select(1.6+(ce-.8)*12.,ce*2.,ce < .8);
d.color=vec3f(x13texcover_enc(max(tv*(1.+o.y*.5+.005*k),.1)));
}
return d;
}
`;
const HEAD = 'fn detail(uv:vec2f,texel:f32,layer:u32)-> TxD{';
function gen(src) {
  const grid = /tx_layout\((\d+u)\+cell/.exec(src)?.[1];
  if (!grid) throw 'grid';
  let s = sub(src, HEAD, 'fn x13texcover_d3(uv:vec2f,texel:f32,layer:u32)-> TxD{');
  s = sub(s, 'p=H1.xy+(a-H0.xy)*H1.z;', 'p=H1.xy+(a-H0.xy)*H1.z;x13texcover_mm=H1.z;');
  s = sub(s, 'if(e < .0 && t < 1.4){', 'if(e < .0){x13texcover_flat=1.;}if(e < .0 && t < 1.4){');
  s = sub(
    s,
    'let th=x13texcover_stitch(&S,t);',
    'x13texcover_S4=S;x13texcover_p4=p;if(layer==2u){x13texcover_mm=.625;}let th=x13texcover_stitch(&S,t);',
  );
  return s + GEN.replace('GRID', grid);
}
const PILE = [
  ['x13texcover_fib(uv,40,33u,max(.3,', 'x13texcover_fib(uv,56,33u,max(.3,'],
  ['t/(x13texcover_T/40.)', 't/(x13texcover_T/56.)'],
  ['x13texcover_fib(uv+.013,64,35u,.22,1.8)', 'x13texcover_fib(uv+.013,80,35u,.26,1.8)'],
  ['x13texcover_fib(uv+.051,64,37u,.2,3.)', 'x13texcover_fib(uv+.051,80,37u,.24,3.)'],
  ['/e*.00035,vec2f(-.8),vec2f(.8)', '/e*.0006,vec2f(-1.),vec2f(1.)'],
];
const pile = (src) => PILE.reduce((s, [a, b]) => sub(s, a, b), src);
const ren = (s) => s.replaceAll('x13texcover_keep', 'x13texcover_hold');
const FAR = `var<private> x13texcover_x5:vec4f;var<private> x13texcover_k5:f32;
fn x13texcover_reach(M:vec4f,su:vec3f,sv:vec3f,g:vec2f,fw:f32){
if(fw <=.0006 || fw >=.0045){return;}
let k=${tex4Q}*smoothstep(.0006,.0009,fw)*(1.-smoothstep(.003,.0045,fw))*M.w;
if(k <=.0){return;}
x13texcover_k5=k;
let E=tx_streamLayer(TX_texcover_sewn,M.xy,u32(M.z)+4u,g,g.yx);
x13texcover_x5=vec4f(-(su*E.n.x+sv*E.n.y)*(1.8/max(E.n.z,.4)),E.color.g-1.)*k;
}
`;
function code(C) {
  const keep = ren(tex4KeepAt('texcover', 'sqrt(la*lb)'));
  let s = sub(
    C,
    'if(fw < far){',
    'let xk=select(1.,smoothstep(.0004,.00075,fw)*M.w+1.-M.w,layer==0u);\nif(fw < far && xk > .0){',
  );
  s = sub(
    s,
    'ks*=(1.-.85*th)*',
    `ks*=xk*select(1.,1.+.3*${tex4Q}*(1.-smoothstep(.0004,.0009,fw)),layer==2u)*(1.-.85*th)*`,
  );
  if (keep !== '1.0') {
    s = sub(s, 'let gx=vec2f(fw,.0);', `let gx=vec2f(fw,.0);let kp=${keep};`);
    s = sub(
      s,
      'g3=-(su*C.n.x+sv*C.n.y)*(2.*M.w/max(C.n.z,.3));',
      'g3=-(su*C.n.x+sv*C.n.y)*(2.*M.w*kp/max(C.n.z,.3));tone=mix(1.,tone,kp);hs*=kp;',
    );
    s = sub(s, '(0.1200+0.2200*lit)*k*', `(0.1200+0.2200*lit)*k*max(1.+(kp-1.)*1.3,.0)*`);
  }
  s = sub(s, 'g3=-(su*C.n.x+sv*C.n.y)*', 'x13texcover_reach(M,su,sv,gx*sc,fw);\ng3=-(su*C.n.x+sv*C.n.y)*');
  s = sub(
    s,
    'o.s.n=normalize(nn+V*max(.03-dot(nn,V),.0));',
    'if(x13texcover_k5 > .0){let x5=x13texcover_x5;let g5=(x5.xyz-n0*dot(x5.xyz,n0))*mix(1.,1.3,lit);nn=normalize(nn-g5);c*=1.+x5.w*0.9*mix(1.,1.25,lit)+x13texcover_k5*0.03;o.occl=saturate(o.occl*(1.+x5.w*1.3));o.selfShadow=max(o.selfShadow,saturate(max(-x5.w*2.,dot(g5,L)))*0.25*lit);}\no.s.n=normalize(nn+V*max(.03-dot(nn,V),.0));',
  );
  return ren(tex4KeepWgsl('texcover')) + FAR + s;
}
export function tc4Kit(K) {
  if (!tex4On || !K?.streamSurface) return K;
  return {
    ...K,
    streamSurface(name, spec) {
      if (
        name === 'texcover.sewn' &&
        spec.layers === 4 &&
        typeof spec.detail === 'string' &&
        spec.detail.includes('x13texcover_MID')
      ) {
        let detail = null;
        try {
          detail = gen(spec.detail);
        } catch (e) {
          console.warn('texcover relief off: ' + e);
        }
        if (detail) {
          live = true;
          tex4Cost('texcover', { lock: 0.07, work: 0.05, close: 0.15, 'work-2': 0.1 });
          return K.streamSurface(name, { ...spec, layers: 8, detail });
        }
      }
      if (name === 'texcover.cloth' && typeof spec.detail === 'string') {
        try {
          spec = { ...spec, detail: pile(spec.detail) };
        } catch (e) {
          console.warn('texcover pile off: ' + e);
        }
      }
      return K.streamSurface(name, spec);
    },
  };
}
const SAVE = [
  [
    'x13texcover_c=vec2f(C.sd,C.along);\nx13texcover_sn=gw_out(F.cs,C.tu*C.sn.x+C.tv*C.sn.y);x13texcover_st=gw_out(F.cs,C.tv*C.sn.x-C.tu*C.sn.y);\n',
    '',
  ],
  [
    'if(x13texcover_c.x < .055){st=vec3f(x13texcover_c.y,x13texcover_c.x*1000.,.0);su=x13texcover_st;sv=x13texcover_sn;}\nelse{M=vec4f(abs(fract(q*.6)*2.-1.)*.83+.02,3.,1.);su=U;sv=W;}',
    'M=vec4f(abs(fract(q*.6)*2.-1.)*.83+.02,3.,1.);su=U;sv=W;',
  ],
];
const save = (C) => (tex4On && SAVE.every(([a]) => C.includes(a)) ? SAVE.reduce((s, [a, b]) => s.replace(a, b), C) : C);
export function tc4Code(C0) {
  const C = C0.includes('x13texcover_chart') && C0.includes('let ce=C.color.g') ? save(C0) : C0;
  if (!live) return C;
  try {
    return code(C);
  } catch (e) {
    console.warn('texcover relief off: ' + e);
    return C;
  }
}
