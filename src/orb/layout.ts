import type {Graph,NoteNode,DisplayState} from './contract'
const tau=Math.PI*2
export function hash(s:string){
  let h=2166136261
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)
  return (h>>>0)/4294967296
}
export type Dot={node:NoteNode,seed:number,x:number,y:number,z:number,u:number,v:number,d:number,bright:boolean,rank:number,step:number}
export type Wire={a:Dot;b:Dot;phase:number;path:boolean}
export type Cluster={index:number;name:string;count:number;x:number;y:number;z:number;size:number;u:number;v:number;depth:number}
// Large groups get evenly spaced orbital sectors. Smaller groups occupy the
// opposite hemisphere or gaps in the first layer. All centers are world-space.
function centers(g:Graph):Cluster[]{
 const ordered=g.groups.map((gr,index)=>({...gr,index})).sort((a,b)=>b.count-a.count||a.index-b.index)
 const major=Math.min(6,ordered.length),max=Math.max(1,ordered[0]?.count||1)
 return ordered.map((gr,j)=>{
   const band=j<major?0:j<12?1:j<18?2:3
   const angle=j<major?j*tau/major-.72:
      j<12?(j-6+.49)*tau/6-.72:j<18?(j-12+.36)*tau/6-.72:j*2.399963
   const radius=band===0?.648:band===1?.798:band===2?.41:.44+.43*hash(gr.name)
   const z=band===0?(j%2?-.32:.33):band===1?(j%2?.17:-.16):band===2?(j%2?.65:-.65):.38*Math.sin(j*1.22)
   const size=(band===0?.116+.154*Math.pow(gr.count/max,.31):band===1?.128:band===2?.097:.072)
     *(gr.count===1?.5:1)
   return {...gr,x:radius*Math.cos(angle),y:radius*Math.sin(angle),z,size,u:0,v:0,depth:0}
 })
}
export function layout(g:Graph,state:DisplayState){
  const path=new Map(state.path.map((id,i)=>[id,i+1]))
  const focus=state.selection?g.byId.get(state.selection):undefined
  const main=focus?.id||g.home,trace=path.size>1
  const nearby=new Set(focus?.neighbors||[])
  const filtered=state.region!==null||state.isolated||!!focus
  const visible=(n:NoteNode)=>trace?path.has(n.id):focus?nearby.has(n.id)||main===n.id:
    state.isolated?!n.degree:state.region===null||n.region===state.region
  const scores=new Map<string,number>()
  for(const n of g.nodes)scores.set(n.id,(path.has(n.id)?1e8:0)+(n.id===main?1e7:0)+(visible(n)?1e6:0)+Math.log2(n.degree+1)+hash(n.id)*2)
  const rows=[...g.nodes].sort((a,b)=>scores.get(b.id)!-scores.get(a.id)!).slice(0,Math.max(1800,path.size))
  const dots:Dot[]=[],byId=new Map<string,Dot>()
  const groups=centers(g),centersByRegion=new Map(groups.map(c=>[c.index,c]))
  const sizes=new Map<number,number>(),seen=new Map<number,number>()
  for(const n of rows)sizes.set(n.region,(sizes.get(n.region)||0)+1)
  rows.sort((a,b)=>a.region-b.region||b.degree-a.degree||hash(a.id)-hash(b.id))
  const count=rows.length, max=Math.max(1,...rows.slice(0,10000).map(n=>n.degree))
  const totalNear=rows.filter(n=>nearby.has(n.id)).length
  const totalFilter=rows.filter(visible).length
  let j=0,k=0
  for(let i=0;i<count;i++){
    const node=rows[i],id=node.id,seed=hash(id),rank=Math.log1p(node.degree)/Math.log1p(max)
    const cluster=centersByRegion.get(node.region)!
    const ix=seen.get(node.region)||0,sz=sizes.get(node.region)!
    seen.set(node.region,ix+1)
    const phi=ix*2.399963+node.region+.15*seed
    const dist=cluster.size*Math.sqrt(ix/sz)*(1+.1*Math.sin(ix*4.4))
    let x=cluster.x+dist*Math.cos(phi),y=cluster.y+dist*Math.sin(phi)
    let z=cluster.z+cluster.size*(hash(id+'depth')-.5)*1.65
    const step=path.get(id)||0,bright=visible(node)
    if((state.region!==null||state.isolated||groups.length===1)&&bright&&!focus){
      const h=1-2*(k+.5)/Math.max(totalFilter,1),a=k*2.39996
      const dist=.47+.46*hash('!'+id),w=dist*Math.sqrt(1-h*h)
      x=w*Math.cos(a);y=w*Math.sin(a);z=h*dist;k++
    }
    if(id===main&&!trace){x=y=z=0}
    else if(focus&&bright&&!trace){
      const a=-1.31+(totalNear<=9?tau*j/totalNear:2.39996*j)
      const radius=totalNear<=9?.61+.09*Math.sin(j*2.6):.28+.66*Math.sqrt((j+.35)/totalNear)
      x=Math.cos(a)*radius;y=Math.sin(a)*radius;z=.21*Math.sin(3*a);j++
    }
    if(trace&&step){
      const f=(step-1)/(path.size-1),a=-2.82+f*4.75
      x=.7*Math.cos(a); y=.7*Math.sin(a);z=0
    }
    const dot={node,x,y,z,seed,rank,step,bright,u:0,v:0,d:0}
    dots.push(dot);byId.set(id,dot)
  }
  const edges:Wire[]=[], visited=new Set<string>()
  const add=(start:string,end:string,isPath:boolean)=>{
    const a=byId.get(start),b=byId.get(end)
    if(!a||!b)return
    const key=start<end?start+'\0'+end:end+'\0'+start
    if(visited.has(key))return
    visited.add(key);edges.push({a,b,phase:hash(key),path:isPath})
  }
  if(trace)for(let i=1;i<state.path.length;i++)add(state.path[i-1],state.path[i],true)
  // Guarantee an active note's visible neighborhood, even when background edges are sampled.
  if(focus&&!trace)for(const neighbor of focus.neighbors)add(focus.id,neighbor,false)
  if(!trace){
    const stride=Math.max(1,Math.ceil(g.edges.length/8500))
    for(let k=0;k<g.edges.length&&edges.length<3000;k+=stride){
      const [a,b]=g.edges[k]
      if(filtered&&!byId.get(a)?.bright&&!byId.get(b)?.bright)continue
      if(focus&&a!==focus.id&&b!==focus.id)continue
      add(a,b,false)
    }
  }
  const labels=dots.filter(d=>d.bright&&d.node.degree>0).sort((a,b)=>b.rank-a.rank)
  return {dots,edges,main,filtered,trace,byId,labels,groups:groups.filter(c=>sizes.has(c.index))}
}
