export const REFL = `
const vec3 PT_C0=vec3(0.0,24.0,0.0),PT_C1=vec3(500.0,600.0,900.0);
vec4 ptTex(sampler2D A,vec2 px,float lod){return textureLod(A,px/vec2(textureSize(A,0)),lod);}
vec4 ptPar(sampler2D A,int i){return texelFetch(A,ivec2(656+i,900),0);}
vec2 ptOct(vec3 d){
d/=abs(d.x)+abs(d.y)+abs(d.z);
vec2 o=d.xz;
if(d.y<0.0)o=(1.0-abs(o.yx))*vec2(o.x>=0.0?1.0:-1.0,o.y>=0.0?1.0:-1.0);
return o*0.5+0.5;
}
vec4 ptMap(sampler2D A,int k,vec3 d,float lod){return k==0?ptTex(A,vec2(16.0,368.0)+ptOct(d)*384.0,clamp(lod+0.58,0.0,4.0)):ptTex(A,vec2(752.0,16.0)+ptOct(d)*256.0,clamp(lod,0.0,4.0));}
vec2 ptHpx(vec2 xz){return clamp((xz-vec2(-1100.0,-650.0))/2.5,vec2(0.5),vec2(719.5,339.5));}
vec2 ptFpx(vec2 xz){return clamp((xz-vec2(-320.0,-280.0))/1.25,vec2(0.5),vec2(511.5,383.5))+vec2(432.0,352.0);}
bool ptInF(vec2 xz){return xz.x>-318.0&&xz.x<318.0&&xz.y>-278.0&&xz.y<198.0;}
vec3 ptH(sampler2D A,vec2 xz,float foot){
if(ptInF(xz))return ptTex(A,ptFpx(xz),clamp(log2(max(foot/1.25,1.0)),0.0,4.0)).rgb;
return ptTex(A,ptHpx(xz),clamp(log2(max(foot/2.5,1.0)),0.0,4.0)).rgb;
}
float ptHgt(sampler2D A,vec2 xz){return texelFetch(A,ivec2(ptInF(xz)?ptFpx(xz):ptHpx(xz)),0).a;}
float ptHmax(sampler2D A,vec2 xz){
if(ptInF(xz))return texelFetch(A,ivec2(656,816)+clamp(ivec2((xz-vec2(-320.0,-280.0))/10.0),ivec2(0),ivec2(63,47)),0).a;
return texelFetch(A,ivec2(656,768)+clamp(ivec2((xz-vec2(-1100.0,-650.0))/20.0),ivec2(0),ivec2(89,42)),0).a;
}
bool ptOnBench(vec3 p){return p.x>-1100.0&&p.x<700.0&&p.z>-650.0&&p.z<200.0&&p.y>-20.0&&p.y<400.0;}
float ptShell(vec3 P,vec3 d){
vec3 lo=vec3(-1700.0,-950.0,-700.0),hi=vec3(1950.0,1880.0,2780.0);
vec3 q=clamp(P,lo+1.0,hi-1.0),dd=d+vec3(equal(d,vec3(0.0)))*1e-5;
vec3 t=max((hi-q)/dd,(lo-q)/dd);
return min(min(t.x,t.y),t.z);
}
//
float ptFar(vec3 P){return smoothstep(500.0,1100.0,length((P-PT_C0)*vec3(0.8,1.2,1.2)));}
//
vec3 ptSeen(sampler2D A,vec3 P,vec3 X,float lod){
float f=ptFar(P);vec3 c=vec3(0.0);
if(f<1.0)c+=ptMap(A,0,normalize(X-PT_C0),lod).rgb*(1.0-f);
if(f>0.0)c+=ptMap(A,1,normalize(X-PT_C1),lod).rgb*f;
return c;
}
//
float ptReach(sampler2D A,vec3 P,vec3 d){
float ts=ptShell(P,d);
bool nr=ptFar(P)<0.5;vec3 C=nr?PT_C0:PT_C1;int k=nr?0:1;
float t=ts;
for(int i=0;i<3;i++){
vec3 v=P+d*t-C;float l=max(length(v),1.0);
float m=ptMap(A,k,v/l,0.0).a;
t=clamp(t*(m/l)*0.5+t*0.5,150.0,ts);
}
return t;
}
//
vec3 ptCard(sampler2D A,int i,vec3 P,vec3 d,float w,float tmax){
vec4 c=ptPar(A,i);
if(c.w<=0.0)return vec3(0.0);
vec4 u=ptPar(A,i+1),v=ptPar(A,i+2),L=ptPar(A,i+3);
vec3 n=normalize(cross(u.xyz,v.xyz));
float dn=-dot(d,n);
if(dn<0.02)return vec3(0.0);
float t=-dot(c.xyz-P,n)/dn;
if(t<=0.0||t>tmax)return vec3(0.0);
vec3 q=P+d*t-c.xyz;
float lu=dot(u.xyz,u.xyz),lv=dot(v.xyz,v.xyz);
vec2 s=vec2(dot(q,u.xyz)/lu,dot(q,v.xyz)/lv);
vec2 e=max(t*w/sqrt(vec2(lu,lv)),vec2(0.02));
if(any(greaterThan(abs(s),1.0+e)))return vec3(0.0);
vec2 o=clamp((1.0-abs(s))/(2.0*e)+0.5,0.0,1.0)*min(1.0/e,vec2(1.0));
vec2 k=vec2(c.w,2.0),fu=abs(fract((s*0.5+0.5)*k)-0.5)*2.0,eu=e*k+0.05;
vec2 pane=mix(1.0-smoothstep(0.84-eu,0.84+eu,fu),vec2(0.84),smoothstep(0.4,1.2,eu));
float gy=clamp(s.y*0.5+0.5,0.0,1.0);
return L.rgb*(pow(dn,L.w)*pane.x*pane.y*o.x*o.y*(0.45+1.1*gy*gy));
}
vec3 ptOpen(sampler2D A,vec3 P,vec3 d,float t,float w){
return ptSeen(A,P,P+d*t,log2(max(w*100.0,0.6)))+ptCard(A,4,P,d,w,t+100.0)+ptCard(A,8,P,d,w,t+100.0);
}
//
vec3 ptHit(sampler2D A,vec3 X,float foot){
vec3 c=ptH(A,X.xz,foot);
vec4 p=ptPar(A,0),f=ptPar(A,1);
vec3 v=X-p.xyz;float z=dot(v,f.xyz);
if(z<10.0)return c;
vec2 uv=vec2(dot(v,ptPar(A,2).xyz)/p.w,dot(v,ptPar(A,3).xyz)/f.w)/z*0.5+0.5;
vec2 e=min(uv,1.0-uv);float in0=smoothstep(0.0,0.04,min(e.x,e.y));
if(in0<=0.0)return c;
vec2 px=vec2(0.0,768.0)+clamp(uv*vec2(640.0,360.0),vec2(0.5),vec2(639.5,359.5));
float zq=texelFetch(A,ivec2(px),0).a;
float tol=z*0.012+3.0;
float w=in0*(1.0-smoothstep(tol,tol*3.0,abs(zq-z)))*step(1.0,zq);
if(w<=0.0)return c;
float lod=clamp(log2(max(foot*180.0/(f.w*z),1.0)),0.0,4.0);
return mix(c,ptTex(A,px,lod).rgb,w);
}
//
float ptMarch(sampler2D A,vec3 o,vec3 d,float t0,int n,float grow){
float t=t0,prev=t0*0.5;
for(int i=0;i<64;i++){
if(i>=n)break;
vec3 q=o+d*t;
if(!ptOnBench(q)||(q.y>230.0&&d.y>0.0))break;
bool fn=ptInF(q.xz);
if(q.y>ptHmax(A,q.xz)+0.3){prev=t;t+=max(fn?4.0:8.0,t*grow);continue;}
float h=ptHgt(A,q.xz);
if(q.y<h&&h-q.y<30.0+t*0.25){
float a=prev,b=t;
for(int k=0;k<5;k++){float m=0.5*(a+b);vec3 w=o+d*m;if(w.y<ptHgt(A,w.xz))b=m;else a=m;}
return b;
}
prev=t;t+=(fn?0.9:1.8)+t*grow;
}
return -1.0;
}
vec3 ptStart(sampler2D A,vec3 P,vec3 N){
float s=ptInF(P.xz)?1.0:2.0;
vec3 o=P+N*(1.2*s)+vec3(0.0,0.4*s,0.0);
float h=ptHgt(A,o.xz);
if(o.y<h&&h-o.y<4.0*s)o.y=h+0.4*s;
return o;
}
`;
