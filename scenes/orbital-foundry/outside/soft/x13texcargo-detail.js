import { x13texcargoFine } from './x13texcargo-fine.js';
const G = globalThis;
let FINE = null;
const MID = Math.max(0, +(G.__cfg?.midStrength ?? 1) * 1.6 || 0);
const MIDC = Math.max(0.05, MID);
const BH = `struct x13texcargo_D{g:vec2f,c:f32,r:f32}
fn x13texcargo_hash(c:vec2i,s:u32)->u32{
var v=(bitcast<u32>(c.x)*1597334677u)^(bitcast<u32>(c.y)*3812015801u)^(s*2654435769u);v=(v ^(v>>16u))*2246822519u;v=(v ^(v>>13u))*3266489917u;return v ^(v>>16u);}
fn x13texcargo_h2(c:vec2i,s:u32)->vec2f{let v=x13texcargo_hash(c,s);return vec2f(f32(v&0xffffu),f32(v>>16u))/65535.;}
fn x13texcargo_h1(c:vec2i,s:u32)->f32{return x13texcargo_h2(c,s).x;}
fn x13texcargo_ss(a:f32,b:f32,x:f32)->f32{let t=saturate((x-a)/(b-a));return t*t*(3.-2.*t);}
fn x13texcargo_k(f:f32,p:f32)->f32{return 1.-x13texcargo_ss(.16,.42,f/p);}
fn x13texcargo_cov(d:f32,f:f32)->f32{return saturate(.5-d/f);}
fn x13texcargo_ln(d:f32,w:f32,f:f32)->f32{let h=f*.5;return max(min(d+h,w)-max(d-h,-w),0.)/f;}
fn x13texcargo_box(q:vec2f,h:vec2f,r:f32)->f32{let d=abs(q)-h+r;return length(max(d,vec2f(0.)))+min(max(d.x,d.y),0.)-r;}
fn x13texcargo_wr(c:vec2i,n:vec2i)->vec2i{return((c % n)+n)% n;}
fn x13texcargo_vn(p:vec2f,n:vec2i,s:u32)->f32{let i=vec2i(floor(p));let q=fract(p);let u=q*q*(3.-2.*q);return mix(mix(x13texcargo_h1(x13texcargo_wr(i,n),s),x13texcargo_h1(x13texcargo_wr(i+vec2i(1,0),n),s),u.x),mix(x13texcargo_h1(x13texcargo_wr(i+vec2i(0,1),n),s),x13texcargo_h1(x13texcargo_wr(i+vec2i(1,1),n),s),u.x),u.y);}
fn x13texcargo_yarn(id:f32,s:f32,n:vec2i,sd:u32)->f32{
let i=i32(id);let o=x13texcargo_h1(x13texcargo_wr(vec2i(i,7),n),sd);let t=s*f32(n.y)+o*9.;let j=i32(floor(t));let u=fract(t);return mix(x13texcargo_h1(x13texcargo_wr(vec2i(i,j),n),sd+1u),x13texcargo_h1(x13texcargo_wr(vec2i(i,j+1),n),sd+1u),u*u*(3.-2.*u))*.7+o*.3-.5;}
const x13texcargo_T=.24;fn x13texcargo_weave(p:vec2f,n:f32,rep:f32,up:f32,A:f32,tone:f32,f:f32)->x13texcargo_D{
var o=x13texcargo_D(vec2f(0.),1.,0.);let w=x13texcargo_T/n;let u=p/x13texcargo_T;let q=u*n;let ci=floor(q.x);let k=x13texcargo_k(f,w*2.);let gn=n/4.;let kg=x13texcargo_k(f,w*8.);let gt=(x13texcargo_yarn(floor(u.x*gn),u.y,vec2i(i32(gn),5),11u)+.7*x13texcargo_yarn(floor(u.y*gn),u.x,vec2i(i32(gn),5),12u))*kg;o.c+=gt*tone*select(.8,.25,rep>2.);o.r+=gt*.25+.04*(1.-k)-.02;if(k<=0.){return o;}
let t=q.y+ci;let ph=t-rep*floor(t/rep);var a=fract(q.x)*2.-1.;var b=ph/up*2.-1.;var wb=w*up;let top=ph<up;var id=ci;var s=u.y;if(!top){
id=floor(q.y);s=u.x;a=fract(q.y)*2.-1.;wb=w*(rep-up);let t2=q.x+id;b=clamp((t2-rep*floor(t2/rep)-up)/(rep-up),0.,1.)*2.-1.;}
let yt=x13texcargo_yarn(id,s,vec2i(i32(n),8),select(21u,22u,top));let a2=a*a;let ca=1.-a2*(.6+.4*a2);let b2=b*b;let cb=1.-.5*b2*b2;let hh=ca*cb;let kf=x13texcargo_k(f,w/3.);let fp=a*9.42+yt*6.;var g=vec2f(-a*(1.2+1.6*a2)*cb*2./w,-2.*b2*b*ca*2./wb)*A*(1.+yt*.8);g.x+=cos(fp)*.1*kf*ca;if(!top){g=g.yx;}
let sd=select(-.5,.5,top);o.g=g*k;o.c*=1.+k*((hh-.66)*tone*1.8+yt*tone*1.6+sd*tone+sin(fp)*kf*.03);o.r+=(-sd*.12+(.66-hh)*.15)*k;return o;}
fn x13texcargo_ridge(v:f32,W:f32,H:f32)->vec2f{
let x1=v/W;let h1=exp(-x1*x1);let W2=W*.9;let x2=(v-W*1.7)/W2;let h2=exp(-x2*x2);let x3=(v+W*2.)/(W*1.4);let h3=exp(-x3*x3);return H*vec2f(-2.*x1*h1/W+1.1*x2*h2/W2+.8*x3*h3/(W*1.4),h1-.55*h2-.4*h3);}
fn x13texcargo_crease(p:vec2f,n:vec2i,jit:f32,dens:f32,amp:f32,wid:f32,f:f32,sd:u32)->vec3f{
if(f>wid*4.||dens<=0.){return vec3f(0.);}
var acc=vec3f(0.);let cs=x13texcargo_T/vec2f(n);let c0=vec2i(floor(p/cs));for(var m=0;m<9;m++){
let c=c0+vec2i(m % 3-1,m/3-1);let cw=x13texcargo_wr(c,n);let A=x13texcargo_h2(cw,sd);let B=x13texcargo_h2(cw,sd+5u);let C=x13texcargo_h2(cw,sd+9u);if(B.x>dens){continue;}
let q=p-(vec2f(c)+.2+.6*A)*cs;let th=(B.y-.5)*jit;let d=vec2f(cos(th),sin(th));let nr=vec2f(-d.y,d.x);let L=cs.x*(.7+.5*C.x);let u=dot(q,d)/L;if(abs(u)>=1.){continue;}
let bend=(C.y-.5)*cs.y*1.1;let wob=(A.x-.5)*cs.y*.25;let v=dot(q,nr)-bend*(u*u-.3)-wob*sin(u*3.1416);let sv=(2.*bend*u+wob*3.1416*cos(u*3.1416))/L;let env=1.-u*u;let e2=env*env*(1.+.6*u*sign(A.y-.5));let W0=wid*(.7+.6*A.y)*(.55+.45*env);let W=max(W0,f*1.2);let win=1.-x13texcargo_ss(cs.y*.5,cs.y*.8,abs(v));let H=amp*select(-.8,1.,fract(B.x*7.3+A.x*3.1)>.3)*e2*(.5+.8*fract(C.x*5.3))*(W0/W)*win;let r=x13texcargo_ridge(v*sign(C.y-.5),W,H);acc+=vec3f((nr-d*sv)*r.x*sign(C.y-.5),r.y);}
return acc;}
fn x13texcargo_marks(p:vec2f,f:f32)->f32{
if(f>.006){return .03;}
let n=vec2i(4);let cs=x13texcargo_T/4.;let c0=vec2i(floor(p/cs));var acc=0.;for(var m=0;m<9;m++){
let c=c0+vec2i(m % 3-1,m/3-1);let cw=x13texcargo_wr(c,n);let A=x13texcargo_h2(cw,101u);if(fract(A.x*7.1+A.y*3.7)>.45){continue;}
let q=p-(vec2f(c)+.2+.6*A)*cs;if(dot(q,q)>.0036){continue;}
let th=(fract(A.y*5.3)-.5)*.9;let d=vec2f(cos(th),sin(th));let l=vec2f(dot(q,d),dot(q,vec2f(-d.y,d.x)));for(var j=0;j<7;j++){
let S=x13texcargo_h2(cw*16+j,103u);let R=x13texcargo_h2(cw*16+j,104u);let o=vec2f((S.x-.5)*.03,(S.y-.5)*.03);let len=.012+.03*R.x;let t=(l.x-o.x)/len+.5;if(t<=0.||t>=1.){continue;}
let y=l.y-o.y-(t-.5)*(R.y-.5)*.008-(A.x-.5)*.02*t*t;let env=x13texcargo_ss(0.,.12,t)*(1.-x13texcargo_ss(.3,1.,t));let w=(.001+.003*fract(R.x*4.7))*(.4+.6*env);if(abs(y)>w*1.8+f){continue;}
let br=x13texcargo_ss(.15,.5,x13texcargo_vn(vec2f(t*7.+R.y*50.,y*900.),vec2i(4096),107u));acc=max(acc,(1.-x13texcargo_ss(0.,w*1.8+f,abs(y)))*env*(.5+.5*br)*(.6+.4*R.y));}
}
return acc;}
fn x13texcargo_mat(p:vec2f,f:f32,m:u32)->x13texcargo_D{
var o=x13texcargo_D(vec2f(0.),1.,0.);let u=p/x13texcargo_T;let a=u*6.2832;if(m==0u){
o=x13texcargo_weave(p+vec2f(sin(a.y*2.+sin(a.x)*1.5),sin(a.x*2.+sin(a.y)*1.5))*.0012,240.,2.,1.,.00008,.06,f);}else if(m==1u){
let zone=x13texcargo_ss(.3,.65,x13texcargo_vn(u*3.,vec2i(3),31u));var c=x13texcargo_crease(p,vec2i(4,8),.45,.35+.5*zone,.0016,.0055,f,41u)*x13texcargo_k(f,.03);let c2=x13texcargo_crease(p+.07,vec2i(6,12),1.3,.5*zone,.0007,.0028,f,43u)*x13texcargo_k(f,.014);c+=c2;let v=clamp(c.z/.0012,-1.,1.);o=x13texcargo_D(c.xy,1.+.07*v-.07*saturate(-v)+.01,.5*x13texcargo_marks(p,f));}else if(m==2u){
let flip=fract(floor(u.x*16.)*.5)>.25;let q=select(p,vec2f(-p.x,p.y),flip);o=x13texcargo_weave(q,160.,4.,2.,.0004,.17,f);if(flip){o.g.x=-o.g.x;}
let kw=x13texcargo_k(f,.006)*(1.-.6*x13texcargo_k(f,.003));let ph=(q.y+q.x)/.006*6.2832;o.c*=1.+.1*sin(ph)*kw;o.g.y+=.2*cos(ph)*kw;}else if(m==3u){
let w=x13texcargo_T/160.;let k=x13texcargo_k(f,w*1.6);let cl=x13texcargo_vn(u*40.,vec2i(40),52u)-.5;o.c=1.+(.1*sin(u.y*80.*6.2832)+cl*.5)*x13texcargo_k(f,.006);let c0=vec2i(floor(u*160.));var best=0.;for(var j=0;j<select(0,9,k>0.);j++){
let c=c0+vec2i(j % 3-1,j/3-1);let A=x13texcargo_h2(x13texcargo_wr(c,vec2i(160)),51u);let d=vec2f(cos(A.x*6.2832),sin(A.x*6.2832));let nr=vec2f(-d.y,d.x);let l=u*160.-vec2f(c)-.5-(A-.5)*.6;let mm=vec2f(dot(l,d),dot(l,nr)*1.7);let rr=length(mm);let ring=saturate(1.-abs(rr-.42)/.2)*x13texcargo_ss(-.4,.1,mm.x)*(.6+.8*A.y);if(ring>best){best=ring;o.g=-(d*mm.x+nr*mm.y*1.7)/max(rr,.01)*sign(rr-.42)*1.2*k;}
}
o.c*=1.+(best-.2)*1.6*k;o.r=-.3*best*k;}else if(m==4u){
let a1=x13texcargo_yarn(floor(u.y*480.),u.x,vec2i(480,12),81u)*x13texcargo_k(f,.001);let b=x13texcargo_yarn(floor(u.y*120.),u.x,vec2i(120,6),82u)*x13texcargo_k(f,.004);let c=x13texcargo_crease(p,vec2i(8,16),.8,.4,-.0002,.0004,f,83u)*x13texcargo_k(f,.002);let sc=saturate(abs(c.z)/.0001);o=x13texcargo_D(c.xy*.5+vec2f(0.,a1*.2),1.+a1*.2+b*.18+sc*.25,a1*.15+b*.12-sc*.08);}else{
let d=p.y-.12;let ad=abs(d);let side=select(0,50,d>0.);let grp=x13texcargo_ss(.25,.6,x13texcargo_vn(vec2f(u.x*5.,f32(side)),vec2i(5,4096),72u));var acc=vec3f(0.);for(var l=0;l<2;l++){
let n=select(12,16,l==1);let cs=x13texcargo_T/f32(n);let c0=i32(floor(p.x/cs));for(var j=-2;j<=2;j++){
let c=c0+j;let cw=x13texcargo_wr(vec2i(c,side+l*7),vec2i(n,4096));let A=x13texcargo_h2(cw,71u);let B=x13texcargo_h2(cw,73u);let reach=select(.035+.06*A.y,.015+.025*A.y,l==1);let t=ad/reach;if(t>=1.){continue;}
let lean=(B.x-.5)*.7+.35*sin(a.x*2.);let bend=(B.y-.5)*8.;let v=p.x-(f32(c)+.1+.8*A.x)*cs-lean*ad-bend*ad*ad;let W0=select(.0036,.0022,l==1)*(.7+1.2*t)*(.7+.6*fract(A.x*3.7));let W=max(W0,f*1.2);let env=(1.-t)*(1.-t)*x13texcargo_ss(0.,.004,ad);let H=select(.002,.0008,l==1)*env*(.1+.9*grp)*x13texcargo_ss(.35,.8,fract(B.y*5.1))*(W0/W)*(1.-x13texcargo_ss(cs*1.4,cs*2.,abs(v)));let r=x13texcargo_ridge(v,W,H);acc+=vec3f(r.x,-r.x*(lean+2.*bend*ad)*sign(d),r.y);}
}
let v=clamp(acc.z/.001,-1.,1.);o=x13texcargo_D(acc.xy,1.01+.08*v-.05*saturate(-v),saturate(-v)*.3);}
return o;}
fn x13texcargo_stitch(s:f32,d:f32,P:f32,R:f32,f:f32)->vec4f{
if(abs(d)>.006+f){return vec4f(0.);}
let n=floor(s/P);let u=(s/P-n-.5)*P;let A=x13texcargo_h2(vec2i(i32(n),3),61u);let dd=d-(A.x-.5)*R*.25-u*(A.y-.5)*.04;let hl=P*.5-R*1.3;let cx=u-clamp(u,-hl,hl);let k=x13texcargo_k(f,P);let e=abs(u)/(P*.5);let rr=R*(1.-.5*e*e*e);let near=x13texcargo_cov(length(vec2f(cx,dd))-rr,f);let hu=u-sign(u)*P*.5;let hd=length(vec2f(hu*.8,d));let hole=x13texcargo_cov(hd-R*.9,f)*k;let dim=exp(-hd*hd/(R*R*6.));let ch=exp(-d*d/(R*R*7.));let sh=((.35*dim+.2*ch)*k+.1*x13texcargo_ln(d,R*2.5,f)*(1.-k))*.42+hole*.45;let ins=near*k;var g=-vec2f(cx,dd)/rr*.8*ins-vec2f(u/hl*.2*ins,0.);g+=(vec2f(hu,d)*.2*dim+vec2f(0.,d*.08*ch))/R*(1.-ins)*k;let x1=d/.003;let cw=exp(-x1*x1)*x13texcargo_k(f,.008);return vec4f(mix(x13texcargo_ln(d,R*.9,f)*.8,near,k),sh+.05*cw,g+vec2f(0.,x1*cw*.6));}
fn x13texcargo_zip(p:vec2f,P:f32,W:f32,f:f32)->vec4f{
let k=x13texcargo_k(f,P);var best=1.;var g=vec2f(0.);var sh=1.;for(var j=0;j<2;j++){
let sg=f32(j)*2.-1.;let y=p.y*sg;let u=(fract(p.x/P+.5*f32(j))-.5)*P;let d=min(x13texcargo_box(vec2f(u,y+W*.2),vec2f(P*.27,W*.24),P*.16),
x13texcargo_box(vec2f(u,y-W*.42),vec2f(P*mix(.17,.27,x13texcargo_ss(.1*W,W*.45,y)),W*.55),P*.08));if(d<best){best=d;let rim=1.-x13texcargo_ss(0.,P*.14,-d);g=vec2f(-u/(P*.28)*(.4+rim),-(y-W*.25)/W*(.3+rim)*sg);sh=1.15-.35*(1.-x13texcargo_ss(0.,W*.16,abs(y-W*.12)))-.5*abs(u)/P;}
}
let t=x13texcargo_cov(best,f);return vec4f(mix(x13texcargo_cov(abs(p.y)-W*.95,f)*.55,t,k),mix(1.,sh,k),g*t*k);}
struct x13texcargo_O{g:vec2f,c:f32,t:f32,m:f32,r:f32,o:f32}
var<private>x13texcargo_g`;
let on = false;
const BAKE = `${BH}m:f32;var<private>x13texcargo_gq:vec2f;var<private>x13texcargo_ga:vec2f;var<private>x13texcargo_gk:f32;var<private>x13texcargo_rq:vec2f;var<private>x13texcargo_ra:vec2f;var<private>x13texcargo_rp:vec4f;fn x13texcargo_row(s:f32,d:f32,ax:vec2f,P:f32,R:f32,pk:f32,tone:f32){
if(pk>0.&&abs(d)<abs(x13texcargo_gq.y)){x13texcargo_gq=vec2f(s,d);x13texcargo_ga=ax;x13texcargo_gk=pk;}
if(tone<=0.){return;}
if(abs(d)<abs(x13texcargo_rq.y)){x13texcargo_rq=vec2f(s,d);x13texcargo_ra=ax;x13texcargo_rp=vec4f(P,R,pk,tone);}
}
fn x13texcargo_nrm(q:vec2f,h:vec2f,rad:f32)->vec2f{
let m=abs(q)-h+rad;var n=select(vec2f(0.,1.),vec2f(1.,0.),m.x>m.y);if(m.x>0.&&m.y>0.){n=normalize(m);}
return n*select(vec2f(-1.),vec2f(1.),q>=vec2f(0.));}
fn x13texcargo_rrow(q:vec2f,h:vec2f,rad:f32,ins:f32,P:f32,R:f32,pk:f32){
let n=x13texcargo_nrm(q,h,rad);let m=abs(q)-h+rad;x13texcargo_row(select(q.x,q.y,m.x>m.y)+.37*(n.x+2.*n.y),x13texcargo_box(q,h,rad)+ins,vec2f(n.y,-n.x),P,R,pk,1.);}
fn x13texcargo_tile(p:vec2f,f:f32,m:u32)->x13texcargo_D{return x13texcargo_mat(fract(p/x13texcargo_T)*x13texcargo_T,f,m);}
fn x13texcargo_rot(v:vec2f,a:f32)->vec2f{let c=cos(a);let s=sin(a);return vec2f(c*v.x-s*v.y,s*v.x+c*v.y);}
const x13texcargo_MID=${MIDC.toFixed(3)};var<private>x13texcargo_LD:vec2f;var<private>x13texcargo_FK:f32;fn x13texcargo_hold(size:f32,texel:f32)->f32{return smoothstep(.75,2.,size/max(texel,1e-12));}
fn x13texcargo_n1(x:f32,s:i32)->f32{let i=i32(floor(x));let u=fract(x);return mix(x13texcargo_h1(vec2i(i,s),301u),x13texcargo_h1(vec2i(i+1,s),301u),u*u*(3.-2.*u));}
fn x13texcargo_n2(p:vec2f,s:u32)->f32{return x13texcargo_vn(p+500.,vec2i(4096),s);}
fn x13texcargo_fold(v:f32,W:f32,S:f32,f:f32)->vec3f{
let w=select(W*1.35,W*.85,v>0.);let x=abs(v)/w;if(x>=1.){return vec3f(0.);}
let k=x13texcargo_hold(W*3.,f);let e=max(.005,f*1.5)/w;let x3=x*x*x;let sl=(1.-x*x)*(1.-.2*x)*x13texcargo_ss(0.,e*1.6,x)*select(.85,.95,v>0.);let h=(.68-(x-.25*x3*x-.125*x*x))*W*S;return vec3f(-sign(v)*sl*S,h,0.)*k;}
fn x13texcargo_pull(p:vec2f,a:vec2f,b:vec2f,W:f32,S:f32,bend:f32,f:f32)->vec3f{
let ab=b-a;let L=length(ab);let d=ab/L;var n=vec2f(-d.y,d.x);let q=p-a;let t=dot(q,d)/L;if(t<=0.||t>=1.){return vec3f(0.);}
let v=dot(q,n)-bend*L*sin(t*3.1416);if(abs(v)>W*2.){return vec3f(0.);}
let env=x13texcargo_ss(0.,.15,t)*(1.-x13texcargo_ss(.65,1.,t));let sg=select(-1.,1.,dot(n,x13texcargo_LD)<0.);let r=x13texcargo_fold(v*sg,W*(.65+.6*t),S*env,f);return vec3f((n-d*bend*3.1416*cos(t*3.1416))*r.x*sg,r.y);}
var<private>x13texcargo_FT:array<vec4f,74>=array<vec4f,74>(vec4f(.195,.06,.18,.22),vec4f(.03,1.,.06,0.),vec4f(.24,-.04,.09,.05),vec4f(.034,1.3,-.12,0.),vec4f(.24,.03,.16,.12),vec4f(.022,1.1,.08,0.),vec4f(.09,-.07,.06,.09),vec4f(.026,1.,.12,0.),vec4f(.04,-.03,-.07,.12),vec4f(.034,1.15,-.1,0.),vec4f(-.13,.01,-.05,-.02),vec4f(.022,.9,.1,0.),vec4f(-.12,.04,-.04,.22),vec4f(.034,.8,-.08,0.),vec4f(-.15,.05,-.13,.2),vec4f(.026,.95,.07,0.),vec4f(-.17,.05,-.225,.14),vec4f(.022,.9,.06,0.),vec4f(-.225,.17,-.15,.215),vec4f(.02,.8,.05,0.),vec4f(.225,.12,.16,.2),vec4f(.022,.9,-.06,0.),vec4f(.14,.185,-.01,.21),vec4f(.018,.8,.04,0.),vec4f(-.12,-.02,-.04,-.18),vec4f(.03,.9,.06,0.),vec4f(.12,-.08,.03,-.19),vec4f(.026,.8,-.06,0.),vec4f(.27,.06,.38,.15),vec4f(.03,1.,.07,0.),vec4f(.27,.13,.32,.22),vec4f(.022,.8,-.1,0.),vec4f(.265,0.,.37,.01),vec4f(.026,1.,.1,0.),vec4f(-.27,.09,-.38,.18),vec4f(.03,1.,-.07,0.),vec4f(-.27,.14,-.33,.22),vec4f(.022,.8,.05,0.),vec4f(-.27,.02,-.36,-.04),vec4f(.024,.8,.05,0.),vec4f(-.14,.18,-.01,.08),vec4f(.03,.8,.08,0.),vec4f(-.17,.18,-.13,.08),vec4f(.023,.8,-.06,0.),vec4f(.16,.18,.03,.09),vec4f(.03,.8,-.08,0.),vec4f(.19,.17,.15,.09),vec4f(.022,.8,.05,0.),vec4f(-.21,.04,-.08,-.12),vec4f(.03,.9,.06,0.),vec4f(-.18,.04,-.14,-.08),vec4f(.02,.7,-.05,0.),vec4f(.2,.03,.09,-.11),vec4f(.028,.9,-.06,0.),vec4f(.28,.15,.36,.08),vec4f(.02,.8,.05,0.),vec4f(-.28,.14,-.36,.07),vec4f(.02,.8,-.05,0.),vec4f(-.29,.02,-.35,-.1),vec4f(.022,.8,.05,0.),vec4f(.29,0.,.36,-.09),vec4f(.022,.8,.05,0.),vec4f(.16,.17,.04,.08),vec4f(.024,1.,.06,0.),vec4f(.18,.14,.11,.09),vec4f(.017,.7,-.05,0.),vec4f(-.14,.17,-.06,.09),vec4f(.022,.9,-.06,0.),vec4f(-.17,.03,-.06,-.03),vec4f(.026,.9,.06,0.),vec4f(.16,.03,.08,-.03),vec4f(.022,.8,-.05,0.),vec4f(.12,-.09,.02,-.13),vec4f(.02,.7,.05,0.));fn x13texcargo_frange(v:u32)->vec2i{return select(select(vec2i(31,6),vec2i(20,11),v==1u),vec2i(0,20),v==0u);}
fn x13texcargo_table(p:vec2f,v:u32,S:f32,f:f32)->vec3f{
let R=x13texcargo_frange(v);var acc=vec3f(0.);for(var j=0;j<R.y;j++){let A=x13texcargo_FT[(R.x+j)*2];let B=x13texcargo_FT[(R.x+j)*2+1];let r=x13texcargo_pull(p,A.xy,A.zw,B.x,S*B.y,B.z,f);acc+=r;}
return vec3f(acc.xy/sqrt(1.+dot(acc.xy,acc.xy)*.6),acc.z);}
fn x13texcargo_gath(s:f32,d:f32,per:f32,reach:f32,H:f32,f:f32,sd:i32)->vec3f{
let ad=abs(d);if(ad>reach){return vec3f(0.);}
let side=sd*7+select(0,3,d>0.);let run=x13texcargo_ss(.35,.7,x13texcargo_n1(s/(per*4.),side));if(run<=0.){return vec3f(0.);}
let c0=i32(floor(s/per));var acc=vec3f(0.);for(var j=-1;j<=1;j++){
let c=c0+j;let A=x13texcargo_h2(vec2i(c,side),311u);let B=x13texcargo_h2(vec2i(c,side),312u);let t=ad/(reach*(.45+.55*A.y));if(t>=1.||B.y<.25){continue;}
let lean=(B.x-.5)*.5;let v=s-(f32(c)+.25+.5*A.x)*per-lean*ad;let env=(1.-t)*(1.-t*.5)*x13texcargo_ss(0.,.008,ad);let r=x13texcargo_fold(v,per*(.32+.15*t),H*70.*env*run*(.5+.8*B.y),f);acc+=vec3f(r.x,-r.x*lean*sign(d),r.y);}
return acc;}
fn x13texcargo_put(o:ptr<function,x13texcargo_O>,r:vec3f,k:f32){
let s=k*x13texcargo_MID;(*o).g+=r.xy*s;let fl=clamp(dot(r.xy,x13texcargo_LD)*2.,-1.,1.);(*o).c*=max(.72,1.+s*.38*x13texcargo_FK*select(fl*.85,fl*.9,fl>0.));}
fn x13texcargo_bind(o:ptr<function,x13texcargo_O>,d:f32,n:vec2f,f:f32){
let w=max(.004,f);let x1=(d+.004)/w;let lip=exp(-x1*x1);(*o).g-=n*x1*lip*.8*x13texcargo_MID;let sh=x13texcargo_ln(d-.004,.0035,max(f,.002));(*o).c*=1.+x13texcargo_MID*(.08*lip-.18*sh);}
fn x13texcargo_chan(u:f32,per:f32,H:f32,f:f32)->vec3f{
let x=fract(u/per)-.5;let e=(.5-abs(x))*per;let k=x13texcargo_hold(per,f);let h=1.-4.*x*x;let hs=sqrt(h+.25);let g=-4.*x/hs/per*H;let gr=x13texcargo_ln(e,.004,max(f,.002));return vec3f(g,H*(hs-.75),gr)*k;}
fn x13texcargo_edges(p:vec2f,e:vec2f,per:f32,reach:f32,H:f32,f:f32,sd:i32)->vec3f{
let sy=sign(p.y);let sx=sign(p.x);var r=vec3f(0.);let dy=e.y-abs(p.y);let dx=e.x-abs(p.x);if(dy>0.){let a=x13texcargo_gath(p.x,dy,per,reach,H,f,sd+select(0,1,sy>0.));r+=vec3f(a.x,-a.y*sy,a.z);}
if(dx>0.){let b=x13texcargo_gath(p.y,dx,per,reach,H,f,sd+select(2,3,sx>0.));r+=vec3f(-b.y*sx,b.x,b.z);}
return r;}
fn x13texcargo_bagMid(o:ptr<function,x13texcargo_O>,uv:vec2f,e:vec2f,vr:u32,f:f32,k:f32){
x13texcargo_LD=select(vec2f(-.4,-.9),vec2f(.92,-.4),vr==0u);var r=x13texcargo_table(uv,vr,.7,f);var m=1.;if(vr==0u){
m=x13texcargo_ss(.002,.015,x13texcargo_box(uv-vec2f(.07,.125),vec2f(.067,.045),.006));r+=x13texcargo_edges(uv,vec2f(.222,.19),.06,.07,.004,f,11);}else{
if(vr==1u){m=x13texcargo_ss(.004,.025,x13texcargo_box(uv-vec2f(0.,-.03),vec2f(.05,.03),.004));}
r+=x13texcargo_edges(uv,vec2f(select(.222,e.x-.028,vr==2u),e.y-.028),.05,.08,.005,f,21);if(uv.y<.046){r+=x13texcargo_gath(uv.x,.046-uv.y,.05,.1,.006,f,27);}
}
if(vr==0u){x13texcargo_FK=1.+.3*(1.-x13texcargo_ss(.06,.14,uv.y));let wd=(uv-vec2f(-.09,.15))/vec2f(.08,.1);let ease=exp(-dot(wd,wd));r*=1.-.4*ease;(*o).c*=1.+.3*ease*min(x13texcargo_MID,1.2);}
x13texcargo_put(o,r*m,1.);x13texcargo_FK=1.;(*o).c*=1.+.16*x13texcargo_MID;}
fn x13texcargo_quilt(d:f32,R:f32,H:f32,f:f32)->vec3f{
let a=abs(d);let x=saturate(a/R);let s=sign(d);let g=s*2.*H*(1.-x)/R*x13texcargo_ss(0.,max(.006,f*2.),a);return vec3f(g,H*(1.-(1.-x)*(1.-x)-.6),x13texcargo_ln(a,.004,max(f,.004)));}
fn x13texcargo_seam(o:ptr<function,x13texcargo_O>,d:f32,n:vec2f,f:f32,k:f32){
let x=d/.012;let welt=exp(-x*x);(*o).g-=n*x*welt*1.1*k*x13texcargo_MID;let ch=x13texcargo_ln(d-.011,.004,max(f,.002));(*o).c*=1.+k*x13texcargo_MID*(.18*welt-.28*ch);}
fn x13texcargo_unitMid(o:ptr<function,x13texcargo_O>,q:vec2f,v:u32,dd:f32,ax:vec2f,qd:vec2f,inside:bool,cover:bool,f:f32){
x13texcargo_LD=select(vec2f(.6,.8),vec2f(.6,-.8),v==0u);var r=vec3f(0.);var gr=0.;var gk=.2;let en=vec2f(-ax.y,ax.x);x13texcargo_bind(o,dd-.018,en,f);if(dd<.018){(*o).c*=1.-.12*x13texcargo_MID;}
let inner=x13texcargo_ss(.035,.05,dd);let wob=vec2f(x13texcargo_n1(q.y*14.,81),x13texcargo_n1(q.x*11.,82))-.5;if(v==0u){
let bh=vec2f(.28,.185);let bd=x13texcargo_box(q,bh,.03);let bn=x13texcargo_nrm(q,bh,.03);let qm=x13texcargo_ss(0.,.03,-bd);let a=x13texcargo_quilt(qd.x+wob.x*.006,.045,.011,f);let b=x13texcargo_quilt(qd.y+wob.y*.006,.04,.01,f);r+=vec3f(a.x,b.x,min(a.y,b.y))*qm;gr=max(a.z,b.z)*qm;x13texcargo_seam(o,bd,bn,f,1.3);let om=x13texcargo_ss(.005,.02,bd);if(om>0.){
let horiz=abs(bn.y)>abs(bn.x);let u=select(q.y,q.x,horiz)+wob.y*.01;let pd=select(x13texcargo_near(u,vec4f(-.1,.02,.11,.11),.11),x13texcargo_near(u,vec4f(-.22,-.1,.03,.14),.24),horiz);let c=x13texcargo_quilt(pd,.05,.012,f)*om;let e2=x13texcargo_quilt(bd,.04,.014,f)*om;r+=vec3f(select(vec2f(0.,c.x),vec2f(c.x,0.),horiz)+bn*e2.x,c.y);gr=max(gr,c.z*1.3);let id=floor(u/.12+.3);(*o).c*=1.+om*x13texcargo_MID*(.1*(x13texcargo_h1(vec2i(i32(id),4),530u)-.5)+0.);}
}else if(cover){
let pw=select(.14,.16,v==2u);let px=q.x/pw+.5;let id=floor(px);let pd=(fract(px)-.5)*pw;let ed=pw*.5-abs(pd);let alt=fract(id*.5)>.25;let P=x13texcargo_h2(vec2i(i32(id),7),525u);let lean=(P.x-.5)*.5;let cd=normalize(select(vec2f(lean,1.),vec2f(1.,lean),alt));let cu=dot(q,cd)+wob.y*.012+.008*sin(dot(q,cd)*31.+P.y*6.);let c=x13texcargo_chan(cu,.042+.03*P.y,.0045+.003*fract(P.x*7.),f)*inner*x13texcargo_ss(.006,.02,ed);r+=vec3f(cd*c.x,c.y);gr=c.z;x13texcargo_bind(o,ed-.007,vec2f(-sign(pd),0.),f);if(ed<.007){(*o).c*=1.-.14*x13texcargo_MID;}
(*o).c*=1.+.08*x13texcargo_MID*(x13texcargo_h1(vec2i(i32(id),9),520u)-.5);r+=x13texcargo_pull(q,vec2f(-.2,-.12),vec2f(-.1,-.02),.02,.3,.05,f)+x13texcargo_pull(q,vec2f(.2,.05),vec2f(.12,-.06),.02,.3,-.05,f);}else{
let u=q.x+.02*sin(q.x*13.+1.)+(wob.x-0.)*.012+(q.y-.15)*.25*sin(q.x*9.);let per=.095;let cell=floor(u/per+.5);let d=(u/per-cell)*per;let A=x13texcargo_h2(vec2i(i32(cell),3),540u);let B=x13texcargo_h2(vec2i(i32(floor(u/per)),5),541u);let a=x13texcargo_quilt(d,.036+.012*A.x,(.01+.005*B.y),f)*x13texcargo_ss(.012,.025,dd);r+=vec3f(a.x,0.,a.y);gr=a.z*(.7+.5*A.y);r+=x13texcargo_gath(q.x,max(q.y-.12,0.),.05,.06,.004,f,31);}
x13texcargo_put(o,r,1.1);(*o).c*=1.-gk*min(gr,1.6)*min(x13texcargo_MID,1.3);(*o).c*=1.+.1*x13texcargo_MID;}
fn x13texcargo_zone(p:vec2f,c:vec2f,ang:f32,rad:vec2f,f:f32,sd:u32)->f32{
let q=x13texcargo_rot(p-c,-ang)/rad;let r=length(q);if(r>1.6){return 0.;}
let l=q*rad;let n=x13texcargo_n2(l*vec2f(18.,30.),sd)-.5;let st=x13texcargo_n2(l*vec2f(14.,110.),sd+1u)-.5;let e=1.-r+n*.7+st*.5*x13texcargo_hold(.012,f);return x13texcargo_ss(0.,.2+f*8.,e)*(.8+.8*st);}
fn x13texcargo_wear(s:f32,d:f32,W:f32,f:f32,sd:i32)->f32{
let run=x13texcargo_ss(.3,.6,x13texcargo_n1(s*9.,sd));let w=W*run*(.5+x13texcargo_n1(s*45.,sd+1));return x13texcargo_cov(d-w,max(f,.002))*step(.0005,w)*step(-.004,d);}
fn x13texcargo_hard(o:ptr<function,x13texcargo_O>,p:vec2f,f:f32){
let a=abs(p);let sx=sign(p.x);let band=x13texcargo_yarn(floor((p.y+.36)/.015),(p.x+.48)/.96,vec2i(48,8),601u);var c=1.+.15*band*x13texcargo_hold(.015,f);var w=0.;var g=vec2f(0.);let inner=x13texcargo_box(p,vec2f(.3,.2),.004);if(inner<0.){
var id=0;var pc=vec2f(0.);var ph=vec2f(.05,.2);if(a.x>.05){pc.x=.175*sx;ph.x=.125;if(p.y>-.04){pc.y=.08;ph.y=.12;id=select(1,2,sx>0.);}else{pc.y=-.12;ph.y=.08;id=select(3,4,sx>0.);}}
var tone=array<f32,5>(.95,1.6,.6,.6,1.6);c*=tone[id];let q=p-pc;let d=-x13texcargo_box(q,ph,.01);let n=x13texcargo_nrm(q,ph,.01);c*=1.-.5*x13texcargo_ln(d-.014,.005,max(f,.002));g-=n*x13texcargo_ss(.03,.012,d)*.35;w=x13texcargo_wear(p.x+p.y*1.3,-inner,.022,f,91);w=max(w,x13texcargo_wear(p.x*.7+p.y,d-.008,.01,f,93)*.8);let fit=x13texcargo_box(vec2f(a.x-.15,p.y-.04),vec2f(.07,.05),.006);w=max(w,x13texcargo_wear(p.x+p.y,fit,.014,f,95));w=max(w,x13texcargo_wear(atan2(p.y+.1,p.x)*.05,length(p-vec2f(0.,-.1))-.04,.025,f,97));w=max(w,x13texcargo_zone(p,vec2f(.255,.07),1.45,vec2f(.12,.045),f,610u));w=max(w,x13texcargo_zone(p,vec2f(-.22,.16),.25,vec2f(.1,.035),f,612u));w=max(w,x13texcargo_zone(p,vec2f(0.,.01),1.7,vec2f(.06,.03),f,614u));w=max(w,x13texcargo_zone(p,vec2f(-.1,.1),.5,vec2f(.06,.03),f,616u));w=max(w,x13texcargo_zone(p,vec2f(.24,-.12),1.4,vec2f(.08,.04),f,618u));}else{
let d=-x13texcargo_box(p,vec2f(.354,.253),.01);let seg=floor((p.x+.36)/.18)+floor((p.y+.26)/.17)*5.;c*=.7+.6*x13texcargo_h1(vec2i(i32(seg),2),620u);w=x13texcargo_wear(p.x+p.y*1.7,d,.018,f,99);w=max(w,x13texcargo_zone(p,vec2f(.15,.225),0.,vec2f(.12,.02),f,622u));w=max(w,x13texcargo_zone(p,vec2f(-.325,0.),1.57,vec2f(.1,.02),f,624u));w=max(w,x13texcargo_zone(p,vec2f(-.1,-.225),0.,vec2f(.12,.02),f,626u));}
w=saturate(w);c*=1.+.6*w;(*o).g+=g*x13texcargo_MID;(*o).c*=clamp(1.+(c*.8-1.)*x13texcargo_MID,.25,2.);(*o).t=w*min(x13texcargo_MID,1.);}
fn x13texcargo_fan(p:vec2f,c:vec2f,reach:f32,n:f32,amp:f32,f:f32,sd:u32)->vec3f{
let d=p-c;let r=length(d);if(r>reach){return vec3f(0.);}
let an=atan2(d.y,d.x)/6.2832*n;let c0=floor(an);var acc=vec3f(0.);let tg=vec2f(-d.y,d.x)/max(r,1e-4);let arc=6.2832*r/n;for(var j=-1;j<=1;j++){
let k=c0+f32(j);let A=x13texcargo_h2(x13texcargo_wr(vec2i(i32(k),3),vec2i(i32(n),9)),sd);let t=r/(reach*(.5+.5*A.y));if(t>=1.){continue;}
let v=(an-k-.2-.6*A.x-.4*sin(t*3.+A.x*6.))*arc;let W=max(.003+.006*t,f*1.2);let H=amp*(1.-t)*(1.-t)*x13texcargo_ss(0.,.25,t)*x13texcargo_ss(.2,.5,fract(A.x*7.7))*(1.-x13texcargo_ss(arc*.7,arc*1.1,abs(v)));let g=x13texcargo_ridge(v,W,H);acc+=vec3f(tg*g.x,g.y);}
return acc;}
fn x13texcargo_blob(p:vec2f,c:vec2f,r:vec2f)->f32{let d=(p-c)/r;return exp(-dot(d,d));}
fn x13texcargo_relief(o:ptr<function,x13texcargo_O>,c:vec3f,k:f32){
let v=clamp(c.z/.0012,-1.,1.);(*o).g+=c.xy*k;(*o).c*=1.+(.08*v-.05*saturate(-v)+.01)*min(k,1.2);(*o).o*=1.-.15*saturate(-v)*min(k,1.);}
fn x13texcargo_wrinkle(p:vec2f,ang:f32,f:f32,sd:u32)->vec3f{
let q=x13texcargo_rot(p,-ang)*.62+f32(sd)*.37;let zone=x13texcargo_ss(.25,.7,x13texcargo_vn(p*7.+50.,vec2i(4096),sd));var c=x13texcargo_crease(q,vec2i(4,8),.6,.4+.55*zone,.0026,.0055,f*.62,sd);let c2=x13texcargo_crease(x13texcargo_rot(q,.7)+.3,vec2i(6,12),1.,.6*zone,.0012,.003,f*.62,sd+3u);c+=vec3f(x13texcargo_rot(c2.xy,-.7),c2.z);return vec3f(x13texcargo_rot(c.xy,ang)*.62,c.z*.7);}
fn x13texcargo_sew(o:ptr<function,x13texcargo_O>,f:f32){
let n=vec2f(-x13texcargo_ra.y,x13texcargo_ra.x);if(x13texcargo_gk>0.&&abs(x13texcargo_gq.y)<.11){
let G=x13texcargo_mat(vec2f(fract(x13texcargo_gq.x/x13texcargo_T)*x13texcargo_T,.12+x13texcargo_gq.y),f,5u);(*o).g+=(x13texcargo_ga*G.g.x+vec2f(-x13texcargo_ga.y,x13texcargo_ga.x)*G.g.y)*x13texcargo_gk;(*o).c*=1.+(G.c-1.)*x13texcargo_gk;(*o).o*=1.-.5*G.r*min(x13texcargo_gk,1.);if(x13texcargo_gm>0.&&x13texcargo_gq.y>0.){let M=x13texcargo_gath(x13texcargo_gq.x,x13texcargo_gq.y,.04,.1,.0045,f,3);x13texcargo_put(o,vec3f(x13texcargo_ga*M.x+vec2f(-x13texcargo_ga.y,x13texcargo_ga.x)*M.y,M.z),min(x13texcargo_gk,1.)*x13texcargo_gm);}
}
if(x13texcargo_rq.y<.5){(*o).c*=1.-.1*x13texcargo_MID*x13texcargo_rp.w*x13texcargo_ln(x13texcargo_rq.y,.0025,max(f,.0015))*x13texcargo_ss(.0004,.0012,f);}
let S=x13texcargo_stitch(x13texcargo_rq.x,x13texcargo_rq.y,x13texcargo_rp.x,x13texcargo_rp.y*.8,f)*x13texcargo_rp.w;let tw=1.+.18*sin((x13texcargo_rq.x*.8+x13texcargo_rq.y*1.3)/x13texcargo_rp.y*6.)*x13texcargo_k(f,x13texcargo_rp.y*1.3);(*o).c=(*o).c*(1.-S.y);(*o).c=mix((*o).c,tw,S.x);(*o).o*=1.-.5*S.y;(*o).g=(*o).g*(1.-S.x)+x13texcargo_ra*S.z+n*S.w;(*o).t=S.x;(*o).r-=.15*S.x;}
fn x13texcargo_lip(o:ptr<function,x13texcargo_O>,d:f32,n:vec2f,f:f32){
let x1=(d+.002)/.0022;let lip=exp(-x1*x1);(*o).g-=n*x1*lip*.9*x13texcargo_k(f,.006);(*o).c*=1.+.08*lip-.3*exp(-max(d,0.)/.003)*x13texcargo_cov(-d,f);(*o).o*=1.-.3*exp(-max(d,0.)/.004)*x13texcargo_cov(-d,f);x13texcargo_bind(o,d,n,f);}
fn x13texcargo_near(v:f32,a:vec4f,b:f32)->f32{var m=v-b;for(var j=0;j<4;j++){let d=v-a[j];if(abs(d)<abs(m)){m=d;}}return m;}
fn x13texcargo_bag(uv:vec2f,f:f32,vr:u32)->x13texcargo_O{
var o=x13texcargo_O(vec2f(0.),1.,0.,0.,0.,1.);let e=select(select(vec2f(.384,.214),vec2f(.384,.164),vr==1u),vec2f(.214,.164),vr==2u);let de=e-abs(uv);let d=min(de.x,de.y);let vert=de.x<de.y;let sg=select(vec2f(-1.),vec2f(1.),uv>=vec2f(0.));let eax=select(vec2f(-sg.y,0.),vec2f(0.,sg.x),vert);let along=select(uv.x,uv.y,vert);let en=vec2f(-eax.y,eax.x);x13texcargo_row(along,d-.016,eax,.0055,.00065,0.,1.);x13texcargo_row(along+.002,d-.028,eax,.0055,.00065,1.,1.);var tape=x13texcargo_cov(d-.022,f);var tp=vec2f(d,along);var sw=!vert;x13texcargo_lip(&o,d-.022,en,f);var cr=1.;var soil=0.;var vel=1.;var vq=vec2f(0.);var vh=vec2f(.07,.0125);var fan=vec3f(0.);let ang=select(select(1.3,.25,vr==0u),1.57,vr==2u);if(vr<2u){
let g=abs(uv.x)-.2604;let gd=abs(g)-.0365;let s2=sign(uv.x)*sign(g);x13texcargo_row(uv.y,gd+.007,vec2f(0.,-s2),.0055,.00075,x13texcargo_ss(-.004,0.,gd),1.);x13texcargo_lip(&o,gd,vec2f(s2,0.),f);if(gd<0.){tape=1.;tp=uv;sw=false;}
}
var zq=vec2f(0.,1.);var zin=-1.;var hd=1.;var outer=1.;var hn=vec2f(0.);var grip=0.;if(vr==0u){
soil=max(max(x13texcargo_blob(uv,vec2f(-.2,.06),vec2f(.12,.07)),x13texcargo_blob(uv,vec2f(-.1,.02),vec2f(.07,.05))),
max(x13texcargo_blob(uv,vec2f(.2,0.),vec2f(.13,.07)),max(x13texcargo_blob(uv,vec2f(.08,-.02),vec2f(.05,.04)),max(x13texcargo_blob(uv,vec2f(.17,-.11),vec2f(.06,.05)),max(x13texcargo_blob(uv,vec2f(-.16,-.07),vec2f(.05,.06)),x13texcargo_blob(uv,vec2f(.26,.12),vec2f(.05,.04)))))));fan=x13texcargo_fan(uv,vec2f(-.15,.01),.3,22.,.0022,f,5u)+x13texcargo_fan(uv,vec2f(.175,-.05),.3,22.,.0022,f,6u);let cq=uv-vec2f(.07,.125);let ch=vec2f(.067,.045);let cd=x13texcargo_box(cq,ch,.006);x13texcargo_rrow(cq,ch,.006,.006,.005,.0007,x13texcargo_ss(-.002,.002,cd));x13texcargo_lip(&o,cd,x13texcargo_nrm(cq,ch,.006),f);if(cd<0.){tape=1.;sw=abs(cq.x)-.055<abs(cq.y)-.033;tp=select(uv,uv.yx,sw);}
let m=(uv.x-.0125)/.1625;let cy=uv.y-(-.02-.039*tanh(m)+.012*m*m);x13texcargo_row(uv.x,max(abs(cy)-.0225,0.),vec2f(sign(cy),0.),.0055,.00075,1.,0.);cr=.4+.6*x13texcargo_ss(.015,.035,abs(cy));let zy=uv.y-.062;zin=min(uv.x+.05,.13-uv.x);zq=vec2f(uv.x,zy);if(zin>-.008){x13texcargo_row(uv.x,-zy-.014,vec2f(-1.,0.),.005,.00075,0.,1.);}
if(zy<-.014){x13texcargo_row(uv.x,-zy-.014,vec2f(-1.,0.),.005,.00075,x13texcargo_ss(-.03,0.,zin),0.);}
cr*=1.-.6*(1.-x13texcargo_ss(0.,.02,x13texcargo_box(vec2f(uv.x-.04,zy+.012),vec2f(.09,.015),.005)));let sq=vec2f(uv.x-.112,zy);let tq=sq+vec2f(.03,.004);let sd=x13texcargo_box(sq,vec2f(.013,.011),.004);let hole=x13texcargo_box(tq+vec2f(.008,0.),vec2f(.008,.0035),.002);let tb=x13texcargo_box(tq,vec2f(.022,.009),.006);let tab=max(tb,-hole);hd=min(sd,tab);outer=min(sd,tb);hn=select(x13texcargo_nrm(tq,vec2f(.022,.009),.006),x13texcargo_nrm(sq,vec2f(.013,.011),.004),sd<tab);if(sd>=tab&&hole<.0025){hn=-x13texcargo_nrm(tq+vec2f(.008,0.),vec2f(.008,.0035),.002);}
if(sd<tab){grip=sin(sq.x/.003*6.2832)*x13texcargo_k(f,.003)*step(abs(sq.y),.006)*step(abs(sq.x+.003),.006);}
let v1=x13texcargo_rot(uv-vec2f(.075,0.),.1);let v2=x13texcargo_rot(uv+vec2f(.13,-.075),.2);vel=x13texcargo_box(v1,vec2f(.05,.011),.002);vq=v1;vh=vec2f(.05,.011);let vel2=x13texcargo_box(v2,vec2f(.04,.012),.002);if(vel2<vel){vel=vel2;vq=v2;vh=vec2f(.04,.012);}
}else{
soil=x13texcargo_blob(uv,vec2f(select(.1,.02,vr==2u),-.1),vec2f(.1,.04));let zz=uv.y-.074;if(abs(uv.x)<e.x-.03){x13texcargo_row(uv.x,zz-.009,vec2f(1.,0.),.0055,.0008,.6*x13texcargo_ss(.03,.06,e.x-abs(uv.x)),1.);}
x13texcargo_row(uv.x,-(uv.y-.046),vec2f(-1.,0.),.0055,.00075,1.,1.);if(vr==2u){vq=uv-vec2f(.02,-.06);vel=x13texcargo_box(vq,vh,.002);}
}
if(vel<.1){x13texcargo_rrow(vq,vh,.002,.003,.0045,.0006,.8*x13texcargo_ss(-.001,.002,vel));x13texcargo_lip(&o,vel,x13texcargo_nrm(vq,vh,.002),f);}
if(tape>.5){
let W=x13texcargo_tile(tp/.6,f/.6,2u);o.g+=select(W.g,W.g.yx,sw)*.6;o.c*=1.+(W.c-1.)*.6;o.c*=1.-.04*x13texcargo_MID;}else{
let W=x13texcargo_tile(uv,f,0u);o.g+=W.g;o.c*=W.c;o.r=W.r;x13texcargo_relief(&o,x13texcargo_wrinkle(uv,ang,f,41u+vr*10u)+fan,cr);x13texcargo_bagMid(&o,uv,e,vr,f,cr);}
if(zin>-.006&&abs(zq.y)<.02){
let band=x13texcargo_cov(max(abs(zq.y)-.008,-zin),f);let k=max(band,1.-x13texcargo_ss(.002,.004,outer));if(k>0.){
let Z=x13texcargo_zip(zq,.0048,.0042,f);let gap=x13texcargo_cov(max(abs(zq.y)-.0042,-zin),f);let hm=x13texcargo_cov(hd,f);let bev=1.-x13texcargo_ss(0.,.002,-hd);var c=mix(.62,mix(.06,.4*Z.y,Z.x),gap);c*=1.-.5*exp(-max(hd,0.)/.0025);c=mix(c,.32*(1.+.5*bev+.2*grip),hm);o.m=-k;o.c=mix(o.c,c*1.6,k);o.g=mix(mix(o.g*.3,Z.zw,gap),-hn*.9*bev+vec2f(grip*.5,0.),hm);o.r=mix(0.,-.35,max(Z.x*gap,hm));o.o=mix(1.,.6,gap*(1.-Z.x)*(1.-hm));if(k>.5){x13texcargo_rq.y=1.;x13texcargo_gk=0.;}
}
}
if(vel<.002){
let vm=x13texcargo_cov(vel,f);let L=x13texcargo_tile(vq,f,3u);o.m=-vm;o.c=mix(o.c,.15*max(1.+(L.c-1.)*1.5,.3),vm);o.g=mix(o.g,L.g,vm);o.r=mix(o.r,.15+L.r,vm);}
if(x13texcargo_rq.y<.5){x13texcargo_sew(&o,f);}
return o;}
fn x13texcargo_unit(q:vec2f,f:f32,v:u32)->x13texcargo_O{
var o=x13texcargo_O(vec2f(0.),1.,0.,0.,0.,1.);var hw=.35;var lo=-.25;var hi=.25;var cover=false;if(v>0u){
hw=select(.35,.25,v==2u);cover=q.y<.09;lo=select(.09,-.16,cover);hi=select(.21,.09,cover);}
let dz=min(hi-q.y,q.y-lo);let dw=hw-abs(q.x);var dd=dz;var al=q.x;var ax=vec2f(select(1.,-1.,hi-q.y<q.y-lo),0.);if(dw<dz){dd=dw;al=q.y;ax=vec2f(0.,sign(q.x));}
if(cover){x13texcargo_row(al,dd-.03,ax,.0055,.0008,0.,1.);x13texcargo_row(al+.002,dd-.036,ax,.0055,.0008,1.,1.);}
else{x13texcargo_row(al,dd-.027,ax,.006,.0007,0.,1.);x13texcargo_row(al+.003,dd-.035,ax,.006,.0007,1.,1.);}
var qd=vec2f(1.);var inside=false;var qk=1.2*mix(1.,.5,x13texcargo_ss(.0004,.001,f));if(v==0u){inside=all(abs(q)<vec2f(.291,.191));qk*=1.-x13texcargo_ss(0.,.03,x13texcargo_box(q,vec2f(.25,.15),0.));qd=vec2f(x13texcargo_near(q.x,vec4f(-.288,-.16,-.03,.13),.288),x13texcargo_near(q.y,vec4f(-.188,-.08,.02,.105),.188));}
else if(v==2u){inside=q.x>-.119&&q.x<.207&&q.y>-.117&&q.y<.047;qk*=1.-x13texcargo_ss(0.,.03,x13texcargo_box(q-vec2f(.044,-.035),vec2f(.125,.045),0.));qd=vec2f(x13texcargo_near(q.x,vec4f(-.116,0.,.1,.204),.204),x13texcargo_near(q.y,vec4f(-.114,-.03,.044,.044),.044));}
else{inside=q.y>.13&&q.y<.17;qk=0.;qd=vec2f(x13texcargo_near(q.x,vec4f(-.14,0.,.13,.13),.13),1.);}
if(inside){x13texcargo_row(q.y,qd.x,vec2f(0.,-1.),.006,.0008,qk,1.);x13texcargo_row(q.x,qd.y,vec2f(1.,0.),.006,.0008,qk,1.);}
let W=x13texcargo_weave(fract(q/x13texcargo_T)*x13texcargo_T,192.,2.,1.,.00016,.13,f);let calm=mix(1.,.4,x13texcargo_ss(.0004,.001,f));o.g=W.g*calm;o.c=1.+(W.c-1.)*calm;o.r=W.r;x13texcargo_relief(&o,x13texcargo_wrinkle(q,.3,f,90u+v*10u),.9*mix(1.,.5,x13texcargo_ss(.0004,.001,f)));x13texcargo_unitMid(&o,q,v,dd,ax,qd,inside,cover,f);x13texcargo_sew(&o,f);return o;}
fn x13texcargo_tackd(q:vec2f,h:vec2f)->vec4f{
let b=abs(q)-h;let sg=select(vec2f(-1.),vec2f(1.),q>=vec2f(0.));var r=select(vec4f(q.x,b.y,sg.y,0.),vec4f(q.y,b.x,0.,-sg.x),b.x>b.y);if(max(b.x,b.y)<0.){
let d1=normalize(h);let n1=vec2f(-d1.y,d1.x);let d2=vec2f(d1.x,-d1.y);let n2=vec2f(-d2.y,d2.x);if(abs(dot(q,n1))<abs(r.y)){r=vec4f(dot(q,d1),dot(q,n1),d1);}
if(abs(dot(q,n2))<abs(r.y)){r=vec4f(dot(q,d2),dot(q,n2),d2);}
}
return r;}
fn x13texcargo_web(p:vec2f,f:f32)->x13texcargo_O{
let band=floor(p.y/.12);let y=p.y-band*.12-.06;let a=p.x;var o=x13texcargo_O(vec2f(0.),1.,0.,0.,0.,1.);let W=x13texcargo_tile(vec2f(y,a),f,2u);o.g=W.g.yx;o.c=W.c;o.r=W.r;if(band==4.){
let d=y+.05;let C=x13texcargo_tile(p,f,0u);let C2=x13texcargo_tile(p,f,1u);o.g=C.g+C2.g*.7;o.c=C.c*C2.c;o.r=C.r;if(d<.016){o.g=W.g*.6;o.c=1.+(W.c-1.)*.6;}
x13texcargo_lip(&o,d-.016,vec2f(0.,1.),f);x13texcargo_row(a,d-.011,vec2f(1.,0.),.006,.0007,0.,1.);x13texcargo_row(a+.002,d-.022,vec2f(1.,0.),.006,.0007,1.,1.);}else if(band==3.){
let Z=x13texcargo_zip(vec2f(a,y),.006,.0052,f);let gap=x13texcargo_cov(abs(y)-.0052,f);o.c=mix(.9*W.c,mix(.08,Z.y,Z.x),gap);o.m=Z.x;o.g=mix(o.g,Z.zw,gap);o.o=mix(1.,.5+.5*Z.x,gap);o.r=-.35*Z.x;x13texcargo_row(a,abs(y)-.0094,vec2f(sign(y),0.),.006,.0008,0.,1.);}else if(band>.5){
let ed=.0225-abs(y);x13texcargo_row(a,ed-.0055,vec2f(-sign(y+1e-6),0.),.006,.001,0.,1.);o.c*=1.05+.04*x13texcargo_ss(.006,.016,ed)-.1*(1.-x13texcargo_ss(0.,.003,abs(ed-.0055)));let rb=sin(a/.012*6.2832)*x13texcargo_hold(.012,f)*(.4+.6*x13texcargo_n1(a*12.,77));o.g.x+=rb*.2*x13texcargo_MID;o.c*=1.+x13texcargo_MID*(.06*rb-.25*x13texcargo_ln(ed-.001,.0025,max(f,.001))-.15*x13texcargo_ln(ed-.0055,.002,max(f,.001))+.06);o.g.y-=sign(y)*x13texcargo_ss(.008,0.,ed)*.5*x13texcargo_MID;if(band==2.){
let tq=vec2f((fract(a/.24+.5)-.5)*.24,y);if(abs(tq.x)<.035){let r=x13texcargo_tackd(tq,vec2f(.0247,.0135));x13texcargo_row(r.x,r.y,r.zw,.0045,.0012,0.,1.);}
}
}
if(x13texcargo_rq.y<.5){x13texcargo_sew(&o,f);}
if(band==4.){let k=1.-x13texcargo_ss(.04,.065,y);o.g*=k;o.c=mix(1.,o.c,k);o.o=mix(1.,o.o,k);}
return o;}
fn detail(p:vec2f,texel:f32,layer:u32)->vec4f{
let f=max(texel,5e-5);x13texcargo_rq=vec2f(0.,1.);x13texcargo_gq=vec2f(0.,1.);x13texcargo_gk=0.;x13texcargo_LD=vec2f(.6,-.8);x13texcargo_FK=1.;x13texcargo_gm=select(0.,1.,layer==6u);x13texcargo_ra=vec2f(1.,0.);x13texcargo_rp=vec4f(.006,.0007,0.,1.);let uv=p-vec2f(.48,.36);var o=x13texcargo_O(vec2f(0.),1.,0.,0.,0.,1.);if(layer<6u&&any(abs(uv)>vec2f(.4,.27))){}
else if(layer<3u){o=x13texcargo_bag(uv,f,layer);}
else if(layer<6u){o=x13texcargo_unit(uv,f,layer-3u);}
else if(layer==6u){if(p.y<.6){o=x13texcargo_web(p,f);}}
else if(layer==7u){
let W=x13texcargo_tile(p,f,0u);let C=x13texcargo_tile(p,f,1u);o.g=W.g+C.g;o.c=W.c*C.c;o.r=W.r;o.o=1.-saturate((1.-C.c)*2.);let M=x13texcargo_crease(p*.5,vec2i(4,8),.6,.6,.004,.006,f*.5,700u);x13texcargo_put(&o,vec3f(M.xy*.5,M.z),.8);}else{
let M=x13texcargo_tile(p,f,select(4u,3u,layer==9u));o.g=M.g;o.c=M.c;o.r=M.r;if(layer==8u){x13texcargo_hard(&o,uv,f);}
else{let u=p/x13texcargo_T;let z=x13texcargo_vn(u*12.,vec2i(12),701u)-.5;let rb=sin(u.y*20.*6.2832)*x13texcargo_hold(.012,f);o.c*=1.+x13texcargo_MID*(.6*z+.15*rb);o.g.y+=rb*.4*x13texcargo_MID;}
}
var w=.5+.5*o.t;if(o.m<0.){w=.5+.5*o.m;o.c+=.15*o.t;}
if(layer==6u&&p.y>.36&&p.y<.48){w=.5+.5*o.m-.5*o.t;}
return vec4f(o.g*.3+.5,o.c*(.5+.5*o.o)*.5,w);}
`;
try {
  if (typeof window !== 'undefined' && !G.__cfg?.stream?.off) {
    const K = G.__texkit || (await import('../../lib/texkit.js').catch(() => null));
    if (K?.streamSurface && !G.__texkitReg?.sealed && !G.__streamReg?.sealed) {
      const spec = {
        tile: [0.96, 0.72],
        texel: 0.000125,
        layers: 10,
        pack: 'raw',
        fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
        detail: BAKE,
      };
      FINE = x13texcargoFine(spec);
      K.streamSurface('texcargo.soft', spec);
      on = true;
    }
  }
} catch (e) {
  console.warn('texcargo: ' + e);
}
export const x13texcargo_on2 = on ? '(1.0 - x13texcargo_on(i, 2.5))' : '1.0';
export const x13texcargo_on = on ? '(1.0 - x13texcargo_on(i, 1.0))' : '1.0';
const FNS0 = on
  ? `fn x13texcargo_on(i:MkIn,s:f32)->f32{return 1.-smoothstep(.005,.01,sqrt(length(i.dpx)*length(i.dpy)));}
fn x13texcargo_apply(o0:MkOut,i:MkIn,V:vec3f,x:MkExtra,kind:u32,vr:u32,pa:u32,pk:vec3f,T:vec3f,B:vec3f,gx:vec2f,gy:vec2f)->MkOut{
var o=o0;let uv=i.uv;let e=x.extra;let f=max(sqrt(length(i.dpx)*length(i.dpy)),3e-5);let far=1.-smoothstep(.005,.01,f);if(far<=0.){return o;}
let on=far;var c=o.s.albedo;var thr=c*vec3f(.6,.57,.53);let sd=f32(pa&255u)*.731;var M=mat2x2f(1.,0.,0.,1.);var off=vec2f(sd,sd*1.7);var L=7u;var k=vec2f(1.,1.08);let C=vec2f(.48,.36);var dx=gx;var dy=gy;let gl=dot(gx,gx)*dot(gy,gy);let f4=f*f*f*f;if(!(gl>f4*.0081&&gl<f4*81.)){dx=vec2f(f,0.);dy=vec2f(0.,f);}
let hw=max(e.x,.005);if(kind==11u&&e.w<=0.&&((vr<2u&&abs(e.x-.384)<.004&&(vr==0u||pa==97u))||(vr==2u&&abs(e.x-.214)<.004))){L=vr;off=C;}
else if(i.edge>73.5&&i.edge<80.5&&(kind==12u||kind==4u)){L=8u;M=mat2x2f(.1,0.,0.,.1);off=vec2f(.48,.185);dx=vec2f(f,0.);dy=dx.yx;k=vec2f(1.);}
else if(kind==12u||kind==1u||kind==5u){
L=6u;let s=.0225/hw;var a=sd;var b=.18;var sa=s;if(kind==5u||hw<.01){b=.06;}
else if(e.y>.2){sa=.24/e.y;a=0.;b=.3;}
else if(pa==9u&&kind==12u){sa=.24/.216;a=-.022*sa;b=.3;}
M=mat2x2f(0.,s,sa,0.);off=vec2f(a,b);let lum=dot(pk,vec3f(.3,.6,.1));thr=select(select(pk*.5,pk*.6+.12,kind==1u),vec3f(.28,.27,.25),lum<.2);if(kind==12u){thr=select(pk*vec3f(.55,.47,.45),thr,pk.r<.3);}
k=vec2f(1.3,1.14);}
else if(kind==4u){L=6u;M=mat2x2f(1.,0.,0.,.013);off=vec2f(0.,.42);dx=vec2f(f,0.);dy=vec2f(0.,f/.013);c=mix(c,pk,on);thr=pk*.45;k=vec2f(1.);}
else if(kind==10u&&abs(e.w-.12)<.004&&(vr&7u)<6u&&(vr&7u)!=3u&&(vr&7u)!=4u){
let v=vr&7u;L=3u;off=C;k=vec2f(1.3,1.18);if(v==2u){L=4u;M=mat2x2f(1.,0.,0.,-1.);}
if(v==1u){L=5u;M=mat2x2f(0.,-1.,1.,0.);}
if(v==5u){L=5u;M=mat2x2f(0.,1.,1.,0.);}
if(vr<8u){thr=min(c*1.3+.02,vec3f(.9));}
if(o.s.metal>.2){L=8u;}
}
else if(kind==11u||kind==10u||kind==0u||kind==8u){
let de=e.xy-abs(uv);let d=min(de.x,de.y);let sg=sign(uv+1e-5);if(d<.11&&kind !=10u){
L=6u;M=mat2x2f(1.,0.,0.,-sg.y);off=vec2f(sd,.49+e.y);if(de.x<de.y){M=mat2x2f(0.,-sg.x,1.,0.);off.y=.49+e.x;}
}
}
else if(kind==7u){L=9u;k=vec2f(1.);}
else if(kind==2u){if(vr !=2u){return o;}M=mat2x2f(e.x,0.,0.,e.y);dx=vec2f(f/e.x,0.);dy=vec2f(0.,f/e.y);}
else{L=8u;k=vec2f(1.);off=C;}
var q=M*uv+off;if(L<6u){q=clamp(q,C-vec2f(.395,.265),C+vec2f(.395,.265));}
let S=tx_layer(TX_texcargo_soft,q,L,M*dx,M*dy);let gs=(sign(M[0])*(S.x-.5)+sign(M[1])*(S.y-.5))*3.33*k.x*far;let sc=S.z*2.;var t=saturate(S.w*2.-1.)*far;var rep=saturate(1.-S.w*2.)*on;if(kind==4u&&L==6u){let m=t;t=rep;rep=0.;c=mix(c*sc,vec3f(.5,.49,.46)*sc,m);o.s.metal=mix(o.s.metal,m*.6,on);o.s.rough-=.3*m;}
else{c=mix(c*mix(1.,sc*mix(1.,k.y,.5+.5*on),far),pk*sc*.625,rep);}
if(L==8u){let dk=saturate(2.-pk.g*4.);c*=mix(1.,sc,dk);c=mix(c,c*1.2+.3,t*(.4+.6*dk));o.s.metal-=.6*t*(.4+.6*dk);o.s.rough+=.1*t;t=0.;}
o.selfShadow*=1.-rep;o.s.sheen*=1.-rep*.6;c=mix(c,thr*sc,t*.8);let Lt=normalize(OF.sun.xyz*x.toWorld+vec3f(0.,1e-5,0.));let lit=smoothstep(-.1,.35,dot(i.ng,Lt));let F=normalize(mix(normalize(vec3f(.3,.8,.5)*x.toWorld+V*.6),Lt,lit*.7)+i.ng*.05);let n0=normalize(mix(o.s.n,i.ng,max(rep,select(0.,.5*smoothstep(.0004,.001,f),L>2u&&L<6u))));let dn=-(T*gs.x+B*gs.y);let dl=dot(normalize(n0+dn),F)-dot(n0,F);c*=exp2(1.8*dl/sqrt(1.+2.*dl*dl)*mix(1.,.9,lit));o.selfShadow=max(o.selfShadow*(1.-saturate(dl*2.)*.6),saturate(-dl*1.5+(.95-sc)*.7*select(1.,0.,L>7u||rep>0.))*lit*.6);o.s.albedo=clamp(c,vec3f(0.),vec3f(.95));o.s.rough=clamp(o.s.rough-.12*t,.15,1.);let cav=mix(1.,saturate(.4+.6*sc),far);o.s.cavity*=cav;o.occl*=cav;let fl=select(select(1.,1.6,kind==10u&&i.edge<50.),2.2,i.edge>8.&&i.edge<32.);var nn=normalize(n0+dn*fl*mix(1.,.7,lit));let nv=dot(nn,V);if(nv<.02){nn=normalize(nn+V*(.02-nv));}
o.s.n=nn;return o;}
`
  : 'fn x13texcargo_on(i: MkIn, s: f32) -> f32 { return 0.0; }';
export const x13texcargo_call = on ? 'o = x13texcargo_apply(o, i, V, x, kind, vr, pa, pk.rgb, T, B, gx, gy);' : '';
export const x13texcargo_fns = FINE ? FINE(FNS0) : FNS0;
