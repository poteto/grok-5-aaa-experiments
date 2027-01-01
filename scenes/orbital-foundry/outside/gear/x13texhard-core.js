const K = globalThis.__texkit || (await import('../../lib/texkit.js').catch(() => null));
export const texhardMid = Math.max(0, +(globalThis.__cfg?.midStrength ?? 1) * 1.6 || 0);
const MIDW = `fn $k_u3(v0:vec3u)->vec3u{
var v=v0*1664525u+1013904223u;
v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
v ^=v>>vec3u(16u);
v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
return v;
}
fn $k_u1(x:u32)->u32{var v=x*747796405u+2891336453u;v=((v>>((v>>28u)+4u))^ v)*277803737u;return(v>>22u)^ v;}
fn $k_hash(c:vec2i,seed:u32)->vec4f{
let a=$k_u3(vec3u(bitcast<vec2u>(c),seed*2654435769u+1013u));
return vec4f(vec4u(a,$k_u1(a.x ^(a.z>>7u)))>>vec4u(8u))*(1.0/16777216.0);
}
fn $k_rot(a:f32)->mat2x2f{let c=cos(a);let s=sin(a);return mat2x2f(c,s,-s,c);}
fn $k_cover(d:f32,texel:f32)->f32{return saturate(0.5 - d/max(texel,1e-12));}
fn $k_line(d:f32,width:f32,texel:f32)->f32{
let t=max(texel,1e-12);let h=0.5*width;
return saturate((min(d+0.5*t,h)- max(d - 0.5*t,-h))/t);
}
fn $k_grad(c:vec2i)->vec2f{let h=$k_u3(vec3u(bitcast<vec2u>(c),7u));let g=vec2f(h.xy>>vec2u(8u))*(2.0/16777216.0)- 1.0;return g*inverseSqrt(max(dot(g,g),1e-4));}
fn $k_noise(p:vec2f)->f32{
let fl=floor(p);let i=vec2i(fl);let f=p - fl;let u=f*f*f*(f*(f*6.0 - 15.0)+10.0);
let a=dot($k_grad(i),f);let b=dot($k_grad(i+vec2i(1,0)),f - vec2f(1.0,0.0));
let c=dot($k_grad(i+vec2i(0,1)),f - vec2f(0.0,1.0));let d=dot($k_grad(i+vec2i(1,1)),f - vec2f(1.0,1.0));
return 1.41*mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
const $MT=1024.0;
const $ARC=array<f32,65>(-350.0,-290.9,-230.7,-168.0,-101.5,-29.3,48.7,127.1,207.9,294.3,391.6,491.8,582.0,665.2,743.5,818.8,892.7,966.6,1041.9,1120.2,1203.4,1293.6,1393.8,1491.1,1577.5,1658.3,1736.7,1814.7,1886.9,1953.4,2016.1,2076.3,2135.4,2194.5,2254.7,2317.4,2383.9,2456.1,2534.1,2612.5,2693.3,2779.7,2877.0,2977.2,3067.4,3150.6,3228.9,3304.2,3378.1,3452.0,3527.3,3605.6,3688.8,3779.0,3879.2,3976.5,4062.9,4143.7,4222.1,4300.1,4372.3,4438.8,4501.5,4561.7,4620.8);
const $RUB=array<vec4f,7>(vec4f(1270.00,140.00,-0.20,1.00),vec4f(960.00,55.00,0.30,0.75),vec4f(1960.00,80.00,0.25,0.80),vec4f(2330.00,120.00,0.20,1.00),vec4f(3400.00,120.00,-0.15,0.90),vec4f(4780.00,100.00,0.25,0.90),vec4f(560.00,70.00,0.30,0.70));
fn $mh(c:vec2f,n:vec2f,s:u32)->vec4f{return $k_hash(vec2i(c - n*floor(c/n)),s);}
fn $arc(u:f32)->f32{let x=clamp(u,0.0,0.99999)*64.0;let i=i32(x);var A=$ARC;let s=mix(A[i],A[i+1],fract(x));return s - 4970.8*floor(s/4970.8);}
fn $aw(d:f32)->f32{return d - 4970.8*floor(d/4970.8+0.5);}
fn $ln2(d:f32,w:f32,t:f32)->f32{return $k_line(d,max(w,min(t,5.0)*1.3),t);}
fn $joint(d:f32,w:f32,t:f32)->f32{
let ww=max(w,min(t,5.0)*1.3);
return -1.3*$k_line(d,ww,t)+0.7*$k_line(d - ww*1.6,ww*2.0,t)- 0.45*$k_line(d+ww*1.6,ww*2.0,t);
}
fn $bolt(q:vec2f,r:f32,t:f32)->f32{
let l=length(q);if(l>r*2.0+t){return 0.0;}
let ring=$k_cover(l - r*1.6,t);let head=$k_cover(l - r,t);let sock=$k_cover(l - r*0.45,t);
return -1.0*(ring - head)+head*(0.8*dot(q/r,vec2f(-0.6,0.8))+0.2)- 1.2*sock;
}
fn $pocket(sd:f32,dir:vec2f,bw:f32,depth:f32,t:f32)->f32{
let b=max(bw,min(t,5.0)*1.5);
let ins=$k_cover(sd,t);let wall=ins*(1.0 - $k_cover(sd+b,t));
let fl=dot(dir,vec2f(0.55,-0.85));
return wall*fl*1.5 -(ins - wall)*depth+0.35*$k_line(sd - b*0.5,b,t)*saturate(-fl);
}
fn $bdir(q:vec2f,h:vec2f)->vec2f{let e=abs(q)- h;return select(vec2f(0.0,sign(q.y)),vec2f(sign(q.x),0.0),e.x>e.y);}
fn $scuff(q:vec2f,len:f32,wid:f32,n:i32,s:u32)->f32{
var d=1e4;
for(var i=0;i<n;i++){
let h=$k_hash(vec2i(i,1),s);
let k=(f32(i)+0.5)/f32(n)*2.0 - 1.0;
let cy=k*wid*0.85+(h.x - 0.5)*wid*0.5;
let hl=len*0.5*(1.0 - 0.4*abs(k))*(0.45+0.8*h.y);
let cx=(h.z - 0.5)*len*0.35;
let w=wid/f32(n)*(0.8+1.3*h.w);
let u=(q.x - cx)/hl;
let e=saturate((u+1.0)*4.0)*saturate((1.0 - u)*1.3);
let dy=abs(q.y - cy -(h.x - 0.5)*0.3*q.x)- w*sqrt(e);
d=min(d,max(dy,(abs(u)- 1.0)*hl));
}
return d;
}
fn $scuffs(p:vec2f,n:f32,dens:f32,len:f32,wid:f32,ang:f32,t:f32,s:u32)->f32{
let cs=$MT/n;let c=floor(p/cs);let h=$mh(c,vec2f(n),s);
if(h.w>dens){return 0.0;}
let l=$k_rot(ang+(h.z - 0.5)*0.8)*(p -(c+0.5+(h.xy - 0.5)*0.15)*cs);
let d=$scuff(l,len,wid,4,s+u32(h.x*500.0));
return $k_cover(d,t);
}
fn $fold(q:vec2f,len:f32,w:f32,t:f32)->f32{
let u=q.x/len;if(abs(u)>0.5){return 0.0;}
let e=1.0 - 4.0*u*u;let ww=max(w*(0.4+0.6*e),t);
let d=q.y/ww;
return select(-1.0,0.8,d>0.0)*sqrt(saturate(1.0 - abs(d)))*e;
}
struct $P{q:vec2f,h:vec2f,r:vec4f};
fn $panels(p:vec2f,nx:f32,ny:f32,s:u32)->$P{
let ch=$MT/ny;let row=floor(p.y/ch);let hr=$mh(vec2f(row,1.0),vec2f(ny,4.0),s);
let cw=$MT/nx;let x=p.x+hr.x*cw;let col=floor(x/cw);
let h=$mh(vec2f(col,row),vec2f(nx,ny),s+1u);
var l=vec2f(x - col*cw,p.y - row*ch);var sz=vec2f(cw,ch);var sub=0.0;
if(h.z>0.5){let sp=cw*(0.38+0.24*h.w);if(l.x>sp){l.x -=sp;sz.x=cw - sp;sub=1.0;}else{sz.x=sp;}}
var o:$P;o.h=sz*0.5;o.q=l - o.h;
o.r=$mh(vec2f(col*2.0+sub,row),vec2f(nx*2.0,ny),s+2u);
return o;
}
fn $mpack(g:vec2f,c:f32,w:f32)->vec4f{return vec4f(clamp(g,vec2f(-1.0),vec2f(1.0))*0.5+0.5,clamp(c*0.5,-1.0,1.0)*0.5+0.5,clamp(w,-1.0,1.0)*0.5+0.5);}
fn $strokes(q:vec2f,len:f32,wid:f32,n:i32,t:f32,s:u32)->f32{
var o=0.0;
for(var i=0;i<n;i++){
let h=$k_hash(vec2i(i,1),s);let h2=$k_hash(vec2i(i,2),s);
let k=h.x*2.0 - 1.0;
let cy=k*abs(k)*0.4*wid+k*0.6*wid;
let hl=len*0.5*(0.35+0.75*h.y)*(1.0 - 0.35*abs(k));
let cx=(h.z - 0.5)*len*0.5;
let u=(q.x - cx)/hl;
let e=saturate(1.0 - u*u);
let w=(8.0+16.0*h.w*h.w)*e*(0.8+0.4*u*sign(h2.w - 0.5));
let dy=q.y - cy -(h2.x - 0.5)*0.5*q.x -(h2.y - 0.5)*20.0*u*u;
o=max(o,$k_cover(abs(dy)- w,max(t,5.0))*smoothstep(0.0,0.3,e)*(0.65+0.35*h2.z));
}
return o;
}
fn $cross(s:f32,v:f32,t:f32)->vec3f{
var R=$RUB;var o=vec3f(0.0);
for(var i=0;i<7;i++){
let r=R[i];let d=$aw(s - r.x)- r.z*v;
if(abs(d)>r.y*2.0){continue;}
let sd=300u+u32(i)*7u;
let wob=$k_noise(vec2f(v/70.0,f32(i)*9.0+2.0))*0.35+$k_noise(vec2f(d/40.0,v/120.0+f32(i)*7.0))*0.3;
let x=abs(d)/r.y+wob;
let body=(1.0 - smoothstep(0.45,1.1,x))*(1.0 - smoothstep(1.4,2.0,abs(d)/r.y));
let along=0.75+0.25*smoothstep(-150.0,60.0,v);
o.x=max(o.x,body*along*r.w);
let q=vec2f(v - 20.0,d);
let q2=vec2f(v+230.0,d);
o.y=max(o.y,max($strokes(q,300.0,r.y*1.0,7,t,sd),$strokes(q2,300.0,r.y,5,t,sd+1u))*r.w);
o.z=max(o.z,max($strokes(q,220.0,r.y*0.8,5,t,sd+2u),$strokes(q2,280.0,r.y*0.8,4,t,sd+3u))*r.w);
}
return o;
}
fn $mrim(p:vec2f,t0:f32,M:f32)->vec4f{
let row=floor(p.y/256.0);let s=$arc((row*1024.0+p.x)/4096.0);
let v=(p.y - row*256.0)/256.0*580.0 - 430.0;let t=t0*1.5;
let r=$cross(s,v,t);
if(v>-70.0){
let c=-0.85*r.x+1.3*r.z - 1.1*r.y*(1.0 - 0.6*r.z);
return vec4f(saturate(r.x*1.5+r.y),0.0,(c+(0.105))*M,0.0);
}
let d0=-v;let P=4970.8/18.0;let i=floor(s/P);
let h=$k_hash(vec2i(i32(i),4),77u);
var l=s -(i+0.5)*P;var hw=P*0.5;
if(h.w>0.6){let sp=P*(h.x - 0.5)*0.3;if(l>sp){hw=(P*0.5 - sp)*0.5;l -=sp+hw;}else{hw=(P*0.5+sp)*0.5;l -=sp - hw;}}
var c=select(-0.45,0.4,fract(i*0.5)>0.25)*(0.7+0.5*h.x);
c+=$joint(l - sign(l)*hw,12.0,t);
let q=vec2f(l,d0 - 325.0);let hb=vec2f(hw - 24.0,30.0+12.0*h.y);
if(h.y>0.2){c+=$pocket($rr(q,hb,10.0),$bdir(q,hb),14.0,0.8,t);}
let q2=vec2f(l,d0 - 125.0);let h2=vec2f(hw - 25.0,35.0);
if(h.z>0.3){c+=$pocket($rr(q2,h2,10.0),$bdir(q2,h2),14.0,0.7,t);}
let fall=1.0 - smoothstep(300.0,400.0,d0)*0.5;
c=c*(1.0 - 0.5*r.x)+(0.55*r.x+0.5*r.z - 0.9*r.y)*fall;
return vec4f(0.0,0.0,(c+(-0.098))*M,0.0);
}
fn $mquilt(p:vec2f,t:f32,M:f32)->vec4f{
let P=128.0;let cell=floor(p/P);let l=p - cell*P;let h=$mh(cell,vec2f(8.0),71u);
let d=select(l,l - P,l>vec2f(P*0.5));let e=min(abs(d.x),abs(d.y));
let q=l/P*2.0 - 1.0;
let L=normalize(vec2f(-0.6,0.8));
let nrm=q*(0.35+0.9*abs(q)*abs(q)+0.3*abs(q));
let fl=dot(nrm,L);
var c=clamp(fl*2.8,-1.5,1.1)+(h.x - 0.5)*0.15;
c -=1.3*$ln2(e,9.0,t)+0.35*exp(-e/10.0);
c -=0.6*$k_cover(length(d)- 13.0,t);
let cq=vec2f(dot(d,vec2f(0.7071,0.7071)),dot(d,vec2f(-0.7071,0.7071)));
c+=0.5*$fold(vec2f(abs(cq.x)- 30.0,cq.y),40.0,6.0,t)+0.5*$fold(vec2f(abs(cq.y)- 30.0,cq.x),40.0,6.0,t);
let B=512.0;let lb=p - floor(p/B)*B;let db=select(lb,lb - B,lb>vec2f(B*0.5));
let eb=min(abs(db.x),abs(db.y));let bx=abs(db.x)<abs(db.y);let sb=select(db.y,db.x,bx);
let bind=$k_cover(eb - 16.0,t);
c=mix(c,-0.7+0.9*$ln2(sb - 12.0,6.0,t)- 0.8*$ln2(sb,6.0,t),bind);
let w=$scuffs(p,4.0,0.4,170.0,40.0,0.4,t,74u)*0.6;
return vec4f(-nrm*0.5*M,(c+(-0.031))*M,w*min(M,1.3));
}
fn $mhard(p:vec2f,t:f32,M:f32,metal:bool)->vec4f{
let pn=$panels(p,5.0,6.0,select(91u,95u,metal));
let q=pn.q;let h=pn.h;let r=pn.r;
let ed=h - abs(q);let e=min(ed.x,ed.y);
let sd=select((h.y - abs(q.y))*-sign(q.y),(h.x - abs(q.x))*-sign(q.x),ed.x<ed.y);
var c=select(-0.55,0.55,r.x>0.5)*(0.5+0.5*fract(r.x*2.0));
c+=$joint(sd,10.0,t);
let hb=h - vec2f(24.0);
if(r.y<0.5){
c+=$pocket($rr(q,hb,14.0),$bdir(q,hb),18.0,select(0.7,0.9,metal),t);
}else if(r.y<0.8){
let ins=$k_cover($rr(q,hb,6.0),t);
let y=(fract(q.y/40.0)- 0.5)*40.0;
c+=ins*(-1.1*$k_line(y+8.0,14.0,t)+0.8*$k_line(y - 9.0,14.0,t));
c+=$joint(-$rr(q,hb,6.0),5.0,t)*0.7;
}else{
c+=$bolt(abs(q)-(h - vec2f(26.0)),9.0,t);
c+=0.3;
}
let w=$scuffs(p,4.0,0.55,170.0,42.0,0.5,t,97u);
return vec4f(0.0,0.0,(c+select((0.067),(-0.037),metal))*M,w*min(M,1.3));
}
fn $mstrip(p:vec2f,t:f32,M:f32)->vec4f{
let row=floor(p.y/256.0);let v=p.y - row*256.0 - 8.0;let s=p.x;
let seg=floor(s/256.0);let h=$mh(vec2f(seg,row),vec2f(4.0,4.0),101u);
let l=s - seg*256.0 - 128.0;
var c=select(-0.3,0.3,fract(seg*0.5)>0.25);
c+=$joint(l - sign(l)*128.0,10.0,t);
let bv=v - floor(v/64.0)*64.0 - 32.0;
let q=vec2f(l,bv);let hb=vec2f(100.0 - 30.0*h.x,18.0);
if(h.y>0.25){c+=$pocket($rr(q,hb,8.0),$bdir(q,hb),10.0,0.7,t);}
else{c+=$bolt(vec2f(abs(l)- 90.0,bv),9.0,t);}
let w=$scuffs(vec2f(p.x,p.y*2.0),4.0,0.6,190.0,50.0,0.1,t,103u);
return vec4f(0.0,0.0,(c+(-0.070))*M,w*min(M,1.3));
}
fn $mreveal(p:vec2f,t:f32,M:f32)->vec4f{
let side=p.y>768.0;let s=p.x*2.0 - 1024.0;let v=(p.y - select(512.0,768.0,side))*0.75 - 20.0;
var A=array<vec3f,10>(vec3f(-570.0,-350.0,0.85),vec3f(-250.0,80.0,1.0),vec3f(80.0,250.0,0.7),vec3f(350.0,570.0,0.85),
vec3f(-770.0,-660.0,0.7),vec3f(-540.0,-200.0,1.0),vec3f(-200.0,-60.0,0.7),vec3f(60.0,220.0,0.8),vec3f(220.0,540.0,1.0),vec3f(660.0,770.0,0.7));
let i0=select(0,4,side);let i1=select(4,10,side);
var c=0.0;var w=0.0;
for(var i=i0;i<i1;i++){
let a=A[i];let mid=(a.x+a.y)*0.5;let hl=(a.y - a.x)*0.5;
let d=s - mid;
if(abs(d)>hl+60.0){continue;}
let hh=36.0*a.z;let hb=vec2f(hl - 15.0,hh);
let q=vec2f(d,v - 64.0);
let sd=$rr(q,hb,hh*0.84);
let cellm=$k_cover(abs(d)- hl,t);
let tone=select(-0.7,0.9,(i % 2)==0);
c=mix(c,tone,cellm);
c+=$joint(abs(d)- hl,9.0,t);
let ins=$k_cover(sd,t);
let wall=ins*(1.0 - $k_cover(sd+13.0,t));
let fl=dot(normalize(q/hb+1e-3),vec2f(0.4,1.0));
c+=wall*fl*1.6 -(ins - wall)*select(0.5,1.1,(i % 2)==0)+0.5*$k_line(sd - 6.0,8.0,t);
if(hl>140.0){c+=ins*(1.1*$k_line(d,16.0,t)- 0.8*$k_line(d - 14.0,10.0,t));}
if((i % 2)==0&&hl>100.0){w=max(w,$k_cover($scuff(vec2f(d - hl*0.3,v - 30.0),200.0,26.0,3,400u+u32(i)),t));}
}
c+=$joint(v - 118.0,8.0,t)*0.8;
return vec4f(0.0,0.0,(c+(0.130))*M,w*min(M,1.3));
}
fn $mid(uv:vec2f,texel:f32,layer:u32,M:f32)->vec4f{
let p=fract(uv/0.256)*$MT;let t=texel*4000.0;
var o=vec4f(0.0);var mat=0u;var gain=vec2f(1.2,1.2);
switch layer{
case 13u:{o=$mrim(p,t,M);gain=vec2f(1.4,1.5);}
case 14u:{o=$mquilt(p,t,M);mat=6u;gain=vec2f(1.0,1.3);}
case 15u:{o=$mhard(p,t,M,true);gain=vec2f(1.6,1.8);}
case 16u:{if(p.y>512.0){o=$mreveal(p,t,M);}else{o=$mstrip(p,t,M);}gain=vec2f(1.6,1.8);}
default:{mat=5u;gain=vec2f(1.2,1.4);}
}
var f:$O;
if(layer==17u){
let q=$wr(p*0.5);f=$foil(q,t*0.5);
let pn=$panels(p,4.0,4.0,111u);let ed=pn.h - abs(pn.q);let e=min(ed.x,ed.y);
o.z=(-0.8*$k_cover(e - 12.0,t)+(pn.r.x - 0.5)*0.6+0.1)*M;
}else if(layer==13u){
let zone=o.x;o.x=0.0;
let row=floor(p.y/256.0);let v=(p.y - row*256.0)/256.0*580.0 - 430.0;
if(t<1.0&&v>-70.0){
let k=1.0 - smoothstep(0.5,1.0,t);
let q=$wr(vec2f(p.x*1.25,v));
f=$mill(q,t);f.g*=k;f.c*=k;
let wq=$wr(q.yx);
let run=smoothstep(0.1,0.6,$vn(vec2f(q.x,30.0),vec2i(8,4),320u).x);
let za=max(zone*1.2,0.25*run);
let zc=select($near(min(abs(v - 57.0),abs(v - 32.0)),8.0),$near(abs(v - 100.0),11.0),v>60.0)*max(run*0.7,zone);
var w=0.0;
if(za>0.02){let ab=$abr(wq,t);w=$grow(ab.x,za,t)*(0.65+0.35*saturate(ab.x));}
if(zc>0.02){w=max(w,$grow($chp(wq,t)*1.05,zc,t));}
o.w=w*k*0.8;
}
}else if(t<1.6){
let q=$wr(p);
switch mat{case 0u:{f=$mill(q,t);}case 4u:{f=$paint(q,t);}default:{f=$weave(q,t);}}
let k=1.0 - smoothstep(0.8,1.6,t);
f.g*=k;f.c*=k;
}
let g=f.g*gain.x;
return $mpack(g/1.5+o.xy,o.z+(f.c*gain.y - dot(g,vec2f(0.45,0.6))*0.8)*1.4,o.w);
}
`;
const withMid = (s) =>
  texhardMid > 0
    ? s.replace('fn detail(', 'fn $base(') +
      MIDW +
      `
fn detail(uv: vec2f, texel: f32, layer: u32) -> vec4f { if (layer > 12u) { return $mid(uv, texel, layer, ${texhardMid.toFixed(3)}); } return $base(uv, texel, layer); }`
    : s;
const ST = (globalThis.__x13texhard ||= { mode: 'off' });
if (
  ST.mode === 'off' &&
  K?.streamSurface &&
  typeof window !== 'undefined' &&
  !globalThis.__texkitReg?.sealed &&
  !globalThis.__cfg?.tex?.off
) {
  try {
    K.streamSurface('texhard.surf', {
      tile: 0.256,
      texel: 0.000125,
      layers: texhardMid > 0 ? 18 : 13,
      pack: 'raw',
      derive: false,
      fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
      maps: {
        ink: {
          width: 1024,
          height: 1024,
          format: 'r8',
          rect: [0, 0, 1, 1],
          src: new URL('../x13/texhard/assets/texhard-ink.bin', import.meta.url),
        },
      },
      detail: withMid(`
const $T=256.0;
fn $hu(a:u32)->u32{var x=a*747796405u+2891336453u;x=((x>>((x>>28u)+4u))^ x)*277803737u;return(x>>22u)^ x;}
fn $h(c:vec2i,n:vec2i,s:u32)->vec4f{
let w=((c % n)+n)% n;
let a=$hu(u32(w.x)*1973u+u32(w.y)*9277u+s*26699u);let b=$hu(a);
return vec4f(f32(a&65535u),f32(a>>16u),f32(b&65535u),f32(b>>16u))/65535.0;
}
fn $h1(c:i32,n:i32,s:u32)->vec4f{return $h(vec2i(c,7),vec2i(n,64),s);}
fn $vn(p:vec2f,n:vec2i,s:u32)->vec3f{
let q=p/$T*vec2f(n);let c=vec2i(floor(q));let f=fract(q);
let u=f*f*(3.0 - 2.0*f);let du=6.0*f*(1.0 - f);
let a=$h(c,n,s).x;let b=$h(c+vec2i(1,0),n,s).x;let e=$h(c+vec2i(0,1),n,s).x;let g=$h(c+vec2i(1,1),n,s).x;
let k=a - b - e+g;
return vec3f(a+(b - a)*u.x+(e - a)*u.y+k*u.x*u.y - 0.5,du*vec2f(b - a+k*u.y,e - a+k*u.x))*2.0;
}
fn $fd(size:f32,t:f32)->f32{return 1.0 - smoothstep(size*0.22,size*0.6,t);}
fn $ln(d:f32,w:f32,t:f32)->f32{let e=max(t*0.5,1e-4);return saturate((min(d+e,w)- max(d - e,-w))/(2.0*e));}
fn $st(d:f32,t:f32)->f32{return saturate(0.5 - d/max(t,1e-4));}
struct $O{g:vec2f,c:f32,r:f32,v:f32,h:f32,w:f32,cv:f32};
fn $cut(ph:f32)->vec2f{
let f=fract(ph);
let x=f*2.0 - 1.0;
return vec2f(x*x*1.5 - 0.5,3.0*x);
}
fn $dimple(p:vec2f,n:i32,dens:f32,s:u32)->vec3f{
let cs=$T/f32(n);let q=p/cs;let c0=vec2i(floor(q));
var o=vec3f(0.0);
for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){
let c=c0+vec2i(i,j);let h=$h(c,vec2i(n),s);
if(h.w>dens){continue;}
let d=q -(vec2f(c)+h.xy);let r=0.45+0.4*h.z;let l=length(d)/r;
if(l<1.0){let z=1.0 - l*l;o=vec3f(o.xy+d/r*1.0*(0.5+h.z),max(o.z,z));}
}}
return o;
}
fn $mill(p:vec2f,t:f32)->$O{
var o:$O;
let rows=8;let W=$T/f32(rows);
let row=i32(floor(p.y/W));let y=p.y -(f32(row)+0.5)*W;
let hr=$h1(row,rows,3u);
let R=W*1.1;
let arc=sqrt(R*R - y*y);
let s=p.x+arc+hr.x*50.0;
let ds=vec2f(1.0,-y/arc);
let nf=256;let pf=$T/f32(nf);let kf=$fd(pf,t);
let ph=s/pf;let hf=$h1(i32(floor(ph)),nf,5u+u32(row));
let cf=$cut(ph);
let nc=128;let pc=$T/f32(nc);let kc=$fd(pc,t);
let pc2=s/pc;let hc=$h1(i32(floor(pc2)),nc,9u);
let cc=$cut(pc2);
let sb=(p.x - arc+hr.y*30.0)/(pc*0.5);let cb=$cut(sb)*step(0.4,hr.z);
let amp=(0.4+1.2*hf.x)*kf;
o.g=ds*(cf.y*0.025*amp+cc.y*0.02*(0.3+hc.x)*kc)+vec2f(1.0,y/arc)*cb.y*0.006*kc;
let e=W*0.5 - abs(y);let stp=$ln(e,0.25,t);
o.g.y+=sign(y)*stp*0.2*$fd(1.0,t);
let kd=$fd(0.8,t);
var dm=vec3f(0.0);
if(kd>0.0){dm=$dimple(p,400,0.8,21u);}
o.g+=dm.xy*0.07*kd;
let dye=$vn(p,vec2i(6,24),31u).x*0.6+$vn(p,vec2i(16,64),32u).x*0.4;
o.c=(hr.w - 0.5)*0.06*$fd(W,t)+(hc.y - 0.5)*0.05*kc+cc.x*0.025*kc+(hf.y - 0.5)*0.07*kf+cf.x*0.035*amp+dye*0.08 - stp*0.03+(dm.z - 0.45)*0.07*kd;
o.r=(hr.z - 0.5)*0.16+(hc.z - 0.5)*0.2*kc+(hf.z - 0.5)*0.16*kf+dye*0.05;
o.v=0.004*(1.0 - kf)+0.004*(1.0 - kd);
o.h=cf.x*0.02+cc.x*0.04;
return o;
}
fn $turn(p:vec2f,t:f32)->$O{
var o:$O;
let wob=$vn(p,vec2i(4,8),41u).x*0.15;
let y=p.y+wob;
let nf=320;let pf=$T/f32(nf);let kf=$fd(pf,t);
let ph=y/pf;let hf=$h1(i32(floor(ph)),nf,43u);let cf=$cut(ph);
let nc=80;let pc=$T/f32(nc);let kc=$fd(pc,t);
let ph2=y/pc;let hc=$h1(i32(floor(ph2)),nc,44u);let cc=$cut(ph2);
let zone=smoothstep(0.35,0.7,$vn(p,vec2i(5,16),45u).x);
let chp=$T/128.0;let kch=$fd(chp,t)*zone;
let ch=sin(p.x/chp*6.2832+y*0.8);
let amp=(0.3+1.4*hf.x*hf.x)*kf;
let streak=$vn(p,vec2i(6,256),46u).x*$fd(1.0,t);
o.g=vec2f(cos(p.x/chp*6.2832+y*0.8)*0.05*kch,cf.y*0.06*amp+cc.y*0.06*(0.3+hc.y)*kc);
o.c=(hf.y - 0.5)*0.16*kf+cf.x*0.10*amp+(hc.z - 0.5)*0.22*kc+cc.x*0.08*kc+streak*0.10+ch*0.04*kch;
o.r=(hf.z - 0.5)*0.12*kf+(hc.w - 0.5)*0.12*kc - streak*0.06+zone*0.04 - 0.01;
o.v=0.006*(1.0 - kf);
o.h=cf.x*0.02;
return o;
}
fn $knurl(p:vec2f,t:f32)->$O{
var o:$O;
let n=vec2f(128.0,112.0);let P=$T/n;
let k=$fd(P.x,t);
let q=p/P;
let a=q.x+q.y;let b=q.x - q.y;
let fa=fract(a)- 0.5;let fb=fract(b)- 0.5;
let id=vec2i(i32(floor(a)),i32(floor(b)));
let ctr=vec2f((f32(id.x)+f32(id.y)+1.0)*0.5,(f32(id.x)- f32(id.y))*0.5);
let h=$h(vec2i(round(ctr*2.0)),vec2i(n*2.0),51u);
let m=max(abs(fa),abs(fb))*2.0;
let top=0.18+0.2*h.x;
let on=step(top,m);
var g=vec2f(0.0);
if(abs(fa)>abs(fb)){g=-sign(fa)*vec2f(1.0,1.0);}else{g=-sign(fb)*vec2f(1.0,-1.0);}
g=normalize(g/P);
let z=1.0 - saturate((m - top)/(1.0 - top));
let tear=$vn(p,vec2i(512,512),52u).x*$fd(0.5,t);
o.g=g*0.75*on*k*(0.85+0.3*h.y);
o.c=((z - 0.42)*0.7+(1.0 - on)*0.12+tear*0.08*on)*k;
o.r=((0.42 - z)*0.2)*k;
o.cv=(1.0 - z)*k;
o.v=0.12*(1.0 - k);
o.h=z*0.5;
o.w=(1.0 - on)*k;
return o;
}
fn $grip(p:vec2f,t:f32)->$O{
var o:$O;
let n=vec2i(128,148);let P=$T/vec2f(n);
let k=$fd(P.x,t);
let row=floor(p.y/P.y);
let q=vec2f(p.x/P.x+0.5*(row - 2.0*floor(row*0.5)),p.y/P.y);
let c=vec2i(floor(q));let h=$h(c,n,61u);
let d=(fract(q)- 0.5)*P;
let ad=abs(d);let hx=max(ad.x*0.866+ad.y*0.5,ad.y);
let r=P.y*(0.40+0.03*h.x);
let l=mix(length(d),hx*1.08,0.6)/r;
let inside=$st((l - 1.0)*r,t);
let dome=sqrt(saturate(1.0 - l*l));
let dir=d/max(length(d),1e-4);
let ke=$fd(0.5,t);
var sk=vec3f(0.0);
if(ke>0.0){sk=$dimple(p,512,0.9,62u);}
o.g=(-dir*(0.25+0.9*saturate(l))*inside+sk.xy*0.12*ke)*k;
o.c=(mix(-0.3,0.05+0.25*dome+(h.y - 0.5)*0.1,inside)+0.02)*k+(sk.z - 0.5)*0.12*ke;
o.r=mix(0.1,-0.12*dome,inside)*k;
o.cv=(1.0 - inside)*k;
o.v=0.08*(1.0 - k);
o.h=dome*0.4;
o.w=dome*k;
return o;
}
fn $paint(p:vec2f,t:f32)->$O{
var o:$O;
let k1=$fd(3.0,t);let k2=$fd(1.2,t);
let lay=0.5+0.8*(0.5+0.5*$vn(p,vec2i(4,10),71u).x);
var g=vec2f(0.0);var z=0.0;
if(k1>0.0){let a=$dimple(p,96,1.0,72u);g -=a.xy*0.06*k1*lay;z+=(a.z - 0.55)*k1;}
if(k2>0.0){let b=$dimple(p+3.1,220,1.0,73u);g -=b.xy*0.04*k2;z+=(b.z - 0.55)*0.6*k2;}
let roll=$vn(p,vec2i(128,12),74u);let kr=$fd(2.0,t);
g.x+=roll.y*0.03*kr;
let band=$vn(p,vec2i(12,3),75u).x;
let cl=smoothstep(0.2,0.6,$vn(p,vec2i(8,8),76u).x);
var nib=vec3f(0.0);
if(cl>0.0&&k2>0.0){nib=$dimple(p,128,0.12*cl,77u);}
o.g=g+nib.xy*0.12*k2;
o.c=z*0.05+roll.x*0.03*kr+band*0.06 - nib.z*0.06*k2;
o.r=-z*0.08+band*0.06+roll.x*0.03*kr;
o.v=0.004*(1.0 - k1);
o.h=z*0.03;
return o;
}
fn $crease(p:vec2f,n:i32,cnt:i32,slope:f32,s:u32)->vec4f{
let cs=$T/f32(n);let c0=vec2i(floor(p/cs));var o=vec4f(0.0);
for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){for(var m=0;m<cnt;m++){
let c=c0+vec2i(i,j);let h=$h(c,vec2i(n),s+u32(m)*7u);let h2=$h(c,vec2i(n),s+100u+u32(m)*7u);
let a=h.z*3.1416;let d=vec2f(cos(a),sin(a));let nr=vec2f(-d.y,d.x);
let L=cs*(0.55+0.45*h.w);
let l=p -(vec2f(c)+0.3+0.4*h.xy)*cs;
let u=dot(l,d)/L;if(abs(u)>=1.0){continue;}
let v=dot(l,nr)-(h2.z - 0.5)*0.15*L*(1.0 - u*u);
let w=min(L*(0.25+0.4*select(h2.x,h2.y,v>0.0)),cs*0.7);
let e=min(1.0,(1.0 - abs(u))*2.5);
let f=e - abs(v)/w;if(f<=0.0){continue;}
let sg=select(-1.0,1.0,h2.w<0.55)*(0.5+fract(h2.w*9.0));
var g=-nr*sign(v)*slope*sg;
if(e<1.0){g -=d*sign(u)*slope*sg*2.5*w/L;}
o=vec4f(o.xy+g,o.z+f*sg,max(o.w,saturate(1.0 - abs(v)/(w*0.08))*e));
}}}
return o;
}
fn $foil(p:vec2f,t:f32)->$O{
var o:$O;
let k1=$fd(20.0,t);let k2=$fd(7.0,t);let k3=$fd(2.5,t);
let a=$crease(p,6,3,0.16,81u);
var b=vec4f(0.0);var c=vec4f(0.0);
if(k2>0.0){b=$crease(p,16,3,0.11,82u);}
if(k3>0.0){c=$crease(p,40,3,0.13,83u);}
o.g=a.xy*k1+b.xy*k2+c.xy*k3;
let z=a.z*k1+b.z*0.6*k2;
o.c=clamp(z,-1.5,1.5)*0.12 -(a.w*k1+b.w*k2)*0.12+0.01;
o.r=(a.w+b.w)*0.08 - 0.01;
o.cv=saturate(-z);
o.v=0.03*(1.0 - k2)+0.02*(1.0 - k3);
o.h=z;
return o;
}
fn $weave(p:vec2f,t:f32)->$O{
var o:$O;
let k=$fd(1.0,t);
let kp=$fd(16.0,t);
let w1=$vn(p,vec2i(6,6),95u).x;
let f1=$vn(p+w1*6.0,vec2i(8,24),96u);let f2=$vn(p - w1*6.0,vec2i(20,7),97u);
let pk=vec4f((f1.yz*vec2f(8.0,24.0)+f2.yz*vec2f(20.0,7.0))*0.006,f1.x+f2.x,0.0);
let q=p+vec2f(f1.x,f2.x)*0.8;
let c=vec2i(floor(q));let f=fract(q)- 0.5;
let over=((c.x+c.y)&1)==0;
let hw=$h1(c.x,256,92u);let hf=$h1(c.y,256,93u);
var g=vec2f(0.0);var z=0.0;var tn=0.0;
let across=select(f.y,f.x,over);let along=select(f.x,f.y,over);
z=sqrt(saturate(1.0 - 4.0*across*across))*(1.0 - 1.2*along*along);
let gg=vec2f(-across*1.6,-along*0.8);
g=select(gg.yx,gg,over);
tn=select(hf.x,hw.x,over)- 0.5;
let rp=(fract(q/8.0+0.5)- 0.5)*8.0;let kr=$fd(2.0,t);
let rib=max($ln(rp.x,0.6,t),$ln(rp.y,0.6,t));
let rg=-vec2f(rp.x*$ln(rp.x,0.7,t),rp.y*$ln(rp.y,0.7,t))*0.5*kr;
let slub=$vn(p,vec2i(256,16),94u).x*k;
o.g=g*0.45*k+rg+pk.xy*kp;
o.c=((z - 0.6)*0.35+tn*0.08+slub*0.05)*k+rib*0.05 - 0.008+pk.z*0.08*kp;
o.r=(0.6 - z)*0.1*k;
o.cv=(1.0 - z)*k;
o.v=0.05*(1.0 - k);
o.h=z*0.2;
return o;
}
fn $brush(p:vec2f,t:f32)->$O{
var o:$O;
let k1=$fd(0.5,t);let k2=$fd(2.0,t);
let nf=512;let pf=$T/f32(nf);
let id=i32(floor(p.y/pf));let h=$h1(id,nf,101u);
let seg=4+i32(h.x*12.0);let sx=p.x/$T*f32(seg)+h.y*10.0;
let hs=$h(vec2i(i32(floor(sx)),id),vec2i(seg,nf),102u);
let env=sin(fract(sx)*3.1416);
let fine=(hs.x - 0.5)*2.0*env*k1;
let nc=128;let pc=$T/f32(nc);
let ic=i32(floor(p.y/pc));let hc=$h1(ic,nc,103u);
let off=(fract(p.y/pc)- 0.3 - 0.4*hc.x)*pc;
let line=$ln(off,0.2+0.45*hc.y,t)*step(0.4,hc.z);
let lsg=select(-1.0,1.0,hc.w>0.5);
let dye=$vn(p,vec2i(4,32),104u).x;
o.g=vec2f(0.0,fine*0.12+clamp(off/0.4,-1.0,1.0)*line*0.25*k2);
let band=($h1(i32(floor(p.y/8.0)),32,105u).x - 0.5)*$fd(8.0,t);
o.c=fine*0.16+line*lsg*0.2+dye*0.1+band*0.12;
o.r=fine*0.10 - line*lsg*0.1+dye*0.05+band*0.12;
o.v=0.006*(1.0 - k1);
o.h=fine*0.01;
return o;
}
fn $rr(q:vec2f,h:vec2f,r:f32)->f32{let d=abs(q)- h+r;return length(max(d,vec2f(0.0)))+min(max(d.x,d.y),0.0)- r;}
fn $spot(q:vec2f,c:vec2f,r:vec2f)->f32{let d=(q - c)/r;return saturate(1.0 - dot(d,d));}
fn $near(d:f32,w:f32)->f32{return 1.0 - smoothstep(0.0,w,d);}
fn $bd(v:f32,a:f32,b:f32,e:f32)->f32{return smoothstep(a - e,a+e,v)*(1.0 - smoothstep(b - e,b+e,v));}
fn $wr(p:vec2f)->vec2f{return fract(p/$T)*$T;}
fn $ik(b:vec4f,h:vec2f,q:vec2f,t:f32)->f32{let u=q/h*0.5+0.5;if(any(u<vec2f(0.0))||any(u>vec2f(1.0))){return 0.0;}
let d=(0.5 - tx_map(0u,b.xy+vec2f(u.x,1.0 - u.y)*b.zw).x)*1.50000;return saturate(0.5 - d/max(t,0.05))*mix(1.0,0.6,smoothstep(0.4,1.5,t));}
fn $ink_h3(q:vec2f,t:f32)->f32{return $ik(vec4f(0.00195,0.00195,0.20313,0.03906),vec2f(26.00000,5.00000),q,t);}
fn $ink_batt(q:vec2f,t:f32)->f32{return $ik(vec4f(0.21289,0.00195,0.39063,0.17188),vec2f(50.00000,22.00000),q,t);}
fn $ink_lab(q:vec2f,t:f32)->f32{return $ik(vec4f(0.00195,0.18164,0.39063,0.19531),vec2f(50.00000,25.00000),q,t);}
fn $ink_warn(q:vec2f,t:f32)->f32{return $ik(vec4f(0.40039,0.18164,0.39063,0.19531),vec2f(50.00000,25.00000),q,t);}
fn $ink_w0(q:vec2f,t:f32)->f32{return $ik(vec4f(0.00195,0.38477,0.31250,0.04688),vec2f(40.00000,6.00000),q,t);}
fn $ink_w1(q:vec2f,t:f32)->f32{return $ik(vec4f(0.32227,0.38477,0.31250,0.04688),vec2f(40.00000,6.00000),q,t);}
fn $ink_card(q:vec2f,t:f32)->f32{return $ik(vec4f(0.00195,0.43945,0.46875,0.31250),vec2f(60.00000,40.00000),q,t);}
fn $ink_card2(q:vec2f,t:f32)->f32{return $ik(vec4f(0.47852,0.43945,0.46875,0.31250),vec2f(60.00000,40.00000),q,t);}
fn $abr(p:vec2f,t:f32)->vec2f{
var o=vec2f(0.0);
let n=8;let cs=$T/f32(n);let c0=vec2i(floor(p/cs));
for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){for(var m=0;m<2;m++){
let c=c0+vec2i(i,j);let sd=200u+u32(m)*31u;
let h=$h(c,vec2i(n),sd);let h2=$h(c,vec2i(n),sd+1u);
let a=(h.z - 0.5)*0.6;let d=vec2f(cos(a),sin(a));
let l=p -(vec2f(c)+0.2+0.6*h.xy)*cs;
let len=cs*(0.7+0.7*h2.x);let wid=cs*(0.16+0.2*h2.y);
let u=dot(l,d)/len;if(abs(u)>0.5){continue;}
let y=dot(l,vec2f(-d.y,d.x))-(h2.z - 0.5)*0.5*len*(u*u - 0.08);
if(abs(y)>wid){continue;}
let pitch=1.1+0.8*h2.w;let row=floor(y/pitch);let kf=$fd(pitch,t);
let hr=$h(vec2i(i32(row),5),vec2i(4096),sd+u32(h.w*900.0));
let core=sqrt(saturate(1.0 - abs(y)/wid)*(1.0 - 4.0*u*u));
let mid=(hr.x - 0.5)*0.35;let hl=0.18+0.35*hr.y;
let e=sqrt(saturate(1.0 - abs(u - mid)/hl));
let fy=(fract(y/pitch)- 0.5)*2.0;
let g=core*(0.4+0.9*hr.z)*e*(1.0 - 0.7*fy*fy)*(0.75+0.4*h2.w);
let v=mix(core*0.5,g,kf);
if(v>o.x){o=vec2f(v,fy*kf);}
}}}
return o;
}
fn $chp(p:vec2f,t:f32)->f32{
var ch=0.0;
let grp=saturate(0.5+0.8*$vn(p,vec2i(10,16),230u).x+0.3*$vn(p,vec2i(32,40),231u).x);
for(var o=0;o<2;o++){
let nn=select(64,128,o==1);let cc=$T/f32(nn);let k0=vec2i(floor(p/cc));
for(var j=-1;j<=1;j++){for(var i=-1;i<=1;i++){
let c=k0+vec2i(i,j);let h=$h(c,vec2i(nn),240u+u32(o));
let d=(p -(vec2f(c)+0.2+0.6*h.xy)*cc)*vec2f(0.8,1.0);
let r=cc*(0.4+0.4*h.z);
if(dot(d,d)>r*r*1.3){continue;}
var sd=-9.0;
for(var k=0;k<5;k++){
let hk=$h(c,vec2i(nn),250u+u32(k+o*8));
let a=(f32(k)+hk.x*0.6)*1.2566+h.w*6.28;
sd=max(sd,dot(d,vec2f(cos(a),sin(a)))- r*(0.6+0.4*hk.y));
}
let inside=saturate(-sd/r);
let v=(0.2+0.8*mix(h.w,grp,0.55))*(0.6+0.4*sqrt(inside))*$st(sd,t);
ch=max(ch,v);
}}
}
return ch;
}
fn $grow(v:f32,z:f32,t:f32)->f32{let th=1.0 - z*0.68;let e=0.03+min(t*0.08,0.3);return smoothstep(th - e,th+e,v)*smoothstep(0.02,0.15,z);}
fn detail(uv:vec2f,texel:f32,layer:u32)->vec4f{
let p=$wr(uv*1000.0);let t=texel*1000.0;
var mat=layer;var q=p;var wq=p;var sw=false;
var gain=vec2f(1.4,1.4);var z=vec3f(0.0);
var ex=vec2f(0.0);var tone=0.0;var ink=0.0;var plate=0.0;var burn=0.0;
let grp=smoothstep(0.3,0.7,$vn(p,vec2i(4,5),300u).x);
switch layer{
case 0u:{z=vec3f(1.0,0.8,0.6)*grp;gain=vec2f(2.0,2.2);}
case 1u:{z=vec3f(0.7,0.4,0.5)*grp;gain=vec2f(1.3,1.5);}
case 2u:{gain=vec2f(1.0,1.2);}
case 3u:{gain=vec2f(0.7,0.8);}
case 4u:{z=vec3f(0.8,0.8,0.0)*grp;gain=vec2f(1.2,1.6);}
case 5u:{gain=vec2f(1.2,1.4);}
case 6u:{gain=vec2f(1.1,1.4);burn=0.04;}
case 7u:{z=vec3f(0.8,0.5,0.6)*grp;gain=vec2f(1.8,1.8);}
case 8u:{
mat=0u;gain=vec2f(2.0,2.4);
let band=floor(p.y/80.0);
let l=vec2f(p.x - 128.0,p.y - band*80.0 - 40.0);
if(band<2.0){
let sx=select(1.0,-1.0,band>0.5);
let b=vec2f(-l.x*sx,l.y);
let pa=b - vec2f(-26.0,0.0);let pb=b - vec2f(28.0,0.0);
let da=$rr(pa,vec2f(26.0,13.0),6.0);let db=$rr(pb,vec2f(20.0,13.0),6.0);let dl=min(da,db);
let e=-$rr(b,vec2f(75.0,30.0),6.0);
let run=smoothstep(-0.3,0.4,$vn(p,vec2i(9,12),310u).x);
wq=$wr(vec2f(b.x*1.3+b.y*0.35,b.y*1.3 - b.x*0.35)+60.0+band*90.0);
if(dl<0.0){
let ph=-dl/2.4;let u=fract(ph)*2.0 - 1.0;let kk=$fd(2.4,t);
tone+=(u*u - 0.33)*0.18*kk;gain=vec2f(0.6,1.0);
if(da<0.0){plate=$st($rr(pa,vec2f(20.5,8.8),2.2),1.0);}
}else{
let a1=max(max($spot(b,vec2f(26.0,19.0),vec2f(32.0,9.0)),$spot(b,vec2f(-34.0,19.0),vec2f(24.0,8.0))),
max(max($spot(b,vec2f(4.0,4.0),vec2f(8.0,18.0)),$spot(b,vec2f(62.0,-2.0),vec2f(12.0,20.0))),$spot(b,vec2f(-63.0,-8.0),vec2f(11.0,16.0))));
let a2=max(max($spot(b,vec2f(46.0,11.0),vec2f(14.0,12.0)),$spot(b,vec2f(-50.0,-10.0),vec2f(14.0,12.0))),$spot(b,vec2f(0.0,12.0),vec2f(12.0,9.0)));
z=vec3f(max(saturate(a1*1.2),0.4*$near(e,10.0)*run),max(saturate(a2*1.2)*$near(dl,6.0)*0.9,0.8*$near(e - 2.0,6.5)*run),0.7*a1);
ink=$ink_h3(l - vec2f(-26.0*sx,-18.5),t);
z*=1.0 - 0.9*saturate(2.0*$spot(l,vec2f(-26.0*sx,-18.5),vec2f(20.0,6.0)));
let sq=abs(b)- vec2f(62.0,18.0);let sl=length(sq);
tone -=0.5*$ln(sl - 4.4,0.35,t);
tone+=sin(sl/0.7*6.2832)*0.15*step(sl,4.4)*$fd(0.7,t);
burn=-0.04;
}
}else{
z=vec3f(0.8,0.55,0.6)*smoothstep(0.05,0.55,$vn(p,vec2i(7,10),311u).x);burn=-0.04;
}
}
case 9u:{
mat=1u;gain=vec2f(2.0,2.6);
let zz=p.y+40.0;let a=p.x/$T;
let g3=0.5+0.5*sin(a*18.85+0.8);
wq=$wr(vec2f(p.x,p.y*1.0));
if(zz>60.0&&zz<104.0){
let land=$bd(zz,79.0,102.0,2.0);
z=vec3f(land*(0.6+0.5*g3),$near(abs(zz - 101.0),5.0)*(0.5+0.5*g3),0.7*land);
tone -=0.5*$ln(zz - 77.6,0.3,t);
}else if(zz>109.0&&zz<140.3){
let land=$bd(zz,122.0,138.0,1.5);
if(zz>122.5&&zz<136.5){mat=2u;gain=vec2f(1.3,1.6);}
z=vec3f(0.8*land*g3,$near(min(abs(zz - 137.5),abs(zz - 111.5)),4.0),0.6*land);
}else if(zz>140.3&&zz<154.0){
z=vec3f(0.9*g3,$near(min(abs(zz - 142.0),abs(zz - 152.0)),3.5)*(0.5+0.5*g3),0.5);
}else if(zz>154.0&&zz<176.0){
if(zz>161.0&&zz<169.0){mat=2u;gain=vec2f(1.0,1.2);}
tone -=0.5*max($ln(zz - 160.2,0.35,t),$ln(zz - 169.8,0.35,t));
z=vec3f(0.8*$bd(zz,154.0,160.0,1.0)*g3,$near(abs(zz - 155.0),3.0),0.4);
}else if(p.y>144.0){
let row=floor((p.y - 144.0)/32.0);let y=p.y - 144.0 - row*32.0 - 16.0;
let cell=floor(p.x/128.0);let u=p.x - cell*128.0 - 64.0;
mat=1u;gain=vec2f(1.3,1.5);z=vec3f(0.0);tone=0.0;
if(abs(u)>44.0&&abs(y)<6.0){mat=2u;gain=vec2f(0.9,1.1);}
if(cell<0.5){ink=-$ink_w0(vec2f(u,y)/1.2,t);}else{ink=-$ink_w1(vec2f(u,y)/1.2,t);}
z=vec3f(0.8,0.5,0.6)*$spot(vec2f(u,0.0),vec2f(40.0,0.0),vec2f(20.0,1.0));
}
}
case 10u:{
mat=0u;gain=vec2f(1.4,1.5);burn=0.06;
let v=p.y - 128.0;
let cr=$spot(vec2f(p.x,0.0),vec2f(110.0,0.0),vec2f(100.0,1.0));
let cr2=$spot(vec2f(p.x,0.0),vec2f(225.0,0.0),vec2f(22.0,1.0));
let run=smoothstep(0.1,0.6,$vn(vec2f(p.x,30.0),vec2i(8,4),320u).x);
wq=$wr(vec2f(p.y,p.x));
let cross_=saturate(max(cr*2.2,cr2*1.6));
if(v>60.0){
z=vec3f(1.25*cross_*$bd(v,62.0,106.0,6.0),1.1*$near(abs(v - 100.0),11.0)*max(run*0.9,cross_*0.8),cross_);
if(v>104.0){
let w=(v - 110.0)/6.0;let rp=(p.x+w*w*4.0)/2.0;let u=fract(rp)- 0.5;let kk=$fd(2.0,t);
ex+=vec2f(u*0.9,-w*0.3)*kk*step(abs(w),1.0);tone+=(u*u*4.0 - 0.33)*0.35*kk;
}
tone -=0.12*$bd(v,100.0,104.0,2.0);
let tk=(fract(p.x/4.0+0.5)- 0.5)*4.0;let mj=step(abs(fract(p.x/16.0+0.5)- 0.5),0.06);
ink=-$ln(tk,0.45,t)*step(62.0,v)*step(v,66.0+4.0*mj)*0.8;
burn=0.12;
}else if(v>30.0){
let lip=$near(min(abs(v - 57.0),abs(v - 32.0)),8.0);
z=vec3f(1.1*cross_,1.2*lip*max(run,cross_),max(cross_,run*0.6));
}else if(v>-2.0){
mat=1u;gain=vec2f(1.4,1.8);
z=vec3f(1.1,0.9,1.0)*(0.25+0.75*max(cross_,run*0.7));
}else{
z=vec3f(0.9,0.0,0.5)*cross_*smoothstep(-70.0,-10.0,v)*0.8;
gain=vec2f(0.8,0.8);
}
}
case 11u:{
let c=vec2u(p/64.0);let l=(fract(p/64.0)- 0.5)*64.0;
var k=0.0;
switch c.x+c.y*4u{
case 0u:{k=$ink_batt(l*vec2f(50.0,22.0)/60.0,t*0.6);}
case 1u:{k=$ink_lab(l*vec2f(50.0,25.0)/60.0,t*0.6);}
case 2u:{k=$ink_warn(l*vec2f(50.0,25.0)/60.0,t*0.6);}
case 3u:{k=$ink_card(l*vec2f(60.0,40.0)/60.0,t*0.8);}
case 4u:{k=$ink_card2(l*vec2f(60.0,40.0)/60.0,t*0.8);}
default:{}
}
return vec4f(0.5,0.5,0.5,0.5 - 0.5*k);
}
case 12u:{
mat=6u;gain=vec2f(1.0,1.3);
let d=abs(fract(p/64.0+0.5)- 0.5)*64.0;
let e=min(d.x,d.y);let al=select(p.x,p.y,d.x<d.y);
let st=(fract(al/4.0)- 0.5)*4.0;let kk=$fd(1.5,t);
let th=$ln(length(vec2f(max(abs(st)- 1.0,0.0),e)),0.45,t)*kk;
let pk=sin(al/16.0*6.2832+sin(al/64.0*6.2832)*2.0)*exp(-e/10.0)*$fd(16.0,t);
ex+=select(vec2f(pk,0.0),vec2f(0.0,pk),d.x<d.y)*0.5;
tone+=th*0.3 - 0.3*exp(-e/1.5)+pk*0.15+0.06;
}
default:{}
}
var o:$O;var m=0.0;
switch mat{case 0u:{o=$mill(q,t);m=-0.0074;}
case 1u:{o=$turn(q,t);m=0.0050;}
case 2u:{o=$knurl(q,t);m=0.0291;}
case 3u:{o=$grip(q,t);m=-0.0472;}
case 4u:{o=$paint(q,t);m=-0.0132;}
case 5u:{o=$foil(q,t);m=-0.0070;}
case 6u:{o=$weave(q,t);m=0.0433;}
case 7u:{o=$brush(q,t);m=0.0106;}default:{}}
var g=o.g*gain.x;var c=(o.c - m*$fd(2.0,t))*gain.y+tone+burn;
if(sw){g=g.yx;}
g+=ex;
var w=0.0;
if(max(z.x,max(z.y,z.z))>0.02){
var ab=vec2f(0.0);var ch=0.0;
if(z.x>0.02){ab=$abr(wq,t);}
if(z.y>0.02){ch=$chp(wq,t);}
let A=$grow(ab.x,z.x,t);let C=$grow(ch*1.05,z.y,t);
let bu=saturate(0.5+0.5*$vn(wq,vec2i(8,24),260u).x+0.25*$vn(wq,vec2i(16,128),261u).x*$fd(2.0,t));
let B=smoothstep(1.0 - z.z*0.8 - 0.15,1.0 - z.z*0.8+0.15,bu)*smoothstep(0.02,0.2,z.z);
w=max(max(A*(0.65+0.35*saturate(ab.x)),C),B*0.25);
g=g*(1.0 - 0.6*max(A,C))+vec2f(0.0,ab.y*A*0.25);
}
if(layer==8u){
w=mix(w*0.7,0.9,ink);
}else{w=mix(w,ink,abs(ink)*(1.0 - 0.5*w));}
c -=dot(g,vec2f(0.45,0.6))*0.8;
c*=1.0 - plate;g*=1.0 - plate;
return vec4f(clamp(g/1.5,vec2f(-1.0),vec2f(1.0))*0.5+0.5,clamp(c,-0.8,1.0)*0.5+0.5,clamp(w,-1.0,1.0)*0.5+0.5);
}
`).replace(/\$/g, 'x13texhard_'),
    });
    ST.mode = 'stream';
  } catch (e) {
    console.warn('texhard: ' + e);
  }
}
export const texhardOn = ST.mode === 'stream';
const APPLY = `
//                                                                      
fn $ap(s0: MkSurf, uv: vec2f, k: u32, f: f32, T: vec3f, B: vec3f, a: f32) -> MkSurf {
  var s = s0;
  let t = tx_layer(TX_texhard_surf, uv, k, vec2f(f, 0.0), vec2f(0.0, f)) * 2.0 - 1.0;
  let c = s.albedo; let d = 1.0 - mk_ss(0.12, 0.35, mk_lum(c));
  let w = saturate(t.w) * a; let n = saturate(-t.w);
  let b = mix(mix(c * 0.4, max(c * 1.8, vec3f(0.37)), d), vec3f(0.62), saturate((c.r - c.b) * 4.0));
  s.albedo = saturate(mix(mix(c * (1.0 + t.z) + t.z * 0.03 * d, b, w * 0.9), vec3f(0.03), n));
  s.metal *= 1.0 - max(w * d * 0.7, n);
  s.rough = clamp(s.rough - t.z * 0.25 + w * 0.08, 0.1, 1.0);
  s.n = normalize(s.n - (T * t.x + B * t.y));
  return s;
}
`;
export const texhardLib = (tag, src, apply = true) =>
  texhardOn
    ? ((apply ? APPLY : '') + src)
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\n\s*/g, '\n')
        .replace(/\$/g, 'x13texhard_' + tag)
        .replace(/ *([=+*\/<>(){},;:?&|\[\]]) */g, '$1')
        .replace(/: /g, ':')
    : '';
