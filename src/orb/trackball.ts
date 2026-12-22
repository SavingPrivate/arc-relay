// Arcball in screen coordinates: +x right, +y down, +z toward the viewer.
type V = [number,number,number]
export type Rotation = [number,number,number,number,number,number,number,number,number]
const unit=(x:number,y:number,z:number):V=>{const d=Math.hypot(x,y,z)||1;return [x/d,y/d,z/d]}
function lift(x:number,y:number){
 const d=x*x+y*y
 return unit(x,y,d<.5?Math.sqrt(1-d):.5/Math.sqrt(d))
}
export class Trackball {
 private q:[number,number,number,number]=[0,0,0,1]
 private speed:V=[0,0,0]
 private at=0
 private idle=0
 private dragTime=0
 get moving(){return Math.hypot(...this.speed)>.012}
 reset(){this.q=[0,0,0,1];this.stop();this.idle=0}
 stop(){this.speed=[0,0,0]}
 private turn(x:number,y:number,z:number,angle:number){
   if(Math.abs(angle)<1e-9)return
   const [i,j,k,s]=this.q,d=Math.sin(angle/2),a=x*d,b=y*d,c=z*d,w=Math.cos(angle/2)
   const u=w*i+a*s+b*k-c*j,v=w*j+b*s+c*i-a*k,f=w*k+c*s+a*j-b*i,g=w*s-a*i-b*j-c*k
   const inv=1/Math.hypot(u,v,f,g)
   this.q=[u*inv,v*inv,f*inv,g*inv]
 }
 start(ms:number){this.at=ms;this.dragTime=0;this.idle=0;this.stop()}
 drag(x0:number,y0:number,x1:number,y1:number,ms:number){
   const [x,y,z]=lift(x0,y0),[u,v,w]=lift(x1,y1)
   const a=y*w-z*v,b=z*u-x*w,c=x*v-y*u
   const angle=Math.atan2(Math.hypot(a,b,c),x*u+y*v+z*w)
   if(angle<1e-7)return
   const axis=unit(a,b,c)
   this.turn(...axis,angle)
   const dt=Math.min(.085,Math.max(.007,(ms-this.at)/1000))
   const mix=this.dragTime?1-Math.exp(-dt*26):.86
   this.dragTime+=dt
   const rate=Math.min(5.2,angle/dt)
   this.speed=axis.map((n,i)=>n*rate*mix+this.speed[i]*(1-mix)) as V
   this.at=ms
 }
 release(ms:number,reduce:boolean){
   if(reduce||ms-this.at>100||!this.dragTime){this.stop();return}
   const f=Math.exp(-Math.max(0,ms-this.at-15)/38)
   this.speed=this.speed.map(x=>x*f) as V
 }
 advance(dt:number,spin:boolean,rotationSpeed=1){
   // Exact exponential integration: a throw travels the same distance at 30 and 120 Hz.
   const drag=3.12,loss=Math.exp(-dt*drag)
   if(this.moving){
     const omega=Math.hypot(...this.speed)
     this.turn(...unit(...this.speed),omega*(1-loss)/drag)
     this.speed=this.speed.map(v=>v*loss) as V
   }else this.stop()
   this.idle+=(Number(spin)-this.idle)*(1-Math.exp(-dt*2.2))
   if(spin)this.turn(0,1,0,dt*.076*this.idle*rotationSpeed)
 }
 matrix():Rotation{
   const [x,y,z,w]=this.q
   return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
    2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
    2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]
 }
}
