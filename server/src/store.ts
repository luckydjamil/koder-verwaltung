import fs from 'node:fs';
import path from 'node:path';
import { broadcastDataUpdate } from './events.js';
import { createEmptyDatabase, createSampleDatabase } from './sampleData.js';
import type { Database } from './types.js';

const DEFAULT_DATA_DIR = process.env.APPDATA
  ? path.join(process.env.APPDATA, 'hausverwaltung', 'data')
  : path.resolve(process.cwd(), 'server', 'data');
export const DATA_DIR = process.env.HV_DATA_DIR
  ? path.resolve(process.env.HV_DATA_DIR)
  : DEFAULT_DATA_DIR;
export const DB_FILE = path.join(DATA_DIR, 'db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

let dbCache: Database | null = null;

export function loadDb(): Database {
  if (dbCache) return dbCache;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      dbCache = JSON.parse(raw) as Database;
      return dbCache;
    } catch (err) {
      console.error('Fehler beim Lesen der Datenbank, erstelle Fallback:', err);
    }
  }
  const initial = createEmptyDatabase();
  saveDb(initial);
  return initial;
}

export function saveDb(db: Database): void {
  dbCache = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  broadcastDataUpdate('db-saved');
}

export function createBackupFile(label = 'manuell'): { fileName: string; createdAt: string; size: number } {
  const db = loadDb();
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const fileName = `backup-${label}-${stamp}.json`;
  const target = path.join(BACKUPS_DIR, fileName);
  const payload = JSON.stringify(
    {
      exportedAt: now.toISOString(),
      version: 1,
      database: db,
    },
    null,
    2
  );
  fs.writeFileSync(target, payload, 'utf-8');
  db.settings.lastBackupAt = now.toISOString();
  saveDb(db);
  const stat = fs.statSync(target);
  return { fileName, createdAt: now.toISOString(), size: stat.size };
}

export function listBackupFiles(): Array<{ fileName: string; createdAt: string; size: number }> {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((fileName) => {
      const stat = fs.statSync(path.join(BACKUPS_DIR, fileName));
      return {
        fileName,
        createdAt: stat.mtime.toISOString(),
        size: stat.size,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function restoreFromBackupObject(raw: unknown): Database {
  const candidate =
    typeof raw === 'object' && raw !== null && 'database' in raw
      ? (raw as { database: Database }).database
      : (raw as Database);

  if (
    !candidate ||
    !Array.isArray(candidate.houses) ||
    !Array.isArray(candidate.apartments) ||
    !Array.isArray(candidate.tenants) ||
    !Array.isArray(candidate.payments) ||
    !Array.isArray(candidate.users)
  ) {
    throw new Error('Ungültiges Backup-Format.');
  }

  saveDb(candidate);
  return candidate;
}

export function resetToSampleData(): Database {
  const current = loadDb();
  const fresh = createSampleDatabase(current.users);
  saveDb(fresh);
  return fresh;
}

export function clearSampleDataOnly(): Database {
  const db = loadDb();
  db.houses = db.houses.filter((h) => !h.isSampleData);
  db.apartments = db.apartments.filter((a) => !a.isSampleData);
  db.tenants = db.tenants.filter((t) => !t.isSampleData);
  db.payments = db.payments.filter((p) => !p.isSampleData);
  db.utilityCosts = db.utilityCosts.filter((u) => !u.isSampleData);
  db.repairs = db.repairs.filter((r) => !r.isSampleData);
  db.documents = db.documents.filter((d) => !d.isSampleData);
  db.settings.sampleDataActive = false;
  saveDb(db);
  return db;
}
