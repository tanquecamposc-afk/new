// Almacenamiento local por perfil en SQLite (módulo node:sqlite integrado en el Node de Electron).
import { DatabaseSync } from 'node:sqlite';
import type { Bookmark, DownloadItemInfo, HistoryEntry, Settings } from '../shared/types';
import { mergeSettings } from '../shared/defaults';

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
   CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS history(
     id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL DEFAULT '',
     visit_count INTEGER NOT NULL DEFAULT 1, last_visit INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS idx_history_last ON history(last_visit DESC);
   CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY AUTOINCREMENT, history_id INTEGER NOT NULL, visited_at INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS idx_visits_time ON visits(visited_at);
   CREATE TABLE IF NOT EXISTS bookmarks(
     id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER, title TEXT NOT NULL, url TEXT,
     position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS downloads(
     id TEXT PRIMARY KEY, url TEXT, filename TEXT, save_path TEXT, total INTEGER, received INTEGER,
     state TEXT, started_at INTEGER, danger TEXT, mime TEXT);
   CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY CHECK (id = 1), saved_at INTEGER, data TEXT);
   CREATE TABLE IF NOT EXISTS permissions(origin TEXT NOT NULL, permission TEXT NOT NULL, decision TEXT NOT NULL, updated_at INTEGER,
     PRIMARY KEY(origin, permission));
   CREATE TABLE IF NOT EXISTS credentials(id INTEGER PRIMARY KEY AUTOINCREMENT, origin TEXT NOT NULL, username TEXT NOT NULL,
     secret BLOB NOT NULL, created_at INTEGER, updated_at INTEGER, UNIQUE(origin, username));
   CREATE TABLE IF NOT EXISTS secrets(name TEXT PRIMARY KEY, secret BLOB NOT NULL);
   CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, content TEXT, source_url TEXT,
     created_at INTEGER, updated_at INTEGER);
   CREATE TABLE IF NOT EXISTS extensions(path TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1);
   CREATE TABLE IF NOT EXISTS blocked_stats(day TEXT NOT NULL, domain TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY(day, domain));
   CREATE TABLE IF NOT EXISTS automations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, domains TEXT NOT NULL,
     steps TEXT NOT NULL, created_at INTEGER);
   CREATE TABLE IF NOT EXISTS api_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, method TEXT, url TEXT,
     headers TEXT, body TEXT, created_at INTEGER);`,
];

type Row = Record<string, unknown>;

export class ProfileStore {
  readonly db: DatabaseSync;
  private settingsCache: Settings | null = null;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate() {
    this.db.exec('CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);');
    const row = this.db.prepare("SELECT value FROM meta WHERE key='schema'").get() as Row | undefined;
    let version = row ? Number(row.value) : 0;
    while (version < MIGRATIONS.length) {
      this.db.exec('BEGIN');
      try {
        this.db.exec(MIGRATIONS[version]);
        version++;
        this.db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES('schema', ?)").run(String(version));
        this.db.exec('COMMIT');
      } catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
      }
    }
  }

  close() {
    try {
      this.db.close();
    } catch {
      /* ya cerrada */
    }
  }

  // ---------- Ajustes ----------
  getSettings(): Settings {
    if (this.settingsCache) return this.settingsCache;
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Row[];
    const saved: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        saved[String(r.key)] = JSON.parse(String(r.value));
      } catch {
        /* ignora valores corruptos */
      }
    }
    this.settingsCache = mergeSettings(saved as Partial<Settings>);
    return this.settingsCache;
  }

  updateSettings(patch: Partial<Settings>): Settings {
    const merged = mergeSettings({ ...this.getSettings(), ...patch });
    const stmt = this.db.prepare('INSERT OR REPLACE INTO settings(key, value) VALUES(?, ?)');
    this.db.exec('BEGIN');
    for (const key of Object.keys(patch) as (keyof Settings)[]) {
      stmt.run(key, JSON.stringify(merged[key]));
    }
    this.db.exec('COMMIT');
    this.settingsCache = merged;
    return merged;
  }

  resetSettings(): Settings {
    this.db.exec('DELETE FROM settings');
    this.settingsCache = null;
    return this.getSettings();
  }

  // ---------- Historial ----------
  addVisit(url: string, title: string, at = Date.now()) {
    if (!/^(https?|file):/.test(url)) return;
    const existing = this.db.prepare('SELECT id FROM history WHERE url = ?').get(url) as Row | undefined;
    let id: number;
    if (existing) {
      id = Number(existing.id);
      this.db.prepare('UPDATE history SET visit_count = visit_count + 1, last_visit = ?, title = CASE WHEN ? <> \'\' THEN ? ELSE title END WHERE id = ?')
        .run(at, title, title, id);
    } else {
      const r = this.db.prepare('INSERT INTO history(url, title, visit_count, last_visit) VALUES(?, ?, 1, ?)').run(url, title, at);
      id = Number(r.lastInsertRowid);
    }
    this.db.prepare('INSERT INTO visits(history_id, visited_at) VALUES(?, ?)').run(id, at);
  }

  updateHistoryTitle(url: string, title: string) {
    if (title) this.db.prepare('UPDATE history SET title = ? WHERE url = ?').run(title, url);
  }

  searchHistory(query: string, limit = 50, offset = 0): HistoryEntry[] {
    const q = `%${query.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const rows = (query
      ? this.db.prepare("SELECT * FROM history WHERE url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY last_visit DESC LIMIT ? OFFSET ?").all(q, q, limit, offset)
      : this.db.prepare('SELECT * FROM history ORDER BY last_visit DESC LIMIT ? OFFSET ?').all(limit, offset)) as Row[];
    return rows.map(toHistory);
  }

  /** Sugerencias ponderadas por frecuencia y recencia. */
  suggestHistory(query: string, limit = 6): HistoryEntry[] {
    if (!query.trim()) return [];
    const q = `%${query.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const prefix = `${query.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const rows = this.db.prepare(`
      SELECT *, (visit_count * 2
        + CASE WHEN url LIKE 'https://' || ? ESCAPE '\\' OR url LIKE 'https://www.' || ? ESCAPE '\\' OR url LIKE 'http://' || ? ESCAPE '\\' THEN 50 ELSE 0 END
        + MAX(0, 30 - (? - last_visit) / 86400000)) AS score
      FROM history WHERE url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\'
      ORDER BY score DESC LIMIT ?`).all(prefix, prefix, prefix, Date.now(), q, q, limit) as Row[];
    return rows.map(toHistory);
  }

  deleteHistory(ids: number[]) {
    const del = this.db.prepare('DELETE FROM history WHERE id = ?');
    const delV = this.db.prepare('DELETE FROM visits WHERE history_id = ?');
    this.db.exec('BEGIN');
    for (const id of ids) {
      del.run(id);
      delV.run(id);
    }
    this.db.exec('COMMIT');
  }

  clearHistory(since = 0) {
    if (since > 0) {
      this.db.prepare('DELETE FROM visits WHERE visited_at >= ?').run(since);
      this.db.prepare('DELETE FROM history WHERE last_visit >= ?').run(since);
    } else {
      this.db.exec('DELETE FROM history; DELETE FROM visits;');
    }
  }

  pruneHistory(days: number) {
    if (days <= 0) return;
    const cutoff = Date.now() - days * 86400000;
    this.db.prepare('DELETE FROM visits WHERE visited_at < ?').run(cutoff);
    this.db.prepare('DELETE FROM history WHERE last_visit < ?').run(cutoff);
  }

  topSites(limit = 8): HistoryEntry[] {
    const rows = this.db.prepare('SELECT * FROM history ORDER BY visit_count DESC, last_visit DESC LIMIT ?').all(limit * 3) as Row[];
    const seen = new Set<string>();
    const out: HistoryEntry[] = [];
    for (const r of rows) {
      const h = toHistory(r);
      let host = '';
      try {
        host = new URL(h.url).host;
      } catch {
        continue;
      }
      if (seen.has(host)) continue;
      seen.add(host);
      out.push(h);
      if (out.length >= limit) break;
    }
    return out;
  }

  browsingStats(days = 14) {
    const since = Date.now() - days * 86400000;
    const perDay = this.db.prepare(`SELECT strftime('%Y-%m-%d', visited_at / 1000, 'unixepoch', 'localtime') AS day, COUNT(*) AS n
      FROM visits WHERE visited_at >= ? GROUP BY day ORDER BY day`).all(since) as Row[];
    const rows = this.db.prepare('SELECT h.url FROM visits v JOIN history h ON h.id = v.history_id WHERE v.visited_at >= ?').all(since) as Row[];
    const domains = new Map<string, number>();
    for (const r of rows) {
      try {
        const host = new URL(String(r.url)).hostname.replace(/^www\./, '');
        domains.set(host, (domains.get(host) ?? 0) + 1);
      } catch {
        /* noop */
      }
    }
    const total = (this.db.prepare('SELECT COUNT(*) AS n FROM visits').get() as Row).n;
    return {
      perDay: perDay.map((r) => ({ day: String(r.day), count: Number(r.n) })),
      topDomains: [...domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([domain, count]) => ({ domain, count })),
      totalVisits: Number(total),
      historyEntries: Number((this.db.prepare('SELECT COUNT(*) AS n FROM history').get() as Row).n),
    };
  }

  // ---------- Marcadores ----------
  listBookmarks(): Bookmark[] {
    return (this.db.prepare('SELECT * FROM bookmarks ORDER BY parent_id, position, id').all() as Row[]).map(toBookmark);
  }

  findBookmarkByUrl(url: string): Bookmark | null {
    const r = this.db.prepare('SELECT * FROM bookmarks WHERE url = ? LIMIT 1').get(url) as Row | undefined;
    return r ? toBookmark(r) : null;
  }

  addBookmark(b: { title: string; url: string | null; parentId?: number | null }): Bookmark {
    const parent = b.parentId ?? null;
    const pos = (this.db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM bookmarks WHERE parent_id IS ?').get(parent) as Row).p;
    const r = this.db.prepare('INSERT INTO bookmarks(parent_id, title, url, position, created_at) VALUES(?, ?, ?, ?, ?)')
      .run(parent, b.title.slice(0, 500), b.url, Number(pos), Date.now());
    return toBookmark(this.db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(r.lastInsertRowid) as Row);
  }

  updateBookmark(id: number, patch: { title?: string; url?: string | null; parentId?: number | null; position?: number }) {
    const cur = this.db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(id) as Row | undefined;
    if (!cur) return;
    if (patch.parentId !== undefined && patch.parentId !== null) {
      // Evita ciclos: no mover una carpeta dentro de sí misma o de sus descendientes.
      let p: number | null = patch.parentId;
      while (p !== null) {
        if (p === id) throw new Error('No se puede mover una carpeta dentro de sí misma');
        const row = this.db.prepare('SELECT parent_id FROM bookmarks WHERE id = ?').get(p) as Row | undefined;
        p = row && row.parent_id !== null ? Number(row.parent_id) : null;
      }
    }
    this.db.prepare('UPDATE bookmarks SET title = ?, url = ?, parent_id = ?, position = ? WHERE id = ?').run(
      patch.title ?? String(cur.title),
      patch.url !== undefined ? patch.url : (cur.url as string | null),
      patch.parentId !== undefined ? patch.parentId : (cur.parent_id as number | null),
      patch.position ?? Number(cur.position),
      id,
    );
  }

  deleteBookmark(id: number) {
    const children = this.db.prepare('SELECT id FROM bookmarks WHERE parent_id = ?').all(id) as Row[];
    for (const c of children) this.deleteBookmark(Number(c.id));
    this.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
  }

  suggestBookmarks(query: string, limit = 4): Bookmark[] {
    if (!query.trim()) return [];
    const q = `%${query.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
    return (this.db.prepare("SELECT * FROM bookmarks WHERE url IS NOT NULL AND (url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\') LIMIT ?").all(q, q, limit) as Row[]).map(toBookmark);
  }

  // ---------- Descargas ----------
  saveDownload(d: DownloadItemInfo) {
    this.db.prepare('INSERT OR REPLACE INTO downloads(id, url, filename, save_path, total, received, state, started_at, danger, mime) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(d.id, d.url, d.filename, d.savePath, d.totalBytes, d.receivedBytes, d.state, d.startedAt, d.danger, d.mime);
  }

  listDownloads(): DownloadItemInfo[] {
    return (this.db.prepare('SELECT * FROM downloads ORDER BY started_at DESC LIMIT 500').all() as Row[]).map((r) => ({
      id: String(r.id), url: String(r.url), filename: String(r.filename), savePath: String(r.save_path),
      totalBytes: Number(r.total), receivedBytes: Number(r.received), state: r.state as DownloadItemInfo['state'],
      startedAt: Number(r.started_at), danger: (r.danger as string | null) ?? null, mime: String(r.mime ?? ''),
    }));
  }

  deleteDownload(id: string) {
    this.db.prepare('DELETE FROM downloads WHERE id = ?').run(id);
  }

  clearDownloads() {
    this.db.exec("DELETE FROM downloads WHERE state <> 'progressing'");
  }

  // ---------- Sesión ----------
  saveSession(data: unknown) {
    this.db.prepare('INSERT OR REPLACE INTO sessions(id, saved_at, data) VALUES(1, ?, ?)').run(Date.now(), JSON.stringify(data));
  }

  loadSession<T>(): T | null {
    const r = this.db.prepare('SELECT data FROM sessions WHERE id = 1').get() as Row | undefined;
    if (!r) return null;
    try {
      return JSON.parse(String(r.data)) as T;
    } catch {
      return null;
    }
  }

  // ---------- Permisos ----------
  getPermission(origin: string, permission: string): 'allow' | 'deny' | null {
    const r = this.db.prepare('SELECT decision FROM permissions WHERE origin = ? AND permission = ?').get(origin, permission) as Row | undefined;
    return r ? (String(r.decision) as 'allow' | 'deny') : null;
  }

  setPermission(origin: string, permission: string, decision: 'allow' | 'deny' | null) {
    if (decision === null) this.db.prepare('DELETE FROM permissions WHERE origin = ? AND permission = ?').run(origin, permission);
    else this.db.prepare('INSERT OR REPLACE INTO permissions(origin, permission, decision, updated_at) VALUES(?,?,?,?)').run(origin, permission, decision, Date.now());
  }

  listPermissions() {
    return (this.db.prepare('SELECT * FROM permissions ORDER BY origin').all() as Row[]).map((r) => ({
      origin: String(r.origin), permission: String(r.permission), decision: String(r.decision), updatedAt: Number(r.updated_at),
    }));
  }

  // ---------- Credenciales y secretos (cifrados fuera de aquí con safeStorage) ----------
  upsertCredential(origin: string, username: string, secret: Uint8Array) {
    const now = Date.now();
    this.db.prepare(`INSERT INTO credentials(origin, username, secret, created_at, updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(origin, username) DO UPDATE SET secret = excluded.secret, updated_at = excluded.updated_at`).run(origin, username, secret, now, now);
  }

  listCredentials(origin?: string) {
    const rows = (origin
      ? this.db.prepare('SELECT * FROM credentials WHERE origin = ? ORDER BY updated_at DESC').all(origin)
      : this.db.prepare('SELECT * FROM credentials ORDER BY origin, username').all()) as Row[];
    return rows.map((r) => ({ id: Number(r.id), origin: String(r.origin), username: String(r.username), secret: r.secret as Uint8Array, updatedAt: Number(r.updated_at) }));
  }

  deleteCredential(id: number) {
    this.db.prepare('DELETE FROM credentials WHERE id = ?').run(id);
  }

  setSecret(name: string, secret: Uint8Array | null) {
    if (secret === null) this.db.prepare('DELETE FROM secrets WHERE name = ?').run(name);
    else this.db.prepare('INSERT OR REPLACE INTO secrets(name, secret) VALUES(?, ?)').run(name, secret);
  }

  getSecret(name: string): Uint8Array | null {
    const r = this.db.prepare('SELECT secret FROM secrets WHERE name = ?').get(name) as Row | undefined;
    return r ? (r.secret as Uint8Array) : null;
  }

  // ---------- Notas ----------
  listNotes() {
    return (this.db.prepare('SELECT * FROM notes ORDER BY updated_at DESC').all() as Row[]).map(toNote);
  }

  saveNote(n: { id?: number; title: string; content: string; sourceUrl?: string }) {
    const now = Date.now();
    if (n.id) {
      this.db.prepare('UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ?').run(n.title, n.content, now, n.id);
      return n.id;
    }
    const r = this.db.prepare('INSERT INTO notes(title, content, source_url, created_at, updated_at) VALUES(?,?,?,?,?)').run(n.title, n.content, n.sourceUrl ?? '', now, now);
    return Number(r.lastInsertRowid);
  }

  deleteNote(id: number) {
    this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  }

  // ---------- Extensiones ----------
  listExtensionPaths() {
    return (this.db.prepare('SELECT * FROM extensions').all() as Row[]).map((r) => ({ path: String(r.path), enabled: Boolean(r.enabled) }));
  }

  addExtensionPath(path: string) {
    this.db.prepare('INSERT OR REPLACE INTO extensions(path, enabled) VALUES(?, 1)').run(path);
  }

  removeExtensionPath(path: string) {
    this.db.prepare('DELETE FROM extensions WHERE path = ?').run(path);
  }

  // ---------- Estadísticas de bloqueo ----------
  recordBlocked(counts: Map<string, number>) {
    if (!counts.size) return;
    const day = new Date().toISOString().slice(0, 10);
    const stmt = this.db.prepare(`INSERT INTO blocked_stats(day, domain, count) VALUES(?,?,?)
      ON CONFLICT(day, domain) DO UPDATE SET count = count + excluded.count`);
    this.db.exec('BEGIN');
    for (const [domain, n] of counts) stmt.run(day, domain, n);
    this.db.exec('COMMIT');
  }

  blockedSummary(days = 30) {
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const total = this.db.prepare('SELECT COALESCE(SUM(count),0) AS n FROM blocked_stats WHERE day >= ?').get(since) as Row;
    const top = this.db.prepare('SELECT domain, SUM(count) AS n FROM blocked_stats WHERE day >= ? GROUP BY domain ORDER BY n DESC LIMIT 10').all(since) as Row[];
    return { total: Number(total.n), top: top.map((r) => ({ domain: String(r.domain), count: Number(r.n) })) };
  }

  // ---------- Automatizaciones ----------
  listAutomations() {
    return (this.db.prepare('SELECT * FROM automations ORDER BY id DESC').all() as Row[]).map((r) => ({
      id: Number(r.id), name: String(r.name), domains: JSON.parse(String(r.domains)) as string[], steps: JSON.parse(String(r.steps)) as unknown[], createdAt: Number(r.created_at),
    }));
  }

  saveAutomation(a: { id?: number; name: string; domains: string[]; steps: unknown[] }) {
    if (a.id) {
      this.db.prepare('UPDATE automations SET name = ?, domains = ?, steps = ? WHERE id = ?').run(a.name, JSON.stringify(a.domains), JSON.stringify(a.steps), a.id);
      return a.id;
    }
    return Number(this.db.prepare('INSERT INTO automations(name, domains, steps, created_at) VALUES(?,?,?,?)').run(a.name, JSON.stringify(a.domains), JSON.stringify(a.steps), Date.now()).lastInsertRowid);
  }

  deleteAutomation(id: number) {
    this.db.prepare('DELETE FROM automations WHERE id = ?').run(id);
  }

  // ---------- Colección de peticiones API ----------
  listApiRequests() {
    return (this.db.prepare('SELECT * FROM api_requests ORDER BY id DESC').all() as Row[]).map((r) => ({
      id: Number(r.id), name: String(r.name), method: String(r.method), url: String(r.url), headers: String(r.headers), body: String(r.body),
    }));
  }

  saveApiRequest(r: { name: string; method: string; url: string; headers: string; body: string }) {
    return Number(this.db.prepare('INSERT INTO api_requests(name, method, url, headers, body, created_at) VALUES(?,?,?,?,?,?)').run(r.name, r.method, r.url, r.headers, r.body, Date.now()).lastInsertRowid);
  }

  deleteApiRequest(id: number) {
    this.db.prepare('DELETE FROM api_requests WHERE id = ?').run(id);
  }
}

function toHistory(r: Row): HistoryEntry {
  return { id: Number(r.id), url: String(r.url), title: String(r.title), visitedAt: Number(r.last_visit), visitCount: Number(r.visit_count) };
}

function toBookmark(r: Row): Bookmark {
  return {
    id: Number(r.id), parentId: r.parent_id === null ? null : Number(r.parent_id), title: String(r.title),
    url: (r.url as string | null) ?? null, position: Number(r.position), createdAt: Number(r.created_at),
  };
}

function toNote(r: Row) {
  return { id: Number(r.id), title: String(r.title), content: String(r.content), sourceUrl: String(r.source_url ?? ''), createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) };
}
