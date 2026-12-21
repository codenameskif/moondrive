import { describe, expect, it } from 'vitest';
import { createKvStore, isIndexedDbAvailable } from './idbStore';

describe('idbStore', () => {
  it('detects IndexedDB availability safely without throwing', () => {
    expect(typeof isIndexedDbAvailable()).toBe('boolean');
  });

  it('supports set, get, keys, delete, clear, and stats with memory fallback', async () => {
    const store = createKvStore({ dbName: 'moondrive_test_db' });

    await store.set('alpha', { count: 1, tag: 'obd' });
    await store.set('beta', [10, 20, 30]);

    expect(await store.get<{ count: number; tag: string }>('alpha')).toEqual({
      count: 1,
      tag: 'obd',
    });
    expect(await store.get<number[]>('beta')).toEqual([10, 20, 30]);
    expect(await store.get('missing')).toBeUndefined();

    const keys = await store.keys();
    expect(keys.sort()).toEqual(['alpha', 'beta']);

    const stats = await store.getStats();
    expect(stats.entryCount).toBe(2);
    expect(['indexeddb', 'memory']).toContain(stats.backend);

    await store.delete('alpha');
    expect(await store.get('alpha')).toBeUndefined();
    expect(await store.keys()).toEqual(['beta']);

    await store.clear();
    expect(await store.keys()).toEqual([]);
    expect((await store.getStats()).entryCount).toBe(0);
  });

  it('isolates data across distinct store instances', async () => {
    const a = createKvStore({ dbName: 'test_a' });
    const b = createKvStore({ dbName: 'test_b' });

    await a.set('k', 'from-a');
    await b.set('k', 'from-b');

    expect(await a.get('k')).toBe('from-a');
    expect(await b.get('k')).toBe('from-b');
  });
});
