import { tex4On, tex4Q, tex4Cost, tex4KeepWgsl, tex4KeepAt } from '../x13/tex4/x13tex4.js';
const FINE = `var<private>x13texcargo_fm:u32;var<private>x13texcargo_fp:vec2f;var<private>x13texcargo_fM:mat2x2f;var<private>x13texcargo_fa:f32;var<private>x13texcargo_fcp:vec2f;var<private>x13texcargo_fcM:mat2x2f;var<private>x13texcargo_fca:f32;var<private>x13texcargo_fcs:u32;var<private>x13texcargo_fzq:vec2f;var<private>x13texcargo_fzp:vec4f;var<private>x13texcargo_fzh:f32;var<private>x13texcargo_frs:f32;var<private>x13texcargo_fsw:f32;fn x13texcargo_ff(f:f32,p:f32)->f32{return 1.0-x13texcargo_ss(.2,.5,f/p);}
fn x13texcargo_fn(p:vec2f,n:f32,s:u32)->f32{return x13texcargo_vn(p/x13texcargo_T*n+n*8.0,vec2i(i32(n)),s);}
fn x13texcargo_frec(m:u32,p:vec2f,M:mat2x2f,a:f32){x13texcargo_fm=m;x13texcargo_fp=p;x13texcargo_fM=M;x13texcargo_fa=a;}
const x13texcargo_fI=mat2x2f(1.0,.0,.0,1.0);const x13texcargo_fS=mat2x2f(.0,1.0,1.0,.0);fn x13texcargo_fcan(p:vec2f,n:f32,A:f32,f:f32)->f32{
let w=x13texcargo_T/n;let k=x13texcargo_ff(f,w*2.6);if(k<=.0){return .0;}
let q=p/w;let c=floor(q);let r=fract(q)*2.0-1.0;let sa=x13texcargo_yarn(c.x,q.y/n,vec2i(i32(n),20),811u);let sb=x13texcargo_yarn(c.y,q.x/n,vec2i(i32(n),20),813u);let par=select(1.0,-1.0,fract((c.x+c.y)*.5)>.25);let xa=saturate(1.0-r.x*r.x*(1.05-sa*.6));let xb=saturate(1.0-r.y*r.y*(1.05-sb*.6));let ha=xa*(1.6-.6*xa)*(.7+.3*par*(1.0-r.y*r.y)+sa*.6);let hb=xb*(1.6-.6*xb)*(.7-.3*par*(1.0-r.x*r.x)+sb*.6);let body=.6+.8*x13texcargo_fn(p,12.0,815u);return(max(ha,hb)+.1*min(ha,hb)-.72)*A*body*k;}
fn x13texcargo_fcr(p:vec2f,n:vec2i,dens:f32,amp:f32,wid:f32,f:f32,sd:u32)->f32{
let k=x13texcargo_ff(f,wid*4.0);if(k<=.0||dens<=.0){return .0;}
var acc=.0;let cs=x13texcargo_T/vec2f(n);let c0=vec2i(floor(p/cs));for(var m=0;m<9;m++){
let c=c0+vec2i(m % 3-1,m/3-1);let cw=x13texcargo_wr(c,n);let A=x13texcargo_h2(cw,sd);let B=x13texcargo_h2(cw,sd+5u);if(B.x>dens){continue;}
let q=p-(vec2f(c)+.15+.7*A)*cs;let th=(B.y-.5)*.9;let d=vec2f(cos(th),sin(th));let L=cs.x*(.45+.5*fract(A.x*7.1));let u=dot(q,d)/L;if(abs(u)>=1.0){continue;}
let v=dot(q,vec2f(-d.y,d.x))-(fract(A.y*5.3)-.5)*cs.y*(u*u-.3);let env=1.0-u*u;let W=max(wid*(.6+.8*fract(B.y*3.7))*(.5+.5*env),f);let x=v/W;let prof=exp(-x*x)-.5*exp(-(x-1.8)*(x-1.8)*.3);acc+=prof*env*env*(.5+fract(B.x*9.1))*select(1.0,-.8,fract(A.x*3.3)>.6)*(1.0-x13texcargo_ss(cs.y*.6,cs.y,abs(v)));}
return acc*amp*k;}
fn x13texcargo_fweb(p:vec2f,f:f32)->f32{
let P=x13texcargo_T/80.0;let k=x13texcargo_ff(f,P);if(k<=.0){return .0;}
let w=x13texcargo_T/160.0;let ci=floor(p.x/w);let rx=fract(p.x/w)*2.0-1.0;let y=p.y/P+.12*sin(p.x/x13texcargo_T*6.2832*8.0);let ry=fract(y)*2.0-1.0;let rib=sqrt(saturate(1.0-ry*ry));let kf=x13texcargo_ff(f,w*1.5);let t=fract((y+ci)*.5+.25)*2.0-1.0;let fl=sqrt(saturate(1.0-rx*rx))*(.55+.45*cos(t*3.1416));let yt=x13texcargo_yarn(ci,p.y/x13texcargo_T,vec2i(160,20),821u);return(mix(rib*.8-.6,rib*.55+fl*.6+yt*.2-.8,kf))*.0008*k;}
fn x13texcargo_fvel(p:vec2f,f:f32)->f32{
let n=120.0;let w=x13texcargo_T/n;let k=x13texcargo_ff(f,w*1.3);let cl=(x13texcargo_fn(p,40.0,831u)-.5)*.0003;if(k<=.0){return cl;}
let q=p/w;let c0=vec2i(floor(q));var best=.0;for(var j=0;j<9;j++){
let c=c0+vec2i(j % 3-1,j/3-1);let A=x13texcargo_h2(x13texcargo_wr(c,vec2i(120)),833u);let d=vec2f(cos(A.x*6.2832),sin(A.x*6.2832));let l=q-vec2f(c)-.5-(A-.5)*.7;let mm=vec2f(dot(l,d),dot(l,vec2f(-d.y,d.x))*1.5);let e=(length(mm)-.45)/.26;best=max(best,sqrt(saturate(1.0-e*e))*x13texcargo_ss(-.5,.2,mm.x)*(.55+.6*A.y));}
return(best-.3)*.001*k+cl;}
fn x13texcargo_fpk(s:f32,d:f32,f:f32)->f32{
let ad=abs(d);if(ad>.03){return .0;}
let per=.014;let c0=floor(s/per);var acc=.0;let side=select(0,7,d>.0);let grp=x13texcargo_ss(.35,.7,x13texcargo_n1(s*25.0,860+side));if(grp<=.0){return .0;}
for(var j=-1;j<=1;j++){
let c=c0+f32(j);let A=x13texcargo_h2(vec2i(i32(c),side),861u);let B=x13texcargo_h2(vec2i(i32(c),side),863u);let t=ad/(.012+.016*A.y);if(t>=1.0||B.y<.35){continue;}
let v=s-(c+.1+.8*A.x)*per-(B.x-.5)*.8*ad;let x=v/max(.002+.0015*t,f);acc+=(exp(-x*x)-.4*exp(-(x-1.8)*(x-1.8)*.4))*(1.0-t)*(1.0-t)*(.5+B.y);}
return acc*.00045*grp*x13texcargo_ss(.002,.007,ad)*x13texcargo_ff(f,.006);}
fn x13texcargo_fzip(p:vec2f,P:f32,W:f32)->f32{
var best=1.0;var h=.0;for(var j=0;j<2;j++){
let y=p.y*(f32(j)*2.0-1.0);let u=(fract(p.x/P+.5*f32(j))-.5)*P;let d=min(x13texcargo_box(vec2f(u,y+W*.2),vec2f(P*.27,W*.24),P*.16),
x13texcargo_box(vec2f(u,y-W*.42),vec2f(P*mix(.17,.27,x13texcargo_ss(.1*W,W*.45,y)),W*.55),P*.08));if(d<best){best=d;let b=saturate(.15-d/(P*.18));let e=(y-W*.12)/(W*.15);let s=u/(P*.3);h=sqrt(b)*(1.0-.25*exp(-e*e))*(1.0-.3*min(s*s,1.0));}
}
return-.0007+.0015*h;}
fn x13texcargo_fH(o:vec2f,f:f32)->vec2f{
let p=x13texcargo_fp+x13texcargo_fM*o;var h=.0;switch x13texcargo_fm{
case 1u:{let a=p/x13texcargo_T*6.2832;h=x13texcargo_fcan(p+vec2f(sin(a.y*2.0+sin(a.x)*1.5),sin(a.x*2.0+sin(a.y)*1.5))*.0012,240.0,.0004,f);}
case 2u:{h=x13texcargo_fcan(p,192.0,.00045,f);}
case 3u:{h=x13texcargo_fweb(p,f);}
case 4u:{h=x13texcargo_fvel(p,f);}
default:{}
}
h*=x13texcargo_fa;if(x13texcargo_frs>.0){let g=(.5-abs(fract(p/.012)-.5))*.012/.001;h+=(max(exp(-g.x*g.x),exp(-g.y*g.y))-.25)*.00013*x13texcargo_ff(f,.003);}
if(x13texcargo_fca>.0){let c=x13texcargo_fcp+x13texcargo_fcM*o;let z=x13texcargo_ss(.35,.7,x13texcargo_fn(c,5.0,x13texcargo_fcs+1u));if(z>.0){h+=(x13texcargo_fcr(c,vec2i(8,20),.65*z,.0006,.002,f,x13texcargo_fcs))*x13texcargo_fca;}}
if(x13texcargo_gk>.0){h+=x13texcargo_fpk(x13texcargo_gq.x+dot(o,x13texcargo_ga),x13texcargo_gq.y+dot(o,vec2f(-x13texcargo_ga.y,x13texcargo_ga.x)),f)*min(x13texcargo_gk,1.0);}
if(x13texcargo_fzp.x>.0){let z=x13texcargo_fzq+o;let g=x13texcargo_ss(x13texcargo_fzp.y+.0008,x13texcargo_fzp.y-.0004,abs(z.y))*x13texcargo_fzp.z;h=mix(mix(h,x13texcargo_fzip(z,x13texcargo_fzp.x,x13texcargo_fzp.y),g),x13texcargo_fzh,x13texcargo_fzp.w);}
var ins=.0;let s=x13texcargo_rq.x+dot(o,x13texcargo_ra);let d=x13texcargo_rq.y+dot(o,vec2f(-x13texcargo_ra.y,x13texcargo_ra.x));if(x13texcargo_fsw>.0&&abs(d)<.005){
let P=x13texcargo_rp.x;let R=x13texcargo_rp.y*.8;let n=floor(s/P);let u=(s/P-n-.5)*P;let A=x13texcargo_h2(vec2i(i32(n),3),61u);let dd=d-(A.x-.5)*R*.25-u*(A.y-.5)*.04;let hl=P*.5-R*1.3;let cx=u-clamp(u,-hl,hl);let e=abs(u)/(P*.5);let rr=R*1.15*(1.0-.4*e*e*e);let dist=length(vec2f(cx,dd))/rr;let hu=u-sign(u)*P*.5;let hd=length(vec2f(hu*.8,d))/R;let ch=exp(-d*d/(R*R*9.0));let bed=h*(1.0-.7*ch)-.00012*ch-.00012*exp(-hd*hd/5.0);let c2=saturate(1.0-dist*dist);let crown=c2*(1.5-.5*c2);let tw=sin((u*.9+dd*1.4)/R*5.0)*x13texcargo_ff(f,R*1.5);let th=.0001+crown*(.0005*(1.0-.5*e*e)+.00005*tw)*clamp(R/.0006,.8,1.3);ins=x13texcargo_ss(1.2,.8,dist)*x13texcargo_rp.w;h=mix(h,mix(bed,max(bed,th),ins),x13texcargo_rp.w);}
return vec2f(h,ins);}
fn x13texcargo_fcrs(p:vec2f,ang:f32,a:f32,sd:u32){let c=cos(ang);let s=sin(ang);x13texcargo_fcM=mat2x2f(c,-s,s,c);x13texcargo_fcp=x13texcargo_fcM*p+f32(sd)*.37;x13texcargo_fca=a;x13texcargo_fcs=sd+800u;}

fn x13texcargo_fd(f:f32)->f32{return mix(.8,1.0,x13texcargo_ss(.0003,.0007,f));}
`;
const P = [
  [
    'fn x13texcargo_relief(o:ptr<function,x13texcargo_O>,c:vec3f,k:f32){',
    'fn x13texcargo_relief(o:ptr<function,x13texcargo_O>,c:vec3f,k:f32){x13texcargo_fca*=k;',
  ],
  [
    'fn x13texcargo_wrinkle(p:vec2f,ang:f32,f:f32,sd:u32)->vec3f{',
    'fn x13texcargo_wrinkle(p:vec2f,ang:f32,f:f32,sd:u32)->vec3f{x13texcargo_fcrs(p,ang,1.,sd);',
  ],
  ['let S=x13texcargo_stitch(', 'x13texcargo_fsw=1.;let S=x13texcargo_stitch('],
  [
    'let W=x13texcargo_tile(tp/.6,f/.6,2u);o.g+=select(W.g,W.g.yx,sw)*.6;',
    'let W=x13texcargo_tile(tp/.6,f/.6,2u);o.g+=select(W.g,W.g.yx,sw)*.6*x13texcargo_fd(f);x13texcargo_frec(3u,tp,x13texcargo_fI,.6);if(sw){x13texcargo_fM=x13texcargo_fS;}',
  ],
  [
    'let W=x13texcargo_tile(uv,f,0u);o.g+=W.g;',
    'let W=x13texcargo_tile(uv,f,0u);o.g+=W.g*x13texcargo_fd(f);x13texcargo_frec(1u,uv,x13texcargo_fI,1.);',
  ],
  [
    'o.r=mix(0.,-.35,max(Z.x*gap,hm));',
    'o.r=mix(0.,-.35,max(Z.x*gap,hm));x13texcargo_fzq=zq;x13texcargo_fzp=vec4f(.0048,.0042,x13texcargo_ss(-.001,.001,zin),hm);x13texcargo_fzh=.0007*(1.-.6*bev)+grip*.00015;x13texcargo_fa*=1.-.7*k;x13texcargo_fca*=1.-k;',
  ],
  [
    'o.r=mix(o.r,.15+L.r,vm);',
    'o.r=mix(o.r,.15+L.r,vm);if(vm>.5){o.g*=x13texcargo_fd(f);let an=select(0.,select(.1,.2,vh.x<.045),vr==0u);x13texcargo_frec(4u,vq,mat2x2f(cos(an),sin(an),-sin(an),cos(an)),1.);x13texcargo_fca=0.;}',
  ],
  [
    'o.g=W.g*calm;',
    'o.g=W.g*calm*x13texcargo_fd(f);x13texcargo_frec(2u,q,x13texcargo_fI,1.);x13texcargo_frs=select(0.,1.,cover);',
  ],
  [
    'let W=x13texcargo_tile(vec2f(y,a),f,2u);o.g=W.g.yx;',
    'let W=x13texcargo_tile(vec2f(y,a),f,2u);o.g=W.g.yx*x13texcargo_fd(f);x13texcargo_frec(3u,vec2f(y,a),x13texcargo_fS,1.);',
  ],
  [
    'if(d<.016){o.g=W.g*.6;',
    'x13texcargo_frec(1u,p,x13texcargo_fI,1.);x13texcargo_fcrs(p,0.,.8,71u);if(d<.016){x13texcargo_frec(3u,vec2f(y,a),x13texcargo_fS,.6);x13texcargo_fca=0.;o.g=W.g*.6;',
  ],
  ['o.r=-.35*Z.x;', 'o.r=-.35*Z.x;x13texcargo_fzq=vec2f(a,y);x13texcargo_fzp=vec4f(.006,.0052,1.,0.);'],
  ['let k=1.-x13texcargo_ss(.04,.065,y);', 'let k=1.-x13texcargo_ss(.04,.065,y);x13texcargo_fa*=k;x13texcargo_fca*=k;'],
  [
    'let f=max(texel,5e-5);',
    'let f=max(texel,5e-5);x13texcargo_fm=0u;x13texcargo_fca=0.;x13texcargo_fzp=vec4f(0.);x13texcargo_frs=0.;x13texcargo_fsw=0.;x13texcargo_ga=vec2f(1.,0.);',
  ],
  [
    'if(layer==8u){x13texcargo_hard(&o,uv,f);}',
    'if(layer==9u){x13texcargo_frec(4u,p,x13texcargo_fI,1.);}if(layer==8u){x13texcargo_hard(&o,uv,f);}',
  ],
  [
    'var w=.5+.5*o.t;if(o.m<0.){w=.5+.5*o.m;o.c+=.15*o.t;}\nif(layer==6u&&p.y>.36&&p.y<.48){w=.5+.5*o.m-.5*o.t;}\nreturn vec4f(o.g*.3+.5,o.c*(.5+.5*o.o)*.5,w);}',
    'var t=o.t;var r=0.;if(o.m<0.){r=-o.m;t=0.;o.c+=.15*o.t;}\nif(layer==6u&&p.y>.36&&p.y<.48){t=o.m;r=o.t;}\nvar hn=0.;if(f<.0007&&x13texcargo_fm>0u){\nvar H=vec3f(0.);let e=max(f,.0002);var ins=0.;for(var j=0;j<3;j++){let v=x13texcargo_fH(vec2f(select(0.,e,j==1),select(0.,e,j==2)),f);H[j]=v.x;if(j==0){ins=v.y;}}\nlet kf=1.-x13texcargo_ss(.00025,.0006,f)*.6;let g=(H.yz-H.x)/e;var bg=.7;if(x13texcargo_fzp.x>0.){bg=1.;}if(layer<3u){bg*=.75;}if(x13texcargo_fm==4u){bg=.5;}\no.g+=clamp(g,vec2f(-1.2),vec2f(1.2))*bg*kf*mix(1.,.65,ins);hn=clamp(H.x/.0008,-1.,1.)*kf;o.c*=1.+hn*select(.12,.5,x13texcargo_fm==4u)+ins*.1*kf;}\nvar w=.5+.15*hn;let m=max(t,r);if(m>.004){w=.5+select(-1.,1.,t>=r)*(.15+(.5-.15)*saturate(m));}\nreturn vec4f(o.g*.3+.5,o.c*(.5+.5*o.o)*.5,w);}\n',
  ],
];
const L = [
  [
    '*3.33*k.x*far;let sc=S.z*2.;var t=saturate(S.w*2.-1.)*far;var rep=saturate(1.-S.w*2.)*on;',
    '*3.33*k.x*far;let sc=S.z*2.;var t=saturate((S.w-.5-0.15)/(.5-0.15))*far;var rep=saturate((.5-0.15-S.w)/(.5-0.15))*on;let nr=(1.-smoothstep(0.00045,0.0008,f))*f32(L!=7u&&L!=8u);let fq=TQ*nr;let hn=clamp((S.w-.5)/0.15,-1.,1.)*fq*step(.49-0.15,S.w);',
    2,
  ],
  [
    'let gs=',
    'var t=saturate((S.w-.5-0.15)/(.5-0.15))*far;var rep=saturate((.5-0.15-S.w)/(.5-0.15))*on;let nr=(1.-smoothstep(0.00045,0.0008,f))*f32(L!=7u&&L!=8u);let fq=TQ*nr;let hn=clamp((S.w-.5)/0.15,-1.,1.)*fq*step(.49-0.15,S.w);let kp=select(1.,KEEP,L<6u);let gs=',
    1,
  ],
  [
    '*3.33*k.x*far;let sc=S.z*2.;var t=saturate(S.w*2.-1.)*far;var rep=saturate(1.-S.w*2.)*on;',
    '*3.33*k.x*far*mix(kp,1.,t*.8);let sc=mix(select(0.79,0.7,L>2u),S.z*2.,select(kp,1.,rep>0.||t>.1));',
    1,
  ],
  ['o.selfShadow*=1.-rep;', 'o.selfShadow*=(1.-rep)*mix(0.6,1.,kp);', 1],
  ['c=mix(c,thr*sc,t*.8);', 'c=mix(c,thr*sc*(1.+0.18*fq),t*.8);', 0],
  ['o.s.albedo=clamp(c,', 'c*=1.+hn*0.22+(1.07-1.)*fq;o.s.albedo=clamp(c,', 0],
  [
    'var nn=normalize(n0+dn*fl*mix(1.,.7,lit));',
    'var nn=normalize(n0+dn*fl*mix(1.,.7,lit)*(mix(1.,0.85,nr)+0.6*fq));',
    2,
  ],
  [
    'var nn=normalize(n0+dn*fl*mix(1.,.7,lit));',
    'let wq=(q-C)*select(3141.6,2513.3,L>2u);let ws=sin(wq);let wc=cos(wq);let wg=(sign(M[0])*wc.x*ws.y+sign(M[1])*ws.x*wc.y)*0.22*(1.-kp)*nr*(1.-max(rep,t));var nn=normalize(n0+dn*fl*mix(1.,.7,lit)*(mix(1.,0.85,nr)+0.6*fq)-(T*wg.x+B*wg.y));',
    1,
  ],
];
const patch = (s, list, fn = (b) => b) => {
  for (const [a, b, m] of list) {
    if (m === -1) continue;
    if (!s.includes(a)) return null;
    s = s.replace(a, () => fn(b));
  }
  return s;
};
export const x13texcargoGen = (B) => {
  const s = patch(B, P);
  return s && FINE + s;
};
export function x13texcargoFine(spec) {
  if (!tex4On) return null;
  const g = x13texcargoGen(spec.detail);
  if (!g) return null;
  spec.detail = g;
  tex4Cost('texcargo', { lock: 0.01, work: 0.01, close: 0.01, 'work-2': 0.01 });
  const keep = tex4KeepWgsl('texcargo');
  return (src) => {
    const s = patch(
      src,
      L.filter((l) => !l[2] || (l[2] === 1) === !!keep),
      (b) => b.replace('KEEP', tex4KeepAt('texcargo', 'f')).replace('TQ', tex4Q),
    );
    return s ? keep + s : src;
  };
}
