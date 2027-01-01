import * as KIT from '../../lib/texkit.js';
import { tc4Kit, tc4Code } from './x13texcover-relief.js';
const G = globalThis;
const MID = Math.max(0, +(globalThis.__cfg?.midStrength ?? 1) * 1.7 || 0);
const COM = `
fn x13texcover_h(c:vec2i,s:u32)-> u32{var v=(bitcast<u32>(c.x)*1597334677u)^(bitcast<u32>(c.y)*3812015801u)^(s*2654435761u);v=(v ^(v >> 16u))*2246822519u;v=(v ^(v >> 13u))*3266489917u;return v ^(v >> 16u);}
fn x13texcover_r(c:vec2i,s:u32)-> vec2f{let h=x13texcover_h(c,s);return vec2f(f32(h & 0xffffu),f32(h >> 16u))/65535.;}
fn x13texcover_w(c:vec2i,n:vec2i)-> vec2i{return((c % n)+n)% n;}
fn x13texcover_n(p:vec2f,n:vec2i,s:u32)-> f32{
let i=vec2i(floor(p));let f=fract(p);let u=f*f*(3.-2.*f);
let a=x13texcover_w(i,n);let b=x13texcover_w(i+1,n);
return mix(mix(x13texcover_r(a,s).x,x13texcover_r(vec2i(b.x,a.y),s).x,u.x),mix(x13texcover_r(vec2i(a.x,b.y),s).x,x13texcover_r(b,s).x,u.x),u.y);
}
fn x13texcover_k(size:f32,t:f32)-> f32{return 1.-smoothstep(.22,.5,t/size);}
`;
const DET = `const x13texcover_T=.127;
fn x13texcover_yarn(a:f32,b:f32,wid:f32)-> vec3f{
let q=clamp(a/wid,-1.,1.);
let pr=1.-q*q;
let ph=b*3.14159265;
let cr=.5+.5*cos(ph);
let h=pr*(.25+.75*cr);
return vec3f(h,-2.*q/wid*(.25+.75*cr)*step(abs(a),wid),-pr*.75*.5*3.14159265*sin(ph));
}
fn x13texcover_wander(uv:vec2f)-> vec2f{
let q=uv/x13texcover_T;
let wob=vec2f(x13texcover_n(q*6.,vec2i(6),1u),x13texcover_n(q*6.,vec2i(6),2u))-.5;
return uv+wob*.0022+(vec2f(x13texcover_n(q*2.,vec2i(2),14u),x13texcover_n(q*2.,vec2i(2),15u))-.5)*.008;
}
fn x13texcover_rip(uv:vec2f,t:f32)-> TxD{
var d=tx_d();
let g=.00635;let yp=g/8.;let q=uv/x13texcover_T;let p=x13texcover_wander(uv);let y=p/yp;
let kw=x13texcover_k(yp*1.6,t);
var tone=.0;var sl=vec2f(.0);var h=.0;var cav=.0;var ro=.0;
let kr=x13texcover_k(.0026,t);
if(kr > .0){
let p2=p+(vec2f(x13texcover_n(q*10.,vec2i(10),18u),x13texcover_n(q*10.,vec2i(10),19u))-.5)*.0012;
let r=p2/g;let rc=floor(r);let rf=(r-rc-.5)*g;
let ri=x13texcover_w(vec2i(rc),vec2i(20));
let rw=max(.0004,t*.6);
let amp=.0004/rw;
let va=x13texcover_r(vec2i(ri.x,1),11u);let vb=x13texcover_r(vec2i(ri.y,2),12u);
let ua=rf.x/rw;let ub=rf.y/rw;
let pa=exp(-ua*ua*1.6);let pb=exp(-ub*ub*1.6);
let over=f32((ri.x+ri.y)& 1);
let near=exp(-dot(rf,rf)/(rw*rw*3.));
let ma=pa*(1.-.6*near*over);let mb=pb*(1.-.6*near*(1.-over));
let crimp=.8+.2*cos(y.y*3.14159)*kw;let crimp2=.8+.2*cos(y.x*3.14159)*kw;
let va2=x13texcover_n(vec2f(f32(ri.x)*1.7+.3,q.y*5.),vec2i(64,5),16u);let vb2=x13texcover_n(vec2f(q.x*5.,f32(ri.y)*1.7+.3),vec2i(5,64),17u);
let ka=(.1+1.3*smoothstep(.3,.8,va2))*(.5+.8*va.x)*crimp;let kb2=(.1+1.3*smoothstep(.3,.8,vb2))*(.5+.8*vb.x)*crimp2;
sl+=vec2f(-3.2*ua*ma*ka,-3.2*ub*mb*kb2)*.2*kr*amp;
let rib=max(ma*ka,mb*kb2);
let ga=exp(-(abs(ua)-1.5)*(abs(ua)-1.5)*2.);let gb=exp(-(abs(ub)-1.5)*(abs(ub)-1.5)*2.);
let gr=max(ga*ka,gb*kb2);
h+=rib*.00018*kr;
tone+=(rib*.03-gr*.065)*kr*amp;
cav+=gr*.06*kr*amp;
ro-=rib*.08*kr;
}
d.color=vec3f(1.+tone);d.height=h;d.slope=sl;d.rough=ro;d.cavity=1.-cav;
return d;
}
fn x13texcover_ortho(uv:vec2f,t:f32)-> TxD{
var d=tx_d();
let g=.00635;let yp=g/6.;
let q=uv/x13texcover_T;
let p=x13texcover_wander(uv);
let y=p/yp;let c=floor(y);let fr=y-c-.5;
let ci=x13texcover_w(vec2i(c),vec2i(120));
let kw=x13texcover_k(yp*2.,t);
var tone=.0;var sl=vec2f(.0);var h=.0;var cav=.0;var ro=.0;
let ks=x13texcover_k(yp*2.5,t);
let hw=x13texcover_r(vec2i(ci.x,7),3u);let hf=x13texcover_r(vec2i(ci.y,9),4u);
let sw=x13texcover_n(vec2f(f32(ci.x)+.5,q.y*8.+hw.x*8.),vec2i(120,8),5u)-.5;
let sf=x13texcover_n(vec2f(q.x*8.+hf.x*8.,f32(ci.y)+.5),vec2i(8,120),6u)-.5;
let kb=x13texcover_k(.004,t);
let bw=x13texcover_n(vec2f(q.x*40.,q.y*3.),vec2i(40,3),7u)-.5;
let bf=x13texcover_n(vec2f(q.x*3.,q.y*40.),vec2i(3,40),8u)-.5;
tone+=(bw+bf)*.03*kb+((hw.y-.5)+(hf.y-.5)+sw+sf)*.06*ks;
if(kw > .0){
let par=f32((ci.x+ci.y)& 1);
let A=x13texcover_yarn(fr.x*2.,fr.y+par,.92+.2*sw+.1*hw.x);
let B=x13texcover_yarn(fr.y*2.,fr.x+1.-par,.92+.2*sf+.1*hf.x);
let top=A.x > B.x;
let hh=max(A.x,B.x);
let s2=select(vec2f(B.z,B.y*2.),vec2f(A.y*2.,A.z),top);
let kt=x13texcover_k(yp*.6,t);
let tw=select(sin((y.x*2.+fr.y*1.2)*6.2832),sin((y.y*2.+fr.x*1.2)*6.2832),top)*kt;
sl+=s2*.24*kw+tw*.07;
h+=hh*.00012*kw;
tone+=((hh-.62)*.32+select(-.02,.02,top)+tw*.035)*kw;
cav+=saturate(.6-hh)*.5*kw;
ro+=select(.04,-.04,top)*kw;
}
d.color*=(1.+tone);
d.height=h;d.slope=sl;d.rough=ro;d.cavity=1.-cav;
d.variance=.02*(1.-kw);
return d;
}
fn x13texcover_tape(uv:vec2f,t:f32)-> TxD{
var d=tx_d();
let q=uv/x13texcover_T;
let pu=x13texcover_T/128.;let pv=x13texcover_T/256.;
let y=uv/vec2f(pu,pv);let c=floor(y);let fr=y-c-.5;
let ci=x13texcover_w(vec2i(c),vec2i(128,256));
let k=x13texcover_k(pu*1.5,t);let kv=x13texcover_k(pv*1.5,t);
let hr=x13texcover_r(vec2i(ci.y,3),21u);let hp=x13texcover_r(vec2i(ci.x,4),23u);
let band=x13texcover_n(vec2f(q.x*4.,q.y*64.),vec2i(4,64),22u)-.5;
let kb=x13texcover_k(.0025,t);
let ph=(y.x*.5+f32((ci.y*3)& 3)*.25+hr.y*.15)*6.2832;
let fl=.5+.5*cos(ph);
let a=fr.y*2.;let pr=1.-a*a*.7;
let rp=y.x*6.2832+3.14159;
let rib=cos(rp)*(.7+.6*hp.x);
let hh=pr*(.5+.5*fl);
var tone=band*.07*kb+(hr.x-.5)*.06*kv;
tone+=(hh-.6)*.2*kv+rib*.06*k;
d.slope=vec2f(-sin(rp)*.3*k*(.7+.6*hp.x)-sin(ph)*.12*kv,-a*.3*kv);
d.height=(rib*.5*k+hh*kv)*.0001;
d.color=vec3f(1.+tone);
d.cavity=1.-.15*saturate(-rib)*k;
d.rough=-.06*rib*k;
d.variance=.02*(1.-k);
return d;
}
fn x13texcover_fib(uv:vec2f,N:i32,seed:u32,wid:f32,curl:f32)-> vec2f{
let y=uv/x13texcover_T*f32(N);let c0=vec2i(floor(y));
var best=vec2f(.0);
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let cc=c0+vec2i(i,j);let w=x13texcover_w(cc,vec2i(N));
let r=x13texcover_r(w,seed);let r2=x13texcover_r(w,seed+1u);
let e=y-(vec2f(cc)+.1+.8*r);
let an=r2.x*6.2832*.5+1.2*x13texcover_n((vec2f(w)+.5)/f32(N)*24.,vec2i(24),39u)*3.;let ax=vec2f(cos(an),sin(an));
let l=vec2f(dot(e,ax),dot(e,vec2f(-ax.y,ax.x)));
let rad=curl*(.6+.8*r2.y);
let q=l-vec2f(.0,rad);
let a=atan2(q.x,-q.y);
let span=min(1.05/rad,2.2)*(.6+.4*r.x);
let ac=clamp(a,-span,span);
let dd=length(q-vec2f(sin(ac),-cos(ac))*rad);
let s=ac/span;
let v=sqrt(saturate(1.-dd*dd/(wid*wid)))*(.55+.45*r.y)*(1.-.6*s*s);
if(v > best.x){best=vec2f(v,r2.y);}
}}
return best;
}
fn x13texcover_pileH(uv:vec2f,t:f32)-> vec3f{
let q=uv/x13texcover_T;
let mat_=smoothstep(.45,.75,x13texcover_n(q*12.,vec2i(12),31u)*.65+x13texcover_n(q*40.,vec2i(40),32u)*.35);
let kt=x13texcover_k(.005,t);
let A=x13texcover_fib(uv,40,33u,max(.3,t/(x13texcover_T/40.)),2.5);
var h=A.x*kt;var tn=(A.x-.62)*.3*kt+(A.y-.5)*.12*kt*step(.01,A.x);
let k=x13texcover_k(.003,t);
if(k > .0){
let B=x13texcover_fib(uv+.013,64,35u,.22,1.8);
let C=x13texcover_fib(uv+.051,64,37u,.2,3.);
let f=max(B.x,C.x*.9);
let kk=k*(1.-.4*mat_);
h+=f*.8*kk;tn+=((f-.42)*.62+(select(C.y,B.y,B.x > C.x)-.5)*.16*step(.01,f))*kk;
}
return vec3f(h*(1.-.5*mat_),tn-.08*(mat_-.3),mat_);
}
fn x13texcover_pile(uv:vec2f,t:f32)-> TxD{
var d=tx_d();
let e=max(t,.00015);
var a=vec3f(.0);var b=.0;var c=.0;
for(var j=0;j < 3;j++){let v=x13texcover_pileH(uv+vec2f(f32(j==1),f32(j==2))*e,t);if(j==0){a=v;}else if(j==1){b=v.x;}else{c=v.x;}}
d.color=vec3f(1.+a.y);
d.height=a.x*.0004;
d.slope=clamp((vec2f(b,c)-a.x)/e*.00035,vec2f(-.8),vec2f(.8));
d.rough=.1;
d.variance=.03*(1.-x13texcover_k(.0022,t));
return d;
}
fn detail(uv:vec2f,texel:f32,layer:u32)-> TxD{
var d:TxD;var m=1.;var z=.0016;
switch layer{
case 1u:{d=x13texcover_tape(uv,texel);m=1.0230;}
case 2u:{d=x13texcover_pile(uv,texel);m=1.0000;z=.005;}
default:{d=x13texcover_ortho(uv,texel);m=1.0240;z=.0021;
let r=x13texcover_rip(uv,texel);let kr=.6000*(.3+1.*smoothstep(.3,.75,x13texcover_n(uv/x13texcover_T*4.,vec2i(4),93u)));
d.slope+=r.slope*kr;d.color+=(r.color-1.)*kr;}
}
d.color=vec3f(d.color.g*(.6+.4*d.cavity)*mix(1.,m,x13texcover_k(z,texel)));
return d;
}
`;
const SEWN = `const x13texcover_T=.127;
fn x13texcover_fold(l:vec2f,L:f32,wd:f32,bow:f32,root:f32)-> vec2f{
let s=l.x/L;
if(s <=.0 || s >=1.){return vec2f(.0);}
let env=mix(smoothstep(.0,.35,s),smoothstep(.0,.12,s),root)*pow(1.-s,1.1)*1.6;
let amp=min(env,1.);
let w=wd*(.5+.5*amp);
let u=(l.y-bow*L*sin(s*3.14159))/w;
if(abs(u)> 6.){return vec2f(.0);}
let wa=mix(1.8,1.1,smoothstep(-.8,.8,u));
let a=exp(-(u/wa)*(u/wa));
let ub=(u-1.6)/1.;let b=exp(-ub*ub);
return vec2f((a-.45*b)*amp,b*amp);
}
fn x13texcover_rot(v:vec2f,a:f32)-> vec2f{let c=cos(a);let s=sin(a);return vec2f(c*v.x+s*v.y,c*v.y-s*v.x);}
fn x13texcover_crk(q:vec2f,N:i32,seed:u32,dens:f32)-> vec2f{
let y=q*f32(N);let c0=vec2i(floor(y));
var o=vec2f(.0);
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let cc=c0+vec2i(i,j);let w=x13texcover_w(cc,vec2i(N));
let r=x13texcover_r(w,seed);let r2=x13texcover_r(w,seed+1u);
if(r2.x > dens){continue;}
let e=y-(vec2f(cc)+.35+.3*r);
if(dot(e,e)> 1.8){continue;}
let an=x13texcover_n((vec2f(w)+.5)/f32(N)*3.,vec2i(3),40u)*7.+(r2.y-.5)*1.4;
let r3=x13texcover_r(w,seed+2u);let r4=x13texcover_r(w,seed+3u);
let L=1.4+.5*r3.x;let wd=.17+.08*r3.y;
let sg=select(-1.,1.,r4.x > .5);
let bow=(.08+.08*r4.y)*select(1.,-1.,r.x > .5);
var l=x13texcover_rot(e,an)+vec2f(L*.5,bow*L*.6);
let amp=.6+.4*fract(r2.x*5.1);
var f=x13texcover_fold(l*vec2f(1.,sg),L,wd,bow*sg,.0);
for(var m=0;m < 2;m++){
let s=x13texcover_r(w*4+vec2i(m,0),seed+4u);
let at=.3+.25*f32(m)+.12*s.x;
let o2=vec2f(at*L,bow*L*sin(at*3.14159));
let side=select(-1.,1.,(m & 1)==0)*sg;
let tg=atan(bow*3.14159*cos(at*3.14159));
let bl=x13texcover_rot(l-o2,tg+side*(.3+.3*s.y));
let g=x13texcover_fold(bl*vec2f(1.,sg),L*(.3+.25*s.y),wd*.8,-side*sg*.06,1.)*.7;
f=vec2f(f.x+g.x*(1.-.7*saturate(abs(f.x))),max(f.y,g.y));
}
o+=f*amp*(1.-smoothstep(.9,1.34,length(e)));
}}
return o;
}
fn x13texcover_crH(uv:vec2f,t:f32)-> vec2f{
let q=uv/x13texcover_T;
let k=x13texcover_k(.008,t);let k2=x13texcover_k(.004,t);
var A=x13texcover_crk(q,3,41u,.8)*k;
if(k2 > .0){A+=x13texcover_crk(q+.37,5,47u,.25)*k2*.4;}
return A;
}
struct x13texcover_S{row:vec4f,rw:f32,pk:vec4f,h:f32,tone:f32,ink:f32,mid:f32};
fn x13texcover_row(S:ptr<function,x13texcover_S>,s:f32,d:f32,pitch:f32,w:f32,str:f32){
if(str > .01 && abs(d)< abs((*S).row.y)){(*S).row=vec4f(s,d,pitch,str);(*S).rw=w;}
}
fn x13texcover_pk(S:ptr<function,x13texcover_S>,s:f32,d:f32,str:f32,seed:f32){
if(str > .01 && d > .0 && d <(*S).pk.y){(*S).pk=vec4f(s,d,seed,str);}
}
fn x13texcover_g(u:f32)-> f32{return exp(-u*u);}
fn x13texcover_stitch(S:ptr<function,x13texcover_S>,t:f32)-> f32{
let R=(*S).row;let s=R.x;let d=R.y;let pitch=R.z;let str=R.w;let w=(*S).rw;
if(abs(d)> 6. || str <=.0){return .0;}
let q=s/pitch;let id=floor(q);let u=q-id;
let r=x13texcover_r(vec2i(i32(id),17),51u);
let k=1.-smoothstep(.2,.5,t/pitch);
let e=(u-.5)*2.;
let dd=d-(r.x-.5)*.2-e*.18;
let dive=saturate((1.-abs(e)/.95)*4.);
let hw=w*(.75+.25*dive)*(.94+.12*r.x);
let aa=max(t*.6,.05);
let line=saturate((w+aa-abs(d))/(2.*aa))*min(1.,w/aa)*.85;
let th=mix(line,(1.-smoothstep(hw-aa,hw+aa,abs(dd)))*smoothstep(.0,.35,dive),k)*str;
let hx=(fract(q+.5)-.5)*pitch;
let hole=(1.-smoothstep(w*.4,w*1.+aa,length(vec2f(hx,d*1.1))))*(1.-th)*k*str;
let a=clamp(dd/max(hw,.01),-1.,1.);
let tw=sin((s/(w*2.2)+a*.5)*6.2832)*(1.-smoothstep(.4,1.,t/w));
let ch=x13texcover_g(d/max(2.,t));
let dm=exp(-(hx*hx*.7+d*d)/1.6)*k;
let dim=(.6*ch+.4*dm)*str*(1.-.6*th);
(*S).tone+=th*(.12*tw-.2*(1.-dive)*k)-.22*dim-.4*hole;
(*S).h+=th*(1.-a*a)*(.6+.15*tw)*(.3+.7*dive)-(1.3*ch+.5*dm)*str;
return th;
}
fn x13texcover_puck(S:ptr<function,x13texcover_S>,t:f32){
let P=(*S).pk;let s=P.x;let d=P.y;
if(P.w <=.0){return;}
let grp=smoothstep(.3,.6,x13texcover_n(vec2f(s/80.,P.z*3.7),vec2i(4096),61u));
let k=grp*P.w*(1.-smoothstep(1.5,4.,t))*1.;
if(k <=.01){return;}
let G=17.;let c0=floor(s/G);
for(var j=-1;j <=1;j++){
let c=c0+f32(j);let ci=vec2i(i32(c),i32(P.z));
let r=x13texcover_r(ci,62u);let r2=x13texcover_r(ci,63u);
let len=16.+22.*r.y*r.y;let e=d/len;
if(r2.x < .35 || e >=1.){continue;}
let lean=(r2.y-.5)*.8;let bw=(fract(r.x*9.7)-.5)*16.;
let env=smoothstep(.0,.2,e)*(1.-e)*(1.-.3*e);
let w=max((3.+2.5*r2.x)*(.45+.9*env),t*.8);
let u=(s-(c+.1+.8*r.x)*G-lean*d-bw*e*e)/w;
let amp=env*(.5+.5*r2.x)*k;
let f=(x13texcover_g(u)-.65*x13texcover_g((u-1.4)*1.2))*amp;
(*S).h+=f*w*.6;(*S).tone+=f*.09;
}
}
fn x13texcover_lip(S:ptr<function,x13texcover_S>,d:f32,t:f32,k:f32){
if(abs(d)> 16.){return;}
let w=max(1.4,t*.8);let g=x13texcover_g(d/w);
let w2=max(3.,t);let l=x13texcover_g((d-4.5)/w2);
(*S).h+=(l*w2*.7-g*w*.9)*k;
(*S).tone+=(.12*l-.36*g-.12*exp(-max(-d,.0)/5.)*step(d,.0)*(1.-smoothstep(8.,14.,-d)))*k;
}
fn x13texcover_rb(p:vec2f,h:vec2f,r:f32)-> f32{let q=abs(p)-h+r;return length(max(q,vec2f(.0)))+min(max(q.x,q.y),.0)-r;}
fn x13texcover_frame(S:ptr<function,x13texcover_S>,c:vec2f,h:vec2f,cross_:bool,pitch:f32,w:f32){
let e=x13texcover_rb(c,h,.0);let hz=(h.y-abs(c.y))<(h.x-abs(c.x));
x13texcover_row(S,select(c.y,c.x,hz),e,pitch,w,1.);
if(cross_ && e < .0){
let d1=(c.x-c.y)*.7071;let d2=(c.x+c.y)*.7071;
x13texcover_row(S,d2,d1,pitch,w,1.);x13texcover_row(S,d1,d2,pitch,w,1.);
}
}
fn x13texcover_placed(p:vec2f,A:vec4f,B:vec4f)-> vec2f{
let e=A.zw-A.xy;let L=length(e);let u=e/L;let q=p-A.xy;
let l=vec2f(dot(q,u),dot(q,vec2f(-u.y,u.x)));
if(l.x < .0 || l.x > L*1.3 || abs(l.y)> L*.6+B.x*5.){return vec2f(.0);}
let r=B.z;let r2=fract(r*7.31);let wd=B.x*1.;
let bow=(.07+.07*r2)*select(-1.,1.,r > .5);
var f=x13texcover_fold(l,L,wd,bow,.4);
for(var m=0;m < 2;m++){
let at=.3+.25*f32(m)+.1*r2;let side=select(-1.,1.,(m==0)==(r > .5));
let ph=at*3.14159;
let an=atan(bow*3.14159*cos(ph))+side*(.4+.25*r);
let g=x13texcover_fold(x13texcover_rot(l-vec2f(at*L,bow*L*sin(ph)),an),L*(.5-.12*f32(m)),wd*.8,-side*.1,1.)*.75;
f=vec2f(f.x+g.x*(1.-.7*saturate(abs(f.x))),max(f.y,g.y));
}
return f*vec2f(B.y,B.y/3.);
}
fn x13texcover_creases(S:ptr<function,x13texcover_S>,p:vec2f,t:f32){
let q=p*.001;
let km=(*S).mid*1.*(.6+.7*smoothstep(.3,.7,x13texcover_n(q*9.,vec2i(4096),91u)));
if(km < .02){return;}
let A=x13texcover_crH(q*.45+.31,t*.00045);
(*S).h+=A.x*7.*km;(*S).tone+=(.06*A.x-.07*A.y)*km;
let grp=smoothstep(.55,.75,x13texcover_n(q*11.,vec2i(4096),85u));
if(grp > .0){
let mq=mat2x2f(.8,.6,-.6,.8)*p;
let halo=smoothstep(.35,.85,x13texcover_n(mq/vec2f(26.,12.),vec2i(4096),90u))*(.6+.4*x13texcover_n(mq/vec2f(8.,2.5),vec2i(4096),92u));
(*S).tone-=.13*halo*grp*1.;
}
}
fn x13texcover_open(d:vec3f)-> f32{
let az=abs(atan2(d.x,d.z));
let qt=asin(clamp(d.y*.682+d.z*-.73135-.16*d.x*d.x,-1.,1.))*.165;
let qs=(az-1.32645-.1*max(-d.y,.0))*sqrt(max(1.-d.y*d.y,.05))*.165;
let q=vec2f(qt,qs)+.05;
return length(max(q,vec2f(.0)))+min(max(q.x,q.y),.0)-.05;
}
fn x13texcover_pack(S:ptr<function,x13texcover_S>,a:vec2f,layer:f32,t:f32)-> vec2f{
var p=a;var undo=1.;
for(var n=0u;n < 14u;n++){
let H0=tx_layout(n*3u);let H1=tx_layout(n*3u+1u);
if(H1.w !=layer || any(a < H0.xy)|| any(a > H0.zw)){continue;}
let H2=tx_layout(n*3u+2u);
p=H1.xy+(a-H0.xy)*H1.z;(*S).mid=H2.z;
if(n==0u){(*S).mid*=1.-smoothstep(345.,375.,p.y);}if(n==3u){(*S).mid*=1.-smoothstep(-80.,-50.,p.y);}
let i0=u32(H2.x);let i1=i0+u32(H2.y)*3u;
var covered=false;
for(var i=i0;i < i1;i+=3u){
let A=tx_layout(i);let B=tx_layout(i+1u);
if(B.x==3.){let f=x13texcover_placed(p,A,B.yzww);(*S).h+=f.x*1.7;(*S).tone+=(.02*f.x-.1*f.y)*1.7;}
if(B.x !=1.){continue;}
let cs=vec2f(cos(B.y),sin(B.y));let q0=p-A.xy;let c=vec2f(dot(q0,cs),dot(q0,vec2f(-cs.y,cs.x)));let h=A.zw;
let sub=i32(B.z);
let e=x13texcover_rb(c,h,select(2.,B.w,sub==4 && c.y < .0));
(*S).mid=min((*S).mid,.2+.8*smoothstep(.0,25.,e));
if(e > 6.){continue;}
covered=covered || e < 3.;
if(sub <=2){
if(e < .0){(*S).mid=.0;let rb=sin(c.x*4.)*x13texcover_k(3.,t);(*S).h+=rb*.12;(*S).tone+=rb*.05;}
if(sub==1){x13texcover_frame(S,vec2f(c.x-sign(c.x)*(h.x-h.y*1.2),c.y),vec2f(h.y-4.),true,3.5,.5);}
else if(sub==2){if(abs(c.y)< h.y-1.5){x13texcover_row(S,c.y,c.x-h.x*.24,2.5,.7,1.);}}
else{x13texcover_row(S,c.x,abs(c.y)-(h.y-3.),4.,.5,.8);}
}else if(sub==3){(*S).mid=.0;
}else if(sub==4){
if(abs(c.x)< h.x-4.){x13texcover_row(S,c.x,c.y-(h.y-5.),4.5,.55,1.);}
if(c.y < h.y-14. && e < .0){let hz=(h.y-abs(c.y))<(h.x-abs(c.x));x13texcover_row(S,select(c.y,c.x,hz),e+9.,4.5,.55,1.);}
(*S).mid*=.4;
}else if(sub==7){
if(e <-3.){let u=(c.x+h.x)/B.w;x13texcover_row(S,c.y,(u-round(u))*B.w,5.,.55,1.);
let ch2=fract(u)-.5;(*S).h+=(.25-ch2*ch2)*B.w*.5;(*S).tone+=.06-.5*ch2*ch2;(*S).mid=.2;}
}else{
if(sub==5){x13texcover_frame(S,c,h-2.8,false,3.5,.45);}
(*S).mid*=.2;
if(e < .0 && t < 1.4){
let L0=tx_layout(i+2u);let fl=sign(B.w);
let lu=(vec2f(c.x*fl,c.y)/h)*.5+.5;
let v=tx_map(0u,(L0.xy+lu*L0.zw)/1024.);
let kk=(1.-smoothstep(.7,1.4,t))*select(1.,1.-smoothstep(-4.5,-3.5,e),sub !=8);
let aa=max(t*.6,.12);
let ink=saturate(.5-(.5-v.x)*3./(2.*aa))*abs(B.w)*kk;
undo=mix(1.,clamp(v.z/max(v.y,.1),1.,6.),kk)*(1.-ink);
}
}
}
if(!covered){
for(var i=i0;i < i1;i+=3u){
let A=tx_layout(i);let B=tx_layout(i+1u);
if(B.x !=.0){continue;}
let e=A.zw-A.xy;let L=length(e);let T=e/L;let q=p-A.xy;let al=dot(q,T);
let sg=sign(B.y);let o1=abs(B.y);let gap=abs(B.z);
let ds=dot(q,vec2f(-T.y,T.x))*sg;let d=ds-o1-gap*.5;
(*S).mid=min((*S).mid,.2+.8*smoothstep(6.,30.,length(vec2f(max(abs(d)-gap*.5,.0),max(max(-al,al-L),.0)))));
if(al <-2. || al > L+2.){continue;}
if(abs(d)> 45.){continue;}
let s=al+B.w;let C=tx_layout(i+2u);
let ok=select(smoothstep(-2.,1.,al),1.,C.x > .5)*select(smoothstep(-2.,1.,L-al),1.,C.y > .5);
x13texcover_row(S,s,d+gap*.5,5.,.62,ok);
if(gap > .0){x13texcover_row(S,s+1.7,d-gap*.5,5.,.62,ok);}
if(o1 > 10.){x13texcover_lip(S,ds-.5,t,ok);}else if(o1 > 6.){x13texcover_lip(S,.5-ds,t,ok);}
let sd=f32(n)+20.;
x13texcover_pk(S,s,d-gap*.5-1.,ok,sd);
x13texcover_pk(S,s,-ds-6.,ok*.7,sd+20.);
}
}
p+=f32(n)*173.;
break;
}
(*S).ink=undo;
return p;
}
fn x13texcover_helm(S:ptr<function,x13texcover_S>,a:vec2f,t:f32)-> vec2f{
if(a.y > 800.){
(*S).mid=.35;
let m=(a-vec2f(select(2.,180.,a.x > 179.),802.))*.6-vec2f(4.,66.);
if(a.x < 356.){
let e=m.x-40.-2.5*(1.-(m.y/60.)*(m.y/60.));let inY=1.-smoothstep(30.,58.,abs(m.y));
x13texcover_row(S,m.y,e-7.,4.5,.5,inY);x13texcover_lip(S,e,t,inY);
x13texcover_pk(S,m.y,e-9.,inY*.7,15.);
}
return a*.6;
}
let m=a*.625+vec2f(-320.,-190.);
let th=length(m)/165.;let e2=m/max(length(m),1e-4)*sin(th);let ca=cos(th);
let d=vec3f(e2.x,ca*.95534-e2.y*.29552,-ca*.29552-e2.y*.95534);
let rm=d*vec3f(154.5,167.5,164.5);
let ax=abs(rm.x);let sx=select(-1.,1.,rm.x >=.0);
let arc=atan2(-rm.z,rm.y)*180.;
let lam=asin(clamp(d.x,-1.,1.))*165.;
let hd=(x13texcover_open(d)-.02)*1000.;
let l2=140.-8.*smoothstep(.0,250.,arc);
if(hd < 60.){
let along=atan2(d.x,d.y*.97+d.z*.25)*165.;
x13texcover_row(S,along,hd-6.,5.,.55,1.);
x13texcover_row(S,along+2.,hd-11.,5.,.55,1.);
x13texcover_pk(S,along,hd-15.,1.,3.);
x13texcover_lip(S,16.5-hd,t,.7);
}
let on=smoothstep(15.,18.,hd);
let fc=arc-270.;let flapOn=1.-smoothstep(118.,132.,ax);
let gk=on*(1.-flapOn*(1.-smoothstep(10.,14.,abs(fc-8.))));
let s1=ax-70.;let s2=abs(lam)-l2;let first=abs(s1-5.)< abs(s2-4.);
let s=select(s2,s1,first);let w=select(9.,11.,first);
x13texcover_row(S,arc,s-3.2,5.,.55,gk);
x13texcover_lip(S,s+1.,t,gk*.6);
x13texcover_row(S,arc+1.7,s-w+2.6,5.,.55,gk);
x13texcover_pk(S,arc,s-w-1.,gk,5.+sx);
x13texcover_pk(S,arc,-s-2.,gk*.7,9.+sx);
if(flapOn > .0 && abs(fc-8.)< 50.){
x13texcover_row(S,lam,fc-18.,5.,.55,flapOn);
x13texcover_row(S,lam+1.,fc-3.,5.,.55,flapOn);
}
let pc=m-vec2f(280.*sx,55.36);let pr=length(pc);
if(pr < 90.){
let a4=atan2(pc.y,pc.x)*45.;
x13texcover_row(S,a4,pr-44.,5.,.55,on);
x13texcover_row(S,a4+2.,pr-39.,5.,.55,on);
x13texcover_pk(S,a4,pr-50.,on,13.);
}
for(var i=354u;i < 402u;i+=3u){
let f=x13texcover_placed(m,tx_layout(i),tx_layout(i+1u).yzww)*on;
(*S).h+=f.x*1.7;(*S).tone+=(.02*f.x-.1*f.y)*1.7;
}
(*S).mid=smoothstep(10.,30.,hd);
return m;
}
fn detail(uv:vec2f,texel:f32,layer:u32)-> TxD{
var d=tx_d();
var S:x13texcover_S;S.row=vec4f(.0,1e3,5.,.0);S.pk=vec4f(.0,40.,.0,.0);S.mid=1.;S.ink=1.;S.rw=.5;
let a=uv*1000.;var t=texel*1000.;var p=a;
if(layer < 2u){p=x13texcover_pack(&S,a,f32(layer),t);}
else if(layer==2u){t*=.625;p=x13texcover_helm(&S,a,t);}
else if(a.y < 900.){p=a+311.;}
else{
S.mid=.0;let y=a.y-900.;
if(y < 60.){x13texcover_row(&S,a.x,y-6.,5.,.55,1.);x13texcover_row(&S,a.x+1.7,y-11.,5.,.55,1.);x13texcover_lip(&S,y-1.5,t,.6);x13texcover_pk(&S,a.x,y-12.,.8,61.);}
else if(y < 80.){x13texcover_row(&S,a.x,y-70.,6.4,.65,1.);}
else{x13texcover_row(&S,a.x,y-90.,5.,.55,1.);}
}
let th=x13texcover_stitch(&S,t);
x13texcover_puck(&S,t);
x13texcover_creases(&S,p,t);
let tone=max(1.+S.tone+.015,.1)*S.ink;
d.color=vec3f(sqrt(tone*.5));
d.rough=th-.5;
d.height=S.h*.001*select(1.,1.6,layer==2u);
return d;
}
`;
const CODE = `var<private> x13texcover_m:vec4f;
var<private> x13texcover_u:vec3f;var<private> x13texcover_v:vec3f;
var<private> x13texcover_c:vec2f=vec2f(1.,.0);
var<private> x13texcover_sn:vec3f;var<private> x13texcover_st:vec3f;
fn x13texcover_keep(C:GwCloth,F:GwFrame)-> f32{
if(F.zone==5u || F.zone==7u){return 1.;}
x13texcover_c=vec2f(C.sd,C.along);
x13texcover_sn=gw_out(F.cs,C.tu*C.sn.x+C.tv*C.sn.y);x13texcover_st=gw_out(F.cs,C.tv*C.sn.x-C.tu*C.sn.y);
return .0;
}
fn x13texcover_chart(q:vec2f,l:f32,k:f32,u:vec3f,v:vec3f){x13texcover_m=vec4f(q*1.024,l,k);x13texcover_u=u;x13texcover_v=v;}
fn x13texcover_apply(o0:MkOut,i:MkIn,V:vec3f,x:MkExtra,F:GwFrame,kind:u32,f:f32)-> MkOut{
var o=o0;let zn=F.zone;
if(!(kind==2u || kind==13u || kind==7u)|| zn==5u || zn==7u){return o;}
let la=length(i.dpx);let lb=length(i.dpy);
let fw=max(min(la,lb),max(la,lb)*.25);
if(fw > .006){return o;}
let mode=(x.user.x >> 18u)& 63u;let kd=kind;
let uv=vec2f(i.uv.x,select(i.uv.y,i.uv.y+512.,i.uv.y <-256.));
if((kd==2u && mode==7u)||(kd==7u && mode==2u)){return o;}
let p=F.p;let an=abs(F.n);
let Tg=i.tangent;let Bg=cross(i.ng,Tg)*select(1.,-1.,dot(cross(i.ng,Tg),i.btan)< .0);
var U=vec3f(1.,.0,.0);var W=vec3f(.0,1.,.0);var q=p.xy;
if(an.x > an.y && an.x > an.z){q=p.zy;U=vec3f(.0,.0,1.);}else if(an.y > an.z){q=p.xz;W=vec3f(.0,.0,1.);}
if(zn==3u && mode==3u){
let r=p-vec3f(.0,.145,.01);
let rr=max(length(r.yz),.01);q=vec2f(atan2(r.x,rr)*.16,atan2(-r.z,r.y)*.17);
W=normalize(vec3f(.0,r.z,-r.y)+1e-5);U=normalize(vec3f(rr,-r.x*r.yz/rr));
}
U=gw_out(F.cs,U);W=gw_out(F.cs,W);
var layer=0u;var ks=select(.8,.25,zn==3u && mode==1u);var sc=select(1.,1.6,x13texcover_m.z > 1.5);
var M=x13texcover_m;var su=x13texcover_u;var sv=x13texcover_v;
var st=vec3f(uv.x+uv.y,i.edge*1000.-3.,-1.);
if(kd==7u || mode==6u){
M.w=.0;su=vec3f(.0);sv=su;
if(kd==7u && mode==1u){layer=2u;ks=.85;}
else{
layer=1u;ks=1.;q=uv;U=Tg;W=Bg;
if(kd==7u){q=uv.yx;U=Bg;W=Tg;st.z=90.;}
else{
let d1=select(1.,uv.y-.006-x.extra.x,x.extra.z > .5);let d2=i.edge-x.extra.y;
let s1=select(-1.,1.,abs(d1)< abs(d2));
st=vec3f(uv.x+s1*.002,select(d2,d1,s1 > .0)*1000.,70.);su=Tg;sv=Bg*s1;
}
}
}else if(M.w <=.0){
if(x13texcover_c.x < .055){st=vec3f(x13texcover_c.y,x13texcover_c.x*1000.,.0);su=x13texcover_st;sv=x13texcover_sn;}
else{M=vec4f(abs(fract(q*.6)*2.-1.)*.83+.02,3.,1.);su=U;sv=W;}
}
if(st.z >=.0 && abs(st.y)< select(8.,58.,st.z==.0)){M=vec4f(fract(st.x),(900.5+st.z+st.y)*.001,3.,1.);sc=1.;}
let gx=vec2f(fw,.0);
var tone=1.;var th=.0;var g3=vec3f(.0);
if(M.w > .0){
let C=tx_streamLayer(TX_texcover_sewn,M.xy,u32(M.z),gx*sc,gx.yx*sc);
tone=mix(1.,C.color.g*C.color.g*2.,M.w);th=saturate(C.rough+.5)*M.w;
g3=-(su*C.n.x+sv*C.n.y)*(M.w/max(C.n.z,.4));
}
var ro=-.15*th;
let far=select(.0012,.0025,layer==2u);
if(fw < far){
if(layer==0u){q+=sin(q.yx*vec2f(23.,19.)+sin(q*12.)*2.)*.004+clamp(vec2f(dot(g3,U),dot(g3,W)),vec2f(-.4),vec2f(.4))*.002;}
let D=tx_streamLayer(TX_texcover_cloth,q+f32(F.vr)*.037,layer,vec2f(dot(i.dpx,U),dot(i.dpx,W)),vec2f(dot(i.dpy,U),dot(i.dpy,W)));
ks*=(1.-.85*th)*(1.-smoothstep(far*.7,far,fw));
g3-=(U*D.n.x+W*D.n.y)*(ks/max(D.n.z,.4));
tone*=1.+(D.color.g-1.)*1.*ks;ro+=D.rough*ks;
}
let k=(1.-smoothstep(.003,.006,fw))*(1.-saturate(o.s.metal*4.));
let n0=i.ng;let toW=transpose(x.toWorld);
let L=normalize(toW*normalize(OF.sun.xyz));
let nl=dot(n0,L);let lit=smoothstep(-.05,.3,nl);
let gm=(g3-n0*dot(g3,n0))*k;
var fl=V*.35-L-normalize(toW*gr_up)*.6+vec3f(.3,.3,.4);
fl=normalize(fl-n0*dot(fl,n0)*.7);
let nr=normalize(n0-gm);let tn=dot(nr,L)-nl;
let sh=mix((dot(nr,fl)-dot(n0,fl))*1.6,tn*1.5,lit);
var c=o.s.albedo*mix(1.,tone,k)*exp2(.6*sh/sqrt(.6*.6+sh*sh)+.045*k);
c*=mix(vec3f(1.),vec3f(.72,.64,.50),th*.9*k);
let gn=gm*.85*mix(.5,1.,smoothstep(.05,.5,nl));
if(layer==2u){o.s.n=n0;o.s.sheen=.1;o.s.f0=.015;c*=vec3f(1.05,1.02,.9);o.s.rough=1.;}
else{o.s.rough=clamp(o.s.rough+ro*k,.3,1.);}
var nn=normalize(o.s.n-gn*(.8/sqrt(.64+dot(gn,gn))));
o.s.n=normalize(nn+V*max(.03-dot(nn,V),.0));
o.s.albedo=saturate(c);
o.selfShadow=max(o.selfShadow,saturate(-tn)*.35*lit);
return o;
}
`;
const SEWN3 = `const x13texcover_MID=${MID.toFixed(3)};
fn x13texcover_enc(v:f32)-> f32{return select(.8+(v-1.6)/2.4*.2,v*.5,v < 1.6)*2.;}
const x13texcover_T=.127;
fn x13texcover_fold(l:vec2f,L:f32,wd:f32,bow:f32,root:f32)-> vec2f{
let s=l.x/L;
if(s <=.0 || s >=1.){return vec2f(.0);}
let env=mix(smoothstep(.0,.35,s),smoothstep(.0,.12,s),root)*pow(1.-s,1.1)*1.6;
let amp=min(env,1.);
let w=wd*(.5+.5*amp);
let u=(l.y-bow*L*sin(s*3.14159))/w;
if(abs(u)> 6.){return vec2f(.0);}
let wa=mix(1.8,1.1,smoothstep(-.8,.8,u));
let a=exp(-(u/wa)*(u/wa));
let ub=(u-1.6)/1.;let b=exp(-ub*ub);
return vec2f((a-.45*b)*amp,b*amp);
}
fn x13texcover_rot(v:vec2f,a:f32)-> vec2f{let c=cos(a);let s=sin(a);return vec2f(c*v.x+s*v.y,c*v.y-s*v.x);}
fn x13texcover_crk(q:vec2f,N:i32,seed:u32,dens:f32)-> vec2f{
let y=q*f32(N);let c0=vec2i(floor(y));
var o=vec2f(.0);
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let cc=c0+vec2i(i,j);let w=x13texcover_w(cc,vec2i(N));
let r=x13texcover_r(w,seed);let r2=x13texcover_r(w,seed+1u);
if(r2.x > dens){continue;}
let e=y-(vec2f(cc)+.35+.3*r);
if(dot(e,e)> 1.8){continue;}
let an=x13texcover_n((vec2f(w)+.5)/f32(N)*3.,vec2i(3),40u)*7.+(r2.y-.5)*1.4;
let r3=x13texcover_r(w,seed+2u);let r4=x13texcover_r(w,seed+3u);
let L=1.4+.5*r3.x;let wd=.17+.08*r3.y;
let sg=select(-1.,1.,r4.x > .5);
let bow=(.08+.08*r4.y)*select(1.,-1.,r.x > .5);
var l=x13texcover_rot(e,an)+vec2f(L*.5,bow*L*.6);
let amp=.6+.4*fract(r2.x*5.1);
var f=x13texcover_fold(l*vec2f(1.,sg),L,wd,bow*sg,.0);
for(var m=0;m < 2;m++){
let s=x13texcover_r(w*4+vec2i(m,0),seed+4u);
let at=.3+.25*f32(m)+.12*s.x;
let o2=vec2f(at*L,bow*L*sin(at*3.14159));
let side=select(-1.,1.,(m & 1)==0)*sg;
let tg=atan(bow*3.14159*cos(at*3.14159));
let bl=x13texcover_rot(l-o2,tg+side*(.3+.3*s.y));
let g=x13texcover_fold(bl*vec2f(1.,sg),L*(.3+.25*s.y),wd*.8,-side*sg*.06,1.)*.7;
f=vec2f(f.x+g.x*(1.-.7*saturate(abs(f.x))),max(f.y,g.y));
}
o+=f*amp*(1.-smoothstep(.9,1.34,length(e)));
}}
return o;
}
fn x13texcover_crH(uv:vec2f,t:f32)-> vec2f{
let q=uv/x13texcover_T;
let k=1.-smoothstep(.0025,.0045,t);let k2=x13texcover_k(.004,t);
var A=x13texcover_crk(q,3,41u,.8)*k;
if(k2 > .0){A+=x13texcover_crk(q+.37,5,47u,.25)*k2*.4;}
return A;
}
struct x13texcover_S{row:vec4f,rw:f32,pk:vec4f,h:f32,tone:f32,ink:f32,mid:f32};
fn x13texcover_row(S:ptr<function,x13texcover_S>,s:f32,d:f32,pitch:f32,w:f32,str:f32){
if(str > .01 && abs(d)< abs((*S).row.y)){(*S).row=vec4f(s,d,pitch,str);(*S).rw=w;}
}
fn x13texcover_pk(S:ptr<function,x13texcover_S>,s:f32,d:f32,str:f32,seed:f32){
if(str > .01 && d > .0 && d <(*S).pk.y){(*S).pk=vec4f(s,d,seed,str);}
}
fn x13texcover_g(u:f32)-> f32{return exp(-u*u);}
fn x13texcover_stitch(S:ptr<function,x13texcover_S>,t:f32)-> f32{
let R=(*S).row;let s=R.x;let d=R.y;let pitch=R.z;let str=R.w;let w=(*S).rw;
if(abs(d)> 6. || str <=.0){return .0;}
let q=s/pitch;let id=floor(q);let u=q-id;
let r=x13texcover_r(vec2i(i32(id),17),51u);
let k=1.-smoothstep(.2,.5,t/pitch);
let e=(u-.5)*2.;
let dd=d-(r.x-.5)*.2-e*.18;
let dive=saturate((1.-abs(e)/.95)*4.);
let hw=w*(.75+.25*dive)*(.94+.12*r.x);
let aa=max(t*.6,.05);
let line=saturate((w+aa-abs(d))/(2.*aa))*min(1.,w/aa)*.85;
let th=mix(line,(1.-smoothstep(hw-aa,hw+aa,abs(dd)))*smoothstep(.0,.35,dive),k)*str;
let hx=(fract(q+.5)-.5)*pitch;
let hole=(1.-smoothstep(w*.4,w*1.+aa,length(vec2f(hx,d*1.1))))*(1.-th)*k*str;
let a=clamp(dd/max(hw,.01),-1.,1.);
let tw=sin((s/(w*2.2)+a*.5)*6.2832)*(1.-smoothstep(.4,1.,t/w));
let ch=x13texcover_g(d/max(2.,t));
let dm=exp(-(hx*hx*.7+d*d)/1.6)*k;
let dim=(.6*ch+.4*dm)*str*(1.-.6*th);
(*S).tone+=th*(.12*tw-.2*(1.-dive)*k)-.22*dim-.4*hole;
(*S).h+=th*(1.-a*a)*(.6+.15*tw)*(.3+.7*dive)-(1.3*ch+.5*dm)*str;
return th;
}
fn x13texcover_puck(S:ptr<function,x13texcover_S>,t:f32){
let P=(*S).pk;let s=P.x;let d=P.y;
if(P.w <=.0){return;}
let grp=smoothstep(.3,.6,x13texcover_n(vec2f(s/80.,P.z*3.7),vec2i(4096),61u));
let k=grp*P.w*(1.-smoothstep(1.,2.5,t))*.6;
if(k <=.01){return;}
let G=17.;let c0=floor(s/G);
for(var j=-1;j <=1;j++){
let c=c0+f32(j);let ci=vec2i(i32(c),i32(P.z));
let r=x13texcover_r(ci,62u);let r2=x13texcover_r(ci,63u);
let len=16.+22.*r.y*r.y;let e=d/len;
if(r2.x < .35 || e >=1.){continue;}
let lean=(r2.y-.5)*.8;let bw=(fract(r.x*9.7)-.5)*16.;
let env=smoothstep(.0,.2,e)*(1.-e)*(1.-.3*e);
let w=max((3.+2.5*r2.x)*(.45+.9*env),t*.8);
let u=(s-(c+.1+.8*r.x)*G-lean*d-bw*e*e)/w;
let amp=env*(.5+.5*r2.x)*k;
let f=(x13texcover_g(u)-.65*x13texcover_g((u-1.4)*1.2))*amp;
(*S).h+=f*w*.6;(*S).tone+=f*.09;
}
}
fn x13texcover_lip(S:ptr<function,x13texcover_S>,d:f32,t:f32,k:f32){
if(abs(d)> 16.){return;}
let w=max(1.4,t*.8);let g=x13texcover_g(d/w);
let w2=max(3.,t);let l=x13texcover_g((d-4.5)/w2);
(*S).h+=(l*w2*.7-g*w*.9)*k;
(*S).tone+=(.12*l-.36*g-.12*exp(-max(-d,.0)/5.)*step(d,.0)*(1.-smoothstep(8.,14.,-d)))*k;
}
fn x13texcover_rb(p:vec2f,h:vec2f,r:f32)-> f32{let q=abs(p)-h+r;return length(max(q,vec2f(.0)))+min(max(q.x,q.y),.0)-r;}
fn x13texcover_frame(S:ptr<function,x13texcover_S>,c:vec2f,h:vec2f,cross_:bool,pitch:f32,w:f32){
let e=x13texcover_rb(c,h,.0);let hz=(h.y-abs(c.y))<(h.x-abs(c.x));
x13texcover_row(S,select(c.y,c.x,hz),e,pitch,w,1.);
if(cross_ && e < .0){
let d1=(c.x-c.y)*.7071;let d2=(c.x+c.y)*.7071;
x13texcover_row(S,d2,d1,pitch,w,1.);x13texcover_row(S,d1,d2,pitch,w,1.);
}
}
fn x13texcover_placed(p:vec2f,A:vec4f,B:vec4f)-> vec2f{
let e=A.zw-A.xy;let L=length(e);let u=e/L;let q=p-A.xy;
let l=vec2f(dot(q,u),dot(q,vec2f(-u.y,u.x)));
if(l.x < .0 || l.x > L*1.3 || abs(l.y)> L*.6+B.x*5.){return vec2f(.0);}
let r=B.z;let r2=fract(r*7.31);let wd=B.x*1.;
let bow=(.07+.07*r2)*select(-1.,1.,r > .5);
var f=x13texcover_fold(l,L,wd,bow,.4);
for(var m=0;m < 2;m++){
let at=.3+.25*f32(m)+.1*r2;let side=select(-1.,1.,(m==0)==(r > .5));
let ph=at*3.14159;
let an=atan(bow*3.14159*cos(ph))+side*(.4+.25*r);
let g=x13texcover_fold(x13texcover_rot(l-vec2f(at*L,bow*L*sin(ph)),an),L*(.5-.12*f32(m)),wd*.8,-side*.1,1.)*.75;
f=vec2f(f.x+g.x*(1.-.7*saturate(abs(f.x))),max(f.y,g.y));
}
return f*vec2f(B.y,B.y/3.);
}
fn x13texcover_creases(S:ptr<function,x13texcover_S>,p:vec2f,t:f32){
let q=p*.001;
let km=(*S).mid*1.*(.6+.7*smoothstep(.3,.7,x13texcover_n(q*9.,vec2i(4096),91u)));
if(km < .02){return;}
let A=x13texcover_crH(q*.45+.31,t*.00045);
(*S).h+=A.x*4.9000*km;(*S).tone+=(.06*A.x-.07*A.y)*4.9000*km;
let grp=smoothstep(.55,.75,x13texcover_n(q*11.,vec2i(4096),85u));
if(grp > .0){
let mq=mat2x2f(.8,.6,-.6,.8)*p;
let halo=smoothstep(.35,.85,x13texcover_n(mq/vec2f(26.,12.),vec2i(4096),90u))*(.6+.4*x13texcover_n(mq/vec2f(8.,2.5),vec2i(4096),92u));
(*S).tone-=.13*halo*grp*1.;
}
}
fn x13texcover_open(d:vec3f)-> f32{
let az=abs(atan2(d.x,d.z));
let qt=asin(clamp(d.y*.682+d.z*-.73135-.16*d.x*d.x,-1.,1.))*.165;
let qs=(az-1.32645-.1*max(-d.y,.0))*sqrt(max(1.-d.y*d.y,.05))*.165;
let q=vec2f(qt,qs)+.05;
return length(max(q,vec2f(.0)))+min(max(q.x,q.y),.0)-.05;
}
fn x13texcover_pack(S:ptr<function,x13texcover_S>,a:vec2f,layer:f32,t:f32)-> vec2f{
var p=a;var undo=1.;
for(var n=0u;n < 14u;n++){
let H0=tx_layout(n*3u);let H1=tx_layout(n*3u+1u);
if(H1.w !=layer || any(a < H0.xy)|| any(a > H0.zw)){continue;}
let H2=tx_layout(n*3u+2u);
p=H1.xy+(a-H0.xy)*H1.z;(*S).mid=H2.z;
if(n==0u){(*S).mid*=1.-smoothstep(345.,375.,p.y);}if(n==3u){(*S).mid*=1.-smoothstep(-80.,-50.,p.y);}
let i0=u32(H2.x);let i1=i0+u32(H2.y)*3u;
var covered=false;
for(var i=i0;i < i1;i+=3u){
let A=tx_layout(i);let B=tx_layout(i+1u);
if(B.x==3.){let f=x13texcover_placed(p,A,B.yzww);(*S).h+=f.x*1.1900;(*S).tone+=(.02*f.x-.1*f.y)*1.1900;}
if(B.x !=1.){continue;}
let cs=vec2f(cos(B.y),sin(B.y));let q0=p-A.xy;let c=vec2f(dot(q0,cs),dot(q0,vec2f(-cs.y,cs.x)));let h=A.zw;
let sub=i32(B.z);
let e=x13texcover_rb(c,h,select(2.,B.w,sub==4 && c.y < .0));
(*S).mid=min((*S).mid,.2+.8*smoothstep(.0,25.,e));
if(e > 6.){continue;}
covered=covered || e < 3.;
if(sub <=2){
if(e < .0){(*S).mid=.0;let rb=sin(c.x*4.)*x13texcover_k(3.,t);(*S).h+=rb*.12;(*S).tone+=rb*.05;}
if(sub==1){x13texcover_frame(S,vec2f(c.x-sign(c.x)*(h.x-h.y*1.2),c.y),vec2f(h.y-4.),true,3.5,.5);}
else if(sub==2){if(abs(c.y)< h.y-1.5){x13texcover_row(S,c.y,c.x-h.x*.24,2.5,.7,1.);}}
else{x13texcover_row(S,c.x,abs(c.y)-(h.y-3.),4.,.5,.8);}
}else if(sub==3){(*S).mid=.0;
}else if(sub==4){
if(abs(c.x)< h.x-4.){x13texcover_row(S,c.x,c.y-(h.y-5.),4.5,.55,1.);}
if(c.y < h.y-14. && e < .0){let hz=(h.y-abs(c.y))<(h.x-abs(c.x));x13texcover_row(S,select(c.y,c.x,hz),e+9.,4.5,.55,1.);}
(*S).mid*=.4;
}else if(sub==7){
if(e <-3.){let u=(c.x+h.x)/B.w;x13texcover_row(S,c.y,(u-round(u))*B.w,5.,.55,1.);
let ch2=fract(u)-.5;(*S).h+=(.25-ch2*ch2)*B.w*.5;(*S).tone+=.06-.5*ch2*ch2;(*S).mid=.2;}
}else{
if(sub==5){x13texcover_frame(S,c,h-2.8,false,3.5,.45);}
(*S).mid*=.2;
if(e < .0 && t < 1.4){
let L0=tx_layout(i+2u);let fl=sign(B.w);
let lu=(vec2f(c.x*fl,c.y)/h)*.5+.5;
let v=tx_map(0u,(L0.xy+lu*L0.zw)/1024.);
let kk=(1.-smoothstep(.7,1.4,t))*select(1.,1.-smoothstep(-4.5,-3.5,e),sub !=8);
let aa=max(t*.6,.12);
let ink=saturate(.5-(.5-v.x)*3./(2.*aa))*abs(B.w)*kk;
undo=mix(1.,clamp(v.z/max(v.y,.1),1.,6.),kk)*(1.-ink);
}
}
}
if(!covered){
for(var i=i0;i < i1;i+=3u){
let A=tx_layout(i);let B=tx_layout(i+1u);
if(B.x !=.0){continue;}
let e=A.zw-A.xy;let L=length(e);let T=e/L;let q=p-A.xy;let al=dot(q,T);
let sg=sign(B.y);let o1=abs(B.y);let gap=abs(B.z);
let ds=dot(q,vec2f(-T.y,T.x))*sg;let d=ds-o1-gap*.5;
(*S).mid=min((*S).mid,.2+.8*smoothstep(6.,30.,length(vec2f(max(abs(d)-gap*.5,.0),max(max(-al,al-L),.0)))));
if(al <-2. || al > L+2.){continue;}
if(abs(d)> 45.){continue;}
let s=al+B.w;let C=tx_layout(i+2u);
let ok=select(smoothstep(-2.,1.,al),1.,C.x > .5)*select(smoothstep(-2.,1.,L-al),1.,C.y > .5);
x13texcover_row(S,s,d+gap*.5,5.,.62,ok);
if(gap > .0){x13texcover_row(S,s+1.7,d-gap*.5,5.,.62,ok);}
if(o1 > 10.){x13texcover_lip(S,ds-.5,t,ok);}else if(o1 > 6.){x13texcover_lip(S,.5-ds,t,ok);}
let sd=f32(n)+20.;
x13texcover_pk(S,s,d-gap*.5-1.,ok,sd);
x13texcover_pk(S,s,-ds-6.,ok*.7,sd+20.);
}
}
p+=f32(n)*173.;
break;
}
(*S).ink=undo;
return p;
}
fn x13texcover_helm(S:ptr<function,x13texcover_S>,a:vec2f,t:f32)-> vec2f{
if(a.y > 800.){
(*S).mid=.35;
let m=(a-vec2f(select(2.,180.,a.x > 179.),802.))*.6-vec2f(4.,66.);
if(a.x < 356.){
let e=m.x-40.-2.5*(1.-(m.y/60.)*(m.y/60.));let inY=1.-smoothstep(30.,58.,abs(m.y));
x13texcover_row(S,m.y,e-7.,4.5,.5,inY);x13texcover_lip(S,e,t,inY);
x13texcover_pk(S,m.y,e-9.,inY*.7,15.);
}
return a*.6;
}
let m=a*.625+vec2f(-320.,-190.);
let th=length(m)/165.;let e2=m/max(length(m),1e-4)*sin(th);let ca=cos(th);
let d=vec3f(e2.x,ca*.95534-e2.y*.29552,-ca*.29552-e2.y*.95534);
let rm=d*vec3f(154.5,167.5,164.5);
let ax=abs(rm.x);let sx=select(-1.,1.,rm.x >=.0);
let arc=atan2(-rm.z,rm.y)*180.;
let lam=asin(clamp(d.x,-1.,1.))*165.;
let hd=(x13texcover_open(d)-.02)*1000.;
let l2=140.-8.*smoothstep(.0,250.,arc);
if(hd < 60.){
let along=atan2(d.x,d.y*.97+d.z*.25)*165.;
x13texcover_row(S,along,hd-6.,5.,.55,1.);
x13texcover_row(S,along+2.,hd-11.,5.,.55,1.);
x13texcover_pk(S,along,hd-15.,1.,3.);
x13texcover_lip(S,16.5-hd,t,.7);
}
let on=smoothstep(15.,18.,hd);
let fc=arc-270.;let flapOn=1.-smoothstep(118.,132.,ax);
let gk=on*(1.-flapOn*(1.-smoothstep(10.,14.,abs(fc-8.))));
let s1=ax-70.;let s2=abs(lam)-l2;let first=abs(s1-5.)< abs(s2-4.);
let s=select(s2,s1,first);let w=select(9.,11.,first);
x13texcover_row(S,arc,s-3.2,5.,.55,gk);
x13texcover_lip(S,s+1.,t,gk*.6);
x13texcover_row(S,arc+1.7,s-w+2.6,5.,.55,gk);
x13texcover_pk(S,arc,s-w-1.,gk,5.+sx);
x13texcover_pk(S,arc,-s-2.,gk*.7,9.+sx);
if(flapOn > .0 && abs(fc-8.)< 50.){
x13texcover_row(S,lam,fc-18.,5.,.55,flapOn);
x13texcover_row(S,lam+1.,fc-3.,5.,.55,flapOn);
}
let pc=m-vec2f(280.*sx,55.36);let pr=length(pc);
if(pr < 90.){
let a4=atan2(pc.y,pc.x)*45.;
x13texcover_row(S,a4,pr-44.,5.,.55,on);
x13texcover_row(S,a4+2.,pr-39.,5.,.55,on);
x13texcover_pk(S,a4,pr-50.,on,13.);
}
for(var i=354u;i < 402u;i+=3u){
let f=x13texcover_placed(m,tx_layout(i),tx_layout(i+1u).yzww)*on;
(*S).h+=f.x*1.1900;(*S).tone+=(.02*f.x-.1*f.y)*1.1900;
}
(*S).mid=smoothstep(10.,30.,hd);
return m;
}

fn st_hold(size:f32,texel:f32)-> f32{return smoothstep(.75,2.,size/max(texel,1e-12));}
fn x13texcover_rh(q:vec2f)-> vec3f{let v=tx_map(1u,q).xyz*255.;return vec3f((v.xy-128.)/127.,v.z/248.);}
fn x13texcover_rs(q:vec2f)-> vec3f{
let sz=vec2f(768.,2304.);let c=q*sz-.5;let i=floor(c);let f=c-i;let f2=f*f;let f3=f2*f;
let w0=(1.-3.*f+3.*f2-f3)/6.;let w1=(4.-6.*f2+3.*f3)/6.;let w3=f3/6.;let w2=1.-w0-w1-w3;
let g0=w0+w1;let g1=w2+w3;let h0=(i-.5+w1/g0)/sz;let h1=(i+1.5+w3/g1)/sz;
return (x13texcover_rh(h0)*g0.x+x13texcover_rh(vec2f(h1.x,h0.y))*g1.x)*g0.y+(x13texcover_rh(vec2f(h0.x,h1.y))*g0.x+x13texcover_rh(h1)*g1.x)*g1.y;
}
//                                
fn x13texcover_pr(t:f32)-> vec2f{
//                                                                         
let r=.12;let q=sqrt(t*t+r*r)-r;let dq=t/(q+r);
if(t < .0){let a=saturate(1.-q/2.4);return vec2f(a*a*(1.6-.6*a),-(3.2*a-1.8*a*a)/2.4*dq);}
if(q < 1.1){let a=q/1.1;let m=.4*a+.6*a*a*(3.-2.*a);return vec2f(1.-1.35*m,-1.35*(.4+3.6*a*(1.-a))/1.1*dq);}
let a=saturate(1.-(q-1.1)/1.8);return vec2f(-.35*a*a*(3.-2.*a),.35*6.*a*(1.-a)/1.8*dq);
}
fn x13texcover_mid(a:vec2f,t:f32,layer:u32)-> vec4f{
let q=vec2f(a.x/1024.,(a.y/1024.+f32(layer))/3.);
let mm=select(1.,.625,layer==2u);
var c:vec3f;var gr:vec2f;var tone:f32;var hs=.0;
if(t < 1.2){
let e=1.2;let ex=vec2f(e/1024.,.0);let ey=vec2f(.0,e/3072.);
c=x13texcover_rs(q);tone=c.y;
gr=vec2f(x13texcover_rs(q+ex).x-x13texcover_rs(q-ex).x,x13texcover_rs(q+ey).x-x13texcover_rs(q-ey).x)/(2.*e)*1.15;
}else{
let e=max(1.3333,t*.5);let ex=vec2f(e/1024.,.0);let ey=vec2f(.0,e/3072.);
c=x13texcover_rh(q);
let l=x13texcover_rh(q-ex);let r=x13texcover_rh(q+ex);let u=x13texcover_rh(q-ey);let d=x13texcover_rh(q+ey);
tone=mix(c.y,(c.y*2.+l.y+r.y+u.y+d.y)/6.,smoothstep(1.5,4.,t)*.7);
gr=vec2f(r.x-l.x,d.x-u.x)/(2.*e);
}
gr*=24./mm;
if(c.z > .01){
let bi=min(vec2u(a/32.),vec2u(31u));let cell=(layer*32u+bi.y)*32u+bi.x;
let gv=tx_layout(1326u+cell/4u);let code=u32(gv[cell&3u]);
let i0=code/64u;let n=code%64u;
var fh=.0;var fg=vec2f(.0);var ft=.0;
for(var k=0u;k < n;k++){
let iv=tx_layout(i0+k/4u);let id=u32(iv[k&3u]);
let A=tx_layout(id);let B=tx_layout(id+1u);let C=tx_layout(id+2u);
let e=A.zw-A.xy;let L=length(e);let u=e/L;let nv=vec2f(-u.y,u.x);let d=a-A.xy;
let s=dot(d,u)/L;if(s <=.0 || s >=1.){continue;}
let env=mix(smoothstep(.0,B.w*1.4,s)*min(1.,pow(1.-s,1.2)*(1.5+.5*C.z)),pow(sin(3.14159*s),.7),C.x);
let w0=abs(B.x)*(.7+.3*env)*(1.-.35*C.z*s)*select(1.,.75+C.y*s,C.y > .0);
let w=max(w0,t*1.5);
let cc=dot(d,nv)-B.z*(.6*sin(3.14159*s)+.7*s*s);
let sg=sign(B.x);let x=cc*sg/w;
if(x < -2.6 || x > 3.1){continue;}
let hx=x*(1.+.25*C.z*step(.0,x));let pr=x13texcover_pr(hx);let amp=B.y*env*sqrt(w0/w);
let dc=-B.z*(.6*3.14159*cos(3.14159*s)+1.4*s)/L;
let wt=1.-.6*saturate(abs(fh)/9.);fh+=pr.x*amp*wt;fg+=(nv+u*dc)*(pr.y*amp*sg/w)*wt*(1.-.7*C.z);
if(C.z > .0){let ha=C.z*saturate(amp/8.5);let hw=.45+.75*env;hs=max(hs,ha*smoothstep(-.15,.25,hx)*(1.-smoothstep(.3,2.*hw,hx)));tone+=.1*ha*c.z*smoothstep(-1.8,-.4,hx)*(1.-smoothstep(-.2,.0,hx));}
ft+=(1.-C.z)*x13texcover_g((x-1.2)/.85)*saturate(amp/6.)*wt;
}
let lim=20./sqrt(400.+fh*fh);
gr+=fg*lim*c.z/mm;
let v=fh*lim*c.z;
hs*=c.z;tone+=.012*max(v,.0)*(1.-hs)-min(ft,1.)*0.2300*c.z;
}
let hold=1.+0.4200*smoothstep(1.2,3.,t);
return vec4f(gr*hold,tone*hold,hs);
}
//                                                      
fn x13texcover_gen(p:vec2f,t:f32)-> vec2f{
let G=150.;let c0=floor(p/G);var o=vec2f(.0);
for(var j=-1;j <=1;j++){for(var i=-1;i <=1;i++){
let cc=c0+vec2f(f32(i),f32(j));let ci=vec2i(cc);
let r=x13texcover_r(ci,71u);let r2=x13texcover_r(ci,72u);
if(r2.x > .6){continue;}
let an=.5+(r2.y-.5)*1.6;
let e=x13texcover_rot(p-(cc+.2+.6*r)*G,an);
for(var m=0;m < 3;m++){
let fm=f32(m)-1.;let r3=x13texcover_r(ci*4+vec2i(m,1),73u);
let L=(150.-50.*abs(fm))*(.8+.4*r3.x);
let l=x13texcover_rot(e-vec2f(-70.+r3.y*30.,fm*(14.+14.*r3.x)),fm*(.1+.3*r3.y));
let s=l.x/L;if(s <=.0 || s >=1.){continue;}
let env=smoothstep(.0,.15,s)*min(1.,pow(1.-s,1.2)*1.5);
let w=max(9.*(.6+.4*env)*(.8+.5*s),t);
let u=(l.y-(r3.y-.5)*30.*s*s)/w;
let v=select(x13texcover_g(u/1.5),x13texcover_g(u/.7)-.5*x13texcover_g((u-1.1)/.7),u > .0)*env;
o+=vec2f(v*5.,min(v,.0)*.25+max(v,.0)*.06);
}}}
return o*st_hold(14.,t);
}
fn x13texcover_gath(s:f32,d:f32,t:f32)-> vec2f{
var o=vec2f(.0);let G=34.;let c0=floor(s/G);
let grp=smoothstep(.5,.75,x13texcover_n(vec2f(s/120.,3.1),vec2i(4096),75u));
for(var j=-1;j <=1;j++){
let c=c0+f32(j);let r=x13texcover_r(vec2i(i32(c),5),76u);let r2=x13texcover_r(vec2i(i32(c),5),77u);
let len=16.+28.*r.y*r.y;let e=d/len;if(e <=.0 || e >=1.){continue;}
let env=smoothstep(.0,.2,e)*(1.-e)*(1.-e)*1.6;
let w=max(6.*(.7+.6*e),t);
let u=(s-(c+r.x)*G-(r2.x-.5)*1.4*d-(r.y-.5)*24.*e*e)/w;
let v=(x13texcover_g(u)-.5*x13texcover_g((u-1.5)/.8))*env*grp*(.5+.5*r2.y);
o+=vec2f(v*4.5,min(v,.0)*.3+max(v,.0)*.05);
}
return o*st_hold(12.,t);
}
fn detail(uv:vec2f,texel:f32,layer:u32)-> TxD{
var d=tx_d();
var S:x13texcover_S;S.row=vec4f(.0,1e3,5.,.0);S.pk=vec4f(.0,40.,.0,.0);S.mid=1.;S.ink=1.;S.rw=.5;
let a=uv*1000.;var t=texel*1000.;var p=a;var M3=vec4f(.0);
if(layer < 3u){M3=x13texcover_mid(a,t,layer)*x13texcover_MID;}
if(layer < 2u){p=x13texcover_pack(&S,a,f32(layer),t);}
else if(layer==2u){t*=.625;p=x13texcover_helm(&S,a,t);}
else if(a.y < 900.){p=a+311.;let g=x13texcover_gen(a,t)*x13texcover_MID*0.9000;S.h+=g.x;S.tone+=g.y;}
else{
S.mid=.0;let y=a.y-900.;
if(y < 60.){x13texcover_row(&S,a.x,y-6.,5.,.55,1.);x13texcover_row(&S,a.x+1.7,y-11.,5.,.55,1.);x13texcover_lip(&S,y-1.5,t,.6);x13texcover_pk(&S,a.x,y-12.,.8,61.);let g=x13texcover_gath(a.x,y-12.,t)*x13texcover_MID*0.9000;S.h+=g.x;S.tone+=g.y-.25*x13texcover_g((y-13.)/max(2.5,t))*x13texcover_MID+.03*x13texcover_MID;}
else if(y < 80.){x13texcover_row(&S,a.x,y-70.,6.4,.65,1.);}
else{x13texcover_row(&S,a.x,y-90.,5.,.55,1.);}
}
let th=x13texcover_stitch(&S,t);
x13texcover_puck(&S,t);
x13texcover_creases(&S,p,t);
let tone=max(1.+S.tone+.015+M3.z*1.0000,.1)*S.ink;
d.color=vec3f(x13texcover_enc(tone));
d.slope=M3.xy*0.5000;
d.rough=clamp(th*.5-M3.w*.5,-.5,.5);
d.height=S.h*.0005*select(1.,1.6,layer==2u);
return d;
}
`;
const CODE3 = `var<private> x13texcover_m:vec4f;
var<private> x13texcover_u:vec3f;var<private> x13texcover_v:vec3f;
var<private> x13texcover_c:vec2f=vec2f(1.,.0);
var<private> x13texcover_sn:vec3f;var<private> x13texcover_st:vec3f;
fn x13texcover_keep(C:GwCloth,F:GwFrame)-> f32{
if(F.zone==5u || F.zone==7u){return 1.;}
return .0;
}
fn x13texcover_chart(q:vec2f,l:f32,k:f32,u:vec3f,v:vec3f){x13texcover_m=vec4f(q*1.024,l,k);x13texcover_u=u;x13texcover_v=v;}
fn x13texcover_apply(o0:MkOut,i:MkIn,V:vec3f,x:MkExtra,F:GwFrame,kind:u32,f:f32)-> MkOut{
var o=o0;let zn=F.zone;
if(!(kind==2u || kind==13u || kind==7u)|| zn==5u || zn==7u){return o;}
let la=length(i.dpx);let lb=length(i.dpy);
let fw=max(min(la,lb),max(la,lb)*.25);
if(fw > .011){return o;}
let mode=(x.user.x >> 18u)& 63u;let kd=kind;
let uv=vec2f(i.uv.x,select(i.uv.y,i.uv.y+512.,i.uv.y <-256.));
if((kd==2u && mode==7u)||(kd==7u && mode==2u)){return o;}
let p=F.p;let an=abs(F.n);
let Tg=i.tangent;let Bg=cross(i.ng,Tg)*select(1.,-1.,dot(cross(i.ng,Tg),i.btan)< .0);
var U=vec3f(1.,.0,.0);var W=vec3f(.0,1.,.0);var q=p.xy;
if(an.x > an.y && an.x > an.z){q=p.zy;U=vec3f(.0,.0,1.);}else if(an.y > an.z){q=p.xz;W=vec3f(.0,.0,1.);}
if(zn==3u && mode==3u){
let r=p-vec3f(.0,.145,.01);
let rr=max(length(r.yz),.01);q=vec2f(atan2(r.x,rr)*.16,atan2(-r.z,r.y)*.17);
W=normalize(vec3f(.0,r.z,-r.y)+1e-5);U=normalize(vec3f(rr,-r.x*r.yz/rr));
}
U=gw_out(F.cs,U);W=gw_out(F.cs,W);
var layer=0u;var ks=select(.8,.25,zn==3u && mode==1u);var sc=select(1.,1.6,x13texcover_m.z > 1.5);
var M=x13texcover_m;var su=x13texcover_u;var sv=x13texcover_v;
var st=vec3f(uv.x+uv.y,i.edge*1000.-3.,-1.);
if(kd==7u || mode==6u){
M.w=.0;su=vec3f(.0);sv=su;
if(kd==7u && mode==1u){layer=2u;ks=.85;}
else{
layer=1u;ks=1.;q=uv;U=Tg;W=Bg;
if(kd==7u){q=uv.yx;U=Bg;W=Tg;st.z=90.;}
else{
let d1=select(1.,uv.y-.006-x.extra.x,x.extra.z > .5);let d2=i.edge-x.extra.y;
let s1=select(-1.,1.,abs(d1)< abs(d2));
st=vec3f(uv.x+s1*.002,select(d2,d1,s1 > .0)*1000.,70.);su=Tg;sv=Bg*s1;
}
}
}else if(M.w <=.0){
M=vec4f(abs(fract(q*.6)*2.-1.)*.83+.02,3.,1.);su=U;sv=W;
}
if(st.z >=.0 && abs(st.y)< select(8.,58.,st.z==.0)){M=vec4f(fract(st.x),(900.5+st.z+st.y)*.001,3.,1.);sc=1.;}
let gx=vec2f(fw,.0);
var tone=1.;var th=.0;var hs=.0;var g3=vec3f(.0);
if(M.w > .0){
let C=tx_streamLayer(TX_texcover_sewn,M.xy,u32(M.z),gx*sc,gx.yx*sc);
let ce=C.color.g*.5;let tv=select(1.6+(ce-.8)*12.,ce*2.,ce < .8);tone=mix(1.,select(tv,1.+(tv-1.)*mix(1.,1.3000,smoothstep(.0011,.0022,fw)),tv < 1.5),M.w);th=saturate(C.rough*2.)*M.w;hs=saturate(-C.rough*2.)*M.w;
g3=-(su*C.n.x+sv*C.n.y)*(2.*M.w/max(C.n.z,.3));
}
var ro=-.15*th;
let far=select(.0012,.0025,layer==2u);
if(fw < far){
if(layer==0u){q+=sin(q.yx*vec2f(23.,19.)+sin(q*12.)*2.)*.004+clamp(vec2f(dot(g3,U),dot(g3,W)),vec2f(-.4),vec2f(.4))*.002;}
let D=tx_streamLayer(TX_texcover_cloth,q+f32(F.vr)*.037,layer,vec2f(dot(i.dpx,U),dot(i.dpx,W)),vec2f(dot(i.dpy,U),dot(i.dpy,W)));
ks*=(1.-.85*th)*(1.-smoothstep(far*.7,far,fw));
g3-=(U*D.n.x+W*D.n.y)*(ks/max(D.n.z,.4));
tone*=1.+(D.color.g-1.)*1.*ks;ro+=D.rough*ks;
}
let k=(1.-smoothstep(.006,.011,fw))*(1.-saturate(o.s.metal*4.));
let n0=i.ng;let toW=transpose(x.toWorld);
let L=normalize(toW*normalize(OF.sun.xyz));
let nl=dot(n0,L);let lit=smoothstep(-.05,.3,nl);
let gm=(g3-n0*dot(g3,n0))*k;
var fl=V*.35-L-normalize(toW*gr_up)*.6+vec3f(.3,.3,.4);
fl=normalize(fl-n0*dot(fl,n0)*.7);
let nr=normalize(n0-gm);let tn=dot(nr,L)-nl;
let rk=normalize(su*.55+sv*.85+1e-5);
let df=normalize(fl-n0*dot(fl,n0)+rk*.4);let dl=normalize(L-n0*nl+rk*.35);
let tr=-dot(gm,dl);
hs*=k;let sh0=mix(-dot(gm,df)*2.2000,tr*1.2500,lit)*mix(1.,1.3000,smoothstep(.0011,.0022,fw));let sh=sh0;
var c=o.s.albedo*mix(1.,tone,k)*exp2(1.2500*sh/sqrt(1.5625+sh*sh)-hs*mix(1.2500,1.4500,lit)*${(0.4 + 0.6 * MID).toFixed(3)}+(0.1200+0.2200*lit)*k*${MID.toFixed(3)});
c*=mix(vec3f(1.),vec3f(.72,.64,.50),th*.9*k);
let gn=gm*0.8000*mix(.5,1.,smoothstep(.05,.5,nl));
if(layer==2u){o.s.n=n0;o.s.sheen=.1;o.s.f0=.015;c*=vec3f(1.05,1.02,.9);o.s.rough=1.;}
else{o.s.rough=clamp(o.s.rough+ro*k,.3,1.);}
var nn=normalize(o.s.n-gn*(.8/sqrt(.64+dot(gn,gn))));
o.s.n=normalize(nn+V*max(.03-dot(nn,V),.0));
o.s.albedo=saturate(c);
let cv=saturate((1.-tone)*2.)*k;o.occl*=1.-0.1500*max(cv,hs);
o.selfShadow=max(o.selfShadow,max(max(saturate(-tr*1.6)*0.3600,cv*0.3600),hs*0.6000)*lit);
return o;
}
`;

const relief = async () => {
  const r = await fetch(A('relief.bin'));
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  const n = 768,
    pl = n * n * 3,
    o = new Uint8Array(pl * 3);
  for (let c = 0; c < 3; c++)
    for (let y = 0; y < n * 3; y++)
      for (let x = 0; x < n; x++) {
        const i = c * pl + y * n + x,
          l = x ? b[i - 1] : 128,
          u = y ? b[i - n] : l,
          ul = x && y ? b[i - n - 1] : u;
        const p = Math.min(Math.max(l + u - ul, Math.min(l, u)), Math.max(l, u));
        b[i] = (b[i] + p) & 255;
        o[(i - c * pl) * 3 + c] = b[i];
      }
  return o;
};
const K = tc4Kit(
  (() => {
    const K = G.__texkit?.streamSurface ? G.__texkit : KIT;
    return K;
  })(),
);
const on =
  typeof document !== 'undefined' &&
  !!K.streamSurface &&
  !!G.__texkitReg &&
  !G.__texkitReg.sealed &&
  !G.__cfg?.tex?.off &&
  !G.__cfg?.stream?.off;
const A = (n) => new URL('../x13/texcover/assets/' + n, import.meta.url);
if (on) {
  K.streamSurface('texcover.cloth', {
    tile: 0.127,
    texel: 0.0001240234375,
    layers: 3,
    pack: 'lean',
    derive: false,
    detail: COM + DET,
  });
  if (MID > 0)
    K.streamSurface('texcover.sewn', {
      rect: [0, 0, 1.024, 1.024],
      texel: 0.00025,
      layers: 4,
      pack: 'lean',
      derive: true,
      detail: COM + SEWN3,
      layout: A('layout3.bin'),
      maps: {
        legend: { src: A('legend.bin'), width: 1024, height: 1024, format: 'rgba8', rect: [0, 0, 1, 1] },
        relief: { data: relief, width: 768, height: 2304, format: 'rgb8', rect: [0, 0, 1, 1] },
      },
      fallback: { color: 1.0, rough: 0.0 },
    });
  else
    K.streamSurface('texcover.sewn', {
      rect: [0, 0, 1.024, 1.024],
      texel: 0.00025,
      layers: 4,
      pack: 'lean',
      derive: true,
      detail: COM + SEWN,
      layout: A('layout.bin'),
      maps: { legend: { src: A('legend.bin'), width: 1024, height: 1024, format: 'rgba8', rect: [0, 0, 1, 1] } },
      fallback: { color: 0.7071, rough: -0.5 },
    });
}
G.__x13texcover = { path: on ? 'stream' : 'off' };
export const x13texcoverWear = (s) => (on ? s.replace(/o \+= gw_crease\([^;]*;/g, '') : s);
export const x13texcoverPack = (s) =>
  on
    ? s.replace(
        'let A = tx_layer(TX_x13pack_sewn, M.uv, M.l, gx, gy);',
        'let A = tx_layer(TX_x13pack_sewn, M.uv, M.l, gx, gy); if (!gen) { x13texcover_chart(M.uv, f32(M.l / 2u), M.on, gw_out(Fr.cs, M.u), gw_out(Fr.cs, M.v)); }',
      )
    : s;
export const x13texcoverHelm = (s) =>
  on
    ? s
        .replace(
          'let sc = 0.63;',
          'let sc = 0.63; x13texcover_chart(q, 2.0, k, (T * ju.x + B * jv.x) * sc, (T * ju.y + B * jv.y) * sc);',
        )
        .replace(/c = mix\(c, c \* vec3f\(0.62, 0.56, 0.47\),/, 'c = mix(c, c,')
    : s;
export const x13texcoverCode = () =>
  on
    ? tc4Code(MID > 0 ? CODE3 : CODE)
    : 'fn x13texcover_keep(C: GwCloth, F: GwFrame) -> f32 { return 1.0; }\nfn x13texcover_apply(o: MkOut, i: MkIn, V: vec3f, x: MkExtra, F: GwFrame, kind: u32, f: f32) -> MkOut { return o; }\n';
