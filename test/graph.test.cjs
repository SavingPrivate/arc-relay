// Run from the plugin root: node --test test/graph.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildSync } = require('esbuild');

let buildGraph;
test.before(async () => {
  // Bundle in memory. Importing obsidian at runtime would fail in this fixture.
  const { outputFiles } = buildSync({
    entryPoints: [path.resolve(__dirname, '../src/orb/graph.ts')],
    platform: 'node', format: 'esm', bundle: true, write: false,
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64');
  ({ buildGraph } = await import(url));
});

// No note bodies or vault read methods are available to the graph builder.
function graph(specs, resolvedLinks = {}, rules) {
  const metadata = new Map();
  const files = specs.map((spec, i) => {
    const [id, frontmatter, tags = []] = typeof spec === 'string' ? [spec] : spec;
    const file = { path: id, basename: id.split('/').pop().slice(0, -3), stat: { mtime: 100 + i } };
    if (frontmatter || tags.length) metadata.set(file, { frontmatter, tags: tags.map(tag => ({ tag })) });
    return file;
  });
  return buildGraph({
    vault: { getMarkdownFiles: () => files },
    metadataCache: { resolvedLinks, getFileCache: file => metadata.get(file) ?? null },
  }, rules);
}

test('natural folder order, nested notes, display prefixes and distinct root identities', () => {
  const ids = ['10 - Work/Ideas/A.md', '2. Work/B.md', 'Root/Other.md', 'Index.md',
    '私の資料/メモ.md', '2. Work/C.md', '2026/Review.md'];
  const g = graph(ids);
  assert.deepEqual(g.groups.map(({ name, count }) => [name, count]),
    [['Work', 2], ['Work', 1], ['2026', 1], ['Root', 1], ['私の資料', 1], ['Root', 1]]);
  assert.deepEqual(ids.map(id => g.byId.get(id).region), [1, 0, 3, 5, 4, 0, 2]);
  assert.deepEqual(g.groups, graph(ids.reverse()).groups);
  assert.deepEqual(g.search('10 - Work').map(n => n.id), ['10 - Work/Ideas/A.md']);
  assert.ok(g.groups.every(group => /^#[a-f0-9]{6}$/.test(group.color)));
});

test('first simple folder color wins; invalid, partial and compound rules do not leak', () => {
  const ids = ['01 Daily notes/A.md', 'Books/B.md', 'Bookshelf/C.md', 'Posts/D.md', 'E.md'];
  const rule = (query, rgb) => ({ query, color: { rgb } });
  const g = graph(ids, {}, [
    null, {}, { query: 'path:Books' }, rule('path:Posts', 0x1000000),
    rule('path:Posts', -1), rule('path:Posts', 0.5), rule('path:Posts/Blog', 100),
    rule('path:Posts tag:#red', 10), rule('path:/Posts/', 11), rule('tag:#posts', 12),
    rule('path:"01 Daily Notes/"', 0x0055ff), rule('path:Books/', 0xff7700),
    rule('path:Books', 0x100000), rule('path:Root', 100),
  ]);
  const defaults = graph(ids).groups.map(group => group.color);
  assert.deepEqual(g.groups.map(group => group.color), ['#0055ff', '#ff7700', ...defaults.slice(2)]);
  assert.equal(graph(ids, {}, [rule('path: "Books"', 0)]).groups[1].color, '#000000');
});

test('only standalone path alternatives define groups and the deepest matching folder wins', () => {
  const ids = [
    '02 Design/Inspiration/A.md', '02 Design/2025/04 - Print/B.md',
    '02 Design/2025/04 - Print/Sketches/C.md', '02 Design/2025/04 - Printing/D.md',
    '02 Design/2025/04 - Print/Final/E.md', '02 Design/2025/Rejected/F.md',
    'Film OR Photo/G.md', 'Gallery/H.md',
  ];
  const g = graph(ids, {}, [
    { query: 'path:"02 Design/" OR file:"Index" OR file:"Start"', color: { rgb: 0x123456 } },
    { query: 'path:"02 Design/2025/04 - Print" OR file:"Print" OR tag:#print OR (path:"Gallery" file:"Print")',
      color: { rgb: 0xabcdef } },
    { query: 'tag:#x OR path:"02 Design/2025/04 - Print/Final/" OR path:"Film OR Photo"',
      color: { rgb: 0xfafafa } },
    { query: '(tag:#x OR path:"Gallery" OR tag:#z) OR -path:"02 Design/2025/Rejected" OR path:"Missing"',
      color: { rgb: 0xff0000 } },
  ]);
  const grouped = ids.map(id => g.groups[g.byId.get(id).region]);
  assert.equal(g.groups.length, 5);
  assert.deepEqual(grouped[0], { name: 'Design', color: '#123456', count: 3 });
  assert.deepEqual(grouped[1], { name: 'Print', color: '#abcdef', count: 2 });
  assert.equal(grouped[2], grouped[1]);
  assert.equal(grouped[3], grouped[0]);
  assert.deepEqual(grouped[4], { name: 'Final', color: '#fafafa', count: 1 });
  assert.equal(grouped[5], grouped[0]);
  assert.deepEqual(grouped[6], { name: 'Film OR Photo', color: '#fafafa', count: 1 });
  assert.equal(grouped[7].name, 'Gallery');
  assert.notEqual(grouped[7].color, '#ff0000');
  assert.notEqual(grouped[7].color, '#abcdef');
});

test('Home takes priority over hubs; stable fallback, empty vault, and cache refresh', () => {
  const ids = ['Z.md', 'A.md', 'C.md'];
  const links = { 'Z.md': { 'A.md': 3, 'C.md': 1 } };
  assert.equal(graph([]).home, null);
  assert.deepEqual(graph([]).groups, []);
  assert.equal(graph(ids).home, 'A.md');
  const before = graph(ids, links);
  assert.equal(before.home, 'Z.md');
  ids.push('00 Index/Home.md');
  delete links['Z.md']['C.md'];
  const after = graph(ids, links);
  assert.equal(after.home, '00 Index/Home.md');
  assert.equal(after.byId.get('Z.md').degree, 1);
  assert.equal(before.byId.get('Z.md').degree, 2);
  assert.equal(before.search('Home').length, 0);
  ids.push('Home.md');
  assert.equal(graph(ids, links).home, 'Home.md');
});

test('full paths, distinct directed links, unique neighbors and isolates', () => {
  const a = 'A/Note.md', b = 'B/Note.md', c = 'C.md', d = 'D.md';
  const g = graph([d, c, b, a], {
    [a]: { [c]: 2, [b]: 1, [a]: 8, 'Missing.md': 1, 'image.png': 2 },
    [b]: { [a]: 1, [d]: 0 },
    [d]: { [d]: 1 },
    'not-a-note.canvas': { [d]: 1 },
  });
  assert.deepEqual(g.nodes.map(n => n.id), [a, b, c, d]);
  assert.deepEqual(g.edges, [[a, b], [a, c], [b, a]]);
  assert.deepEqual(g.byId.get(a).incoming, [b]);
  assert.deepEqual(g.byId.get(a).outgoing, [b, c]);
  assert.deepEqual(g.byId.get(a).neighbors, [b, c]);
  assert.equal(g.byId.get(a).degree, 2);
  assert.equal(g.byId.get(a).mtime, 103);
  assert.deepEqual(g.nodes.filter(n => n.degree === 0).map(n => n.id), [d]);
  assert.deepEqual(g.shortestPath(c, b), [c, a, b]);
  assert.deepEqual(g.shortestPath(a, d), []);
  assert.deepEqual(g.shortestPath(d, d), [d]);
  assert.deepEqual(g.shortestPath('missing', 'missing'), []);
  assert.deepEqual(graph([]).search(''), []);
});

test('BFS uses the fewest hops, with stable path-order ties', () => {
  const g = graph(['Z.md', 'D.md', 'C.md', 'B.md', 'A.md'], {
    'Z.md': { 'D.md': 1, 'C.md': 1, 'A.md': 1 },
    'A.md': { 'B.md': 1 },
    'C.md': { 'B.md': 1 },
    'D.md': { 'B.md': 1 },
  });
  assert.deepEqual(g.shortestPath('Z.md', 'B.md'), ['Z.md', 'A.md', 'B.md']);
  assert.deepEqual(g.shortestPath('C.md', 'Z.md'), ['C.md', 'Z.md']);
});

test('search ranks titles, differentiates paths, and indexes aliases and tags', () => {
  const g = graph([
    ['Archive/Étoile.md', { aliases: ['Luna', 'North Star'], tags: ['sky'] }, ['#night/blue']],
    'Sites/Luna base.md', 'Teams/Luna.md', 'Other/Luna.md',
    ['New.md', { alias: 'Nørd', type: 'resource' }],
  ]);
  const ids = (...args) => g.search(...args).map(n => n.id);
  assert.deepEqual(ids('lUnA'), ['Other/Luna.md', 'Teams/Luna.md', 'Sites/Luna base.md', 'Archive/Étoile.md']);
  assert.deepEqual(ids('luna', 1), ['Other/Luna.md']);
  assert.deepEqual(ids('luna', 0), []);
  assert.deepEqual(ids(' Teams  luna '), ['Teams/Luna.md']);
  assert.deepEqual(ids('ETOILE #sky blue'), ['Archive/Étoile.md']);
  assert.deepEqual(ids('north star'), ['Archive/Étoile.md']);
  assert.deepEqual(ids('#night/blue'), ['Archive/Étoile.md']);
  assert.deepEqual(ids('nørd resource'), ['New.md']);
  assert.equal(ids('').length, 5);
});

test('10k+ notes: endpoint traversal and search do not depend on a display sample', () => {
  const count = 10001;
  const ids = Array.from({ length: count }, (_, i) => 'Node ' + i + '.md');
  const links = {};
  for (let i = 1; i < count; i++) links[ids[i]] = { [ids[i - 1]]: 1 };
  const g = graph(ids, links);
  assert.equal(g.nodes.length, count);
  assert.equal(g.edges.length, count - 1);
  assert.deepEqual(g.shortestPath(ids[0], ids[count - 1]), ids);
  assert.equal(g.search('Node 10000', 1)[0].id, ids[count - 1]);
});
