//
export const PARTS = [
  { part: 0, name: 'turf', hRange: 0.5 },
  { part: 1, name: 'scree', hRange: 0.5 },
  { part: 2, name: 'litter', hRange: 0.5 },
  { part: 3, name: 'soil', hRange: 0.5 },
  { part: 4, name: 'moss', hRange: 0.5 },
];
export const WGSL = `struct GdL{h:f32,c:vec3f,k:f32,r:f32};
fn gdH(c:vec2i,s:u32)->u32{
var v=(bitcast<u32>(c.x)*0x8da6b343u)^(bitcast<u32>(c.y)*0xd8163841u)^(s*0xcb1ab31fu);
v=v*747796405u+2891336453u;
let w=((v>>((v>>28u)+4u))^ v)*277803737u;
return(w>>22u)^ w;
}
fn gdH1(x:u32)->u32{
let v=x*747796405u+2891336453u;
let w=((v>>((v>>28u)+4u))^ v)*277803737u;
return(w>>22u)^ w;
}
fn gd4(h:u32)->vec4f{return unpack4x8unorm(h);}
fn gdDir(h:u32)->vec2f{let a=f32((h>>11u)&0xffffu)*(6.2831853/65536.);return vec2f(cos(a),sin(a));}
fn gdRot(p:vec2f,d:vec2f)->vec2f{return vec2f(d.x*p.x+d.y*p.y,d.x*p.y-d.y*p.x);}
fn gdN(p:vec2f,s:f32,seed:u32)->vec2f{
let q=p/s;let fl=floor(q);let f=q-fl;let c=vec2i(fl);
let u=f*f*(3.-2.*f);
let a=unpack2x16unorm(gdH(c,seed));let b=unpack2x16unorm(gdH(c+vec2i(1,0),seed));
let d=unpack2x16unorm(gdH(c+vec2i(0,1),seed));let e=unpack2x16unorm(gdH(c+vec2i(1,1),seed));
return mix(mix(a,b,u.x),mix(d,e,u.x),u.y)*2.-1.;
}
fn gdMix(a:GdL,b:GdL,f:f32)->GdL{return GdL(mix(a.h,b.h,f),mix(a.c,b.c,f),mix(a.k,b.k,f),mix(a.r,b.r,f));}
fn gdTint(w:f32)->vec3f{return vec3f(1.+w,1.+.1*w,1.-1.1*w);}
fn gdClumps(q0:vec2f,s0:f32,seed:u32,dens:f32,tx:f32,rag:f32,grp:f32)->vec3f{
var o=vec3f(.0);
var s=s0;var hs=1.;
for(var k=0;k<3;k++){
let fade=txFade(s*.3,tx);
if(fade<=.0){break;}
let fs=txFade(s*.15,tx)*smoothstep(.002,.006,tx);
let q=gdRot(q0,select(vec2f(.6,.8),vec2f(.28,-.96),k==1))/s+f32(k)*vec2f(17.3,5.9);
let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
let sd=seed+u32(k)*7u;
let dk=dens-.06*f32(k)+.4*grp;
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let h=gdH(c+oi,sd);let a=gd4(h);
let gw=saturate((dk-a.w)*6.+.5);
if(gw<=.0){continue;}
let d=f-(vec2f(oi)+.25+.5*a.xy);
let R=.75*(.6+.4*a.z);
if(dot(d,d)>=R*R){continue;}
let b=fract(a.zxwy*vec4f(7.31,5.17,3.73,9.19)+a.yxwz);
let l=gdRot(d/R,gdDir(gdH1(h)));
let an=atan2(l.y,l.x);
let lim=.84+.1*sin(an*3.+b.x*30.)+.06*sin(an*5.+b.y*30.);
let y=l.y*(1.+.25*b.w);
let t=saturate(1.1-(l.x*l.x+y*y)/(lim*lim)-rag);
let m=t*t*(3.-2.*t);
let tex=fs*sin(l.x*8.+b.w*30.)*sin(y*7.+b.z*30.);
let hm=m*hs*fade*gw*(.65+.35*b.z);
o.y+=hm*(b.w-.5)*2.;
o.z+=tex*hm;o.x=o.x+hm-.6*min(o.x,1.2)*hm;
}
s*=.55;hs*=.7;
}
return o;
}
fn gdChips(g0:GdL,p:vec2f,s:f32,seed:u32,n:i32,dens:f32,rad:f32,base:f32,amp:f32,col:vec3f,spread:f32,ang:f32,rough:f32,shd:f32)->GdL{
var g=g0;
var sh=.0;var shz=-9.;
let q=p/s;
let wide=n==9;
let fl=floor(select(q-.5,q,wide));let f=q-fl;let c=vec2i(fl);
for(var i=0;i<9;i++){
if(i>=n){break;}
let oi=select(vec2i(i&1,i>>1),vec2i(i % 3-1,i/3-1),wide);
let h=gdH(c+oi,seed);let a=gd4(h);
if(a.w>dens){continue;}
let jit=select(.28+.44*a.xy,.1+.8*a.xy,wide);
let d=f-(vec2f(oi)+jit);
let R=rad*(.5+.5*a.z);
if(dot(d,d)>R*R*1.5){continue;}
let h2=gdH1(h);let b=gd4(h2);let e4=gd4(gdH1(h2 ^ 0x5bd1e995u));
var l=gdRot(d/R,gdDir(h2));
l.y*=1.+.6*e4.x;
l.x+=l.y*(b.x-.5)*.5;
var e=l.x*(1.05+.4*b.y);
e=max(e,dot(l,vec2f(.31,.95))*(1.05+.4*b.z));
e=max(e,dot(l,vec2f(-.81,.59))*(1.05+.4*b.w));
e=max(e,dot(l,vec2f(-.81,-.59))*(1.05+.4*e4.y));
e=max(e,dot(l,vec2f(.31,-.95))*(1.05+.4*e4.z));
e=max(e,dot(l,vec2f(.8,.6))*(.8+.7*e4.w));
e=max(e,-l.x*(.9+.5*b.x));
if(ang<1.){e=mix(length(l)*1.1,e,ang);}
let lift=(.6-.4*shd)*(e4.w-.5);
if(shd>.0){
let o=saturate(1.-(e-.85)/.45)*shd;
let top=base+amp*(.5+lift);
if(o>sh&&top>g.h){sh=o;shz=top;}
}
if(e>=1.){continue;}
let tl=(e4.yz-.5)*1.2;
let tl2=(b.zw-.5)*1.4;
let facet=min(min((1.-e)*(1.8+1.5*b.w),.7+dot(l,tl)*.7),.85+dot(l,tl2)*.8);
let dome=sqrt(1.-e*e)*.9;
let sp=max(mix(dome,facet,ang),.0);
let z=base+amp*(sp+lift);
if(z>g.h){
g.h=z;
let tone=1.+spread*(b.y+fract(e4.x*3.7+b.z)-1.)*1.3;
g.c=col*tone*gdTint((fract(b.w*5.3)-.5)*.1)*(.86+.22*sp);
g.k=(sp-.55)*.6+.2*(e4.w-.5);
g.r=rough+(e4.x-.5)*.06;
if(z>shz){sh=.0;}
}
}
g.c*=1.-.42*sh;
g.k-=.7*sh;
return g;
}
fn gdStrands(g0:GdL,p:vec2f,s:f32,seed:u32,n:i32,dens:f32,len:f32,wid:f32,taper:f32,bend:f32,base:f32,amp:f32,colA:vec3f,colB:vec3f,mixB:f32,spread:f32,rough:f32)->GdL{
var g=g0;
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);var h=gdH(c+oi,seed);
for(var j=0;j<4;j++){
if(j>=n){break;}
h=gdH1(h+u32(j)*0x9e3779b9u);
let a=gd4(h);
if(a.w>dens){continue;}
let d=f-(vec2f(oi)+.3+.4*a.xy);
if(dot(d,d)>len*len){continue;}
let h2=gdH1(h ^ 0x68e31da4u);let b=gd4(h2);
let l=gdRot(d,gdDir(h2));
let L=len*(.55+.45*a.z);
let t=l.x/L;
if(abs(t)>=1.){continue;}
let y=l.y-bend*(b.x-.5)*L*(t*t-.4);
let u=t*.5+.5;
let w=wid*(.7+.6*b.y)*mix(1.,1.-u*u*.9,taper);
let ay=abs(y);
if(ay>=w){continue;}
let prof=1.-(ay/w)*(ay/w);
let lvl=b.z;
let z=base+amp*(lvl+.5*t*(b.w-.5)+.25*prof);
if(z>g.h){
g.h=z;
let cc=select(colA,colB,fract(b.w*7.31+a.x*3.1)<mixB);
g.c=cc*(1.+spread*(fract(b.x*5.7+b.y)-.5)*2.)*(.82+.3*lvl)*(.9+.12*prof);
g.k=(lvl-.6)*.7+.1*prof;
g.r=rough;
}
}
}
return g;
}
fn gdFall(g0:GdL,p:vec2f,s:f32,seed:u32,dens:f32,base:f32,amp:f32,colA:vec3f,colB:vec3f,mixB:f32)->GdL{
var g=g0;
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<8;i++){
let oi=vec2i(i&1,(i>>1)&1);
let h=gdH(c+oi,seed+u32(i>>2)*101u);let a=gd4(h);
if(a.w>dens){continue;}
let d=f-(vec2f(oi)+.2+.6*a.xy);
let L=.42+.26*a.z;
if(dot(d,d)>L*L){continue;}
let h2=gdH1(h);let b=gd4(h2);
let l=gdRot(d/L,gdDir(h2));
let x=l.x;
let W=(.4+.2*b.y)*(1.-x*x)*(1.2-.4*x);
let y=(l.y+.15*(b.x-.5)*(x*x-.3))/max(W,1e-4);
if(abs(y)>=1.){continue;}
let fold=abs(y);
let z=base+amp*(b.x+.5*x*(b.z-.5)+.25*fold);
if(z>g.h){
let rib=1.-smoothstep(.0,.18,fold);
let cc=select(colA,colB,fract(b.z*7.1+a.x)<mixB);
g=GdL(z,cc*(.84+.32*b.w)*(.88+.2*b.x)*(1.+.12*sign(y)*(b.z-.5)*2.+.1*rib-.1*smoothstep(.75,1.,fold)),(b.x-.5)*.4+.1,-.05);
}
}
return g;
}
var<private>gdTop:vec4f;
var<private>gdAux:vec3f;
struct GdT{key:f32,d:vec2f,R:f32,id:u32,b:vec4f,hgt:f32};
var<private>gdA:GdT;
var<private>gdB:GdT;
var<private>gdDm:f32;
fn gdPick(p0:vec2f,rot:vec2f,s:f32,seed:u32,dens:f32,lift:f32,rag:f32){
let q=gdRot(p0,rot)/s+f32(seed);let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let h=gdH(c+oi,seed);let a=gd4(h);
if(a.w>dens){continue;}
let R=.82*(.36+.64*a.z*(.4+.6*a.z));
let jt=clamp(R-.5,.0,.35);
let d=f-(vec2f(oi)+jt+(1.-2.*jt)*a.xy);
if(dot(d,d)>=R*R){continue;}
let b=gd4(gdH1(h));
let l=gdRot(d,gdDir(h ^ 0x2545f491u));
let lean=step(.2,fract(b.z*13.7+b.x*3.1));
let e=vec2f(l.x,l.y*(1.+.3*fract(b.y*7.3)+.3*lean));
let rr=dot(e,e)/(R*R);
if(rr>=1.){continue;}
let dm=saturate((.8-rr+rag)*1.8)*(.6+.4*b.w);
gdDm=max(gdDm,dm);
let hgt=lift+.5*b.w;
let key=hgt*(1.-rr*.8)+.01;
let t=GdT(key,e*s,R*s,h,b,hgt);
if(key>gdA.key){gdB=gdA;gdA=t;}else if(key>gdB.key){gdB=t;}
}
}
fn gdBed(p:vec2f,bw:f32,id:u32,dry:f32,dens:f32){
let s=bw*14.;
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let h=gdH(c+oi,27u+id);
let a=gd4(h);
if(fract(a.x*9.1+a.y*4.7)>dens){continue;}
let d=f-(vec2f(oi)+.35+.3*a.xy);
if(dot(d,d)>=.7225){continue;}
let bb4=gd4(gdH1(h ^ 0x68e31da4u));
let R=select(.85,.6+.25*bb4.x,dens<1.5);
if(dot(d,d)>=R*R){continue;}
let l=gdRot(d,gdDir(h));
let o0=vec2f(-.35-1.*a.z,.0);
let e=l-o0;
let r=length(e);
let bb=dot(o0,e/max(r,1e-4));
let sq=sqrt(max(bb*bb-dot(o0,o0)+R*R,.0));
let rEnd=-bb+sq;
let tw=bw*(.7+.45*bb4.y);
let N=floor(20.*(.4-o0.x)/.9*(1.25-.5*bb4.y));
let u=(atan2(e.y,e.x)/6.2831853+1.+a.w+(bb4.z-.5)*.06*r/(.6-o0.x))*N;
let i0=floor(u-.5);
let arc=6.2831853*r/N*s;
for(var k=0;k<2;k++){
let ii=i0+f32(k);
let hs=gdH1(h+u32(ii-N*floor(ii/N))*0x9e3779b9u);
let sa=gd4(hs);
let thin=select(.2,bb4.w,dens<1.5);
let Lmax=rEnd-sq*(.5+.7*thin)*(1.-sa.x);
let r0=max(-bb-sq,.12)+(.4+.6*thin)*sa.z*sq;
if(r>=Lmax||r<r0){continue;}
let t=(r-r0)/max(Lmax-r0,1e-3);
let off=.5+(sa.y-.5)*.7*(t-.5)+(fract(sa.z*7.1)-.5)*.8*(t*t-.3);
let y=(u-ii-off)*arc;
let w=min(tw*(.6+.8*sa.w),arc*.6)*(1.-t*.15-t*t*.82)*saturate(.5+t*6.);
let ee=y/max(w,1e-6);
if(abs(ee)>=1.){continue;}
let key=.45*a.w+.35*sa.w+.2*t;
if(key>gdTop.x){gdTop=vec4f(key,t,ee,fract(sa.y*5.7+sa.x*11.3));gdAux=vec3f(saturate(1.-dot(d,d)/(R*R))*(.5+.5*bb4.x),saturate(dry+(bb4.z-.5)*.6),fract(a.z*3.7+bb4.w));}
}
}
}
fn gdFan(d:vec2f,o:vec2f,id:u32,R:f32,seg:f32,wid:f32,spread:f32,lift:f32,aux:vec3f){
let e0=d-o;
let r=length(e0);
let en=e0/max(r,1e-5);
let bb=dot(o,en);
let sq=sqrt(max(bb*bb-dot(o,o)+R*R,.0));
let rEnd=-bb+sq;
let rMin=max(-bb-sq,.0)+.1*R;
if(r>=rEnd||r<rMin){return;}
if(spread>.0&&dot(en,vec2f(cos(aux.x),sin(aux.x)))<spread-.3){return;}
let N=clamp(floor(6.2831853*(length(o)+.3*R)/(wid*2.4)),8.,1400.);
let bend=(fract(aux.z*9.7+aux.y*3.3)-.5)*.28/(length(o)+.4*R);
let ang=atan2(e0.y,e0.x)+bend*(r-length(o))*(r-length(o)+R)/R;
let u=(ang/6.2831853+1.)*N;
let i0=floor(u)-1.;
let arc=6.2831853*r/N;
for(var k=0;k<3;k++){
let i=i0+f32(k);
let ii=i-N*floor(i/N);
let hs=gdH1(id+u32(ii)*0x9e3779b9u);
let sa=gd4(hs);
let an=(ii+.5)/N*6.2831853;
let face=cos(an-aux.x);
let side=saturate((face-spread)*2.5);
if(side<=.0){continue;}
let lobe=.8+.25*sin(an*5.+aux.z*40.)+.12*sin(an*11.+aux.y*20.+1.);
let Lmax=rMin+(rEnd-rMin)*saturate(lobe*(.55+.6*sa.x))*smoothstep(.0,.4,sq/R)*mix(.3,1.,side);
let r0=rMin+(rEnd-rMin)*(.45*sa.w*fract(sa.x*7.)+.4*(1.-side));
if(r>=Lmax||r<r0){continue;}
let sg=seg*(.7+.6*sa.z);
let v=r/sg+sa.y*5.;
let j=floor(v);
let a=gd4(gdH1(hs+u32(j)*0x85ebca6bu));
let t0=v-j;
let t=max(t0,1.-saturate((Lmax-r)/(.8*sg)));
let base=saturate((r-r0)/(.3*sg));
let cv=(fract(a.x*6.1+a.w*3.3)-.5)*1.5;
let off=.5+(a.y-.5)*.25+(a.z-.5)*1.2*(t0-.5)+cv*(t0*t0-.33);
let y=(u-i-off)*arc;
let w=min(wid*(.65+.7*a.w),arc*.8)*(1.-t*.15-t*t*.82)*saturate(.5+t0*8.)*(.4+.6*base);
let e=y/max(w,1e-6);
if(abs(e)>=1.){continue;}
let key=lift+.5*a.x+.2*t;
if(key>gdTop.x){
gdTop=vec4f(key,t,e,fract(a.y*5.7+a.z*11.3+sa.z));
let mid=o+en*clamp((j+.5-sa.y*5.)*sg,r0,Lmax);
let mm=1.-dot(mid,mid)/(R*R);
gdAux=vec3f(saturate(mm*1.2+(lobe-.8)*.8),aux.y,aux.z);
}
}
}
fn gdClumpBlades(T:GdT,bw:f32,id:u32,dry:f32,n:i32){
let v=fract(T.b.zwx*vec3f(5.3,8.1,9.1)+T.b.y);
let wide=step(.9,fract(v.x*7.7+v.z));
let w=bw*(.7+.35*v.x)*(1.+.2*wide);
let seg=min(w*(18.+12.*T.b.y),T.R*1.6);
let lean=fract(T.b.z*13.7+T.b.x*3.1)>=.2;
let tdr=saturate(dry+(T.b.x-.5)*.8);
for(var k=0;k<3;k++){
if(k>=n){break;}
if(k==1&&lean&&fract(v.y*5.3+v.x)<.45){break;}
let fk=f32(k);
let an=select(.0,select(.7+.9*v.y,.6+.7*v.y,lean)*select(-1.,1.,v.z>.5),k==1);
let dir=vec2f(cos(an),sin(an));
let back=select(select(.5+.4*T.b.w,.65+.5*v.x,k>0),select(1.35+.8*T.b.w,1.1+.6*v.x,k>0),lean);
let o=-dir*back*T.R+vec2f(-dir.y,dir.x)*(v.z-.5)*.5*T.R*min(fk,1.);
gdFan(T.d,o,T.id+id+u32(k)*31u,T.R,seg,w,select(-1.5,select(.3,.45,lean),k>0),1.+T.hgt+.1*fk,vec3f(an,tdr,fract(v.z+.37*fk)));
}
}
var<private>gdRsh:f32;
var<private>gdRos:vec3f;
var<private>gdOver:vec4f;
var<private>gdBw:f32;
fn gdRosette(p:vec2f,s:f32,seed:u32,dens:f32)->vec4f{
var o=vec4f(-1.,.0,.0,.0);
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
var h=gdH(c+oi,seed);let a=gd4(h);
if(a.w>dens){continue;}
let show=step(.68,fract(a.x*7.31+a.y*3.17+a.z*5.3));
let R=min(.28+.16*a.z+.06*show,.5);
let ctr=vec2f(oi)+.25+.5*a.xy;
let d=(f-ctr)/R;
if(dot(d,d)>=1.9){continue;}
let pl=saturate(.5+.8*gdN(gdRot((fl+ctr)*s,vec2f(.28,.96)),.4,12u).x);
if(a.w>dens*pl){continue;}
h=gdH1(h);let b=gd4(h);
let N=5.+floor(b.x*2.99);
let W=.21+.08*b.z;
let ds=d+vec2f(-.669,.743)*.14;
for(var k=0;k<11;k++){
let inner=k>=8;
let fk=f32(k);
if(!inner&&fk>=N){continue;}
h=gdH1(h+0x9e3779b9u);let m=gd4(h);
let an=b.y*6.283+select(fk/N,(fk-8.)/3.+.5/N,inner)*6.283+(m.x-.5)*.35;
let dir=vec2f(cos(an),sin(an));
let L=select(.7+.3*m.y,.45+.15*m.y,inner);
let ww=W*L*(.8+.4*m.z);
let l=gdRot(d,dir);
let t=l.x/L;
if(!inner){
let ls=gdRot(ds,dir);
let ts=clamp(ls.x/L,.0,1.);
let ws=ww*4.*ts*(1.-ts);
let sd=length(vec2f(max(max(-ls.x,ls.x-L),.0),max(abs(ls.y)-ws,.0)));
gdRsh=max(gdRsh,saturate(1.-sd/.25)*(1.+.3*show));
}
if(t<=.0||t>=1.){continue;}
let w=ww*3.6*pow(t,1.1)*pow(1.-t,.75)*1.15;
let e=l.y/max(w,1e-4);
if(abs(e)>=1.){continue;}
let key=select(.0,1.,inner)+m.w*.8;
if(key>o.x){o=vec4f(key,t,e,m.z);gdRos=vec3f(b.w,an,show);}
}
for(var k=0;k<2;k++){
h=gdH1(h+0x9e3779b9u);let m=gd4(h);
if(m.w>.5-.3*show){continue;}
let l=gdRot(d,gdDir(h));
let t=(l.x+1.25)/(1.3+.8*m.z);
if(t<=.0||t>=1.){continue;}
let w=gdBw/(R*s)*(.7+.3*m.y)*(1.-t*t*.95)*saturate(t*4.);
let e=(l.y-(m.y-.5)*.9)/max(w,1e-4);
if(abs(e)<1.){gdOver=vec4f(1.,t,e,m.x);}
}
}
return o;
}
fn gdTurf(p:vec2f,tx:f32)->GdL{
let z2=gdN(gdRot(p,vec2f(.28,.96)),.4,12u);
let dry=saturate(.3+.4*z2.y);
let l0=clamp(round(log2(tx/.0005)),.0,6.);
let bw=max(.0045,.0034*exp2(min(l0,3.))*exp2(max(l0-3.,.0)*.6));
let id=u32(max(l0,1.))*977u;
let rag=gdN(gdRot(p,vec2f(.6,-.8)),.07,15u)+.6*gdN(gdRot(p,vec2f(.96,.28)),.025,19u);
gdA=GdT(.0,vec2f(.0),1.,0u,vec4f(.5),.0);gdB=gdA;gdDm=.0;
gdPick(p,vec2f(1.,.0),.68,13u,.85,.2,rag.x*.45);
gdPick(p,vec2f(.6,.8),.32,14u,1.,.3,rag.y*.45);
if(l0<4.){gdPick(p,vec2f(.28,-.96),.15,16u,.6,.4,rag.x*.45);}
gdTop=vec4f(-1.,.0,.0,.0);gdAux=vec3f(.0);
if(gdA.key>.0){
let nf=select(2,1,l0>4.);
gdClumpBlades(gdA,bw,id,dry,nf);
if(gdB.key>.0&&l0<5.){gdClumpBlades(gdB,bw,id,dry,nf);}
}
let top=gdTop.x>=.0;
var bedv=.0;
if(!top&&l0<5.){
let full=gdN(gdRot(p,vec2f(.8,-.6)),.16,29u);
gdBed(gdRot(p,vec2f(.8,.6)),bw*1.2,id,dry,saturate(.95+.5*full.x));
if(gdTop.x<.0){
gdBed(gdRot(p,vec2f(.28,-.96))+3.7,bw*1.,id+5u,dry,2.);
if(gdTop.x<.0){gdBed(gdRot(p,vec2f(-.6,.8))+7.1,bw*1.3,id+9u,dry,2.);}
if(gdTop.x>=.0){gdTop.x*=.45;}
}
bedv=full.y;
}
let green=vec3f(.94,1.04,.93);let straw=vec3f(1.14,1.06,.98);
let patchy=clamp(rag.x*.7+rag.y*.7+bedv*.8,-1.2,1.2);
var c=vec3f(.62,.65,.58)*(1.+.3*patchy);
var hh=.0;var k=-.55+.2*patchy;
if(gdTop.x<.0&&l0<5.){let m=gdCrumb(gdRot(p,vec2f(.6,.8)),bw*5.,95u,.9);let m2=gdCrumb(gdRot(p,vec2f(.96,-.28))+1.7,bw*2.6,96u,.9);let z=max(m.x,m2.x*.8)-.3;c*=1.+.6*z+.3*(m.y-.5)*m.z;hh=bw*1.2*z;k+=.8*z;}
if(gdTop.x>=.0){
let rnd=fract(gdTop.w*7.7);
let cc=mix(green,straw,step(gdTop.w,gdAux.y*.8));
let lv=select((.7+.5*gdTop.x+.16*gdAux.x+(gdAux.z-.5)*.4)*(1.+.22*patchy),1.02+.26*gdAux.x+(gdAux.z-.5)*.14,top);
let fold=1.+select(.12,.1,top)*sign(gdTop.z)*select(-1.,1.,rnd>.5);
c=cc*lv*select(.8+.4*rnd,.88+.24*rnd,top)*select(.75+.5*gdTop.y,.8+.38*gdTop.y,top)*fold;
hh=bw*(select(.1+.6*gdTop.x+.5*gdAux.x,.35+.3*gdAux.x,top)+.1*rnd+select(1.1,.4,top)*(1.-abs(gdTop.z)));
k=select(-.45+.6*gdTop.x+.25*gdAux.x+.3*(gdAux.z-.5)+.2*patchy+.1*gdTop.y,-.05+.4*gdAux.x,top)+.1*gdTop.y;
}
let vol=gdDm;
c*=.92+.14*vol;k+=.15*vol-.07;
gdRsh=.0;gdRos=vec3f(.0);gdOver=vec4f(.0);gdBw=bw;
var covered=false;
if(l0<5.){
let l=gdRosette(p,max(.16,bw*16.),24u,.6);
let over=gdOver.x>.0;
if(over){
c=mix(green,straw,step(gdOver.w,dry*.8+.1))*(.9+.35*gdOver.y)*(.92+.2*fract(gdOver.w*7.7))*(1.+.08*sign(gdOver.z));
k=.2;hh=bw*(.5+.3*(1.-abs(gdOver.z)));
}
covered=over;
if(l.x>=.0&&!over){
covered=true;
let cc=mix(vec3f(.86,1.08,.9),vec3f(.98,1.08,.84),gdRos.x)*mix(vec3f(1.),vec3f(.94,1.06,.96),gdRos.z);
let rib=1.-smoothstep(.0,.14,abs(l.z));
let inner=step(1.,l.x);
let lit=.1*dot(vec2f(cos(gdRos.y),sin(gdRos.y)),vec2f(-.669,.743));
c=cc*(1.12+.04*gdRos.z+.14*inner+lit*(1.+.5*gdRos.z))*(.78+.28*smoothstep(.0,.5,l.y))*(.92+.16*l.w)*(1.+.09*sign(l.z)+.1*rib-.1*smoothstep(.75,1.,abs(l.z)));
k=.25+.15*l.y+.12*gdRos.z;
hh=bw*(.4+.25*(1.-abs(l.z))*smoothstep(.0,.3,l.y));
}
}
if(!covered&&gdRsh>.0){c*=1.-.45*gdRsh;k-=.5*gdRsh;}
if(l0>4.){
return GdL(.03+(hh+vol*.03-.03)*.6,vec3f(.96,.98,.94)+(c-vec3f(.8,.85,.76))*.6,k*.5,.0);
}
return GdL(hh+vol*.03,c,k*.6,.0);
}
fn gdScree(p:vec2f,tx:f32)->GdL{
let pr=gdRot(p,vec2f(.8,.6));
let z1=gdN(pr,1.,31u);
let z2=gdN(gdRot(p,vec2f(.28,.96)),.35,32u);
let z0=gdN(gdRot(p,vec2f(.6,-.8)),1.3,36u);
let pw=p+z2*.1+z0*.25;
let F=gdClumps(pw,.9,33u,.55,tx,.15*z2.y,.9*z0.y+.5*z1.x);
let zn=.4*z1.x+.3*z2.x+1.8*(F.x-.25);
let big=smoothstep(-.2,.5,zn);
let mid=smoothstep(-.6,.1,zn);
let near=mix(.6,1.,smoothstep(.001,.008,tx));
let mound=.05*F.x*near;
let tone=1.+near*(.22*(F.x-.25)+.16*F.y+.12*F.z);
let cav=near*.45*(F.x-.25);
var g=GdL(.0,vec3f(.8)*tone*gdTint(z1.y*.03),-.4,.08);
var s=.2;
var floorH=.0;
for(var i=0;i<5;i++){
let fi=f32(i);
let fade=txFade(s*.9,tx);
let amp=s*(.36-.04*fi);
var dens=1.;var n=4;var rad=.7;
if(i==0){dens=.06+.85*big;n=9;rad=.9;}
if(i==1){dens=.3+.6*mid;n=4;rad=.62;}
if(i>=2){dens=.9;n=4;rad=.66;}
let cover=min(dens*.75,.8);
let meanH=floorH+amp*.45*cover;
let fill=GdL(max(g.h,meanH),mix(g.c,vec3f(.98)*tone,cover*.8),mix(g.k,.0,cover*.8),.0);
var unresolved=g;if(g.h<meanH){unresolved=fill;}
var res=unresolved;
if(fade>.0&&g.h>floorH+amp*1.3){res=g;}else if(fade>.0){
let rot=select(vec2f(.6,.8),vec2f(.96,-.28),(i&1)==1);
let e=gdChips(g,gdRot(p,rot)+fi*3.7,s,40u+u32(i),n,dens,rad,floorH,amp,vec3f(1.)*tone,.26,select(.95,.6,i>=2),-.04,select(1.,.7,i>=3));
res=gdMix(unresolved,e,fade);
}
g=res;
floorH-=amp*.02;
s*=.45;
}
let fG=txFade(.003,tx);
if(fG>.0){
let gr=gdN(gdRot(p,vec2f(.6,.8)),.004,47u);
let gr2=gdN(p,.013,48u);
g.c*=1.+fG*(.12*gr.x+.08*gr2.x);
g.h+=fG*.0004*gr2.y+fG*.00015*gr.y;
}
return GdL(g.h+mound,g.c,g.k+cav,g.r);
}
fn gdLitter(p:vec2f,tx:f32)->GdL{
let z1=gdN(gdRot(p,vec2f(.8,.6)),1.1,51u);
let z2=gdN(gdRot(p,vec2f(.28,.96)),.3,52u);
let f3=txFade(.08,tx);
var z3=vec2f(.0);
if(f3>.0){z3=gdN(gdRot(p,vec2f(.6,-.8)),.12,63u)*f3;}
let zn=.45*z1+1.*z2+.35*z3;
let leafy=smoothstep(-.2,.6,zn.x);
let fresh=saturate(.45+.6*z2.x-.3*z1.y);
let mound=.012*(z1.x*.5+z2.y*.6)+.004*z3.x;
let duff=vec3f(.8,.79,.8)*(1.+.1*z3.y);
let A=vec3f(1.,.98,.98);let Bc=vec3f(1.25,1.12,.96);
let LA=vec3f(1.18,1.06,.94);let LB=vec3f(.98,.92,.9);
var e=GdL(.0,mix(duff,mix(A,Bc,fresh)*.95,.6),-.2,.05);
let fM=txFade(.03,tx);
if(fM>.0){
let l0=clamp(floor(log2(tx/.0005)+.01),.0,5.);
let sc=exp2(max(l0-2.,.0)*.7);
let s=.035*sc;
let w=max(.028,.9*tx/s);
let id=u32(max(l0-2.,.0))*13u;
var n=GdL(-.002,duff*.88,-.4,.08);
n=gdStrands(n,p,s,57u+id,select(3,2,l0>.0),1.,.78,w,.4,.12,-.001,.004*sc,A,Bc,fresh,.25,-.04);
n=gdStrands(n,gdRot(p,vec2f(.6,.8)),s*.8,58u+id,select(2,1,l0>3.),1.,.78,w*1.2,.4,.12,.0,.004*sc,A,Bc,fresh,.25,-.04);
e=gdMix(e,n,fM);
}
let fL=txFade(.035,tx);
let leafAvg=gdMix(e,GdL(.006,mix(LA,LB,.4)*.93,.0,-.05),leafy*.6);
if(fL>.0){
var l=gdFall(e,p,.07,68u,.06+.5*leafy,.008,.006,LA,LB,.4);
if(leafy>.1){l=gdFall(l,gdRot(p,vec2f(.6,.8)),.06,69u,.5*leafy-.05,.007,.006,LA*.95,vec3f(1.04,1.04,.9),.3);}
e=gdMix(leafAvg,l,fL);
}else{e=leafAvg;}
let fC=txFade(.08,tx);
var cush=.0;
if(fC>.0){
var C=gdPad(vec4f(.0),p,.3,64u,-.6,1.6,.03*z3.y,.0);
C=gdPad(C,p+.07,.16,65u,-.6,1.6,.03*z3.x,.0);
if(C.x>.0){
let top=C.y*(1.-.25*C.w);
var mc=vec3f(.9,1.06,.86)*(.95+.1*C.z)*(.78+.32*top);
var mk=-.2+.5*top;
var mh=.0;
let fG=txFade(.012,tx);
if(fG>.0){
let gr=gdN(p,.014,22u)*fG;
let gr2=gdN(gdRot(p,vec2f(.6,.8)),.045,20u);
mc*=1.+.22*gr.x+.16*gr2.x;
mk+=.2*gr.y+.15*gr2.y;
mh=.0015*gr.y+.004*gr2.y;
}
cush=saturate(C.y/clamp(tx*50.,.15,.7))*fC;
e=gdMix(e,GdL(.006+mh,mc,mk,.1),cush);
cush=.5*C.x*cush;
}
}
let fT=txFade(.02,tx);
if(fT>.0){
let tw=max(1.,tx/.003);
var t=gdStrands(GdL(-1.,e.c,.0,.0),gdRot(p,vec2f(.28,.96)),.2,60u,1,.9,.7,.02*min(tw,1.8),.5,.3,.0,.006,vec3f(.76,.74,.76),vec3f(1.12,1.1,1.1),.4,.15,.0);
t=gdStrands(t,p,.5,61u,1,.5,.7,.016*min(tw,1.5),.5,.25,.004,.01,vec3f(.78,.76,.76),vec3f(1.12,1.1,1.1),.4,.15,.0);
if(t.h>-.5){e=gdMix(e,GdL(max(e.h,.0)+.006+t.h,t.c,.15,.0),fT);}
}
let fK=txFade(.03,tx);
if(fK>.0){
let s=.3;let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
var k=e;
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);let h=gdH(c+oi,62u);let a=gd4(h);
if(a.w>.3){continue;}
let d=(f-(vec2f(oi)+.25+.5*a.xy))*s;
let L=.03+.025*a.z;
if(dot(d,d)>L*L){continue;}
let l=gdRot(d/L,gdDir(gdH1(h)));
let W=.45*(1.-.35*l.x);
let y=l.y/W;let ee=l.x*l.x+y*y;
if(ee>=1.){continue;}
let body=sqrt(1.-ee);
let sc=vec2f(l.x*6.+y*2.2,l.x*6.-y*2.2);
let sf=fract(sc)-.5;
let scale=saturate(1.-1.6*max(abs(sf.x),abs(sf.y)));
let z=.004+L*.4*body*(.85+.15*scale);
if(z>k.h){k=GdL(z,vec3f(.98,.9,.86)*(.7+.55*scale),-.35+.6*scale,.0);}
}
e=gdMix(e,k,fK);
}
let mod1=z1.y*.5+z2.y*.6;
return GdL(mound+cush+e.h*.6,e.c*(1.+.03*mod1+.03*z3.y),e.k*.9+.1*z2.y,e.r);
}
fn gdCrumb(p:vec2f,s:f32,seed:u32,dens:f32)->vec3f{
var o=vec3f(.0);
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let h=gdH(c+oi,seed);let a=gd4(h);
if(a.w>dens){continue;}
let R=.3+.42*a.z*a.z+.05;
let d=(f-(vec2f(oi)+.3+.4*a.xy))/R;
let b=gd4(gdH1(h));
var l=gdRot(d,gdDir(h ^ 0x68e31da4u));
l.y*=1.+.5*b.x;
l.x+=.25*(b.y-.5)*l.y*2.;
let e=max(length(l),max(abs(l.x)*(1.1+.3*b.z),abs(dot(l,vec2f(.6,.8)))*(1.1+.4*b.w)));
if(e>=1.){continue;}
let z=sqrt(1.-e*e)*(.6+.4*b.z)+.15*l.x*(b.y-.5)*(1.-e);
if(z>o.x){o=vec3f(z,b.w,1.);}
}
return o;
}
fn gdSoil(p:vec2f,tx:f32)->GdL{
let z1=gdN(gdRot(p,vec2f(.8,.6)),1.,71u);
let z2=gdN(gdRot(p,vec2f(.28,.96)),.4,72u);
let f3=txFade(.1,tx);
var z3=vec2f(.0);
if(f3>.0){z3=gdN(gdRot(p,vec2f(.6,-.8)),.12,79u)*f3;}
let zn=.8*z1+.8*z2+.3*z3;
let clod=smoothstep(-.1,.35,zn.x);
let grit=smoothstep(-.2,.4,zn.y)*(1.-.5*clod);
let mound=.01*(z1.y*.5+z2.x*.6)+.005*clod;
let tone=1.+.06*z2.y+.06*z3.x-.06*clod;
var g=GdL(.0,vec3f(tone)*gdTint(zn.y*.04),.0,.05);
let fF=txFade(.006,tx);
if(fF>.0){
let gr=gdN(p,.006,77u)*fF;
let gr2=gdN(gdRot(p,vec2f(.6,.8)),.0025,78u)*txFade(.0025,tx);
g.c*=1.+.1*gr.x+.1*gr2.x;
g.h+=.0006*gr.y+.0003*gr2.y;
g.k+=.15*gr.y;
}
let fM=txFade(.02,tx);
if(fM>.0){let gr=gdN(gdRot(p,vec2f(.8,.6)),.022,76u)*fM;g.c*=1.+.07*gr.x;g.h+=.0015*gr.y;}
let bare=g;
var s=.1;
for(var i=0;i<2;i++){
let fade=txFade(s*.6,tx);
if(fade>.0&&clod>.0){
let rot=select(vec2f(.6,.8),vec2f(.96,-.28),i==1);
let amp=s*.25;
g=gdMix(g,gdChips(g,gdRot(p,rot)+z3*s*.15,s,74u+u32(i),4,clod*(.6+.3*f32(i)),.6,.0,amp,vec3f(tone*1.04),.16,.6,.06,.7),fade);
}
s*=.5;
}
let fR=txFade(.004,tx);
if(fR>.0){
g=gdMix(g,gdStrands(g,p+z3*.02,.06,80u,1,.5*(1.-grit),.78,.016,.7,1.,.0,.006,vec3f(1.2,1.14,1.06),vec3f(.8,.76,.74),.4,.15,.0),fR);
}
let stone=vec3f(1.08,1.07,1.06);
var keep=1.;
s=.16;
for(var i=0;i<5;i++){
let fi=f32(i);
let fade=txFade(s*.5,tx);
let dens=min(.02+.05*fi+grit*(.15+.13*fi),.8);
let avg=gdMix(g,GdL(g.h,stone,.0,.0),dens*.3);
keep*=1.-dens*.3*(1.-fade);
if(fade>.0){
let amp=s*.18;
let rot=select(vec2f(.28,-.96),vec2f(.8,.6),(i&1)==1);
g=gdMix(avg,gdChips(g,gdRot(p,rot)+fi*5.1,s,81u+u32(i),4,dens,.5,amp*.1,amp,stone,.25,.8,-.03,1.),fade);
}else{g=avg;}
s*=.5;
}
if(g.h==bare.h){
let fill=1.-.5*max(clod,grit);
var dh=.0;var dc=.0;var dk=.0;
let wp=p+z3*.02;
let lump=saturate(.55+.6*z3.y+.3*z2.x);
let f0=smoothstep(.0025,.006,tx)*txFade(.04,tx);
if(f0>.0){
let m=gdCrumb(gdRot(wp,vec2f(.8,-.6))+2.1,.09,94u,.45+.45*lump);
dh+=f0*(m.x-.18)*.012;dc+=f0*((m.x-.18)*.3+(m.y-.5)*.24*m.z);dk+=f0*(m.x-.18)*.8;
}
let f1=txFade(.03,tx);
if(f1>.0){
let m=gdCrumb(gdRot(wp,vec2f(.6,.8)),.045,91u,.35+.55*lump);
dh+=f1*(m.x-.15)*.006;dc+=f1*((m.x-.15)*.25+(m.y-.5)*.2*m.z);dk+=f1*(m.x-.16)*.7;
}
let f2=txFade(.012,tx);
if(f2>.0){
let m=gdCrumb(gdRot(wp,vec2f(.96,-.28))+1.3,.017,92u,.6+.35*lump);
dh+=f2*(m.x-.2)*.003;dc+=f2*((m.x-.2)*.3+(m.y-.5)*.28*m.z);dk+=f2*(m.x-.21)*.7;
}
let f4=txFade(.004,tx);
if(f4>.0){
let m=gdCrumb(gdRot(p,vec2f(.28,.96)),.007,93u,.9);
dh+=f4*(m.x-.235)*.0016;dc+=f4*((m.x-.235)*.4+(m.y-.5)*.4*m.z);dk+=f4*(m.x-.235)*.6;
}
g.h+=dh*fill;g.c*=1.+dc*fill*keep;g.k+=dk*fill*keep;
}
return GdL(g.h*.8+mound+.003*z3.y,g.c,g.k+.1*z2.x,g.r);
}
fn gdPad(o0:vec4f,p:vec2f,s:f32,seed:u32,dens0:f32,dz:f32,rag:f32,sf:f32)->vec4f{
var o=o0;
let q=p/s;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let a=gd4(gdH(c+oi,seed));
let R=.68*(.6+.4*a.z);
let ctr=vec2f(oi)+.2+.6*a.xy;
let d=(f-ctr)/R;
let r2=dot(d,d);
if(r2>=1.){continue;}
if(a.w>dens0+dz){continue;}
if(a.w>dens0&&a.w>dens0+dz*saturate(.5+1.2*gdN((fl+ctr)*s,.6,52u).y)){continue;}
let b=fract(a.zxy*vec3f(7.3,5.1,9.7)+a.w);
let an=atan2(d.y,d.x);
let lim=.92+.03*sin(an*2.+b.x*30.)+.02*sin(an*3.+b.y*30.)+rag;
let r=sqrt(r2)/lim;
if(r>=1.){continue;}
let dm=mix(sqrt(1.-r*r),(1.-r*r)*(1.4-.4*(1.-r*r)),sf);
let hh=dm*R*s*(.3+.15*b.z);
let gapd=(hh-o.x)/(s*(.04+.08*sf));
let cr=select(.0,1.-saturate(abs(gapd)),o.x>.0);
let w=select(1.,saturate(.5+.5*gapd),o.x>.0);
let sm=max(hh,o.x)+sf*s*.03*cr*cr*saturate(min(hh,o.x)/(s*.05));
o=vec4f(sm,mix(o.y,dm,w),select(select(o.z,b.z,hh>o.x),mix(o.z,b.z,w),sf>.0),max(o.w,cr*mix(1.,saturate(min(hh,o.x)/(s*.06)),sf)));
}
return o;
}
fn gdMoss(p:vec2f,tx:f32)->GdL{
let z1=gdN(gdRot(p,vec2f(.8,.6)),.8,91u);
let z2=gdN(gdRot(p,vec2f(.28,.96)),.28,92u);
let f3=txFade(.025,tx);
var z3=vec2f(.0);
if(f3>.0){z3=gdN(gdRot(p,vec2f(.6,-.8)),.025,93u)*f3;}
let f4=txFade(.006,tx);
var z4=vec2f(.0);
if(f4>.0){z4=gdN(gdRot(p,vec2f(.96,.28)),.006,94u)*f4;}
let f5=txFade(.0018,tx);
var z5=vec2f(.0);
if(f5>.0){z5=gdN(gdRot(p,vec2f(.6,.8)),.0018,95u)*f5;}
let lush=saturate(.6+.5*z1.x+.5*z2.y);
let rag=.015*z3.x+.01*z4.x;
let pw=p+z2*.02;
let avg=GdL(.015,vec3f(1.,1.02,.93)*(.96+.06*lush),.0,.0);
var g=avg;
let fC=txFade(.1,tx);
if(fC>.0){
var C=gdPad(vec4f(.0),pw,.24,96u,.45,.55,rag,1.);
C=gdPad(C,gdRot(pw,vec2f(.6,.8)),.14,97u,.75,.3,rag,1.);
let f1=txFade(.04,tx);
if(f1>.0){let C1=gdPad(C,gdRot(pw,vec2f(.28,-.96)),.08,98u,.9,.0,rag,1.);C=mix(C,C1,f1);}
let ins=smoothstep(.0,clamp(tx*60.,.35,.7),C.y);
let top=C.y*(1.-.12*C.w);
let tint=mix(vec3f(.96,1.03,.95),vec3f(1.08,1.03,.9),C.z);
let body=GdL(C.x,tint*(.88+.22*top)*(.94+.12*C.z),-.15+.35*top,.0);
g=gdMix(avg,gdMix(GdL(.0,vec3f(.87,.88,.83),-.2,.0),body,ins),fC);
}
let vel=.12*z3.y+.2*z4.y+.3*z5.x;
g.c*=(1.+vel)*(1.+.05*z1.y+.05*z2.x);
g.h+=.0008*z3.y+.0006*z4.y+.00025*z5.y+.01*z2.y;
g.k+=.12*z3.y+.15*z4.y+.15*z5.y;
return g;
}
const gdSun=vec2f(-.669,.743);
var<private>gdJ:vec2f;
var<private>gdW:vec2f;
var<private>gdTx:f32;
var<private>gdSh:f32;
var<private>gdE:vec4f;
var<private>gdL2:f32;
fn gdOne(d:vec2f,R:f32,h:u32,kind:u32,ax:vec2f,thr:f32){
let aa=gdTx/R;
let al=-dot(d,gdSun)/R;
let ac=abs(dot(d,vec2f(-gdSun.y,gdSun.x)))/R;
if(al>.0&&al<thr+aa){
let wd=.85-.35*saturate(al/thr);
gdSh=max(gdSh,saturate(.5-(ac-wd)/(aa+.15))*saturate(.5-(al-thr)/(aa+.3)));
}
let r2=dot(d,d)/(R*R);
if(r2>2.){return;}
let b=gd4(h);
var q=d/R;
var e:f32;var hh:f32;var lt=.0;
if(kind<2u){
q=gdRot(q+gdJ*.22,ax);
if(kind==1u){q.y*=1.15+.35*b.x;}
let an=atan2(q.y,q.x);
let lob=select(.9+.07*sin(an*2.+b.y*6.3)+.05*sin(an*5.+b.z*6.3),.85+.08*sin(an*4.+b.y*6.3)+.08*sin(an*11.+b.z*6.3),kind==1u);
let l=length(q)/lob;
e=(l-1.)*lob;
let o1=vec2f(.35,.0)*(.6+.6*b.x);
let lm=max(max(1.-dot(q-o1,q-o1)*2.4,1.-dot(q+o1.yx*.9+o1*.5,q+o1.yx*.9+o1*.5)*2.6),1.-dot(q-vec2f(-.5,.9)*o1.x,q-vec2f(-.5,.9)*o1.x)*2.8);
hh=sqrt(saturate(1.-l*l))*(.7+.35*saturate(lm)+.15*gdJ.x);
if(kind==1u){hh=saturate(1.-l*l)*(.85+.15*sin(an*11.+b.z*6.3));}
lt=dot(d/R,gdSun);
}else{
q=gdRot(q,ax);
q.y*=select(1.1+.4*b.x,1.5+.5*b.x,kind==3u);
q.x+=q.y*(b.y-.5)*.5;
let aq=abs(q);
e=max(max(aq.x-.95,aq.y-.85),dot(aq,vec2f(.7,.7))-.95-.15*b.z);
e=max(e,dot(q,vec2f(.5,-.86))-.6-.3*b.w);
e=max(e,dot(q,vec2f(-.6,.8))-.6-.3*b.y);
e=(e+gdJ.y*select(.08,.3,kind==3u))*.85;
let f1=.75+dot(q,b.zw-.5)*.9;
let f2=.95+dot(q,vec2f(b.y-.5,.5-b.x))*1.3;
hh=min(saturate(-e*3.),min(f1,f2));
if(kind==3u){
let st=q.x*2.2+q.y*.6+gdJ.x*.4;
hh=hh*(.8+.2*smoothstep(.0,.3,fract(st)));
lt=fract(floor(st)*.37+b.z)-.5;
}
}
gdE.w=max(gdE.w,saturate(1.-e/.45));
let m=saturate(.5-e/aa);
if(m<=.0){return;}
let z=max(hh,.0)*R*(.75+.4*b.w);
if(z+m*.01*R>gdE.x){gdE=vec4f(z+m*.01*R,max(gdE.y,m),b.z*2.-1.,gdE.w);gdL2=lt;}else{gdE.y=max(gdE.y,m);}
}
fn gdShape(l:vec2f,sh:u32,w0:f32)->f32{
if(sh==1u){
let t=saturate(l.x*.5+.5);
let w=(.22+.7*t)*w0;
let toe=length(vec2f(max(l.x-.3,.0)/.68,l.y/(.9*w0)));
return max(max(abs(l.y)/w,toe),-l.x*1.05);
}
if(sh==2u){return length(vec2f(l.x,l.y/(.55*w0*(1.-.3*l.x))));}
return length(vec2f(l.x,l.y/w0));
}
fn gdGrid(l:vec2f,Rg:f32,ax:vec2f,n:f32,id:u32,dens:f32,kind:u32,sh:u32,w0:f32,thr:f32){
let cs=Rg/n;
let sl=gdRot(gdSun,ax);
let q=l*n;
let c=vec2i(floor(q+sl*.3));
for(var i=0;i<9;i++){
let ci=c+vec2i(i % 3-1,i/3-1);
let h=gdH(ci,id);let a=gd4(h);
let ctr=vec2f(ci)+.1+.8*a.xy;
let d=q-ctr;
if(dot(d,d)>1.4){continue;}
let cl=ctr/n;
let ce=gdShape(cl,sh,w0);
let t=saturate(cl.x*.5+.5);
let fan=sh==1u;
if(a.w>dens*saturate((1.2-ce)*2.2)*select(1.,.4+.7*t,fan)){continue;}
var R=(.3+.4*a.z*a.z+.08*a.x)*(1.15-.45*saturate(ce));
if(fan){R=(.22+.45*t*t)*(.75+.5*a.z);}
R=min(R,.7);
let h2=gdH1(h);
var ea=gdDir(h2);
if(kind==1u){let u=(a.y-.5)*1.2;ea=vec2f(ax.x-ax.y*u,ax.y+ax.x*u);ea=normalize(ea);}
let dw=vec2f(ax.x*d.x-ax.y*d.y,ax.y*d.x+ax.x*d.y);
gdOne(dw*cs,R*cs,h2,kind,ea,min(thr,1.15/R));
}
}
fn gdFew(d:vec2f,Rg:f32,ax:vec2f,id:u32,N:i32,kind:u32,sz:f32,thr:f32){
var h=id;
for(var i=0;i<8;i++){
if(i>=N){break;}
h=gdH1(h+u32(i)*0x9e3779b9u);
let a=gd4(h);
let fi=f32(i)/f32(N);
let an=f32(i)*2.4+a.x*1.5;
let rr=select(.2+.4*sqrt(fi)+.08*a.y,.06,i==0);
var o=vec2f(cos(an),sin(an)*.7)*rr;
var ea=gdDir(h);
if(kind==3u){o=vec2f((fi-.3)*.9+(a.x-.5)*.2,(a.y-.5)*.4);let u=(a.w-.5)*.5;ea=normalize(vec2f(ax.x-ax.y*u,ax.y+ax.x*u));}
let ow=vec2f(ax.x*o.x-ax.y*o.y,ax.y*o.x+ax.x*o.y);
let R=Rg*sz*(1.-.55*fi)*(.8+.4*a.z);
gdOne(d-ow*Rg,R,h ^ 0x68e31da4u,kind,ea,thr);
}
}
fn gdUnit(p:vec2f,G:f32,seed:u32,stone:bool,occ:f32,big:f32)->GdL{
var o=GdL(.0,vec3f(.0),.0,.0);
let q=p/G;let fl=floor(q-.5);let f=q-fl;let c=vec2i(fl);
gdW=gdN(p,G*.3,seed+3u);
let flow=select(vec2f(.8,.6),vec2f(.6,.8),stone);
for(var i=0;i<4;i++){
let oi=vec2i(i&1,i>>1);
let h=gdH(c+oi,seed);let a=gd4(h);
if(a.w>occ*1.5){continue;}
let R=.45+.2*a.z;
let ctr=vec2f(oi)+.3+.4*a.xy;
let d=(f-ctr)/R;
if(dot(d,d)>1.33){continue;}
let zn=gdN((fl+ctr)*G,G*2.6,seed+7u);
if(a.w>occ*saturate(.85+1.3*zn.x)){continue;}
let h2=gdH1(h);let b=gd4(h2);
let u=(b.z-.5)*select(2.,1.,stone)+zn.y*1.;
let ax=normalize(vec2f(flow.x-flow.y*u,flow.y+flow.x*u));
let l=gdRot(d,ax)+gdW*.12;
let Rg=R*G;
let k=fract(b.x*.8+.5+.45*zn.y);
let w0=.55+.3*b.y;
var sh=0u;
if(stone){sh=select(1u,2u,k>.6);}
let an=atan2(l.y,l.x);
let e=gdShape(l,sh,w0)+gdJ.x*.14+select(.2,.12,stone)*(sin(an*2.+b.y*9.)+.6*sin(an*5.+b.z*9.));
let px=Rg/gdTx;
let m=saturate((1.-e)/max(select(.25,.35,stone),3./px));
let edge=saturate(1.-(sqrt(dot(d,d))-1.)/.15);
gdE=vec4f(.0);gdSh=.0;gdL2=.0;
var base=vec3f(.0);var col=vec3f(.0);
var amp=.6;var shk=.6;var bh=.0;var spr=.1;
let t=saturate(l.x*.5+.5);
if(!stone){
if(b.x<.08*big+.03){
gdFew(d*Rg,Rg,ax,h2,4,3u,.42,1.1);
col=vec3f(.14,.12,.3)+.08*gdL2;amp=.8;shk=.55;spr=.08;
base=vec3f(.05,.04,.02)*.8;
}else if(k<.42){
gdFew(d*Rg,Rg,ax,h2,8,0u,.27,2.);
col=select(vec3f(-.36,-.27,-.36),vec3f(-.14,-.3,-.38),gdE.z>.7)+.1*gdL2;
amp=1.;shk=.6;spr=.06;
base=vec3f(-.04,-.02,-.04);
}else{
let dry=b.w>.45;
base=select(vec3f(-.13,-.07,-.12),vec3f(.15,.11,.03),dry);
gdGrid(l,Rg,ax,3.1,h2,1.,1u,0u,w0,1.3);
col=base+select(vec3f(.06,.08,.05),vec3f(.08,.07,.04),dry)+.05*gdL2;
amp=.7;shk=.5;spr=.08;
}
}else if(sh==1u){
let stri=sin(l.y/(.2+.6*t)*9.+b.w*20.+gdJ.y);
base=vec3f(.24-.18*t)+.05*stri*(1.-.7*t);
gdGrid(l,Rg,ax,3.6,h2,1.,2u,1u,w0,1.2);
col=vec3f(.1);amp=.9;shk=.55;spr=.3;
bh=.08*(1.-.6*t)*saturate(1.-e*e);
}else{
base=vec3f(.22,.21,.2);
gdGrid(l,Rg,ax,4.2,h2,.9,2u,2u,w0,1.1);
col=vec3f(.16);amp=.8;shk=.5;spr=.3;
bh=.07*saturate(1.-e*e);
}
let cv=gdE.y*edge;
let ao=gdE.w*(1.-gdE.y)*edge;
o.c=mix(o.c+base*m,col+spr*gdE.z,cv);
o.h=max(o.h,gdE.x*amp*edge)+bh*Rg;
o.k=o.k-.4*ao+.05*cv;
o.c-=vec3f(.08)*ao;
o.r=max(o.r*(1.-cv),gdSh*shk*(1.-gdE.y)*edge);
}
return o;
}
fn gdLand(p:vec2f,tx:f32,part:u32)->GdL{
gdTx=tx;
gdJ=gdN(p,tx*3.5,191u)*.5+gdN(gdRot(p,vec2f(.6,.8)),tx*8.,192u)*.45;
let stone=(part&1u)==1u;
var o=GdL(.0,vec3f(1.),.0,.0);
let u=log2(tx*72./.5);
let i0=floor(u);
for(var k=-1;k<=2;k++){
let i=i0+f32(k);
let w=1.-smoothstep(.35,1.1,abs(u-i)*select(1.,1.6,tx<.02));
if(w<=.01){continue;}
let G=.5*exp2(i);
let L=gdUnit(p+i*37.1,G,300u+u32(i+8.)*16u+select(0u,500u,stone),stone,.85,saturate(i/3.));
o.h+=L.h*w;o.c+=L.c*w;o.k+=L.k*w;o.r=max(o.r,L.r*w);
}
return o;
}
const gdCal=array<vec4f,82>(
vec4f(1.021,.9837,1.038,.0),vec4f(.0173,.0253,.5346,.387),
vec4f(1.025,.9879,1.043,.0),vec4f(.019,.0204,.53,.417),
vec4f(1.033,.9973,1.052,.0),vec4f(.0235,.00751,.519,.375),
vec4f(1.041,1.005,1.06,.0),vec4f(.0324,-.00179,.5079,.344),
vec4f(1.08,1.041,1.098,.0),vec4f(.0388,-.0269,.47,.355),
vec4f(1.186,1.185,1.184,.0),vec4f(.0268,-.255,.682,.5418),
vec4f(1.182,1.181,1.18,.0),vec4f(.0268,-.248,.6857,.6382),
vec4f(1.179,1.178,1.177,.0),vec4f(.0272,-.242,.6703,.7587),
vec4f(1.176,1.175,1.174,.0),vec4f(.0296,-.234,.6294,.792),
vec4f(1.183,1.182,1.182,.0),vec4f(.0342,-.244,.5572,.7621),
vec4f(1.118,1.097,1.153,.0),vec4f(.0105,-.0275,.7525,.431),
vec4f(1.125,1.104,1.159,.0),vec4f(.0105,-.0333,.7455,.5612),
vec4f(1.102,1.084,1.139,.0),vec4f(.0106,-.0103,.7703,.7582),
vec4f(1.091,1.074,1.128,.0),vec4f(.011,.0041,.7798,.9641),
vec4f(1.095,1.079,1.132,.0),vec4f(.0112,.000189,.7657,1.161),
vec4f(1.087,1.086,1.086,.0),vec4f(.00473,-.121,.7251,.8013),
vec4f(1.087,1.087,1.086,.0),vec4f(.00467,-.123,.7282,.8824),
vec4f(1.083,1.083,1.082,.0),vec4f(.00457,-.118,.7818,1.073),
vec4f(1.057,1.058,1.057,.0),vec4f(.00448,-.0885,1.021,1.201),
vec4f(1.037,1.037,1.037,.0),vec4f(.0044,-.0638,1.181,1.238),
vec4f(.9709,.9677,1.014,.0),vec4f(.0244,.0619,.6561,1.005),
vec4f(.9729,.9697,1.016,.0),vec4f(.0243,.0593,.8762,.9799),
vec4f(.974,.9709,1.017,.0),vec4f(.0242,.0575,.9269,.9122),
vec4f(.973,.97,1.016,.0),vec4f(.0242,.0588,1.227,.8777),
vec4f(.9751,.9719,1.017,.0),vec4f(.0238,.0552,1.144,.7236),
vec4f(1.027,1.031,1.029,.0102),vec4f(.00106,-.135,1.6,2.31),
vec4f(1.018,1.011,1.036,.0331),vec4f(.0223,-.0188,1.42,1.237),
vec4f(1.016,1.009,1.034,.0342),vec4f(.0425,-.02,1.456,1.222),
vec4f(1.02,1.013,1.038,.0344),vec4f(.0914,-.0195,1.412,1.202),
vec4f(1.022,1.014,1.038,.0349),vec4f(.188,-.0205,1.415,1.163),
vec4f(1.019,1.011,1.038,.0342),vec4f(.381,-.02,1.413,1.212),
vec4f(1.02,1.012,1.035,.0326),vec4f(.6799,-.0194,1.451,1.222),
vec4f(1.016,1.01,1.034,.0335),vec4f(1.407,-.0198,1.445,1.219),
vec4f(.9736,.9741,.9746,.00995),vec4f(.00628,-.0122,1.548,1.317),
vec4f(.9639,.9645,.9651,.0135),vec4f(.0216,-.0165,1.57,1.248),
vec4f(.9624,.963,.9637,.0142),vec4f(.045,-.0172,1.534,1.205),
vec4f(.962,.9626,.9632,.014),vec4f(.0906,-.0174,1.534,1.185),
vec4f(.9628,.9634,.964,.0138),vec4f(.178,-.0172,1.545,1.198),
vec4f(.9651,.9657,.9663,.013),vec4f(.335,-.016,1.578,1.278),
vec4f(.9652,.9657,.9663,.0133),vec4f(.6782,-.0161,1.6,1.255),
vec4f(.9638,.9644,.965,.0139),vec4f(1.379,-.0167,1.565,1.214));
fn gdNear(p:vec2f,texel:f32,part:u32)->Detail{
var g=GdL(.0,vec3f(1.),.0,.0);
let tx=max(texel,.0001);
var pt=min(part,4u);
if(tx>.012){pt=pt&1u;}
let fw=select(smoothstep(.009,.015,tx),smoothstep(.01,.024,tx),pt==0u);
if(fw<1.){
switch pt{
case 0u:{g=gdTurf(p,tx);}
case 1u:{g=gdScree(p,tx);}
case 2u:{g=gdLitter(p,tx);}
case 4u:{g=gdMoss(p,tx);}
default:{g=gdSoil(p,tx);}
}
}
g.c=mix(vec3f(dot(g.c,vec3f(.3,.5,.2))),g.c,.45);
g.r=.0;
if(fw>.0){
var L=gdLand(p,tx,pt);
if(fw<1.){g.c=1.+(g.c-vec3f(.96,.98,.94))*.6;g.h=(g.h-.03)*.4;}
g=gdMix(g,L,fw);
}
let lv=u32(clamp(round(log2(tx/.0005)),.0,12.));
let o=select(pt*5u+lv,20u+(pt&1u)*8u+lv,lv>4u)*2u;
let A=gdCal[o];let B=gdCal[o+1u];
var d=txDetail0();
d.color=clamp(1.+(g.c*A.xyz-1.)*B.z,vec3f(.3),vec3f(1.9));
d.rough=clamp(g.r-A.w,-.5,.5);
d.height=clamp((g.h-B.x)*B.w,-max(.5,tx*30.),max(.5,tx*30.));
d.cavity=clamp(g.k-B.y,-1.,1.);
return d;
}
const fmCal = array<vec4f, 32>(vec4f(-0.0196,-0.0137,-0.0314,-0.0118),vec4f(0.0486,-0.0433,0.0,0.0),vec4f(-0.0417,-0.0318,-0.0554,-0.0144),vec4f(0.110,-0.0532,0.0,0.0),vec4f(-0.0592,-0.0460,-0.0710,-0.0232),vec4f(0.321,-0.0318,0.0,0.0),vec4f(-0.0457,-0.0347,-0.0560,-0.0227),vec4f(0.527,-0.0101,0.0,0.0),vec4f(-0.00773,-0.00180,-0.0201,-0.0105),vec4f(0.957,0.00511,0.0,0.0),vec4f(0.0159,0.0173,0.00396,-0.0135),vec4f(1.33,-0.00752,0.0,0.0),vec4f(-0.0230,-0.0181,-0.0314,-0.0175),vec4f(3.48,-0.0280,0.0,0.0),vec4f(-0.0167,-0.0112,-0.0268,-0.0166),vec4f(7.89,-0.0265,0.0,0.0),vec4f(0.0288,0.0250,0.0232,-0.0209),vec4f(0.0175,-0.0422,0.0,0.0),vec4f(0.0337,0.0294,0.0274,-0.0238),vec4f(0.0473,-0.0428,0.0,0.0),vec4f(0.0455,0.0391,0.0361,-0.0246),vec4f(0.0902,-0.0457,0.0,0.0),vec4f(0.0527,0.0447,0.0411,-0.0232),vec4f(0.160,-0.0396,0.0,0.0),vec4f(0.0486,0.0412,0.0377,-0.0179),vec4f(0.264,-0.0360,0.0,0.0),vec4f(0.0551,0.0472,0.0434,-0.0239),vec4f(0.662,-0.0416,0.0,0.0),vec4f(0.0598,0.0509,0.0468,-0.0294),vec4f(1.48,-0.0474,0.0,0.0),vec4f(0.0578,0.0488,0.0447,-0.0244),vec4f(2.58,-0.0452,0.0,0.0));
// Ground seen from tens to hundreds of metres: drifts of tussocks, shrub colonies, outcrops, scree and gravel bars.
// Each family exists at fixed world sizes; a level draws the sizes that span a few to a few dozen of its texels.
const fmSun = vec2f(-0.669, 0.743);   // toward the sun, on the top plane
var<private> fmT: f32;
var<private> fmC: vec3f;
var<private> fmH: f32;
var<private> fmO: f32;
var<private> fmS: f32;
var<private> fmJ: vec2f;
fn fmQ(c: vec2i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u; return h;
}
fn fmR(c: vec2i, s: u32) -> vec4f { return unpack4x8unorm(fmQ(c, s)); }
fn fmN(p: vec2f, s: u32) -> vec2f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let c = vec2i(i);
  return mix(mix(fmR(c, s).xy, fmR(c + vec2i(1, 0), s).xy, u.x), mix(fmR(c + vec2i(0, 1), s).xy, fmR(c + vec2i(1, 1), s).xy, u.x), u.y);
}
fn fmRot(p: vec2f, d: vec2f) -> vec2f { return vec2f(d.x * p.x + d.y * p.y, d.x * p.y - d.y * p.x); }
fn fmInv(p: vec2f, d: vec2f) -> vec2f { return vec2f(d.x * p.x - d.y * p.y, d.y * p.x + d.x * p.y); }
// weight of elements size metres across at this texel
fn fmBand(size: f32, lo: f32, hi: f32) -> f32 { let n = size / fmT; return smoothstep(lo, lo * 2.0, n) * (1.0 - smoothstep(hi, hi * 2.2, n)); }
var<private> fmL: f32;   // light on the form: + lit side, - shaded side and thrown shadow
var<private> fmRk: f32;  // share of bare stone in an outcrop
var<private> fmSpread: f32 = 1.0;   // range of element sizes
var<private> fmAsp: f32 = 1.5;      // length of groups along dir

struct FmE { cov: f32, dome: f32, sh: f32, id: vec4f, lit: f32, ao: f32 };
// Scattered elements on a jittered grid. kind 0 round clump, 1 angular stone, 2 shrub crown, 3 outcrop. Presence gathers in groups gs metres across.
fn fmElems(p: vec2f, cs: f32, s: u32, dens: f32, gs: f32, g0: f32, kind: u32, asp: f32, dir: vec2f, thr: f32) -> FmE {
  var E: FmE; E.id = vec4f(0.5);
  let g = p / cs; let i = floor(g); let f = g - i; let c = vec2i(i);
  let aa = fmT / cs;
  var best = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let k = vec2i(x, y); let r = fmR(c + k, s);
    if (r.z > dens) { continue; }
    let ctr = vec2f(k) + 0.2 + 0.6 * r.xy;
    let d = f - ctr;
    if (dot(d, d) > 1.8) { continue; }
    let w = (i + ctr) * cs;
    let pr = dens * smoothstep(g0, g0 + 0.2, fmN(fmRot(w, dir) / vec2f(gs * fmAsp, gs), s + 5u).x);
    if (r.z > pr) { continue; }
    let r2 = fmR(c + k, s + 77u);
    var rad = (0.2 + 0.32 * r.w * r.w + 0.06 * r2.x) * mix(0.6, 1.0, saturate((pr - r.z) * 4.0));
    if (fmSpread > 1.0) { rad = (0.13 + 0.47 * r.w * r.w * r.w + 0.05 * r2.x) * mix(0.55, 1.0, saturate((pr - r.z) * 3.0)); }
    if (kind == 3u) { rad = 0.3 + 0.18 * r.w; }
    if (kind == 2u) { rad = 0.3 + 0.16 * r.w; }
    let a = (r2.y - 0.5) * select(1.2, 6.283, asp < 1.15);
    let dd = fmInv(vec2f(cos(a), sin(a)), dir);
    var q = fmRot(d, dd) / rad; q.y *= asp;
    var e: f32; var dome: f32; var lit: f32;
    let side = dot(d / rad, fmSun);
    if (kind == 0u) {
      let an = atan2(q.y, q.x);
      let lob = 1.0 + 0.14 * sin(an * 3.0 + r2.z * 6.28) + 0.08 * sin(an * 5.0 + r2.w * 6.28);
      let l = length(q + fmJ * 0.35) / lob; e = (l - 1.0) * rad;
      dome = sqrt(saturate(1.0 - l * l));
      lit = clamp(side * 1.1 + 0.25 * dome + fmJ.y * 0.8, -1.0, 1.0);
    } else if (kind == 2u) {
      // a crown of three or four lobes, each with its own lit side
      let an = atan2(q.y, q.x);
      let lob = 1.0 + 0.1 * sin(an * 3.0 + r2.z * 6.28) + 0.06 * sin(an * 7.0 + r2.w * 6.28);
      let l = length(q + fmJ * 0.12) / lob; e = (l - 1.0) * rad;
      dome = sqrt(saturate(1.0 - l * l));
      let o = d / rad;
      var top = -1.0; var lo = o;
      for (var j = 0; j < 4; j++) {
        let b = f32(j) * 1.7 + r2.z * 6.28;
        let cc = select(vec2f(cos(b), sin(b)) * 0.48, vec2f(0.0), j == 3);
        let rr = select(0.55, 0.62, j == 3);
        let oo = (o - cc) / rr; let hh = 1.0 - dot(oo, oo) + select(0.0, 0.3, j == 3);
        if (hh > top) { top = hh; lo = oo; }
      }
      let whole = side * 1.3 + 0.35 * dome - 0.1;
      lit = clamp(whole + 0.35 * dot(lo, fmSun) - 0.15 * saturate(0.4 - top), -1.0, 1.0);
    } else if (kind == 3u) {
      // outcrop: an uneven polygon of five sides, its top broken into three facets
      var sd = -9.0; var fn2 = vec2f(0.0, 1.0);
      for (var j = 0; j < 5; j++) {
        let b = f32(j) * 1.2566 + r2.z * 3.0 + 0.5 * sin(f32(j) * 2.4 + r2.w * 6.0);
        let nn = vec2f(cos(b), sin(b));
        let v = dot(q, nn) - (0.62 + 0.3 * fract(sin(f32(j) * 7.1 + r2.x * 31.0) * 43.7));
        if (v > sd) { sd = v; fn2 = nn; }
      }
      e = sd * rad / sqrt(asp);
      dome = saturate(-sd * 1.8);
      let o = d / rad;
      let nw = fmInv(vec2f(fn2.x, fn2.y * asp), dd);
      let rim = smoothstep(-0.32, -0.24, sd);
      let f1 = dot(o, normalize(fmSun + vec2f(-fmSun.y, fmSun.x) * (r2.w - 0.5) * 1.4)) - (r2.z - 0.5) * 0.4;
      let f2 = dot(o, normalize(vec2f(-fmSun.y, fmSun.x) + fmSun * (r2.x - 0.5))) - (r2.y - 0.5) * 0.4;
      var top = mix(-0.45, 0.4, smoothstep(-0.05, 0.05, f1)) + 0.22 * smoothstep(-0.05, 0.05, f2) - 0.1;
      let sideL = clamp(dot(normalize(nw), fmSun) * 0.9, -0.7, 0.6);
      lit = mix(top, sideL, rim);
    } else {
      let aq = abs(q);
      var sd = max(max(aq.x - 0.95, aq.y - 0.8), dot(aq, vec2f(0.7, 0.7)) - 0.95);
      sd = max(sd, dot(q, vec2f(0.5, -0.86)) - (0.55 + 0.4 * r2.z));
      e = (sd + fmJ.x * 0.2) * rad / sqrt(asp);
      dome = saturate(-sd * 2.2);
      // two facets meeting on a ridge
      let ridge = dot(d / rad, vec2f(-fmSun.y, fmSun.x) * (r2.w - 0.5)) + side - (r2.z - 0.5) * 0.5;
      lit = mix(-0.8, 0.7, smoothstep(-0.12, 0.12, ridge));
    }
    let cv = saturate(0.5 - e / aa);
    let key = dome * rad + cv * 0.01;
    if (cv > 0.0 && key > best) { best = key; E.cov = cv; E.dome = dome * rad * cs; E.id = r2; E.lit = lit; }
    E.ao = max(E.ao, saturate(1.0 - e / (0.45 * rad)));
    let al = -dot(d, fmSun); let ac = abs(dot(d, vec2f(-fmSun.y, fmSun.x)));
    let L = rad * thr;
    let wd = rad * (0.9 - 0.45 * saturate(al / L));
    let sh = saturate(0.5 - (ac - wd) / (aa * 1.5)) * saturate(0.5 - (al - L) / (aa * 2.5 + 0.2 * rad)) * step(0.0, al);
    E.sh = max(E.sh, sh);
  } }
  return E;
}
fn fmPut(E: FmE, w: f32, col: vec3f, form: f32, shade: f32, hgt: f32) {
  let cv = E.cov * w; let out = (1.0 - E.cov) * w;
  fmH = max(fmH, E.dome * hgt * w);
  fmC = mix(fmC, col, cv);
  fmL = mix(fmL, E.lit * form, cv);
  fmL = min(fmL, mix(fmL, -shade, E.sh * out));
  fmO = min(fmO, -0.5 * E.ao * out);
}
// soft-edged patch field
fn fmPatch(p: vec2f, S: f32, s: u32, dir: vec2f, asp: f32) -> vec2f {
  let q = fmRot(p, dir) / vec2f(S * asp, S);
  return fmN(q, s) + (fmN(q * 2.7, s + 1u) - 0.5) * 0.4 + fmJ * 0.05;
}
fn fmTurf(p0: vec2f) {
  // the valley is mostly seen at a slant along z, so forms reach a little further that way
  let p = p0 * vec2f(1.0, 0.62);
  let dir = vec2f(0.342, 0.94);
  // further off, colonies thin out and soften
  let far = smoothstep(0.1, 0.3, fmT);
  var S = 0.25;
  fmAsp = 1.5;
  for (var o = 0u; o < 8u; o++) {
    let s = 300u + o * 20u;
    // tussocks in long drifts
    let wt = fmBand(S * 0.7, 7.0, 18.0);
    if (wt > 0.0) {
      let E = fmElems(p, S, s + 2u, 0.95, S * 6.0, 0.36, 0u, 1.2, dir, 1.5);
      let t = E.id.z - 0.5;
      fmPut(E, wt, fmC + vec3f(0.12, 0.12, 0.06) + vec3f(0.3, 0.2, 0.05) * t, 0.7, 0.7, 0.5);
      fmH = max(fmH, E.dome * 0.6 * wt);
    }
    // dwarf shrubs in colonies; some colonies stand apart as separate crowns
    let ws = fmBand(S * 1.0, 9.0, 24.0);
    if (ws > 0.0 && o <= 6u) {
      let sep = smoothstep(0.6, 0.68, fmN(p / (S * 14.0), s + 9u).x) * (1.0 - far) * smoothstep(0.03, 0.06, fmT);
      if (sep < 1.0) {
        let E = fmElems(p + 17.0, S * 1.5, s + 3u, 0.9, S * 9.0, mix(0.46, 0.54, far), 0u, 1.1, dir, 2.0);
        let rust = step(0.88, E.id.w);
        let col = mix(vec3f(-0.5, -0.4, -0.5), vec3f(-0.25, -0.36, -0.45), rust) * (0.8 + 0.4 * E.id.z) * mix(1.0, 0.6, far);
        fmPut(E, ws * (1.0 - sep) * mix(0.6, 1.0, smoothstep(0.016, 0.032, fmT)), col, 0.8, 0.9 * mix(1.0, 0.75, far), 0.8);
      }
      if (sep > 0.0) {
        let E = fmElems(p + 17.0, S * 1.8, s + 11u, 0.95, S * 9.0, 0.3, 2u, 1.05, dir, 1.8);
        let rust = step(0.9, E.id.w);
        let col = mix(vec3f(-0.48, -0.38, -0.5), vec3f(-0.22, -0.32, -0.42), rust) * (0.8 + 0.4 * E.id.z);
        fmPut(E, ws * sep, col, 1.0, 0.95, 0.9);
      }
    }
    // a few outcrops, half sunk in the turf
    let wr = fmBand(S * 2.0, 12.0, 30.0);
    if (wr > 0.0 && o >= 2u && o <= 5u) {
      var E = fmElems(p + 41.0, S * 3.4, s + 4u, 0.5, S * 16.0, 0.5, 3u, 1.5, dir, 1.1);
      if (E.cov > 0.0 || E.sh > 0.0) {
        // turf creeps over the lower rim
        let creep = fmN(p / (S * 0.45), s + 13u).x + (fmN(p / (S * 0.16), s + 14u).x - 0.5) * 0.5;
        let inner = saturate(E.dome / (S * 0.9));
        E.cov *= smoothstep(0.42, 0.5, creep + inner * 0.6 - 0.1);
        E.sh *= 0.6; E.ao = 0.0;
        fmPut(E, wr, vec3f(0.04) + (E.id.z - 0.5) * 0.1, 0.9, 0.6, 0.25);
        fmRk = max(fmRk, E.cov * wr);
      }
    }
    S *= 2.5;
  }
  fmAsp = 1.5;
}
fn fmScree(p0: vec2f) {
  let p = p0 * vec2f(1.0, 0.8);
  let dir = vec2f(0.2, 0.98);
  var S = 0.1;
  fmSpread = 2.0; fmAsp = 2.2;
  for (var o = 0u; o < 9u; o++) {
    let s = 600u + o * 20u;
    // bars and fans: long lenses of paler stone with darker damp margins
    let wb = fmBand(S * 4.0, 10.0, 26.0);
    if (wb > 0.0) {
      let n = fmPatch(p, S * 4.0, s, dir, 2.4);
      let e = clamp(fmT / (S * 4.0) * 2.5, 0.06, 0.18);
      let m = smoothstep(0.58 - e, 0.58 + e, n.x);
      let damp = smoothstep(0.62 - e, 0.62 + e, n.y) * (1.0 - m);
      fmC += (vec3f(0.22, 0.2, 0.18) * m + vec3f(-0.2, -0.2, -0.18) * damp) * wb * mix(0.5, 1.0, smoothstep(0.03, 0.1, fmT));
      fmH += m * S * 0.3 * wb;
    }
    // stones graded along the lenses: coarse inside, fine at the margins, quiet gravel between
    let wt = fmBand(S * 0.8, 7.0, 18.0);
    if (wt > 0.0) {
      let E = fmElems(p, S * 1.0, s + 2u, 0.95, S * 6.0, 0.42, 1u, 1.3, dir, 1.3);
      fmPut(E, wt, fmC + vec3f((E.id.z - 0.4) * 0.5), 0.8, 0.8, 0.6);
    }
    let wm = fmBand(S * 1.3, 9.0, 22.0);
    if (wm > 0.0) {
      let E = fmElems(p + 23.0, S * 2.0, s + 8u, 0.7, S * 9.0, 0.5, 1u, 1.35, dir, 1.4);
      fmPut(E, wm, fmC + vec3f((E.id.z - 0.4) * 0.45), 0.9, 0.85, 0.65);
    }
    let wl = fmBand(S * 2.2, 12.0, 30.0);
    if (wl > 0.0) {
      let E = fmElems(p + 9.0, S * 3.6, s + 6u, 0.55, S * 14.0, 0.5, 1u, 1.3, dir, 1.5);
      fmPut(E, wl, vec3f((E.id.z - 0.35) * 0.45), 1.0, 0.9, 0.7);
    }
    S *= 2.5;
  }
  fmSpread = 1.0; fmAsp = 1.5;
}
fn fmDetail(p: vec2f, texel: f32, part: u32) -> Detail {
  fmT = texel; fmJ = fmN(p / (texel * 3.0), 91u) - 0.5 + (fmN(p / (texel * 7.0), 92u) - 0.5) * 0.8; fmC = vec3f(0.0); fmH = 0.0; fmO = 0.0; fmS = 0.0; fmL = 0.0; fmRk = 0.0;
  if (part == 0u) { fmTurf(p); } else { fmScree(p); }
  let lv = clamp(log2(texel / 0.016), 0.0, 7.0);
  let l0 = min(u32(lv), 6u); let fr = lv - f32(l0);
  let b = select(8u, 0u, part == 0u) * 2u + l0 * 2u;
  let A = mix(fmCal[b], fmCal[b + 2u], fr); let B = mix(fmCal[b + 1u], fmCal[b + 3u], fr);
  var o = txDetail0();
  o.color = clamp(1.0 + fmC - A.xyz, vec3f(0.3), vec3f(1.9));
  o.height = (fmH - B.x) * select(1.0, 2.5, part == 0u);
  o.cavity = clamp(fmO - B.y, -1.0, 1.0);
  // on turf the upper half of the cavity range marks bare stone
  if (part == 0u) { o.cavity = mix(clamp(fmO * 0.8 - B.y, -1.0, 0.2), 1.0, fmRk); }
  o.rough = clamp(fmL * 0.45 - A.w, -0.5, 0.49);
  return o;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  let stony = part == 1u || part == 3u;
  let k = select(smoothstep(0.012, 0.03, texel), smoothstep(0.008, 0.016, texel), stony);
  var o = txDetail0();
  if (k < 1.0) {
    o = gdNear(p, texel, part);
    if (part == 0u && texel < 0.012) { o.color *= 0.99; o.cavity -= 0.03; }
    // gravel seen from some metres off gathers into sorted runs with quieter grit between
    let g = smoothstep(0.004, 0.008, texel) * select(0.0, 1.0, part == 1u);
    if (g > 0.0) {
      let run = smoothstep(0.35, 0.65, fmN(fmRot(p, vec2f(0.2, 0.98)) / vec2f(1.6, 0.7), 571u).x);
      let a = mix(1.0, mix(0.45, 1.15, run), g);
      o.color = 1.0 + (o.color - 1.0) * a; o.height *= a; o.cavity *= a;
    }
  }
  if (k > 0.0) {
    let m = fmDetail(p, texel, select(1u, 0u, part == 0u || part == 2u));
    o.color = mix(o.color, m.color, k); o.height = mix(o.height, m.height, k); o.cavity = mix(o.cavity, m.cavity, k);
    o.rough = m.rough * k; o.variance = 0.0;
  } else { o.rough = 0.0; o.variance = 0.0; }
  return o;
}
`;
