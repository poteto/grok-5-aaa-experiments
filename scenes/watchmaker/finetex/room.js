const BINDING = 8,
  TW = 4096,
  TH = 2048,
  ROWS = 256;

const MX = 0.424,
  MY = 0.16;
const ROWSU = 7,
  SLOTS = 1000,
  PROBES = 12;

const GL = {};
if (typeof WebGL2RenderingContext === 'function') {
  const P = WebGL2RenderingContext.prototype;
  for (const k of [
    'getUniformBlockIndex',
    'uniformBlockBinding',
    'createBuffer',
    'bindBuffer',
    'bufferData',
    'bufferSubData',
    'bindBufferBase',
    'getBufferSubData',
  ])
    GL[k] = P[k];
}
const call = (gl, k, ...a) => (GL[k] || gl[k]).apply(gl, a);
const ctxs = new WeakMap();
function shared(gl) {
  let c = ctxs.get(gl);
  if (!c) {
    const ubo = call(gl, 'createBuffer');
    call(gl, 'bindBuffer', 0x8a11, ubo);
    call(gl, 'bufferData', 0x8a11, (ROWSU + SLOTS) * 16, 0x88e8);
    call(gl, 'bindBuffer', 0x8a11, null);
    call(gl, 'bindBufferBase', 0x8a11, BINDING, ubo);
    c = { ubo, cfg: new Float32Array(ROWSU * 4) };
    ctxs.set(gl, c);
  }
  return c;
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const VS =
  HEAD +
  'void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }';

const GEN =
  HEAD +
  `
out vec4 o;
uint hu(uvec2 q){ q=q*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15u; n*=2246822519u; n^=n>>13u; return n; }
float h2(vec2 c,float s){ return float(hu(uvec2(ivec2(floor(c))+ivec2(1<<20))+uvec2(uint(s)*7919u,uint(s)*104729u))&0xFFFFu)/65536.0; }
float h1(float c,float s){ return h2(vec2(c,17.0),s); }
float L=2400.0;
//
float vn(vec2 p,float n,float s){ vec2 i=floor(p),f=p-i; f=f*f*(3.0-2.0*f);
  float a=mod(i.x,n), b=mod(i.x+1.0,n);
  return mix(mix(h2(vec2(a,i.y),s),h2(vec2(b,i.y),s),f.x),mix(h2(vec2(a,i.y+1.0),s),h2(vec2(b,i.y+1.0),s),f.x),f.y); }
float nz(vec2 p,vec2 cell,float s){ return vn(p/cell,floor(L/cell.x+0.5),s); }
float n1(float x,float s){ return vn(vec2(x,3.0),4096.0,s); }
float fb(vec2 p,vec2 cell,float s){ return 0.58*nz(p,cell,s)+0.29*nz(p,cell*0.5,s+1.0)+0.13*nz(p,cell*0.25,s+2.0); }
float along(float x,float cell,float s){ return nz(vec2(x,5.0),vec2(cell,1.0),s); }
float wave(float x,float k,float ph){ return sin(6.2831853*(x/L*k+ph)); }

//
float dash(vec2 p,vec2 cell,float dens,float wid,float s){
  vec2 g=p/cell; float row=floor(g.y); g.x+=h1(row,s+3.0);
  vec2 i=floor(g), f=g-i; i.x=mod(i.x,floor(L/cell.x+0.5));
  float a=h2(i,s); if(a>dens) return 0.0;
  float b=h2(i,s+1.0), c=h2(i,s+2.0);
  float len=mix(0.25,0.48,b), cx=0.5+(c-0.5)*(1.0-2.0*len), cy=0.5+(fract(b*7.3)-0.5)*0.4;
  float dx=(f.x-cx)/len, dy=(f.y-cy)/wid;
  float e=dx*dx+dy*dy*(1.0+dx*dx*2.0);
  return 1.0-smoothstep(0.15,1.0,e);
}

//
//
vec3 growth(float x,float r,float ring,float s,float bold,float soft,float quiet){
  float t=r/ring;
  t+=(1.8+1.4*quiet)*n1(t*0.17,s)+(0.8+0.5*quiet)*n1(t*0.5,s+1.0);
  float ri=floor(t), fr=t-ri;
  float yr=h1(ri,s+2.0), yr2=h1(ri,s+3.0);
  float fib=nz(vec2(x,t*4.0),vec2(80.0,1.0),s+4.0);
  float fib2=nz(vec2(x,t*9.0),vec2(30.0,1.0),s+5.0);
  float f=fr+(fib-0.5)*0.08;
  //
  float e0=mix(0.45,0.72,yr2);
  float late=smoothstep(e0-soft,e0+0.1,f)*(0.5+0.5*smoothstep(e0,0.9,f))*(1.0-smoothstep(0.9,0.98,f));
  float run=nz(vec2(x,ri*1.31),vec2(400.0,1.0),s+6.0);
  //
  float amp=mix(0.2-0.1*quiet,1.4,smoothstep(0.25+0.3*quiet,1.0,yr))*mix(0.45-0.2*quiet,1.2,run)*bold;
  //
  float g1=n1(t/2.3,s+7.0)-0.5, g2=n1(t/4.5+11.0,s+8.0)-0.5;
  float gw=0.25+0.15*quiet;
  float grp=smoothstep(-gw,gw,g1)-0.5;
  float band=smoothstep(0.1-0.1*quiet,0.25+0.15*quiet,g2)-0.2;
  //
  grp*=mix(1.0,0.4+1.2*nz(vec2(x,t/5.0),vec2(480.0,1.0),s+11.0),quiet);
  float sf=fract(t*3.0+(fib-0.5)*0.35);
  float sub=smoothstep(0.6,0.92,sf)*(1.0-smoothstep(0.93,1.0,sf));
  float early=1.0-smoothstep(0.05,0.55,fr);
  float pore=dash(vec2(x,t*ring),vec2(12.0,1.6),0.2+0.6*early,0.42,s+9.0);
  float tone=(late-0.27)*amp*1.05+grp*(0.7-0.1*quiet)+band*0.5+(sub-0.18)*0.14*(1.0-0.6*quiet)+(fib-0.5)*(0.28+0.15*quiet)+(fib2-0.5)*0.14+pore*0.14;
  float open=clamp(0.10+0.16*early+pore*0.4-late*0.1+(fib-0.5)*0.12,0.0,1.0);
  return vec3(tone,open,late*0.5*min(amp,1.0)+grp*(0.3-0.15*quiet)-pore*0.35+(fib-0.5)*0.2+(sub-0.18)*0.08);
}
//
float streaks(float x,float r,float s,float amt){
  float a=nz(vec2(x,r/14.0),vec2(600.0,1.0),s);
  float b=nz(vec2(x,r/4.0),vec2(240.0,1.0),s+1.0);
  return smoothstep(0.66-amt*0.1,0.8-amt*0.1,a*0.78+b*0.22);
}
//
float climb(float x,float total,float s){ return x/L*total+10.0*(along(x,600.0,s)-0.5); }
float arch(float z,float d){ return sqrt(z*z+d*d)-d; }

vec3 timber(int k,float x,float v){
  float s=float(k)*37.0+11.0;
  vec2 q=vec2(x,v+float(k)*400.0);
  float sway=(along(x,1200.0,s)-0.5)*30.0+(along(x,400.0,s+1.0)-0.5)*7.0;
  float warp=(fb(q,vec2(480.0,80.0),s+2.0)-0.5)*9.0+(nz(q,vec2(120.0,20.0),s+5.0)-0.5)*1.2;
  float calm=smoothstep(0.3,0.7,nz(vec2(x,v/90.0),vec2(480.0,1.0),s+6.0));
  //
  float r, ring, bold, soft; vec2 st;
  vec2 kd=vec2(x-1500.0,v-30.0);
  float kr=length(kd*vec2(0.45,1.0)), push=k==4?exp(-kr*kr/2600.0):0.0;
  if(k==0){
    //
    r=100.0+arch((v-5.0+sway*0.5)*1.4,40.0)+warp*0.6+climb(x,190.0,s+10.0);
    ring=9.0; bold=mix(0.65,1.1,calm); soft=0.18; st=vec2(0.3,0.4);
  } else if(k==1){
    //
    r=100.0+arch((v+60.0+sway)*1.2,60.0)+warp+climb(x,150.0,s+10.0);
    ring=9.5; bold=mix(0.55,1.05,calm); soft=0.22; st=vec2(0.5,0.45);
  } else if(k==2){
    //
    r=v+400.0+sway*0.7+warp*0.6+10.0*wave(x,1.0,0.6);
    ring=14.0; bold=mix(0.4,0.9,calm); soft=0.35; st=vec2(0.3,0.3);
  } else if(k==3){
    //
    r=v+500.0+sway*0.5+warp*0.5;
    ring=6.0; bold=0.6; soft=0.3; st=vec2(0.0);
  } else if(k==4){
    //
    float wav=(fb(q,vec2(600.0,100.0),s+10.0)-0.5)*20.0;
    r=100.0+arch((v+25.0-sign(kd.y+0.01)*push*22.0+sway)*1.2,70.0)+wav+warp+climb(x,160.0,s+11.0);
    ring=11.0; bold=mix(0.5,1.0,calm); soft=0.3; st=vec2(0.7,0.45);
  } else {
    //
    r=v+600.0+sway*0.4+warp*0.4+8.0*wave(x,1.0,0.2);
    ring=9.0; bold=mix(0.45,0.85,calm); soft=0.35; st=vec2(0.3,0.25);
  }
  vec3 g=growth(x,r,ring,s+12.0,bold,soft,k<2?0.0:0.65);
  g.x+=streaks(x,r,s+24.0,st.x)*st.y;
  if(k==3){
    //
    float rib=smoothstep(-0.35,0.35,n1(r/34.0,s+25.0)-0.5)-0.5;
    float ribRun=smoothstep(0.3,0.7,nz(vec2(x,r/40.0),vec2(400.0,1.0),s+26.0));
    float ray=dash(vec2(x,v),vec2(40.0,8.0),0.4*smoothstep(0.4,0.7,nz(q,vec2(300.0,60.0),s+27.0)),0.32,s+28.0);
    g.x=g.x*0.85+rib*0.4*ribRun-ray*0.25;
    g.z+=rib*0.1;
  } else if(k==4){
    float kn=1.0-smoothstep(7.0,10.0,length(kd*vec2(0.6,1.0))+warp*0.4);
    g.x=mix(g.x,1.0+0.3*sin(kr*0.9),kn)+push*0.2;
    g.z-=kn*0.4;
  }
  g.x+=(nz(q,vec2(600.0,50.0),s+7.0)-0.5)*(k<2?0.3:0.45);
  return g;
}

//
vec3 paint(float x,float v){
  vec2 q=vec2(x,v);
  float wob=(nz(q,vec2(480.0,60.0),201.0)-0.5)*4.0;
  float y=v+100.0+wob;
  //
  float bw=40.0;
  float bi=floor(y/bw), bf=y/bw-bi;
  float sx=x/150.0+h1(bi,202.0)*5.0;
  float si=mod(floor(sx),16.0), sf=fract(sx), sj=mod(si+1.0,16.0);
  float bristle=nz(vec2(x,y/8.0),vec2(240.0,1.0),204.0);
  float bristle2=nz(vec2(x,y/14.0),vec2(400.0,1.0),205.0);
  float bristle3=nz(vec2(x,y/2.5),vec2(80.0,1.0),206.0);
  //
  float lap=smoothstep(0.78,0.97,sf+(bristle-0.5)*0.2);
  float l0=(0.15+0.35*h2(vec2(floor(si/2.0),bi),203.0))*(mod(si+bi,2.0)*2.0-1.0);
  float l1=(0.15+0.35*h2(vec2(floor(sj/2.0),bi),203.0))*(mod(sj+bi,2.0)*2.0-1.0);
  float ld=mix(l0,l1,lap);
  float on=mix(step(0.35,h2(vec2(si,bi),207.0)),step(0.35,h2(vec2(sj,bi),207.0)),lap);
  float dry=on*(0.5+0.5*smoothstep(0.1,0.85,sf));
  float marks=smoothstep(0.38,0.62,bristle*0.5+bristle2*0.5)-0.5;
  marks=marks*(0.15+0.85*dry)+(bristle3-0.5)*0.25*(0.3+dry);
  //
  float e=(bf<0.5?bf:bf-1.0)*bw;
  float lipRun=0.35+0.65*smoothstep(0.3,0.6,along(x+bi*170.0,240.0,209.0));
  float lip=exp(-e*e/10.0)*lipRun;
  float lipS=(e/4.0)*exp(-e*e/24.0)*lipRun;
  //
  float sway=(along(x,800.0,210.0)-0.5)*20.0;
  float r=v+300.0+sway+18.0*wave(x,1.0,0.3)+(fb(q,vec2(600.0,80.0),211.0)-0.5)*10.0;
  float t=r/18.0+1.6*n1(r/60.0,214.0);
  float fr=fract(t), yr=mix(0.4,1.0,h1(floor(t),215.0));
  float show=smoothstep(0.45,0.62,nz(q,vec2(400.0,60.0),216.0));
  float raised=smoothstep(0.5,0.75,fr)*(1.0-smoothstep(0.82,0.95,fr))*yr*show;
  float gs=sin(6.2831853*fr)*smoothstep(0.3,0.6,fr)*yr*show;
  float h=ld*0.3+sin(bf*3.14159)*0.3+lip*0.6+marks*0.5+raised*0.9;
  float tone=ld*0.6+marks*0.9*(1.0-0.5*show)+lipS*1.0+gs*0.6;
  //
  vec2 gc=vec2(150.0,100.0);
  vec2 gp=vec2(x,v+100.0)/gc; vec2 gi=floor(gp), gw=vec2(mod(gi.x,16.0),gi.y);
  vec2 o=(gi+vec2(0.3+0.4*h2(gw,221.0),0.25+0.5*h2(gw,222.0)))*gc;
  vec2 d=(vec2(x,v+100.0)-o)/vec2(mix(28.0,42.0,h2(gw,223.0)),mix(12.0,20.0,h2(gw,224.0)));
  float grp=h2(gw,220.0)<0.5?exp(-dot(d,d)):0.0;
  float fl1=nz(vec2(x,v+wob),vec2(24.0,8.0),225.0);
  float fl2=nz(q,vec2(10.0,4.0),226.0);
  float fl3=nz(q,vec2(5.0,2.5),227.0);
  float flake=fl1*0.55+fl2*0.3+fl3*0.15;
  float chip=grp*0.45+smoothstep(0.3,0.75,flake)*0.55;
  return vec3(tone,chip,h);
}

//
vec3 fine(float x,float v){
  vec2 q=vec2(x,v);
  vec2 p=vec2(x,v+(nz(q,vec2(150.0,25.0),301.0)-0.5)*2.0);
  float clump=nz(q,vec2(75.0,5.0),302.0);
  float pore=max(dash(p,vec2(12.0,1.0),0.1+0.6*clump,0.3,303.0),0.7*dash(p+vec2(1.3,0.4),vec2(8.0,0.8),0.05+0.4*clump,0.28,307.0));
  float f1=nz(p,vec2(60.0,1.0),311.0)-0.5;
  float f2=nz(p,vec2(25.0,0.5),312.0)-0.5;
  float f3=nz(p,vec2(120.0,3.0),313.0)-0.5;
  //
  float ray=dash(vec2(p.x,p.y),vec2(6.0,2.5),0.08,0.3,315.0);
  float tone=pore*0.5+f1*0.7+f2*0.5+f3*0.6-ray*0.2;
  return vec3(tone,pore,-pore*0.6+f1*0.25+f3*0.25);
}

void main(){
  int row=int(gl_FragCoord.y), k=row/${ROWS};
  float u=gl_FragCoord.x/${TW}.0, w=(float(row-k*${ROWS})+0.5)/${ROWS}.0-0.5;
  vec3 g;
  if(k<6) g=timber(k,u*L,w*200.0);
  else if(k==6) g=paint(u*L,w*200.0);
  else { L=600.0; g=fine(u*L,w*50.0); }
  o=vec4(g,g.x*g.x);
}`;

const MEAN =
  HEAD +
  `
uniform sampler2D uSrc; out vec4 o;
void main(){
  int k=int(gl_FragCoord.x); vec4 a=vec4(0.0);
  for(int i=0;i<16;i++) a+=texelFetch(uSrc,ivec2(i,k),8);
  a/=16.0;
  o=vec4(a.x,sqrt(max(a.w-a.x*a.x,1e-4)),a.y,a.z);
}`;

const RES =
  HEAD +
  `
uniform sampler2D uSrc; uniform sampler2D uMean;
out vec4 o;
vec4 at(ivec2 i,int k){ i.x=(i.x+${TW})%${TW}; i.y=clamp(i.y,k*${ROWS},k*${ROWS}+${ROWS - 1}); return texelFetch(uSrc,i,0); }
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy); int k=i.y/${ROWS};
  vec4 c=at(i,k), m=texelFetch(uMean,ivec2(k,0),0);
  int st=k<7?2:1;
  float dx=at(i+ivec2(st,0),k).z-at(i-ivec2(st,0),k).z, dy=at(i+ivec2(0,st),k).z-at(i-ivec2(0,st),k).z;
  float spread=k==0?0.14:k==1?0.135:k==2?0.13:k==3?0.12:k==4?0.13:k==5?0.115:k==6?0.16:0.16;
  //
  vec2 uvq=gl_FragCoord.xy/vec2(${TW}.0,${TH}.0);
  float lo=0.0;
  for(int j=-2;j<=2;j++) for(int l=-1;l<=1;l++){
    float yy=k==6?clamp(uvq.y+float(l)*0.006,(float(k)+0.07)/8.0,(float(k)+0.93)/8.0):clamp(uvq.y+float(l)*0.035,(float(k)+0.2)/8.0,(float(k)+0.8)/8.0);
    lo+=textureLod(uSrc,vec2(uvq.x+float(j)*(k==6?0.02:0.04),yy),k==6?4.0:6.0).x;
  }
  lo/=15.0;
  float t=(c.x-mix(m.x,lo,k==7?0.5:(k==6?1.0:0.95)))/m.y*spread*1.25;
  t=t/(1.0+abs(t)*0.6)*1.12;
  float y=k<6?clamp(c.y-m.z+${MY},0.0,1.0):c.y;
  o=vec4(clamp(${MX}+t,0.0,1.0),y,clamp(vec2(-dx,-dy)*0.5+0.5,0.0,1.0));
}`;

const seedKey = (s, f) => (((Math.floor(s * 1024 + 0.5) & 0x1ffff) * 8 + f) & 0xfffff) | 0x100000;
const slotOf = (k) => (Math.imul(k, 0x9e3779b1 | 0) >>> 12) % SLOTS;

const facing = (x, y, z) => {
  const a = Math.abs(x),
    b = Math.abs(y),
    c = Math.abs(z);
  return b >= a && b >= c ? (y > 0 ? 0 : 1) : a >= c ? (x > 0 ? 2 : 3) : z > 0 ? 4 : 5;
};

function stream(gl, m, k) {
  const q = Object.getOwnPropertyDescriptor(m.data, k);
  if (!q) return null;
  if (!q.get) return q.value || null;
  let buf = null,
    a = null,
    at = 0;
  if (k === 'indices') {
    if (m.vlodBuf && m.drawRange) {
      buf = m.vlodBuf;
      at = m.drawRange[0];
      a = new Uint32Array(m.drawRange[1]);
    } else if (m.indexBuffer && !m.drawRange && m.indexCount > 0) {
      buf = m.indexBuffer;
      if (m.indexType === 0x1405) a = new Uint32Array(m.indexCount);
      else if (m.indexType === 0x1403) a = new Uint16Array(m.indexCount);
    }
  } else {
    const b = m.buffers && m.buffers[k];
    if (b && b.buf && b.type === 'f' && m.vertexCount > 0) {
      buf = b.buf;
      a = new Float32Array(m.vertexCount * b.size);
    }
  }
  if (!buf || !a) return null;
  call(gl, 'bindBuffer', 0x8f36, buf);
  call(gl, 'getBufferSubData', 0x8f36, at * a.BYTES_PER_ELEMENT, a);
  call(gl, 'bindBuffer', 0x8f36, null);
  return a;
}

function faceTable(meshes, gl) {
  const found = [];
  let left = 4e6;
  for (const m of meshes) {
    const d = m && m.data;
    if (!d || !Object.getOwnPropertyDescriptor(d, 'uvs2') || !Object.getOwnPropertyDescriptor(d, 'uvs')) continue;
    const size = m.vertexCount || 0;
    if (size > left) continue;
    left -= size;
    const V = stream(gl, m, 'uvs2');
    if (!(V instanceof Float32Array)) continue;
    let any = false;
    for (let i = 0; i < V.length; i += 2)
      if (V[i] === 40 || V[i] === 41 || V[i] === 43) {
        any = true;
        break;
      }
    if (!any) continue;
    const U = stream(gl, m, 'uvs'),
      P = stream(gl, m, 'positions'),
      I = stream(gl, m, 'indices'),
      nv = V.length >> 1;
    if (!(U instanceof Float32Array) || !P || !I || U.length !== V.length || P.length !== nv * 3) continue;
    const par = new Int32Array(nv).fill(-1);
    const root = (i) => {
      while (par[i] !== i) {
        par[i] = par[par[i]];
        i = par[i];
      }
      return i;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        id = V[a * 2];
      if (id !== 40 && id !== 41 && id !== 43) continue;
      const b = I[t + 1],
        c = I[t + 2];
      if (b >= nv || c >= nv) continue;
      if (par[a] < 0) par[a] = a;
      if (par[b] < 0) par[b] = b;
      if (par[c] < 0) par[c] = c;
      const ra = root(a);
      par[root(b)] = ra;
      par[root(c)] = ra;
    }
    const at = new Int32Array(nv).fill(-1),
      F = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t];
      if (!(par[a] >= 0) || par[I[t + 1]] < 0 || par[I[t + 2]] < 0) continue;
      const b = I[t + 1],
        c = I[t + 2],
        q = root(a);
      let e = F[at[q]];
      if (!e) {
        at[q] = F.length;
        F.push(
          (e = {
            id: V[a * 2],
            seed: V[a * 2 + 1],
            u0: 1e9,
            u1: -1e9,
            v0: 1e9,
            v1: -1e9,
            area: 0,
            best: 0,
            n: [0, 0, 0],
            s: [0, 0, 0],
            du: [0, 0, 0],
            dv: [0, 0, 0],
            y: 0,
            x: 0,
            z: 0,
          }),
        );
      }
      for (let j = 0; j < 3; j++) {
        const i = I[t + j] * 2,
          u = U[i],
          v = U[i + 1];
        if (u < e.u0) e.u0 = u;
        if (u > e.u1) e.u1 = u;
        if (v < e.v0) e.v0 = v;
        if (v > e.v1) e.v1 = v;
      }
      const A = a * 3,
        B = b * 3,
        C = c * 3;
      const x1 = P[B] - P[A],
        y1 = P[B + 1] - P[A + 1],
        z1 = P[B + 2] - P[A + 2],
        x2 = P[C] - P[A],
        y2 = P[C + 1] - P[A + 1],
        z2 = P[C + 2] - P[A + 2];
      const nx = y1 * z2 - z1 * y2,
        ny = z1 * x2 - x1 * z2,
        nz = x1 * y2 - y1 * x2,
        ar = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (ar < 1e-6) continue;
      e.area += ar;
      e.s[0] += nx;
      e.s[1] += ny;
      e.s[2] += nz;
      e.y += ar * P[A + 1];
      e.x += ar * P[A];
      e.z += ar * P[A + 2];
      if (ar > e.best) {
        const s1 = U[b * 2] - U[a * 2],
          t1 = U[b * 2 + 1] - U[a * 2 + 1],
          s2 = U[c * 2] - U[a * 2],
          t2 = U[c * 2 + 1] - U[a * 2 + 1],
          det = s1 * t2 - s2 * t1;
        if (Math.abs(det) > 1e-6) {
          e.best = ar;
          e.n = [nx / ar, ny / ar, nz / ar];
          e.a = A;
          e.du = [(x1 * t2 - x2 * t1) / det, (y1 * t2 - y2 * t1) / det, (z1 * t2 - z2 * t1) / det];
          e.dv = [(x2 * s1 - x1 * s2) / det, (y2 * s1 - y1 * s2) / det, (z2 * s1 - z1 * s2) / det];
        }
      }
    }
    for (const e of F) {
      const L = e.u1 - e.u0,
        W = e.v1 - e.v0;
      if (e.id !== 43 && e.best > 0 && Math.abs(e.n[1]) < 0.1 && L > 60 && W > 60 && L < 2000 && W < 2000) {
        const lu = Math.hypot(...e.du),
          lv = Math.hypot(...e.dv),
          i1 = (L * (1 - lu)) / 2,
          i2 = (W * (1 - lv)) / 2;
        if (
          i1 > 10 &&
          i1 < 70 &&
          Math.abs(i1 - i2) < 1.5 &&
          e.du[1] / lu > 0.99 &&
          Math.abs((e.area * 0.5) / (L * lu * W * lv) - 1) < 0.03
        ) {
          const hl = Math.hypot(e.dv[0], e.dv[2]),
            hx = e.dv[0] / hl,
            hz = e.dv[2] / hl,
            A = e.a,
            vi = (A / 3) * 2;
          e.car = {
            ang: Math.atan2(hz, hx),
            h0: P[A] * hx + P[A + 2] * hz - (U[vi + 1] - e.v0 - W / 2) * lv - W / 2,
            y0: P[A + 1] - (U[vi] - e.u0 - L / 2) * lu - L / 2,
            d: P[A] * -hz + P[A + 2] * hx,
          };
          e.area = L * W * 4;
          found.push(e);
          continue;
        }
      }
      if (L < 60 || W < 28 || L > 4000 || W > 2000 || e.best <= 0) continue;
      if (e.u0 < -4000 || e.v0 < -4000 || e.u0 > 12000 || e.v0 > 12000) continue;
      const flat = Math.hypot(e.s[0], e.s[1], e.s[2]) / e.area;
      if (flat < 0.8 || e.area * 0.5 < L * W * 0.45) continue;
      if (e.n[1] < -0.7) continue;
      const x = e.x / e.area,
        z = e.z / e.area;
      if (
        (e.n[0] < -0.7 && x < -1450) ||
        (e.n[0] > 0.7 && x > 1500) ||
        (e.n[2] > 0.7 && z > 2300) ||
        (e.n[2] < -0.7 && z < -600)
      )
        continue;
      found.push(e);
    }
  }
  for (const e of found) e.rank = e.area * (e.id === 41 ? 3 : 1) * (e.n[1] > 0.7 ? 1.5 : 1);
  found.sort((a, b) => b.rank - a.rank);
  const T = new Uint32Array(SLOTS * 4);
  let n = 0;
  for (const e of found) {
    if (n >= SLOTS * 0.85) break;
    const k = seedKey(e.seed, facing(e.n[0], e.n[1], e.n[2])),
      L = e.u1 - e.u0,
      W = e.v1 - e.v0;
    if (e.car) {
      const q = (v) => Math.round((v + 8192) * 4) & 0xffff,
        C = e.car;
      let s = slotOf(k),
        put = -1;
      for (let i = 0; i < PROBES; i++, s = (s + 1) % SLOTS)
        if (!T[s * 4]) {
          put = s;
          break;
        }
      if (put < 0) continue;
      const across = e.id === 40 && (W > L * 1.15 || (W > L * 0.8 && L < 260 && W > 110));
      T[put * 4] = (k | ((across ? 3 : 8) << 21) | (((Math.imul(k, 40503) >>> 7) & 0x1f) << 26) | 0x80000000) >>> 0;
      T[put * 4 + 1] = (q(C.h0) | (q(C.y0) << 16)) >>> 0;
      T[put * 4 + 2] = ((Math.round(W * 4) & 0xffff) | ((Math.round(L * 4) & 0xffff) << 16)) >>> 0;
      T[put * 4 + 3] = ((Math.round((C.ang / (2 * Math.PI) + 1) * 65536) & 0xffff) | (q(C.d) << 16)) >>> 0;
      n++;
      continue;
    }
    const lu = Math.hypot(...e.du) || 1,
      lv = Math.hypot(...e.dv) || 1;
    let flags = 0;
    const upright = Math.abs(e.du[1]) / lu > 0.9 && Math.abs(e.n[1]) < 0.3;
    if ((e.id !== 43 && W > L * 1.15) || (upright && W > L * 0.8 && L < 260 && W > 110 && e.id === 40)) flags |= 1;
    const up = flags & 1 ? e.du[1] / lu : e.dv[1] / lv;
    if (Math.abs(e.n[1]) < 0.5) {
      if (up > 0.7) flags |= 2;
      else if (up < -0.7) flags |= 4;
    }
    const along = flags & 1 ? e.dv[1] / lv : e.du[1] / lu;
    if (Math.abs(e.n[1]) < 0.5) {
      if (along > 0.7) flags |= 8;
      else if (along < -0.7) flags |= 16;
    }
    const o = ((Math.round((e.u0 + 4096) * 4) & 0xffff) | ((Math.round((e.v0 + 4096) * 4) & 0xffff) << 16)) >>> 0;
    let s = slotOf(k),
      put = -1;
    for (let i = 0; i < PROBES; i++, s = (s + 1) % SLOTS) {
      if (!T[s * 4]) {
        put = s;
        break;
      }
      if ((T[s * 4] & 0x1fffff) === k && T[s * 4 + 1] === o) {
        put = -2;
        break;
      }
    }
    if (put < 0) continue;
    T[put * 4] = (k | (flags << 21) | (((Math.imul(k, 40503) >>> 7) & 0x1f) << 26)) >>> 0;
    T[put * 4 + 1] = o;
    T[put * 4 + 2] = ((Math.round(L * 4) & 0xffff) | ((Math.round(W * 4) & 0xffff) << 16)) >>> 0;
    T[put * 4 + 3] = 0;
    n++;
  }
  return { T, n };
}
const DECL = `
layout(std140) uniform FtBlockR{ vec4 ftR; vec4 ftR2; vec4 ftR3; vec4 ftR4; vec4 ftJ5; vec4 ftJ6; vec4 ftJ7; uvec4 ftRT[${SLOTS}]; };
//
//
//
float ftROut=1.0;
vec4 ftRG=vec4(0.0); //
vec2 ftRdx=vec2(0.0), ftRdy=vec2(0.0); vec3 ftRpx=vec3(0.0), ftRpy=vec3(0.0);
float ftRmm=1.0;
//
vec4 ftRT0=vec4(0.0); vec2 ftRN=vec2(0.0), ftRM=vec2(0.0), ftRJ=vec2(1e3,0.0);
float ftRD=0.0, ftRB=0.5, ftRS=0.0, ftRW=0.0, ftRE=1e3, ftRKind=0.0;
vec4 ftRFace=vec4(0.0); int ftRFl=-1;

float ftRH(float p){ p=fract(p*0.1031); p*=p+33.33; p*=p+p; return fract(p); }
const vec2 ftRK2=vec2(1.0/2400.0,1.0/1600.0);
vec4 ftRTap(float k,vec2 p,vec2 dx,vec2 dy){
  float pad=clamp(max(abs(dx.y),abs(dy.y))*1.5,1.0,24.0);
  return textureGrad(tFsWood,vec2(p.x,k*200.0+clamp(p.y,pad,200.0-pad))*ftRK2,dx*ftRK2,dy*ftRK2);
}
//
float ftRLine(float d,float w,float px){
  float e=max(w,px*0.75);
  return (1.0-smoothstep(e-px*0.5,e+px*0.5,abs(d)))*min(1.0,w/e*1.6);
}
vec2 ftRU(uint v){ return vec2(float(v&0xFFFFu),float(v>>16))*0.25; }

//
float ftRFind(float seed,vec2 uv,vec3 N,vec3 wp){
  if(ftJ6.x<0.5) return 0.0;
  vec3 a=abs(N);
  uint f=a.y>=a.x&&a.y>=a.z?(N.y>0.0?0u:1u):(a.x>=a.z?(N.x>0.0?2u:3u):(N.z>0.0?4u:5u));
  uint k=(((uint(floor(seed*1024.0+0.5))&0x1FFFFu)*8u+f)&0xFFFFFu)|0x100000u;
  uint s=((k*0x9E3779B1u)>>12)%${SLOTS}u;
  for(int i=0;i<${PROBES};i++){
    uvec4 e=ftRT[s];
    if(e.x==0u) break;
    if((e.x&0x1FFFFFu)==k){
      vec2 z=ftRU(e.z), l=uv-(ftRU(e.y)-4096.0);
      bool car=(e.x>>31)==1u, ok=true;
      vec3 A=vec3(1.0,0.0,0.0);
      if(car){
        //
        float an=float(e.w&0xFFFFu)*(6.2831853/65536.0);
        A=vec3(cos(an),0.0,sin(an));
        l=vec2(dot(wp,A),wp.y)-(ftRU(e.y)-8192.0);
        ok=abs(dot(wp,vec3(-A.z,0.0,A.x))-(float(e.w>>16)*0.25-8192.0))<24.0;
      }
      if(ok&&min(l.x,l.y)>-2.0&&l.x<z.x+2.0&&l.y<z.y+2.0){
        ftRFl=int((e.x>>21)&31u);
        bool sw=(ftRFl&1)!=0;
        if(car){ ftRdx=vec2(dot(ftRpx,A),ftRpx.y); ftRdy=vec2(dot(ftRpy,A),ftRpy.y); sw=!sw; }
        ftRFace=sw?vec4(l.yx,z.yx):vec4(l,z);
        if(sw){ ftRdx=ftRdx.yx; ftRdy=ftRdy.yx; }
        return float((e.x>>26)&31u)*0.37;
      }
    }
    s=(s+1u)%${SLOTS}u;
  }
  return 0.0;
}
void ftRAx(vec3 A,vec3 B){ ftRdx=vec2(dot(ftRpx,A),dot(ftRpx,B)); ftRdy=vec2(dot(ftRpy,A),dot(ftRpy,B)); }

//
//
vec4 ftRWin(vec3 wp,out float key){
  key=0.0;
  float y=wp.y;
  bool fr=wp.z<-640.0&&wp.x>-1700.0&&wp.x<335.0;
  bool sd=!fr&&wp.x<-1650.0&&wp.z<905.0&&wp.z>-640.0;
  if((fr||sd)&&y>50.0&&y<1580.0){
    vec3 Ax=fr?vec3(1.0,0.0,0.0):vec3(0.0,0.0,1.0), Dp=fr?vec3(0.0,0.0,1.0):vec3(1.0,0.0,0.0);
    float a=fr?wp.x:wp.z, dp=fr?wp.z+710.0:wp.x+1710.0, a0=fr?-1640.0:-620.0, a1=fr?240.0:900.0;
    float b0=fr?-1460.0:-320.0;
    float bi=clamp(floor((a-b0)/310.0+0.5),0.0,fr?5.0:3.0);
    float db=a-(b0+bi*310.0)-(!fr&&bi==2.0?-10.0:0.0), heavy=mod(bi,2.0);
    float ri=clamp(floor((y-330.0)/270.0+0.5),0.0,3.0);
    float dr=y-(ri>2.5?1200.0:330.0+ri*270.0);
    float hb=heavy>0.5?13.0:9.0, hr=ri>2.5?14.0:9.0, mb=hb+5.0, mr=hr+5.0;
    float e0=a-a0, e1=a1-a, j=1e3, across, hw;
    bool lev;
    if(min(e0,e1)<40.0||y>1500.0){
      //
      lev=y>1500.0; float em=min(e0,e1); hw=lev||em<0.0?40.0:16.0;
      across=lev?y-1537.0:(em<0.0?em+45.0:em-16.0);
      key=lev?50.0:(e0<e1?51.0:52.0);
    } else if(y<104.0||y>1460.0||(ri>2.5&&abs(dr)<mr+3.0)){
      lev=true; across=y<96.0?y-78.0:(y>1468.0?y-1484.0:dr); hw=16.0; key=y<96.0?40.0:(y>1468.0?41.0:42.0);
      j=min(e0,e1)-32.0;
    } else {
      //
      lev=abs(db)>mb&&(ri<2.5&&abs(dr)<mr||abs(dr)-hr<abs(db)-hb);
      across=lev?dr:db; hw=lev?hr:hb;
      key=lev?20.0+ri+floor((a-b0)/310.0)*3.0:bi;
      j=lev?min(abs(db)-hb,min(e0,e1)-32.0)-1.0:min(min(y-96.0,1468.0-y),abs(y-1200.0)-14.0);
    }
    key+=fr?0.0:70.0;
    float hy=(y-470.0)/150.0;
    float hand=heavy*exp(-hy*hy)*exp(-db*db/900.0);
    float cross_=exp(-(db*db+dr*dr)/2500.0)*0.7*(1.0-smoothstep(700.0,1300.0,y))*step(0.45,ftRH(bi*7.0+ri*3.0+b0));
    ftRJ=vec2(abs(j),max(max(hand,0.8*(1.0-smoothstep(80.0,200.0,y))),cross_));
    ftRE=abs(abs(across)-hw);
    //
    vec3 B=(lev?vec3(0.0,1.0,0.0):Ax)+Dp*0.6;
    ftRAx(lev?Ax:vec3(0.0,1.0,0.0),B);
    return vec4(lev?a-a0:y-60.0,across+dp*0.6+60.0,1900.0,120.0);
  }
  key=-1.0;
  if(wp.x<-1470.0&&wp.x>-1505.0&&y<-15.0&&y>-790.0&&wp.z>-680.0&&wp.z<1040.0){
    float a=1030.0-wp.z;
    if(y<-695.0||y>-100.0) ftRJ.x=min(abs(a-80.0),abs(a-1620.0));
    else if(mod(a-80.0,405.0)>325.0) ftRJ.x=min(abs(y+695.0),abs(y+100.0));
  } else if(wp.x<-1440.0&&wp.x>-1505.0&&y>-30.0&&y<40.0&&wp.z<1040.0) ftRJ.y=0.6;
  else if(wp.x>-1700.0&&wp.x<-1490.0&&wp.z>885.0&&wp.z<990.0&&y>60.0&&y<1510.0){
    float a=dot(wp.xz-vec2(-1700.0,900.0),vec2(0.9285,0.3714));
    if((y<122.0||y>1460.0||abs(y-584.8)<16.0||abs(y-1071.0)<16.0)&&a>40.0&&a<180.0) ftRJ.x=min(abs(a-50.0),abs(a-170.0));
    ftRJ.y=0.5*(1.0-smoothstep(100.0,600.0,y));
  }
  return vec4(0.0);
}

const vec3 ftRCX=vec3(-0.1736,0.0,-0.9848), ftRCZ=vec3(0.9848,0.0,-0.1736);

//
void ftRPre(vec3 wp,vec3 N,vec2 uv,vec2 uv2){
  ftRdx=dFdx(uv); ftRdy=dFdy(uv); ftRpx=dFdx(wp); ftRpy=dFdy(wp);
  ftRmm=max(max(length(ftRpx),length(ftRpy)),0.02);
  int id=int(uv2.x+0.5);
  if(ftR.x<0.5||!(id==40||id==41||id==43||id==50||id==1||id==11||id==23)) return;
  float seed=uv2.y, key=seed*1.618+3.0, hgt=wp.y+950.0;
  vec4 W=vTangentW;
  bool front=id==50||id==23, stock=id<40, fl=id==43;
  bool pnt=id==41||(id==50&&W.w<0.0);
  ftRKind=pnt?2.0:1.0;
  //
  vec4 F=vec4(uv,0.0,0.0);
  float most=230.0, force=-1.0, gain=1.0, rub=0.0, tone=1.0, sc=1.0;
  bool known=true, small=false, mirror=false;
  vec4 fixd=vec4(0.0); //
  float laid=0.0;
  vec3 Y=vec3(0.0,1.0,0.0);
  bool caseM=id==40&&abs(W.z-0.6)<0.004&&abs(W.w-0.75)<0.004;
  vec3 S=wp.x<200.0?vec3(-380.0,-350.0,1560.0):(wp.z>1200.0?vec3(850.0,-310.0,2250.0):vec3(1000.0,-390.0,250.0));
  vec3 d=wp-S;
  if(front){
    F=vec4(uv.x+W.x,uv.y+W.y,2.0*W.x,W.y+W.z); most=240.0;
  } else if(stock){
    float ws=id==11?1.6:(W.w>0.0?W.w:1.0);
    known=false; gain=0.9; tone=0.8;
    if(ws<0.9){ small=true; sc=1.0/max(ws,0.5); }
  } else if(caseM&&d.y>-42.0&&d.y<2.0&&dot(d.xz,d.xz)<31000.0){
    //
    float an=wp.x<200.0?0.85:(wp.z>1200.0?0.3:1.3); vec3 A=vec3(cos(an),0.0,sin(an)), B=vec3(-A.z,0.0,A.x);
    laid=2.0;
    if(N.y<0.3){
      ftRAx(normalize(vec3(-d.z,0.0,d.x)),Y);
      F=vec4(atan(d.z,d.x)*170.0,d.y,0.0,0.0); known=false; small=true; rub=0.2; gain=0.7;
    } else {
      ftRAx(A,B);
      F=vec4(dot(d,A)+180.0,dot(d,B)+180.0,360.0,360.0); most=125.0; gain=0.6; tone=0.7;
      float bi=floor(clamp(F.y,0.0,359.0)/120.0); force=bi==1.0?2.0:5.0;
      rub=smoothstep(130.0,165.0,length(d.xz))*0.35;
    }
  } else if(caseM&&wp.x<-1300.0&&wp.z>1120.0&&wp.z<1680.0&&wp.y<700.0){
    //
    vec3 q=wp-vec3(-1640.0,-950.0,1400.0), c=vec3(dot(q,ftRCX),q.y,dot(q,ftRCZ));
    float ax=abs(c.x), nx=abs(dot(N,ftRCX)), nz=abs(dot(N,ftRCZ));
    bool side=nx>nz&&nx>abs(N.y);
    laid=1.0; gain=1.2; tone=0.15;
    vec3 A=Y, B=side?ftRCZ:ftRCX;
    float across=side?c.z:c.x+220.0, wid=side?260.0:440.0;
    float sec=c.y<450.0?0.0:(c.y<1120.0?1.0:2.0);
    F=vec4(c.y-(sec<0.5?0.0:(sec<1.5?450.0:1120.0)),across,700.0,wid); key+=sec*11.0+(side?3.0:0.0);
    force=across<wid*0.5?1.0:0.0;
    bool col_=(length(vec2(ax-157.0,c.z-192.0))<21.0&&c.y>474.0&&c.y<1106.0)||(length(vec2(ax-176.0,c.z-232.0))<19.0&&c.y>1145.0&&c.y<1447.0);
    float u0=(side?c.z:c.x)+230.0;
    bool band=c.y<114.0||(c.y>428.0&&c.y<476.0)||(c.y>1100.0&&c.y<1164.0);
    if(col_){
      //
      F=vec4(uv,0.0,0.0); known=false; small=true; force=-1.0; gain=1.0; A=vec3(0.0);
    } else if(c.y>1445.0&&ax>44.0&&(c.z>213.5||ax>186.0||(ax>118.0&&c.y<1481.0)||c.y>1448.0+130.0*sqrt(max(1.0-ax*ax/34225.0,0.0)))){
      //
      float sg=c.x<0.0?-1.0:1.0, hy=c.y-1446.0, dp=(c.z-230.0)*0.6;
      float u=clamp((215.0-ax)/165.0,0.0,1.0), ny=40.0+98.0*u*u*(3.0-2.0*u), sl=98.0*6.0*u*(1.0-u)/165.0;
      vec2 tg=normalize(vec2(1.0,sl));
      A=ftRCX*sg; B=Y+ftRCZ*0.6;
      float al=ax, ac=hy+dp+20.0;
      if(hy<35.0&&(nx>nz||(abs(N.y)>0.7&&c.z<235.0))){ A=ftRCZ; B=Y+ftRCX*sg*0.6; al=c.z; ac=hy+(ax-190.0)*0.6+20.0; }
      else if(hy>=35.0){ al=(215.0-ax)*1.2; ac=(hy-ny)*tg.x+dp+50.0; A=Y*tg.y-ftRCX*sg*tg.x; B=Y*tg.x+ftRCX*sg*tg.y+ftRCZ*0.6; }
      F=vec4(al,clamp(ac,0.0,100.0),300.0,100.0); force=5.0; gain=0.85; fixd=vec4(400.0+(hy<35.0?0.0:700.0),20.0,1.6,1.6);
      if(hy>=35.0&&(hy-ny)*tg.x<-17.0&&c.z<221.5){
        //
        A=Y; B=ftRCX; F=vec4(c.y-1140.0,ax,460.0,200.0); force=0.0; mirror=true; gain=1.0; fixd=vec4(1200.0,50.0,1.4,0.7);
      }
    } else if(abs(N.y)>0.7){
      A=ftRCX; B=ftRCZ; F=vec4(c.x+230.0,c.z+10.0,460.0,280.0); most=150.0; force=1.0; gain=1.0;
    } else if(band||(!side&&ax<112.0&&c.y>470.0&&c.y<1110.0)){
      A=side?ftRCZ:ftRCX; B=Y;
      float v=c.y<114.0?c.y:c.y<476.0?c.y-428.0:c.y<700.0?c.y-470.0:c.y<1100.0?c.y-1040.0:c.y-1100.0;
      F=vec4(u0,band?clamp(v,0.0,110.0):v-45.0,460.0,100.0);
      force=band?5.0:0.0; fixd=vec4(200.0+floor(c.y/250.0)*300.0,band?50.0:100.0,1.3,band?1.0:1.2);
    } else if(!side&&c.y>160.0&&c.y<380.0&&ax<140.0&&c.z>236.0){
      //
      F=vec4(c.y-160.0,ax,220.0,140.0); force=0.0; gain=1.3; mirror=true; fixd=vec4(700.0,100.0,1.6,0.7);
    } else if(!side&&c.y>1140.0){
      F=vec4(c.y-1140.0,ax,460.0,200.0); force=0.0; mirror=true; gain=1.0; fixd=vec4(1200.0,50.0,1.4,0.7);
    } else if(!side&&c.y>470.0&&c.y<1110.0){
      vec2 hd=(c.xy-vec2(134.0,800.0))/vec2(40.0,90.0); rub=exp(-dot(hd,hd));
      F=vec4(c.y-470.0,ax-110.0+(c.z-190.0)*0.3,640.0,60.0); force=1.0; gain=1.15; mirror=true;
      fixd=vec4(c.x<0.0?300.0:1300.0,60.0,1.2,1.3);
    }
    if(A!=vec3(0.0)){ ftRAx(A,B); if(mirror&&c.x<0.0){ ftRdx.y=-ftRdx.y; ftRdy.y=-ftRdy.y; } }
  } else {
    float wk_=-1.0;
    if(pnt){ most=260.0; F=ftRWin(wp,wk_); }
    if(wk_>=0.0){ key=wk_*3.7+1.0; laid=mod(wk_,70.0)>49.0?4.0:3.0; }
    else {
      key+=ftRFind(seed,uv,N,wp);
      F=ftRFl>=0?ftRFace:vec4(uv,0.0,0.0); known=ftRFl>=0;
      if(!known&&!pnt&&!fl&&ftJ6.x>0.5) gain=0.8;
      if(!pnt&&abs(W.w-0.6)<0.004&&abs(W.z-0.45)<0.004){ force=fract(seed*3.1)<0.5?2.0:3.0; gain=0.8; }
    }
  }

  //
  float bw, i, f, len=F.z, n=1.0;
  if(fl){ bw=190.0; i=0.0; f=clamp(uv.y/190.0,0.0,1.0); }
  else if(known){ n=max(1.0,ceil(F.w/most-0.2)); bw=F.w/n; i=clamp(floor(F.y/bw),0.0,n-1.0); f=clamp(F.y/bw-i,0.0,1.0); }
  else { bw=mix(200.0,260.0,ftRH(key*0.77+1.3)); float v=F.y*sc+ftRH(key*2.11)*bw; i=floor(v/bw); f=v/bw-i; }
  float kb=key+i*7.31;
  float h1=ftRH(kb*1.37+0.11), h2_=ftRH(kb*2.71+0.53), h3=ftRH(kb*3.91+0.29), h4=ftRH(kb*5.17+0.71);
  //
  float k=h1<0.14?0.0:(h1<0.32?1.0:min(2.0+floor((h1-0.32)*5.9),5.0));
  bool slender=small||(known&&!fl&&(bw<60.0||len<180.0));
  if(!known||slender||len>3000.0) k=h1<(slender?0.6:0.35)?5.0:(h1<0.8?2.0:3.0);
  if(force>=0.0) k=force;
  if(pnt) k=6.0;
  bool crown=k<1.5||(k>3.5&&k<4.5);
  float su=mix(0.85,1.4,h4);
  if(crown) su=min(su,2300.0/max(len,1.0));
  float span=known&&!fl?clamp(bw/(slender?110.0:mix(130.0,200.0,fract(h4*5.3))),0.3,1.0):1.0;
  float off=(1.0-span)*(k<0.5?0.5+(h3-0.5)*0.4:h3);
  float sv=fract(h2_*13.7)<0.5?-1.0:1.0;
  vec2 p;
  if(known){
    float o=20.0+max(2360.0-len*su,0.0)*fract(h3*7.13+h4);
    if(h4<0.5){ p.x=o+(len-F.x)*su; su=-su; } else p.x=o+F.x*su;
  } else { su*=(h3<0.5?-1.0:1.0)*sc; p.x=F.x*su+h4*2400.0; }
  float kv=196.0*span/bw*sv*(known||fl?1.0:sc);
  p.y=100.0+(off+f*span-0.5)*196.0*sv;
  if(fixd.z>0.0){ su=fixd.z; kv=fixd.w; sv=1.0; p=fixd.xy+F.xy*fixd.zw; }
  if(pnt){ vec2 ps=laid>2.5?vec2(1.3,0.75):vec2(0.8,1.0); p=vec2(p.x*ps.x,100.0+(p.y-100.0)*ps.y); su*=ps.x; kv*=ps.y; }
  vec2 dx=ftRdx*vec2(su,kv), dy=ftRdy*vec2(su,kv);
  ftRM=F.xy;
  //
  gain*=laid>0.5&&laid<2.5?1.0:(pnt?mix(0.9,1.2,h3):mix(0.55,1.4,h3)*(slender?0.8:1.0));
  ftRB=(n>1.5?(mod(i+floor(ftRH(key)*2.0),2.0)<0.5?0.15+0.3*h2_:0.55+0.3*h2_):h2_)-0.5;
  ftRB*=tone*((known||fl)?1.0:0.4);

  float px=max(max(abs(ftRdx.y),abs(ftRdy.y)),0.05);
  float seam=1e3;
  if(known&&!fl) seam=min(i>0.5?f*bw:1e3,i<n-0.5?(1.0-f)*bw:1e3);
  else if(!known&&!fl&&!small&&ftJ6.x<0.5) seam=min(f,1.0-f)*bw;
  if(mirror&&gain>1.25) seam=F.y;
  ftRS=ftRLine(seam,pnt?0.8:1.0,px)*ftR3.y;

  //
  vec3 ca=cross(ftRpy,N), cc=cross(N,ftRpx);
  float det=dot(ftRpx,ca); det=abs(det)>1e-12?1.0/det:0.0;
  vec3 T=(ca*dx.x+cc*dy.x)*det, B=(ca*dx.y+cc*dy.y)*det;
  float near_=(1.0-smoothstep(0.4,1.0,ftRmm))*ftJ7.y;
  if(near_>0.01&&!pnt){
    //
    vec3 V=normalize(uCameraPos.xyz-wp);
    float hh=ftRTap(k,p,dx,dy).y-${MY};
    p-=vec2(dot(V,T),dot(V,B))/max(dot(V,N),0.35)*clamp(hh,-0.2,0.5)*1.6*near_;
  }
  vec4 g=ftRTap(k,p,dx,dy);
  ftRT0=g;
  float rel=0.0;
  if(ftJ7.x>0.01){
    vec3 L=FTRSUN;
    L=normalize(mix(normalize(vec3(-1500.0,900.0,-300.0)-wp),L,smoothstep(-0.1,0.3,dot(L,N))*0.7)+vec3(0.0,0.35,0.0));
    vec2 o=vec2(dot(L,T),dot(L,B)); o*=max(3.0,ftRmm*1.5)/max(length(o),1e-4);
    float t1=ftRTap(k,p+o,dx*1.5,dy*1.5).x;
    rel=(t1-g.x)*0.8;
    if(ftJ7.y>0.01){
      //
      float t2=ftRTap(k,p-o,dx*1.5,dy*1.5).x, t3=ftRTap(k,p+o*2.6,dx*3.0,dy*3.0).x;
      rel=mix(rel,0.5*(t1-t2)+0.4*(t3-g.x),ftJ7.y);
    }
    rel=clamp(rel,-0.3,0.3)*ftJ7.x*(pnt?0.55:0.6)*mix(0.6,1.0,smoothstep(0.4,1.2,ftRmm));
  }
  //
  vec4 ff=vec4(0.0);
  float amt=(1.0-smoothstep(0.6*ftJ7.z,1.4*ftJ7.z,ftRmm))*ftR3.w;
  if(amt>0.01){
    vec2 S4=pnt?vec2(2.0,4.0):vec2(4.0);
    vec2 q=p*S4; float m=mod(q.y,400.0); q.y=m<200.0?m:400.0-m;
    vec4 t=ftRTap(7.0,q,dx*S4,dy*S4);
    ff=vec4(t.x-${MX},t.y,(t.zw-0.5)*vec2(2.0,m<200.0?2.0:-2.0))*amt;
  }
  ftRN=((g.zw*2.0-1.0)+ff.zw*0.3)*vec2(sign(su),sign(kv));

  vec2 ed=min(F.xy,F.zw-F.xy);
  if(known&&laid<2.5) ftRE=min(ed.x,ed.y);
  if(pnt){
    //
    bool bar=laid>2.5;
    float thin_=bar?(laid>3.5?0.6:1.0):(known?0.4*(1.0-smoothstep(20.0,60.0,F.w)):0.3);
    float gv=g.x-textureLod(tFsWood,vec2(p.x,1300.0+clamp(p.y-100.0,-60.0,60.0))*ftRK2,5.5).x;
    float sl=F.x/(bar?120.0:150.0)+h2_*7.0+F.y/70.0+gv*1.6;
    //
    float ci=floor(sl), alt=mod(ci,2.0);
    float s0=(0.12+0.3*ftRH(floor(ci*0.5)+key))*(alt*2.0-1.0), s1=(0.12+0.3*ftRH(floor(ci*0.5+0.5)+key))*(1.0-alt*2.0), sf=fract(sl);
    float lapv=mix(s0,s1,smoothstep(0.7,1.0,sf));
    float dry=(sf-0.42)*0.5*smoothstep(0.0,0.1,sf)*(1.0-smoothstep(0.75,1.0,sf));
    //
    float brush=gv*gain*mix(0.7,0.5+0.9*smoothstep(0.1,0.8,sf),thin_);
    ftRD=brush+rel+ff.x*0.22+(lapv+dry)*ftJ6.y*mix(0.3,1.0,thin_)*mix(0.35,1.0,smoothstep(0.4,1.2,ftRmm));
    return;
  }
  float ex=(!front&&!stock&&W.w>0.0)?mix(0.75,1.1,W.w):1.0;
  float op=g.y-${MY};
  //
  float lo_=laid==1.0?${MX}:mix(${MX},textureLod(tFsWood,vec2(p.x,k*200.0+clamp(p.y,50.0,150.0))*ftRK2,6.0).x,0.6);
  ftRD=(g.x-lo_)*gain*ex+rel+(ff.x*0.5+ff.y*0.1)*clamp(0.55+op*4.0,0.25,1.2);

  //
  if(ftJ7.w>0.0){
    const vec2 ES=vec2(1.0/1300.0,1.0/600.0);
    vec4 E=textureGrad(tFsDet,F.xy*ES+h2_*2.3,ftRdx*ES,ftRdy*ES);
    float grp=smoothstep(0.5,0.66,E.x);
    float top=smoothstep(0.7,0.95,N.y)*smoothstep(450.0,600.0,hgt)*(1.0-smoothstep(1150.0,1350.0,hgt));
    float foot=(1.0-smoothstep(60.0,300.0,hgt))*(1.0-smoothstep(0.5,0.8,abs(N.y)));
    float reach=max(max(top*0.75,foot*0.9)*grp,rub*(0.6+0.8*E.x));
    if(ftRFl>=0){
      float upE=(ftRFl&2)!=0?F.w-F.y:((ftRFl&4)!=0?F.y:1e3);
      float handH=smoothstep(500.0,700.0,hgt)*(1.0-smoothstep(1300.0,1500.0,hgt));
      reach=max(reach,(1.0-smoothstep(0.0,22.0,upE))*handH*grp*1.1);
      reach=max(reach,(1.0-smoothstep(0.0,45.0,ftRE))*top*grp);
    }
    if(front){
      float gap=abs(W.w)<1.5?0.0:abs(W.w);
      vec2 hp=vec2((abs(uv.x)-gap)/65.0,(uv.y+10.0)/45.0);
      float use=smoothstep(0.3,0.8,ftRH(seed*5.3));
      reach=max(exp(-dot(hp,hp))*use*1.2,(1.0-smoothstep(2.0,14.0,W.z-uv.y+(E.y-0.5)*12.0))*use*grp);
    }
    if(fl){
      vec2 q=wp.xz, a1=(q-vec2(150.0,700.0))/vec2(650.0,520.0), a3=(q-vec2(1250.0,300.0))/vec2(420.0,600.0);
      float a2=(q.x-500.0-0.25*(q.y-800.0))/380.0;
      reach=max(exp(-dot(a1,a1)),max(exp(-a2*a2)*smoothstep(600.0,1200.0,q.y),exp(-dot(a3,a3))*0.8))*smoothstep(0.42,0.62,E.x)*1.1;
    }
    if(stock&&!front) reach*=0.6;
    float wk=ftR2.y*ftJ7.w, pale=0.0;
    if(reach>0.05){
      const vec2 SS=vec2(1.0/800.0,1.0/450.0);
      vec4 Z=textureGrad(tFsRw2,F.xy*SS+h2_,ftRdx*SS,ftRdy*SS);
      //
      ftRW=smoothstep(0.4,0.85,reach+(E.y-0.5)*0.5+ftRD*1.6+(Z.z-0.2)*0.5)*wk;
      pale=(ftRW*0.45+clamp(Z.x*2.0,0.0,1.0)*smoothstep(0.2,0.5,reach)*wk*0.6)*0.36;
    }
    if(!front&&!fl&&!stock) pale+=(ftRFl>=0?(1.0-smoothstep(1.0,6.0+4.0*E.y,ftRE))*grp:smoothstep(0.5,0.65,W.x+(E.x-0.5)*1.2-ftRD))*0.2*wk;
    ftRG.z=pale;
  }
  if(fl) ftRS=max(ftRS,(1.0-smoothstep(1.0,6.0,min(uv.y,190.0-uv.y)))*0.5*ftR3.y);
  ftRG=vec4(ftRD*(1.0-0.25*ftRW)-ftRB*ftR2.x*0.5,1.0,ftRG.z-ftJ5.w*ftJ7.w,-ftRS*0.7);
}

//
//
vec3 ftRLit(vec3 c,vec3 alb){
  if(ftRG.y<0.5) return c*ftROut;
  float l=dot(c,vec3(0.2126,0.7152,0.0722));
  float hot=smoothstep(ftR4.y,ftR4.z,l);
  float far_=smoothstep(0.5,1.6,ftRmm);
  bool wd=ftRG.y<1.5;
  float g=wd?mix(ftR.y,ftR3.x,hot)*mix(ftJ6.z,1.0,far_):ftR.z*mix(1.0,ftJ5.y,hot)*mix(0.55,1.0,far_);
  float e=-ftRG.x*g;
  e=e/(1.0+abs(e)*0.4);
  float up=max(e,0.0), dn=min(e,0.0);
  up=up/(1.0+up*(wd?ftR4.w:2.0)*hot);
  vec3 tint=wd?mix(vec3(0.85,1.0,1.2),vec3(0.9,1.0,1.12),hot):vec3(0.96,1.0,1.06);
  vec3 lift=wd?mix(tint,vec3(1.0),ftJ6.w):tint;
  vec3 m3=tint*dn+lift*up+vec3(1.08,1.0,0.86)*ftRG.z*mix(1.0,0.75,hot);
  //
  float sw=g*(wd?0.11:0.15);
  m3+=(wd?mix(ftR.w,ftJ5.x,hot):ftR3.z+ftJ5.z*hot)+ftRG.w*mix(1.0,1.4,hot)-0.5*sw*sw*(1.0-hot);
  return c*exp(m3);
}
`;

const pat = (s) =>
  new RegExp(
    s
      .match(/[A-Za-z_0-9.]+|\S/g)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s*'),
  );

const WOOD_OUT = ` if(ftRKind>0.5){
  rough+=((g.y-${MY})*0.5-ftRD*0.3)*ftR2.z+ftRW*0.1;
  nxy=ftRN*0.7*(1.0-0.5*ftRW)+vec2(kn-scr*0.5,scr-kn*0.5)*0.05;
  nuv=ftRM;
 }`;

const PAINT_CHIP = ` float prim_=0.0, worn_=0.0;
 if(ftRKind>0.5){
  //
  float arris=ftRE<900.0?1.0-smoothstep(0.0,12.0,ftRE):clamp(wear*1.8,0.0,1.0);
  float site=max(max(arris*0.9,ftRJ.y),max((1.0-smoothstep(0.0,40.0,ftRJ.x))*0.9,kick*2.4));
  float f_=g.y*(0.72+0.42*site*ftR4.x);
  float aa_=clamp(ftRmm*0.015,0.015,0.07);
  chip=smoothstep(0.66-aa_,0.66+aa_,f_);
  prim_=smoothstep(0.6-aa_,0.6+aa_,f_)*(1.0-chip);
  worn_=smoothstep(0.3,0.6,f_)*arris;
  g.x=${MX}+ftRD;
 }`;

const PAINT_OUT = ` if(ftRKind>0.5){
  float j_=ftRLine(ftRJ.x,clamp(ftRmm*0.8,0.5,1.8),ftRmm)*ftR3.y;
  //
  col=mix(col,mix(col,vec3(dot(col,vec3(0.33)))*vec3(1.08,1.04,0.98),0.6)*1.1,prim_*0.7);
  ftRG=vec4((ftRD+ftRB*0.08)*(1.0-chip*0.7)-worn_*0.04,2.0,0.0,-(max(j_,ftRS*0.6)*0.8+smoothstep(0.1,0.5,cav)*0.12*ftR3.y));
  rough+=ftRD*0.25*ftR2.z+prim_*0.1-worn_*0.08;
  nxy=ftRN; nuv=ftRM;
 }`;

const STOCK_OUT = ` if(ftRKind>0.5){ nxy=ftRN*0.8*mix(1.0,0.4,worn)+vec2(kn-scr*0.5,scr-kn*0.5)*0.05; nuv=ftRM; rough+=(g.y-${MY})*0.5*ftR2.z; }`;

const KEEP =
  ' if(ftR.x>0.5) g=textureGrad(tFsWood,vec2(w.x,fract(w.y)*0.75),dFdx(w)*vec2(1.0,0.75),dFdy(w)*vec2(1.0,0.75));';
const TAKE = (m, v = 'ftRT0') => m.replace(/texture\(\s*tFsWood\s*,\s*w\s*\)/, (t) => `ftRKind>0.5?${v}:${t}`);

const EDITS = [
  ['vec2 w=inBoard(uv,seed,fl?0.9:1.0);vec4 g=texture(tFsWood,w);', (m) => TAKE(m)],
  ['float k=(g.x-0.42)*con*1.5+g.y*0.18*con;', (m) => m + ` if(ftRKind>0.5) k=(${MX}-0.42)*con*1.5+${MY}*0.18*con;`],
  [
    'float worn=smoothstep(0.35,0.75,wear*1.15+(D.x-0.5)*0.9+(D.y-0.5)*0.5);',
    (m) =>
      m +
      ' if(ftRKind>0.5) worn=mix(worn,smoothstep(0.5,0.62,wear*1.15+(D.x-0.5)*0.9+(D.y-0.5)*0.5-ftRD*0.8),0.6*ftR2.y);',
  ],
  ['nxy=(g.zw*2.0-1.0)*0.7+vec2(kn-scr*0.5,scr-kn*0.5)*0.05;nuv=w;', (m) => m + WOOD_OUT],
  ['vec2 w=inBoard(uv,seed,1.0);vec4 g=texture(tFsWood,w);', (m) => TAKE(m, `vec4(${MX},ftRT0.yzw)`)],
  [
    'float chip=smoothstep(0.62,0.70,wear*0.85*gate+kick*wear*0.6+(D.y-0.5)*0.7+(g.x-0.45)*0.8+(D.x-0.5)*0.4);',
    (m) => m + PAINT_CHIP,
  ],
  ['nxy=(g.zw*2.0-1.0)*0.6+vec2(0.0,(B.x-0.5)*0.1);nuv=w;', (m) => m + PAINT_OUT],
  ['vec4 g=texture(tFsWood,w);bool big=ws>0.9;', (m) => TAKE(m)],
  [
    'float k=(g.x-0.5)*(id==11?0.95:1.0)+0.35*g.y+0.06;',
    (m) => m + ` if(ftRKind>0.5) k=(${MX}-0.5)*(id==11?0.95:1.0)+0.35*${MY}+0.06;`,
  ],
  ['nxy=(g.zw*2.0-1.0)*0.85*mix(1.0,0.4,worn)+vec2(kn-scr*0.5,scr-kn*0.5)*0.05;nuv=w;', (m) => m + STOCK_OUT],
  ['vec2 w=uv/(vec2(800.0,400.0)*0.3);vec4 g=texture(tFsWood,w);', (m) => m + KEEP],
  ['vec2 w=uv/(vec2(800.0,400.0)*0.22);vec4 g=texture(tFsWood,w);', (m) => m + KEEP],
  ['vec2 w=uv/vec2(800.0,400.0);vec4 g=texture(tFsWood,w);', (m) => m + KEEP],
];
const memo = new Map();
const seen = { patched: 0, skipped: 0 };

function patch(src) {
  const at = src.search(/vec3\s+fsPerturb\s*\(/);
  const call_ = /materialSurface\(\s*si\s*,\s*s\s*\)\s*;/,
    out = /outColor\s*=\s*vec4\(\s*color\s*,\s*alpha\s*\)\s*;/;
  if (at < 0 || !call_.test(src) || !out.test(src)) {
    seen.skipped++;
    return src;
  }
  let body = src.slice(at);
  for (let i = 0; i < EDITS.length; i++) {
    const re = pat(EDITS[i][0]);
    if (!re.test(body)) {
      if (i === 0) {
        seen.skipped++;
        return src;
      }
      continue;
    }
    body = body.replace(re, EDITS[i][1]);
  }
  body = body.replace(
    call_,
    (c) =>
      'ftRPre(si.worldPos,si.geomNormal,si.uv,si.uv2); ' +
      c +
      ' if(ftR2.w>0.5){ int q=int(si.uv2.x+0.5); if(q==40||q==43||q==1||q==11||(q==50&&vTangentW.w>=0.0)||(ftR2.w>1.5&&(q==41||q==50))) ftROut=0.0; }',
  );
  body = body.replace(out, (c) => 'color=ftRLit(color,s.baseColor); ' + c);
  seen.patched++;
  const sun = /uLightDir\s*\[/.test(src)
    ? 'normalize(-uLightDir[0].xyz+vec3(0.0,1e-4,0.0))'
    : 'normalize(vec3(-0.6,0.6,-0.4))';
  return (
    src.slice(0, at) + DECL.replace('FTRSUN', sun).replace(/\/\/.*|\n\s*/g, (m) => (m[0] === '/' ? '' : '\n')) + body
  );
}
export function roomInject(src) {
  if (typeof src !== 'string' || src.length < 8000 || src.indexOf('inBoard') < 0 || src.indexOf('FtBlockR') >= 0)
    return src;
  let o = memo.get(src);
  if (o === undefined) {
    try {
      o = patch(src);
    } catch (e) {
      o = src;
    }
    if (memo.size > 32) memo.clear();
    memo.set(src, o);
  }
  return o;
}
export function roomUse(gl, p) {
  shared(gl);
  const bi = call(gl, 'getUniformBlockIndex', p, 'FtBlockR');
  if (bi !== 0xffffffff) call(gl, 'uniformBlockBinding', p, bi, BINDING);
}

function program(gl, fs) {
  const mk = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram(),
    v = mk(gl.VERTEX_SHADER, VS),
    f = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return { p, v, f };
}
const TUNE = {
  gain: 4.8,
  paint: 3.4,
  trim: 0.06,
  member: 0.35,
  edge: 1.0,
  sheen: 1.0,
  sun: 3.2,
  joint: 1.0,
  ptrim: 0.03,
  fine: 1.0,
  chips: 1.0,
  hot0: 0.05,
  hot1: 0.3,
  hold: 1.2,
  strim: 0.11,
  psun: 1.15,
  pstrim: -0.015,
  wtrim: 0.04,
  faces: 1,
  lap: 0.45,
  ease: 0.8,
  warm: 0.3,
  relief: 1,
  depth: 1,
  reach: 1,
  scuff: 1,
};
const ORDER = [
  'gain',
  'paint',
  'trim',
  'member',
  'edge',
  'sheen',
  null,
  'sun',
  'joint',
  'ptrim',
  'fine',
  'chips',
  'hot0',
  'hot1',
  'hold',
  'strim',
  'psun',
  'pstrim',
  'wtrim',
  'faces',
  'lap',
  'ease',
  'warm',
  'relief',
  'depth',
  'reach',
  'scuff',
];

export async function roomInstall(ctrl, gl) {
  const r = ctrl.renderer,
    M = ctrl.built.workshop.materials;
  const first = M.instinctS,
    old = first && first.textures && first.textures.fsWood;
  if (!old || old.width !== 2048 || old.height !== 1024) return null;
  const t0 = performance.now();
  const { Texture, mipCount } = await globalThis.__wmImp('engine/gl.js');
  if (!gl.getExtension('EXT_color_buffer_float')) return null;
  const gen = program(gl, GEN),
    res = program(gl, RES),
    avg = program(gl, MEAN);
  const fb = gl.createFramebuffer(),
    vao = gl.createVertexArray(),
    tmp = gl.createTexture(),
    avgT = gl.createTexture();
  let tex = null;
  try {
    for (const q of [gen, res, avg])
      if (!gl.getProgramParameter(q.p, gl.LINK_STATUS))
        throw new Error(gl.getShaderInfoLog(q.f) || gl.getProgramInfoLog(q.p));
    const levels = mipCount(TW, TH);
    tex = new Texture(gl, {
      width: TW,
      height: TH,
      format: 'rgba8',
      levels,
      wrap: 'repeat',
      mipmap: true,
      anisotropy: Math.min(8, r.caps.maxAniso || 1),
      anisoExt: r.caps.aniso,
      name: 'finetex.room',
    });
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindSampler(0, null);
    gl.bindTexture(gl.TEXTURE_2D, tmp);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, TW, TH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, TW, TH);
    gl.bindVertexArray(vao);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmp, 0);
    gl.useProgram(gen.p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindTexture(gl.TEXTURE_2D, avgT);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 8, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, tmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, avgT, 0);
    gl.viewport(0, 0, 8, 1);
    gl.useProgram(avg.p);
    gl.uniform1i(gl.getUniformLocation(avg.p, 'uSrc'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.handle, 0);
    gl.viewport(0, 0, TW, TH);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindSampler(1, null);
    gl.bindTexture(gl.TEXTURE_2D, avgT);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(res.p);
    gl.uniform1i(gl.getUniformLocation(res.p, 'uSrc'), 0);
    gl.uniform1i(gl.getUniformLocation(res.p, 'uMean'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, tex.handle);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  } catch (e) {
    if (tex) tex.dispose();
    tex = null;
    console.warn('[finetex] room off: ' + e.message);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  gl.deleteTexture(tmp);
  gl.deleteTexture(avgT);
  gl.deleteFramebuffer(fb);
  gl.deleteVertexArray(vao);
  for (const q of [gen, res, avg]) {
    gl.deleteProgram(q.p);
    gl.deleteShader(q.v);
    gl.deleteShader(q.f);
  }
  r.state.reset();
  if (!tex) return null;
  const mats = new Set();
  for (const k in M) if (M[k] && M[k].textures && M[k].textures.fsWood === old) mats.add(M[k]);
  const meshes = new Set();
  const walk = (n) => {
    if (n.material && n.material.textures && n.material.textures.fsWood === old) {
      mats.add(n.material);
      if (n.mesh && !n.instances && !n.skeleton) meshes.add(n.mesh.base || n.mesh);
    }
    if (n.children) for (const c of n.children) walk(c);
  };
  if (r.scene && r.scene.root) walk(r.scene.root);
  const c = shared(gl),
    set = { on: true, mask: 0, q: 1, ...TUNE };
  let faces = 0;
  try {
    const F = faceTable(meshes, gl);
    faces = F.n;
    call(gl, 'bindBuffer', 0x8a11, c.ubo);
    call(gl, 'bufferSubData', 0x8a11, ROWSU * 16, F.T);
    call(gl, 'bindBuffer', 0x8a11, null);
  } catch (e) {
    faces = 0;
  }
  if (!faces) set.faces = 0;
  let was = null,
    dirty = true,
    dead = false;
  const push = (on) => {
    c.cfg[0] = on ? 1 : 0;
    ORDER.forEach((k, i) => {
      c.cfg[i + 1] = k ? set[k] : set.mask;
    });
    call(gl, 'bindBuffer', 0x8a11, c.ubo);
    call(gl, 'bufferSubData', 0x8a11, 0, c.cfg);
    call(gl, 'bindBuffer', 0x8a11, null);
    if (on !== was) for (const m of mats) m.textures.fsWood = on ? tex : old;
    was = on;
    dirty = false;
  };
  return {
    stats: {
      gpuMB: +((TW * TH * 4 * 4) / 3 / 1048576).toFixed(1),
      bakeMs: Math.round(performance.now() - t0),
      materials: mats.size,
      faces,
      seen,
    },
    settings: set,
    texture: tex,
    tune(o) {
      Object.assign(set, o);
      dirty = true;
    },
    apply(q) {
      q = Math.min(1, Math.max(-1, +q || 0));
      const up = Math.max(0, q),
        dn = Math.max(0, -q);
      if (q === set.q) return;
      set.q = q;
      set.relief = 1 - dn;
      set.depth = up;
      set.reach = 1 - 0.6 * dn;
      set.scuff = 1 - dn;
      dirty = true;
    },
    bind(on) {
      if (dead) return;
      on = !!on && set.on;
      call(gl, 'bindBufferBase', 0x8a11, BINDING, c.ubo);
      if (on !== was || dirty) push(on);
    },
    dispose() {
      if (dead) return;
      dead = true;
      try {
        set.mask = 0;
        push(false);
        tex.dispose();
      } catch (e) {}
    },
  };
}
