// A ribbed trefoil, rendered once for the landing page. Node 24, no dependencies.
import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";

const w = 1080, h = 940, ss = 2, W = w*ss, H = h*ss;
const { sin,cos,PI,exp,min,max,pow } = Math;
const depth = new Float32Array(W*H).fill(-100);
const color = new Uint8ClampedArray(W*H*4);
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
const norm = v => v.map(x => x/Math.hypot(...v));
const diff = (a,b) => a.map((x,i)=>x-b[i]);
function path(t) {
  const a = sin(t)+2*sin(2*t), b=cos(t)-2*cos(2*t), c=1.13*sin(3*t);
  const r=.32;
  return [a*cos(r)+b*sin(r), b*cos(r)-a*sin(r),c];
}
const centers=Array.from({length:120},(_,i)=>path(i*PI/60));
function vertex(t,v,p,u,b) {
  const n=u.map((x,i)=>x*cos(v)+b[i]*sin(v));
  const q=p.map((x,i)=>x+.86*n[i]);
  const [x,y,z]=n;
  let ao=0;
  for(const a of centers) {
    const dx=a[0]-q[0],dy=a[1]-q[1],dz=a[2]-q[2];
    const dot=dx*x+dy*y+dz*z;
    if(dot>0)ao+=dot/(.16+(dx*dx+dy*dy+dz*dz)**2);
  }
  const light = max(0,.45-.25*x-.40*y+.23*z);
  const sheen=pow(max(0,-.27*x-.53*y+.802*z),16);
  const rim=pow(1-Math.abs(z),3);
  const value = (.33+.74*light+.19*sheen+.3*rim)*exp(-.205*ao);
  return [(q[0]*.113+.467)*W,(q[1]*.109+.469)*W,q[2],value,v*84];
}
function triangle(a,b,c) {
  const x=b[0]-a[0],y=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1],det=x*t-y*s;
  if(!det) return;
  const low=max(0,Math.ceil(min(a[0],b[0],c[0]))),high=min(W-1,max(a[0],b[0],c[0]));
  const end=min(H-1,max(a[1],b[1],c[1]));
  for(let j=max(0,Math.ceil(min(a[1],b[1],c[1])));j<=end;j++){
    for(let i=low;i<=high;i++){
      const f=((i-a[0])*t-(j-a[1])*s)/det,g=((j-a[1])*x-(i-a[0])*y)/det,k=1-f-g;
      if(f<0||g<0||k<0)continue;
      const offset=j*W+i,z=k*a[2]+f*b[2]+g*c[2];
      if(depth[offset]>=z)continue;
      depth[offset]=z;
      const v=k*a[4]+f*b[4]+g*c[4];
      const groove=pow(.5+.5*cos(v),5);
      const gloss=pow(.5+.5*cos(v+1.4),4);
      const l=(k*a[3]+f*b[3]+g*c[3])*(1-.26*groove+.105*gloss);
      const d=offset*4;
      color[d]=60+260*l;
      color[d+1]=8+93*l*l+max(0,l-.95)*195;
      color[d+2]=1+33*l*l+max(0,l-.94)*300;
      color[d+3]=255;
    }
  }
}
let prev;
for(let i=0;i<=780;i++){
  const t=i*2*PI/780,p=path(t),dir=norm(diff(path(t+.001),path(t-.001)));
  const u=norm(cross(dir,[0,0,1])),b=cross(dir,u);
  const row=Array.from({length:161},(_,j)=>vertex(t,j*PI/80,p,u,b));
  if(prev) for(let j=0;j<160;j++){
    triangle(prev[j],prev[j+1],row[j]);
    triangle(row[j],row[j+1],prev[j+1]);
  }
  prev=row;
}

const pixels=Buffer.alloc((4*w+1)*h);
let left=w,top=h,right=0,bottom=0;
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const to=y*(4*w+1)+1+x*4;
  let r=0,g=0,b=0,n=0;
  for(let j=0;j<ss;j++)for(let i=0;i<ss;i++){
    const from=((y*ss+j)*W+x*ss+i)*4;
    if(!color[from+3])continue;
    r+=color[from];g+=color[from+1];b+=color[from+2];n++;
  }
  if(!n)continue;
  left=min(left,x);top=min(top,y);right=max(right,x);bottom=max(bottom,y);
  pixels[to]=r/n; pixels[to+1]=g/n; pixels[to+2]=b/n; pixels[to+3]=255*n/ss**2;
}
console.log({left,top,right,bottom});
function uint(n){ const b=Buffer.alloc(4); b.writeUInt32BE(n); return b; }
function chunk(tag,data){
  const src=Buffer.concat([Buffer.from(tag),data]);
  return Buffer.concat([uint(data.length),src,uint(crc32(src))]);
}
writeFileSync("public/orbit.png", Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
  chunk("IHDR",Buffer.concat([uint(w),uint(h),Buffer.from([8,6,0,0,0])])),
  chunk("IDAT",deflateSync(pixels)),chunk("IEND",Buffer.alloc(0))]));
