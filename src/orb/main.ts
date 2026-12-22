import {ItemView, Notice, TFile, WorkspaceLeaf} from 'obsidian'
import {buildGraph} from './graph'
import type {Graph, SurfaceUI, DisplayState} from './contract'
import {createUI} from './ui'
import {mountRenderer} from './renderer'

import type ArcRelay from '../main'
import type {OrbOptions} from './contract'

const TYPE='arc-relay-orbit'
class OrbView extends ItemView {
  private ui?: SurfaceUI
  private engine?: ReturnType<typeof mountRenderer>
  constructor(leaf:WorkspaceLeaf, private plugin:OrbController){
    super(leaf)
    this.addAction('settings','Arc Relay settings',()=>this.plugin.host.openPreferences())
  }
  getViewType(){return TYPE}
  getDisplayText(){return 'Arc Relay Orb'}
  getIcon(){return 'orbit'}
  private openNote=(id:string,newTab=true)=>{
    const f=this.app.vault.getAbstractFileByPath(id)
    if(!(f instanceof TFile)){new Notice('File no longer available.');return}
    void this.app.workspace.getLeaf(newTab?'tab':false).openFile(f).catch(()=>new Notice('Could not open file.'))
  }
  async onOpen(){
    this.closed=false
    this.contentEl.empty()
    const g=await this.plugin.snapshot()
    if(this.closed)return
    let initial:DisplayState|undefined,spin:boolean|undefined
    this.ui=createUI(this.contentEl,g,{
      open:this.openNote,
      onPreference:change=>this.plugin.host.setOrb(change),
      reset:()=>this.engine?.reset(),
      display:s=>{initial=s;this.engine?.display(s)},
      spin:x=>{spin=x;this.engine?.spin(x)},
      zoom:f=>this.engine?.zoom(f)
    },this.plugin.host.prefs.orb)
    this.engine=mountRenderer(this.ui.stage,g,this.ui,this.openNote,this.plugin.host.prefs.orb)
    if(initial)this.engine.display(initial)
    if(spin!==undefined)this.engine.spin(spin)
  }
  options(options:OrbOptions){this.engine?.applyOptions(options);this.ui?.applyOptions(options)}
  private closed=false
  refresh(g:Graph){this.engine?.update(g);this.ui?.update(g)}
  select(id:string){this.ui?.select(id)}
  async onClose(){this.closed=true;this.engine?.destroy();this.ui?.destroy();this.engine=undefined;this.ui=undefined}
}
export class OrbController {
  constructor(readonly host:ArcRelay){}
  private get app(){return this.host.app}
  private disposed=false
  applyOptions(options:OrbOptions){
    for(const leaf of this.app.workspace.getLeavesOfType(TYPE)){
      if(leaf.view instanceof OrbView)leaf.view.options(options)
    }
  }
  private links=new Map<ItemView,HTMLElement>()
  private attachToGraph=()=>{
    if(this.disposed)return
    const views=new Set(this.app.workspace.getLeavesOfType('graph').map(l=>l.view))
    for(const [v,el] of this.links)if(!views.has(v)){el.remove();this.links.delete(v)}
    for(const view of views){
      if(!(view instanceof ItemView)||this.links.has(view))continue
      const action=view.addAction('radar','Open Arc Relay Orb',()=>{void this.show()})
      action.classList.add('aro-graph-action')
      this.links.set(view,action)
    }
  }
  private version=0
  private timer?:number
  async snapshot():Promise<Graph>{
    // Read only the optional native path color rules. Do not modify the native graph.
    let rules: {query:string;color:{rgb:number}}[]=[]
    try{
      const raw:unknown=JSON.parse(await this.app.vault.adapter.read(this.app.vault.configDir+'/graph.json'))
      if(raw && typeof raw==='object' && 'colorGroups' in raw && Array.isArray(raw.colorGroups)){
        const groups:unknown[]=raw.colorGroups
        for(const rule of groups){
          if(!rule || typeof rule!=='object' || !('query' in rule) || typeof rule.query!=='string' || !('color' in rule))continue
          const color=rule.color
          if(color && typeof color==='object' && 'rgb' in color && typeof color.rgb==='number'){
            rules.push({query:rule.query,color:{rgb:color.rgb}})
          }
        }
      }
    }catch{ /* A new vault may not have a graph configuration. */ }
    return buildGraph(this.app,rules)
  }
  private schedule=()=>{
    const version=++this.version
    if(this.timer!==undefined)window.clearTimeout(this.timer)
    if(!this.app.workspace.getLeavesOfType(TYPE).length)return
    this.timer=window.setTimeout(()=>{
      this.timer=undefined
      void this.snapshot().then(g=>{
        if(this.version!==version)return
        for(const l of this.app.workspace.getLeavesOfType(TYPE))if(l.view instanceof OrbView)l.view.refresh(g)
      })
    },450)
  }
  async show(id?:string){
    const ws=this.app.workspace
    let leaf=ws.getLeavesOfType(TYPE)[0]
    if(!leaf){leaf=ws.getLeaf('tab');await leaf.setViewState({type:TYPE,active:true})}
    await ws.revealLeaf(leaf)
    if(id&&leaf.view instanceof OrbView)leaf.view.select(id)
  }
  install(){
    this.host.registerView(TYPE,leaf=>new OrbView(leaf,this))
    this.app.workspace.onLayoutReady(this.attachToGraph)
    this.host.registerEvent(this.app.workspace.on('layout-change',this.attachToGraph))
    this.host.registerEvent(this.app.workspace.on('active-leaf-change',this.attachToGraph))
    this.host.register(()=>{for(const el of this.links.values())el.remove();this.links.clear()})
    this.host.addRibbonIcon('radar','Open Arc Relay Orb',()=>{void this.show()})
    this.host.addCommand({id:'open-orb',name:'Open Orb',callback:()=>{void this.show()}})
    this.host.addCommand({id:'locate',name:'Locate active note in Orb',checkCallback:checking=>{
      const f=this.app.workspace.getActiveFile()
      if(!f||f.extension!=='md')return false
      if(!checking)void this.show(f.path)
      return true
    }})
    this.host.addCommand({id:'refresh',name:'Refresh graph colors and links',callback:this.schedule})
    this.host.registerEvent(this.app.metadataCache.on('resolved',this.schedule))
    this.host.registerEvent(this.app.metadataCache.on('changed',this.schedule))
    this.host.registerEvent(this.app.vault.on('rename',this.schedule))
    this.host.registerEvent(this.app.vault.on('create',this.schedule))
    this.host.registerEvent(this.app.vault.on('delete',this.schedule))
    this.host.register(()=>{this.disposed=true;this.version++;if(this.timer!==undefined)window.clearTimeout(this.timer)})
  }
}
