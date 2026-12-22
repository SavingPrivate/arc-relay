import type {Cluster} from './layout'

type Chip={x:number;y:number;b:number;group:number}
type Label={
  group:Cluster;title:string;number:string;width:number;side:number;order:number
  pos:number;half:number;x:number;y:number;pad:number;corner:number
}
const cache=new WeakMap<Cluster[],{key:string;labels:Label[]}>()
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x))
const mono='500 11px ui-monospace, monospace'

// Cache text metrics and side assignments for the lifetime of a layout. In
// particular, don't measure or truncate folder names on every spin frame.
function prepare(c:CanvasRenderingContext2D,groups:Cluster[],font:string,n:number,limit:number,vertical:boolean){
  const key=[font,n,limit,vertical].join(':')
  const old=cache.get(groups)
  if(old?.key===key)return old.labels
  // layout() returns the visible groups in descending note count.
  const labels=groups.slice(0,n).map((group,order)=>{
    c.font=mono
    const number=String(group.count),pad=Math.ceil(c.measureText(number).width)+31
    c.font=font
    let title=group.name
    if(c.measureText(title).width>limit-pad){
      const letters=Array.from(title)
      let a=0,b=letters.length
      while(a+1<b){
        const mid=(a+b)>>1
        if(c.measureText(letters.slice(0,mid).join('')+'…').width<=limit-pad)a=mid
        else b=mid
      }
      title=letters.slice(0,a).join('')+'…'
    }
    const width=Math.ceil(c.measureText(title).width)+pad
    return {group,title,number,width,order,pad,side:0,corner:0,pos:0,half:vertical?width/2:14,x:0,y:0}
  })
  cache.set(groups,{key,labels})
  return labels
}

// Fit a rail of non-overlapping intervals to their projected anchors. Retain
// their previous order until the anchors really pass, even during a slow drag.
function pack(row:Label[],lo:number,hi:number,vertical:boolean){
  row.sort((a,b)=>a.order-b.order)
  for(let i=1;i<row.length;i++){
    let j=i
    while(j>0&&row[j].pos<row[j-1].pos-14){
      const a=row[j-1];row[j-1]=row[j];row[j]=a;j--
    }
  }
  const room=hi-lo-row.reduce((sum,a)=>sum+2*a.half,0)
  const gap=clamp(room/Math.max(1,row.length-1),0,vertical?15:26)
  let edge=lo
  for(const [i,a] of row.entries()){
    a.order=i
    a.pos=Math.max(a.pos,edge+a.half)
    edge=a.pos+a.half+gap
  }
  edge=hi
  for(let i=row.length-1;i>=0;i--){
    const a=row[i]
    a.pos=Math.min(a.pos,edge-a.half)
    edge=a.pos-a.half-gap
  }
}

export function drawLabels(c:CanvasRenderingContext2D,groups:Cluster[],chips:Chip[],groupHover:number,
  tint:(region:number)=>string,w:number,h:number,cx:number,cy:number,r:number):void{
  const top=w<=695?124:94,bottom=h-84
  if(w<140||bottom<=top)return
  const compact=w<800,font='500 '+(compact?'11':'12')+'px system-ui, sans-serif'
  const vertical=h-(w<=695?183:140)>w
  // Reserve the expanded tray too. This mirrors ui.css, without reading DOM
  // geometry or forcing a synchronous style/layout flush during rotation.
  const sidebar=w>900&&h>510
  const left=sidebar?clamp(w*.022,18,34)+clamp(w*.145,155,218)+9:12
  const tray=h-clamp(h*.03,17,30)-Math.min(groups.length*27,h*.45)-(groups.length>6?115:88)
  const n=w<460?3:w<580?4:compact?5:w<1050?6:7
  const limit=vertical?clamp(Math.floor((w-34)/Math.ceil(n/2))-12,70,152):
    clamp(Math.floor((w-32)/2),69,compact?113:w<1080?126:164)
  c.save()
  c.textBaseline='middle';c.textAlign='left';c.lineJoin='round';c.lineCap='round'
  const labels=prepare(c,groups,font,n,limit,vertical)
  const rails:[Label[],Label[]]=[[],[]]
  const lo=[vertical?12:top-14,vertical?left:top-14]
  const hi=[vertical?w-12:bottom+14,vertical?w-12:bottom+14]
  const used=[0,0]
  const shell=Math.min(1.035*r,.43*Math.min(w,h-(w<=695?183:140)))
  for(const a of labels){
    const {u,v}=a.group
    if(u<0||u>w||v<top-18||v>bottom+18)continue
    const offset=vertical?v-cy:u-cx
    const preferred=a.side&&Math.abs(offset)<r*.24?a.side:offset>=0?1:-1
    a.pos=vertical?cx+(u-cx)*1.26:cy+(v-cy)*1.34
    for(const side of [preferred,-preferred]){
      const i=side===1?1:0
      if(used[i]+2*a.half>hi[i]-lo[i])continue
      if(!vertical){
        // At square aspect ratios the equator can be too wide to fit a
        // plate. Slide it to a free corner rather than over the node cloud.
        if(!a.corner||Math.abs(v-cy)>.1*r)a.corner=v>=cy?1:-1
        const margin=side<0&&a.corner>0?left:12
        const dx=Math.max(0,(side<0?cx:w-cx)-margin-a.width)
        if(dx<shell){
          const dy=14+Math.sqrt(shell*shell-dx*dx)
          a.pos=cy+a.corner*Math.max(dy,(a.pos-cy)*a.corner)
        }
      }
      a.side=side;rails[i].push(a);used[i]+=2*a.half+5
      break
    }
  }
  for(const [i,row] of rails.entries()){
    pack(row,lo[i],hi[i],vertical)
    for(const a of row){
      const {side,pos,width,group}=a,ink=tint(group.index),hot=groupHover===group.index
      const distance=Math.max(0,Math.abs(pos-(vertical?cx:cy))-a.half)
      const edge=Math.sqrt(Math.max(0,(1.12*r)**2-distance**2))
      const reach=Math.max(edge,.77*r)+20
      if(vertical){
        a.x=pos-width/2
        a.y=clamp(cy+side*(reach+12),top,bottom)
      }else{
        a.y=pos
        // Blend toward the sidebar clearance rather than jumping at its edge.
        const inset=12+(left-12)*clamp((pos-tray+52)/52,0,1)
        a.x=clamp(cx+side*reach-(side<0?width:0),inset,w-width-12)
      }
      const ex=vertical?pos:a.x+(side<0?width:0),ey=vertical?a.y-side*12:a.y
      const elbow=clamp(Math.abs(vertical?ey-group.v:ex-group.u)*.22,8,26)
      const bx=vertical?ex:ex-side*elbow,by=vertical?ey-side*elbow:ey
      const dx=bx-group.u,dy=by-group.v,d=Math.hypot(dx,dy)
      const inset=Math.min(.35,r*group.size*.28/Math.max(1,d))
      const ax=group.u+dx*inset,ay=group.v+dy*inset
      c.strokeStyle=ink;c.lineWidth=hot?1.35:.85;c.globalAlpha=hot?1:.64
      c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);c.lineTo(ex,ey);c.stroke()
      c.globalAlpha=1;c.fillStyle=ink
      c.beginPath();c.arc(ax,ay,hot?2.8:1.8,0,Math.PI*2);c.fill()
    }
  }
  // Paint all plates last so a crossing leader can never strike through text.
  for(const row of rails)for(const a of row){
    const {group,width,title,number}=a,ink=tint(group.index),hot=groupHover===group.index
    const x=Math.round(a.x)+.5,y=Math.round(a.y)+.5
    chips.push({x,y,b:width,group:group.index})
    c.globalAlpha=1;c.fillStyle=hot?'#0c3146':'#05111df5'
    c.beginPath();c.roundRect(x,y-12,width,24,4);c.fill()
    c.strokeStyle=ink;c.lineWidth=1;c.globalAlpha=hot?.95:.36;c.stroke()
    const split=x+width-a.pad+22
    c.beginPath();c.moveTo(split-6,y-5);c.lineTo(split-6,y+5);c.stroke()
    c.globalAlpha=1;c.font=font;c.fillStyle=hot?'#ffffff':'#e0f5ff'
    c.textAlign='left';c.fillText(title,x+10,y+.5)
    c.font=mono;c.fillStyle=ink;c.textAlign='right';c.fillText(number,x+width-9,y+.5)
  }
  c.restore()
}
