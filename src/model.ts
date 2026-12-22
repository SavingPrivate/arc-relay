import { ORB_DEFAULTS, type OrbOptions } from './orb/contract';

export function orbOptions(raw?: Partial<OrbOptions> | null): OrbOptions {
  const value = (x: unknown, lo: number, hi: number, fallback: number) =>
    typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback;
  return {
    palette: raw?.palette === 'folders' ? 'folders' : ORB_DEFAULTS.palette,
    autoRotate: raw?.autoRotate !== false,
    labels: raw?.labels !== false,
    glow: value(raw?.glow, 0, 1.5, ORB_DEFAULTS.glow),
    speed: value(raw?.speed, 0.25, 2, ORB_DEFAULTS.speed),
  };
}

export interface Preferences {
  orb: OrbOptions;
  pins: string[];
  showContext: boolean;
  signal: boolean;
  limit: number;
}

export function preferences(raw: unknown): Preferences {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Preferences>;
  return {
    orb: orbOptions(data.orb),
    pins: Array.isArray(data.pins)
      ? [...new Set(data.pins.filter(path => typeof path === 'string' && path.length > 0))]
      : [],
    showContext: data.showContext !== false,
    signal: data.signal === true,
    limit: [8, 16, 32].includes(Number(data.limit)) ? Number(data.limit) : 16,
  };
}

// Segment boundaries matter: moving "Art" must not touch "Articles".
export function movePins(pins: string[], from: string, to?: string): string[] {
  return [...new Set(pins.flatMap(path => {
    if (path !== from && !path.startsWith(from + '/')) return [path];
    return to ? [to + path.slice(from.length)] : [];
  }))];
}

export interface Entry {
  path: string;
  title: string;
  folder: string;
  modified: number;
  nameKey: string;
  pathKey: string;
}

const fold = (text: string) => text.normalize('NFC').toLowerCase();

export function entry(path: string, modified: number): Entry {
  const slash = path.lastIndexOf('/');
  const title = path.slice(slash + 1).replace(/\.md$/i, '');
  return {
    path, title, modified,
    folder: slash < 0 ? '' : path.slice(0, slash),
    nameKey: fold(title), pathKey: fold(path),
  };
}

export type Filter = 'All' | 'Pinned' | 'Recent' | 'Edited' | 'Linked';

// Input is newest first. Buckets preserve order within each match tier.
export function findFiles(index: Entry[], pins: string[], history: string[],
                          filter: Filter, query: string, limit: number, linked: string[] = []): Entry[] {
  const key = fold(query.trim());
  const words = key.split(/\s+/);
  const pinned = new Set(pins);
  const recent = new Set(history);
  const targets = new Set(linked);
  const groups: Entry[][] = Array.from({ length: 6 }, () => []);
  const selected = new Map<string, Entry>();
  for (const item of index) {
    const pin = pinned.has(item.path);
    const seen = recent.has(item.path);
    if (filter === 'Pinned' && !pin || filter === 'Recent' && !seen) continue;
    if (filter === 'Linked' && !targets.has(item.path)) continue;
    if (key && !words.every(word => item.pathKey.includes(word))) continue;
    if (filter === 'Recent' || filter === 'Pinned' || (!key && filter === 'All' && (pin || seen))) {
      selected.set(item.path, item);
      continue;
    }
    const tier = !key || filter === 'Edited' ? 5 : item.nameKey === key ? 0 : item.nameKey.startsWith(key) ? 1
      : item.nameKey.includes(key) ? 2 : pin ? 3 : seen ? 4 : 5;
    if (groups[tier].length < limit) groups[tier].push(item);
  }
  const first = filter === 'Pinned' ? pins : filter === 'Recent' ? history : [...pins, ...history];
  const ordered = [...new Set(first)].flatMap(path => selected.get(path) ?? []);
  return ordered.concat(...groups).slice(0, limit);
}
