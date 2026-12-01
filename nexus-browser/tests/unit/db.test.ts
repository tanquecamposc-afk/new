import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProfileStore } from '../../src/main/db';

function tmpDb() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-db-')), 'nexus.db');
}

describe('ProfileStore (SQLite)', () => {
  it('persiste ajustes entre aperturas', () => {
    const file = tmpDb();
    const a = new ProfileStore(file);
    a.updateSettings({ themeId: 'ember', shortcuts: { ...a.getSettings().shortcuts, newTab: 'Ctrl+Y' } });
    a.close();
    const b = new ProfileStore(file);
    expect(b.getSettings().themeId).toBe('ember');
    expect(b.getSettings().shortcuts.newTab).toBe('Ctrl+Y');
    expect(b.getSettings().shortcuts.closeTab).toBe('Ctrl+W');
    b.close();
  });

  it('historial: visitas, búsqueda con comodines escapados, sugerencias y estadísticas', () => {
    const s = new ProfileStore(':memory:');
    s.addVisit('https://es.wikipedia.org/wiki/Chromium', 'Chromium - Wikipedia');
    s.addVisit('https://es.wikipedia.org/wiki/Chromium', 'Chromium - Wikipedia');
    s.addVisit('https://example.com/100%_real', 'Cien por cien');
    s.addVisit('nexus://settings/', 'interna');
    expect(s.searchHistory('').length).toBe(2);
    expect(s.searchHistory('100%')[0].title).toBe('Cien por cien');
    expect(s.searchHistory('_').length).toBe(1);
    const sug = s.suggestHistory('es.wiki');
    expect(sug[0].visitCount).toBe(2);
    const stats = s.browsingStats();
    expect(stats.totalVisits).toBe(3);
    expect(stats.topDomains[0]).toEqual({ domain: 'es.wikipedia.org', count: 2 });
    s.deleteHistory([sug[0].id]);
    expect(s.searchHistory('wiki').length).toBe(0);
  });

  it('marcadores: árbol, borrado recursivo y prevención de ciclos', () => {
    const s = new ProfileStore(':memory:');
    const f = s.addBookmark({ title: 'F', url: null });
    const sub = s.addBookmark({ title: 'Sub', url: null, parentId: f.id });
    s.addBookmark({ title: 'B', url: 'https://b.com', parentId: sub.id });
    expect(() => s.updateBookmark(f.id, { parentId: sub.id })).toThrow();
    expect(s.findBookmarkByUrl('https://b.com')?.parentId).toBe(sub.id);
    s.deleteBookmark(f.id);
    expect(s.listBookmarks()).toEqual([]);
  });

  it('permisos, secretos, sesión, notas y estadísticas de bloqueo', () => {
    const s = new ProfileStore(':memory:');
    s.setPermission('https://a.com', 'geolocation', 'deny');
    expect(s.getPermission('https://a.com', 'geolocation')).toBe('deny');
    s.setPermission('https://a.com', 'geolocation', null);
    expect(s.getPermission('https://a.com', 'geolocation')).toBeNull();
    s.setSecret('ai:anthropic', new Uint8Array([1, 2, 3]));
    expect([...s.getSecret('ai:anthropic')!]).toEqual([1, 2, 3]);
    s.saveSession({ windows: [{ tabs: [{ url: 'https://a.com' }] }] });
    expect(s.loadSession<{ windows: unknown[] }>()?.windows).toHaveLength(1);
    const id = s.saveNote({ title: 'N', content: 'x' });
    s.saveNote({ id, title: 'N2', content: 'y' });
    expect(s.listNotes()[0].title).toBe('N2');
    s.recordBlocked(new Map([['doubleclick.net', 3], ['hotjar.com', 1]]));
    s.recordBlocked(new Map([['doubleclick.net', 2]]));
    expect(s.blockedSummary()).toEqual({ total: 6, top: [{ domain: 'doubleclick.net', count: 5 }, { domain: 'hotjar.com', count: 1 }] });
  });

  it('credenciales únicas por origen y usuario', () => {
    const s = new ProfileStore(':memory:');
    s.upsertCredential('https://a.com', 'ana', new Uint8Array([1]));
    s.upsertCredential('https://a.com', 'ana', new Uint8Array([2]));
    const list = s.listCredentials('https://a.com');
    expect(list).toHaveLength(1);
    expect([...list[0].secret]).toEqual([2]);
  });
});
