import {
  App, Modal, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, setIcon,
} from 'obsidian';
import { Entry, Filter, entry, findFiles, movePins, preferences, orbOptions } from './model';
import { OrbController } from './orb/main';
import { ORB_DEFAULTS, type OrbOptions } from './orb/contract';

type Destination = false | 'tab' | 'split';

function button(parent: HTMLElement, label: string, cls: string,
                click: (event: MouseEvent) => void, icon?: string) {
  const el = parent.createEl('button', { cls, attr: { type: 'button', 'aria-label': label } });
  if (icon) {
    setIcon(el, icon);
    el.title = label;
  } else el.textContent = label;
  el.addEventListener('click', click);
  return el;
}

export default class ArcRelay extends Plugin {
  prefs = preferences(null);
  panel?: RelayConsole;
  readonly orb = new OrbController(this);
  private settingsModal?: QuickSettings;

  setOrb(change: Partial<OrbOptions>) {
    this.prefs.orb = orbOptions({ ...this.prefs.orb, ...change });
    this.orb.applyOptions(this.prefs.orb);
    this.persist();
  }

  openPreferences() {
    if (this.settingsModal) return;
    this.settingsModal = new QuickSettings(this, () => { this.settingsModal = undefined; });
    this.settingsModal.open();
  }
  private saving = Promise.resolve();
  private readonly windows = new Set<Document>();

  private attach(doc: Document) {
    this.windows.add(doc);
    doc.body.classList.toggle('arc-relay-signal', this.prefs.signal);
  }

  setSignal(enabled: boolean) {
    this.prefs.signal = enabled;
    for (const doc of this.windows) doc.body.classList.toggle('arc-relay-signal', enabled);
    this.panel?.syncSignal();
    this.app.workspace.trigger('css-change');
    this.persist();
  }

  async onload() {
    this.prefs = preferences(await this.loadData());
    const workspace = this.app.workspace;
    this.attach(workspace.containerEl.ownerDocument);
    workspace.iterateAllLeaves(leaf => { this.attach(leaf.getContainer().doc); });
    this.registerEvent(workspace.on('window-open', container => this.attach(container.doc)));
    this.registerEvent(workspace.on('window-close', container => {
      if (this.panel?.contentEl.ownerDocument === container.doc) this.panel?.close();
      this.windows.delete(container.doc);
    }));
    const launch = () => {
      if (!this.panel) {
        this.panel = new RelayConsole(this);
        this.panel.open();
      }
    };
    this.addRibbonIcon('orbit', 'Open Arc Relay', launch);
    this.addCommand({ id: 'open-console', name: 'Open console', callback: launch });
    this.addCommand({
      id: 'toggle-signal', name: 'Toggle Signal workspace colors',
      callback: () => this.setSignal(!this.prefs.signal),
    });
    this.addCommand({
      id: 'toggle-pin', name: 'Toggle pin for active file',
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file) return false;
        if (!checking) {
          this.toggle(file.path);
          new Notice((this.prefs.pins.includes(file.path) ? 'Pinned ' : 'Unpinned ') + file.name);
        }
        return true;
      },
    });
    this.addSettingTab(new RelaySettings(this.app, this));
    this.addCommand({ id: 'settings', name: 'Open settings', callback: () => this.openPreferences() });
    this.orb.install();
    const vault = this.app.vault;
    this.registerEvent(vault.on('rename', (file, old) => this.move(old, file.path)));
    this.registerEvent(vault.on('delete', file => this.move(file.path)));
    this.registerEvent(vault.on('create', () => this.panel?.refresh()));
  }

  onunload() {
    this.settingsModal?.close();
    this.panel?.close();
    for (const doc of this.windows) doc.body?.classList.remove('arc-relay-signal');
    this.windows.clear();
    if (this.prefs.signal) this.app.workspace.trigger('css-change');
  }

  private move(from: string, to?: string) {
    const before = this.prefs.pins;
    const after = movePins(before, from, to);
    if (before.length !== after.length || before.some((p, i) => p !== after[i])) {
      this.prefs.pins = after;
      this.persist();
    }
    this.panel?.refresh();
  }

  toggle(path: string) {
    const pins = this.prefs.pins;
    this.prefs.pins = pins.includes(path) ? pins.filter(p => p !== path) : [path, ...pins];
    this.persist();
  }

  persist() {
    // Avoid overlapping writes from rapid toggles or multi-file moves.
    const data = { ...this.prefs };
    this.saving = this.saving.then(() => this.saveData(data))
      .catch(() => { new Notice('Arc Relay could not save preferences. Check vault permissions.'); });
  }
}

class RelayConsole extends Modal {
  private query!: HTMLInputElement;
  private signal!: HTMLButtonElement;

  syncSignal() {
    const enabled = this.relay.prefs.signal;
    this.signal.setAttribute('aria-pressed', String(enabled));
    this.signal.title = enabled ? 'Turn off Signal workspace colors' : 'Apply Signal colors to this workspace';
  }
  private context!: HTMLElement;
  private list!: HTMLElement;
  private status!: HTMLElement;
  private actions!: HTMLElement;
  private filters = new Map<Filter, HTMLButtonElement>();
  private filter: Filter = 'All';
  private index: Entry[] = [];
  private history: string[] = [];
  private linked: string[] = [];
  private overflow!: HTMLElement;
  private results: Entry[] = [];
  private cursor = 0;
  private rows: HTMLElement[] = [];
  private frame?: number;
  private readonly mod = Platform.isMacOS ? '⌘' : 'Ctrl';

  constructor(private relay: ArcRelay) {
    super(relay.app);
  }

  onOpen() {
    const { modalEl, titleEl, contentEl: body } = this;
    modalEl.addClass('arc-relay-modal');
    modalEl.setAttribute('aria-label', 'Arc Relay');
    titleEl.addClass('ar-title');
    setIcon(titleEl.createSpan({ cls: 'ar-mark' }), 'orbit');
    titleEl.createSpan({ text: 'Arc Relay' });
    titleEl.createSpan({ cls: 'ar-vault', text: this.app.vault.getName() });
    const orb = button(titleEl, 'Open Orb', 'ar-orb-launch', () => {
      this.close();
      void this.relay.orb.show();
    }, 'radar');
    orb.createSpan({ text: 'Orb' });
    this.signal = button(titleEl, 'Signal workspace colors', 'ar-signal-toggle', () => {
      this.relay.setSignal(!this.relay.prefs.signal);
    }, 'palette');
    this.signal.createSpan({ text: 'Signal' });
    button(titleEl, 'Arc Relay settings', 'ar-gear', () => this.relay.openPreferences(), 'settings');
    this.syncSignal();

    const search = body.createDiv({ cls: 'ar-search' });
    setIcon(search.createSpan(), 'search');
    this.query = search.createEl('input', {
      cls: 'ar-query', type: 'search', placeholder: 'Find a file or folder path…',
      attr: { 'aria-label': 'Search file names and paths', autocomplete: 'off', spellcheck: 'false' },
    });
    this.query.addEventListener('input', () => {
      this.cursor = 0;
      this.render();
    });
    this.query.addEventListener('keydown', event => this.key(event));
    this.context = body.createDiv({ cls: 'ar-context' });
    const group = body.createDiv({ cls: 'ar-filters' });
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Filter files');
    for (const name of ['All', 'Pinned', 'Recent', 'Edited', 'Linked'] as const) {
      this.filters.set(name, button(group, name, 'ar-filter', event => {
        this.filter = name;
        this.cursor = 0;
        this.render();
        if (event.detail && !Platform.isMobile) this.query.focus();
      }));
    }
    this.filters.get('Linked')!.title = 'Files linked from the active note';
    this.overflow = group.createSpan({ cls: 'ar-overflow' });

    this.list = body.createDiv({ cls: 'ar-list' });
    this.list.setAttribute('role', 'list');
    this.list.setAttribute('aria-label', 'File results');
    this.status = body.createDiv({ cls: 'ar-sr' });
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.actions = body.createDiv({ cls: 'ar-actions' });
    const hints = this.actions.createDiv({ cls: 'ar-hints' });
    hints.createSpan({ text: '↑↓ Select' });
    hints.createSpan({ text: '↵ Open' });
    hints.createSpan({ text: Platform.isMacOS ? '⌥ P Pin' : 'Alt P Pin' });
    for (const [label, dest, key] of [
      ['New tab', 'tab', this.mod], ['Split', 'split', 'Shift'],
    ] as const) {
      const action = button(this.actions, label, 'ar-action', () => void this.go(dest));
      action.createEl('kbd', { text: key + ' ↵' });
      action.title = label + ' · ' + key + '+Enter';
    }
    this.reindex();
    this.query.focus();
  }

  // Coalesce bulk rename/import events; never enumerate the vault per keystroke.
  refresh() {
    if (this.frame !== undefined || !this.query) return;
    this.frame = this.contentEl.ownerDocument.defaultView?.requestAnimationFrame(() => {
      this.frame = undefined;
      if (this.relay.panel === this) this.reindex();
    });
  }

  private reindex() {
    this.index = this.app.vault.getFiles().map(f => entry(f.path, f.stat.mtime))
      .sort((a, b) => b.modified - a.modified);
    this.history = this.app.workspace.getLastOpenFiles();
    const active = this.app.workspace.getActiveFile();
    this.linked = active ? Object.keys(this.app.metadataCache.resolvedLinks?.[active.path] ?? {}) : [];
    this.renderContext();
    this.render();
  }

  private renderContext() {
    const active = this.app.workspace.getActiveFile();
    this.context.empty();
    this.context.hidden = !active || !this.relay.prefs.showContext;
    if (!active || !this.relay.prefs.showContext) return;
    this.context.createSpan({ cls: 'ar-label', text: 'Active' });
    const name = this.context.createSpan({ cls: 'ar-active', text: entry(active.path, 0).title });
    name.title = active.path;
    const cache = this.app.metadataCache.getFileCache(active);
    if (active.extension === 'md' && cache) {
      const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's');
      this.context.createSpan({ cls: 'ar-meta', text:
        count(cache.headings?.length ?? 0, 'heading') + ' · ' + count(cache.links?.length ?? 0, 'link'),
      });
    }
    this.pinButton(this.context, active.path, true);
  }

  private pinButton(parent: HTMLElement, path: string, current = false) {
    const pinned = this.relay.prefs.pins.includes(path);
    const pin = button(parent, 'Pin ' + path, 'ar-pin', () => {
      this.toggle(path);
      const row = this.rows[this.cursor];
      const target = current ? this.context : row;
      (target?.querySelector<HTMLButtonElement>('.ar-pin') ?? this.query).focus();
    }, 'pin');
    pin.setAttribute('aria-pressed', String(pinned));
    pin.title = (pinned ? 'Unpin ' : 'Pin ') + path;
  }

  private toggle(path: string) {
    if (!(this.app.vault.getAbstractFileByPath(path) instanceof TFile)) {
      this.reindex();
      return;
    }
    this.relay.toggle(path);
    this.renderContext();
    this.render(path);
  }

  private render(keep?: string) {
    const { pins, limit } = this.relay.prefs;
    const matches = findFiles(this.index, pins, this.history, this.filter, this.query.value, limit + 1, this.linked);
    this.results = matches.slice(0, limit);
    this.overflow.textContent = matches.length > limit ? 'Top ' + limit + ' · type to narrow' : '';
    for (const [filter, el] of this.filters) el.setAttribute('aria-pressed', String(filter === this.filter));
    this.list.empty();
    this.actions.querySelectorAll('button').forEach(el => { el.disabled = !this.results.length; });
    this.rows = this.results.map((file, i) => {
      const row = this.list.createDiv({ cls: 'ar-row' });
      row.setAttribute('role', 'listitem');
      const select = button(row, 'Select ' + file.path, 'ar-select', () => this.select(i), 'circle');
      select.setAttribute('aria-pressed', 'false');
      select.title = 'Select for new tab or split';
      const open = button(row, 'Open ' + file.path, 'ar-open', event => {
        void this.go(event.metaKey || event.ctrlKey ? 'tab' : event.shiftKey ? 'split' : false, file);
      });
      open.textContent = '';
      open.title = file.path;
      const icon = file.path.endsWith('.md') ? 'file-text' : 'file';
      setIcon(open.createSpan({ cls: 'ar-file-icon' }), icon);
      const details = open.createSpan({ cls: 'ar-details' });
      details.createSpan({ cls: 'ar-name', text: file.title });
      details.createSpan({ cls: 'ar-folder', text: file.folder || '/' });
      open.addEventListener('focus', () => this.select(i));
      this.pinButton(row, file.path);
      return row;
    });
    if (!this.rows.length) {
      const message = !this.index.length ? 'No files in this vault yet.'
        : this.query.value.trim() ? 'No matches. Try a shorter name or another filter.'
        : this.filter === 'Pinned' ? 'Pin a file in All to keep it here.'
        : this.filter === 'Linked' ? 'No resolved outgoing links. Open a note that links to other files.'
        : 'No recent files. Try All or Edited.';
      this.list.createDiv({ cls: 'ar-empty', text: message, attr: { role: 'listitem' } });
      this.status.textContent = message;
      this.cursor = 0;
      return;
    }
    const match = this.results.findIndex(item => item.path === keep);
    this.select(match >= 0 ? match : Math.min(this.cursor, this.rows.length - 1));
  }

  private select(i: number) {
    this.rows[this.cursor]?.classList.remove('is-selected');
    this.rows[this.cursor]?.querySelector('.ar-select')?.setAttribute('aria-pressed', 'false');
    this.cursor = i;
    const row = this.rows[i];
    row.classList.add('is-selected');
    row.querySelector('.ar-select')?.setAttribute('aria-pressed', 'true');
    row.scrollIntoView({ block: 'nearest' });
    this.status.textContent = (i + 1) + ' of ' + this.rows.length + ': ' + this.results[i].path;
  }

  private key(event: KeyboardEvent) {
    if (event.isComposing || !this.results.length) return;
    const n = this.results.length;
    if (event.key === 'ArrowDown') this.select((this.cursor + 1) % n);
    else if (event.key === 'ArrowUp') this.select((this.cursor + n - 1) % n);
    else if (event.key === 'Enter') void this.go(event.metaKey || event.ctrlKey ? 'tab' : event.shiftKey ? 'split' : false);
    else if (event.altKey && !event.ctrlKey && !event.metaKey &&
      (event.code === 'KeyP' || event.key.toLowerCase() === 'p')) this.toggle(this.results[this.cursor].path);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  private async go(dest: Destination, item = this.results[this.cursor]) {
    if (!item) return;
    const file = this.app.vault.getAbstractFileByPath(item.path);
    if (!(file instanceof TFile)) {
      new Notice('File no longer available.');
      this.reindex();
      return;
    }
    this.close();
    try {
      await this.app.workspace.getLeaf(dest).openFile(file);
    } catch {
      new Notice('Could not open ' + item.path);
    }
  }

  onClose() {
    if (this.frame !== undefined) this.contentEl.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    this.relay.panel = undefined;
    this.contentEl.empty();
    this.titleEl.empty();
  }
}

type Row = { name: string; desc: string; aliases?: string[]; render: (s: Setting) => void };
function groups(relay: ArcRelay, redraw: () => void) {
  const section = (heading: string, items: Row[]) => ({ type: 'group' as const, heading, items });
  const toggle = (name: string, desc: string, read: () => boolean, save: (v: boolean) => void): Row =>
    ({ name, desc, render: s => { s.addToggle(t => t.setValue(read()).onChange(save)); } });
  const slider = (key: 'glow' | 'speed', name: string, desc: string, min: number, max: number): Row => ({
    name, desc, render: s => {
      const label = s.controlEl.createSpan({cls:'ar-setting-value'});
      const format = (value: number) => key === 'speed' ? value.toFixed(2) + '×' : Math.round(value * 100) + '%';
      label.textContent = format(relay.prefs.orb[key]);
      s.addSlider(t => t.setLimits(min, max, key === 'speed' ? 0.25 : 0.05)
        .setValue(relay.prefs.orb[key]).setDynamicTooltip().onChange(v => {
          label.textContent = format(v);
          relay.setOrb({ [key]: v });
        }));
    }
  });
  return [
    section('Workspace', [
      toggle('Signal theme', 'Apply the blue palette in light or dark mode. Switch off to return to your chosen theme.',
        () => relay.prefs.signal, v => relay.setSignal(v)),
    ]),
    section('Orb', [
      {name:'Node colors', desc:'Choose Ion blue or distinguish folders by color.', aliases:['Palette','Folders'],
        render: s => { s.addDropdown(d => d.addOptions({ember:'Ion blue', folders:'Folder colors'})
          .setValue(relay.prefs.orb.palette).onChange(v => relay.setOrb({palette:v === 'folders' ? 'folders' : 'ember'}))); }},
      toggle('Folder labels', 'Show group names on the globe.', () => relay.prefs.orb.labels, labels => relay.setOrb({labels})),
      toggle('Auto-rotate', 'Turn the globe while idle. Reduced motion on your device takes priority.',
        () => relay.prefs.orb.autoRotate, autoRotate => relay.setOrb({autoRotate})),
      slider('speed', 'Rotation speed', 'Adjust idle rotation without changing drag sensitivity.', 0.25, 2),
      slider('glow', 'Glow intensity', 'Dim the light around the network or bring it into focus.', 0, 1.5),
      {name:'Restore Orb defaults', desc:'Keep your console pins and workspace theme.', render:s => {
        s.addButton(b => b.setButtonText('Reset Orb').onClick(() => { relay.setOrb(ORB_DEFAULTS); redraw(); }));
      }},
    ]),
    section('Console', [
      toggle('Active file context', 'Show the current file, its pin, heading count and link count.',
        () => relay.prefs.showContext, v => { relay.prefs.showContext = v; relay.persist(); relay.panel?.refresh(); }),
      {name:'Maximum results', desc:'Search still covers the entire vault.', render: s => {
        s.addDropdown(d => d.addOptions({ 8: '8', 16: '16', 32: '32' }).setValue(String(relay.prefs.limit))
          .onChange(v => { relay.prefs.limit = Number(v); relay.persist(); relay.panel?.refresh(); }));
      }},
    ]),
  ];
}

function renderPreferences(root: HTMLElement, relay: ArcRelay) {
  root.empty();
  const box = root.createDiv({cls:'ar-preferences'});
  for (const group of groups(relay, () => renderPreferences(root, relay))) {
    new Setting(box).setName(group.heading).setHeading();
    for (const row of group.items) row.render(new Setting(box).setName(row.name).setDesc(row.desc));
  }
}

class QuickSettings extends Modal {
  constructor(private relay: ArcRelay, private done: () => void) { super(relay.app); }
  onOpen() {
    this.modalEl.addClass('ar-quick-settings');
    this.titleEl.setText('Arc Relay settings');
    renderPreferences(this.contentEl, this.relay);
  }
  onClose() { this.contentEl.empty(); this.done(); }
}

class RelaySettings extends PluginSettingTab {
  constructor(app: App, private relay: ArcRelay) { super(app, relay); }
  getSettingDefinitions() {
    return groups(this.relay, () => {
      const tab = this as unknown as { update?: () => void };
      if (tab.update) tab.update();
      else renderPreferences(this.containerEl, this.relay);
    });
  }
  display() { renderPreferences(this.containerEl, this.relay); }
}
