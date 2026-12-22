import type {Rotation} from './trackball'
// All globe-space engravings use the very same orthonormal frame as note markers.
export function makeMeridians(){
 const strips:Float32Array[]=[]
 let seed=2019
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
 const TAU=Math.PI*2
 for(let j=0;j<35;j++){
   const longitude=j<10
   const angle=j*Math.PI/10, h=longitude?0:((j-10)%9-4)*.2+(j>18?random()*.021:0)
   const radius=Math.sqrt(1-h*h)
   for(let k=0;k<(j>18?5:9);k++){
     const a=k*TAU/9+random()*.22,span=(.09+random()*.46)*(j>18?.55:1)
     const strip=[]
     for(let l=0;l<=13;l++){
       const t=a+span*l/13,p=Math.cos(t),q=Math.sin(t)
       if(longitude)strip.push(q*Math.cos(angle),p,q*Math.sin(angle))
       else strip.push(radius*p,h,radius*q)
     }
     strips.push(new Float32Array(strip))
   }
 }
 const stars: number[][]=[]
 for(let j=0;j<115;j++){
   const a=TAU*random(),h=random()*1.84-.92
   for(let i=0;i<19;i++){
     const theta=a+random()*.18,y=h+(random()-.5)*.055,r=Math.sqrt(1-y*y)
     stars.push([r*Math.sin(theta),y,r*Math.cos(theta),random()])
   }
 }
 return function draw(ctx:CanvasRenderingContext2D,r:number,m:Rotation,gain:number){
   ctx.save()
   ctx.lineWidth=.79;ctx.strokeStyle='#51cbff';ctx.fillStyle='#a1f7ff'
   const [a,b,c,d,e,f,g,h,i]=m
   for(const s of strips){
     ctx.beginPath()
     let z=0
     for(let j=0;j<s.length;j+=3){
       const x=s[j],y=s[j+1],k=s[j+2]
       z=g*x+h*y+i*k
       const fov=r/(1-.12*z)
       ctx.lineTo(fov*(a*x+b*y+c*k),fov*(d*x+e*y+f*k))
     }
     ctx.globalAlpha=(.054+.24*Math.max(0,z))*gain;ctx.stroke()
   }
   for(const p of stars){
     const x=p[0],y=p[1],k=p[2],z=g*x+h*y+i*k
     if(z<-.12)continue
     const fov=r/(1-.12*z),sz=(.48+.93*p[3])*Math.min(1.5,r/240)
     ctx.globalAlpha=gain*(.14+.51*p[3])*Math.min(1,z*2+.35)
     ctx.fillRect(fov*(a*x+b*y+c*k),fov*(d*x+e*y+f*k),sz,sz)
   }
   ctx.restore()
 }
}
