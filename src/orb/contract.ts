export const ice=['#4cddff','#5d9bff','#9dfaff','#449bff','#74c7ff','#45f2ee','#97aaff','#6ab8ff']
export interface NoteNode {id:string; title:string; region:number; incoming:string[]; outgoing:string[]; neighbors:string[]; degree:number; mtime:number}
export interface Graph {
 home:string|null;
 groups:{name:string;color:string;count:number}[];
 nodes:NoteNode[];
 byId:Map<string,NoteNode>;
 edges:[string,string][];
 search(query:string,limit?:number):NoteNode[];
 shortestPath(start:string,end:string):string[];
}
export interface OrbOptions {
 palette:'ember'|'folders';
 autoRotate:boolean;
 speed:number; // 0.25–2 times the original rotation speed
 labels:boolean;
 glow:number; // 0–1.5 times the original glow
}
export const ORB_DEFAULTS:OrbOptions = {palette:'ember',autoRotate:true,speed:1,labels:true,glow:1}
export interface DisplayState {selection:string|null; region:number|null; isolated:boolean; path:string[]; tracing?:boolean; palette:OrbOptions['palette']; panel?:boolean; quiet?:boolean}
export interface ViewControls {
 open:(id:string,newTab?:boolean)=>void;
 display:(state:DisplayState)=>void;
 reset:()=>void;
 spin:(enabled:boolean)=>void;
 onPreference?:(change:Partial<OrbOptions>)=>void;
 zoom:(factor:number)=>void;
}
export interface SurfaceUI {
 stage:HTMLElement;
 filterGroup?:(region:number)=>void;
 select:(id:string)=>void;
 hover:(id:string|null,x:number,y:number)=>void;
 update:(graph:Graph)=>void;
 applyOptions:(options:OrbOptions)=>void;
 destroy:()=>void;
}
