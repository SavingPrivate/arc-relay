import {ice, ORB_DEFAULTS, type Graph, type SurfaceUI, type DisplayState, type OrbOptions} from './contract'
import {layout,type Dot} from './layout'
import {makePlasma} from './plasma'
import {Trackball} from './trackball'
import {makeMeridians} from './meridians'
import {drawLabels} from './labels'

const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x)), TAU=Math.PI*2
function normalize(options:OrbOptions){
 return {...options,
   speed:Number.isFinite(options.speed)?clamp(options.speed,.25,2):ORB_DEFAULTS.speed,
   glow:Number.isFinite(options.glow)?clamp(options.glow,0,1.5):ORB_DEFAULTS.glow}
}
export function mountRenderer(stage:HTMLElement,g:Graph,ui:SurfaceUI,open:(id:string,tab?:boolean)=>void,options:OrbOptions=ORB_DEFAULTS){
 const doc=stage.ownerDocument,win=doc.defaultView!
 const canvas=stage.createEl('canvas',{cls:'aro-surface',prepend:true})
 canvas.setAttribute('role','img')
 canvas.setAttribute('aria-description','Interactive note graph. Drag to rotate, scroll to zoom, or use the note search.')
 canvas.textContent='Interactive graph of Markdown notes'
 const c=canvas.getContext('2d',{alpha:false})!
 const plasma=makePlasma(doc), reduced=win.matchMedia('(prefers-reduced-motion: reduce)')
 let prefs=normalize(options),dead=false,visible=true,dirty=true
 const ball=new Trackball(),engrave=makeMeridians()
 let zoom=1,t=0,w=0,h=0,dpr=1,r=0,cx=0,cy=0,raf=0,last=0
 let state:DisplayState={selection:null,isolated:false,region:null,path:[],palette:prefs.palette}
 let model=layout(g,state),hover='',anim=0
 const sprites=new Map<string,HTMLCanvasElement>()
 function sprite(color:string){
   const cached=sprites.get(color)
   if(cached)return cached
   const pic=doc.createDocumentFragment().createEl('canvas');pic.width=pic.height=80
   const pen=pic.getContext('2d')!,glow=pen.createRadialGradient(40,40,0,40,40,40)
   glow.addColorStop(0,'#edffff');glow.addColorStop(.057,'#ffffff')
   // Keep the node itself visible even with the surrounding light switched off.
   const halo=(alpha:number)=>color+Math.round(alpha*prefs.glow).toString(16).padStart(2,'0')
   glow.addColorStop(.12,color);glow.addColorStop(.21,color);glow.addColorStop(.24,halo(160))
   glow.addColorStop(.42,halo(60));glow.addColorStop(.78,halo(11));glow.addColorStop(1,color+'00')
   pen.fillStyle=glow;pen.fillRect(0,0,80,80)
   sprites.set(color,pic);return pic
 }
 const tint=(region:number)=>state.palette==='folders'?g.groups[region]?.color||'#69def7':ice[region%ice.length]
 const color=(d:Dot)=>tint(d.node.region)
 const chips:{x:number;y:number;b:number;group:number}[]=[]
 const chipAt=(x:number,y:number)=>chips.find(a=>x>=a.x&&x<=a.x+a.b&&Math.abs(y-a.y)<=14)?.group??-1
 let groupHover=-1,groupPress=-1
 const pos=new Map<string,[number,number,number]>()
 function rebuild(){
   pos.clear()
   if(!reduced.matches&&r)for(const d of model.dots)pos.set(d.node.id,[(d.u-cx)/r,(d.v-cy)/r,d.d])
   model=layout(g,state);anim=pos.size?1:0
   clearHover();invalidate()
 }
 function measure(){
   w=stage.clientWidth;h=stage.clientHeight
   if(!w||!h)return
   dpr=Math.min(win.devicePixelRatio||1,2,Math.sqrt(4800000/(w*h)))
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
   invalidate()
 }
 function frame(now:number){
   raf=0
   if(dead||!visible||doc.hidden||!w||!h)return
   const elapsed=now-last
   if(!dirty&&elapsed<32&&!ball.moving){request();return}
   const dt=last?clamp(elapsed*.001,0,.065):0
   last=now;dirty=false
   const spin=prefs.autoRotate&&!reduced.matches
   const rotating=spin&&!hover&&groupHover<0&&!pointers.size&&!model.trace
   if(rotating)t+=dt*prefs.speed
   if(!pointers.size&&!hover&&groupHover<0)ball.advance(dt,rotating,prefs.speed)
   const m=ball.matrix()
   if(anim)anim=Math.max(0,anim-Math.max(dt,clamp(elapsed*.001,0,.25))*3.4)
   const panel=state.panel??!!state.selection
   const right=panel&&w>780?clamp(w*.26,296,348)+21:0
   const top=state.quiet?8:w<=695?117:74
   const bottom=state.quiet?8:panel&&w<=780?Math.min(h*.39+68,h-92):66
   const left=w>950&&!state.quiet&&right?Math.min(w*.10,142):0
   cx=(w-right+left)*.5;cy=(top+h-bottom)*.5
   r=Math.max(40,Math.min((w-right-left)*.424,(h-top-bottom)*.437))*zoom
   c.setTransform(dpr,0,0,dpr,0,0)
   c.fillStyle='#030912';c.fillRect(0,0,w,h)
   c.save();c.translate(cx,cy)
   const haze=c.createRadialGradient(0,0,0,0,0,r*1.52)
   haze.addColorStop(0,'#032559');haze.addColorStop(.49,'#04132b');haze.addColorStop(1,'#03091200')
   c.fillStyle=haze;c.fillRect(-cx,-cy,w,h)
   c.globalAlpha=hitDim()
   if(g.nodes.length){
     if(prefs.glow)plasma.draw(c,r,t,m,prefs.glow)
     engrave(c,r,m,model.filtered?.37:hover?.45:.91)
   }
   c.globalAlpha=1
   c.restore()
   chips.length=0
   if(!model.filtered&&model.groups.length>1){
     for(const group of model.groups){
       const {x,y,z,index,size}=group
       group.depth=m[6]*x+m[7]*y+m[8]*z
       const scale=r/(1-.12*group.depth)
       group.u=cx+scale*(m[0]*x+m[1]*y+m[2]*z)
       group.v=cy+scale*(m[3]*x+m[4]*y+m[5]*z)
       if(group.count<3)continue
       const radius=scale*size*1.16,ink=tint(index),hot=groupHover===index
       const pool=c.createRadialGradient(group.u,group.v,0,group.u,group.v,radius*1.35)
       pool.addColorStop(0,ink+(hot?'55':'19'));pool.addColorStop(1,ink+'00')
       c.fillStyle=pool;c.fillRect(group.u-radius*1.4,group.v-radius*1.4,radius*2.8,radius*2.8)
       c.strokeStyle=ink;c.lineWidth=hot?1.45:.72;c.globalAlpha=hot?.9:.145+.11*group.depth
       const angle=.15*t+index*1.33
       for(let i=0;i<3;i++){
         const f=angle+i*TAU/3
         c.beginPath();c.arc(group.u,group.v,radius,f,f+1.45);c.stroke()
       }
       c.globalAlpha=1
     }
   }
   for(const d of model.dots){
     let depth=m[6]*d.x+m[7]*d.y+m[8]*d.z
     const fov=1/(1-.12*depth)
     let a=(m[0]*d.x+m[1]*d.y+m[2]*d.z)*fov,b=(m[3]*d.x+m[4]*d.y+m[5]*d.z)*fov
     if(model.trace&&d.step){a=d.x;b=d.y;depth=.9}
     if(anim){
       const p=pos.get(d.node.id)
       if(p){a+=(p[0]-a)*anim**3;b+=(p[1]-b)*anim**3;depth+=(p[2]-depth)*anim**3}
     }
     d.u=cx+a*r;d.v=cy+b*r;d.d=depth
   }
   if(!anim&&pos.size)pos.clear()
   const hit=model.byId.get(hover),neigh=hit?new Set(hit.node.neighbors):null
   const edgeAlpha=Math.min(.27,4.6/Math.sqrt(model.edges.length+4))
   c.lineCap='round'
   for(const e of model.edges){
     const {a,b,phase}=e,hot=!!hit&&(a===hit||b===hit)
     const dx=b.u-a.u,dy=b.v-a.v,bend=(phase-.5)*.43
     const mx=(a.u+b.u)*.5-dy*bend,my=(a.v+b.v)*.5+dx*bend
     const intensity=hot||e.path?1:hit?.23:1
     const local=a.node.region===b.node.region
     const accent=phase<.087||model.main===a.node.id||model.main===b.node.id
     const strength=model.filtered?state.selection?3.2:1:local?1.04:accent?1.52:.68
     const alpha=e.path?.98:hot?.94:clamp(edgeAlpha*(1.16+.42*(a.d+b.d))*strength*intensity,.014,.64)
     const width=e.path?1.9:hot?1.45:accent?1.02:local?.73:.62
     c.beginPath();c.moveTo(a.u,a.v);c.quadraticCurveTo(mx,my,b.u,b.v)
     if(accent||hot||e.path){
       c.lineWidth=width*4.5;c.globalAlpha=alpha*.16*prefs.glow;c.strokeStyle='#006aff';c.stroke()
     }
     c.strokeStyle=e.path?'#9bfaff':hot?'#ceffff':state.selection?color(b):accent?'#47cbff':'#2388ff'
     c.lineWidth=width;c.globalAlpha=alpha;c.stroke()
     if((phase<Math.min(.07,31/Math.max(1,model.edges.length))||hot)&&!model.trace&&spin&&(!hit||hot)){
       const q=(t*(.155+phase*.11)+phase*23)%1,o=1-q
       const x=o*o*a.u+2*o*q*mx+q*q*b.u,y=o*o*a.v+2*o*q*my+q*q*b.v
       const tail=Math.max(0,q-.048),u=1-tail
       const ex=u*u*a.u+2*u*tail*mx+tail*tail*b.u,ey=u*u*a.v+2*u*tail*my+tail*tail*b.v
       c.globalAlpha=Math.min(1,q*9,o*9)*(hot?.97:.73)
       c.strokeStyle='#57d9ff';c.lineWidth=1.1
       c.beginPath();c.moveTo(ex,ey);c.lineTo(x,y);c.stroke()
       c.drawImage(sprite('#49ceff'),x-6,y-6,12,12)
     }
   }
   const baseline=clamp(1.22-Math.sqrt(model.dots.length)*.014,.65,1)
   model.dots.sort((a,b)=>a.d-b.d)
   for(const d of model.dots){
     const isCore=d.node.id===model.main&&!model.trace
     if(d.step||isCore||hit===d)continue
     const lit=d.bright||state.tracing
     if(!lit&&model.trace)continue
     let size=(1.7+d.rank*2.75)*(1+d.d*.39)*baseline*clamp(Math.sqrt(zoom),.9,1.85)
     const close=neigh?.has(d.node.id)
     if(close||model.filtered&&lit)size*=1.23
     c.globalAlpha=close?1:!lit?.10:hit?.32:clamp(.82+d.d*.53+.06*Math.sin(t*1.9+d.seed*147),.28,1)
     if(groupHover>=0&&groupHover!==d.node.region)c.globalAlpha*=.22
     const crowd=clamp(Math.sqrt(100/(g.groups[d.node.region]?.count||1)),.66,1)
     const a=size*(model.filtered?4.65:3.55*crowd)
     c.drawImage(sprite(color(d)),d.u-a,d.v-a,a*2,a*2)
   }
   c.globalAlpha=1
   const core=model.byId.get(model.main||'')
   if(core&&!model.trace&&core.bright)mark(core,0)
   if(model.trace)for(const id of state.path){const d=model.byId.get(id);if(d)mark(d,d.step)}
   if(hit&&!hit.step&&hit!==core)mark(hit,0)
   if(prefs.labels&&!state.quiet&&!state.isolated&&!hit&&anim<.4&&r>85){
     if(!model.filtered&&model.groups.length>1&&ui.filterGroup)clusterLabels()
     else captions()
   }
   if(rotating||anim||(ball.moving&&!pointers.size&&!hover&&groupHover<0))request()
 }
 function hitDim(){return model.filtered?.47:hover?.54:groupHover!==-1?.68:1}
 function clusterLabels(){drawLabels(c,model.groups,chips,groupHover,tint,w,h,cx,cy,r)}
 function mark(d:Dot,step:number){
   const x=d.u,y=d.v
   c.save();c.translate(x,y)
   if(step){
     c.fillStyle='#041020';c.strokeStyle='#6ee3ff';c.lineWidth=1.1
     c.beginPath();c.arc(0,0,11,0,TAU);c.fill();c.stroke()
     c.fillStyle='#c2f8ff';c.font='bold 11px monospace';c.textAlign='center';c.textBaseline='middle';c.fillText(String(step),0,1)
   }else{
     c.drawImage(sprite(color(d)),-20,-20,40,40)
   }
   c.restore()
 }
 function captions(){
   const used:number[][]=[]
   const cap=w<660?2:w<1000?4:6
   const main=model.byId.get(model.main||'')
   const list=model.trace?state.path.map(id=>model.byId.get(id)!):[main,...model.labels.slice(0,24)]
   c.save();c.font='500 11.5px system-ui, sans-serif';c.textBaseline='middle'
   for(const d of list){
     if(!d||!d.bright||d===main&&used.length&&!d.step||(!d.step&&d!==main&&d.d<-.22))continue
     if(used.length>=cap)break
     const dir=d.u>=cx?1:-1,spacing=d===main&&!d.step?28:19,limit=w<650?14:23
     const title=d.node.title.length>limit?d.node.title.slice(0,limit-1)+'…':d.node.title
     const length=c.measureText(title).width+14
     const x=d.u+(dir>0?spacing:-spacing-length),y=d.v-(d===main&&!d.step?28:16)
     if(y<72||y>h-74||x<12||x+length>w-12||x<176&&y>h-277&&w>900)continue
     if(used.some(([a,b,l])=>x<a+l+12&&x+length>a-12&&Math.abs(y-b)<30))continue
     used.push([x,y,length])
     c.strokeStyle='#68c8f5a0';c.lineWidth=.75;c.beginPath();c.moveTo(d.u+dir*7,d.v-6);c.lineTo(x+(dir>0?0:length),y);c.stroke()
     c.fillStyle='#051423e3';c.beginPath();c.roundRect(x,y-10,length,20,4);c.fill()
     c.fillStyle=d===main?'#ccfaff':'#c6e3f6';c.fillText(title,x+7,y+.5)
   }
   c.restore()
 }
 function request(){if(!raf&&!dead&&visible&&!doc.hidden&&w&&h)raf=win.requestAnimationFrame(frame)}
 function invalidate(){dirty=true;request()}
 function pick(x:number,y:number,touch=false){
   let best='',score=touch?19:11
   for(const d of model.dots){
     if(!d.bright&&!state.tracing)continue
     const dist=Math.hypot(x-d.u,y-d.v)-d.d*1.65-(d.step?3:0)
     if(dist<score){score=dist;best=d.node.id}
   }
   return best
 }
 function clearHover(){
   canvas.classList.remove('aro-over-target')
   if(hover||groupHover>=0){hover='';groupHover=-1;ui.hover(null,0,0);invalidate()}
 }
 const pointers=new Map<number,{x:number;y:number}>()
 let dragged=false,x0=0,y0=0,press='',prev='',then=0,prevX=0,prevY=0
 const point=(ev:PointerEvent)=>{const rect=canvas.getBoundingClientRect();return {x:ev.clientX-rect.left,y:ev.clientY-rect.top}}
 const span=()=>{const [a,b]=Array.from(pointers.values());return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
 function magnify(f:number){zoom=clamp(zoom*f,.52,4.3);clearHover();invalidate()}
 canvas.onpointerdown=e=>{
   if(e.button!==0)return
   const p=point(e);pointers.set(e.pointerId,p);dragged=pointers.size>1
   ball.start(e.timeStamp)
   x0=p.x;y0=p.y;press=pick(p.x,p.y,e.pointerType==='touch')
   groupPress=chipAt(p.x,p.y)
   canvas.setPointerCapture(e.pointerId);clearHover()
 }
 canvas.onpointermove=e=>{
   const p=point(e),prior=pointers.get(e.pointerId)
   if(prior){
     const old=pointers.size>=2?span():0;pointers.set(e.pointerId,p)
     if(old){magnify(span()/old);dragged=true;return}
     if(!dragged&&Math.hypot(p.x-x0,p.y-y0)<4)return
     dragged=true
     const rad=Math.max(48,r)
     ball.drag((prior.x-cx)/rad,(prior.y-cy)/rad,(p.x-cx)/rad,(p.y-cy)/rad,e.timeStamp)
     invalidate();return
   }
   if(e.pointerType==='touch'||ball.moving)return
   const tag=chipAt(p.x,p.y),next=tag<0?pick(p.x,p.y):''
   if(next!==hover||groupHover!==tag){
     groupHover=tag;hover=next
     canvas.classList.toggle('aro-over-target',Boolean(hover)||tag>=0)
     invalidate()
   }
   ui.hover(hover||null,p.x,p.y)
 }
 canvas.onpointerup=e=>{
   if(!pointers.has(e.pointerId))return
   pointers.delete(e.pointerId);invalidate()
   ball.release(e.timeStamp,reduced.matches||!dragged||pointers.size>0)
   const p=point(e),now=win.performance.now()
   if(dragged||Math.hypot(p.x-x0,p.y-y0)>5){prev='';return}
   if(groupPress>=0){prev='';ui.filterGroup?.(groupPress);return}
   if(prev&&now-then<335&&Math.hypot(p.x-prevX,p.y-prevY)<6&&prev===state.selection&&!state.tracing){
     open(prev,true);prev='';return
   }
   if(!press){prev='';return}
   if(e.metaKey||e.ctrlKey){open(press,true);prev='';return}
   prev=state.tracing?'':press;then=now;prevX=p.x;prevY=p.y;ui.select(press)
 }
 canvas.onpointercancel=e=>{pointers.delete(e.pointerId);ball.stop();prev='';invalidate()}
 canvas.onpointerleave=clearHover
 canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-200,200)*.0016))}
 const onVisible=()=>{last=0;ball.stop();invalidate()}
 const onMotion=()=>{
   if(reduced.matches){anim=0;pos.clear()}
   onVisible()
 }
 reduced.addEventListener?.('change',onMotion)
 const resize=new win.ResizeObserver(measure);resize.observe(stage)
 const observer=new win.IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)onVisible()})
 observer.observe(canvas);doc.addEventListener('visibilitychange',onVisible)
 measure()
 return {
   display(next:DisplayState){
     const changed=state.selection!==next.selection||next.path.length!==state.path.length
     if(changed){ball.reset();zoom=1}
     state={...next,path:[...next.path]};rebuild()
   },
   update(next:Graph){g=next;prev='';rebuild()},
   reset(){ball.reset();zoom=1;prev='';clearHover();invalidate()},
   spin(on:boolean){prefs.autoRotate=on;if(!on)ball.stop();invalidate()},zoom:magnify,
   applyOptions(next:OrbOptions){
     const before=prefs
     prefs=normalize(next)
     state.palette=prefs.palette
     if(before.autoRotate&&!prefs.autoRotate)ball.stop()
     if(before.glow!==prefs.glow)sprites.clear()
     if(!prefs.labels){
       chips.length=0;groupPress=-1
       if(groupHover>=0)clearHover()
     }
     invalidate()
   },
   destroy(){
     dead=true;win.cancelAnimationFrame(raf);resize.disconnect();observer.disconnect()
     doc.removeEventListener('visibilitychange',onVisible)
     reduced.removeEventListener?.('change',onMotion)
     pointers.clear();sprites.clear();plasma.destroy();canvas.remove();canvas.width=canvas.height=1
   }
 }
}
