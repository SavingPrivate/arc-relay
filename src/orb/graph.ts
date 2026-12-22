import type { App } from 'obsidian';
import type { Graph, NoteNode } from './contract';

const palette = [
  '#ffb663', '#fa879e', '#8cdccc', '#be9afb', '#7bc9ff', '#ff8968',
  '#d3e78a', '#e992da', '#77dce6', '#fbd985', '#98aaff', '#8de5a4',
  '#ffa4bd', '#a7cde9', '#dbb594', '#d5baf7', '#a0e4df', '#f8a076',
];

type ColorRule = { query: string; color: { rgb: number } };

// Split top-level alternatives only. "OR" in a quoted name, a regular
// expression or a parenthesized condition is not a branch boundary.
function alternatives(query: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let delimiter = '';
  for (let i = 0; i < query.length; i++) {
    const ch = query[i];
    if (ch === '\\') { i++; continue; }
    if (delimiter) {
      if (ch === delimiter) delimiter = '';
      continue;
    }
    if (ch === '"' || (ch === '/' && (!i || /[\s:(]/.test(query[i - 1])))) delimiter = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (!depth && ch === 'O' && query[i + 1] === 'R' &&
      /\s/.test(query[i - 1]) && /\s/.test(query[i + 2])) {
      parts.push(query.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  parts.push(query.slice(start));
  return parts;
}

// A standalone literal folder selector can color a whole region. Ignore
// file/tag clauses, negations, regexes and folder-plus-file conditions.
function folderColors(rules: ColorRule[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const rule of rules) {
    const rgb = rule?.color?.rgb;
    if (typeof rule?.query !== 'string' || !Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) continue;
    for (const clause of alternatives(rule.query)) {
      const match = /^\s*path:\s*(?:"([^"]+)"|([^\s"()]+))\s*$/i.exec(clause);
      if (!match) continue;
      const key = (match[1] ?? match[2]).replace(/\/$/, '').normalize().toLowerCase();
      if (!key || key.startsWith('/')) continue;
      if (!colors.has(key)) colors.set(key, '#' + rgb.toString(16).padStart(6, '0'));
    }
  }
  return colors;
}

// Walk actual ancestor boundaries, most specific first. A rule for "Art"
// must not color "Articles", or create a region with no Markdown files.
function folderOf(id: string, colors: Map<string, string>): string {
  const first = id.indexOf('/');
  if (first < 0) return '';
  if (colors.size) {
    for (let i = id.lastIndexOf('/'); i > first; i = id.lastIndexOf('/', i - 1)) {
      const folder = id.slice(0, i);
      if (colors.has(folder.normalize().toLowerCase())) return folder;
    }
  }
  return id.slice(0, first);
}

function displayName(folder: string): string {
  if (!folder) return 'Root';
  const name = folder.slice(folder.lastIndexOf('/') + 1);
  return name.replace(/^\d+[\s._–—-]+/, '').trim() || name;
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

interface SearchRow {
  node: NoteNode;
  title: string;
  aliases: string[];
  text: string;
}

function search(rows: SearchRow[], query: string, limit = Infinity): NoteNode[] {
  if (!(limit > 0)) return [];
  const phrase = fold(query);
  const terms = phrase.split(/\s+/);
  // Stable buckets keep truncated results deterministic without sorting every keystroke.
  const buckets: NoteNode[][] = [[], [], [], [], [], []];
  for (const row of rows) {
    if (!terms.every(term => row.text.includes(term))) continue;
    const rank = !phrase || row.title === phrase ? 0
      : row.title.startsWith(phrase) ? 1
      : row.aliases.includes(phrase) ? 2
      : row.aliases.some(alias => alias.startsWith(phrase)) ? 3
      : row.title.includes(phrase) ? 4 : 5;
    buckets[rank].push(row.node);
  }
  return buckets.flat().slice(0, limit);
}

function shortestPath(byId: Graph['byId'], start: string, end: string): string[] {
  if (!byId.has(start) || !byId.has(end)) return [];
  if (start === end) return [start];
  const previous = new Map<string, string>([[start, start]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of byId.get(current)!.neighbors) {
      if (previous.has(next)) continue;
      previous.set(next, current);
      if (next === end) {
        const path = [end];
        for (let id = current; id !== start; id = previous.get(id)!) path.push(id);
        path.push(start);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return [];
}

/** Local snapshot: no disk reads, link guessing, body indexing or network requests. */
export function buildGraph(app: App, rules: ColorRule[] = []): Graph {
  const cache = app.metadataCache;
  const nodes: NoteNode[] = [];
  const byId: Graph['byId'] = new Map();
  const edges: Graph['edges'] = [];
  const rows: SearchRow[] = [];
  const files = app.vault.getMarkdownFiles().slice().sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  // Key by the original folder, never its display name. An actual "Root"
  // folder and notes at the vault root are separate groups.
  const colors = folderColors(rules);
  const collator = new Intl.Collator('en', { numeric: true });
  const regions = files.map(file => folderOf(file.path, colors));
  const folders = [...new Set(regions)].sort((a, b) =>
    a === b ? 0 : !a ? 1 : !b ? -1 : collator.compare(a, b));
  const indices = new Map(folders.map((folder, index) => [folder, index]));
  const groups = folders.map((folder, index) => ({
    name: displayName(folder),
    color: colors.get(folder.normalize().toLowerCase()) ?? palette[index % palette.length],
    count: 0,
  }));

  for (const [i, file] of files.entries()) {
    const id = file.path;
    const title = file.basename;
    const meta = cache.getFileCache(file);
    const fm = meta?.frontmatter;
    const properties = ['type', 'kind', 'category', 'status'].flatMap(key => strings(fm?.[key]));
    const tags = [
      ...strings(fm?.tags).flatMap(tag => tag.split(',')),
      ...strings(fm?.tag).flatMap(tag => tag.split(',')),
      ...(meta?.tags ?? []).map(item => item.tag),
    ].map(tag => tag.trim().replace(/^#/, '')).filter(Boolean);
    const aliases = [...strings(fm?.aliases), ...strings(fm?.alias)].map(fold);
    const region = indices.get(regions[i])!;
    groups[region].count++;
    const node: NoteNode = {
      id, title, region, incoming: [], outgoing: [], neighbors: [], degree: 0, mtime: file.stat.mtime,
    };
    nodes.push(node);
    byId.set(id, node);
    rows.push({
      node, title: fold(title), aliases,
      text: fold([title, id, ...aliases, ...tags.map(tag => '#' + tag), groups[region].name, ...properties].join('\n')),
    });
  }

  // The cache is keyed by resolved paths; repeated links share one positive count.
  // Iterate sources in path order so incoming arrays also have stable order.
  for (const source of nodes) {
    const links = cache.resolvedLinks[source.id];
    if (!links) continue;
    for (const id of Object.keys(links).sort()) {
      const target = byId.get(id);
      if (!target || target === source || !(links[id] > 0)) continue;
      source.outgoing.push(id);
      target.incoming.push(source.id);
      edges.push([source.id, id]);
    }
  }
  let home: NoteNode | undefined;
  let hub: NoteNode | undefined;
  for (const node of nodes) {
    node.neighbors = [...new Set([...node.incoming, ...node.outgoing])].sort();
    node.degree = node.neighbors.length;
    if (!hub || node.degree > hub.degree) hub = node;
    if (node.title.toLowerCase() === 'home' && (!home || node.id === 'Home.md')) home = node;
  }
  return {
    nodes, byId, edges, groups, home: home?.id ?? hub?.id ?? null,
    search: (query, limit) => search(rows, query, limit),
    shortestPath: (start, end) => shortestPath(byId, start, end),
  };
}
