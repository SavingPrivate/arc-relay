import { setIcon } from 'obsidian';
import { ice, ORB_DEFAULTS } from './contract';
import type { DisplayState, Graph, NoteNode, OrbOptions, SurfaceUI, ViewControls } from './contract';

let serial = 0;
export function createUI(root: HTMLElement, graph: Graph, controls: ViewControls, options: OrbOptions = ORB_DEFAULTS): SurfaceUI {
  const doc = root.ownerDocument, uid = 'aro-results-' + ++serial;
  function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = '', value?: string) {
    const node = doc.createElement(tag);
    if (cls) node.className = 'aro-' + cls;
    if (value !== undefined) node.textContent = value;
    parent.append(node);
    return node;
  }
  function row(parent: HTMLElement, cls: string, value?: string) { return el(parent, 'div', cls, value); }
  function icon(parent: HTMLElement, name: string) { const span = el(parent, 'span', 'icon'); span.setAttribute('aria-hidden','true'); setIcon(span, name); }
  function button(parent: HTMLElement, name: string, symbol: string, action: () => void, cls = 'tool', label = '') {
    const item = el(parent, 'button', cls);
    item.type = 'button';
    item.setAttribute('aria-label', name);
    item.title = name;
    if (symbol) icon(item, symbol);
    if (label) el(item, 'span', 'label', label);
    item.onclick = action;
    return item;
  }
  function pressed(item: HTMLElement, yes: boolean) { item.setAttribute('aria-pressed', String(yes)); }

  function dot(parent: HTMLElement, region: number) {
    const light = el(parent, 'span', 'dot');
    light.dataset.region = String(region);
    light.style.color = state.palette==='folders' ? graph.groups[region]?.color || '#69def7' : ice[region%ice.length];
  }
  const state: DisplayState = { selection:null, region:null, isolated:false, path:[], palette:options.palette, quiet:false };
  const reduced = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let spinning = options.autoRotate;
  let trace = false, error = '', tab = 'All', active = 0, folded = false, expanded = false;
  let matches: NoteNode[] = [], isolated: NoteNode[] = [], history: string[] = [];
  let labels: string[] = [];
  // Prefixes are stripped from folder labels by the graph. Reveal the path
  // only for collisions, e.g. "10 Work" vs "20 Work" or Root/ vs vault root.
  function folderLabels(data: Graph) {
    const counts = new Map<string,number>();
    for(const {name} of data.groups) counts.set(name,(counts.get(name) || 0)+1);
    const examples = new Map<number,string>();
    for(const n of data.nodes) if(!examples.has(n.region)) examples.set(n.region,n.id);
    return data.groups.map(({name},index)=>{
      if(counts.get(name)===1) return name;
      const parts = (examples.get(index) || '').split('/');
      parts.pop();
      if(!parts.length) return 'Vault root';
      const match = parts.map(s=>s.replace(/^\d+[\s._–—-]+/,'').trim() || s).lastIndexOf(name);
      return parts.slice(0,match<0 ? 1 : match+1).join('/');
    });
  }
  const shell = row(root,'shell');
  shell.tabIndex = -1;
  const stage = row(shell,'stage');
  const empty = row(shell,'empty','No notes yet. Add a Markdown note to this vault to begin.');
  const tooltip = row(shell,'tip');
  tooltip.hidden = true;
  const header = row(shell,'header');
  const brand = row(header,'brand');
  const mark = doc.createElementNS('http://www.w3.org/2000/svg','svg');
  mark.setAttribute('viewBox','0 0 44 44');
  mark.setAttribute('aria-hidden','true');
  function glyph(tag: 'circle'|'ellipse', attrs:Record<string,number|string>) {
    const piece = doc.createElementNS(mark.namespaceURI, tag);
    for(const [k,v] of Object.entries(attrs)) piece.setAttribute(k,String(v));
    mark.append(piece);
  }
  const orbit = {cx:22, cy:22, stroke:'currentColor', fill:'none','stroke-width':1.45};
  glyph('circle',{...orbit,r:15.4});
  glyph('ellipse',{...orbit,rx:22.6,ry:6.1,transform:'rotate(-38 22 22)'});
  glyph('circle',{cx:22,cy:22,r:3.5,fill:'currentColor'});
  glyph('circle',{cx:15.1,cy:8.25,r:2.2,fill:'currentColor'});
  brand.append(mark);
  const identity = row(brand,'identity');
  row(identity,'name','Arc Relay');
  const stats = row(identity,'stats');
  const search = row(header,'search');
  icon(search,'search');
  const input = el(search,'input','query');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-controls',uid);
  const shortcut = el(search,'span','shortcut','/');
  shortcut.setAttribute('aria-hidden','true');
  input.setAttribute('aria-keyshortcuts','/');
  input.title = 'Search by name, folder path or alias';
  const dismiss = button(search,'Clear search','x',()=>{ cancelTrace(); input.focus(); });
  const results = row(search,'results');
  results.id = uid;
  results.setAttribute('role','listbox');
  results.setAttribute('aria-label','Matching notes');

  const palettes = row(header,'palettes');
  palettes.setAttribute('role','group');
  palettes.setAttribute('aria-label','Node colors');
  function setPalette(mode: OrbOptions['palette']) {
    if(state.palette === mode) return;
    state.palette = mode;
    shell.querySelectorAll<HTMLElement>('.aro-dot').forEach(d=>{
      const i=Number(d.dataset.region);
      d.style.color=mode==='folders'?graph.groups[i]?.color || '#69def7':ice[i%ice.length];
    });
    display();
  }
  for(const [mode,label] of [['ember','Ion'],['folders','Folders']] as const) {
    const btn = button(palettes,label,'',()=>{
      if(state.palette === mode) return;
      setPalette(mode);
      controls.onPreference?.({palette:mode});
    },'mode');
    btn.dataset.mode = mode;
    el(btn,'span','swatch');
    el(btn,'span','label',label);
    btn.title = mode==='ember' ? 'Ion' : 'Color notes by folder';
  }

  const legend = row(shell,'legend');
  const toggle = button(legend,'Filter by folder','list-filter',()=>showLegend(!legend.classList.contains('aro-visible')),'toggle','Filters');
  const tray = row(legend,'tray');
  tray.id = uid+'-tray';
  toggle.setAttribute('aria-controls',tray.id);
  function showLegend(show:boolean) {
    legend.classList.toggle('aro-visible',show);
    toggle.setAttribute('aria-expanded',String(show));
  }
  showLegend(false);
  tray.setAttribute('role','group');
  tray.setAttribute('aria-label','Filter by folder');
  const caption = row(tray,'caption','Folders');
  const filters = row(tray,'filters');
  const more = button(tray,'Show more folders','chevron-down',()=>{
    expanded = !expanded;
    drawFilters();
    if(!expanded) filters.scrollTop = 0;
  },'more','Show more');
  const lonely = button(tray,'Find isolated notes','circle-dashed',()=>filter(null,!state.isolated),'lonely','Isolated notes');
  const count = el(lonely,'span','counter');
  function drawFilters() {
    const groups = graph.groups.map((group,index)=>({...group,index})).sort((a,b)=>b.count-a.count);
    const limit = 6;
    filters.replaceChildren();
    const visible = expanded ? groups : groups.slice(0,limit);
    if(!expanded && state.region!==null && !visible.some(g=>g.index===state.region)) {
      const chosen = groups.find(g=>g.index===state.region);
      if(chosen) visible[visible.length-1] = chosen;
    }
    for(const {index,count} of visible) {
      const name = labels[index];
      const btn = button(filters,name,'',()=>filter(state.region===index ? null : index,false),'filter');
      dot(btn,index);
      el(btn,'span','region',name);
      el(btn,'span','counter',count.toLocaleString());
      pressed(btn,index===state.region);
    }
    caption.hidden = !groups.length;
    more.hidden = groups.length<=limit;
    more.querySelector('.aro-label')!.textContent = expanded ? 'Show fewer' : 'Show '+(groups.length-limit).toLocaleString()+' more';
    more.setAttribute('aria-expanded',String(expanded));
    more.title = expanded ? 'Show fewer folders' : 'Show more folders';
    more.setAttribute('aria-label',more.title);
    pressed(lonely,state.isolated);
    pressed(toggle,state.isolated || state.region!==null);
    count.textContent = isolated.length.toLocaleString();
  }
  const hint = row(shell,'hint');
  for (const text of ['Drag to rotate','Scroll to zoom','Click to inspect']) el(hint,'span','tiptext',text);
  const toolbar = row(shell,'tools');
  toolbar.setAttribute('role','group');
  toolbar.setAttribute('aria-label','View controls');
  const spin = button(toolbar,'Auto-rotate','orbit',()=>{
    spinning = !spinning;
    setSpin();
    controls.onPreference?.({autoRotate:spinning});
  });
  function setSpin() {
    spin.disabled = !!reduced?.matches;
    pressed(spin,spinning && !spin.disabled);
    spin.title = spin.disabled ? 'Auto-rotation paused by reduced motion' :
      spinning ? 'Pause auto-rotation' : 'Start auto-rotation';
    controls.spin(spinning && !spin.disabled);
  }
  reduced?.addEventListener?.('change',setSpin);
  setSpin();
  row(toolbar,'rule');
  button(toolbar,'Zoom out','minus',()=>controls.zoom(1/1.2));
  button(toolbar,'Zoom in','plus',()=>controls.zoom(1.2));
  button(toolbar,'Reset view','scan',()=>{ clear(); controls.reset(); });
  row(toolbar,'rule');
  const quiet = button(toolbar,'Quiet mode','eye-off',()=>setQuiet(!state.quiet));
  pressed(quiet,false);
  function setQuiet(value:boolean) {
    state.quiet = value;
    shell.classList.toggle('aro-quiet',value);
    quiet.title = value ? 'Show controls (Esc)' : 'Quiet mode';
    pressed(quiet,value);
    setIcon(quiet.querySelector<HTMLElement>('.aro-icon')!,value ? 'eye' : 'eye-off');
    showLegend(false);
    closeSearch();
    display();
  }
  const panel = el(shell,'aside','panel');
  panel.setAttribute('aria-label','Note inspector');
  const restorePanel = button(shell,'Expand inspector','panel-right-open',()=>{folded=false; render();},'restore','');
  const restoreName = el(restorePanel,'span','title');
  const live = row(shell,'live');
  live.setAttribute('role','status');

  function closeSearch() {
    results.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  }
  function resetSearch() {
    input.value = '';
    input.placeholder = trace ? 'Trace to a note' : 'Search notes';
    input.setAttribute('aria-label',input.placeholder);
    dismiss.hidden = !trace;
    shortcut.hidden = trace;
    closeSearch();
    matches = [];
    results.replaceChildren();
  }
  function cancelTrace() {
    const changed = trace;
    trace = false;
    resetSearch();
    if (changed) render();
  }
  function noteRow(parent: HTMLElement, note: NoteNode, action: () => void, prefix?: string) {
    const btn = button(parent,note.title + ' · ' + note.id,'',action,'note');
    if (prefix) el(btn,'span','number',prefix);
    dot(btn,note.region);
    const desc = row(btn,'desc');
    row(desc,'title',note.title);
    row(desc,'file',note.id);
    return btn;
  }
  function highlight(next: number) {
    if (!matches.length) return;
    results.children[active]?.setAttribute('aria-selected','false');
    active = (next + matches.length) % matches.length;
    const current = results.children[active] as HTMLElement;
    current.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',current.id);
    if(current.offsetTop<results.scrollTop) results.scrollTop=current.offsetTop;
    else if(current.offsetTop+current.offsetHeight>results.scrollTop+results.clientHeight)
      results.scrollTop=current.offsetTop+current.offsetHeight-results.clientHeight;
  }
  function query() {
    results.replaceChildren();
    const q = input.value.trim();
    dismiss.hidden = !input.value && !trace;
    shortcut.hidden = !dismiss.hidden;
    matches = [];
    closeSearch();
    if (!q) return;
    const found = graph.search(q,42).filter(n=>!trace || n.id!==state.selection);
    matches = found.slice(0,40);
    matches.forEach((n,i)=>{
      const item = noteRow(results,n,()=>select(n.id));
      item.setAttribute('role','option');
      item.setAttribute('aria-selected','false');
      item.id = uid + '-' + i;
      item.tabIndex = -1;
    });
    if (!matches.length) row(results,'message','No matching notes');
    if (found.length>40) row(results,'message','First 40 matches · Add a folder to narrow your search.');
    results.hidden = false;
    input.setAttribute('aria-expanded','true');
    highlight(0);
  }
  input.oninput = query;
  input.onfocus = query;
  // Preserve combobox focus through a pointer click, even in webviews
  // where clicking a button blurs the input without focusing the button.
  results.onmousedown = e=>{ if((e.target as HTMLElement).closest('button')) e.preventDefault(); };
  input.onkeydown = e=>{
    if (e.isComposing) return;
    if (['ArrowDown','ArrowUp','Enter'].includes(e.key)) {
      e.preventDefault(); e.stopPropagation();
      if (results.hidden) query();
      else if(e.key==='Enter') { if(matches[active]) select(matches[active].id); }
      else highlight(active+(e.key==='ArrowDown'?1:-1));
    } else if (e.key==='Tab') closeSearch();
  };

  search.addEventListener('focusout',event=>{
    if(!search.contains(event.relatedTarget as Node|null)) closeSearch();
  });
  shell.addEventListener('pointerdown',e=>{
    if(!search.contains(e.target as Node)) closeSearch();
    if(!legend.contains(e.target as Node)) showLegend(false);
    if(stage.contains(e.target as Node)) shell.focus({preventScroll:true});
  },true);
  shell.addEventListener('keydown',e=>{
    if(e.isComposing) return;
    if(e.key==='Escape') {
      e.preventDefault(); e.stopPropagation();
      if(state.quiet) setQuiet(false);
      else if(legend.classList.contains('aro-visible')) showLegend(false);
      else if(trace || input.value) cancelTrace();
      else if(e.target===input) shell.focus({preventScroll:true});
      else if(state.path.length || error) clearPath();
      else clear();
    } else if(e.key==='/' && !e.metaKey && !e.ctrlKey && !e.altKey && e.target!==input) {
      e.preventDefault(); e.stopPropagation();
      if(state.quiet) setQuiet(false);
      input.focus();
    }
  });
  function filter(region: number|null, alone:boolean) {
    history = [];
    Object.assign(state,{region,isolated:alone,selection:null,path:[]});
    folded = false; trace = false; error = '';
    showLegend(false);
    resetSearch(); render();
  }
  function clear() { filter(null,false); }
  function clearPath() {
    state.path = []; trace = false; error = '';
    resetSearch(); render();
  }
  function select(id: string, onPath = false, back = false) {
    const node = graph.byId.get(id);
    if(!node) return;
    if(state.quiet) setQuiet(false);
    folded = false;
    const viaSearch = search.contains(doc.activeElement);
    const previous = state.selection;
    error = '';
    if (trace && previous) {
      if (id === previous) { live.textContent = 'Choose another note.'; return; }
      state.path = graph.shortestPath(previous,id);
      if(!state.path.length) error = 'No link path to ' + node.id + '.';
    } else if(!onPath) state.path = [];
    trace = false;
    resetSearch();
    if(!error) {
      if (!back && previous && previous!==id) history = [...history.slice(-49), previous];
      state.selection = id;
      state.region = null; state.isolated = false;
      tab = 'All';
    }
    render();
    live.textContent = error || node.title + ', ' + node.degree + ' connections';
    if(viaSearch) panel.querySelector<HTMLButtonElement>('.aro-open')?.focus({preventScroll:true});
  }
  function list(container: HTMLElement, notes: NoteNode[], focus?: NoteNode, path = false) {
    let start = 0;
    function fill() {
      const end = Math.min(notes.length,start+60);
      for(;start<end;start++) {
        const note = notes[start];
        const item = noteRow(container,note,()=>select(note.id,path),path ? String(start+1) : undefined);
        if(path && state.selection===note.id) item.setAttribute('aria-current','step');
        if(focus) {
          const a = incoming.has(note.id), b = outgoing.has(note.id);
          icon(item,a && b ? 'arrow-left-right' : a ? 'arrow-down-left' : 'arrow-up-right');
          item.title += a && b ? ' · Mutual links' : a ? ' · Backlink' : ' · Outgoing link';
        }
      }
      if(end<notes.length) {
        const more = button(container,'Show more','',()=>{more.remove();fill();},'action','Show more');
      }
    }
    const incoming = new Set(focus?.incoming), outgoing = new Set(focus?.outgoing);
    fill();
  }
  function inspect(node?: NoteNode) {
    panel.replaceChildren();
    panel.scrollTop = 0;
    const hasFocus = !!node || state.isolated || state.region!==null;
    panel.hidden = !hasFocus || folded;
    restorePanel.hidden = !hasFocus || !folded;
    if(!hasFocus) return;
    const region = node?.region ?? state.region;
    const label = region===null ? 'Isolated notes' : labels[region];
    restoreName.textContent = node?.title || label;
    if(folded) return;
    const head = row(panel,'head');
    if(node && history.length) button(head,'Previous note','arrow-left',()=>select(history.pop()!,false,true));
    if(node) dot(head,node.region);
    row(head,'eyebrow',label);
    button(head,'Collapse inspector','chevron-down',()=>{folded=true;render();restorePanel.focus({preventScroll:true});});
    button(head,'Close inspector','x',clear);
    if(!node) {
      const notes = state.isolated ? isolated : graph.nodes.filter(n=>n.region===state.region);
      row(panel,'message',notes.length + (notes.length===1?' note':' notes') + (state.isolated ? ' with no links or backlinks' : ' in this folder'));
      list(panel,notes);
      return;
    }
    row(panel,'big',node.title);
    row(panel,'path',node.id);
    const actions = row(panel,'actions');
    button(actions,'Open note','arrow-up-right',()=>controls.open(node.id,true),'open','Open note');
    button(actions,trace?'Cancel trace':'Trace path',trace?'x':'route',()=>{
      trace = !trace; error=''; state.path = [];
      resetSearch(); render();
      if (trace) input.focus();
    },'action',trace?'Cancel':'Trace path');
    if(trace) row(panel,'message','Search or select a second note. The shortest path follows links in either direction.');
    if(error || state.path.length) {
      const line = row(panel,'line');
      const hops = state.path.length-1;
      row(line,'eyebrow',error ? 'Disconnected' : 'Shortest path · ' + hops + (hops===1?' link':' links'));
      button(line,'Clear path','x',clearPath);
      if(error) row(panel,'message',error);
      else list(panel,state.path.map(id=>graph.byId.get(id)!),undefined,true);
    }
    const tabs = row(panel,'tabs');
    const links = row(panel,'links');
    const choices:[string,string[]][] = [['All',node.neighbors],['Links',node.outgoing],['Backlinks',node.incoming]];
    for(const [name, ids] of choices) {
      const btn = button(tabs,name,'',()=>{tab=name; drawLinks();},'tab',name+' '+ids.length);
      btn.title = name==='Links' ? 'Outgoing links' : name==='All' ? 'All connected notes' : 'Incoming links';
    }
    function drawLinks() {
      const ids = choices.find(([name])=>name===tab)![1];
      choices.forEach(([name],i)=>pressed(tabs.children[i] as HTMLElement,name===tab));
      links.replaceChildren();
      if(!ids.length) row(links,'message',tab==='All' ? 'No connected notes' : 'No '+tab.toLowerCase());
      list(links,ids.map(id=>graph.byId.get(id)!),node);
    }
    drawLinks();
  }

  function display() {
    const visible = !panel.hidden && !state.quiet;
    shell.classList.toggle('aro-inspecting',visible);
    palettes.querySelectorAll('button').forEach(item=>pressed(item,state.palette===item.dataset.mode));
    controls.display({...state, panel:visible, tracing:trace, path:[...state.path]});
  }
  function render(refresh = false) {
    tooltip.hidden = true;
    const restore = panel.contains(doc.activeElement);
    const before = refresh && restore ? doc.activeElement?.getAttribute('aria-label') : null;
    const scroll = panel.scrollTop;
    const wasFilter = filters.contains(doc.activeElement);
    drawFilters();
    inspect(state.selection ? graph.byId.get(state.selection) : undefined);
    if(refresh) panel.scrollTop = scroll;
    if(restore || wasFilter) {
      const previous = before && Array.from(panel.querySelectorAll('button')).find(btn=>btn.getAttribute('aria-label')===before);
      (previous || panel.querySelector<HTMLButtonElement>('.aro-open, .aro-note') || shell).focus({preventScroll:true});
    }
    display();
  }
  function update(next:Graph) {
    const newLabels = folderLabels(next);
    if(state.region!==null) {
      // A new folder may change both sort order and display-name uniqueness.
      const member = graph.nodes.find(n=>n.region===state.region && next.byId.has(n.id));
      const index = member ? next.byId.get(member.id)!.region : newLabels.indexOf(labels[state.region]);
      state.region = index>=0 ? index : null;
    }
    graph = next;
    labels = newLabels;
    error = '';
    live.textContent = '';
    delete tooltip.dataset.note;
    const has = (id:string)=>graph.byId.has(id);
    history = history.filter(has);
    if(state.selection && !has(state.selection)) {
      state.selection = null; trace=false; error=''; state.path=[]; resetSearch();
    }
    if(state.path.length) {
      const a = state.path[0], b = state.path[state.path.length-1];
      state.path = has(a) && has(b) ? graph.shortestPath(a,b) : [];
      if(state.selection && !state.path.includes(state.selection)) state.path=[];
    }
    isolated = graph.nodes.filter(n=>n.degree===0);

    empty.hidden = !!graph.nodes.length;
    legend.hidden = !graph.nodes.length;
    const n = graph.nodes.length, m = graph.edges.length;
    stats.replaceChildren();
    el(stats,'span','stat',n.toLocaleString()+(n===1?' note':' notes'));
    el(stats,'span','stat',m.toLocaleString()+(m===1?' link':' links'));
    if(!results.hidden) query();
    render(true);
  }
  function hover(id:string|null,x:number,y:number) {
    const n = id && !state.quiet ? graph.byId.get(id) : undefined;
    tooltip.hidden = !n;
    if(!n) return;
    if(tooltip.dataset.note!==n.id || tooltip.dataset.info!==String(n.degree)) {
      tooltip.dataset.note = n.id; tooltip.dataset.info = String(n.degree);
      tooltip.replaceChildren();
      const label = row(tooltip,'line');
      dot(label,n.region); row(label,'title',n.title);
      row(tooltip,'file',n.id);
      row(tooltip,'metadata',labels[n.region]+' · '+n.degree+' connected');
    }
    tooltip.style.left = Math.max(6,Math.min(x+16,stage.clientWidth-tooltip.offsetWidth-6))+'px';
    tooltip.style.top = Math.max(6,Math.min(stage.clientHeight-tooltip.offsetHeight-6,
      y>tooltip.offsetHeight+16 ? y-tooltip.offsetHeight-12 : y+14))+'px';
  }
  resetSearch();
  update(graph);
  function applyOptions(next: OrbOptions) {
    setPalette(next.palette);
    if(spinning!==next.autoRotate) {
      spinning=next.autoRotate;
      setSpin();
    }
  }
  function destroy() {
    reduced?.removeEventListener?.('change',setSpin);
    shell.remove();
  }
  return {stage,select,filterGroup:index=>filter(index,false),hover,update,applyOptions,destroy};
}
