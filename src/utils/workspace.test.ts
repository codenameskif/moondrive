import { buildBackupPayload, parseBackupPayload } from './backup';
import { describe, it, expect } from 'vitest';
import {
  cleanWorkspace,
  initialWorkspace,
  gridFor,
  vacant,
  move,
  resizeGrid,
  starter,
  themes,
  sizes,
  pageFor,
  pagesFor,
  themesFor,
  shapeOf,
  overlaps,
} from './workspace';
import { sanitizeLauncherSettings } from './validation';
import { DEFAULT_SETTINGS } from '../data/defaults';
describe('Workspace', () => {
  it('migrates legacy and disabled profiles to Workspace', () => {
    const legacy = { ...DEFAULT_SETTINGS };
    delete legacy.workspace;
    expect(sanitizeLauncherSettings(legacy, DEFAULT_SETTINGS).workspace?.pages).toHaveLength(5);
    const restored = cleanWorkspace({
      ...initialWorkspace(),
      enabled: false,
      selected: { portrait: 'cockpit' },
    });
    expect(restored).not.toHaveProperty('enabled');
    expect(restored.selected.portrait).toBeUndefined();
    expect(sanitizeLauncherSettings(DEFAULT_SETTINGS, DEFAULT_SETTINGS).workspace?.pages).toHaveLength(5);
  });
  it('partitions stock templates without overlaps or lost cards', () => {
    for (const theme of themes)
      for (const [w, h] of sizes) {
        const grid = starter(theme, w, h);
        const prefs = initialWorkspace();
        prefs.pages.push({id:"desk-test",name:"Test",theme,grids:{wide:grid}});
        expect(cleanWorkspace(prefs).pages[5].grids?.wide).toEqual(grid);
        const next = resizeGrid(grid, 6, 4);
        if (next) expect(next.cells.length).toEqual(grid.cells.length);
      }
  });
  it('reports a full grid only when every cell is occupied', () => {
    for (const t of themes)
      for (const [cols, rows] of sizes) {
        const grid=starter(t,cols,rows);
        expect(!!vacant(grid,{widget:'android_1',x:0,y:0,w:1,h:1})).toBe(grid.cells.reduce((n,c)=>n+c.w*c.h,0)<cols*rows);
      }
  });
  it('keeps all tiles on rotation and through backup restore', () => {
    const grid = starter('original', 6, 4);
    const s = initialWorkspace();
    const page = { ...s.pages[0], id: 'desk-1', grids: { landscape: grid } };
    s.pages.push(page);
    s.selected.landscape = page.id;
    const before = JSON.stringify(s);
    expect(
      gridFor(page, 'portrait', 390, 820)
        ?.cells.map((c) => c.widget)
        .sort(),
    ).toEqual(grid.cells.map((c) => c.widget).sort());
    expect(JSON.stringify(s)).toBe(before);
    const restored = parseBackupPayload(
      JSON.stringify(buildBackupPayload({ ...DEFAULT_SETTINGS, workspace: s })),
    );
    expect(restored.ok && restored.settings.workspace).toEqual(s);
  });
  it('remembers each orientation and rejects malformed pages', () => {
    const s = initialWorkspace();
    s.selected = { landscape: 'cockpit', wide: 'bogus' };
    const safe = cleanWorkspace({ ...s, pages: [null, ...s.pages, s.pages[0]] });
    expect(safe.pages).toHaveLength(5);
    expect(
      [
        [1280, 720],
        [1920, 720],
        [400, 847],
      ].map(([w, h]) => pageFor(safe, shapeOf(w, h)).id),
    ).toEqual(['cockpit', 'wide', 'portrait']);
  });
  it('displaces widgets atomically or rejects the entire move', () => {
    const grid = starter('original', 6, 4),
      old = JSON.stringify(grid);
    const first = grid.cells[0];
    const changed = move(grid, { ...first, x: 4, y: 2 })!;
    expect(changed.cells.length).toBe(3);
    expect(changed.cells.some((a) => changed.cells.some((b) => a !== b && overlaps(a, b)))).toBe(false);
    expect(move(grid, { ...first, w: 6, h: 4 })).toBeNull();
    expect(JSON.stringify(grid)).toBe(old);
  });
});

describe('Workspace display formats', () => {
  it('filters presets without removing personal pages on rotation', () => {
    const s = initialWorkspace();
    s.pages.push({
      id: 'desk-2',
      name: '2',
      theme: 'portrait',
      grids: { landscape: starter('original', 4, 2) },
    });
    for (const [w, h, shape] of [
      [1280, 700, 'landscape'],
      [800, 480, 'landscape'],
      [1920, 1080, 'landscape'],
      [1280, 480, 'wide'],
      [1920, 720, 'wide'],
      [768, 1024, 'portrait'],
      [1080, 1920, 'portrait'],
      [1059, 500, 'landscape'],
      [1060, 500, 'wide'],
      [720, 720, 'landscape'],
    ] as const) {
      expect(shapeOf(w, h)).toBe(shape);
      const stock = shape === 'landscape' ? ['original', 'panorama', 'cockpit'] : [shape];
      expect(themesFor(shape)).toEqual(stock);
      expect(pagesFor(s, shape).map((p) => p.id)).toEqual([...stock, 'desk-2']);
      expect(pageFor(s, shape).id).toBe(stock[0]);
    }
  });
  it('checks selected and primary after restore, retaining each compatible choice', () => {
    const s = initialWorkspace();
    s.primary = 'cockpit';
    s.selected = { landscape: 'panorama', wide: 'portrait', portrait: 'original' };
    for (const profile of [s, cleanWorkspace(s)]) {
      expect(pageFor(profile, 'portrait').id).toBe('portrait');
      expect(pageFor(profile, 'wide').id).toBe('wide');
      expect(pageFor(profile, 'landscape').id).toBe('panorama');
    }
    s.selected.landscape = 'wide';
    expect(pageFor(s, 'landscape').id).toBe('cockpit');
  });
});

it('restores all factory desks when an import only contains a personal desk',()=>{
  const s=cleanWorkspace({pages:[{id:'desk-one',name:'One',theme:'original',grids:{landscape:starter('original',6,4)}}]});
  expect(s.pages.map(p=>p.id)).toEqual([...themes,'desk-one']);
});
it('does not leave an entire column empty between the map and media',()=>{
  for(const [cols,rows] of [[4,2],[6,4],[8,3]]){
    const g=starter('panorama',cols,rows);
    expect(g.cells[0].w).toBe(g.cells[1].x);
  }
});
